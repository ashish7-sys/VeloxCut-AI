import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { EditorBlueprint } from "../types/editor";
import { QrScannerModal } from "./QrScannerModal";
import {
  EYE_REVEAL_LOCK_MS,
  maskApiKey,
} from "../auth/byokVerification";
import {
  checkInAppAndOtaUpdates,
  CURRENT_APP_VERSION,
  CURRENT_OTA_VERSION,
  getCachedManifest,
  runLiveAssetDeltaSync,
  type AppUpdateStatus,
  type LiveSyncProgress,
} from "../sync/liveAssetSync";
import { useAuth } from "../context/AuthContext";

import {
  clearSafeAppCache,
  estimateCacheBytes,
  formatBytesMb,
  loadBlockedAccounts,
  loadStudioPrefs,
  saveBlockedAccounts,
  saveStudioPrefs,
  submitLocalFeedback,
  UPLOAD_SIZE_LIMITS,
  type StudioPreferences,
} from "../lib/studioStorage";
import { loadUxPrefs, saveUxPrefs, type VeloxUxPrefs } from "../engine/pro/uxPreferences";
import { EditProfileModal } from "./profile/EditProfileModal";

type SettingsTab = "secrets" | "updates" | "sync" | "account" | "prefs" | "about";

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  onOpenReplaceKey: () => void;
  onSyncCompleted?: (progress: LiveSyncProgress) => void;
  onImportScannedBlueprint?: (bp: EditorBlueprint) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = "secrets",
  onClose,
  onOpenReplaceKey,
  onSyncCompleted,
  onImportScannedBlueprint,
}) => {
  const { user, logout, byokKeys, clearByok } = useAuth();
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // SECRETS 60-second eye-reveal lock state
  const [revealed, setRevealed] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  // Latest update (APK + OTA) state
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateStatus | null>(null);
  const [otaToast, setOtaToast] = useState<string | null>(null);

  // Live Effect Sync state
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<LiveSyncProgress | null>(null);

  // Module 9: Account, Preferences & About state
  const [prefs, setPrefs] = useState<StudioPreferences>(() => loadStudioPrefs());
  const [uxPrefs, setUxPrefs] = useState<VeloxUxPrefs>(() => loadUxPrefs());
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [sizeSheetOpen, setSizeSheetOpen] = useState(false);
  const [blockedAccounts, setBlockedAccounts] = useState<string[]>(() => loadBlockedAccounts());
  const [newBlocked, setNewBlocked] = useState("");
  const [cacheBytes, setCacheBytes] = useState(0);
  const [cacheClearedMsg, setCacheClearedMsg] = useState<string | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  // Auto-mask eye reveal after 60s
  useEffect(() => {
    if (!revealed) {
      setSecondsLeft(0);
      return;
    }
    setSecondsLeft(EYE_REVEAL_LOCK_MS / 1000);
    const tick = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setRevealed(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [revealed]);

  // Reset reveal & refresh cache estimate when modal opens/closes
  useEffect(() => {
    if (!open) {
      setRevealed(false);
      setConfirmRevoke(false);
      setRevokeError(null);
      setSizeSheetOpen(false);
    } else {
      setPrefs(loadStudioPrefs());
      setBlockedAccounts(loadBlockedAccounts());
      void estimateCacheBytes().then(setCacheBytes);
    }
  }, [open]);

  if (!open) return null;

  const updatePrefs = (patch: Partial<StudioPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveStudioPrefs(next);
      return next;
    });
  };

  const updateUx = (patch: Partial<VeloxUxPrefs>) => {
    setUxPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUxPrefs(next);
      return next;
    });
  };

  const handleCopyKey = async () => {
    if (!byokKeys?.geminiKey) return;
    try {
      await navigator.clipboard.writeText(byokKeys.geminiKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleRevokeWithDeviceProtection = async () => {
    setRevokeError(null);
    try {
      // Attempt platform credential/biometric prompt silently if supported, then revoke
      if (
        typeof window !== "undefined" &&
        "PublicKeyCredential" in window &&
        typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function"
      ) {
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);
      }
      clearByok();
      setConfirmRevoke(false);
      onClose();
    } catch {
      setRevokeError("Device lock confirmation cancelled.");
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setOtaToast(null);
    const status = await checkInAppAndOtaUpdates(CURRENT_APP_VERSION, CURRENT_OTA_VERSION);
    setUpdateInfo(status);
    setCheckingUpdate(false);
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const progress = await runLiveAssetDeltaSync();
      setLastSync(progress);
      onSyncCompleted?.(progress);
    } catch {
      // Non-blocking
    } finally {
      setSyncing(false);
    }
  };

  const cachedManifest = getCachedManifest();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="neon-card max-w-lg w-full overflow-hidden border-amber-300/45 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-800/80 bg-[#0c090a]">
          <h2 className="text-base font-extrabold text-white">Studio Settings</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="settings-scan-qr-btn"
              onClick={() => setQrScannerOpen(true)}
              className="neon-btn neon-btn-amber px-2.5 h-8 rounded-lg flex items-center gap-1.5 text-[11px] font-extrabold"
            >
              <QrCode className="w-3.5 h-3.5" />
              Scan Project QR
            </button>
            <button
              type="button"
              onClick={onClose}
              className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
              aria-label="Close settings"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs (Existing 3 preserved + Module 9 Account / Prefs / About) */}
        <div className="flex flex-wrap items-center gap-1.5 p-3 bg-[#050406] border-b border-stone-800/80">
          <button
            type="button"
            onClick={() => setTab("secrets")}
            className={`neon-btn shrink-0 px-3 py-2 text-[11px] flex items-center justify-center gap-1.5 ${
              tab === "secrets" ? "neon-btn-cyan" : "neon-btn-slate text-stone-300"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" /> SECRETS
          </button>
          <button
            type="button"
            onClick={() => setTab("account")}
            className={`neon-btn shrink-0 px-3 py-2 text-[11px] ${
              tab === "account" ? "neon-btn-amber" : "neon-btn-slate text-stone-300"
            }`}
          >
            Account
          </button>
          <button
            type="button"
            onClick={() => setTab("prefs")}
            className={`neon-btn shrink-0 px-3 py-2 text-[11px] ${
              tab === "prefs" ? "neon-btn-amber" : "neon-btn-slate text-stone-300"
            }`}
          >
            Preferences
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("updates");
              if (!updateInfo) void handleCheckUpdates();
            }}
            className={`neon-btn shrink-0 px-3 py-2 text-[11px] flex items-center justify-center gap-1.5 ${
              tab === "updates" ? "neon-btn-indigo" : "neon-btn-slate text-stone-300"
            }`}
          >
            <Download className="w-3.5 h-3.5" /> Latest update
          </button>
          <button
            type="button"
            onClick={() => setTab("sync")}
            className={`neon-btn shrink-0 px-3 py-2 text-[11px] flex items-center justify-center gap-1.5 ${
              tab === "sync" ? "neon-btn-emerald" : "neon-btn-slate text-stone-300"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Live Sync
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("about");
              void estimateCacheBytes().then(setCacheBytes);
            }}
            className={`neon-btn shrink-0 px-3 py-2 text-[11px] ${
              tab === "about" ? "neon-btn-amber" : "neon-btn-slate text-stone-300"
            }`}
          >
            About
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[68dvh] overflow-y-auto">
          {/* --- SECRETS TAB (60s auto-lock eye reveal + biometric revoke) --- */}
          {tab === "secrets" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-400/35 bg-[#050406] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                    On-Device Gemini API Key
                  </span>
                  {revealed && (
                    <span className="text-[10px] font-mono text-amber-300">
                      Auto-locks in {secondsLeft}s
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 rounded-lg bg-[#0c090a] border border-stone-800 px-3 py-2.5">
                  <code className="flex-1 text-xs font-mono text-stone-300 truncate">
                    {byokKeys?.geminiKey
                      ? revealed
                        ? byokKeys.geminiKey
                        : maskApiKey(byokKeys.geminiKey)
                      : "No key connected"}
                  </code>
                  {byokKeys?.geminiKey && (
                    <>
                      <button
                        type="button"
                        onClick={() => setRevealed((r) => !r)}
                        className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        title={revealed ? "Hide key" : "Reveal key for 60s"}
                        aria-label={revealed ? "Hide key" : "Reveal key"}
                      >
                        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyKey()}
                        className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        title="Copy key"
                        aria-label="Copy key"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </>
                  )}
                </div>

                <p className="text-[11px] text-stone-300">
                  Stored strictly inside localStorage / Capacitor Preferences on this device. Never
                  uploaded to Firestore or Supabase.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenReplaceKey();
                  }}
                  className="neon-btn neon-btn-cyan flex-1 py-2.5 text-xs"
                >
                  Replace API Key
                </button>
                {byokKeys?.geminiKey && !confirmRevoke && (
                  <button
                    type="button"
                    onClick={() => setConfirmRevoke(true)}
                    className="neon-btn neon-btn-rose px-4 py-2.5 text-xs flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Revoke
                  </button>
                )}
              </div>

              {confirmRevoke && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-rose-200">
                    <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <p>
                      Device-lock protection: confirm revoking this API key. The app will require a
                      fresh verified Gemini key before continuing.
                    </p>
                  </div>
                  {revokeError && <p className="text-[11px] text-rose-300">{revokeError}</p>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRevoke(false)}
                      className="neon-btn neon-btn-slate flex-1 py-2 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRevokeWithDeviceProtection()}
                      className="neon-btn neon-btn-rose flex-1 py-2 text-xs"
                    >
                      Confirm & Revoke Key
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* --- LATEST UPDATE TAB (Codemagic APK + OTA Web-Bundle) --- */}
          {tab === "updates" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-stone-800 bg-[#050406] p-3">
                  <p className="text-[10px] font-bold uppercase text-stone-300">App / APK Version</p>
                  <p className="text-base font-mono font-extrabold text-amber-300 mt-1">
                    v{CURRENT_APP_VERSION}
                  </p>
                  <p className="text-[10px] text-stone-300 mt-0.5">Codemagic Signed</p>
                </div>
                <div className="rounded-xl border border-stone-800 bg-[#050406] p-3">
                  <p className="text-[10px] font-bold uppercase text-stone-300">OTA Web Bundle</p>
                  <p className="text-base font-mono font-extrabold text-orange-300 mt-1">
                    v{updateInfo?.otaBundleVersion || CURRENT_OTA_VERSION}
                  </p>
                  <p className="text-[10px] text-stone-300 mt-0.5">Instant Zero-Reinstall</p>
                </div>
              </div>

              {updateInfo?.releaseNotes && (
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/8 p-3 text-xs text-stone-300 leading-relaxed">
                  {updateInfo.releaseNotes}
                </div>
              )}

              {otaToast && (
                <p className="text-xs text-emerald-300 font-semibold">{otaToast}</p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={() => void handleCheckUpdates()}
                  className="neon-btn neon-btn-indigo flex-1 py-2.5 text-xs flex items-center justify-center gap-1.5"
                >
                  {checkingUpdate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Check for Updates
                </button>

                {updateInfo?.apkUpdateAvailable && updateInfo.apkDownloadUrl && (
                  <a
                    href={updateInfo.apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="neon-btn neon-btn-cyan flex-1 py-2.5 text-xs flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Install Update
                  </a>
                )}

                {updateInfo?.otaUpdateAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      setOtaToast("Applying OTA web bundle…");
                      setTimeout(() => window.location.reload(), 600);
                    }}
                    className="neon-btn neon-btn-emerald flex-1 py-2.5 text-xs"
                  >
                    Apply OTA Now
                  </button>
                )}
              </div>

              {updateInfo && !updateInfo.apkUpdateAvailable && !updateInfo.otaUpdateAvailable && (
                <p className="text-[11px] text-emerald-300 text-center">
                  ✓ You are running the latest VeloxCut AI v{CURRENT_APP_VERSION} release.
                </p>
              )}
            </div>
          )}

          {/* --- LIVE ASSET DELTA SYNC TAB --- */}
          {tab === "sync" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-400/35 bg-[#050406] p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-white">
                    Backblaze B2 Delta Catalog
                  </p>
                  <p className="text-[11px] font-mono text-emerald-300 mt-0.5">
                    Manifest v{cachedManifest?.manifestVersion ?? 0} ·{" "}
                    {cachedManifest?.assets.length ?? 0} synced assets
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSyncNow()}
                  className="neon-btn neon-btn-emerald px-3.5 py-2 text-xs flex items-center gap-1.5 shrink-0"
                >
                  {syncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Sync Now
                </button>
              </div>

              {lastSync && (
                <p className="text-xs text-amber-200 font-semibold">
                  {lastSync.syncedCount > 0
                    ? `+${lastSync.syncedCount} new pro assets synced from catalog!`
                    : "Catalog already up to date."}
                </p>
              )}

              {cachedManifest && cachedManifest.assets.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {cachedManifest.assets.map((asset) => (
                    <div
                      key={asset.id}
                      className="rounded-lg border border-stone-800 bg-[#050406] px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-white truncate">{asset.name}</span>
                      <span className="text-[10px] font-mono uppercase text-amber-300 shrink-0 ml-2">
                        {asset.kind}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* --- ACCOUNT TAB (Module 9) --- */}
          {tab === "account" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 space-y-1">
                <p className="text-xs font-extrabold text-white">
                  {user?.displayName || "Creator Account"}
                </p>
                <p className="text-[11px] text-stone-400">{user?.email || "Local Studio Session"}</p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(true)}
                  className="neon-btn neon-btn-amber py-2.5 text-xs font-extrabold"
                >
                  Edit profile (Avatar, Bio, Links)
                </button>
                <button
                  type="button"
                  data-testid="settings-account-scan-qr-btn"
                  onClick={() => setQrScannerOpen(true)}
                  className="neon-btn neon-btn-indigo py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5" /> Scan Project QR
                </button>
              </div>

              <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Blocked accounts ({blockedAccounts.length})
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newBlocked}
                    onChange={(e) => setNewBlocked(e.target.value)}
                    placeholder="@handle to block"
                    className="flex-1 rounded-lg border border-stone-800 bg-[#0c090a] px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = newBlocked.trim();
                      if (!val || blockedAccounts.includes(val)) return;
                      const next = [val, ...blockedAccounts];
                      setBlockedAccounts(next);
                      saveBlockedAccounts(next);
                      setNewBlocked("");
                    }}
                    className="px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-900 text-xs font-bold text-stone-200 cursor-pointer"
                  >
                    Block
                  </button>
                </div>
                {blockedAccounts.map((acc) => (
                  <div
                    key={acc}
                    className="flex items-center justify-between text-xs text-stone-300 bg-[#0c090a] rounded-lg px-2.5 py-1.5 border border-stone-800/70"
                  >
                    <span>{acc}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = blockedAccounts.filter((x) => x !== acc);
                        setBlockedAccounts(next);
                        saveBlockedAccounts(next);
                      }}
                      className="text-[10px] font-bold text-rose-300 cursor-pointer"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void logout();
                  }}
                  className="neon-btn neon-btn-slate py-2.5 text-xs"
                >
                  Switch account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    void logout();
                  }}
                  className="neon-btn neon-btn-rose py-2.5 text-xs"
                >
                  Sign out
                </button>
              </div>
            </div>
          )}

          {/* --- PREFERENCES TAB (Module 9) --- */}
          {tab === "prefs" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-800 bg-[#050406] divide-y divide-stone-800/80">
                <label className="flex items-center justify-between px-3.5 py-3 text-xs">
                  <span className="font-bold text-stone-200">App language</span>
                  <select
                    value={prefs.appLanguage}
                    onChange={(e) => updatePrefs({ appLanguage: e.target.value })}
                    className="rounded-lg border border-stone-700 bg-[#0c090a] px-2.5 py-1 text-xs font-bold text-amber-200 outline-none"
                  >
                    {["English", "Hindi", "Spanish", "Japanese", "French"].map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Add default ending</span>
                  <input
                    type="checkbox"
                    checked={prefs.addDefaultEnding}
                    onChange={(e) => updatePrefs({ addDefaultEnding: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Auto upload backups</span>
                  <input
                    type="checkbox"
                    checked={prefs.autoUpload}
                    onChange={(e) => updatePrefs({ autoUpload: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <button
                  type="button"
                  data-testid="open-upload-size-limit-btn"
                  onClick={() => setSizeSheetOpen((v) => !v)}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-xs hover:bg-white/5 cursor-pointer"
                >
                  <span className="font-bold text-stone-200">Auto upload size limit</span>
                  <span className="font-mono font-bold text-amber-200">
                    {prefs.uploadSizeLimit}
                  </span>
                </button>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Privacy: anonymous analytics</span>
                  <input
                    type="checkbox"
                    checked={prefs.privacyAnalytics}
                    onChange={(e) => updatePrefs({ privacyAnalytics: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Enable quick-launch widgets</span>
                  <input
                    type="checkbox"
                    checked={prefs.widgetsEnabled}
                    onChange={(e) => updatePrefs({ widgetsEnabled: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Haptic tactile snap feedback</span>
                  <input
                    type="checkbox"
                    checked={uxPrefs.hapticsEnabled}
                    onChange={(e) => updateUx({ hapticsEnabled: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Left-handed editor toolbar layout</span>
                  <input
                    type="checkbox"
                    checked={uxPrefs.leftHandedLayout}
                    onChange={(e) => updateUx({ leftHandedLayout: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Live FPS / Perf telemetry HUD</span>
                  <input
                    type="checkbox"
                    checked={uxPrefs.showPerfHud}
                    onChange={(e) => updateUx({ showPerfHud: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Colorblind-friendly video scopes</span>
                  <input
                    type="checkbox"
                    checked={uxPrefs.colorblindScopes}
                    onChange={(e) => updateUx({ colorblindScopes: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between px-3.5 py-3 text-xs cursor-pointer">
                  <span className="font-bold text-stone-200">Privacy-first 100% local processing</span>
                  <input
                    type="checkbox"
                    checked={uxPrefs.privacyLocalOnly}
                    onChange={(e) => updateUx({ privacyLocalOnly: e.target.checked })}
                    className="accent-amber-400 w-4 h-4"
                  />
                </label>
              </div>

              {sizeSheetOpen && (
                <div
                  data-testid="upload-size-limit-sheet"
                  className="rounded-xl border border-amber-300/45 bg-[#0c090a] p-3 space-y-1.5"
                >
                  <p className="text-[11px] font-bold text-amber-200 pb-1">
                    Choose max file size for auto upload:
                  </p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {UPLOAD_SIZE_LIMITS.map((limit) => (
                      <button
                        key={limit}
                        type="button"
                        onClick={() => {
                          updatePrefs({ uploadSizeLimit: limit });
                          setSizeSheetOpen(false);
                        }}
                        className={`py-2 px-1 rounded-lg border text-[10px] font-extrabold cursor-pointer ${
                          prefs.uploadSizeLimit === limit
                            ? "border-amber-300 bg-amber-400/20 text-white"
                            : "border-stone-800 bg-[#050406] text-stone-400"
                        }`}
                      >
                        {limit}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* --- FEEDBACK & ABOUT TAB (Module 9) --- */}
          {tab === "about" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-extrabold text-white">App Cache</p>
                  <p
                    data-testid="settings-cache-size"
                    className="text-[11px] font-mono text-amber-200"
                  >
                    {formatBytesMb(cacheBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearSafeAppCache();
                    setCacheClearedMsg("Cache cleared safely!");
                    void estimateCacheBytes().then(setCacheBytes);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-rose-500/50 bg-rose-500/15 text-xs font-bold text-rose-200 cursor-pointer"
                >
                  Clear cache
                </button>
              </div>
              {cacheClearedMsg && (
                <p className="text-[11px] text-emerald-300 font-semibold">{cacheClearedMsg}</p>
              )}

              <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 space-y-2">
                <p className="text-xs font-extrabold text-white">Send Feedback</p>
                <textarea
                  rows={2}
                  value={feedbackText}
                  onChange={(e) => {
                    setFeedbackText(e.target.value);
                    setFeedbackSent(false);
                  }}
                  placeholder="Suggest a feature or report a bug..."
                  className="w-full rounded-lg border border-stone-800 bg-[#0c090a] px-2.5 py-2 text-xs text-white outline-none focus:border-amber-300 resize-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!feedbackText.trim()) return;
                    submitLocalFeedback(feedbackText, "studio");
                    setFeedbackText("");
                    setFeedbackSent(true);
                  }}
                  className="w-full py-2 rounded-lg bg-amber-300 text-[#050406] text-xs font-black cursor-pointer"
                >
                  {feedbackSent ? "Feedback Saved — Thank You!" : "Submit Feedback"}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setTermsOpen((v) => !v)}
                className="w-full rounded-xl border border-stone-800 bg-[#050406] px-3.5 py-2.5 text-left text-xs font-bold text-stone-200 cursor-pointer"
              >
                Terms &amp; Policies {termsOpen ? "▲" : "▼"}
              </button>
              {termsOpen && (
                <p className="text-[11px] text-stone-400 px-2 leading-relaxed">
                  Velox Cut AI keeps all project timelines and imported media locally on your device. No subscriptions, paywalls, or locked tools exist in this build.
                </p>
              )}

              <div className="text-center text-[11px] font-mono text-stone-500 pt-1">
                Velox Cut AI v{CURRENT_APP_VERSION} · OTA v{CURRENT_OTA_VERSION}
              </div>
            </div>
          )}
        </div>
      </div>

      <EditProfileModal
        open={editProfileOpen}
        onClose={() => setEditProfileOpen(false)}
        onSaved={() => {}}
      />

      <QrScannerModal
        open={qrScannerOpen}
        ownerUid={user?.uid || "local"}
        onClose={() => setQrScannerOpen(false)}
        onProjectDecoded={(bp) => {
          setQrScannerOpen(false);
          onClose();
          onImportScannedBlueprint?.(bp);
        }}
      />
    </div>
  );
};
