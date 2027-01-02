/**
 * VeloxCut AI — Product Photo AI Background Studio (Module 8)
 * Categories: Studio, Solid Color, Countertop, Outdoor, Interior + drop shadow + PNG export.
 */
import React, { useEffect, useRef, useState } from "react";
import { Download, ImagePlus, X } from "lucide-react";

interface ProductPhotoStudioModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORIES = ["Studio", "Solid Color", "Countertop", "Outdoor", "Interior"] as const;
type BgCategory = (typeof CATEGORIES)[number];

const PRESETS: Record<BgCategory, Array<{ label: string; bg: string }>> = {
  Studio: [
    { label: "Obsidian Glow", bg: "radial-gradient(circle at 50% 42%, #3a2318 0%, #090708 75%)" },
    { label: "Golden Rim", bg: "linear-gradient(145deg, #1b1411 0%, #6b431f 55%, #050406 100%)" },
    { label: "Soft Charcoal", bg: "linear-gradient(180deg, #2b2726 0%, #0d0a0b 100%)" },
  ],
  "Solid Color": [
    { label: "Sand Gold", bg: "#c9a468" },
    { label: "Deep Ember", bg: "#5a1d17" },
    { label: "Warm Ivory", bg: "#efe6d5" },
  ],
  Countertop: [
    { label: "Marble Slate", bg: "linear-gradient(180deg, #2e2a29 0%, #2e2a29 66%, #59524c 67%, #3a3430 100%)" },
    { label: "Walnut Wood", bg: "linear-gradient(180deg, #1e1612 0%, #1e1612 65%, #724729 66%, #452815 100%)" },
    { label: "Cream Stone", bg: "linear-gradient(180deg, #bfb2a0 0%, #bfb2a0 65%, #e5dccb 66%, #c8bca8 100%)" },
  ],
  Outdoor: [
    { label: "Sunset Horizon", bg: "linear-gradient(180deg, #ff7a36 0%, #6b221a 50%, #1a0f0c 100%)" },
    { label: "Golden Meadow", bg: "linear-gradient(180deg, #3f4b3b 0%, #2b3228 60%, #a58046 100%)" },
    { label: "Urban Dusk", bg: "linear-gradient(180deg, #1f1c2e 0%, #4e2a2e 65%, #0c090a 100%)" },
  ],
  Interior: [
    { label: "Gallery Wall", bg: "linear-gradient(180deg, #2f2926 0%, #1c1715 70%, #0f0c0b 100%)" },
    { label: "Boutique Amber", bg: "radial-gradient(circle at 30% 25%, #8a562a 0%, #1a120e 70%)" },
    { label: "Loft Minimal", bg: "linear-gradient(180deg, #4b4744 0%, #24201f 100%)" },
  ],
};

export const ProductPhotoStudioModal: React.FC<ProductPhotoStudioModalProps> = ({
  open,
  onClose,
}) => {
  const [category, setCategory] = useState<BgCategory>("Studio");
  const [activePreset, setActivePreset] = useState(PRESETS.Studio[0]);
  const [productUrl, setProductUrl] = useState(
    "/src/assets/images/clip_product_watch_1798542007154.jpg",
  );
  const [scale, setScale] = useState(0.76);
  const [shadow, setShadow] = useState(0.55);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActivePreset(PRESETS[category][0]);
  }, [category]);

  if (!open) return null;

  const handleExport = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const colors = activePreset.bg.match(/#[0-9a-fA-F]{3,6}/g) || ["#1c1715", "#050406"];
    const grad = ctx.createLinearGradient(0, 0, 0, 1080);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(1, colors[colors.length - 1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      ctx.save();
      ctx.shadowColor = `rgba(0,0,0,${shadow})`;
      ctx.shadowBlur = 46;
      ctx.shadowOffsetY = 24;
      const side = 1080 * scale;
      const aspect = img.width / Math.max(1, img.height);
      const dw = aspect >= 1 ? side : side * aspect;
      const dh = aspect >= 1 ? side / aspect : side;
      ctx.drawImage(img, (1080 - dw) / 2, (1080 - dh) / 2, dw, dh);
      ctx.restore();
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `velox_product_${Date.now()}.png`;
      a.click();
    };
    img.src = productUrl;
  };

  return (
    <div
      data-testid="product-photo-modal"
      className="fixed inset-0 z-[90] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Product Photo Studio"
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setProductUrl(URL.createObjectURL(f));
          e.target.value = "";
        }}
      />

      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product studio"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-sm font-black text-white">Product Photo AI BG</h2>
        <button
          type="button"
          onClick={handleExport}
          className="px-3.5 py-1.5 rounded-xl text-xs font-black text-[#050406] flex items-center gap-1 cursor-pointer"
          style={{ background: "linear-gradient(135deg,#fff4cf,#e6be7a,#ff7a36)" }}
        >
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        <div
          className="relative w-full max-w-sm aspect-square rounded-3xl overflow-hidden border border-amber-300/35 flex items-center justify-center shadow-2xl"
          style={{ background: activePreset.bg }}
        >
          <img
            src={productUrl}
            alt="Product"
            className="rounded-2xl object-contain transition-transform"
            style={{
              width: `${Math.round(scale * 100)}%`,
              height: `${Math.round(scale * 100)}%`,
              boxShadow: `0 24px 48px rgba(0,0,0,${shadow})`,
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="absolute top-3 right-3 px-2.5 py-1.5 rounded-xl bg-black/65 border border-stone-600 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-amber-300" /> Replace
          </button>
        </div>
      </div>

      <div className="border-t border-stone-800 bg-[#0c090a] p-4 space-y-3 shrink-0">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-bold cursor-pointer ${
                category === cat
                  ? "border-amber-300 bg-amber-400/20 text-white"
                  : "border-stone-800 bg-[#050406] text-stone-400"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {PRESETS[category].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setActivePreset(p)}
              className={`rounded-xl border p-2 text-center cursor-pointer ${
                activePreset.label === p.label ? "border-amber-300" : "border-stone-800"
              }`}
            >
              <div className="h-10 rounded-lg mb-1.5" style={{ background: p.bg }} />
              <span className="text-[10px] font-bold text-stone-200">{p.label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 text-[11px]">
          <label className="space-y-1">
            <span className="text-stone-400 font-bold">Product Scale ({Math.round(scale * 100)}%)</span>
            <input
              type="range"
              min={0.45}
              max={0.95}
              step={0.02}
              value={scale}
              onChange={(e) => setScale(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-stone-400 font-bold">Drop Shadow ({Math.round(shadow * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.05}
              value={shadow}
              onChange={(e) => setShadow(Number(e.target.value))}
              className="w-full accent-orange-400"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
