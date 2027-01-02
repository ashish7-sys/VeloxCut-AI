/**
 * VeloxCut AI — Auto Captions Generator Sheet & Progress Modal (Module 6)
 * ZERO Pro locks — all caption styles, bilingual mode, and filler removal are 100% free.
 */
import React, { useRef, useState } from "react";
import { Sparkles, Subtitles, X } from "lucide-react";
import {
  buildCaptionOverlaysFromLines,
  FREE_CAPTION_PRESETS,
  splitScriptIntoCaptionLines,
} from "../../engine/captionHelper";
import type { TextOverlay } from "../../types/editor";

interface AutoCaptionsModalProps {
  open: boolean;
  startSec: number;
  durationSec: number;
  onClose: () => void;
  onOpenBatchEdit: () => void;
  onGeneratedCaptions: (captions: TextOverlay[]) => void;
}

export const AutoCaptionsModal: React.FC<AutoCaptionsModalProps> = ({
  open,
  startSec,
  durationSec,
  onClose,
  onOpenBatchEdit,
  onGeneratedCaptions,
}) => {
  const [source, setSource] = useState<"all" | "voiceover" | "video">("all");
  const [language, setLanguage] = useState("Auto detect");
  const [presetId, setPresetId] = useState(FREE_CAPTION_PRESETS[0].id);
  const [bilingual, setBilingual] = useState(false);
  const [removeFillers, setRemoveFillers] = useState(true);
  const [customTranscript, setCustomTranscript] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const cancelRef = useRef(false);

  if (!open) return null;

  const activePreset =
    FREE_CAPTION_PRESETS.find((p) => p.id === presetId) ?? FREE_CAPTION_PRESETS[0];

  const handleGenerate = () => {
    cancelRef.current = false;
    setProgressPct(8);
    const timer = window.setInterval(() => {
      if (cancelRef.current) {
        window.clearInterval(timer);
        setProgressPct(null);
        return;
      }
      setProgressPct((prev) => {
        const next = (prev ?? 0) + 23;
        if (next >= 100) {
          window.clearInterval(timer);
          const seedScript =
            customTranscript.trim() ||
            "Welcome to Velox Cut AI\nEvery transition hits right on the beat\nDrop your edits in 4K offline\nShare your story with zero limits";
          const lines = splitScriptIntoCaptionLines(seedScript, {
            removeFillers,
            maxWordsPerLine: 7,
          });
          const secondaryLines = bilingual
            ? lines.map((l) => `(${language === "Auto detect" ? "EN" : language.slice(0, 2).toUpperCase()}) ${l}`)
            : undefined;
          const generated = buildCaptionOverlaysFromLines({
            lines,
            startSec,
            totalDurationSec: Math.max(4, durationSec),
            preset: activePreset,
            bilingual,
            secondaryLines,
          });
          onGeneratedCaptions(generated);
          setProgressPct(null);
          onClose();
          return 100;
        }
        return next;
      });
    }, 180);
  };

  return (
    <div
      data-testid="auto-captions-modal"
      className="fixed inset-0 z-[95] bg-black/75 flex items-end justify-center p-3"
      onClick={() => {
        if (progressPct === null) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-amber-300/45 bg-[#0c090a] p-4 space-y-4 max-h-[85dvh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-2 border-b border-stone-800">
          <div className="flex items-center gap-2">
            <Subtitles className="w-4 h-4 text-amber-300" />
            <h2 className="text-sm font-black text-white">Auto captions</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBatchEdit();
              }}
              className="text-[11px] font-bold text-amber-200 cursor-pointer"
            >
              Batch edit
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close auto captions"
              className="w-8 h-8 rounded-lg border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {progressPct !== null ? (
          <div className="py-8 text-center space-y-4">
            <div className="flex items-end justify-center gap-1.5 h-12">
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className="w-1.5 rounded-full bg-gradient-to-t from-[#ff2814] to-[#e6be7a] animate-pulse"
                  style={{ height: `${30 + ((i * 29) % 70)}%` }}
                />
              ))}
            </div>
            <p className="text-sm font-black text-white">
              Generating captions... {progressPct}%
            </p>
            <button
              type="button"
              onClick={() => {
                cancelRef.current = true;
                setProgressPct(null);
              }}
              className="px-5 py-2 rounded-xl border border-stone-700 bg-stone-900 text-xs font-bold text-stone-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <>
            {/* Source */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Generate from
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["all", "voiceover", "video"] as const).map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSource(src)}
                    className={`py-2 rounded-xl border text-xs font-bold capitalize cursor-pointer ${
                      source === src
                        ? "border-amber-300 bg-amber-400/20 text-white"
                        : "border-stone-800 bg-[#050406] text-stone-400"
                    }`}
                  >
                    {src}
                  </button>
                ))}
              </div>
            </div>

            {/* Spoken Language */}
            <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-stone-800 bg-[#050406] text-xs">
              <span className="font-bold text-stone-200">Spoken language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-lg border border-stone-700 bg-[#0c090a] px-2.5 py-1 text-xs font-bold text-amber-200 outline-none"
              >
                {["Auto detect", "English", "Hindi", "Spanish", "Japanese", "French"].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>

            {/* Caption Style Presets (100% Free — ZERO locks) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Caption style (All Free)
              </span>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {FREE_CAPTION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPresetId(p.id)}
                    className={`shrink-0 px-3 py-2.5 rounded-xl border text-center cursor-pointer ${
                      presetId === p.id
                        ? "border-amber-300 bg-amber-400/18"
                        : "border-stone-800 bg-[#050406]"
                    }`}
                  >
                    <span
                      className="block text-xs font-black"
                      style={{ color: p.highlightColor }}
                    >
                      Aa
                    </span>
                    <span className="block text-[10px] font-bold text-stone-300 mt-0.5">
                      {p.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Toggles */}
            <div className="rounded-xl border border-stone-800 bg-[#050406] divide-y divide-stone-800/80">
              <label className="flex items-center justify-between px-3.5 py-2.5 text-xs cursor-pointer">
                <span className="font-bold text-stone-200">Bilingual captions</span>
                <input
                  type="checkbox"
                  checked={bilingual}
                  onChange={(e) => setBilingual(e.target.checked)}
                  className="accent-amber-400 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between px-3.5 py-2.5 text-xs cursor-pointer">
                <span className="font-bold text-stone-200">Identify &amp; remove filler words</span>
                <input
                  type="checkbox"
                  checked={removeFillers}
                  onChange={(e) => setRemoveFillers(e.target.checked)}
                  className="accent-amber-400 w-4 h-4"
                />
              </label>
            </div>

            {/* Optional Custom Transcript */}
            <textarea
              rows={2}
              value={customTranscript}
              onChange={(e) => setCustomTranscript(e.target.value)}
              placeholder="Optional: paste custom lyrics or transcript lines..."
              className="w-full rounded-xl border border-stone-800 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300 resize-none"
            />

            <button
              type="button"
              data-testid="generate-captions-btn"
              onClick={handleGenerate}
              className="w-full py-3.5 rounded-2xl text-sm font-black text-[#050406] flex items-center justify-center gap-2 cursor-pointer"
              style={{ background: "linear-gradient(135deg,#fff4cf,#e6be7a,#ff7a36)" }}
            >
              <Sparkles className="w-4 h-4" />
              Generate
            </button>
          </>
        )}
      </div>
    </div>
  );
};
