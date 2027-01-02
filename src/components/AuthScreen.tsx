import React, { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Eye, EyeOff, Loader2, Lock, Mail, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";

type AuthMode = "signin" | "signup" | "reset";

export function AuthScreen() {
  const { signInWithGoogle, signInEmail, signUpEmail, resetPassword, authError, clearAuthError } =
    useAuth();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

  // Recover quickly if user bounced back from browser/popup without completing auth
  useEffect(() => {
    const clearBusyOnReturn = () => setBusy(false);
    window.addEventListener("pageshow", clearBusyOnReturn);
    return () => window.removeEventListener("pageshow", clearBusyOnReturn);
  }, []);

  useEffect(() => {
    if (authError) {
      if (authError.toLowerCase().includes("authorized domains")) {
        setUnauthorizedDomain(true);
      } else {
        setError(authError);
      }
      setBusy(false);
    }
  }, [authError]);

  const hostname = typeof window !== "undefined" ? window.location.hostname : "";

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    clearAuthError();
    setUnauthorizedDomain(false);
    const res = await signInWithGoogle();
    if (res.redirected) {
      setInfo("Opening browser verification... you will return to VeloxCut automatically.");
      return;
    }
    setBusy(false);
    if (!res.ok) {
      if (res.errorCode === "auth/unauthorized-domain" || res.error?.includes("unauthorized-domain")) {
        setUnauthorizedDomain(true);
      } else {
        setError(res.error || "Google Sign-In failed. You can also sign in with Email & Password.");
      }
    }
  };

  const handleCopyDomain = async () => {
    try {
      await navigator.clipboard.writeText(hostname);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    clearAuthError();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Enter your email address.");
      return;
    }
    setBusy(true);
    if (mode === "reset") {
      const res = await resetPassword(cleanEmail);
      setBusy(false);
      if (res.ok) {
        setInfo("Password reset link sent. Check your inbox (and spam folder).");
      } else {
        setError(res.error || "Could not send reset email.");
      }
      return;
    }
    if (password.length < 6) {
      setBusy(false);
      setError("Password must be at least 6 characters.");
      return;
    }
    const res =
      mode === "signup"
        ? await signUpEmail(cleanEmail, password, displayName)
        : await signInEmail(cleanEmail, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || "Authentication failed.");
    }
  };

  return (
    <div className="min-h-screen bg-[#050406] text-stone-300 flex flex-col lg:flex-row">
      {/* Left cinematic showcase panel */}
      <div className="relative hidden lg:flex lg:w-1/2 overflow-hidden bg-[#0c090a] border-r border-stone-800/80 items-end p-12">
        <img
          src="/src/assets/images/clip_drift_night_1798542004652.jpg"
          alt="VeloxCut AI night tunnel studio frame"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#050406] via-[#050406]/55 to-transparent"
          style={{
            backgroundImage:
              "linear-gradient(to top, #050406 8%, rgba(5,4,6,0.52) 48%, rgba(122,75,33,0.18) 78%, rgba(138,9,5,0.22) 100%)",
          }}
        />
        <div className="relative z-10 max-w-md space-y-4">
          <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-semibold tracking-widest uppercase">
            <Sparkles className="h-4 w-4" />
            Native 1080p 60fps Engine
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight leading-tight text-white">
            Pro AI Video Editing, Ready to Post.
          </h1>
          <p className="text-sm text-stone-300 leading-relaxed">
            Cut manually with frame-accurate keyframes, cubic-bezier graphs, GLSL shaders, and LUTs
            — or launch the autonomous AI Editing Agency and tap Add it to Timeline.
          </p>
        </div>
      </div>

      {/* Right auth card */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/app-logo.png"
              alt="VELOX CUT AI"
              className="h-11 w-11 rounded-[12px] shadow-[0_0_20px_rgba(230,190,122,0.35)] shrink-0"
            />
            <div>
              <h2 className="text-xl font-black tracking-wider vx-gold-text">VELOX CUT AI</h2>
              <p className="text-xs text-stone-400">Sign in to open your private studio</p>
            </div>
          </div>

          <div className="neon-card p-6 space-y-5 border-amber-300/30">
            <button
              type="button"
              onClick={handleGoogle}
              disabled={busy}
              className="w-full min-h-[46px] flex items-center justify-center gap-3 rounded-xl bg-[#fff8de] text-[#050406] font-semibold text-sm hover:bg-[#f0d8a8] transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
              )}
              Continue with Google
            </button>

            {unauthorizedDomain && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-2.5 text-xs text-amber-100">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Add this domain in Firebase Console → Authentication → Settings → Authorized
                    domains to enable Google Sign-In here:
                  </p>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-[#050406] border border-white/10 px-3 py-2">
                  <code className="font-mono text-[11px] text-amber-300 truncate flex-1">
                    {hostname}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyDomain}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium cursor-pointer shrink-0"
                  >
                    {copiedDomain ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copiedDomain ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-stone-300">
              <div className="h-px flex-1 bg-white/10" />
              or use email
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {mode !== "reset" && (
              <div className="grid grid-cols-2 rounded-xl bg-[#050406] border border-white/10 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setInfo(null);
                    clearAuthError();
                  }}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mode === "signin"
                      ? "bg-[#e6be7a] text-[#050406]"
                      : "text-stone-400 hover:text-white"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                    setInfo(null);
                    clearAuthError();
                  }}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mode === "signup"
                      ? "bg-[#e6be7a] text-[#050406]"
                      : "text-stone-400 hover:text-white"
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === "signup" && (
                <div>
                  <label className="block text-xs font-medium text-stone-300 mb-1.5">Name</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    autoComplete="name"
                    className="w-full min-h-[44px] rounded-xl bg-[#050406] border border-white/10 px-3.5 text-sm text-white placeholder:text-stone-500 focus:outline-none focus:border-[#e6be7a]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-300 mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-stone-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] rounded-xl bg-[#050406] border border-white/10 pl-10 pr-3.5 text-sm text-white placeholder:text-stone-500 focus:outline-none focus:border-[#e6be7a]"
                  />
                </div>
              </div>

              {mode !== "reset" && (
                <div>
                  <label className="block text-xs font-medium text-stone-300 mb-1.5">Password</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-stone-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      className="w-full min-h-[44px] rounded-xl bg-[#050406] border border-white/10 pl-10 pr-10 text-sm text-white placeholder:text-stone-500 focus:outline-none focus:border-[#e6be7a]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300 leading-relaxed">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                  {info}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="neon-btn neon-btn-cyan w-full min-h-[46px] text-sm inline-flex items-center justify-center gap-2"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === "signin"
                  ? "Sign In"
                  : mode === "signup"
                    ? "Create Studio Account"
                    : "Send Reset Link"}
              </button>
            </form>

            <div className="flex items-center justify-between text-xs text-stone-300 pt-1">
              {mode === "signin" ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setError(null);
                      setInfo(null);
                    }}
                    className="hover:text-white cursor-pointer"
                  >
                    Create account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setError(null);
                      setInfo(null);
                    }}
                    className="hover:text-white cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setInfo(null);
                  }}
                  className="hover:text-white cursor-pointer"
                >
                  Back to sign in
                </button>
              )}
            </div>
          </div>

          <p className="text-[11px] text-stone-300 text-center leading-relaxed">
            Strict BYOK privacy: your Gemini key stays strictly on your device and never falls
            back to shared developer keys.
          </p>
        </div>
      </div>
    </div>
  );
}
