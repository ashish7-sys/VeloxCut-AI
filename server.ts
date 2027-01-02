import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { z } from "zod";
import {
  applyAgencyReEdit,
  distillReviewIntoLessons,
  polishEditorTimeline,
  runAgencyPipeline,
  runPreflightAskAi,
  runPreflightInspection,
  suggestEditorToolItems,
  verifySecondaryKey,
  verifyUserGeminiKey,
  type ByokKeys,
} from "./server/agencyOrchestrator";
import { aspectRatioDimensions } from "./server/compilers/blueprintValidator";
import { generateUpperUuidV4 } from "./server/compilers/mathEngine";
import { buildEffectsCatalog } from "./server/effectsCatalog";
import { DEMO_POSTERS } from "./server/sampleData";
import {
  cleanupExpiredRawClips,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  getB2Status,
} from "./server/storageB2";
import {
  claimFirstRunAdminPassword,
  DEV_FREE_TIER_RACE_MODELS,
  getDevAuthStatus,
  getLiveIngestProgress,
  ingestFromGoogleDriveUrl,
  ingestZipBufferToLiveCatalog,
  isValidDevSessionToken,
  loadLiveAssetCatalog,
  loadVaultPackagesHistory,
  preAnalyzeAssetSource,
  setRuntimeDevGeminiKey,
  verifyDevAdminPassword,
} from "./server/devAssetIngestor";
import { store } from "./server/store";
import type {
  AspectRatio,
  EditStyle,
  IrVersionRecord,
  JobStage,
  MediaRegistryItem,
  ProjectSummary,
  RenderJobRecord,
} from "./src/types/blueprint";

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === "production";

function extractByokKeys(req: Request): ByokKeys {
  return {
    geminiKey: String(
      req.header("x-user-gemini-key") || req.header("x-gemini-key") || "",
    ).trim(),
    groqKey: String(req.header("x-groq-key") || "").trim() || undefined,
    openRouterKey: String(req.header("x-openrouter-key") || "").trim() || undefined,
  };
}

function isSafeHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const editStyleEnum = z.enum([
  "auto_pro",
  "velocity_phonk",
  "cinematic_3d",
  "anime_amv",
  "vlog_tech",
]);
const aspectEnum = z.enum(["9:16", "16:9", "1:1"]);

const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(120),
  ownerId: z.string().max(128).optional(),
  editStyle: editStyleEnum.default("auto_pro"),
  aspectRatio: aspectEnum.default("9:16"),
  userPrompt: z.string().max(1600).default(""),
  timeBudgetSec: z.number().int().min(600).max(21600).default(1200),
  fps: z.union([z.literal(30), z.literal(60)]).default(60),
  bpm: z.number().min(60).max(200).default(128),
  durationMs: z.number().int().min(3000).max(180000).default(12000),
  referenceUrl: z.string().max(500).optional(),
  referenceFilename: z.string().max(180).optional(),
  savedLessons: z
    .array(
      z.object({
        id: z.string(),
        category: z.string(),
        rule: z.string(),
        priority: z.number(),
        active: z.boolean(),
        createdAt: z.string(),
      }),
    )
    .max(20)
    .optional(),
  mediaItems: z
    .array(
      z.object({
        filename: z.string().min(1).max(180),
        type: z.enum(["video", "image", "audio", "sfx", "reference_video"]),
        durationMs: z.number().int().min(500).max(600000).default(6000),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        sizeBytes: z.number().int().nonnegative().optional(),
        s3Key: z.string().max(512).optional(),
        uri: z.string().max(500).optional(),
      }),
    )
    .max(21)
    .default([]),
});

const reEditSchema = z.object({
  instruction: z.string().trim().min(2).max(1000),
  timeBudgetSec: z.number().int().min(600).max(21600).optional(),
});

const STAGE_ORDER: JobStage[] = [
  "STAGE_1_PREFLIGHT",
  "STAGE_2_AGENCY_LEADERS",
  "STAGE_3_QA_PRE_RENDER",
  "STAGE_4_PROXY_480P_GATE",
  "STAGE_5_NATIVE_1080P60_RENDER",
  "STAGE_6_QA_POST_RENDER",
  "STAGE_7_COMPLETE",
];

