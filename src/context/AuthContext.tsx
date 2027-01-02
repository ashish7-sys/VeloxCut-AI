import React, { createContext, useContext, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { auth, googleProvider, testFirestoreConnection } from "../lib/firebase";
import {
  clearUserApiKeyFromDevice,
  clearOptimisticSession,
  isPermissionsSetupDone,
  loadOnDeviceByokMeta,
  loadOptimisticSession,
  loadUserApiKeyFromDevice,
  markPermissionsSetupDone,
  maskApiKey,
  saveOptimisticSession,
  saveUserApiKeyOnDevice,
  type OptimisticAuthSession,
} from "../auth/byokVerification";
import { type ByokVaultKeys } from "../lib/cryptoVault";
import { ensureUserProfile, listUserLessons } from "../lib/firestoreService";
import { setActiveByokHeaders } from "../lib/apiClient";
import type { LearningLesson } from "../types/blueprint";

const GOOGLE_REDIRECT_PENDING_KEY = "veloxcut_google_redirect_pending";
const GOOGLE_RETURN_PATH_KEY = "veloxcut_google_return_path";

export function isReturningFromAuthRedirect(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY) === "1") return true;
  } catch {
    // Ignore storage access errors
  }
  const href = window.location.href || "";
  return (
    href.includes("__firebase") ||
    href.includes("firebaseapp.com/__/auth") ||
    (href.includes("state=") && href.includes("code="))
  );
}

export function formatFirebaseAuthError(err: unknown): {
  code: string;
  message: string;
} {
  const code = (err as { code?: string })?.code || "";
  const raw = err instanceof Error ? err.message : String(err);

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
      return {
        code,
        message:
          "Incorrect email or password. If you are new here, switch to 'Create Account', or tap 'Forgot password?'.",
      };
    case "auth/user-not-found":
      return {
        code,
        message: "No account found with this email. Switch to 'Create Account' to register.",
      };
    case "auth/email-already-in-use":
      return {
        code,
        message: "An account already exists for this email. Switch to 'Sign In' instead.",
      };
    case "auth/invalid-email":
      return { code, message: "Please enter a valid email address." };
    case "auth/weak-password":
      return { code, message: "Password is too weak. Use at least 6 characters." };
    case "auth/operation-not-allowed":
      return {
        code,
        message:
          "This sign-in method is disabled in Firebase Console → Authentication → Sign-in method.",
      };
    case "auth/too-many-requests":
      return {
        code,
        message: "Too many attempts. Please wait a minute and try again.",
      };
    case "auth/popup-blocked":
      return {
        code,
        message: "In-app popup was blocked by the browser. Continuing via browser verification...",
      };
    case "auth/popup-closed-by-user":
      return {
        code,
        message: "Google sign-in popup was closed before completing. Tap 'Continue with Google' to retry.",
      };
    case "auth/cancelled-popup-request":
      return {
        code,
        message: "A previous sign-in popup was replaced. Please tap 'Continue with Google' again.",
      };
    case "auth/unauthorized-domain":
      return {
        code,
        message: "This domain is not authorized in Firebase Console → Authentication → Authorized domains.",
      };
    case "auth/network-request-failed":
      return {
        code,
        message: "Network error reaching Firebase Auth. Check your internet connection and retry.",
      };
    case "auth/user-disabled":
      return { code, message: "This account has been disabled." };
    case "auth/account-exists-with-different-credential":
      return {
        code,
        message:
          "An account already exists with this email using a different sign-in method (try Email or Google).",
      };
    default:
      return {
        code: code || "auth/unknown",
        message: raw.replace(/^Firebase:\s*/i, "").trim() || "Authentication failed.",
      };
  }
}

function buildSessionFromUser(nextUser: User): OptimisticAuthSession {
  return {
    uid: nextUser.uid,
    email: nextUser.email || "",
    displayName: nextUser.displayName || nextUser.email?.split("@")[0] || "Creator",
    photoURL: nextUser.photoURL || undefined,
    idTokenIssuedAt: Date.now(),
  };
}

function clearAuthRedirectFlagsAndCleanUrl(): void {
  if (typeof window === "undefined") return;
  let returnPath = "/";
  try {
    returnPath = sessionStorage.getItem(GOOGLE_RETURN_PATH_KEY) || "/";
    sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
    sessionStorage.removeItem(GOOGLE_RETURN_PATH_KEY);
  } catch {
    // Ignore storage issues
  }
  const href = window.location.href || "";
  const hasAuthArtifacts =
    href.includes("__firebase") ||
    href.includes("about:blank") ||
    (window.location.search.includes("state=") && window.location.search.includes("code=")) ||
    window.location.hash.includes("access_token=");
  if (hasAuthArtifacts) {
    try {
      const target = returnPath.startsWith("/") ? returnPath : "/";
      window.history.replaceState({}, document.title, target);
    } catch {
      // Ignore history API errors
    }
  }
}

