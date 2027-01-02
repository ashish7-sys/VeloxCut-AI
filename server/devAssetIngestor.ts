/**
 * VeloxCut AI — Developer Secret Drive-to-B2 Live Asset Ingestor
 * - Strict no-delete policy on Backblaze B2 (`immutable-assets/`)
 * - Password-protected via server-side `DEV_ADMIN_PASSWORD` (or one-time scrypt-hashed claim)
 * - Races ALL active free-tier Gemini models in parallel (`Promise.any`) with deterministic fallback
 * - Strict SSRF host allowlist (Google Drive HTTPS only) & ZIP path-traversal guards
 * - Zero hardcoded passwords or API keys
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { GoogleGenAI } from "@google/genai";
import type { SyncableAssetKind } from "../src/sync/liveAssetSync";
import {
  extractGoogleDriveFileIdsFromHtml,
  isHtmlPayload,
  safeParseOrRecoverJson,
} from "../src/engine/safeJsonRecovery";
import {
  buildVaultProcessSteps,
  type VaultPackageEntry,
} from "../src/engine/vaultIngestQueue";
import { getB2Status, uploadImmutableAssetToB2 } from "./storageB2";

export const DEV_ASSET_CATEGORIES: readonly SyncableAssetKind[] = [
  "effect",
  "transition",
  "filter",
  "lut",
  "text-style",
  "text-animation",
  "clip-animation",
  "sfx",
  "speed-curve",
  "overlay",
] as const;

export const DEV_FREE_TIER_RACE_MODELS = [
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
] as const;

export interface StoredLiveAsset {
  id: string;
  kind: SyncableAssetKind;
  name: string;
  category: string;
  version: number;
  s3Key: string;
  sha256: string;
  sizeBytes: number;
  sourcePath: string;
  sourceUrl?: string;
  b2Uploaded: boolean;
  immutable: true;
  updatedAtIso: string;
  payload: Record<string, unknown>;
}

interface PersistedCatalogFile {
  manifestVersion: number;
  updatedAtIso: string;
  assets: StoredLiveAsset[];
}

interface AdminCredentialFile {
  saltHex: string;
  hashHex: string;
  claimedAtIso: string;
}

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const CATALOG_FILE = path.resolve(DATA_DIR, "live_asset_catalog.json");
const PACKAGES_FILE = path.resolve(DATA_DIR, "live_asset_packages.json");
const ADMIN_CRED_FILE = path.resolve(DATA_DIR, "dev_admin_cred.json");

const ALLOWED_DRIVE_HOSTS = new Set([
  "drive.google.com",
  "docs.google.com",
  "drive.usercontent.google.com",
]);

const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
const MAX_ZIP_ENTRIES = 150;
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

const SEED_ASSETS: StoredLiveAsset[] = [
  {
    id: "fx_sync_velocity_flash",
    kind: "effect",
    name: "Hyper Velocity Flash",
    category: "Velocity",
    version: 2,
    s3Key: "catalog/effects/hyper_velocity_flash.json",
    sha256: "b19c0a21e7",
    sizeBytes: 184,
    sourcePath: "effects/hyper_velocity_flash.json",
    b2Uploaded: false,
    immutable: true,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    payload: {
      id: "fx_sync_velocity_flash",
      shaderBase: "velocity-impact",
      defaults: { zoomBlur: 0.84, shakeFreq: 58, exposureFlash: 0.72, rgbSplit: 0.018 },
    },
  },
  {
    id: "fx_sync_neon_halation",
    kind: "effect",
    name: "Obsidian Neon Halation",
    category: "Neon",
    version: 2,
    s3Key: "catalog/effects/obsidian_neon_halation.json",
    sha256: "c84d22f911",
    sizeBytes: 196,
    sourcePath: "effects/obsidian_neon_halation.json",
    b2Uploaded: false,
    immutable: true,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    payload: {
      id: "fx_sync_neon_halation",
      shaderBase: "halation-35mm",
      defaults: { threshold: 0.48, glowRadius: 0.032, warmth: 0.85, flare: 1.45, grain: 0.08 },
    },
  },
  {
    id: "tr_sync_warp_punch",
    kind: "transition",
    name: "Warp Speed Punch",
    category: "Zoom",
    version: 2,
    s3Key: "catalog/transitions/warp_speed_punch.json",
    sha256: "d41e77ab02",
    sizeBytes: 112,
    sourcePath: "transitions/warp_speed_punch.json",
    b2Uploaded: false,
    immutable: true,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    payload: { id: "tr_sync_warp_punch", effectId: "pull-zoom-blur", defaultDurationSec: 0.24 },
  },
  {
    id: "lut_sync_cyber_obsidian",
    kind: "lut",
    name: "Cyber Obsidian",
    category: "Phonk",
    version: 2,
    s3Key: "catalog/luts/cyber_obsidian.cube",
    sha256: "e92b10ff44",
    sizeBytes: 158,
    sourcePath: "luts/cyber_obsidian.cube",
    b2Uploaded: false,
    immutable: true,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    payload: {
      id: "lut_sync_cyber_obsidian",
      cssFilter: "contrast(1.26) saturate(1.12) hue-rotate(-10deg) brightness(0.92)",
      swatch: "linear-gradient(135deg,#06b6d4,#0f172a)",
    },
  },
  {
    id: "anim_sync_elastic_snap",
    kind: "clip-animation",
    name: "Elastic Beat Snap",
    category: "Combo",
    version: 2,
    s3Key: "catalog/animations/elastic_beat_snap.json",
    sha256: "f18a66ce31",
    sizeBytes: 108,
    sourcePath: "clip-animations/elastic_beat_snap.json",
    b2Uploaded: false,
    immutable: true,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    payload: { id: "anim_sync_elastic_snap", mode: "combo", easing: "beat-bounce" },
  },
  {
    id: "txt_sync_chrome_3d",
    kind: "text-style",
    name: "Chrome 3D Glow",
    category: "3D",
    version: 2,
    s3Key: "catalog/text-styles/chrome_3d_glow.json",
    sha256: "a73f91de80",
    sizeBytes: 104,
    sourcePath: "text-styles/chrome_3d_glow.json",
    b2Uploaded: false,
    immutable: true,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    payload: { id: "txt_sync_chrome_3d", colorHex: "#67e8f9", glowStrength: 0.92 },
  },
];

// Ephemeral in-memory session tokens & optional runtime-only dev Gemini key override
const activeSessions = new Map<string, number>();
let runtimeDevGeminiKey = "";

export interface SectionProgressItem {
  kind: SyncableAssetKind;
  label: string;
  total: number;
  completed: number;
  remaining: number;
  percent: number;
  status: "idle" | "running" | "done" | "error";
  currentItem: string;
  modelUsed: string;
}

export interface IngestProgressSnapshot {
  status: "idle" | "running" | "completed" | "error";
  sourceLabel: string;
  totalItems: number;
  completedItems: number;
  remainingItems: number;
  overallPercent: number;
  b2UploadedCount: number;
  activeModels: string[];
  lastModelUsed: string;
  startedAtIso: string | null;
  finishedAtIso: string | null;
  errorMessage: string | null;
  sections: Record<SyncableAssetKind, SectionProgressItem>;
}

const SECTION_LABELS: Record<SyncableAssetKind, string> = {
  effect: "Effects",
  transition: "Transitions",
  filter: "Filters",
  lut: "LUTs",
  "text-style": "Text Styles",
  "text-animation": "Text Animations",
  "clip-animation": "Clip Animations",
  sfx: "SFX",
  "speed-curve": "Speed Curves",
  overlay: "Overlays",
};

export function createInitialIngestProgress(
  sourceLabel = "",
  countsByKind: Partial<Record<SyncableAssetKind, number>> = {},
  activeModels: readonly string[] = DEV_FREE_TIER_RACE_MODELS,
): IngestProgressSnapshot {
  const sections = {} as Record<SyncableAssetKind, SectionProgressItem>;
  let totalItems = 0;
  for (const kind of DEV_ASSET_CATEGORIES) {
    const count = Math.max(0, countsByKind[kind] ?? 0);
    totalItems += count;
    sections[kind] = {
      kind,
      label: SECTION_LABELS[kind],
      total: count,
      completed: 0,
      remaining: count,
      percent: count === 0 ? 100 : 0,
      status: count === 0 ? "idle" : "running",
      currentItem: "",
      modelUsed: "",
    };
  }
  return {
    status: totalItems > 0 ? "running" : "idle",
    sourceLabel,
    totalItems,
    completedItems: 0,
    remainingItems: totalItems,
    overallPercent: totalItems === 0 ? 0 : 0,
    b2UploadedCount: 0,
    activeModels: [...activeModels],
    lastModelUsed: "",
    startedAtIso: totalItems > 0 ? new Date().toISOString() : null,
    finishedAtIso: null,
    errorMessage: null,
    sections,
  };
}

export function recalcIngestProgressTotals(
  snap: IngestProgressSnapshot,
): IngestProgressSnapshot {
  let total = 0;
  let completed = 0;
  for (const kind of DEV_ASSET_CATEGORIES) {
    const sec = snap.sections[kind];
    sec.remaining = Math.max(0, sec.total - sec.completed);
    sec.percent = sec.total === 0 ? 100 : Math.min(100, Math.round((sec.completed / sec.total) * 100));
    total += sec.total;
    completed += sec.completed;
  }
  snap.totalItems = total;
  snap.completedItems = completed;
  snap.remainingItems = Math.max(0, total - completed);
  snap.overallPercent = total === 0 ? 0 : Math.min(100, Math.round((completed / total) * 100));
  return snap;
}

let liveProgressState: IngestProgressSnapshot = createInitialIngestProgress();

export function getLiveIngestProgress(): IngestProgressSnapshot {
  return {
    ...liveProgressState,
    activeModels: [...liveProgressState.activeModels],
    sections: Object.fromEntries(
      DEV_ASSET_CATEGORIES.map((k) => [k, { ...liveProgressState.sections[k] }]),
    ) as Record<SyncableAssetKind, SectionProgressItem>,
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function isPathSafeZipEntry(entryPath: string): boolean {
  if (!entryPath || entryPath.length > 320) return false;
  if (entryPath.includes("\0")) return false;
  if (entryPath.startsWith("/") || entryPath.startsWith("\\")) return false;
  const normalized = entryPath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  if (segments.some((s) => s === "..")) return false;
  if (/^[a-zA-Z]:/.test(normalized)) return false;
  return true;
}

export function hashPasswordScrypt(password: string, existingSaltHex?: string): {
  saltHex: string;
  hashHex: string;
} {
  const salt = existingSaltHex
    ? Buffer.from(existingSaltHex, "hex")
    : crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return {
    saltHex: salt.toString("hex"),
    hashHex: derived.toString("hex"),
  };
}

export function verifyPasswordTimingSafe(
  candidate: string,
  saltHex: string,
  expectedHashHex: string,
): boolean {
  try {
    const derived = crypto.scryptSync(candidate, Buffer.from(saltHex, "hex"), 64);
    const expected = Buffer.from(expectedHashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function readClaimedAdminCred(): AdminCredentialFile | null {
  try {
    if (!fs.existsSync(ADMIN_CRED_FILE)) return null;
    const raw = fs.readFileSync(ADMIN_CRED_FILE, "utf-8");
    const parsed = JSON.parse(raw) as AdminCredentialFile;
    if (parsed?.saltHex && parsed?.hashHex) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function getDevAuthStatus(): {
  envConfigured: boolean;
  claimed: boolean;
  needsSetup: boolean;
  devKeyConfigured: boolean;
  b2Configured: boolean;
} {
  const envPass = process.env.DEV_ADMIN_PASSWORD?.trim() || "";
  const claimed = readClaimedAdminCred() !== null;
  const envConfigured = envPass.length > 0;
  return {
    envConfigured,
    claimed,
    needsSetup: !envConfigured && !claimed,
    devKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim() || runtimeDevGeminiKey),
    b2Configured: getB2Status().configured,
  };
}

export function claimFirstRunAdminPassword(password: string): {
  ok: boolean;
  token?: string;
  error?: string;
} {
  const status = getDevAuthStatus();
  if (!status.needsSetup) {
    return { ok: false, error: "Developer password is already configured." };
  }
  const clean = password.trim();
  if (clean.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters." };
  }
  ensureDataDir();
  const { saltHex, hashHex } = hashPasswordScrypt(clean);
  const record: AdminCredentialFile = {
    saltHex,
    hashHex,
    claimedAtIso: new Date().toISOString(),
  };
  fs.writeFileSync(ADMIN_CRED_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
  const token = issueDevSessionToken();
  return { ok: true, token };
}

export function verifyDevAdminPassword(password: string): {
  ok: boolean;
  token?: string;
  error?: string;
} {
  const candidate = password.trim();
  if (!candidate) return { ok: false, error: "Password is required." };

  const envPass = process.env.DEV_ADMIN_PASSWORD?.trim() || "";
  if (envPass) {
    const bufA = Buffer.from(crypto.createHash("sha256").update(candidate).digest());
    const bufB = Buffer.from(crypto.createHash("sha256").update(envPass).digest());
    if (crypto.timingSafeEqual(bufA, bufB)) {
      return { ok: true, token: issueDevSessionToken() };
    }
    return { ok: false, error: "Incorrect password." };
  }

  const cred = readClaimedAdminCred();
  if (!cred) {
    return { ok: false, error: "Developer password not initialized yet." };
  }
  if (verifyPasswordTimingSafe(candidate, cred.saltHex, cred.hashHex)) {
    return { ok: true, token: issueDevSessionToken() };
  }
  return { ok: false, error: "Incorrect password." };
}

function issueDevSessionToken(): string {
  const token = crypto.randomBytes(32).toString("hex");
  activeSessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

export function isValidDevSessionToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  if (!token) return false;
  const expiresAt = activeSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

export function setRuntimeDevGeminiKey(apiKey: string): void {
  runtimeDevGeminiKey = apiKey.trim();
}

export function getActiveDevGeminiKey(): string {
  return (process.env.GEMINI_API_KEY?.trim() || runtimeDevGeminiKey || "").trim();
}

/**
 * Loads the server-persisted immutable live asset catalog.
 */
