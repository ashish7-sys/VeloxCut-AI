import React from "react";
import { Check, Loader2, Sparkles, Wand2, X } from "lucide-react";

interface AiPolishModalProps {
  open: boolean;
  phase: "compose" | "review";
  prompt: string;
  loading: boolean;
  error: string | null;
  previewMode: "yours" | "ai";
  summaryBullets: string[];
  modelUsed?: string;
  onChangePrompt: (val: string) => void;
  onGenerate: (prompt: string) => void;
  onToggleMode: (mode: "yours" | "ai") => void;
  onBackToPrompt?: () => void;
  onCancel: () => void;
  onCommit: () => void;
}

const PROMPT_CHIPS = [
  "Cut dead air + beat sync",
  "Neon chroma GLSL + speed ramp",
  "Cinematic gold LUT + slow zoom",
  "2s fast phonk cuts",
];

export const AiPolishModal: React.FC<AiPolishModalProps> = ({
  open,
  phase,
  prompt,
  loading,
  error,
  previewMode,
  summaryBullets,
  modelUsed,
  onChangePrompt,
  onGenerate,
  onToggleMode,
  onBackToPrompt,
  onCancel,
  onCommit,
}) => {
  if (!open) return null;

  return (
    <div
      data-testid="ai-orb-modal"
      className="fixed inset-x-0 bottom-0 z-50 px-3 pb-3 pb-safe pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-lg rounded-2xl border border-orange-400/70 bg-[#0c090a]/98 shadow-[0_0_32px_rgba(255,65,25,0.35)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-stone-800/80 bg-gradient-to-r from-amber-400/12 via-orange-500/15 to-red-500/12">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span className="text-sm font-bold text-white">Velox AI Director</span>
            {modelUsed && phase === "review" && (
              <span className="text-[10px] font-mono text-amber-200/80 px-1.5 py-0.5 rounded bg-black/40">
                {modelUsed}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="neon-btn neon-btn-slate w-7 h-7 rounded-lg flex items-center justify-center"
            aria-label="Close AI enhancer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {loading ? (
            <div className="py-6 flex flex-col items-center gap-2 text-center">
              <Loader2 className="w-6 h-6 text-amber-300 animate-spin" />
              <p className="text-xs font-semibold text-stone-300">
                Re-editing timeline cuts, transitions, curves &amp; GLSL shaders...
              </p>
              <p className="text-[11px] text-stone-400">
                &ldquo;{prompt || "Auto beat sync & pro polish"}&rdquo;
              </p>
            </div>
          ) : phase === "compose" ? (
            <div className="space-y-3" data-testid="ai-orb-composer">
              <p className="text-xs text-stone-300">
                Describe how AI should cut, pace, grade, or stylize your timeline:
              </p>
              <textarea
                rows={3}
                data-testid="ai-orb-prompt-input"
                value={prompt}
                onChange={(e) => onChangePrompt(e.target.value)}
                placeholder="e.g. Split slow scenes every 2s, add velocity speed curve, crimson neon GLSL & punchy hook title..."
                className="w-full rounded-xl border border-stone-700 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300 resize-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {PROMPT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onChangePrompt(chip)}
                    className="px-2.5 py-1 rounded-lg border border-amber-300/35 bg-amber-400/10 text-[10px] font-bold text-amber-100 hover:bg-amber-400/20 cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              {error && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                  {error}
                </div>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onCancel}
                  className="neon-btn neon-btn-slate px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="ai-orb-generate-btn"
                  onClick={() => onGenerate(prompt)}
                  className="neon-btn neon-btn-indigo flex-1 py-2 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Generate AI Edit
                </button>
              </div>
            </div>
          ) : error ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-xs text-rose-200">
                {error}
              </div>
              {onBackToPrompt && (
                <button
                  type="button"
                  onClick={onBackToPrompt}
                  className="neon-btn neon-btn-slate w-full py-2 text-xs"
                >
                  Edit Prompt
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Live Before/After Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#050406] border border-stone-800">
                <button
                  type="button"
                  onClick={() => onToggleMode("yours")}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    previewMode === "yours"
                      ? "bg-stone-800/70 text-white border border-stone-800"
                      : "text-stone-300 hover:text-stone-100"
                  }`}
                >
                  Your Edit
                </button>
                <button
                  type="button"
                  onClick={() => onToggleMode("ai")}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    previewMode === "ai"
                      ? "bg-gradient-to-r from-amber-400/35 to-orange-500/40 text-amber-100 border border-amber-300/70"
                      : "text-stone-300 hover:text-stone-100"
                  }`}
                >
                  AI Pro Upgrade
                </button>
              </div>

              <ul className="space-y-1.5">
                {summaryBullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-stone-300">
                    <span className="mt-1 w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <p className="text-[11px] text-stone-300">
                Preview updates live. After committing, use <span className="text-orange-300 font-semibold">Undo AI Edit</span> beside Undo/Redo anytime.
              </p>

              <div className="flex items-center gap-2 pt-1">
                {onBackToPrompt && (
                  <button
                    type="button"
                    onClick={onBackToPrompt}
                    className="neon-btn neon-btn-slate px-3 py-2 text-xs"
                  >
                    Prompt
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCancel}
                  className="neon-btn neon-btn-slate px-3 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="ai-orb-commit-btn"
                  onClick={onCommit}
                  className="neon-btn neon-btn-indigo flex-1 py-2 text-xs flex items-center justify-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" /> Set in Timeline ✓
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
