/**
 * VeloxCut AI — Live Asset Vault Queue & Human-Readable Process Formatter
 * Manages FIFO queueing of ZIP archives and Drive links so multiple ZIPs can be queued
 * immediately back-to-back, and ensures package cards display clean AI setup processes
 * (never raw GLSL/JSON code).
 */
import type { SyncableAssetKind } from "../sync/liveAssetSync";

export type VaultSourceType = "zip" | "link";
export type VaultPackageStatus = "queued" | "processing" | "completed" | "warning" | "error";
export type VaultProcessStepStatus = "pending" | "active" | "done" | "warning" | "error";

export interface VaultProcessStep {
  id: string;
  title: string;
  detail: string;
  status: VaultProcessStepStatus;
}

export interface VaultPackageEntry {
  id: string;
  sourceType: VaultSourceType;
  filename: string;
  sizeBytes?: number;
  status: VaultPackageStatus;
  addedAtIso: string;
  finishedAtIso?: string;
  addedCount: number;
  recoveredCount: number;
  skippedCount: number;
  b2UploadedCount: number;
  modelUsed: string;
  manifestVersion: number;
  countsByKind: Partial<Record<SyncableAssetKind, number>>;
  assetNames: string[];
  processSteps: VaultProcessStep[];
  summaryNote?: string;
}