export function loadLiveAssetCatalog(): PersistedCatalogFile {
  try {
    if (fs.existsSync(CATALOG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CATALOG_FILE, "utf-8")) as PersistedCatalogFile;
      if (parsed && Array.isArray(parsed.assets)) {
        return parsed;
      }
    }
  } catch {
    // Fall back to default seeded catalog
  }
  return {
    manifestVersion: 2,
    updatedAtIso: "2026-12-30T00:00:00.000Z",
    assets: SEED_ASSETS.map((a) => ({ ...a })),
  };
}

/**
 * Append/upsert-only persistence: existing assets are NEVER removed.
 */
function saveImmutableCatalog(next: PersistedCatalogFile): void {
  ensureDataDir();
  fs.writeFileSync(CATALOG_FILE, JSON.stringify(next, null, 2), "utf-8");
}

export function appendImmutableAssetsToCatalog(
  incoming: StoredLiveAsset[],
): PersistedCatalogFile {
  const current = loadLiveAssetCatalog();
  const byId = new Map<string, StoredLiveAsset>();
  for (const existing of current.assets) {
    byId.set(existing.id, existing);
  }
  let addedOrUpdated = 0;
  for (const item of incoming) {
    const prev = byId.get(item.id);
    if (!prev || prev.sha256 !== item.sha256) {
      addedOrUpdated += 1;
    }
    byId.set(item.id, {
      ...item,
      immutable: true,
      version: prev ? prev.version + 1 : current.manifestVersion + 1,
    });
  }
  if (addedOrUpdated === 0) return current;

  const updated: PersistedCatalogFile = {
    manifestVersion: current.manifestVersion + 1,
    updatedAtIso: new Date().toISOString(),
    assets: Array.from(byId.values()),
  };
  saveImmutableCatalog(updated);
  return updated;
}

