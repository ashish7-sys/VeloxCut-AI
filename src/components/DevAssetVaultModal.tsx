import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudUpload,
  FolderArchive,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Plus,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { SyncableAssetKind } from "../sync/liveAssetSync";
import { fetchJsonWithRecovery } from "../engine/safeJsonRecovery";
import {
  buildVaultProcessSteps,
  createQueuedVaultPackage,
  enqueueVaultPackage,
  formatCategoryBreakdown,
  getNextQueuedVaultPackage,
  sanitizeProcessText,
  updateVaultPackageInList,
  type VaultPackageEntry,
} from "../engine/vaultIngestQueue";

interface DevAssetVaultModalProps {
  open: boolean;
  onClose: () => void;
  onSyncUpdated?: () => void;
}

interface AuthStatusResponse {
  envConfigured: boolean;
  claimed: boolean;
  needsSetup: boolean;
  devKeyConfigured: boolean;
  b2Configured: boolean;
  raceModels: string[];
}

interface CatalogAssetMeta {
  id: string;
  kind: SyncableAssetKind;
  name: string;
  category: string;
  version: number;
  s3Key: string;
  sha256: string;
  sizeBytes?: number;
  b2Uploaded?: boolean;
  immutable?: boolean;
  updatedAtIso: string;
}

interface IngestResultSummary {
  ok: boolean;
  manifestVersion: number;
  addedCount: number;
  recoveredCount?: number;
  skippedCount?: number;
  recoveryLogs?: string[];
  modelUsed: string;
  latencyMs: number;
  usedFallback: boolean;
  b2Configured: boolean;
  b2UploadedCount: number;
  countsByKind: Partial<Record<SyncableAssetKind, number>>;
  assets?: CatalogAssetMeta[];
  packageEntry?: VaultPackageEntry;
  warning?: string;
  notice?: string;
  isDriveFolderRestricted?: boolean;
}

interface PreAnalyzeResult {
  ok: boolean;
  totalFiles: number;
  countsByKind: Partial<Record<SyncableAssetKind, number>>;
  sampleFiles: Array<{ path: string; kind: SyncableAssetKind; name: string }>;
  warning?: string;
  isDriveFolderRestricted?: boolean;
}

