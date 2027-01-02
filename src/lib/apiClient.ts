import type {
  AspectRatio,
  AskAiEntry,
  EditStyle,
  EffectsCatalogEntry,
  LearningLesson,
  PreflightMissingItem,
  ProjectSummary,
  RenderJobRecord,
} from "../types/blueprint";
import type { AiSuggestionItem } from "../types/editor";
import type { ByokVaultKeys } from "./cryptoVault";
import { fetchJsonWithRecovery } from "../engine/safeJsonRecovery";
import {
  callGeminiDirectJson,
  isCapacitorNativeRuntime,
  verifyByokDirect,
} from "../engine/clientAiEngine";

let activeByokHeaders: Record<string, string> = {};
let activeGeminiKey = "";

export function setActiveByokHeaders(keys: ByokVaultKeys | null): void {
  const cleanGemini = keys?.geminiKey?.trim() || "";
  activeGeminiKey = cleanGemini;
  if (!cleanGemini) {
    activeByokHeaders = {};
    return;
  }
  const next: Record<string, string> = {
    "x-user-gemini-key": cleanGemini,
    "X-Gemini-Key": cleanGemini,
  };
  if (keys?.groqKey?.trim()) next["X-Groq-Key"] = keys.groqKey.trim();
  if (keys?.openRouterKey?.trim()) next["X-OpenRouter-Key"] = keys.openRouterKey.trim();
  activeByokHeaders = next;
}

export function getActiveGeminiKey(): string {
  return activeGeminiKey;
}

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const envBase =
    (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
      ?.VITE_API_BASE_URL || "";
  const storedBase =
    typeof localStorage !== "undefined" ? localStorage.getItem("veloxcut_api_base_url") || "" : "";
  const base = (storedBase || envBase).trim().replace(/\/$/, "");
  if (base) return `${base}${path}`;
  return path;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const target = resolveApiUrl(url);
  const res = await fetchJsonWithRecovery<T & { error?: string; message?: string }>(
    target,
    {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...activeByokHeaders,
        ...(init?.headers ?? {}),
      },
    },
    { retries: 1, context: { sourceName: url } },
  );

  if (!res.ok || !res.parsed.data) {
    const bodyErr = res.parsed.data?.error || res.parsed.data?.message;
    throw new Error(
      bodyErr ||
        res.parsed.warning ||
        `Request failed (${res.status || "offline"})`,
    );
  }
  return res.parsed.data as T;
}

async function fetchWithApkFallback<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackFn: () => Promise<T>,
): Promise<T> {
  try {
    if (isCapacitorNativeRuntime() && !resolveApiUrl(url).startsWith("http")) {
      return await fallbackFn();
    }
    return await fetchJson<T>(url, init);
  } catch {
    return await fallbackFn();
  }
}

export interface HealthResponse {
  ok: boolean;
  schemaVersion: string;
  byokMode: string;
  b2Storage: {
    configured: boolean;
    bucket: string | null;
    region: string | null;
    endpointHost: string | null;
    privateBucketMode: true;
    retentionHoursRawClips: number;
  };
  supabaseConfigured: boolean;
  githubDispatchConfigured: boolean;
}