export function loadVaultPackagesHistory(): VaultPackageEntry[] {
  try {
    if (fs.existsSync(PACKAGES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PACKAGES_FILE, "utf-8")) as VaultPackageEntry[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore corrupt cache and start clean
  }
  return [];
}

export function recordVaultPackageEntry(entry: VaultPackageEntry): VaultPackageEntry[] {
  ensureDataDir();
  const prev = loadVaultPackagesHistory().filter((p) => p.id !== entry.id);
  const next = [entry, ...prev].slice(0, 60);
  fs.writeFileSync(PACKAGES_FILE, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

export interface ParsedDriveUrl {
  kind: "file" | "folder";
  id: string;
  directDownloadUrl: string | null;
  canonicalUrl: string;
}

/**
 * Strict SSRF-safe Google Drive link parser.
 * Only permits HTTPS links on Google Drive allowlisted hosts.
 */
export function parseGoogleDriveUrl(rawUrl: string): ParsedDriveUrl | null {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (!ALLOWED_DRIVE_HOSTS.has(parsed.hostname.toLowerCase())) return null;

  // Reject any credentials or suspicious ports
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== "443") return null;

  const pathStr = parsed.pathname;

  const folderMatch = pathStr.match(/\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch?.[1]) {
    const id = folderMatch[1];
    return {
      kind: "folder",
      id,
      directDownloadUrl: null,
      canonicalUrl: `https://drive.google.com/drive/folders/${id}`,
    };
  }

  const fileMatch = pathStr.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch?.[1]) {
    const id = fileMatch[1];
    return {
      kind: "file",
      id,
      directDownloadUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
      canonicalUrl: `https://drive.google.com/file/d/${id}/view`,
    };
  }

  const qId = parsed.searchParams.get("id");
  if (qId && /^[a-zA-Z0-9_-]{10,}$/.test(qId)) {
    return {
      kind: "file",
      id: qId,
      directDownloadUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(qId)}&export=download&confirm=t`,
      canonicalUrl: `https://drive.google.com/file/d/${qId}/view`,
    };
  }

  return null;
}

