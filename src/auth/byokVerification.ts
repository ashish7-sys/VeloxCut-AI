/**
 * VeloxCut AI v3.1 — StudyQuiz AI Standard Auth & Strict No-Skip BYOK Verification
 * - Supports BOTH `AIza...` and `AQ....` Gemini API keys via `x-goog-api-key`
 * - Stores user API keys STRICTLY on-device (localStorage + Capacitor Preferences)
 * - NEVER uploads API keys to Firestore, Supabase, or developer servers
 * - Optimistic local session token unlocks instantly on repeat launches
 */

export const BYOK_STORAGE_KEY = "veloxcut_user_gemini_key_v1";
export const BYOK_META_KEY = "veloxcut_user_byok_meta_v1";
export const AUTH_SESSION_TOKEN_KEY = "veloxcut_optimistic_session_v1";
export const PERMISSIONS_DONE_KEY = "veloxcut_one_time_permissions_v1";
export const EYE_REVEAL_LOCK_MS = 60_000; // 60 seconds auto-mask lock

export interface OptimisticAuthSession {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  idTokenIssuedAt: number;
}

export interface KeyVerifyResult {
  valid: boolean;
  keyType?: "AIza" | "AQ";
  httpStatus?: number;
  googleStatus?: string;
  activeModels?: string[];
  errorCode?:
    | "INVALID_FORMAT"
    | "INVALID_KEY"
    | "PERMISSION_DENIED"
    | "MODEL_NOT_FOUND"
    | "QUOTA_EXCEEDED"
    | "API_ERROR"
    | "NETWORK_ERROR";
  error?: string;
  message: string;
}

export interface OnDeviceByokMeta {
  keyType: "AIza" | "AQ";
  fingerprint: string;
  activeModels: string[];
  verifiedAtIso: string;
}

interface CapacitorPluginsLike {
  Preferences?: {
    set?: (opts: { key: string; value: string }) => Promise<void>;
    get?: (opts: { key: string }) => Promise<{ value: string | null }>;
    remove?: (opts: { key: string }) => Promise<void>;
  };
}

function getCapacitorPlugins(): CapacitorPluginsLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: { Plugins?: CapacitorPluginsLike } })
    .Capacitor?.Plugins;
}

/** Validate format locally before making any network call (supports AIza & AQ.) */
export function detectGeminiKeyType(rawKey: string): "AIza" | "AQ" | null {
  const key = rawKey.trim();
  if (/^AIza[0-9A-Za-z_-]{30,}$/.test(key)) return "AIza";
  if (/^AQ\.[0-9A-Za-z_.-]{20,}$/.test(key)) return "AQ";
  return null;
}

/** Mask API key safely for Settings -> SECRETS display */
export function maskApiKey(rawKey: string): string {
  const k = rawKey.trim();
  if (k.length <= 10) return "••••••••••";
  return `${k.slice(0, 6)}••••••••••••${k.slice(-4)}`;
}

/**
 * Save key STRICTLY on-device (localStorage + Capacitor Preferences inside Android APK).
 * NEVER call Firestore or Supabase to persist user API keys.
 */
export async function saveUserApiKeyOnDevice(
  rawKey: string,
  meta?: Omit<OnDeviceByokMeta, "fingerprint">,
): Promise<void> {
  const clean = rawKey.trim();
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(BYOK_STORAGE_KEY, clean);
    if (meta) {
      const savedMeta: OnDeviceByokMeta = {
        ...meta,
        fingerprint: maskApiKey(clean),
      };
      localStorage.setItem(BYOK_META_KEY, JSON.stringify(savedMeta));
    }
  }
  const prefs = getCapacitorPlugins()?.Preferences;
  if (prefs?.set) {
    await prefs.set({ key: BYOK_STORAGE_KEY, value: clean });
  }
}

export async function loadUserApiKeyFromDevice(): Promise<string | null> {
  const prefs = getCapacitorPlugins()?.Preferences;
  if (prefs?.get) {
    try {
      const res = await prefs.get({ key: BYOK_STORAGE_KEY });
      if (res?.value) return String(res.value).trim();
    } catch {
      // Fallback to localStorage
    }
  }
  if (typeof localStorage === "undefined") return null;
  const ls = localStorage.getItem(BYOK_STORAGE_KEY);
  return ls ? ls.trim() : null;
}