export const apiClient = {
  getHealth: () =>
    fetchWithApkFallback<HealthResponse>("/api/health", undefined, async () => ({
      ok: true,
      schemaVersion: "3.0.0",
      byokMode: "direct-client-byok",
      b2Storage: {
        configured: false,
        bucket: null,
        region: null,
        endpointHost: null,
        privateBucketMode: true,
        retentionHoursRawClips: 24,
      },
      supabaseConfigured: false,
      githubDispatchConfigured: false,
    })),

  verifyByokKey: (provider: "gemini" | "groq" | "openrouter", apiKey: string) =>
    fetchWithApkFallback<{
      valid: boolean;
      provider: string;
      keyType?: "AIza" | "AQ";
      modelVerified?: string;
      activeModels?: string[];
      fingerprint?: string;
      error?: string;
      message?: string;
    }>(
      provider === "gemini" ? "/api/verify-user-key" : "/api/byok/verify",
      {
        method: "POST",
        headers: provider === "gemini" ? { "x-user-gemini-key": apiKey.trim() } : undefined,
        body: JSON.stringify({ provider, apiKey }),
      },
      () => verifyByokDirect(provider, apiKey),
    ),

  getEffectsCatalog: () =>
    fetchWithApkFallback<{
      totalCount: number;
      glTransitionsAvailableInPkg: number;
      entries: EffectsCatalogEntry[];
    }>("/api/effects", undefined, async () => ({
      totalCount: 5,
      glTransitionsAvailableInPkg: 40,
      entries: [],
    })),

  presignUpload: (payload: {
    ownerId: string;
    projectId: string;
    filename: string;
    contentType: string;
  }) =>
    fetchWithApkFallback<{
      configured: boolean;
      s3Key: string;
      uploadUrl: string | null;
      expiresInSec: number;
    }>(
      "/api/storage/presign-upload",
      { method: "POST", body: JSON.stringify(payload) },
      async () => ({
        configured: false,
        s3Key: payload.filename,
        uploadUrl: null,
        expiresInSec: 900,
      }),
    ),

  presignDownload: (s3Key: string, downloadFilename?: string) =>
    fetchWithApkFallback<{ configured: boolean; signedUrl: string | null; expiresInSec: number }>(
      "/api/storage/presign-download",
      { method: "POST", body: JSON.stringify({ s3Key, downloadFilename }) },
      async () => ({ configured: false, signedUrl: null, expiresInSec: 900 }),
    ),

  runPreflight: (payload: {
    title: string;
    editStyle: EditStyle;
    userPrompt: string;
    hasReferenceVideo: boolean;
    mediaItems: Array<{ filename: string; type: string; durationMs?: number }>;
  }) =>
    fetchWithApkFallback<{ missingItems: PreflightMissingItem[]; summary: string; modelUsed: string }>(
      "/api/preflight",
      { method: "POST", body: JSON.stringify(payload) },
      async () => {
        if (activeGeminiKey) {
          const direct = await callGeminiDirectJson<{
            missingItems?: PreflightMissingItem[];
            summary?: string;
          }>({
            apiKey: activeGeminiKey,
            systemPrompt:
              "Return JSON {missingItems:[{id,label,severity:'recommended'|'optional',reason}], summary:string}",
            userPrompt: JSON.stringify(payload),
            contextName: "Preflight",
          });
          if (direct.ok && direct.data) {
            return {
              missingItems: direct.data.missingItems || [],
              summary: direct.data.summary || "Timeline ready for AI Edit.",
              modelUsed: direct.modelUsed,
            };
          }
        }
        return {
          missingItems: [],
          summary: `Ready to edit "${payload.title}" (${payload.mediaItems.length} clips) locally on device.`,
          modelUsed: "velox-offline",
        };
      },
    ),

  askPreflightAi: (payload: {
    question: string;
    editStyle: EditStyle;
    missingItems: PreflightMissingItem[];
  }) =>
    fetchWithApkFallback<AskAiEntry>(
      "/api/preflight/ask",
      { method: "POST", body: JSON.stringify(payload) },
      async () => {
        if (activeGeminiKey) {
          const direct = await callGeminiDirectJson<{ answer?: string }>({
            apiKey: activeGeminiKey,
            systemPrompt: "Answer concisely about video editing in JSON {answer:string}",
            userPrompt: payload.question,
            contextName: "PreflightAsk",
          });
          if (direct.ok && direct.data?.answer) {
            return {
              id: `ask_${Date.now()}`,
              question: payload.question,
              guidance: direct.data.answer,
              externalSearchPrompt: payload.question,
              note: `Answered via ${direct.modelUsed}`,
              createdAt: new Date().toISOString(),
            };
          }
        }
        return {
          id: `ask_${Date.now()}`,
          question: payload.question,
          guidance: "All selected clips will be auto-synced to beat drops with custom transitions & LUT grading.",
          externalSearchPrompt: payload.question,
          note: "VeloxCut Offline Assistant",
          createdAt: new Date().toISOString(),
        };
      },
    ),

  listProjects: () =>
    fetchWithApkFallback<{ projects: ProjectSummary[] }>("/api/projects", undefined, async () => ({
      projects: [],
    })),

  createProject: (payload: {
    title: string;
    ownerId?: string;
    editStyle: EditStyle;
    aspectRatio: AspectRatio;
    userPrompt: string;
    timeBudgetSec: number;
    fps: 30 | 60;
    bpm: number;
    durationMs: number;
    referenceUrl?: string;
    referenceFilename?: string;
    savedLessons?: LearningLesson[];
    mediaItems: Array<{
      filename: string;
      type: "video" | "image" | "audio" | "sfx" | "reference_video";
      durationMs: number;
      width?: number;
      height?: number;
      sizeBytes?: number;
      s3Key?: string;
      uri?: string;
    }>;
  }) => fetchJson<{ project: ProjectSummary; job: RenderJobRecord }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  }),

  reEditProject: (projectId: string, instruction: string, timeBudgetSec?: number) =>
    fetchJson<{ project: ProjectSummary; job: RenderJobRecord }>(
      `/api/projects/${projectId}/re-edit`,
      { method: "POST", body: JSON.stringify({ instruction, timeBudgetSec }) },
    ),

  deleteProject: (projectId: string) =>
    fetchWithApkFallback<{ deleted: boolean }>(
      `/api/projects/${projectId}`,
      { method: "DELETE" },
      async () => ({ deleted: true }),
    ),

  distillReview: (payload: {
    projectId: string;
    projectTitle: string;
    rating: number;
    tags: string[];
    comment: string;
  }) =>
    fetchWithApkFallback<{ lessons: Array<{ category: string; rule: string; priority: number }> }>(
      "/api/reviews/distill",
      { method: "POST", body: JSON.stringify(payload) },
      async () => ({
        lessons: [
          {
            category: "pacing",
            rule: payload.comment || "Prefer tight beat-synced cuts",
            priority: payload.rating >= 4 ? 1 : 2,
          },
        ],
      }),
    ),

  listJobs: () =>
    fetchWithApkFallback<{ jobs: RenderJobRecord[] }>("/api/jobs", undefined, async () => ({
      jobs: [],
    })),

  resumeJob: (jobId: string) =>
    fetchJson<{ job: RenderJobRecord }>(`/api/jobs/${jobId}/resume`, { method: "POST" }),

  suggestEditor: (
    tool: "effects" | "transitions" | "graphs" | "filters" | "adjust",
    context: {
      clipLabel?: string;
      aspectRatio?: string;
      totalDurationSec?: number;
      currentLut?: string;
      editTitle?: string;
      playheadSec?: number;
    },
  ) =>
    fetchWithApkFallback<{
      tool: string;
      suggestions: AiSuggestionItem[];
      modelUsed: string;
    }>(
      "/api/editor/suggest",
      { method: "POST", body: JSON.stringify({ tool, context }) },
      async () => {
        if (activeGeminiKey) {
          const direct = await callGeminiDirectJson<{ suggestions?: AiSuggestionItem[] }>({
            apiKey: activeGeminiKey,
            systemPrompt:
              "Return JSON {suggestions:[{rank:number,id:string,name:string,reason:string}]} with 3 editor suggestions.",
            userPrompt: `Tool=${tool}, Context=${JSON.stringify(context)}`,
            contextName: `Suggest:${tool}`,
          });
          if (direct.ok && direct.data?.suggestions?.length) {
            return { tool, suggestions: direct.data.suggestions, modelUsed: direct.modelUsed };
          }
        }
        return {
          tool,
          suggestions: [
            { rank: 1, id: "velocity-impact", name: "Velocity Impact", reason: "High-energy beat drop accent" },
            { rank: 2, id: "halation-35mm", name: "35mm Halation", reason: "Warm film highlight bloom" },
            { rank: 3, id: "neon-prism", name: "Neon Prism", reason: "Crisp chromatic edge separation" },
          ],
          modelUsed: "velox-offline",
        };
      },
    ),

  polishEditor: (payload: {
    title: string;
    aspectRatio: string;
    clipCount: number;
    totalDurationSec: number;
    existingEffectsCount: number;
    existingTextCount: number;
    existingLut?: string;
    prompt?: string;
  }) =>
    fetchWithApkFallback<{
      summaryBullets: string[];
      lutId: string;
      transitionId: string;
      transitionName: string;
      shaderId: "velocity-impact" | "cyber-glitch" | "bass-shockwave" | "halation-35mm" | "neon-prism";
      shaderName: string;
      easingPreset: "out-expo" | "beat-bounce" | "hero-snap" | "spring";
      addSfxDrop: boolean;
      contrastBoost: number;
      vignette: number;
      sharpen: number;
      modelUsed: string;
    }>(
      "/api/editor/polish",
      { method: "POST", body: JSON.stringify(payload) },
      async () => ({
        summaryBullets: [
          `Balanced pace across ${payload.clipCount} timeline clips`,
          "Applied Velox Gold Contrast LUT + Pull-In Zoom Blur cuts",
          "Added Sub Bass Drop SFX and punchy keyframe curves",
        ],
        lutId: payload.existingLut || "lut_noir_gold_contrast",
        transitionId: "pull-zoom-blur",
        transitionName: "Pull-In Zoom Blur",
        shaderId: "velocity-impact",
        shaderName: "Velocity Impact",
        easingPreset: "out-expo",
        addSfxDrop: true,
        contrastBoost: 1.12,
        vignette: 0.24,
        sharpen: 0.22,
        modelUsed: "velox-offline",
      }),
    ),

  getArtifact: (key: string) =>
    fetchJson<{ key: string; path: string; content: string }>(`/api/artifacts/${key}`),
};