interface SectionProgressState {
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

interface LiveIngestProgress {
  status: "idle" | "running" | "completed" | "error";
  sourceLabel: string;
  totalItems: number;
  completedItems: number;
  remainingItems: number;
  overallPercent: number;
  b2UploadedCount: number;
  activeModels: string[];
  lastModelUsed: string;
  sections: Record<SyncableAssetKind, SectionProgressState>;
}

type QueuedJobPayload =
  | { sourceType: "zip"; file: File }
  | { sourceType: "link"; driveUrl: string };

const CATEGORY_LABELS: Record<SyncableAssetKind, string> = {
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

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS) as SyncableAssetKind[];

function formatBytesLabel(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${bytes} B`;
}

export const DevAssetVaultModal: React.FC<DevAssetVaultModalProps> = ({
  open,
  onClose,
  onSyncUpdated,
}) => {
  // Opaque Bearer token kept strictly in React state memory (never stored in localStorage/sessionStorage)
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [shake, setShake] = useState(false);

  const [catalogVersion, setCatalogVersion] = useState(0);
  const [assets, setAssets] = useState<CatalogAssetMeta[]>([]);
  const [b2Configured, setB2Configured] = useState(false);
  const [devKeyConfigured, setDevKeyConfigured] = useState(false);
  const [raceModels, setRaceModels] = useState<string[]>([]);

  const [showKeyInput, setShowKeyInput] = useState(false);
  const [devKeyDraft, setDevKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);

  // Exclusive either/or source selector: "zip" OR "link"
  const [sourceMode, setSourceMode] = useState<"zip" | "link">("zip");
  const [driveUrl, setDriveUrl] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [preAnalyzing, setPreAnalyzing] = useState(false);
  const [preAnalysis, setPreAnalysis] = useState<PreAnalyzeResult | null>(null);
  const [ingestWarning, setIngestWarning] = useState<string | null>(null);
  const [liveProgress, setLiveProgress] = useState<LiveIngestProgress | null>(null);
  const [activeKindFilter, setActiveKindFilter] = useState<SyncableAssetKind | "all">("all");

  // File-card list + FIFO sequential queue
  const [packages, setPackages] = useState<VaultPackageEntry[]>([]);
  const [expandedPkgId, setExpandedPkgId] = useState<string | null>(null);

  const packagesRef = useRef<VaultPackageEntry[]>([]);
  packagesRef.current = packages;

  const jobPayloadsRef = useRef<Map<string, QueuedJobPayload>>(new Map());
  const workerActiveRef = useRef(false);
  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = sessionToken;

  const zipInputRef = useRef<HTMLInputElement | null>(null);

  const isAnyProcessing = useMemo(
    () => packages.some((p) => p.status === "processing"),
    [packages],
  );
  const queuedCount = useMemo(
    () => packages.filter((p) => p.status === "queued").length,
    [packages],
  );

  const setPackagesSync = useCallback(
    (updater: (prev: VaultPackageEntry[]) => VaultPackageEntry[]) => {
      const next = updater(packagesRef.current);
      packagesRef.current = next;
      setPackages(next);
    },
    [],
  );

  const loadAuthStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetchJsonWithRecovery<AuthStatusResponse>("/api/dev-assets/auth-status", undefined, {
        retries: 1,
        context: { sourceName: "VaultAuthStatus" },
      });
      if (res.ok && res.parsed.data) {
        const data = res.parsed.data;
        setAuthStatus(data);
        setB2Configured(data.b2Configured);
        setDevKeyConfigured(data.devKeyConfigured);
        setRaceModels(data.raceModels || []);
      }
    } catch {
      // ignore network error
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  const loadCatalog = useCallback(async (token: string) => {
    try {
      const res = await fetchJsonWithRecovery<{
        manifestVersion: number;
        b2: { configured: boolean };
        devKeyConfigured: boolean;
        raceModels: string[];
        assets: CatalogAssetMeta[];
        packages?: VaultPackageEntry[];
      }>(
        "/api/dev-assets/catalog",
        { headers: { Authorization: `Bearer ${token}` } },
        { retries: 1, context: { sourceName: "VaultCatalog" } },
      );
      if (res.status === 401) {
        setSessionToken(null);
        return;
      }
      if (res.ok && res.parsed.data) {
        const data = res.parsed.data;
        setCatalogVersion(data.manifestVersion);
        setAssets(data.assets || []);
        setB2Configured(Boolean(data.b2?.configured));
        setDevKeyConfigured(Boolean(data.devKeyConfigured));
        setRaceModels(data.raceModels || []);
        if (Array.isArray(data.packages)) {
          setPackagesSync((prev) => {
            // Preserve local active/queued entries on top of persisted completed history
            const activeLocal = prev.filter(
              (p) => p.status === "queued" || p.status === "processing",
            );
            const activeIds = new Set(activeLocal.map((p) => p.id));
            const serverDone = data.packages!.filter((p) => !activeIds.has(p.id));
            const localExtraDone = prev.filter(
              (p) =>
                p.status !== "queued" &&
                p.status !== "processing" &&
                !serverDone.some((sp) => sp.id === p.id),
            );
            return [...activeLocal, ...localExtraDone, ...serverDone];
          });
        }
      }
    } catch {
      // ignore
    }
  }, [setPackagesSync]);

  useEffect(() => {
    if (!open) {
      setAuthError(null);
      setPassword("");
      setConfirmPassword("");
      setIngestWarning(null);
      return;
    }
    void loadAuthStatus();
  }, [open, loadAuthStatus]);

  const loadProgress = useCallback(async (token: string) => {
    try {
      const res = await fetchJsonWithRecovery<LiveIngestProgress>(
        "/api/dev-assets/progress",
        { headers: { Authorization: `Bearer ${token}` } },
        { retries: 0, context: { sourceName: "VaultProgress" } },
      );
      if (res.ok && res.parsed.data) {
        setLiveProgress(res.parsed.data);
      }
    } catch {
      // ignore polling error
    }
  }, []);

  useEffect(() => {
    if (open && sessionToken) {
      void loadCatalog(sessionToken);
      void loadProgress(sessionToken);
    }
  }, [open, sessionToken, loadCatalog, loadProgress]);

  useEffect(() => {
    if (!open || !sessionToken || !isAnyProcessing) return;
    const id = window.setInterval(() => {
      void loadProgress(sessionToken);
    }, 650);
    return () => window.clearInterval(id);
  }, [open, sessionToken, isAnyProcessing, loadProgress]);

  const handleCloseLock = () => {
    setSessionToken(null);
    setPassword("");
    setConfirmPassword("");
    setDevKeyDraft("");
    setShowKeyInput(false);
    onClose();
  };

  const triggerShake = (msg: string) => {
    setAuthError(msg);
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (authStatus?.needsSetup) {
      if (password.trim().length < 8) {
        triggerShake("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        triggerShake("Passwords do not match.");
        return;
      }
    } else if (!password.trim()) {
      triggerShake("Enter your password.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus?.needsSetup
        ? "/api/dev-assets/claim-password"
        : "/api/dev-assets/unlock";
      const res = await fetchJsonWithRecovery<{ ok?: boolean; token?: string; error?: string }>(
        endpoint,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        },
        { retries: 1, context: { sourceName: "VaultAuth" } },
      );
      const data = res.parsed.data;
      if (!res.ok || !data?.token) {
        triggerShake(data?.error || res.parsed.warning || "Access denied.");
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setSessionToken(data.token);
      setAuthStatus((prev) => (prev ? { ...prev, needsSetup: false, claimed: true } : prev));
    } catch {
      triggerShake("Could not verify password. Try again.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSaveDevKey = async () => {
    if (!sessionToken || devKeyDraft.trim().length < 10) return;
    setSavingKey(true);
    try {
      const res = await fetch("/api/dev-assets/set-dev-key", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ apiKey: devKeyDraft.trim() }),
      });
      if (res.ok) {
        setDevKeyConfigured(true);
        setDevKeyDraft("");
        setShowKeyInput(false);
      }
    } finally {
      setSavingKey(false);
    }
  };

  const handlePreAnalyzeDrive = async () => {
    if (!sessionToken || !driveUrl.trim()) return;
    setPreAnalyzing(true);
    setIngestWarning(null);
    setPreAnalysis(null);
    try {
      const res = await fetchJsonWithRecovery<PreAnalyzeResult>(
        "/api/dev-assets/pre-analyze",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({ driveUrl: driveUrl.trim() }),
        },
        { retries: 1, context: { sourceName: "VaultPreAnalyze", sourceUrl: driveUrl.trim() } },
      );
      if (res.parsed.data) {
        setPreAnalysis(res.parsed.data);
        if (res.parsed.data.warning) {
          setIngestWarning(sanitizeProcessText(res.parsed.data.warning));
        }
      } else {
        setIngestWarning(
          sanitizeProcessText(res.parsed.warning || "Could not inspect link — switch to ZIP Archive."),
        );
      }
    } finally {
      setPreAnalyzing(false);
    }
  };

  /**
   * Non-blocking FIFO Queue Runner:
   * Processes queued ZIPs and Links strictly one-by-one in the background so users
   * can immediately queue a 2nd, 3rd, etc. ZIP right after sending the 1st!
   */
  const runQueueWorker = useCallback(async () => {
    if (workerActiveRef.current) return;
    workerActiveRef.current = true;

    try {
      while (true) {
        const token = sessionTokenRef.current;
        if (!token) break;

        const nextPkg = getNextQueuedVaultPackage(packagesRef.current);
        if (!nextPkg) break;

        const payload = jobPayloadsRef.current.get(nextPkg.id);
        if (!payload) {
          setPackagesSync((prev) =>
            updateVaultPackageInList(prev, nextPkg.id, (p) => ({
              ...p,
              status: "error",
              summaryNote: "Package payload was missing from memory.",
              processSteps: buildVaultProcessSteps({
                sourceType: p.sourceType,
                filename: p.filename,
                status: "error",
                summaryNote: "Package payload missing — please re-add this ZIP.",
              }),
            })),
          );
          continue;
        }

        // Transition item -> processing
        setPackagesSync((prev) =>
          updateVaultPackageInList(prev, nextPkg.id, (p) => ({
            ...p,
            status: "processing",
            processSteps: buildVaultProcessSteps({
              sourceType: p.sourceType,
              filename: p.filename,
              status: "processing",
            }),
          })),
        );
        setExpandedPkgId(nextPkg.id);

        try {
          let resData: (IngestResultSummary & { error?: string }) | null = null;
          let httpOk = false;
          let recoveryWarning: string | undefined;

          if (payload.sourceType === "zip") {
            const b64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ""));
              reader.onerror = () => reject(new Error("Could not read ZIP file."));
              reader.readAsDataURL(payload.file);
            });

            const res = await fetchJsonWithRecovery<IngestResultSummary & { error?: string }>(
              "/api/dev-assets/ingest-zip",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  filename: payload.file.name,
                  zipBase64: b64,
                }),
              },
              { retries: 2, context: { sourceName: "ZipIngest", filename: payload.file.name } },
            );
            httpOk = res.ok;
            resData = res.parsed.data;
            recoveryWarning = res.parsed.warning;
          } else {
            const res = await fetchJsonWithRecovery<IngestResultSummary & { error?: string }>(
              "/api/dev-assets/ingest-drive",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ driveUrl: payload.driveUrl }),
              },
              { retries: 2, context: { sourceName: "DriveIngest", sourceUrl: payload.driveUrl } },
            );
            httpOk = res.ok;
            resData = res.parsed.data;
            recoveryWarning = res.parsed.warning;
          }

          jobPayloadsRef.current.delete(nextPkg.id);

          if (!resData) {
            const msg = sanitizeProcessText(
              recoveryWarning ||
                "Source returned an unexpected format — try uploading as a ZIP archive.",
            );
            setIngestWarning(msg);
            setPackagesSync((prev) =>
              updateVaultPackageInList(prev, nextPkg.id, (p) => ({
                ...p,
                status: "warning",
                finishedAtIso: new Date().toISOString(),
                summaryNote: msg,
                processSteps: buildVaultProcessSteps({
                  sourceType: p.sourceType,
                  filename: p.filename,
                  status: "warning",
                  summaryNote: msg,
                }),
              })),
            );
            continue;
          }

          if (resData.warning || resData.notice || resData.isDriveFolderRestricted) {
            const warn = sanitizeProcessText(
              resData.warning ||
                resData.notice ||
                "Folder listing restricted — use ZIP import or direct file links",
            );
            setIngestWarning(warn);
          }

          if (!httpOk || !resData.ok) {
            const isWarn = Boolean(resData.isDriveFolderRestricted || resData.warning);
            const note = sanitizeProcessText(
              resData.warning || resData.notice || resData.error || "Could not finish setup.",
            );
            setPackagesSync((prev) =>
              updateVaultPackageInList(prev, nextPkg.id, (p) => ({
                ...p,
                status: isWarn ? "warning" : "error",
                finishedAtIso: new Date().toISOString(),
                summaryNote: note,
                processSteps: buildVaultProcessSteps({
                  sourceType: p.sourceType,
                  filename: p.filename,
                  status: isWarn ? "warning" : "error",
                  summaryNote: note,
                }),
              })),
            );
            continue;
          }

          const finishedServerEntry = resData.packageEntry;
          const completedEntry: VaultPackageEntry = finishedServerEntry
            ? {
                ...finishedServerEntry,
                // Keep exact user filename (for Drive link or ZIP) cleanly
                filename:
                  nextPkg.sourceType === "zip" ? nextPkg.filename : finishedServerEntry.filename,
              }
            : {
                ...nextPkg,
                status: "completed",
                finishedAtIso: new Date().toISOString(),
                addedCount: resData.addedCount,
                recoveredCount: resData.recoveredCount ?? 0,
                skippedCount: resData.skippedCount ?? 0,
                b2UploadedCount: resData.b2UploadedCount,
                modelUsed: resData.modelUsed,
                manifestVersion: resData.manifestVersion,
                countsByKind: resData.countsByKind,
                assetNames: (resData.assets || []).slice(0, 30).map((a) => a.name),
                processSteps: buildVaultProcessSteps({
                  sourceType: nextPkg.sourceType,
                  filename: nextPkg.filename,
                  status: "completed",
                  addedCount: resData.addedCount,
                  recoveredCount: resData.recoveredCount ?? 0,
                  skippedCount: resData.skippedCount ?? 0,
                  b2UploadedCount: resData.b2UploadedCount,
                  modelUsed: resData.modelUsed,
                  manifestVersion: resData.manifestVersion,
                  countsByKind: resData.countsByKind,
                }),
              };

          setPackagesSync((prev) =>
            prev.map((item) => (item.id === nextPkg.id ? completedEntry : item)),
          );
          setExpandedPkgId(completedEntry.id);

          await Promise.all([loadCatalog(token), loadProgress(token)]);
          onSyncUpdated?.();
        } catch (err) {
          jobPayloadsRef.current.delete(nextPkg.id);
          const msg = sanitizeProcessText(
            err instanceof Error ? err.message : "Could not process archive.",
          );
          setPackagesSync((prev) =>
            updateVaultPackageInList(prev, nextPkg.id, (p) => ({
              ...p,
              status: "error",
              finishedAtIso: new Date().toISOString(),
              summaryNote: msg,
              processSteps: buildVaultProcessSteps({
                sourceType: p.sourceType,
                filename: p.filename,
                status: "error",
                summaryNote: msg,
              }),
            })),
          );
        }
      }
    } finally {
      workerActiveRef.current = false;
    }
  }, [loadCatalog, loadProgress, onSyncUpdated, setPackagesSync]);

  const enqueueZipFiles = useCallback(
    (files: FileList | File[]) => {
      if (!sessionToken) return;
      const arr = Array.from(files).filter(
        (f) => f.name.toLowerCase().endsWith(".zip") || f.type.includes("zip"),
      );
      if (arr.length === 0) {
        setIngestWarning("Please choose valid .zip archive files.");
        return;
      }
      setIngestWarning(null);
      let firstCreatedId: string | null = null;
      for (const file of arr) {
        const id = `qzip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        if (!firstCreatedId) firstCreatedId = id;
        const entry = createQueuedVaultPackage({
          id,
          sourceType: "zip",
          filename: file.name,
          sizeBytes: file.size,
        });
        jobPayloadsRef.current.set(id, { sourceType: "zip", file });
        setPackagesSync((prev) => enqueueVaultPackage(prev, entry));
      }
      if (firstCreatedId) setExpandedPkgId(firstCreatedId);
      void runQueueWorker();
    },
    [sessionToken, setPackagesSync, runQueueWorker],
  );

  const handleZipInputChanged = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      enqueueZipFiles(files);
    }
    e.target.value = "";
  };

  const handleQueueDriveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const url = driveUrl.trim();
    if (!sessionToken || !url) return;
    setIngestWarning(null);
    setPreAnalysis(null);

    const id = `qlink_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let shortLabel = url;
    try {
      const u = new URL(url);
      const idMatch = u.pathname.match(/\/(?:file\/d|folders)\/([a-zA-Z0-9_-]{6,})/);
      shortLabel = idMatch?.[1] ? `Drive Link (${idMatch[1].slice(0, 12)}...)` : u.hostname;
    } catch {
      // Keep url
    }

    const entry = createQueuedVaultPackage({
      id,
      sourceType: "link",
      filename: shortLabel,
    });
    jobPayloadsRef.current.set(id, { sourceType: "link", driveUrl: url });
    setPackagesSync((prev) => enqueueVaultPackage(prev, entry));
    setExpandedPkgId(id);
    setDriveUrl("");
    void runQueueWorker();
  };

  const counts = useMemo(() => {
    const out: Partial<Record<SyncableAssetKind, number>> = {};
    for (const a of assets) {
      out[a.kind] = (out[a.kind] ?? 0) + 1;
    }
    return out;
  }, [assets]);

  const filteredAssets = useMemo(
    () =>
      activeKindFilter === "all"
        ? assets
        : assets.filter((a) => a.kind === activeKindFilter),
    [assets, activeKindFilter],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Asset Vault"
    >
      <div
        className={`w-full max-w-xl max-h-[90vh] rounded-2xl border border-amber-300/45 bg-[#0a0809] shadow-2xl flex flex-col overflow-hidden ${
          shake ? "animate-vx-shake" : ""
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800/80 bg-[#0c090a] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-300/25 to-orange-500/20 border border-amber-300/50 flex items-center justify-center shrink-0">
              {sessionToken ? (
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
              ) : (
                <Lock className="w-4 h-4 text-amber-300" />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-white truncate">
                {sessionToken
                  ? "Live Asset Vault"
                  : authStatus?.needsSetup
                    ? "Initialize Developer Lock"
                    : "Protected Access"}
              </h2>
              <p className="text-[10px] font-mono text-stone-400 truncate">
                {sessionToken
                  ? `AI Auto-Unzip & Setup • Live Sync v${catalogVersion}`
                  : "Authorized owner only"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseLock}
            aria-label="Close vault"
            className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {!sessionToken ? (
          <form onSubmit={handleAuthSubmit} className="p-5 space-y-4">
            {loadingStatus ? (
              <div className="py-8 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-amber-300" />
              </div>
            ) : (
              <>
                {authStatus?.needsSetup && (
                  <p className="text-xs text-amber-100/90 leading-relaxed rounded-xl border border-amber-300/35 bg-amber-400/10 p-3">
                    First-time setup: create the developer password to lock this vault. Once saved, it cannot be bypassed. You can also configure <span className="font-mono text-amber-200">DEV_ADMIN_PASSWORD</span> in server secrets.
                  </p>
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="dev-vault-password"
                    className="block text-xs font-bold text-stone-300"
                  >
                    {authStatus?.needsSetup ? "Create Password" : "Password"}
                  </label>
                  <input
                    id="dev-vault-password"
                    data-testid="dev-vault-password-input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoFocus
                    autoComplete="off"
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-stone-700 bg-[#050406] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-300"
                  />
                </div>

                {authStatus?.needsSetup && (
                  <div className="space-y-2">
                    <label
                      htmlFor="dev-vault-password-confirm"
                      className="block text-xs font-bold text-stone-300"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="dev-vault-password-confirm"
                      data-testid="dev-vault-password-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="off"
                      placeholder="Re-enter password"
                      className="w-full rounded-xl border border-stone-700 bg-[#050406] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-300"
                    />
                  </div>
                )}

                {authError && (
                  <p
                    role="alert"
                    data-testid="dev-vault-auth-error"
                    className="text-xs font-semibold text-rose-300"
                  >
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  data-testid="dev-vault-unlock-btn"
                  disabled={authSubmitting}
                  className="w-full neon-btn neon-btn-cyan py-2.5 text-xs font-black flex items-center justify-center gap-2"
                >
                  {authSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  {authStatus?.needsSetup ? "Save Password & Unlock" : "Unlock Vault"}
                </button>
              </>
            )}
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Compact Status Row */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-stone-800 bg-[#0f0b0c] p-2.5">
                <p className="text-[9px] uppercase tracking-wider text-stone-400">
                  Backblaze B2
                </p>
                <p className="text-[11px] font-extrabold text-white mt-0.5 flex items-center gap-1">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      b2Configured ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                  />
                  {b2Configured ? "Locked 10GB" : "Local Safe"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowKeyInput((v) => !v)}
                className="text-left rounded-xl border border-stone-800 hover:border-amber-300/45 bg-[#0f0b0c] p-2.5 cursor-pointer"
              >
                <p className="text-[9px] uppercase tracking-wider text-stone-400">
                  Dev Gemini Key
                </p>
                <p className="text-[11px] font-extrabold text-white mt-0.5 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-amber-300 shrink-0" />
                  {devKeyConfigured ? "Active" : "Set Key"}
                </p>
              </button>

              <div className="rounded-xl border border-stone-800 bg-[#0f0b0c] p-2.5">
                <p className="text-[9px] uppercase tracking-wider text-stone-400">
                  Live Catalog
                </p>
                <p className="text-[11px] font-extrabold text-amber-200 mt-0.5 font-mono">
                  v{catalogVersion} • {assets.length}
                </p>
              </div>
            </div>

            {/* Optional Runtime Developer Gemini API Key Setter (server memory only) */}
            {showKeyInput && (
              <div className="rounded-xl border border-amber-300/35 bg-[#120d0e] p-3 space-y-2">
                <p className="text-[11px] text-stone-300">
                  Set your server-side developer Gemini key for parallel free-tier AI setup ({raceModels.join(" / ") || "free-tier race"}).
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={devKeyDraft}
                    onChange={(e) => setDevKeyDraft(e.target.value)}
                    placeholder="AIza... or AQ...."
                    className="flex-1 rounded-lg border border-stone-700 bg-[#050406] px-2.5 py-2 text-xs text-white outline-none focus:border-amber-300"
                  />
                  <button
                    type="button"
                    disabled={savingKey || devKeyDraft.trim().length < 10}
                    onClick={() => void handleSaveDevKey()}
                    className="neon-btn neon-btn-emerald px-3 py-2 text-[11px] font-bold"
                  >
                    {savingKey ? "Saving" : "Save"}
                  </button>
                </div>
              </div>
            )}

            {/* Exclusive Source Selector: Either ZIP Archive OR Drive Link (Queue-Ready!) */}
            <div className="rounded-2xl border border-amber-300/35 bg-[#110c0d] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Asset source mode"
                  className="inline-flex rounded-xl border border-stone-800 bg-[#050406] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === "zip"}
                    data-testid="vault-mode-zip-btn"
                    onClick={() => {
                      setSourceMode("zip");
                      setPreAnalysis(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
                      sourceMode === "zip"
                        ? "bg-gradient-to-r from-amber-300/25 to-orange-500/20 text-amber-100 border border-amber-300/45"
                        : "text-stone-400 hover:text-stone-200 border border-transparent"
                    }`}
                  >
                    <FolderArchive className="w-3.5 h-3.5 text-amber-300" />
                    ZIP Archive
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === "link"}
                    data-testid="vault-mode-link-btn"
                    onClick={() => setSourceMode("link")}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
                      sourceMode === "link"
                        ? "bg-gradient-to-r from-amber-300/25 to-orange-500/20 text-amber-100 border border-amber-300/45"
                        : "text-stone-400 hover:text-stone-200 border border-transparent"
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5 text-orange-300" />
                    Drive Link
                  </button>
                </div>

                <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1 shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  No-Delete Lock
                </span>
              </div>

              {sourceMode === "zip" ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (e.dataTransfer.files?.length) {
                      enqueueZipFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`rounded-xl border border-dashed p-3.5 transition ${
                    dragActive
                      ? "border-amber-300 bg-amber-400/15"
                      : "border-amber-300/35 bg-[#080607]"
                  }`}
                >
                  <input
                    ref={zipInputRef}
                    data-testid="dev-zip-file-input"
                    type="file"
                    multiple
                    accept=".zip,application/zip"
                    className="hidden"
                    onChange={handleZipInputChanged}
                  />
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        AI Auto-Unzip &amp; Setup
                      </p>
                      <p className="text-[11px] text-stone-400 leading-snug">
                        {isAnyProcessing
                          ? "Setup running in background — send another ZIP anytime to queue it next."
                          : "Drop or pick any .zip pack. AI unzips, repairs, sorts & installs automatically."}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="dev-pick-zip-btn"
                      onClick={() => zipInputRef.current?.click()}
                      className="neon-btn neon-btn-amber px-3.5 py-2.5 text-xs font-black flex items-center justify-center gap-1.5 shrink-0"
                    >
                      {isAnyProcessing || queuedCount > 0 ? (
                        <Plus className="w-4 h-4" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      {isAnyProcessing || queuedCount > 0 ? "Queue Another ZIP" : "Select ZIP"}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleQueueDriveLink} className="space-y-2.5">
                  <input
                    id="dev-drive-url"
                    data-testid="dev-drive-url-input"
                    type="url"
                    value={driveUrl}
                    onChange={(e) => setDriveUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/.../view"
                    className="w-full rounded-xl border border-stone-700 bg-[#050406] px-3 py-2.5 text-xs text-white outline-none focus:border-amber-300"
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={preAnalyzing || !driveUrl.trim()}
                      onClick={() => void handlePreAnalyzeDrive()}
                      className="neon-btn neon-btn-slate px-3 py-2.5 text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      {preAnalyzing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <SearchCheck className="w-3.5 h-3.5" />
                      )}
                      Pre-Analyze
                    </button>

                    <button
                      type="submit"
                      data-testid="dev-ingest-drive-btn"
                      disabled={!driveUrl.trim()}
                      className="flex-1 neon-btn neon-btn-cyan py-2.5 text-xs font-black flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      {isAnyProcessing ? "Queue Link for AI Setup" : "Download & AI Setup"}
                    </button>
                  </div>

                  {preAnalysis && preAnalysis.totalFiles > 0 && (
                    <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 p-2.5 space-y-1">
                      <p className="text-[11px] font-bold text-amber-200">
                        AI Pre-Scan Breakdown: {preAnalysis.totalFiles} detected assets
                      </p>
                      <div className="flex flex-wrap gap-1.5 text-[10px] text-stone-200">
                        {Object.entries(preAnalysis.countsByKind).map(([kind, cnt]) => (
                          <span
                            key={kind}
                            className="px-2 py-0.5 rounded bg-black/50 border border-stone-700 font-mono"
                          >
                            {CATEGORY_LABELS[kind as SyncableAssetKind] || kind}: {cnt}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              )}

              {raceModels.length > 0 && (
                <p className="text-[10px] text-stone-400">
                  AI Engine: {raceModels.join(" • ")} (auto-unzip &amp; queue active)
                </p>
              )}
            </div>

            {/* Non-blocking Warning Toast Banner */}
            {ingestWarning && (
              <div
                role="status"
                className="rounded-xl border border-amber-400/55 bg-amber-500/12 px-3 py-2.5 text-xs text-amber-100 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>{ingestWarning}</span>
              </div>
            )}

            {/* Submitted Packages as Clickable File Cards Showing Queue + AI Setup Process (NO Raw Code) */}
            {packages.length > 0 && (
              <div
                data-testid="vault-packages-list"
                className="rounded-2xl border border-amber-300/35 bg-[#100b0c] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[11px] font-black uppercase tracking-wider text-amber-200">
                      AI Setup Packages &amp; Queue ({packages.length})
                    </h3>
                    <p className="text-[10px] text-stone-400">
                      {isAnyProcessing || queuedCount > 0
                        ? `${isAnyProcessing ? "1 setting up now" : "Ready"}${queuedCount > 0 ? ` • ${queuedCount} waiting in queue` : ""} • Tap any file to view process`
                        : "Tap any file card to inspect its AI setup process"}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {packages.map((pkg, idx) => {
                    const isOpen = expandedPkgId === pkg.id;
                    const sizeText = formatBytesLabel(pkg.sizeBytes);
                    const queuePos =
                      pkg.status === "queued"
                        ? packages
                            .filter((p) => p.status === "queued")
                            .reverse()
                            .findIndex((p) => p.id === pkg.id) + 1
                        : 0;

                    return (
                      <div
                        key={pkg.id}
                        data-testid={`vault-pkg-card-${idx}`}
                        className={`rounded-xl border transition ${
                          pkg.status === "processing"
                            ? "border-amber-300/65 bg-amber-400/10"
                            : pkg.status === "queued"
                              ? "border-orange-400/45 bg-[#150e0c]"
                              : pkg.status === "completed"
                                ? "border-emerald-400/40 bg-[#0d1210]"
                                : pkg.status === "warning"
                                  ? "border-amber-400/45 bg-[#16100a]"
                                  : "border-rose-500/45 bg-[#160b0d]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedPkgId(isOpen ? null : pkg.id)}
                          aria-expanded={isOpen}
                          data-testid={`vault-pkg-toggle-${idx}`}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-lg border border-stone-700/80 bg-[#080607] flex items-center justify-center shrink-0">
                              {pkg.sourceType === "zip" ? (
                                <FolderArchive className="w-4 h-4 text-amber-300" />
                              ) : (
                                <Link2 className="w-4 h-4 text-orange-300" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-white truncate">
                                {pkg.filename}
                              </p>
                              <p className="text-[10px] text-stone-400 truncate">
                                {pkg.status === "completed"
                                  ? `${pkg.addedCount} assets setup • ${formatCategoryBreakdown(pkg.countsByKind)}`
                                  : pkg.status === "processing"
                                    ? "AI unzipping, sorting & setting up..."
                                    : pkg.status === "queued"
                                      ? `In queue (#${queuePos}) — starts automatically next`
                                      : sanitizeProcessText(pkg.summaryNote || "Tap to view details")}
                                {sizeText ? ` • ${sizeText}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {pkg.status === "processing" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/50 text-[10px] font-bold text-amber-200">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Running
                              </span>
                            )}
                            {pkg.status === "queued" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/20 border border-orange-400/45 text-[10px] font-bold text-orange-200">
                                <Clock className="w-3 h-3" />
                                Queued
                              </span>
                            )}
                            {pkg.status === "completed" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-bold text-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                Ready
                              </span>
                            )}
                            {(pkg.status === "warning" || pkg.status === "error") && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/45 text-[10px] font-bold text-amber-200">
                                <AlertTriangle className="w-3 h-3" />
                                Notice
                              </span>
                            )}
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4 text-stone-400" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-stone-400" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div
                            data-testid={`vault-pkg-process-${idx}`}
                            className="px-3 pb-3 pt-1 border-t border-stone-800/70 space-y-2.5"
                          >
                            <div className="space-y-1.5">
                              {pkg.processSteps.map((step) => (
                                <div key={step.id} className="flex items-start gap-2">
                                  <span className="mt-0.5 shrink-0">
                                    {step.status === "done" ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                                    ) : step.status === "active" ? (
                                      <Loader2 className="w-3.5 h-3.5 text-amber-300 animate-spin" />
                                    ) : step.status === "warning" ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                                    ) : step.status === "error" ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                                    ) : (
                                      <Clock className="w-3.5 h-3.5 text-stone-500" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-white leading-tight">
                                      {step.title}
                                    </p>
                                    <p className="text-[10px] text-stone-300 leading-snug">
                                      {sanitizeProcessText(step.detail)}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {pkg.assetNames.length > 0 && (
                              <div className="pt-1.5 border-t border-stone-800/60">
                                <p className="text-[10px] font-bold text-stone-400 mb-1">
                                  Ready in Editor:
                                </p>
                                <div className="flex flex-wrap gap-1">
                                  {pkg.assetNames.slice(0, 14).map((name, nIdx) => (
                                    <span
                                      key={`${pkg.id}_a_${nIdx}`}
                                      className="px-2 py-0.5 rounded-md bg-black/55 border border-stone-800 text-[10px] font-semibold text-amber-100"
                                    >
                                      {name}
                                    </span>
                                  ))}
                                  {pkg.assetNames.length > 14 && (
                                    <span className="px-2 py-0.5 text-[10px] text-stone-400">
                                      +{pkg.assetNames.length - 14} more
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Live 10-Section Equal-Priority Parallel Progress Panel */}
            <div
              data-testid="dev-10-section-progress"
              className="rounded-2xl border border-amber-300/30 bg-[#100b0c] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-amber-200">
                    Live 10-Section Parallel Progress
                  </h3>
                  <p className="text-[10px] text-stone-400">
                    {liveProgress?.status === "running"
                      ? `Setting up all 10 sections simultaneously • ${liveProgress.completedItems}/${liveProgress.totalItems} done`
                      : liveProgress?.status === "completed"
                        ? `Completed ${liveProgress.completedItems}/${liveProgress.totalItems} • Ready in Editor`
                        : "All 10 sections ready with equal parallel priority"}
                  </p>
                </div>
                <span className="text-xs font-mono font-black text-amber-200 shrink-0">
                  {liveProgress?.overallPercent ?? (assets.length > 0 ? 100 : 0)}%
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-stone-900 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-emerald-400 transition-all duration-300"
                  style={{
                    width: `${liveProgress?.status === "idle" ? 0 : liveProgress?.overallPercent ?? 0}%`,
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {ALL_CATEGORIES.map((kind) => {
                  const sec = liveProgress?.sections?.[kind];
                  const libCount = counts[kind] ?? 0;
                  const showRun = sec && sec.total > 0;
                  const pct = showRun ? sec.percent : libCount > 0 ? 100 : 0;
                  const doneTxt = showRun ? `${sec.completed}/${sec.total}` : `${libCount} saved`;
                  const leftTxt = showRun ? `${sec.remaining} left` : "Ready";
                  const statusDot =
                    sec?.status === "running"
                      ? "bg-amber-300 animate-pulse"
                      : sec?.status === "done" || libCount > 0
                        ? "bg-emerald-400"
                        : "bg-stone-600";
                  return (
                    <div
                      key={kind}
                      className="rounded-lg border border-stone-800/90 bg-[#080607] px-2 py-1.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-white flex items-center gap-1 truncate">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot}`} />
                          {CATEGORY_LABELS[kind]}
                        </span>
                        <span className="text-[9px] font-mono text-amber-200 shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-stone-900 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            sec?.status === "running" ? "bg-amber-300" : "bg-emerald-400"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[9px] font-mono text-stone-400">
                        <span>{doneTxt}</span>
                        <span>{leftTxt}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Category Filter & Immutable Asset Library (Zero Delete Buttons, Zero Raw Code) */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setActiveKindFilter("all")}
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                    activeKindFilter === "all"
                      ? "border-amber-300 bg-amber-400/20 text-white"
                      : "border-stone-800 bg-[#0f0b0c] text-stone-400"
                  }`}
                >
                  All ({assets.length})
                </button>
                {ALL_CATEGORIES.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setActiveKindFilter(kind)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                      activeKindFilter === kind
                        ? "border-amber-300 bg-amber-400/20 text-white"
                        : "border-stone-800 bg-[#0f0b0c] text-stone-400"
                    }`}
                  >
                    {CATEGORY_LABELS[kind]} ({counts[kind] ?? 0})
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {filteredAssets.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-stone-800/80 bg-[#0f0b0c]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-[10px] text-stone-400 truncate">
                        {CATEGORY_LABELS[item.kind]} • v{item.version} • Ready in Editor
                      </p>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-[9px] font-bold text-emerald-200">
                      <CloudUpload className="w-2.5 h-2.5" />
                      Locked
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