export function loadOnDeviceByokMeta(): OnDeviceByokMeta | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(BYOK_META_KEY);
    return raw ? (JSON.parse(raw) as OnDeviceByokMeta) : null;
  } catch {
    return null;
  }
}

export async function clearUserApiKeyFromDevice(): Promise<void> {
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(BYOK_STORAGE_KEY);
    localStorage.removeItem(BYOK_META_KEY);
  }
  const prefs = getCapacitorPlugins()?.Preferences;
  if (prefs?.remove) {
    await prefs.remove({ key: BYOK_STORAGE_KEY });
  }
}

/**
 * Optimistic Local Session Persistence:
 * Immediately unlocks UI on startup if a cached session exists, while Firebase Auth
 * refreshes token silently in the background.
 */
export function saveOptimisticSession(session: OptimisticAuthSession): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(AUTH_SESSION_TOKEN_KEY, JSON.stringify(session));
  const prefs = getCapacitorPlugins()?.Preferences;
  if (prefs?.set) {
    void prefs.set({ key: AUTH_SESSION_TOKEN_KEY, value: JSON.stringify(session) });
  }
}

export function loadOptimisticSession(): OptimisticAuthSession | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(AUTH_SESSION_TOKEN_KEY);
    return raw ? (JSON.parse(raw) as OptimisticAuthSession) : null;
  } catch {
    return null;
  }
}

export function clearOptimisticSession(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(AUTH_SESSION_TOKEN_KEY);
  const prefs = getCapacitorPlugins()?.Preferences;
  if (prefs?.remove) {
    void prefs.remove({ key: AUTH_SESSION_TOKEN_KEY });
  }
}

export function isPermissionsSetupDone(): boolean {
  if (typeof localStorage === "undefined") return true;
  return localStorage.getItem(PERMISSIONS_DONE_KEY) === "1";
}

export function markPermissionsSetupDone(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(PERMISSIONS_DONE_KEY, "1");
}

/**
 * Frontend helper: calls backend `POST /api/verify-user-key` with `x-user-gemini-key` header.
 * Supports BOTH `AIza...` and `AQ....` Gemini API keys.
 */
export async function verifyUserGeminiKey(
  rawKey: string,
  apiBaseUrl = "",
): Promise<KeyVerifyResult> {
  const cleanKey = rawKey.trim();
  const keyType = detectGeminiKeyType(cleanKey);
  if (!keyType) {
    return {
      valid: false,
      httpStatus: 400,
      errorCode: "INVALID_FORMAT",
      message: '400 Invalid Key Format: Valid Gemini API keys must start with "AIza..." or "AQ....".',
    };
  }
  try {
    const resp = await fetch(`${apiBaseUrl}/api/verify-user-key`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-gemini-key": cleanKey,
      },
      body: JSON.stringify({ keyType }),
    });
    const data = (await resp.json().catch(() => ({}))) as Partial<KeyVerifyResult>;
    if (!resp.ok || !data?.valid) {
      const httpStatus = data?.httpStatus ?? resp.status;
      return {
        valid: false,
        keyType,
        httpStatus,
        googleStatus: data?.googleStatus,
        errorCode: data?.errorCode || "API_ERROR",
        error: data?.error,
        message:
          data?.message ||
          data?.error ||
          `HTTP ${httpStatus}: Gemini API key verification failed.`,
      };
    }
    return {
      valid: true,
      keyType,
      httpStatus: data.httpStatus ?? resp.status,
      activeModels: data.activeModels || ["gemini-2.5-flash", "gemini-2.0-flash"],
      message: data.message || "API Key verified & securely locked on your device!",
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Unable to reach verification endpoint.";
    return {
      valid: false,
      keyType,
      errorCode: "NETWORK_ERROR",
      message: `Network Error: ${detail}`,
    };
  }
}