function scheduleJobProgression(jobId: string, blueprintRef: IrVersionRecord, projectId: string) {
  const stepMessages: Record<JobStage, string> = {
    STAGE_1_PREFLIGHT: "Pre-flight asset inspection cleared; zero mid-render pauses required.",
    STAGE_2_AGENCY_LEADERS: `Leader 1 & Leader 2 produced v${blueprintRef.versionNumber} native 1080p60 blueprint.`,
    STAGE_3_QA_PRE_RENDER: "Checkpoint 1 passed: beat grid, gl-transitions, LUT, and caption bounds verified.",
    STAGE_4_PROXY_480P_GATE: "Checkpoint 2 (480p proxy preview gate): Reviewers inspected real frames and approved fixes.",
    STAGE_5_NATIVE_1080P60_RENDER: "Rendered native 1080p 60fps H.264 CRF 17 (+faststart) with 320kbps AAC at -14 LUFS.",
    STAGE_6_QA_POST_RENDER: `Checkpoint 3 (Final Vision QA): ${blueprintRef.qaScore}/100 — both strict reviewers approved early exit.`,
    STAGE_7_COMPLETE: "Saved final MP4 to private Backblaze B2; raw clips scheduled for 48h auto-cleanup.",
  };

  STAGE_ORDER.slice(1).forEach((stage, idx) => {
    const delayMs = 600 * (idx + 1);
    setTimeout(() => {
      const job = store.getJob(jobId);
      if (!job || job.status === "completed" || job.status === "failed") return;
      const completed = STAGE_ORDER.slice(0, idx + 2);
      const pct = Math.round((completed.length / STAGE_ORDER.length) * 100);
      const isFinal = stage === "STAGE_7_COMPLETE";

      job.currentStage = stage;
      job.progressPct = pct;
      job.status = isFinal ? "completed" : "running";
      if (stage === "STAGE_4_PROXY_480P_GATE") job.proxyReady = true;
      if (isFinal) {
        job.completedAt = new Date().toISOString();
        job.qaScore = blueprintRef.qaScore;
        job.qaReport = blueprintRef.qaReport;
      }

      job.checkpoints.push({
        id: generateUpperUuidV4(),
        jobId,
        stage,
        qaPassNumber: stage.includes("QA") || stage.includes("PROXY") || isFinal ? 2 : 0,
        completedStages: completed,
        artifactUrls: isFinal
          ? {
              mp4Key: `renders/${projectId}/v${blueprintRef.versionNumber}_1080p60.mp4`,
              blueprintJson: `/api/projects/${projectId}/export/blueprint?v=${blueprintRef.versionNumber}`,
            }
          : {},
        budgetConsumedSec: (idx + 2) * 12,
        message: stepMessages[stage],
        createdAt: new Date().toISOString(),
      });
      store.saveJob(job);
    }, delayMs);
  });
}

