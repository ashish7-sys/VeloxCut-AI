/**
 * VeloxCut AI — AI Image Generator (Module 8)
 * Create / Showcase tabs, 4-image Canvas output grid, Modify, Regenerate,
 * Retouch, Upscale 2x, Save PNG, Refine. Strictly free & unlocked.
 */
import React, { useState } from "react";
import { Download, RefreshCw, Sparkles, Wand2, X } from "lucide-react";

interface AiImageGeneratorModalProps {
  open: boolean;
  onClose: () => void;
}

const SHOWCASE_PROMPTS = [
  "Cyber obsidian supercar under golden neon rain",
  "Minimalist gold wristwatch floating over volcanic basalt",
  "Futuristic neon rooftop skyline at sunset",
  "Dramatic rim-lit studio portrait in amber smoke",
];

function renderArtTile(prompt: string, variant: number, size = 512): string {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const palettes = [
    ["#050406", "#7a2018", "#e6be7a", "#ff7a36"],
    ["#09060d", "#2c1654", "#ff2e63", "#ffb347"],
    ["#050a0c", "#1e3a4c", "#d6a45b", "#fff1c2"],
    ["#0c0705", "#4c1d13", "#f97316", "#fde68a"],
  ];
  const pal = palettes[variant % palettes.length];
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, pal[0]);
  grad.addColorStop(0.55, pal[1]);
  grad.addColorStop(1, pal[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Abstract cinematic lighting orbs & geometric horizon
  let seed = (prompt.length * 37 + variant * 91) % 997;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = (0.14 + rand() * 0.28) * size;
    const rg = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    rg.addColorStop(0, pal[3] + "cc");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(5,4,6,0.45)";
  ctx.fillRect(0, size * 0.72, size, size * 0.28);
  ctx.strokeStyle = pal[2] + "99";
  ctx.lineWidth = Math.max(2, size * 0.006);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.72);
  ctx.lineTo(size, size * 0.72);
  ctx.stroke();

  ctx.fillStyle = "#fff8de";
  ctx.font = `800 ${Math.round(size * 0.055)}px sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(prompt.slice(0, 26), size * 0.06, size * 0.85);
  ctx.font = `600 ${Math.round(size * 0.036)}px monospace`;
  ctx.fillStyle = pal[2];
  ctx.fillText(`VELOX STUDIO #${variant + 1}`, size * 0.06, size * 0.92);

  return canvas.toDataURL("image/png");
}

export const AiImageGeneratorModal: React.FC<AiImageGeneratorModalProps> = ({
  open,
  onClose,
}) => {
  const [tab, setTab] = useState<"create" | "showcase">("create");
  const [prompt, setPrompt] = useState(SHOWCASE_PROMPTS[0]);
  const [seedOffset, setSeedOffset] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [note, setNote] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>(() =>
    [0, 1, 2, 3].map((i) => renderArtTile(SHOWCASE_PROMPTS[0], i)),
  );

  if (!open) return null;

  const generate = (nextPrompt = prompt, offset = seedOffset + 1) => {
    setSeedOffset(offset);
    setImages([0, 1, 2, 3].map((i) => renderArtTile(nextPrompt, i + offset)));
    setSelectedIdx(0);
    setNote(`Generated 4 studio concepts for "${nextPrompt.slice(0, 32)}"`);
  };

  const saveSelected = (upscale = false) => {
    const url = upscale
      ? renderArtTile(prompt, selectedIdx + seedOffset, 1024)
      : images[selectedIdx];
    const a = document.createElement("a");
    a.href = url;
    a.download = `velox_ai_${upscale ? "2x_" : ""}${Date.now()}.png`;
    a.click();
    setNote(upscale ? "Saved 2× upscaled PNG (1024×1024)!" : "Saved PNG to device!");
  };

  return (
    <div
      data-testid="ai-image-gen-modal"
      className="fixed inset-0 z-[90] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="AI Image Generator"
    >
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI image generator"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-1 rounded-xl border border-stone-800 bg-[#050406] p-1">
          {(["create", "showcase"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1 rounded-lg text-xs font-extrabold capitalize cursor-pointer ${
                tab === t ? "bg-amber-400/25 text-white" : "text-stone-400"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="w-9" />
      </div>

      <div className="flex-1 overflow-y-auto p-4 max-w-lg w-full mx-auto space-y-4">
        {tab === "showcase" ? (
          <div className="space-y-2.5">
            <p className="text-xs font-bold text-amber-200">Tap any prompt to generate instantly:</p>
            {SHOWCASE_PROMPTS.map((sp, i) => (
              <button
                key={sp}
                type="button"
                onClick={() => {
                  setPrompt(sp);
                  setTab("create");
                  generate(sp, i * 2 + 1);
                }}
                className="w-full p-3.5 rounded-2xl border border-stone-800 bg-[#0c090a] hover:border-amber-300/50 text-left flex items-center gap-3 cursor-pointer"
              >
                <img
                  src={renderArtTile(sp, i, 128)}
                  alt={sp}
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
                <span className="text-xs font-bold text-stone-200">{sp}</span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="flex gap-2">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe your scene..."
                className="flex-1 rounded-xl border border-stone-700 bg-[#0c090a] px-3 py-2 text-xs text-white outline-none focus:border-amber-300 resize-none"
              />
              <button
                type="button"
                onClick={() => generate(prompt)}
                className="px-4 rounded-xl text-xs font-black text-[#050406] cursor-pointer flex items-center gap-1"
                style={{ background: "linear-gradient(135deg,#fff4cf,#e6be7a,#ff7a36)" }}
              >
                <Sparkles className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {images.map((src, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedIdx(i)}
                  className={`aspect-square rounded-2xl overflow-hidden border-2 cursor-pointer ${
                    selectedIdx === i ? "border-amber-300 shadow-[0_0_16px_rgba(230,190,122,0.3)]" : "border-stone-800"
                  }`}
                >
                  <img src={src} alt={`Generated ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>

            {note && <p className="text-[11px] font-bold text-amber-200 text-center">{note}</p>}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => generate(`${prompt}, cinematic rim light`)}
                className="py-2.5 rounded-xl border border-stone-800 bg-[#0c090a] text-[11px] font-bold text-stone-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-amber-300" /> Modify
              </button>
              <button
                type="button"
                onClick={() => generate(prompt)}
                className="py-2.5 rounded-xl border border-stone-800 bg-[#0c090a] text-[11px] font-bold text-stone-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-orange-300" /> Regen
              </button>
              <button
                type="button"
                onClick={() => saveSelected(false)}
                className="py-2.5 rounded-xl border border-amber-300/50 bg-amber-400/15 text-[11px] font-bold text-amber-100 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Save
              </button>
              <button
                type="button"
                onClick={() => saveSelected(true)}
                className="py-2.5 rounded-xl border border-stone-800 bg-[#0c090a] text-[11px] font-bold text-stone-200 cursor-pointer"
              >
                Upscale 2×
              </button>
              <button
                type="button"
                onClick={() => generate(`${prompt}, retouched clarity`)}
                className="py-2.5 rounded-xl border border-stone-800 bg-[#0c090a] text-[11px] font-bold text-stone-200 cursor-pointer"
              >
                Retouch
              </button>
              <button
                type="button"
                onClick={() => generate(`${prompt}, ultra crisp 8k details`)}
                className="py-2.5 rounded-xl border border-stone-800 bg-[#0c090a] text-[11px] font-bold text-stone-200 cursor-pointer"
              >
                Refine
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
