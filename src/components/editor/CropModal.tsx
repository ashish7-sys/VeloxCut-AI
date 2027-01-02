/**
 * VeloxCut AI — CapCut-Style Full-Screen Crop Modal
 * Features draggable 4-corner white crop frame, draggable interior pan,
 * rule-of-thirds grid, aspect presets (Free, 9:16, 1:1, 16:9, 4:5, 3:4),
 * Rotate 90°, and Reset. Saves normalized { x, y, width, height } onto VideoClip.crop.
 */
import React, { useEffect, useRef, useState } from "react";
import { Check, RotateCw, RotateCcw, X } from "lucide-react";
import type { CropRect, VideoClip } from "../../types/editor";
import {
  clampCropRect,
  computeAspectPresetCrop,
  DEFAULT_CROP_RECT,
} from "../../engine/keyframeSnapHelper";
import { getOrCreateMediaObjectUrl } from "../../engine/mediaBlobStore";
import { isVideoFile } from "../../engine/mediaProbe";

interface CropModalProps {
  open: boolean;
  clip: VideoClip | null;
  currentTimeSec: number;
  onClose: () => void;
  onApply: (clipId: string, crop: CropRect, rotationDeg: number) => void;
}

const ASPECT_PRESETS: Array<{ id: string; label: string; ratio: number | null }> = [
  { id: "free", label: "Free", ratio: null },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
];

type DragHandle = "move" | "tl" | "tr" | "bl" | "br";