/**
 * Deterministic fallback classifier mapping file paths/extensions into the 10 VeloxCut asset kinds.
 */
export function classifyAssetEntryDeterministic(
  entryPath: string,
): { kind: SyncableAssetKind; category: string; name: string } {
  const lower = entryPath.toLowerCase().replace(/\\/g, "/");
  const baseName = lower.split("/").pop() || "asset";
  const cleanTitle = baseName
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim()
    .slice(0, 48) || "Pro Asset";

  if (lower.includes("transition") || lower.includes("/tr_") || lower.endsWith(".gltransition")) {
    return { kind: "transition", category: "Motion", name: cleanTitle };
  }
  if (lower.endsWith(".cube") || lower.endsWith(".3dl") || lower.includes("lut")) {
    return { kind: "lut", category: "Color Grade", name: cleanTitle };
  }
  if (lower.includes("filter") || lower.includes("preset") || lower.includes("grade")) {
    return { kind: "filter", category: "Cinema", name: cleanTitle };
  }
  if (
    lower.endsWith(".mp3") ||
    lower.endsWith(".wav") ||
    lower.endsWith(".m4a") ||
    lower.endsWith(".ogg") ||
    lower.includes("sfx") ||
    lower.includes("sound")
  ) {
    return { kind: "sfx", category: "SFX", name: cleanTitle };
  }
  if (lower.includes("text") && lower.includes("anim")) {
    return { kind: "text-animation", category: "Motion Text", name: cleanTitle };
  }
  if (lower.includes("text") || lower.includes("font") || lower.includes("caption") || lower.includes("title")) {
    return { kind: "text-style", category: "Typography", name: cleanTitle };
  }
  if (lower.includes("speed") || lower.includes("curve") || lower.includes("ramp")) {
    return { kind: "speed-curve", category: "Velocity", name: cleanTitle };
  }
  if (lower.includes("anim") || lower.includes("combo") || lower.includes("keyframe")) {
    return { kind: "clip-animation", category: "Combo", name: cleanTitle };
  }
  if (lower.includes("overlay") || lower.includes("sticker") || lower.includes("flare") || lower.includes("leak")) {
    return { kind: "overlay", category: "Overlay", name: cleanTitle };
  }
  return { kind: "effect", category: "VFX", name: cleanTitle };
}

interface ClassificationResult {
  items: Array<{
    path: string;
    kind: SyncableAssetKind;
    category: string;
    name: string;
  }>;
  modelUsed: string;
  latencyMs: number;
  usedFallback: boolean;
}

/**
 * Races ALL active free-tier Gemini models in parallel (`Promise.any`) for lowest latency,
 * with automatic deterministic fallback so classification never fails.
 */