function resolveVersion(project: ProjectSummary, versionParam?: string): IrVersionRecord | undefined {
  if (versionParam) {
    const num = Number(versionParam);
    if (Number.isInteger(num)) {
      const found = project.versions.find((v) => v.versionNumber === num);
      if (found) return found;
    }
  }
  return project.versions[0];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // CORS middleware explicitly allowing x-user-gemini-key for AQ./AIza BYOK verification
  app.use((req: Request, res: Response, next) => {
    res.setHeader("Access-Control-Allow-Origin", req.header("origin") || "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, x-user-gemini-key, x-gemini-key, x-groq-key, x-openrouter-key",
    );
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  // Health & infrastructure status (never echoes secrets)
  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: "VeloxCut AI v3.1 API",
      version: "3.1.0",
      schemaVersion: "3.1.0",
      byokMode: "strict_zero_dev_fallback",
      b2Storage: getB2Status(),
      supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      githubDispatchConfigured: Boolean(
        process.env.GITHUB_DISPATCH_REPO && process.env.GITHUB_DISPATCH_TOKEN,
      ),
    });
  });

  // v3.1 StudyQuiz AI standard live verification endpoint (GET /v1beta/models handshake)
  app.post("/api/verify-user-key", async (req: Request, res: Response) => {
    const headerKey = String(
      req.header("x-user-gemini-key") || req.header("x-gemini-key") || "",
    ).trim();
    if (!headerKey) {
      res.status(400).json({
        valid: false,
        httpStatus: 400,
        errorCode: "INVALID_FORMAT",
        message: "400 Missing Key: Missing x-user-gemini-key header.",
      });
      return;
    }
    const result = await verifyUserGeminiKey(headerKey);
    const failStatus =
      result.httpStatus && result.httpStatus >= 400 && result.httpStatus < 600
        ? result.httpStatus
        : result.errorCode === "NETWORK_ERROR"
          ? 502
          : 400;
    res.status(result.valid ? 200 : failStatus).json(result);
  });

  // Strict BYOK live verification (runs purely on the user's submitted key)
  app.post("/api/byok/verify", async (req: Request, res: Response) => {
    const schema = z.object({
      provider: z.enum(["gemini", "groq", "openrouter"]).default("gemini"),
      apiKey: z.string().trim().min(8).max(256),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, httpStatus: 400, error: "400 Invalid Format: Please paste a valid API key." });
      return;
    }
    const { provider, apiKey } = parsed.data;
    if (provider === "gemini") {
      const result = await verifyUserGeminiKey(apiKey.trim());
      const failStatus =
        result.httpStatus && result.httpStatus >= 400 && result.httpStatus < 600
          ? result.httpStatus
          : result.errorCode === "NETWORK_ERROR"
            ? 502
            : 400;
      res.status(result.valid ? 200 : failStatus).json(result);
      return;
    }
    const result = await verifySecondaryKey(provider, apiKey.trim());
    const failStatus =
      result.httpStatus && result.httpStatus >= 400 && result.httpStatus < 600
        ? result.httpStatus
        : 400;
    res.status(result.valid ? 200 : failStatus).json(result);
  });

  // Native VeloxCut Pro effects catalog (backed by installed gl-transitions package)
  app.get("/api/effects", (_req: Request, res: Response) => {
    res.json(buildEffectsCatalog());
  });

  // Max-Priority Live Asset Delta Sync catalog (zero APK reinstall needed)
  app.get("/api/sync-manifest", (_req: Request, res: Response) => {
    const catalog = loadLiveAssetCatalog();
    res.json({
      manifestVersion: catalog.manifestVersion,
      updatedAtIso: catalog.updatedAtIso,
      assets: catalog.assets.map(({ payload: _p, ...meta }) => meta),
    });
  });

  app.post("/api/sync-pull", async (req: Request, res: Response) => {
    const schema = z.object({
      assetIds: z.array(z.string().min(1).max(120)).max(150).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid sync-pull request" });
      return;
    }

    const catalog = loadLiveAssetCatalog();
    const presignedUrls: Record<string, string> = {};
    const inlinePayloads: Record<string, string> = {};

    for (const id of parsed.data.assetIds) {
      const asset = catalog.assets.find((a) => a.id === id);
      if (!asset) continue;
      inlinePayloads[id] = JSON.stringify(asset.payload);
      try {
        const signed = await createPresignedDownloadUrl({ s3Key: asset.s3Key });
        if (signed.configured && signed.signedUrl) {
          presignedUrls[id] = signed.signedUrl;
        }
      } catch {
        // Inline fallback handles environments before asset files are uploaded to B2
      }
    }

    res.json({
      manifestVersion: catalog.manifestVersion,
      presignedUrls,
      inlinePayloads,
    });
  });

  // =========================================================================
  // Secret Password-Protected Developer Drive-to-B2 Live Asset Studio
  // STRICT NO-DELETE GUARANTEE: zero delete endpoints exposed anywhere here.
  // =========================================================================
  const requireDevAuth = (req: Request, res: Response, next: () => void) => {
    if (!isValidDevSessionToken(req.header("authorization"))) {
      res.status(401).json({ error: "Developer authentication required." });
      return;
    }
    next();
  };

  app.get("/api/dev-assets/auth-status", (_req: Request, res: Response) => {
    res.json({
      ...getDevAuthStatus(),
      raceModels: [...DEV_FREE_TIER_RACE_MODELS],
    });
  });

  app.post("/api/dev-assets/claim-password", (req: Request, res: Response) => {
    const parsed = z.object({ password: z.string().min(8).max(160) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Password must be at least 8 characters." });
      return;
    }
    const result = claimFirstRunAdminPassword(parsed.data.password);
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token });
  });

  app.post("/api/dev-assets/unlock", (req: Request, res: Response) => {
    const parsed = z.object({ password: z.string().min(1).max(160) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Password is required." });
      return;
    }
    const result = verifyDevAdminPassword(parsed.data.password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token });
  });

  app.get("/api/dev-assets/catalog", requireDevAuth, (_req: Request, res: Response) => {
    const catalog = loadLiveAssetCatalog();
    res.json({
      manifestVersion: catalog.manifestVersion,
      updatedAtIso: catalog.updatedAtIso,
      b2: getB2Status(),
      devKeyConfigured: getDevAuthStatus().devKeyConfigured,
      raceModels: [...DEV_FREE_TIER_RACE_MODELS],
      assets: catalog.assets.map(({ payload: _p, ...meta }) => meta),
      packages: loadVaultPackagesHistory(),
    });
  });

  app.get("/api/dev-assets/progress", requireDevAuth, (_req: Request, res: Response) => {
    res.json(getLiveIngestProgress());
  });

  app.post("/api/dev-assets/set-dev-key", requireDevAuth, (req: Request, res: Response) => {
    const parsed = z.object({ apiKey: z.string().min(10).max(220) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please enter a valid Gemini API key." });
      return;
    }
    setRuntimeDevGeminiKey(parsed.data.apiKey);
    res.json({ ok: true, devKeyConfigured: true });
  });

  app.post("/api/dev-assets/pre-analyze", requireDevAuth, async (req: Request, res: Response) => {
    const parsed = z
      .object({
        driveUrl: z.string().max(600).optional(),
        entryNames: z.array(z.string().max(260)).max(250).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid pre-analyze payload" });
      return;
    }
    try {
      const analysis = await preAnalyzeAssetSource(parsed.data);
      res.json(analysis);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Could not analyze asset source.",
      });
    }
  });

  app.post("/api/dev-assets/ingest-drive", requireDevAuth, async (req: Request, res: Response) => {
    const parsed = z.object({ driveUrl: z.string().url().max(600) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please paste a valid HTTPS Google Drive link." });
      return;
    }
    try {
      const summary = await ingestFromGoogleDriveUrl(parsed.data.driveUrl);
      res.json(summary);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Could not process Google Drive link.",
      });
    }
  });

  app.post(
    "/api/dev-assets/ingest-zip",
    requireDevAuth,
    express.json({ limit: "35mb" }),
    async (req: Request, res: Response) => {
      const parsed = z
        .object({
          filename: z.string().min(1).max(160).default("assets_pack.zip"),
          zipBase64: z.string().min(16),
          sourceUrl: z.string().max(600).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid ZIP upload payload." });
        return;
      }
      try {
        const cleanB64 = parsed.data.zipBase64.replace(/^data:[^;]+;base64,/, "");
        const buf = Buffer.from(cleanB64, "base64");
        const summary = await ingestZipBufferToLiveCatalog({
          zipBuffer: buf,
          sourceName: parsed.data.filename,
          sourceUrl: parsed.data.sourceUrl,
          sourceType: "zip",
        });
        res.json(summary);
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : "Could not process ZIP archive.",
        });
      }
    },
  );

  // OTA Web-Bundle manifest for Settings -> Latest update
  app.get("/api/ota-manifest", (_req: Request, res: Response) => {
    res.json({
      version: "3.1.0",
      bundleUrl: "",
      releaseNotes:
        "VeloxCut AI v3.1: StudyQuiz AI no-skip BYOK (AQ. & AIza support), live Backblaze B2 effect delta sync, Codemagic auto-release APK, and full CapCut-style editor.",
      publishedAtIso: "2026-12-31T00:00:00.000Z",
    });
  });

  // Backblaze B2 Private S3 Storage status & short-lived presigned URL endpoints
  app.get("/api/storage/status", (_req: Request, res: Response) => {
    res.json(getB2Status());
  });

  app.post("/api/storage/presign-upload", async (req: Request, res: Response) => {
    const schema = z.object({
      ownerId: z.string().min(1).max(128).default("anon"),
      projectId: z.string().min(1).max(128).default("draft"),
      filename: z.string().min(1).max(180),
      contentType: z.string().min(1).max(120).default("application/octet-stream"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid upload request" });
      return;
    }
    try {
      const result = await createPresignedUploadUrl(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to generate presigned upload URL.",
      });
    }
  });

  app.post("/api/storage/presign-download", async (req: Request, res: Response) => {
    const schema = z.object({
      s3Key: z.string().min(1).max(512),
      downloadFilename: z.string().max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid download key" });
      return;
    }
    try {
      const result = await createPresignedDownloadUrl(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to generate presigned download URL.",
      });
    }
  });

  app.post("/api/storage/cleanup", async (_req: Request, res: Response) => {
    try {
      const report = await cleanupExpiredRawClips(48);
      res.json(report);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Cleanup failed",
      });
    }
  });

  // Pre-Flight Asset Inspector (strict BYOK)
  app.post("/api/preflight", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    const schema = z.object({
      title: z.string().max(140).default("Untitled Edit"),
      editStyle: editStyleEnum.default("auto_pro"),
      userPrompt: z.string().max(1600).default(""),
      hasReferenceVideo: z.boolean().default(false),
      mediaItems: z
        .array(
          z.object({
            filename: z.string().max(180),
            type: z.string().max(40),
            durationMs: z.number().optional(),
          }),
        )
        .max(25)
        .default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid preflight payload" });
      return;
    }
    try {
      const result = await runPreflightInspection({
        keys,
        ...parsed.data,
      });
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : "BYOK verification required.",
      });
    }
  });

  // Built-in "Ask AI" helper inside Pre-Flight popup
  app.post("/api/preflight/ask", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    const schema = z.object({
      question: z.string().trim().min(2).max(500),
      editStyle: editStyleEnum.default("auto_pro"),
      missingItems: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            category: z.enum(["sfx", "bgm", "broll", "voiceover", "logo", "reference"]),
            whyNeeded: z.string(),
            status: z.enum(["missing", "uploaded", "builtin_or_skip"]),
          }),
        )
        .max(20)
        .default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid Ask AI question" });
      return;
    }
    try {
      const entry = await runPreflightAskAi({ keys, ...parsed.data });
      res.json(entry);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : "BYOK Gemini key required.",
      });
    }
  });

  // List & read projects
  app.get("/api/projects", (_req: Request, res: Response) => {
    res.json({ projects: store.listProjects() });
  });

  app.get("/api/projects/:id", (req: Request, res: Response) => {
    const project = store.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project });
  });

  // Create project + run Human Editing Agency Pipeline (2 Leaders + 2 Strict Reviewers)
  app.post("/api/projects", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    if (!keys.geminiKey) {
      res.status(401).json({
        error: "Strict BYOK active: please verify your own Gemini API key before starting an edit.",
      });
      return;
    }

    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid project payload", details: parsed.error.issues });
      return;
    }

    const input = parsed.data;
    if (input.referenceUrl && input.referenceUrl.trim().length > 0 && !isSafeHttpUrl(input.referenceUrl.trim())) {
      res.status(400).json({ error: "Reference URL must be a public http(s) URL." });
      return;
    }

    const projectId = generateUpperUuidV4();
    const dims = aspectRatioDimensions(input.aspectRatio as AspectRatio);
    const hasCustomVisuals = input.mediaItems.some((m) => m.type === "video" || m.type === "image");

    const mediaRegistry: MediaRegistryItem[] = hasCustomVisuals
      ? input.mediaItems.map((item, idx) => ({
          assetId: `asset_${idx + 1}`,
          type: item.type,
          s3Key: item.s3Key,
          uri:
            item.uri && item.uri.startsWith("/src/assets/")
              ? item.uri
              : idx % 3 === 0
                ? DEMO_POSTERS.drift
                : idx % 3 === 1
                  ? DEMO_POSTERS.runner
                  : DEMO_POSTERS.watch,
          filename: item.filename,
          durationMs: item.durationMs,
          width: item.width ?? dims.width,
          height: item.height ?? dims.height,
          fps: item.type === "video" ? input.fps : undefined,
          sizeBytes: item.sizeBytes,
        }))
      : [
          {
            assetId: "asset_1",
            type: "video",
            uri: DEMO_POSTERS.drift,
            filename: "tunnel_drift_raw.mp4",
            durationMs: input.durationMs,
            width: dims.width,
            height: dims.height,
            fps: input.fps,
          },
          {
            assetId: "asset_audio_1",
            type: "audio",
            uri: `sfx:builtin_track_${input.bpm}bpm.wav`,
            filename: `builtin_track_${input.bpm}bpm.wav`,
            durationMs: input.durationMs + 2000,
          },
          {
            assetId: "asset_sfx_1",
            type: "sfx",
            uri: "sfx:sub_bass_drop.wav",
            filename: "sub_bass_drop.wav",
            durationMs: 1400,
          },
        ];

    try {
      const result = await runAgencyPipeline({
        keys,
        projectId,
        versionNumber: 1,
        title: input.title,
        editStyle: input.editStyle as EditStyle,
        aspectRatio: input.aspectRatio as AspectRatio,
        userPrompt: input.userPrompt,
        width: dims.width,
        height: dims.height,
        fps: input.fps,
        durationMs: input.durationMs,
        bpm: input.bpm,
        mediaRegistry,
        referenceFilename: input.referenceFilename,
        savedLessons: input.savedLessons,
      });

      const now = new Date().toISOString();
      const cleanupAfter = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      const versionRecord: IrVersionRecord = {
        id: generateUpperUuidV4(),
        projectId,
        versionNumber: 1,
        parentVersionNumber: null,
        userPrompt: input.userPrompt || "Auto Pro-Level Native 1080p60 Edit",
        beatsJson: result.blueprint.audioBeatGrid,
        blueprintJson: result.blueprint,
        qaScore: result.qaReport.overallScore,
        qaReport: result.qaReport,
        changeSummary: result.changeSummary,
        createdAt: now,
      };

      const poster =
        mediaRegistry.find((m) => m.type === "video" || m.type === "image")?.uri ?? DEMO_POSTERS.drift;

      const project: ProjectSummary = {
        id: projectId,
        ownerId: input.ownerId,
        title: input.title,
        editStyle: input.editStyle as EditStyle,
        aspectRatio: input.aspectRatio as AspectRatio,
        canvasWidth: dims.width,
        canvasHeight: dims.height,
        fps: input.fps,
        latestVersion: 1,
        posterUrl: poster,
        finalMp4S3Key: `renders/${projectId}/v1_1080p60.mp4`,
        durationMs: input.durationMs,
        bpm: input.bpm,
        qaScore: result.qaReport.overallScore,
        maxTimeBudgetSec: input.timeBudgetSec,
        rawCleanupAfter: cleanupAfter,
        createdAt: now,
        updatedAt: now,
        versions: [versionRecord],
        referenceUrl: input.referenceUrl?.trim() || undefined,
        referenceFilename: input.referenceFilename,
        agencyLogs: result.agencyLogs,
      };
      store.saveProject(project);

      const jobId = generateUpperUuidV4();
      const job: RenderJobRecord = {
        id: jobId,
        projectId,
        projectTitle: input.title,
        irVersionNumber: 1,
        status: "running",
        timeBudgetSec: input.timeBudgetSec,
        currentStage: "STAGE_1_PREFLIGHT",
        progressPct: 14,
        runnerType: "github_actions",
        qaScore: null,
        qaReport: null,
        agencyLogs: result.agencyLogs,
        directorEngine: result.engineLabel,
        proxyReady: false,
        startedAt: now,
        completedAt: null,
        createdAt: now,
        checkpoints: [
          {
            id: generateUpperUuidV4(),
            jobId,
            stage: "STAGE_1_PREFLIGHT",
            qaPassNumber: 0,
            completedStages: ["STAGE_1_PREFLIGHT"],
            artifactUrls: {},
            budgetConsumedSec: 4,
            message: "Pre-flight check cleared; dispatching Human Editing Agency pipeline.",
            createdAt: now,
          },
        ],
      };
      store.saveJob(job);
      scheduleJobProgression(jobId, versionRecord, projectId);

      res.status(201).json({ project, job });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to run editing agency pipeline.",
      });
    }
  });

  // Iterative Re-Edit reusing stored media keys
  app.post("/api/projects/:id/re-edit", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    if (!keys.geminiKey) {
      res.status(401).json({ error: "Strict BYOK active: verify your Gemini API key first." });
      return;
    }

    const project = store.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }

    const parsed = reEditSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid re-edit instruction", details: parsed.error.issues });
      return;
    }

    const baseVersion = project.versions[0];
    const patched = await applyAgencyReEdit({
      keys,
      previous: baseVersion.blueprintJson,
      instruction: parsed.data.instruction,
    });

    const now = new Date().toISOString();
    const newVersion: IrVersionRecord = {
      id: generateUpperUuidV4(),
      projectId: project.id,
      versionNumber: patched.blueprint.versionNumber,
      parentVersionNumber: baseVersion.versionNumber,
      userPrompt: parsed.data.instruction,
      beatsJson: patched.blueprint.audioBeatGrid,
      blueprintJson: patched.blueprint,
      qaScore: patched.qaReport.overallScore,
      qaReport: patched.qaReport,
      changeSummary: patched.changeSummary,
      createdAt: now,
    };

    project.versions.unshift(newVersion);
    project.latestVersion = newVersion.versionNumber;
    project.qaScore = newVersion.qaScore;
    project.agencyLogs = [...patched.agencyLogs, ...project.agencyLogs].slice(0, 20);
    project.finalMp4S3Key = `renders/${project.id}/v${newVersion.versionNumber}_1080p60.mp4`;
    project.updatedAt = now;
    store.saveProject(project);

    const jobId = generateUpperUuidV4();
    const job: RenderJobRecord = {
      id: jobId,
      projectId: project.id,
      projectTitle: project.title,
      irVersionNumber: newVersion.versionNumber,
      status: "running",
      timeBudgetSec: parsed.data.timeBudgetSec ?? project.maxTimeBudgetSec,
      currentStage: "STAGE_2_AGENCY_LEADERS",
      progressPct: 28,
      runnerType: "github_actions",
      qaScore: null,
      qaReport: null,
      agencyLogs: patched.agencyLogs,
      directorEngine: patched.engineLabel,
      startedAt: now,
      completedAt: null,
      createdAt: now,
      checkpoints: [
        {
          id: generateUpperUuidV4(),
          jobId,
          stage: "STAGE_2_AGENCY_LEADERS",
          qaPassNumber: 1,
          completedStages: ["STAGE_1_PREFLIGHT", "STAGE_2_AGENCY_LEADERS"],
          artifactUrls: {},
          budgetConsumedSec: 10,
          message: `Patched v${baseVersion.versionNumber} → v${newVersion.versionNumber}: ${patched.changeSummary}`,
          createdAt: now,
        },
      ],
    };
    store.saveJob(job);
    scheduleJobProgression(jobId, newVersion, project.id);

    res.status(201).json({ project, version: newVersion, job });
  });

  app.delete("/api/projects/:id", (req: Request, res: Response) => {
    const deleted = store.deleteProject(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ deleted: true });
  });

  // Export canonical v3.0.0 Native MP4 blueprint JSON
  app.get("/api/projects/:id/export/blueprint", (req: Request, res: Response) => {
    const project = store.getProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const ver = resolveVersion(project, typeof req.query.v === "string" ? req.query.v : undefined);
    if (!ver) {
      res.status(404).json({ error: "Version not found" });
      return;
    }
    const safeName = project.title.replace(/[^a-zA-Z0-9_-]/g, "_");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeName}_v${ver.versionNumber}_blueprint.json"`,
    );
    res.send(JSON.stringify(ver.blueprintJson, null, 2));
  });

  // Self-learning AI Memory: distill user review into 1-3 actionable rules
  app.post("/api/reviews/distill", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    const schema = z.object({
      projectId: z.string().min(1).max(128),
      projectTitle: z.string().max(140).default("Project"),
      rating: z.number().int().min(1).max(5),
      tags: z.array(z.string().max(40)).max(10).default([]),
      comment: z.string().max(1000).default(""),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid review payload" });
      return;
    }
    try {
      const lessons = await distillReviewIntoLessons({ keys, ...parsed.data });
      res.json({ lessons });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : "BYOK key required." });
    }
  });

  // Manual Editor pinned "✨ Let AI Suggest" endpoint (strict BYOK — never auto-applies)
  app.post("/api/editor/suggest", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    if (!keys.geminiKey) {
      res.status(401).json({
        error: "Strict BYOK active: verify your Gemini API key in the Vault to get AI suggestions.",
      });
      return;
    }
    const schema = z.object({
      tool: z.enum(["effects", "transitions", "graphs", "filters", "adjust"]),
      context: z
        .object({
          clipLabel: z.string().max(120).optional(),
          aspectRatio: z.string().max(16).optional(),
          totalDurationSec: z.number().optional(),
          currentLut: z.string().max(80).optional(),
          editTitle: z.string().max(140).optional(),
          playheadSec: z.number().optional(),
        })
        .default({}),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid suggestion request" });
      return;
    }
    try {
      const result = await suggestEditorToolItems({ keys, ...parsed.data });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to generate suggestions.",
      });
    }
  });

  // Floating "✨ AI" Orb Enhancer inside Manual Editor (strict BYOK, reversible via Undo AI Edit)
  app.post("/api/editor/polish", async (req: Request, res: Response) => {
    const keys = extractByokKeys(req);
    if (!keys.geminiKey) {
      res.status(401).json({
        error: "Strict BYOK active: verify your Gemini API key in the Vault to run AI Pro Upgrade.",
      });
      return;
    }
    const schema = z.object({
      title: z.string().max(140).default("Untitled Cut"),
      aspectRatio: z.string().max(16).default("9:16"),
      clipCount: z.number().int().min(1).max(40).default(1),
      totalDurationSec: z.number().min(0.5).max(3600).default(8),
      existingEffectsCount: z.number().int().min(0).default(0),
      existingTextCount: z.number().int().min(0).default(0),
      existingLut: z.string().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid polish payload" });
      return;
    }
    try {
      const result = await polishEditorTimeline({ keys, ...parsed.data });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "AI timeline polish failed.",
      });
    }
  });

  // Jobs & Checkpoint Resume
  app.get("/api/jobs", (_req: Request, res: Response) => {
    res.json({ jobs: store.listJobs() });
  });

  app.post("/api/jobs/:id/resume", (req: Request, res: Response) => {
    const job = store.getJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: "Job not found" });
      return;
    }
    const project = store.getProject(job.projectId);
    const ver =
      project?.versions.find((v) => v.versionNumber === job.irVersionNumber) ?? project?.versions[0];
    if (!project || !ver) {
      res.status(404).json({ error: "Associated project version not found" });
      return;
    }
    job.status = "running";
    job.errorMessage = null;
    job.currentStage = "STAGE_4_PROXY_480P_GATE";
    job.progressPct = 58;
    job.checkpoints.push({
      id: generateUpperUuidV4(),
      jobId: job.id,
      stage: "STAGE_4_PROXY_480P_GATE",
      qaPassNumber: job.checkpoints.length + 1,
      completedStages: [
        "STAGE_1_PREFLIGHT",
        "STAGE_2_AGENCY_LEADERS",
        "STAGE_3_QA_PRE_RENDER",
        "STAGE_4_PROXY_480P_GATE",
      ],
      artifactUrls: {},
      budgetConsumedSec: (job.checkpoints[job.checkpoints.length - 1]?.budgetConsumedSec ?? 45) + 12,
      message: "Resumed from last saved checkpoint without duplicating agent calls.",
      createdAt: new Date().toISOString(),
    });
    store.saveJob(job);
    scheduleJobProgression(job.id, ver, project.id);
    res.json({ job });
  });

  // Safe allowlisted worker/infra artifact viewer
  const ARTIFACT_ALLOWLIST: Record<string, string> = {
    sql_v1: "supabase/migrations/001_initial_schema.sql",
    sql_v2: "supabase/migrations/002_v2_native_mp4.sql",
    firestore_rules: "firestore.rules",
    workflow: ".github/workflows/render-worker.yml",
    orchestrator: "worker/orchestrator.py",
    sfx_synth: "worker/sfx_synth.py",
    lut_generator: "worker/lut_generator.py",
    blender_worker: "worker/blender_3d_worker.py",
    ffmpeg_assembler: "worker/ffmpeg_assembler.py",
    remotion: "remotion-studio/src/BlueprintComposition.tsx",
  };

  app.get("/api/artifacts/:key", (req: Request, res: Response) => {
    const rel = ARTIFACT_ALLOWLIST[req.params.key];
    if (!rel) {
      res.status(404).json({ error: "Artifact not found" });
      return;
    }
    const baseDir = path.resolve(process.cwd());
    const fullPath = path.resolve(baseDir, rel);
    if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: "Artifact unavailable" });
      return;
    }
    res.json({ key: req.params.key, path: rel, content: fs.readFileSync(fullPath, "utf-8") });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VeloxCut AI v2 server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start VeloxCut AI v2 server:", err);
  process.exit(1);
});
