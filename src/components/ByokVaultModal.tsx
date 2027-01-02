import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  detectGeminiKeyType,
  maskApiKey,
  verifyUserGeminiKey,
} from "../auth/byokVerification";
import { useAuth } from "../context/AuthContext";

type VerifyStage = "idle" | "format" | "handshake" | "success" | "error";

interface ByokVaultModalProps {
  open: boolean;
  mandatory?: boolean;
  onClose: () => void;
}

const WALKTHROUGH_STEPS = [
  "Open Google AI Studio",
  "Tap Create API Key",
  "Copy AQ. or AIza key",
  "Paste & Lock on Device",
];

export function ByokVaultModal({ open, mandatory = false, onClose }: ByokVaultModalProps) {
  const { byokKeys, saveVerifiedByok, clearByok } = useAuth();
  const [geminiInput, setGeminiInput] = useState(byokKeys?.geminiKey ?? "");
  const [stage, setStage] = useState<VerifyStage>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [verifiedModel, setVerifiedModel] = useState<string | null>(
    byokKeys?.geminiModelVerified ?? null,
  );
  const [verifiedType, setVerifiedType] = useState<"AIza" | "AQ">("AIza");
  const [shakeTick, setShakeTick] = useState(0);
  const [activeWalkStep, setActiveWalkStep] = useState(0);

  // Subtle animated step-by-step walkthrough cycle
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => {
      setActiveWalkStep((s) => (s + 1) % WALKTHROUGH_STEPS.length);
    }, 2200);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const triggerError = (msg: string, httpStatus?: number | null) => {
    setStage("error");
    setErrorMsg(msg);
    setErrorStatus(httpStatus ?? null);
    setShakeTick((t) => t + 1);
  };

  const handleVerifyAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanGemini = geminiInput.trim();
    setErrorMsg(null);
    setErrorStatus(null);

    // Stage 1: Format Check (supports BOTH AIza... and AQ....)
    setStage("format");
    await new Promise((r) => setTimeout(r, 420));
    const detected = detectGeminiKeyType(cleanGemini);
    if (!detected) {
      triggerError(
        '400 Invalid Key Format: Valid Gemini API keys start with "AIza..." or "AQ....".',
        400,
      );
      return;
    }

    // Stage 2: Lightweight GET /v1beta/models handshake via POST /api/verify-user-key
    setStage("handshake");
    const result = await verifyUserGeminiKey(cleanGemini);
    if (!result.valid) {
      triggerError(
        result.message || result.error || "API key verification failed. Check the status code and retry.",
        result.httpStatus ?? null,
      );
      return;
    }

    const modelName = result.activeModels?.[0] || "gemini-2.5-flash";
    setVerifiedModel(modelName);
    setVerifiedType(result.keyType || detected);
    setStage("success");

    await saveVerifiedByok(
      {
        geminiKey: cleanGemini,
        geminiFingerprint: maskApiKey(cleanGemini),
        geminiModelVerified: modelName,
        verifiedAt: new Date().toISOString(),
      },
      result.keyType || detected,
    );

    setTimeout(() => {
      setStage("idle");
      onClose();
    }, 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050406]/92 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-title"
    >
      <div
        key={stage === "error" ? `err-${shakeTick}` : "card"}
        className={`w-full max-w-md neon-card p-5 sm:p-6 space-y-4 shadow-2xl ${
          stage === "error"
            ? "border-rose-500/65 animate-vx-shake"
            : stage === "success"
              ? "border-emerald-400/75"
              : "border-amber-300/55"
        }`}
      >
        {/* Header — STRICTLY NO Close/Skip button when mandatory! */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/app-logo.png"
              alt="VELOX CUT AI"
              className="h-10 w-10 rounded-[10px] shadow-[0_0_16px_rgba(230,190,122,0.32)] shrink-0"
            />
            <div>
              <h2 id="byok-title" className="text-base font-extrabold text-[#fff8de]">
                {mandatory ? "Connect Your Gemini API Key" : "Update Gemini API Key"}
              </h2>
              <p className="text-[11px] text-stone-400">
                Required · Zero Skip · Zero Developer Key Fallback
              </p>
            </div>
          </div>
          {!mandatory && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close vault modal"
              className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Interactive Step-by-Step Setup Walkthrough */}
        <div className="rounded-xl border border-orange-400/35 bg-[#050406] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-orange-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Quick Setup Guide
            </span>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 underline underline-offset-2"
            >
              Get Free Key <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {WALKTHROUGH_STEPS.map((label, idx) => (
              <div
                key={label}
                className={`rounded-lg px-2 py-1.5 border text-[10px] font-semibold flex items-center gap-1.5 transition-colors ${
                  idx === activeWalkStep
                    ? "border-amber-300/75 bg-amber-400/18 text-white"
                    : "text-stone-300 bg-[#0c090a] text-stone-300"
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 ${
                    idx === activeWalkStep
                      ? "bg-amber-300 text-[#050406]"
                      : "text-stone-300 text-stone-300"
                  }`}
                >
                  {idx + 1}
                </span>
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Multi-Stage Live Verification Banner */}
        {stage !== "idle" && (
          <div
            className={`rounded-xl border p-3.5 flex items-center gap-3.5 ${
              stage === "success"
                ? "bg-emerald-500/12 border-emerald-400/50"
                : stage === "error"
                  ? "bg-rose-500/12 border-rose-400/50"
                  : "bg-[#050406] border-amber-300/35"
            }`}
          >
            <div className="shrink-0">
              {(stage === "format" || stage === "handshake") && (
                <div className="relative h-10 w-10 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border-2 border-amber-300/20" />
                  <div className="absolute inset-0 rounded-full border-2 border-t-amber-300 animate-spin" />
                  <ShieldCheck className="h-4 w-4 text-amber-300" />
                </div>
              )}
              {stage === "success" && (
                <div className="h-10 w-10 rounded-full bg-emerald-400 text-[#050406] flex items-center justify-center animate-vx-emerald">
                  <Check className="h-5 w-5 stroke-[3]" />
                </div>
              )}
              {stage === "error" && (
                <div className="h-10 w-10 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/60 flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold text-white">
                {stage === "format" && "Stage 1 · Scanning Key Format"}
                {stage === "handshake" && "Stage 2 · Listing Gemini Models"}
                {stage === "success" && `Verified (${verifiedType}) & Locked On-Device`}
                {stage === "error" &&
                  (errorStatus ? `Verification Failed · HTTP ${errorStatus}` : "Verification Failed")}
              </div>
              <p className="text-[11px] text-stone-300 mt-0.5 leading-snug break-words">
                {stage === "format" && "Validating AIza... or AQ.... key signature..."}
                {stage === "handshake" && "Calling GET /v1beta/models to verify free-tier access..."}
                {stage === "success" && `Active on ${verifiedModel}. Saved strictly on this device.`}
                {stage === "error" && errorMsg}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleVerifyAndSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-stone-300 mb-1.5">
              Gemini API Key (<code className="text-amber-300">AIza...</code> or{" "}
              <code className="text-amber-300">AQ....</code>)
            </label>
            <input
              type="password"
              value={geminiInput}
              onChange={(e) => {
                setGeminiInput(e.target.value);
                if (stage === "error") setStage("idle");
              }}
              placeholder="Paste AIzaSy... or AQ.Ab..."
              autoComplete="off"
              className="w-full min-h-[44px] rounded-xl bg-[#050406] border border-stone-800 px-3.5 text-sm font-mono text-white placeholder:text-stone-500 outline-none focus:border-amber-300"
            />
          </div>

          {/* Safety Notice */}
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/8 px-3 py-2 flex items-start gap-2 text-[11px] text-emerald-100/90">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <span>
              Your key stays <strong>100% stored only on your device</strong> (localStorage /
              Capacitor Preferences) — never uploaded to our servers, Firestore, or Supabase.
            </span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={stage === "format" || stage === "handshake" || stage === "success"}
              className="neon-btn neon-btn-cyan flex-1 min-h-[46px] text-sm inline-flex items-center justify-center gap-2"
            >
              {(stage === "format" || stage === "handshake") && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {stage === "success" ? "Verified & Unlocked!" : "Verify & Lock Key"}
            </button>
            {byokKeys && !mandatory && (
              <button
                type="button"
                onClick={() => {
                  clearByok();
                  setGeminiInput("");
                  setStage("idle");
                }}
                title="Remove saved key"
                className="neon-btn neon-btn-rose min-h-[46px] px-3.5 flex items-center justify-center"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
