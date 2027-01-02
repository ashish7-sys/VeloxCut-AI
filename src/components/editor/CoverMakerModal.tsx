/**
 * VeloxCut AI — Edit Cover Maker Modal (Module 7)
 * Reset, Save, Select from video (horizontal filmstrip scrubber),
 * Select from album (image picker), Add text overlay.
 * STRICTLY NO "Use template" button or paywalls.
 */
import React, { useMemo, useRef, useState } from "react";
import { ImagePlus, RotateCcw, Type, X } from "lucide-react";
import type { EditorBlueprint } from "../../types/editor";
import { getSafeImageThumb } from "../../engine/mediaProbe";

interface CoverMakerModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  onClose: () => void;
  onSaveCover: (dataUrl: string) => void;
}

export const CoverMakerModal: React.FC<CoverMakerModalProps> = ({
  open,
  blueprint,
  onClose,
  onSaveCover,
}) => {
  const [sourceTab, setSourceTab] = useState<"video" | "album">("video");
  const [coverUrl, setCoverUrl] = useState<string>(() => blueprint.posterUrl || "");
  const [coverText, setCoverText] = useState<string>("");
  const [textColor, setTextColor] = useState<string>("#fff8de");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const frameThumbs = useMemo(() => {
    const out: string[] = [];
    for (const clip of blueprint.videoTrack) {
      const strip = (clip.thumbnails ?? []).filter((u): u is string => Boolean(u));
      if (strip.length > 0) {
        out.push(...strip);
      } else {
        const safe = getSafeImageThumb({
          thumbnailUrl: clip.thumbnailUrl,
          previewUrl: clip.previewUrl,
          mediaType: clip.mediaType,
        });
        if (safe) {
          out.push(safe);
        } else if (
          clip.previewUrl &&
          /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(clip.previewUrl)
        ) {
          out.push(clip.previewUrl);
        }
      }
    }
    if (out.length === 0 && blueprint.posterUrl) out.push(blueprint.posterUrl);
    return Array.from(new Set(out));
  }, [blueprint]);

  if (!open) return null;

  const activePreview = coverUrl || frameThumbs[0] || "";

  const handleSave = () => {
    const c = document.createElement("canvas");
    c.width = 720;
    c.height = 1280;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#050406";
    ctx.fillRect(0, 0, c.width, c.height);

    const finalize = () => {
      if (coverText.trim()) {
        ctx.save();
        ctx.font = "900 76px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(5,4,6,0.72)";
        ctx.fillText(coverText, c.width / 2 + 4, c.height * 0.52 + 4);
        ctx.fillStyle = textColor;
        ctx.fillText(coverText, c.width / 2, c.height * 0.52);
        ctx.restore();
      }
      onSaveCover(c.toDataURL("image/jpeg", 0.88));
      onClose();
    };

    if (activePreview) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const aspect = img.width / Math.max(1, img.height);
        const ca = c.width / c.height;
        let dw = c.width;
        let dh = c.height;
        if (aspect > ca) {
          dw = c.height * aspect;
        } else {
          dh = c.width / aspect;
        }
        ctx.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
        finalize();
      };
      img.onerror = finalize;
      img.src = activePreview;
    } else {
      finalize();
    }
  };

  return (
    <div
      data-testid="cover-maker-modal"
      className="fixed inset-0 z-[95] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Edit cover"
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setCoverUrl(URL.createObjectURL(f));
          e.target.value = "";
        }}
      />

      {/* Header: Close | Reset | Save */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cover maker"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCoverUrl("");
              setCoverText("");
            }}
            className="px-3 py-1.5 rounded-xl border border-stone-700 bg-stone-900 text-xs font-bold text-stone-200 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
          <button
            type="button"
            data-testid="cover-save-btn"
            onClick={handleSave}
            className="px-4 py-1.5 rounded-xl text-xs font-black text-[#050406] cursor-pointer"
            style={{ background: "linear-gradient(135deg,#fff4cf,#e6be7a,#ff7a36)" }}
          >
            Save
          </button>
        </div>
      </div>

      {/* Preview */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        <div className="relative h-full max-h-[420px] aspect-[9/16] rounded-2xl overflow-hidden border border-amber-300/40 bg-[#120d0f] flex items-center justify-center shadow-2xl">
          {activePreview ? (
            <img src={activePreview} alt="Cover preview" className="w-full h-full object-cover" />
          ) : (
            <span className="text-xs text-stone-500">Pick a frame or album photo</span>
          )}
          {coverText.trim() && (
            <span
              className="absolute inset-x-3 top-1/2 -translate-y-1/2 text-center text-2xl font-black drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
              style={{ color: textColor }}
            >
              {coverText}
            </span>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="border-t border-stone-800 bg-[#0c090a] p-4 space-y-3 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSourceTab("video")}
            className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              sourceTab === "video"
                ? "border-amber-300 bg-amber-400/20 text-white"
                : "border-stone-800 bg-[#050406] text-stone-400"
            }`}
          >
            Select from video
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceTab("album");
              fileRef.current?.click();
            }}
            className={`py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              sourceTab === "album"
                ? "border-amber-300 bg-amber-400/20 text-white"
                : "border-stone-800 bg-[#050406] text-stone-400"
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" /> Select from album
          </button>
        </div>

        {/* Horizontal Filmstrip Scrubber */}
        {sourceTab === "video" && (
          <div className="space-y-1">
            <p className="text-[10px] text-stone-400 text-center">Swipe to select frame</p>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {frameThumbs.length === 0 ? (
                <p className="text-[11px] text-stone-500 mx-auto py-3">
                  No frames available yet — choose from album.
                </p>
              ) : (
                frameThumbs.map((src, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setCoverUrl(src)}
                    className={`w-14 h-20 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                      activePreview === src ? "border-amber-300" : "border-stone-800"
                    }`}
                  >
                    <img src={src} alt={`Frame ${i + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Add Text Overlay */}
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4 text-amber-300 shrink-0" />
          <input
            type="text"
            value={coverText}
            onChange={(e) => setCoverText(e.target.value)}
            placeholder="Add text to cover..."
            className="flex-1 rounded-xl border border-stone-700 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300"
          />
          {["#fff8de", "#e6be7a", "#ff7a36", "#ff2814"].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setTextColor(c)}
              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                textColor === c ? "border-white" : "border-stone-700"
              }`}
              style={{ background: c }}
              aria-label={`Cover text color ${c}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