export const CropModal: React.FC<CropModalProps> = ({
  open,
  clip,
  currentTimeSec,
  onClose,
  onApply,
}) => {
  const [crop, setCrop] = useState<CropRect>({ ...DEFAULT_CROP_RECT });
  const [rotationDeg, setRotationDeg] = useState(0);
  const [activePreset, setActivePreset] = useState<string>("free");
  const [mediaUrl, setMediaUrl] = useState<string>("");
  const [mediaSize, setMediaSize] = useState<{ w: number; h: number }>({ w: 1080, h: 1920 });

  const mediaBoxRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startCrop: CropRect;
    boxW: number;
    boxH: number;
    ratioLock: number | null;
  } | null>(null);

  useEffect(() => {
    if (!open || !clip) return;
    setCrop(clampCropRect(clip.crop));
    setRotationDeg(clip.transform.rotationDeg || 0);
    setActivePreset("free");
    setMediaUrl(clip.previewUrl || "");

    if (clip.mediaId) {
      let cancelled = false;
      void getOrCreateMediaObjectUrl(clip.mediaId).then((fresh) => {
        if (!cancelled && fresh) setMediaUrl(fresh);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [open, clip]);

  useEffect(() => {
    if (!open || !clip || !videoRef.current) return;
    const vid = videoRef.current;
    const localT = Math.max(0, currentTimeSec - clip.timelineStartSec);
    const target = Math.max(0, clip.trimStartSec + localT * (clip.speed || 1));
    const applySeek = () => {
      try {
        if (Number.isFinite(vid.duration) && vid.duration > 0) {
          vid.currentTime = Math.min(vid.duration - 0.02, target);
        }
      } catch {
        // ignore
      }
    };
    if (vid.readyState >= 1) applySeek();
    else vid.addEventListener("loadedmetadata", applySeek, { once: true });
  }, [open, clip, mediaUrl, currentTimeSec]);

  if (!open || !clip) return null;

  const isImageUrl = Boolean(mediaUrl) && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(mediaUrl);
  const isVid = !isImageUrl && (clip.mediaType === "video" || (Boolean(mediaUrl) && isVideoFile(mediaUrl)));
  const currentPresetRatio = ASPECT_PRESETS.find((p) => p.id === activePreset)?.ratio ?? null;

  const beginDrag = (e: React.PointerEvent<HTMLElement>, handle: DragHandle) => {
    e.stopPropagation();
    const box = mediaBoxRef.current?.getBoundingClientRect();
    if (!box || box.width < 10 || box.height < 10) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
      boxW: box.width,
      boxH: box.height,
      ratioLock: currentPresetRatio,
    };
  };

  const handleMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / d.boxW;
    const dy = (e.clientY - d.startY) / d.boxH;
    const s = d.startCrop;
    const minSz = 0.1;

    if (d.handle === "move") {
      setCrop(
        clampCropRect({
          x: s.x + dx,
          y: s.y + dy,
          width: s.width,
          height: s.height,
        }),
      );
      return;
    }

    let nx = s.x;
    let ny = s.y;
    let nw = s.width;
    let nh = s.height;

    if (d.handle === "tl") {
      const clampedDx = Math.min(dx, s.width - minSz);
      const clampedDy = Math.min(dy, s.height - minSz);
      nx = Math.max(0, s.x + clampedDx);
      ny = Math.max(0, s.y + clampedDy);
      nw = s.width - (nx - s.x);
      nh = s.height - (ny - s.y);
    } else if (d.handle === "tr") {
      const clampedDy = Math.min(dy, s.height - minSz);
      ny = Math.max(0, s.y + clampedDy);
      nh = s.height - (ny - s.y);
      nw = Math.max(minSz, Math.min(1 - s.x, s.width + dx));
    } else if (d.handle === "bl") {
      const clampedDx = Math.min(dx, s.width - minSz);
      nx = Math.max(0, s.x + clampedDx);
      nw = s.width - (nx - s.x);
      nh = Math.max(minSz, Math.min(1 - s.y, s.height + dy));
    } else if (d.handle === "br") {
      nw = Math.max(minSz, Math.min(1 - s.x, s.width + dx));
      nh = Math.max(minSz, Math.min(1 - s.y, s.height + dy));
    }

    if (d.ratioLock) {
      const mediaAspect = mediaSize.w / Math.max(1, mediaSize.h);
      const targetNormRatio = d.ratioLock / mediaAspect;
      const adjustedH = nw / targetNormRatio;
      if (ny + adjustedH <= 1 && adjustedH >= minSz) {
        nh = adjustedH;
      } else {
        nh = Math.max(minSz, Math.min(1 - ny, nh));
        nw = Math.max(minSz, Math.min(1 - nx, nh * targetNormRatio));
      }
    }

    setCrop(clampCropRect({ x: nx, y: ny, width: nw, height: nh }, minSz));
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleSelectPreset = (preset: { id: string; ratio: number | null }) => {
    setActivePreset(preset.id);
    if (!preset.ratio) return;
    setCrop(computeAspectPresetCrop(mediaSize.w, mediaSize.h, preset.ratio));
  };

  const handleRotate90 = () => {
    setRotationDeg((prev) => {
      const next = prev + 90;
      return next > 180 ? next - 360 : next;
    });
  };

  const handleReset = () => {
    setActivePreset("free");
    setCrop({ ...DEFAULT_CROP_RECT });
    setRotationDeg(0);
  };

  return (
    <div
      data-testid="crop-modal"
      className="fixed inset-0 z-[90] bg-[#050406] text-stone-100 flex flex-col select-none"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800/80 bg-[#0b0a0d] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel crop"
          className="w-9 h-9 rounded-xl border border-stone-700 bg-stone-900/90 flex items-center justify-center text-stone-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="text-center">
          <p className="text-sm font-extrabold tracking-wide text-white">Crop</p>
          <p className="text-[10px] font-mono text-amber-300">
            {Math.round(crop.width * 100)}% × {Math.round(crop.height * 100)}% · {rotationDeg}°
          </p>
        </div>
        <button
          type="button"
          data-testid="crop-apply-btn"
          onClick={() => onApply(clip.id, clampCropRect(crop), rotationDeg)}
          aria-label="Apply crop"
          className="w-9 h-9 rounded-xl bg-amber-400 text-[#0b0806] flex items-center justify-center font-bold shadow cursor-pointer"
        >
          <Check className="w-4.5 h-4.5 stroke-[2.5]" />
        </button>
      </div>

      {/* Main Crop Viewport */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-5 overflow-hidden bg-[#050406]">
        <div
          ref={mediaBoxRef}
          className="relative max-w-full max-h-full flex items-center justify-center touch-none overflow-hidden rounded-lg bg-black"
          style={{
            aspectRatio: `${mediaSize.w} / ${mediaSize.h}`,
            maxHeight: "100%",
            maxWidth: "100%",
            width: mediaSize.w >= mediaSize.h ? "100%" : "auto",
            height: mediaSize.h > mediaSize.w ? "100%" : "auto",
          }}
        >
          {mediaUrl ? (
            isVid ? (
              <video
                ref={videoRef}
                src={mediaUrl}
                muted
                playsInline
                preload="auto"
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setMediaSize({ w: v.videoWidth, h: v.videoHeight });
                  }
                }}
                className="w-full h-full object-contain pointer-events-none"
                style={{ transform: `rotate(${rotationDeg}deg)` }}
              />
            ) : (
              <img
                src={mediaUrl}
                alt={clip.label}
                draggable={false}
                onLoad={(e) => {
                  const im = e.currentTarget;
                  if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                    setMediaSize({ w: im.naturalWidth, h: im.naturalHeight });
                  }
                }}
                className="w-full h-full object-contain pointer-events-none"
                style={{ transform: `rotate(${rotationDeg}deg)` }}
              />
            )
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-stone-400 px-6 text-center">
              {clip.label}
            </div>
          )}

          {/* Dark Scrim Around Active Crop Box */}
          <div
            data-testid="crop-frame"
            onPointerDown={(e) => beginDrag(e, "move")}
            onPointerMove={handleMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute border-2 border-white cursor-move touch-none"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.width * 100}%`,
              height: `${crop.height * 100}%`,
              boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.68)",
            }}
          >
            {/* Rule-of-Thirds Grid Lines */}
            <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/45" />
            <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/45" />
            <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/45" />
            <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/45" />

            {/* 4 Draggable White Corner L-Handles */}
            {(
              [
                { id: "tl", pos: "-top-1 -left-1 border-t-[4px] border-l-[4px]", cur: "cursor-nwse-resize" },
                { id: "tr", pos: "-top-1 -right-1 border-t-[4px] border-r-[4px]", cur: "cursor-nesw-resize" },
                { id: "bl", pos: "-bottom-1 -left-1 border-b-[4px] border-l-[4px]", cur: "cursor-nesw-resize" },
                { id: "br", pos: "-bottom-1 -right-1 border-b-[4px] border-r-[4px]", cur: "cursor-nwse-resize" },
              ] as const
            ).map((h) => (
              <button
                key={h.id}
                type="button"
                aria-label={`Crop corner ${h.id}`}
                data-testid={`crop-handle-${h.id}`}
                onPointerDown={(e) => beginDrag(e, h.id)}
                onPointerMove={handleMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className={`absolute w-7 h-7 border-white ${h.pos} ${h.cur} bg-transparent touch-none`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Aspect Presets & Quick Actions */}
      <div className="border-t border-stone-800/80 bg-[#0b0a0d] px-4 py-3.5 space-y-3 pb-safe shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="crop-rotate-90-btn"
            onClick={handleRotate90}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-100 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5 text-amber-300" />
            Rotate 90°
          </button>
          <button
            type="button"
            data-testid="crop-reset-btn"
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-stone-300" />
            Reset
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {ASPECT_PRESETS.map((preset) => {
            const active = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`crop-preset-${preset.id}`}
                onClick={() => handleSelectPreset(preset)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold shrink-0 cursor-pointer transition ${
                  active
                    ? "border-amber-300 bg-amber-400/20 text-amber-100"
                    : "border-stone-800 bg-[#141217] text-stone-300 hover:border-stone-600"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