async function classifyWithParallelFreeTierRace(
  entryPaths: string[],
  apiKey: string,
): Promise<ClassificationResult> {
  const startedAt = Date.now();
  const samplePaths = entryPaths.slice(0, 80);

  if (!apiKey) {
    return {
      items: samplePaths.map((p) => ({ path: p, ...classifyAssetEntryDeterministic(p) })),
      modelUsed: "local-rule-classifier",
      latencyMs: Date.now() - startedAt,
      usedFallback: true,
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `Classify each VeloxCut video editor asset file path into JSON array items:
Allowed kinds ONLY: ${DEV_ASSET_CATEGORIES.join(", ")}.
Return strict JSON array ONLY (no markdown):
[{"path":"...","kind":"effect","category":"Short category","name":"Clean Display Name"}]
Files:
${samplePaths.map((p) => `- ${p}`).join("\n")}`;

  const racePromises = DEV_FREE_TIER_RACE_MODELS.map(async (modelName) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const interaction = await ai.interactions.create({
        model: modelName,
        input: prompt,
      });
      const text =
        (interaction as { outputs?: Array<{ text?: string }> }).outputs
          ?.map((o) => o.text || "")
          .join("") || "";
      const recovered = safeParseOrRecoverJson<
        Array<{
          path?: string;
          kind?: string;
          category?: string;
          name?: string;
        }>
      >(text, { sourceName: `Gemini:${modelName}` });
      const parsed = recovered.ok ? recovered.data : null;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error(`Invalid or empty classification array from ${modelName}`);
      }
      const allowedSet = new Set<string>(DEV_ASSET_CATEGORIES);
      const map = new Map<string, { kind: SyncableAssetKind; category: string; name: string }>();
      for (const row of parsed) {
        if (!row.path) continue;
        const det = classifyAssetEntryDeterministic(row.path);
        const kind = row.kind && allowedSet.has(row.kind) ? (row.kind as SyncableAssetKind) : det.kind;
        map.set(row.path, {
          kind,
          category: String(row.category || det.category).slice(0, 28),
          name: String(row.name || det.name).slice(0, 48),
        });
      }
      return {
        modelName,
        items: samplePaths.map((p) => ({
          path: p,
          ...(map.get(p) ?? classifyAssetEntryDeterministic(p)),
        })),
      };
    } finally {
      clearTimeout(timer);
    }
  });

  try {
    const winner = await Promise.any(racePromises);
    return {
      items: winner.items,
      modelUsed: winner.modelName,
      latencyMs: Date.now() - startedAt,
      usedFallback: false,
    };
  } catch {
    return {
      items: samplePaths.map((p) => ({ path: p, ...classifyAssetEntryDeterministic(p) })),
      modelUsed: "deterministic-fallback",
      latencyMs: Date.now() - startedAt,
      usedFallback: true,
    };
  }
}

export interface IngestAssetsSummary {
  ok: boolean;
  manifestVersion: number;
  addedCount: number;
  recoveredCount: number;
  skippedCount: number;
  recoveryLogs: string[];
  modelUsed: string;
  latencyMs: number;
  usedFallback: boolean;
  b2Configured: boolean;
  b2UploadedCount: number;
  countsByKind: Partial<Record<SyncableAssetKind, number>>;
  assets: Array<Omit<StoredLiveAsset, "payload">>;
  packageEntry?: VaultPackageEntry;
  notice?: string;
  warning?: string;
  isDriveFolderRestricted?: boolean;
}

function makeContentType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".glsl") || lower.endsWith(".frag") || lower.endsWith(".vert")) return "text/plain";
  if (lower.endsWith(".cube") || lower.endsWith(".3dl")) return "text/plain";
  return "application/octet-stream";
}

function isTextAssetExt(filename: string): boolean {
  return /\.(json|glsl|frag|vert|cube|3dl|css|txt|md|js|ts|xml|svg)$/i.test(filename);
}

/**
 * Ingests a raw ZIP buffer (from Google Drive direct download or direct dev upload),
 * extracts safely, races all free-tier Gemini models to classify into the 10 asset kinds,
 * stores permanently in Backblaze B2 (`immutable-assets/`), and bumps the live sync manifest.
 */