const KIND_DISPLAY: Record<SyncableAssetKind, string> = {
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

/**
 * Strips raw GLSL, JSON dumps, XML/HTML tags, and hex hashes so users always see
 * clean human-readable process explanations rather than raw code.
 */
export function sanitizeProcessText(raw: string): string {
  if (!raw) return "";
  let out = raw
    .replace(/```[\s\S]*?```/g, " [formatted configuration] ")
    .replace(/<[^>]{1,120}>/g, " ")
    .replace(/\{[\s\S]{10,}\}/g, " [structured asset config] ")
    .replace(/\b(gl_FragColor|gl_Position|precision\s+mediump|uniform\s+\w+|void\s+main\s*\()\b/gi, "shader")
    .replace(/\b[a-f0-9]{16,64}\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (out.length > 220) {
    out = `${out.slice(0, 217).trimEnd()}...`;
  }
  return out;
}

export function formatCategoryBreakdown(
  countsByKind: Partial<Record<SyncableAssetKind, number>>,
): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(countsByKind)) {
    const count = Number(v || 0);
    if (count > 0) {
      parts.push(`${count} ${KIND_DISPLAY[k as SyncableAssetKind] || k}`);
    }
  }
  return parts.length > 0 ? parts.join(" • ") : "General editor assets";
}

export function buildVaultProcessSteps(params: {
  sourceType: VaultSourceType;
  filename: string;
  status: VaultPackageStatus;
  addedCount?: number;
  recoveredCount?: number;
  skippedCount?: number;
  b2UploadedCount?: number;
  modelUsed?: string;
  manifestVersion?: number;
  countsByKind?: Partial<Record<SyncableAssetKind, number>>;
  summaryNote?: string;
}): VaultProcessStep[] {
  const isZip = params.sourceType === "zip";
  const added = Math.max(0, params.addedCount ?? 0);
  const recovered = Math.max(0, params.recoveredCount ?? 0);
  const skipped = Math.max(0, params.skippedCount ?? 0);
  const b2Count = Math.max(0, params.b2UploadedCount ?? 0);
  const model = sanitizeProcessText(params.modelUsed || "Velox AI");
  const breakdown = formatCategoryBreakdown(params.countsByKind || {});
  const safeNote = sanitizeProcessText(params.summaryNote || "");

  if (params.status === "queued") {
    return [
      {
        id: "step_queue",
        title: isZip ? "Waiting in AI Setup Queue" : "Link Queued for AI Setup",
        detail: `${params.filename} is queued and will unzip & install automatically next.`,
        status: "pending",
      },
      {
        id: "step_classify",
        title: "AI Unzip, Inspection & Categorization",
        detail: "Pending extraction into Effects, LUTs, Transitions, Audio & Presets.",
        status: "pending",
      },
      {
        id: "step_register",
        title: "Setup & Activate in Video Editor",
        detail: "Will sync into your live timeline tools once setup finishes.",
        status: "pending",
      },
    ];
  }

  if (params.status === "processing") {
    return [
      {
        id: "step_extract",
        title: isZip ? "Unzipping Archive Safely" : "Fetching Package from Link",
        detail: isZip
          ? `Extracting asset files from ${params.filename}...`
          : `Resolving downloadable package from ${params.filename}...`,
        status: "done",
      },
      {
        id: "step_classify",
        title: "AI Sorting & Auto-Setup Running",
        detail: "AI is inspecting files, repairing configs, and organizing editor sections in parallel.",
        status: "active",
      },
      {
        id: "step_register",
        title: "Registering in Editor & Cloud Backup",
        detail: "Locking assets to storage and updating live timeline presets...",
        status: "pending",
      },
    ];
  }

  if (params.status === "warning") {
    return [
      {
        id: "step_extract",
        title: isZip ? "Package Unpacked" : "Link Checked",
        detail: safeNote || `Checked ${params.filename} without blocking remaining queue items.`,
        status: "warning",
      },
      {
        id: "step_setup",
        title: "Partial / Notice Status",
        detail:
          added > 0
            ? `Saved ${added} usable assets (${breakdown}) while skipping ${skipped} restricted files.`
            : "Source access restricted — upload a direct ZIP archive to complete setup.",
        status: added > 0 ? "done" : "warning",
      },
    ];
  }

  if (params.status === "error") {
    return [
      {
        id: "step_error",
        title: "Setup Stopped on This Package",
        detail: safeNote || `Could not finish AI setup for ${params.filename}. Next queued items still continue.`,
        status: "error",
      },
    ];
  }

  // Completed
  return [
    {
      id: "step_extract",
      title: isZip ? "Unzipped & Validated Package" : "Downloaded & Unpacked Link",
      detail: `${params.filename} extracted safely (${added} valid ${added === 1 ? "asset" : "assets"}${skipped > 0 ? `, ${skipped} unsupported skipped` : ""}).`,
      status: "done",
    },
    {
      id: "step_ai_sort",
      title: "AI Inspected & Organized Categories",
      detail: `${model} sorted assets into: ${breakdown}.`,
      status: "done",
    },
    {
      id: "step_repair",
      title: "AI Auto-Repair & Preset Wiring",
      detail:
        recovered > 0
          ? `Automatically repaired ${recovered} asset ${recovered === 1 ? "config" : "configs"} and wired all tools cleanly.`
          : "All asset parameters verified and wired cleanly for timeline use.",
      status: "done",
    },
    {
      id: "step_sync",
      title: "Locked & Ready Inside Editor",
      detail: `Synced to Live Catalog v${params.manifestVersion ?? 1}${b2Count > 0 ? ` (${b2Count} backed up in immutable cloud storage)` : ""}.`,
      status: "done",
    },
  ];
}

export function createQueuedVaultPackage(params: {
  id: string;
  sourceType: VaultSourceType;
  filename: string;
  sizeBytes?: number;
}): VaultPackageEntry {
  return {
    id: params.id,
    sourceType: params.sourceType,
    filename: params.filename,
    sizeBytes: params.sizeBytes,
    status: "queued",
    addedAtIso: new Date().toISOString(),
    addedCount: 0,
    recoveredCount: 0,
    skippedCount: 0,
    b2UploadedCount: 0,
    modelUsed: "Velox AI",
    manifestVersion: 0,
    countsByKind: {},
    assetNames: [],
    processSteps: buildVaultProcessSteps({
      sourceType: params.sourceType,
      filename: params.filename,
      status: "queued",
    }),
  };
}

export function enqueueVaultPackage(
  list: VaultPackageEntry[],
  item: VaultPackageEntry,
): VaultPackageEntry[] {
  return [item, ...list.filter((existing) => existing.id !== item.id)];
}

/**
 * Finds the oldest item in `"queued"` state so jobs execute strictly in FIFO order,
 * while newer items display newest-first in the UI list.
 */
export function getNextQueuedVaultPackage(
  list: VaultPackageEntry[],
): VaultPackageEntry | null {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].status === "queued") {
      return list[i];
    }
  }
  return null;
}

export function updateVaultPackageInList(
  list: VaultPackageEntry[],
  id: string,
  updater: (prev: VaultPackageEntry) => VaultPackageEntry,
): VaultPackageEntry[] {
  return list.map((item) => (item.id === id ? updater(item) : item));
}