interface AuthContextValue {
  user: User | null;
  optimisticSession: OptimisticAuthSession | null;
  effectiveUid: string | null;
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  byokKeys: ByokVaultKeys | null;
  byokLoaded: boolean;
  permissionsDone: boolean;
  lessons: LearningLesson[];
  setLessons: React.Dispatch<React.SetStateAction<LearningLesson[]>>;
  signInWithGoogle: () => Promise<{ ok: boolean; errorCode?: string; error?: string; redirected?: boolean }>;
  signInEmail: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; errorCode?: string; error?: string }>;
  signUpEmail: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<{ ok: boolean; errorCode?: string; error?: string }>;
  resetPassword: (email: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  saveVerifiedByok: (keys: ByokVaultKeys, keyType?: "AIza" | "AQ") => Promise<void>;
  clearByok: () => void;
  completePermissionsSetup: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [optimisticSession, setOptimisticSession] = useState<OptimisticAuthSession | null>(
    () => loadOptimisticSession(),
  );
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(
    () => !loadOptimisticSession() || isReturningFromAuthRedirect(),
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [byokKeys, setByokKeys] = useState<ByokVaultKeys | null>(null);
  const [byokLoaded, setByokLoaded] = useState(false);
  const [permissionsDone, setPermissionsDone] = useState<boolean>(() => isPermissionsSetupDone());
  const [lessons, setLessons] = useState<LearningLesson[]>([]);

  // Load strictly on-device BYOK key immediately on mount
  const hydrateOnDeviceByok = async () => {
    const rawKey = await loadUserApiKeyFromDevice();
    if (rawKey) {
      const meta = loadOnDeviceByokMeta();
      const restored: ByokVaultKeys = {
        geminiKey: rawKey,
        geminiFingerprint: meta?.fingerprint || maskApiKey(rawKey),
        geminiModelVerified: meta?.activeModels?.[0] || "gemini-2.5-flash",
        verifiedAt: meta?.verifiedAtIso || new Date().toISOString(),
      };
      setByokKeys(restored);
      setActiveByokHeaders(restored);
    } else {
      setByokKeys(null);
      setActiveByokHeaders(null);
    }
    setByokLoaded(true);
  };

  const applySignedInUser = async (nextUser: User) => {
    setUser(nextUser);
    setAuthError(null);
    const session = buildSessionFromUser(nextUser);
    saveOptimisticSession(session);
    setOptimisticSession(session);
    setAuthLoading(false);

    try {
      await ensureUserProfile({
        uid: nextUser.uid,
        email: nextUser.email,
        displayName: nextUser.displayName,
        photoURL: nextUser.photoURL,
      });
    } catch {
      // Non-blocking profile sync
    }
    await hydrateOnDeviceByok();
    try {
      const loadedLessons = await listUserLessons(nextUser.uid);
      setLessons(loadedLessons);
    } catch {
      // Non-blocking lesson hydration
    }
  };

  useEffect(() => {
    let active = true;
    let redirectResolving = isReturningFromAuthRedirect();

    void hydrateOnDeviceByok();
    void testFirestoreConnection();

    // Properly await Google redirect result BEFORE clearing state / returning to Login
    const completeRedirectIfNeeded = async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!active) return;
        clearAuthRedirectFlagsAndCleanUrl();
        if (result?.user) {
          await applySignedInUser(result.user);
        }
      } catch (err) {
        if (!active) return;
        clearAuthRedirectFlagsAndCleanUrl();
        const formatted = formatFirebaseAuthError(err);
        if (formatted.code !== "auth/no-current-user") {
          setAuthError(formatted.message);
        }
      } finally {
        redirectResolving = false;
        if (active) setAuthLoading(false);
      }
    };

    void completeRedirectIfNeeded();

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      if (nextUser) {
        clearAuthRedirectFlagsAndCleanUrl();
        await applySignedInUser(nextUser);
      } else {
        // Wait if returning from Google redirect so we don't wipe state prematurely
        if (redirectResolving) return;
        setUser(null);
        setAuthLoading(false);
        clearOptimisticSession();
        setOptimisticSession(null);
        setLessons([]);
      }
    });

    // Guard against returning from an external browser tab with stale pending flag
    const handleFocusBack = () => {
      if (!active) return;
      if (isReturningFromAuthRedirect() && !redirectResolving) {
        redirectResolving = true;
        void completeRedirectIfNeeded();
      }
    };
    window.addEventListener("focus", handleFocusBack);
    window.addEventListener("pageshow", handleFocusBack);

    return () => {
      active = false;
      unsub();
      window.removeEventListener("focus", handleFocusBack);
      window.removeEventListener("pageshow", handleFocusBack);
    };
  }, []);

  /**
   * Google Sign-In:
   * 1) Always opens in an in-app popup window FIRST (not an external browser tab).
   * 2) Falls back to browser redirect ONLY if popup is blocked or unsupported in this environment.
   * 3) Saves return path so redirect immediately snaps back to the app (never stuck on about:blank).
   */
  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred?.user) {
        await applySignedInUser(cred.user);
      }
      return { ok: true };
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      const shouldFallbackToRedirect =
        formatted.code === "auth/popup-blocked" ||
        formatted.code === "auth/operation-not-supported-in-this-environment" ||
        formatted.code === "auth/web-storage-unsupported";

      if (shouldFallbackToRedirect) {
        try {
          if (typeof window !== "undefined") {
            sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, "1");
            sessionStorage.setItem(
              GOOGLE_RETURN_PATH_KEY,
              `${window.location.pathname}${window.location.search}` || "/",
            );
          }
          await signInWithRedirect(auth, googleProvider);
          return { ok: true, redirected: true };
        } catch (redirectErr) {
          clearAuthRedirectFlagsAndCleanUrl();
          const rErr = formatFirebaseAuthError(redirectErr);
          setAuthError(rErr.message);
          return { ok: false, errorCode: rErr.code, error: rErr.message };
        }
      }

      setAuthError(formatted.message);
      return { ok: false, errorCode: formatted.code, error: formatted.message };
    }
  };

  const signInEmail = async (email: string, password: string) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      return { ok: false, errorCode: "auth/invalid-email", error: "Please enter your email address." };
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (cred?.user) {
        await applySignedInUser(cred.user);
      }
      return { ok: true };
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      return { ok: false, errorCode: formatted.code, error: formatted.message };
    }
  };

  const signUpEmail = async (email: string, password: string, displayName: string) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      return { ok: false, errorCode: "auth/invalid-email", error: "Please enter your email address." };
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
      if (cred?.user) {
        await applySignedInUser(cred.user);
      }
      return { ok: true };
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      return { ok: false, errorCode: formatted.code, error: formatted.message };
    }
  };

  const resetPassword = async (email: string) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      return { ok: false, error: "Please enter your email address first." };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      return { ok: false, error: formatted.message };
    }
  };

  const logout = async () => {
    clearAuthRedirectFlagsAndCleanUrl();
    await signOut(auth);
    clearOptimisticSession();
    setOptimisticSession(null);
    setUser(null);
    setAuthError(null);
    // Keep BYOK clear on explicit sign-out for shared device safety
    await clearUserApiKeyFromDevice();
    setByokKeys(null);
    setActiveByokHeaders(null);
  };

  /**
   * STRICT v3.1 Privacy: User API keys stay 100% on-device (localStorage + Capacitor Preferences).
   * NEVER uploaded to Firestore or Supabase!
   */
  const saveVerifiedByok = async (keys: ByokVaultKeys, keyType?: "AIza" | "AQ") => {
    const clean = keys.geminiKey.trim();
    const resolvedType = keyType ?? (clean.startsWith("AQ.") ? "AQ" : "AIza");
    const sanitized: ByokVaultKeys = { ...keys, geminiKey: clean };
    await saveUserApiKeyOnDevice(clean, {
      keyType: resolvedType,
      activeModels: [sanitized.geminiModelVerified || "gemini-2.5-flash"],
      verifiedAtIso: sanitized.verifiedAt || new Date().toISOString(),
    });
    setByokKeys(sanitized);
    setActiveByokHeaders(sanitized);
  };

  const clearByok = () => {
    void clearUserApiKeyFromDevice();
    setByokKeys(null);
    setActiveByokHeaders(null);
  };

  const completePermissionsSetup = () => {
    markPermissionsSetupDone();
    setPermissionsDone(true);
  };

  const effectiveUid = user?.uid ?? optimisticSession?.uid ?? null;

  return (
    <AuthContext.Provider
      value={{
        user,
        optimisticSession,
        effectiveUid,
        authLoading,
        authError,
        clearAuthError: () => setAuthError(null),
        byokKeys,
        byokLoaded,
        permissionsDone,
        lessons,
        setLessons,
        signInWithGoogle,
        signInEmail,
        signUpEmail,
        resetPassword,
        logout,
        saveVerifiedByok,
        clearByok,
        completePermissionsSetup,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