export async function ingestZipBufferToLiveCatalog(params: {
  zipBuffer: Buffer;
  sourceName: string;
  sourceUrl?: string;
  sourceType?: "zip" | "link";
}): Promise<IngestAssetsSummary> {
  const zip = await JSZip.loadAsync(params.zipBuffer);
  const validEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];

  for (const [entryPath, obj] of Object.entries(zip.files)) {
    if (obj.dir) continue;
    if (entryPath.includes("__MACOSX") || entryPath.endsWith(".DS_Store")) continue;
    if (!isPathSafeZipEntry(entryPath)) continue;
    validEntries.push({ path: entryPath, entry: obj });
    if (validEntries.length >= MAX_ZIP_ENTRIES) break;
  }

  if (validEntries.length === 0) {
    throw new Error("ZIP archive contained no valid asset files.");
  }

  const classification = await classifyWithParallelFreeTierRace(
    validEntries.map((e) => e.path),
    getActiveDevGeminiKey(),
  );

  const classMap = new Map(classification.items.map((item) => [item.path, item]));
  const buckets = new Map<SyncableAssetKind, Array<{ path: string; entry: JSZip.JSZipObject }>>();
  const initialCounts: Partial<Record<SyncableAssetKind, number>> = {};

  for (const kind of DEV_ASSET_CATEGORIES) {
    buckets.set(kind, []);
  }
  for (const item of validEntries) {
    const meta = classMap.get(item.path) ?? classifyAssetEntryDeterministic(item.path);
    buckets.get(meta.kind)!.push(item);
    initialCounts[meta.kind] = (initialCounts[meta.kind] ?? 0) + 1;
  }

  // Initialize live equal-priority 10-section parallel progress tracker
  liveProgressState = createInitialIngestProgress(
    params.sourceName,
    initialCounts,
    DEV_FREE_TIER_RACE_MODELS,
  );
  liveProgressState.lastModelUsed = classification.modelUsed;

  const storedItems: StoredLiveAsset[] = [];
  const countsByKind: Partial<Record<SyncableAssetKind, number>> = {};
  let b2UploadedCount = 0;
  let recoveredCount = 0;
  let skippedCount = 0;
  const recoveryLogs: string[] = [];
  let totalUncompressed = 0;

  // Execute ALL 10 asset sections simultaneously in parallel with EQUAL priority & fault isolation
  await Promise.allSettled(
    DEV_ASSET_CATEGORIES.map(async (sectionKind) => {
      const items = buckets.get(sectionKind) || [];
      const sec = liveProgressState.sections[sectionKind];
      if (items.length === 0) {
        sec.status = "idle";
        sec.modelUsed = classification.modelUsed;
        return;
      }

      sec.status = "running";
      sec.modelUsed = classification.modelUsed;

      for (const item of items) {
        const baseName = item.path.split("/").pop() || "asset";
        try {
          sec.currentItem = baseName;
          const buf = await item.entry.async("nodebuffer");
          totalUncompressed += buf.byteLength;
          if (totalUncompressed > MAX_DOWNLOAD_BYTES) {
            skippedCount += 1;
            recoveryLogs.push(`Skipped ${baseName}: 50MB cap reached`);
            sec.completed += 1;
            recalcIngestProgressTotals(liveProgressState);
            continue;
          }

          const meta = classMap.get(item.path) ?? classifyAssetEntryDeterministic(item.path);
          const sha256 = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
          const idSlug = baseName
            .replace(/\.[^/.]+$/, "")
            .replace(/[^a-zA-Z0-9]+/g, "_")
            .toLowerCase()
            .slice(0, 32);
          const assetId = `${meta.kind.replace(/-/g, "_")}_${idSlug}_${sha256.slice(0, 6)}`;

          let payload: Record<string, unknown> = {
            id: assetId,
            kind: meta.kind,
            name: meta.name,
            category: meta.category,
            filename: baseName,
            sizeBytes: buf.byteLength,
          };

          if (isTextAssetExt(baseName) && buf.byteLength <= 128 * 1024) {
            const text = buf.toString("utf-8");
            if (baseName.toLowerCase().endsWith(".json")) {
              const recovered = safeParseOrRecoverJson<Record<string, unknown>>(text, {
                sourceName: baseName,
                filename: baseName,
                section: meta.kind,
                allowDerivedAsset: true,
              });
              if (recovered.ok && recovered.data && !Array.isArray(recovered.data)) {
                payload = { ...payload, ...recovered.data };
                if (recovered.recovered) {
                  recoveredCount += 1;
                  recoveryLogs.push(`Auto-repaired JSON in ${baseName}`);
                }
              } else {
                recoveredCount += 1;
                recoveryLogs.push(`Recovered metadata for ${baseName} (${recovered.warning || "raw"})`);
                payload = { ...payload, rawText: text.slice(0, 4096), recovered: true };
              }
            } else {
              payload = { ...payload, sourceCode: text.slice(0, 8192) };
            }
          }

          const b2Res = await uploadImmutableAssetToB2({
            kind: meta.kind,
            filename: baseName,
            content: buf,
            contentType: makeContentType(baseName),
            sha256,
          });
          if (b2Res.uploaded) {
            b2UploadedCount += 1;
            liveProgressState.b2UploadedCount = b2UploadedCount;
          }

          countsByKind[meta.kind] = (countsByKind[meta.kind] ?? 0) + 1;
          storedItems.push({
            id: assetId,
            kind: meta.kind,
            name: meta.name,
            category: meta.category,
            version: 1,
            s3Key: b2Res.s3Key,
            sha256,
            sizeBytes: buf.byteLength,
            sourcePath: item.path,
            sourceUrl: params.sourceUrl,
            b2Uploaded: b2Res.uploaded,
            immutable: true,
            updatedAtIso: new Date().toISOString(),
            payload,
          });
        } catch (itemErr) {
          skippedCount += 1;
          recoveryLogs.push(
            `Skipped ${baseName}: ${itemErr instanceof Error ? itemErr.message : "malformed item"}`,
          );
        }

        sec.completed += 1;
        recalcIngestProgressTotals(liveProgressState);
      }

      sec.currentItem = "";
      sec.status = "done";
      recalcIngestProgressTotals(liveProgressState);
    }),
  );

  const nextCatalog = appendImmutableAssetsToCatalog(storedItems);
  const finishedAtIso = new Date().toISOString();
  liveProgressState.status = "completed";
  liveProgressState.finishedAtIso = finishedAtIso;
  recalcIngestProgressTotals(liveProgressState);

  const sourceType = params.sourceType ?? (params.sourceUrl ? "link" : "zip");
  const packageEntry: VaultPackageEntry = {
    id: `pkg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    sourceType,
    filename: params.sourceName,
    sizeBytes: params.zipBuffer.byteLength,
    status: storedItems.length > 0 ? "completed" : "warning",
    addedAtIso: liveProgressState.startedAtIso || finishedAtIso,
    finishedAtIso,
    addedCount: storedItems.length,
    recoveredCount,
    skippedCount,
    b2UploadedCount,
    modelUsed: classification.modelUsed,
    manifestVersion: nextCatalog.manifestVersion,
    countsByKind,
    assetNames: storedItems.slice(0, 30).map((a) => a.name),
    processSteps: buildVaultProcessSteps({
      sourceType,
      filename: params.sourceName,
      status: storedItems.length > 0 ? "completed" : "warning",
      addedCount: storedItems.length,
      recoveredCount,
      skippedCount,
      b2UploadedCount,
      modelUsed: classification.modelUsed,
      manifestVersion: nextCatalog.manifestVersion,
      countsByKind,
    }),
  };
  recordVaultPackageEntry(packageEntry);

  return {
    ok: true,
    manifestVersion: nextCatalog.manifestVersion,
    addedCount: storedItems.length,
    recoveredCount,
    skippedCount,
    recoveryLogs: recoveryLogs.slice(0, 25),
    modelUsed: classification.modelUsed,
    latencyMs: classification.latencyMs,
    usedFallback: classification.usedFallback,
    b2Configured: getB2Status().configured,
    b2UploadedCount,
    countsByKind,
    assets: storedItems.map(({ payload: _p, ...rest }) => rest),
    packageEntry,
  };
}

export async function preAnalyzeAssetSource(params: {
  driveUrl?: string;
  entryNames?: string[];
}): Promise<{
  ok: boolean;
  totalFiles: number;
  countsByKind: Partial<Record<SyncableAssetKind, number>>;
  sampleFiles: Array<{ path: string; kind: SyncableAssetKind; name: string }>;
  warning?: string;
  isDriveFolderRestricted?: boolean;
}> {
  let paths: string[] = params.entryNames || [];
  let warning: string | undefined;
  let isDriveFolderRestricted = false;

  if (paths.length === 0 && params.driveUrl) {
    const parsed = parseGoogleDriveUrl(params.driveUrl);
    if (!parsed) {
      return {
        ok: false,
        totalFiles: 0,
        countsByKind: {},
        sampleFiles: [],
        warning: "Invalid Google Drive URL",
      };
    }
    if (parsed.kind === "folder") {
      try {
        const res = await fetch(parsed.canonicalUrl, {
          redirect: "follow",
          headers: { "User-Agent": "VeloxCut-AssetSync/3.1" },
        });
        const html = await res.text();
        const extracted = extractGoogleDriveFileIdsFromHtml(html);
        if (extracted.length > 0) {
          paths = extracted.map((f) => f.filename || `${f.fileId}.asset`);
        } else {
          isDriveFolderRestricted = true;
          warning = "Folder listing restricted — use ZIP import or direct file links";
        }
      } catch {
        isDriveFolderRestricted = true;
        warning = "Folder listing restricted — use ZIP import or direct file links";
      }
    } else {
      paths = [`drive_asset_${parsed.id}.asset`];
    }
  }

  const classified = await classifyWithParallelFreeTierRace(paths, getActiveDevGeminiKey());
  const countsByKind: Partial<Record<SyncableAssetKind, number>> = {};
  for (const item of classified.items) {
    countsByKind[item.kind] = (countsByKind[item.kind] ?? 0) + 1;
  }

  return {
    ok: true,
    totalFiles: classified.items.length,
    countsByKind,
    sampleFiles: classified.items.slice(0, 12).map((i) => ({ path: i.path, kind: i.kind, name: i.name })),
    warning,
    isDriveFolderRestricted,
  };
}

/**
 * Fetches a public Google Drive file OR accessible public folder safely (never crashes on HTML)
 * and ingests valid items into the immutable Backblaze B2 catalog.
 */
export async function ingestFromGoogleDriveUrl(driveUrl: string): Promise<IngestAssetsSummary> {
  const parsed = parseGoogleDriveUrl(driveUrl);
  if (!parsed) {
    throw new Error("Please paste a valid HTTPS Google Drive link (file or folder URL).");
  }

  // Folder handling: inspect HTML safely for accessible file links; if Drive blocks unauthenticated listing,
  // return a graceful non-blocking warning instead of crashing JSON parsing.
  if (parsed.kind === "folder") {
    try {
      const folderRes = await fetch(parsed.canonicalUrl, {
        redirect: "follow",
        headers: { "User-Agent": "VeloxCut-AssetSync/3.1" },
      });
      const htmlText = await folderRes.text();
      const extractedFiles = extractGoogleDriveFileIdsFromHtml(htmlText);

      if (extractedFiles.length === 0) {
        const catalog = loadLiveAssetCatalog();
        return {
          ok: false,
          manifestVersion: catalog.manifestVersion,
          addedCount: 0,
          recoveredCount: 0,
          skippedCount: 0,
          recoveryLogs: ["Drive folder HTML contained no public downloadable file IDs."],
          modelUsed: "safe-html-guard",
          latencyMs: 0,
          usedFallback: true,
          b2Configured: getB2Status().configured,
          b2UploadedCount: 0,
          countsByKind: {},
          assets: [],
          isDriveFolderRestricted: true,
          warning: "Folder listing restricted — use ZIP import or direct file links",
          notice: "Folder listing restricted — use ZIP import or direct file links",
        };
      }

      // Bundle all accessible Drive files into a single ZIP stream cleanly
      const bundleZip = new JSZip();
      let downloaded = 0;
      const recoveryLogs: string[] = [];
      let skipped = 0;

      await Promise.allSettled(
        extractedFiles.slice(0, 30).map(async (entry, idx) => {
          try {
            const fRes = await fetch(entry.downloadUrl, {
              redirect: "follow",
              headers: { "User-Agent": "VeloxCut-AssetSync/3.1" },
            });
            if (!fRes.ok) {
              skipped += 1;
              return;
            }
            const ct = (fRes.headers.get("content-type") || "").toLowerCase();
            const arr = Buffer.from(await fRes.arrayBuffer());
            if (isHtmlPayload(arr.slice(0, 300).toString("utf-8"), ct)) {
              skipped += 1;
              recoveryLogs.push(`Skipped ${entry.filename || entry.fileId}: Google returned HTML preview`);
              return;
            }
            const fname = entry.filename || `drive_${entry.fileId}_${idx + 1}.asset`;
            bundleZip.file(fname, arr);
            downloaded += 1;
          } catch {
            skipped += 1;
          }
        }),
      );

      if (downloaded === 0) {
        const catalog = loadLiveAssetCatalog();
        return {
          ok: false,
          manifestVersion: catalog.manifestVersion,
          addedCount: 0,
          recoveredCount: 0,
          skippedCount: skipped,
          recoveryLogs,
          modelUsed: "safe-html-guard",
          latencyMs: 0,
          usedFallback: true,
          b2Configured: getB2Status().configured,
          b2UploadedCount: 0,
          countsByKind: {},
          assets: [],
          isDriveFolderRestricted: true,
          warning: "Folder listing restricted — use ZIP import or direct file links",
          notice: "Folder listing restricted — use ZIP import or direct file links",
        };
      }

      const wrappedZip = await bundleZip.generateAsync({ type: "nodebuffer" });
      const summary = await ingestZipBufferToLiveCatalog({
        zipBuffer: wrappedZip,
        sourceName: `drive_folder_${parsed.id}.zip`,
        sourceUrl: parsed.canonicalUrl,
      });
      return {
        ...summary,
        skippedCount: summary.skippedCount + skipped,
        recoveryLogs: [...recoveryLogs, ...summary.recoveryLogs].slice(0, 25),
      };
    } catch {
      const catalog = loadLiveAssetCatalog();
      return {
        ok: false,
        manifestVersion: catalog.manifestVersion,
        addedCount: 0,
        recoveredCount: 0,
        skippedCount: 0,
        recoveryLogs: ["Google Drive folder blocked unauthenticated access."],
        modelUsed: "safe-html-guard",
        latencyMs: 0,
        usedFallback: true,
        b2Configured: getB2Status().configured,
        b2UploadedCount: 0,
        countsByKind: {},
        assets: [],
        isDriveFolderRestricted: true,
        warning: "Folder listing restricted — use ZIP import or direct file links",
        notice: "Folder listing restricted — use ZIP import or direct file links",
      };
    }
  }

  const res = await fetch(parsed.directDownloadUrl!, {
    redirect: "follow",
    headers: {
      "User-Agent": "VeloxCut-AssetSync/3.1",
    },
  });

  if (!res.ok) {
    throw new Error(`Google Drive download failed (HTTP ${res.status}). Make sure sharing is set to "Anyone with the link".`);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const contentLen = Number(res.headers.get("content-length") || "0");
  if (contentLen > MAX_DOWNLOAD_BYTES) {
    throw new Error("File exceeds the 50 MB single-upload safety cap.");
  }

  const arrayBuf = await res.arrayBuffer();
  if (arrayBuf.byteLength > MAX_DOWNLOAD_BYTES) {
    throw new Error("File exceeds the 50 MB single-upload safety cap.");
  }

  const buffer = Buffer.from(arrayBuf);
  if (isHtmlPayload(buffer.slice(0, 300).toString("utf-8"), contentType)) {
    const catalog = loadLiveAssetCatalog();
    return {
      ok: false,
      manifestVersion: catalog.manifestVersion,
      addedCount: 0,
      recoveredCount: 0,
      skippedCount: 1,
      recoveryLogs: ["Google Drive returned an HTML confirmation/login page instead of raw asset bytes."],
      modelUsed: "safe-html-guard",
      latencyMs: 0,
      usedFallback: true,
      b2Configured: getB2Status().configured,
      b2UploadedCount: 0,
      countsByKind: {},
      assets: [],
      warning: "Drive returned an HTML page instead of file — verify 'Anyone with the link' or use ZIP import.",
    };
  }

  // Check if ZIP magic bytes (`PK\x03\x04` or `PK\x05\x06`)
  const isZip =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05);

  if (isZip) {
    return ingestZipBufferToLiveCatalog({
      zipBuffer: buffer,
      sourceName: `drive_${parsed.id}.zip`,
      sourceUrl: parsed.canonicalUrl,
      sourceType: "link",
    });
  }

  // Single non-zip file fallback: wrap in single-entry zip so the exact same pipeline runs
  const singleZip = new JSZip();
  const dispo = res.headers.get("content-disposition") || "";
  const fnameMatch = dispo.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
  const fileName = fnameMatch?.[1]
    ? decodeURIComponent(fnameMatch[1]).replace(/[^a-zA-Z0-9._-]/g, "_")
    : `drive_asset_${parsed.id}.json`;
  singleZip.file(fileName, buffer);
  const wrapped = await singleZip.generateAsync({ type: "nodebuffer" });

  return ingestZipBufferToLiveCatalog({
    zipBuffer: wrapped,
    sourceName: fileName,
    sourceUrl: parsed.canonicalUrl,
    sourceType: "link",
  });
}
