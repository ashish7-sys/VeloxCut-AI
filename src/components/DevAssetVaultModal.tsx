import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  FolderArchive,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { SyncableAssetKind } from "../sync/liveAssetSync";
import { fetchJsonWithRecovery } from "../engine/safeJsonRecovery";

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

  const [driveUrl, setDriveUrl] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [preAnalyzing, setPreAnalyzing] = useState(false);
  const [preAnalysis, setPreAnalysis] = useState<PreAnalyzeResult | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [ingestWarning, setIngestWarning] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<IngestResultSummary | null>(null);
  const [showRecoveryLogs, setShowRecoveryLogs] = useState(false);
  const [liveProgress, setLiveProgress] = useState<LiveIngestProgress | null>(null);
  const [activeKindFilter, setActiveKindFilter] = useState<SyncableAssetKind | "all">("all");
  const zipInputRef = useRef<HTMLInputElement | null>(null);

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
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setAuthError(null);
      setPassword("");
      setConfirmPassword("");
      setIngestError(null);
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
    if (!open || !sessionToken || !ingesting) return;
    const id = window.setInterval(() => {
      void loadProgress(sessionToken);
    }, 750);
    return () => window.clearInterval(id);
  }, [open, sessionToken, ingesting, loadProgress]);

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
    setIngestError(null);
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
        if (res.parsed.data.warning) setIngestWarning(res.parsed.data.warning);
      } else {
        setIngestWarning(res.parsed.warning || "Could not inspect link — try ZIP import.");
      }
    } finally {
      setPreAnalyzing(false);
    }
  };

  const handleIngestDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken || !driveUrl.trim()) return;
    setIngesting(true);
    setIngestError(null);
    setIngestWarning(null);
    setLastResult(null);
    try {
      const res = await fetchJsonWithRecovery<IngestResultSummary & { error?: string }>(
        "/api/dev-assets/ingest-drive",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({ driveUrl: driveUrl.trim() }),
        },
        { retries: 2, context: { sourceName: "DriveIngest", sourceUrl: driveUrl.trim() } },
      );
      const data = res.parsed.data;
      if (!data) {
        setIngestWarning(res.parsed.warning || "Google Drive returned a restricted response — use ZIP import or direct file links.");
        return;
      }
      if (data.warning || data.notice || data.isDriveFolderRestricted) {
        setIngestWarning(data.warning || data.notice || "Folder listing restricted — use ZIP import or direct file links");
      }
      if (!res.ok || !data.ok) {
        if (!data.isDriveFolderRestricted && !data.warning) {
          setIngestError(data.error || "Could not ingest from Drive link.");
        }
        return;
      }
      setLastResult(data);
      await Promise.all([loadCatalog(sessionToken), loadProgress(sessionToken)]);
      onSyncUpdated?.();
    } catch {
      setIngestWarning("Drive listing restricted or unreachable — upload a ZIP archive instead.");
    } finally {
      setIngesting(false);
    }
  };

  const handleZipPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !sessionToken) return;

    setIngesting(true);
    setIngestError(null);
    setIngestWarning(null);
    setLastResult(null);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      const res = await fetchJsonWithRecovery<IngestResultSummary & { error?: string }>(
        "/api/dev-assets/ingest-zip",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({
            filename: file.name,
            zipBase64: b64,
            sourceUrl: driveUrl.trim() || undefined,
          }),
        },
        { retries: 2, context: { sourceName: "ZipIngest", filename: file.name } },
      );
      const data = res.parsed.data;
      if (!res.ok || !data || !data.ok) {
        setIngestError(data?.error || res.parsed.warning || "Could not ingest ZIP archive.");
        return;
      }
      if (data.recoveredCount || data.skippedCount) {
        setIngestWarning(
          `Synced with auto-recovery (${data.recoveredCount ?? 0} repaired, ${data.skippedCount ?? 0} skipped).`,
        );
      }
      setLastResult(data);
      await Promise.all([loadCatalog(sessionToken), loadProgress(sessionToken)]);
      onSyncUpdated?.();
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : "Could not upload ZIP archive.");
    } finally {
      setIngesting(false);
    }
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
                  ? `B2 Immutable Storage • Live Sync v${catalogVersion}`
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
                  {b2Configured ? "Locked 10GB" : "Setup Pending"}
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
                  Set your server-side developer Gemini key for parallel free-tier classification ({raceModels.join(" / ") || "free-tier race"}).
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

            {/* Google Drive Link Ingest Form */}
            <form
              onSubmit={(e) => void handleIngestDrive(e)}
              className="rounded-2xl border border-amber-300/35 bg-[#110c0d] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="dev-drive-url"
                  className="text-xs font-extrabold text-white flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5 text-amber-300" />
                  Google Drive Asset Link
                </label>
                <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  No-Delete Lock
                </span>
              </div>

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
                  disabled={ingesting || preAnalyzing || !driveUrl.trim()}
                  onClick={() => void handlePreAnalyzeDrive()}
                  className="neon-btn neon-btn-slate px-3 py-2.5 text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  {preAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SearchCheck className="w-3.5 h-3.5" />}
                  Pre-Analyze
                </button>

                <button
                  type="submit"
                  data-testid="dev-ingest-drive-btn"
                  disabled={ingesting || !driveUrl.trim()}
                  className="flex-1 neon-btn neon-btn-cyan py-2.5 text-xs font-black flex items-center justify-center gap-2"
                >
                  {ingesting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {ingesting ? "Syncing..." : "Analyze, Save to B2 & Sync"}
                </button>

                <input
                  ref={zipInputRef}
                  data-testid="dev-zip-file-input"
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={(e) => void handleZipPicked(e)}
                />
                <button
                  type="button"
                  disabled={ingesting}
                  onClick={() => zipInputRef.current?.click()}
                  title="Upload ZIP directly if Drive folder requires login"
                  className="neon-btn neon-btn-amber px-3 py-2.5 text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <FolderArchive className="w-4 h-4" />
                  ZIP
                </button>
              </div>

              {preAnalysis && preAnalysis.totalFiles > 0 && (
                <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 p-2.5 space-y-1">
                  <p className="text-[11px] font-bold text-amber-200">
                    AI Pre-Scan Breakdown: {preAnalysis.totalFiles} detected assets
                  </p>
                  <div className="flex flex-wrap gap-1.5 text-[10px] text-stone-200">
                    {Object.entries(preAnalysis.countsByKind).map(([kind, cnt]) => (
                      <span key={kind} className="px-2 py-0.5 rounded bg-black/50 border border-stone-700 font-mono">
                        {CATEGORY_LABELS[kind as SyncableAssetKind] || kind}: {cnt}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {raceModels.length > 0 && (
                <p className="text-[10px] text-stone-400">
                  Parallel free-tier models: {raceModels.join(" • ")} (auto-fallback ready)
                </p>
              )}
            </form>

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

            {/* Ingest Error / Result */}
            {ingestError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/50 bg-rose-500/12 px-3 py-2.5 text-xs text-rose-200"
              >
                {ingestError}
              </div>
            )}

            {lastResult && (
              <div
                data-testid="dev-ingest-success"
                className="rounded-xl border border-emerald-400/55 bg-emerald-500/12 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    Synced {lastResult.addedCount} assets • Live Manifest v{lastResult.manifestVersion}
                  </div>
                  {(Number(lastResult.recoveredCount || 0) > 0 || Number(lastResult.skippedCount || 0) > 0) && (
                    <button
                      type="button"
                      onClick={() => setShowRecoveryLogs((v) => !v)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-amber-200 inline-flex items-center gap-1"
                    >
                      Recovered {lastResult.recoveredCount || 0} / Skipped {lastResult.skippedCount || 0}
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-emerald-100/85">
                  Model: <span className="font-mono">{lastResult.modelUsed}</span> ({lastResult.latencyMs}ms) • B2 saved: {lastResult.b2UploadedCount}/{lastResult.addedCount}
                </p>
                {showRecoveryLogs && lastResult.recoveryLogs && lastResult.recoveryLogs.length > 0 && (
                  <div className="mt-1 rounded-lg bg-black/50 p-2 max-h-28 overflow-y-auto text-[10px] font-mono text-amber-100 space-y-0.5">
                    {lastResult.recoveryLogs.map((log, idx) => (
                      <div key={idx}>• {log}</div>
                    ))}
                  </div>
                )}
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
                      ? `Running all 10 sections simultaneously • ${liveProgress.completedItems}/${liveProgress.totalItems} done (${liveProgress.remainingItems} left)`
                      : liveProgress?.status === "completed"
                        ? `Completed ${liveProgress.completedItems}/${liveProgress.totalItems} • 0 left • Model: ${liveProgress.lastModelUsed || "parallel-race"}`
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
                  const leftTxt = showRun ? `${sec.remaining} left` : "0 left";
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

            {/* Category Filter & Immutable Asset Library (Zero Delete Buttons!) */}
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

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {filteredAssets.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-stone-800/80 bg-[#0f0b0c]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-[10px] text-stone-400 font-mono truncate">
                        {CATEGORY_LABELS[item.kind]} • v{item.version} • {item.sha256.slice(0, 8)}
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
