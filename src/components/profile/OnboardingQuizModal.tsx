/**
 * VeloxCut AI — Optional / Skippable Onboarding Personalization Quiz (Module 9)
 * Terms + Content Type + Role + Nickname. Strictly free & zero paywalls.
 */
import React, { useState } from "react";
import { Check, ChevronRight, ShieldCheck, Sparkles, X } from "lucide-react";
import {
  loadStudioProfile,
  markOnboardingDone,
  saveStudioProfile,
} from "../../lib/studioStorage";

interface OnboardingQuizModalProps {
  open: boolean;
  onComplete: () => void;
}

const CONTENT_TYPES = [
  "Vlogs & daily life",
  "Promo & marketing",
  "Social media reels",
  "Tutorials & education",
  "Hobbies & gaming",
  "Product showcases",
];

const ROLES = [
  "Personal user",
  "Student",
  "Social media creator",
  "Pro video editor",
  "Small business owner",
  "Teacher",
  "Creative worker",
  "Agency editor",
];

export const OnboardingQuizModal: React.FC<OnboardingQuizModalProps> = ({
  open,
  onComplete,
}) => {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [contentTypes, setContentTypes] = useState<string[]>([]);
  const [role, setRole] = useState<string>("Personal user");
  const [nickname, setNickname] = useState(() => loadStudioProfile().nickname);

  if (!open) return null;

  const finish = () => {
    const profile = loadStudioProfile();
    saveStudioProfile({
      ...profile,
      nickname: nickname.trim() || profile.nickname,
      contentTypes,
      role,
    });
    markOnboardingDone();
    onComplete();
  };

  const skip = () => {
    markOnboardingDone();
    onComplete();
  };

  const toggleType = (item: string) => {
    setContentTypes((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  return (
    <div
      data-testid="onboarding-quiz-modal"
      className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Personalize Velox Cut AI"
    >
      <div className="w-full max-w-md rounded-3xl border border-amber-300/40 bg-[#0c090a] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-2 border-b border-stone-800/80">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
              {step === 0 ? "Welcome" : step === 1 ? "Step 1 of 2" : "Step 2 of 2"}
            </span>
          </div>
          <button
            type="button"
            onClick={skip}
            className="text-xs font-bold text-stone-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            Skip <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 0 && (
            <>
              <div className="space-y-1.5">
                <h2 className="text-xl font-black text-white">Welcome to Velox Cut AI</h2>
                <p className="text-xs text-stone-400 leading-relaxed">
                  Every video, photo, audio, caption, and AI tool is unlocked and free to use on your device.
                </p>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-[#050406] p-4 space-y-3">
                <div className="flex items-center gap-2 text-amber-200 text-xs font-bold">
                  <ShieldCheck className="w-4 h-4" />
                  Terms &amp; Privacy Summary
                </div>
                <p className="text-[11px] text-stone-400 leading-relaxed">
                  Your media stays saved locally inside your browser&apos;s IndexedDB storage. Optional AI features only send prompts using your own configured API key.
                </p>
                <label className="flex items-center gap-2.5 text-xs text-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="accent-amber-400 w-4 h-4"
                  />
                  I agree to Terms of Service &amp; Privacy Policy
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Creator Nickname
                </label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Enter your nickname"
                  className="w-full rounded-xl border border-stone-800 bg-[#050406] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-300"
                />
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-white">What do you want to create?</h2>
                <p className="text-xs text-stone-400">Pick one or more to personalize quick tools.</p>
              </div>
              <div className="space-y-2">
                {CONTENT_TYPES.map((item) => {
                  const active = contentTypes.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleType(item)}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-left text-xs font-bold transition cursor-pointer ${
                        active
                          ? "border-amber-300 bg-amber-400/18 text-white"
                          : "border-stone-800 bg-[#050406] text-stone-300 hover:border-stone-700"
                      }`}
                    >
                      <span>{item}</span>
                      {active && <Check className="w-4 h-4 text-amber-300" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-white">Which role best describes you?</h2>
                <p className="text-xs text-stone-400">Optional — you can change this anytime.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ROLES.map((r) => {
                  const active = role === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className={`px-3 py-3 rounded-xl border text-xs font-bold text-left transition cursor-pointer ${
                        active
                          ? "border-amber-300 bg-gradient-to-br from-amber-400/25 to-orange-500/20 text-white"
                          : "border-stone-800 bg-[#050406] text-stone-300 hover:border-stone-700"
                      }`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-stone-800/80 flex items-center gap-2">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 2 ? 1 : 0))}
              className="px-4 py-3 rounded-xl border border-stone-700 bg-stone-900 text-xs font-bold text-stone-200 cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            disabled={step === 0 && !termsAccepted}
            onClick={() => {
              if (step < 2) setStep((s) => (s === 0 ? 1 : 2));
              else finish();
            }}
            className="flex-1 py-3 rounded-xl text-xs font-black text-[#050406] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={{
              background: "linear-gradient(135deg, #fff4cf 0%, #e6be7a 45%, #ff7a36 100%)",
            }}
          >
            {step < 2 ? (
              <>
                Continue <ChevronRight className="w-4 h-4" />
              </>
            ) : (
              "Start Editing"
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
