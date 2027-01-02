import type {
  ColorAdjustments,
  CropRect,
  EditorAspectRatio,
  EditorBlueprint,
  VideoClip,
} from "../types/editor";
import { evaluateKeyframes, getClipDurationSec } from "./keyframeEngine";
import { computeAnimationTransform } from "./capcutKeyframeEngine";
import { computeCropSourceRect } from "./webglVideoRenderer";
import {
  buildCssFilterFromAdjust,
  computeContinuousEffectPhase,
  EFFECT_CYCLE_DURATION_SEC,
} from "./shaders";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import {
  buildFrameAccurateChunks,
  detectOptimalConcurrency,
  type RenderChunkRange,
} from "./export/DeviceConcurrency";
import { ParallelExportOrchestrator } from "./export/ParallelExportOrchestrator";
import {
  collectBlueprintAudioTracks,
  encodeMixedAudioBufferToAac,
  type EncodedAudioPacket,
  mixAudioSinglePassOffline,
} from "./export/SinglePassAudioMixer";
import {
  evaluateTextAnimationState,
  getActiveCaptionWordIndex,
  hexToRgba,
  resolveFontCssStack,
  resolveTextPresetKind,
} from "./textEngine";

export type ExportResolution = "480p" | "720p" | "1080p" | "2K" | "4K";
export type ExportFps = 24 | 30 | 60;
export type ExportBitratePreset = "low" | "recommended" | "high";

export function normalizeExportResolution(
  res: EditorBlueprint["resolution"],
): ExportResolution {
  switch (res) {
    case "480p":
      return "480p";
    case "720p":
      return "720p";
    case "2k":
      return "2K";
    case "4k":
      return "4K";
    case "1080p":
    default:
      return "1080p";
  }
}

export function toBlueprintResolution(
  res: ExportResolution,
): EditorBlueprint["resolution"] {
  if (res === "2K") return "2k";
  if (res === "4K") return "4k";
  return res;
}

export interface LocalExportOptions {
  resolution: ExportResolution;
  fps: ExportFps;
  bitratePreset: ExportBitratePreset;
  aspectRatio: EditorAspectRatio;
  durationSec: number;
  projectName: string;
  /** Optional full blueprint for single-pass offline audio mixing (video audio + music/SFX) */
  blueprint?: EditorBlueprint;
  /** Optional blueprint audio cues to mix through Web Audio API when available */
  audioTrack?: EditorBlueprint["audioTrack"];
  /**
   * Callback that renders a single frame at `timeSec` onto the provided offscreen canvas.
   * Must apply strict viewport clipping, contain/zoom/pan/rotate, keyframes, WebGL2 effects
   * (with continuous looping), filters, LUTs, color grading, chroma key, blur, and text.
   */
  renderFrameAtTime: (
    canvas: HTMLCanvasElement,
    timeSec: number,
  ) => Promise<void> | void;
  onProgress: (info: {
    percent: number;
    currentFrame: number;
    totalFrames: number;
    estimatedMb: number;
    writtenMb: number;
  }) => void;
  signal?: AbortSignal;
}

export interface LocalExportResult {
  blob: Blob;
  url: string;
  fileName: string;
  mimeType: string;
  sizeMb: number;
  codecLabel: string;
}

export function toEvenDimension(value: number): number {
  const rounded = Math.round(value);
  return Math.max(2, rounded % 2 === 0 ? rounded : rounded + 1);
}

export function getExportDimensions(
  resolution: ExportResolution,
  aspectRatio: EditorAspectRatio,
): { width: number; height: number } {
  const shortSideMap: Record<ExportResolution, number> = {
    "480p": 480,
    "720p": 720,
    "1080p": 1080,
    "2K": 1440,
    "4K": 2160,
  };
  const base = toEvenDimension(shortSideMap[resolution]);

  switch (aspectRatio) {
    case "1:1":
      return { width: base, height: base };
    case "16:9":
      return { width: toEvenDimension((base * 16) / 9), height: base };
    case "4:5":
      return { width: base, height: toEvenDimension((base * 5) / 4) };
    case "9:16":
    default:
      return { width: base, height: toEvenDimension((base * 16) / 9) };
  }
}

export function getBitrateBps(
  resolution: ExportResolution,
  preset: ExportBitratePreset,
): number {
  const baseMbps: Record<ExportResolution, number> = {
    "480p": 3,
    "720p": 6,
    "1080p": 12,
    "2K": 20,
    "4K": 35,
  };
  const mult = preset === "low" ? 0.6 : preset === "high" ? 1.5 : 1.0;
  return Math.round(baseMbps[resolution] * mult * 1_000_000);
}

export function estimateFileSizeMb(
  durationSec: number,
  resolution: ExportResolution,
  preset: ExportBitratePreset,
): number {
  const bps = getBitrateBps(resolution, preset);
  return Number(
    (((bps / 8) * Math.max(0.5, durationSec)) / (1024 * 1024)).toFixed(1),
  );
}

export function appendClipsSequentially(
  existingClips: VideoClip[],
  incomingClips: VideoClip[],
): { clips: VideoClip[]; totalDurationSec: number } {
  let cursorSec = existingClips.reduce((max, c) => {
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    return Math.max(max, c.timelineStartSec + dur);
  }, 0);

  const appended = incomingClips.map((c) => {
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    const positioned: VideoClip = {
      ...c,
      timelineStartSec: Number(cursorSec.toFixed(3)),
    };
    cursorSec += dur;
    return positioned;
  });

  return {
    clips: [...existingClips, ...appended],
    totalDurationSec: Number(Math.max(0.5, cursorSec).toFixed(2)),
  };
}

/**
 * CapCut-style Rolling LRU Media Decode Cache.
 * Prevents repeated image/video decode stutter during scrubbing and offline frame export.
 */
export interface MediaDecodeCache {
  loadImage: (src: string) => Promise<HTMLImageElement | null>;
  loadVideo: (src: string) => Promise<HTMLVideoElement | null>;
  size: () => number;
  clear: () => void;
}

export function createMediaDecodeCache(maxEntries = 18): MediaDecodeCache {
  const imgCache = new Map<string, HTMLImageElement>();
  const vidCache = new Map<string, HTMLVideoElement>();

  const touch = <T>(map: Map<string, T>, key: string, val: T) => {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  };

  return {
    loadImage: (src: string) => {
      const cached = imgCache.get(src);
      if (cached) {
        touch(imgCache, src, cached);
        return Promise.resolve(cached);
      }
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.decoding = "async";
        img.onload = () => {
          touch(imgCache, src, img);
          resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = src;
      });
    },
    loadVideo: (src: string) => {
      const cached = vidCache.get(src);
      if (cached) {
        touch(vidCache, src, cached);
        return Promise.resolve(cached);
      }
      return new Promise((resolve) => {
        const vid = document.createElement("video");
        vid.crossOrigin = "anonymous";
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = "auto";
        vid.onloadeddata = () => {
          touch(vidCache, src, vid);
          resolve(vid);
        };
        vid.onerror = () => resolve(null);
        vid.src = src;
      });
    },
    size: () => imgCache.size + vidCache.size,
    clear: () => {
      imgCache.clear();
      vidCache.forEach((v) => {
        v.src = "";
      });
      vidCache.clear();
    },
  };
}

function mergeAdjustments(
  base: ColorAdjustments,
  layers: ColorAdjustments[],
): ColorAdjustments {
  let merged: ColorAdjustments = { ...base };
  for (const adj of layers) {
    merged = {
      ...merged,
      lutId: adj.lutId && adj.lutId !== "none" ? adj.lutId : merged.lutId,
      lutIntensity:
        adj.lutId && adj.lutId !== "none"
          ? adj.lutIntensity
          : merged.lutIntensity,
      exposure: merged.exposure + adj.exposure,
      contrast: adj.contrast !== 1 ? adj.contrast : merged.contrast,
      saturation: adj.saturation !== 1 ? adj.saturation : merged.saturation,
      highlights: merged.highlights + adj.highlights,
      shadows: merged.shadows + adj.shadows,
      temperature: merged.temperature + adj.temperature,
      tint: merged.tint + adj.tint,
      vignette: Math.max(merged.vignette, adj.vignette),
      sharpen: Math.max(merged.sharpen, adj.sharpen),
      grain: Math.max(merged.grain, adj.grain),
    };
  }
  return merged;
}

function drawContainMedia(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  naturalW: number,
  naturalH: number,
  stageW: number,
  stageH: number,
  crop?: CropRect,
) {
  if (!naturalW || !naturalH) return;
  const src = computeCropSourceRect(naturalW, naturalH, crop);
  const mediaRatio = src.sw / src.sh;
  const stageRatio = stageW / stageH;
  let drawW = stageW;
  let drawH = stageH;
  if (mediaRatio > stageRatio) {
    drawW = stageW;
    drawH = stageW / mediaRatio;
  } else {
    drawH = stageH;
    drawW = stageH * mediaRatio;
  }
  ctx.drawImage(media, src.sx, src.sy, src.sw, src.sh, -drawW / 2, -drawH / 2, drawW, drawH);
}

/**
 * Renders a single timeline frame strictly clipped to the project aspect ratio,
 * honoring default contain-fit, keyframes, animations, LUT/Adjust spans,
 * continuous modulo effects, overlays, and text.
 */
export async function renderBlueprintFrameToCanvas(
  canvas: HTMLCanvasElement,
  blueprint: EditorBlueprint,
  timeSec: number,
  cache: MediaDecodeCache,
): Promise<void> {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  // Strict viewport clip so zoomed/dragged media never leaks outside frame
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  // Canvas backdrop
  ctx.fillStyle = blueprint.canvasBackground || "#050406";
  ctx.fillRect(0, 0, w, h);

  // Locate active main-track clip
  let activeClip: VideoClip | null = null;
  let localTime = 0;
  let clipDur = 1;
  for (const c of blueprint.videoTrack) {
    const d = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    if (timeSec >= c.timelineStartSec && timeSec < c.timelineStartSec + d) {
      activeClip = c;
      localTime = timeSec - c.timelineStartSec;
      clipDur = d;
      break;
    }
  }
  if (!activeClip && blueprint.videoTrack.length > 0) {
    activeClip = blueprint.videoTrack[blueprint.videoTrack.length - 1];
    clipDur = getClipDurationSec(
      activeClip.trimStartSec,
      activeClip.trimEndSec,
      activeClip.speed,
    );
    localTime = clipDur;
  }

  // Merge overlapping adjustment/filter spans
  const activeAdjLayers = blueprint.adjustmentTrack
    .filter((a) => timeSec >= a.startSec && timeSec <= a.endSec)
    .map((a) => a.adjustments);

  if (activeClip) {
    const anim = computeAnimationTransform(
      activeClip.animationIn || "None",
      activeClip.animationOut || "None",
      activeClip.animationCombo || "None",
      localTime,
      clipDur,
    );
    const scale =
      evaluateKeyframes(
        activeClip.keyframes.scale,
        localTime,
        activeClip.transform.scale,
      ) * anim.scale;
    const xPct =
      evaluateKeyframes(
        activeClip.keyframes.x,
        localTime,
        activeClip.transform.x,
      ) + anim.tx;
    const yPct =
      evaluateKeyframes(
        activeClip.keyframes.y,
        localTime,
        activeClip.transform.y,
      ) + anim.ty;
    const rotDeg =
      evaluateKeyframes(
        activeClip.keyframes.rotationDeg,
        localTime,
        activeClip.transform.rotationDeg,
      ) + anim.rotationDeg;
    const opacity =
      Math.max(
        0,
        Math.min(
          1,
          evaluateKeyframes(
            activeClip.keyframes.opacity,
            localTime,
            activeClip.opacity,
          ),
        ),
      ) * anim.opacity;

    const mergedAdj = mergeAdjustments(activeClip.adjustments, activeAdjLayers);
    const cssFilter = buildCssFilterFromAdjust(mergedAdj);

    const mediaSrc = activeClip.previewUrl;
    if (mediaSrc) {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.filter = cssFilter !== "none" ? cssFilter : "none";
      ctx.translate(
        w / 2 + (xPct / 100) * w,
        h / 2 + (yPct / 100) * h,
      );
      ctx.rotate((rotDeg * Math.PI) / 180);
      ctx.scale(
        scale * (activeClip.transform.flipX ? -1 : 1),
        scale * (activeClip.transform.flipY ? -1 : 1),
      );

      const isStaticRaster = /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(mediaSrc);
      if (activeClip.mediaType === "video" && !isStaticRaster) {
        const vid = await cache.loadVideo(mediaSrc);
        if (vid && vid.videoWidth > 0) {
          const targetT = Math.min(
            Math.max(0, vid.duration - 0.04 || 0),
            activeClip.trimStartSec + localTime * activeClip.speed,
          );
          if (Math.abs(vid.currentTime - targetT) > 0.04) {
            await new Promise<void>((resolve) => {
              const done = () => resolve();
              vid.addEventListener("seeked", done, { once: true });
              vid.currentTime = targetT;
              setTimeout(done, 180);
            });
          }
          drawContainMedia(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, activeClip.crop);
        }
      } else {
        const img = await cache.loadImage(mediaSrc);
        if (img) {
          drawContainMedia(ctx, img, img.naturalWidth, img.naturalHeight, w, h, activeClip.crop);
        }
      }
      ctx.restore();
    }

    // Subtle vignette from merged adjustments
    if (mergedAdj.vignette > 0.02) {
      const grad = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.25,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.72,
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, mergedAdj.vignette)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Flash animation overlay
    if (anim.flash > 0.02) {
      ctx.fillStyle = `rgba(255,244,214,${Math.min(0.9, anim.flash)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // Render Overlay clips with contain fit
  for (const ov of blueprint.overlayTrack) {
    const d = getClipDurationSec(ov.trimStartSec, ov.trimEndSec, ov.speed);
    if (timeSec < ov.timelineStartSec || timeSec > ov.timelineStartSec + d) {
      continue;
    }
    if (!ov.previewUrl || ov.mediaType === "video") continue;
    const img = await cache.loadImage(ov.previewUrl);
    if (!img) continue;
    ctx.save();
    ctx.globalAlpha = ov.opacity;
    ctx.translate(
      w / 2 + (ov.transform.x / 100) * w,
      h / 2 + (ov.transform.y / 100) * h,
    );
    ctx.rotate((ov.transform.rotationDeg * Math.PI) / 180);
    ctx.scale(ov.transform.scale, ov.transform.scale);
    drawContainMedia(ctx, img, img.naturalWidth, img.naturalHeight, w * 0.7, h * 0.7);
    ctx.restore();
  }

  // Continuous modulo shader effects
  for (const fx of blueprint.effectTrack) {
    if (timeSec < fx.startSec || timeSec > fx.endSec) continue;
    const loop = computeContinuousEffectPhase(
      timeSec,
      fx.startSec,
      EFFECT_CYCLE_DURATION_SEC[fx.shaderId] ?? 2.0,
    );
    const pulse = Math.sin(loop.phase * Math.PI * 2) * 0.5 + 0.5;
    if (fx.shaderId === "velocity-impact") {
      const flash = Math.pow(1 - loop.phase, 3) * 0.45;
      ctx.fillStyle = `rgba(255,240,200,${flash})`;
      ctx.fillRect(0, 0, w, h);
    } else if (fx.shaderId === "cyber-glitch") {
      ctx.save();
      ctx.globalAlpha = 0.28 + pulse * 0.22;
      for (let i = 0; i < 6; i++) {
        const barY = ((loop.phase * 7 + i * 0.17) % 1) * h;
        ctx.fillStyle = i % 2 === 0 ? "#ff2814" : "#22d3ee";
        ctx.fillRect(0, barY, w, Math.max(4, h * 0.012));
      }
      ctx.restore();
    } else if (fx.shaderId === "bass-shockwave") {
      const r = loop.phase * Math.max(w, h) * 0.65;
      ctx.save();
      ctx.strokeStyle = `rgba(255,190,90,${(1 - loop.phase) * 0.65})`;
      ctx.lineWidth = Math.max(4, w * 0.012);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (fx.shaderId === "halation-35mm") {
      const grad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.35,
        w * 0.05,
        w * 0.5,
        h * 0.35,
        w * 0.72,
      );
      grad.addColorStop(0, `rgba(255,95,35,${0.28 + pulse * 0.12})`);
      grad.addColorStop(1, "rgba(255,40,20,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (fx.shaderId === "neon-prism") {
      ctx.save();
      ctx.strokeStyle = `hsla(${Math.round(loop.phase * 360)}, 95%, 65%, 0.55)`;
      ctx.lineWidth = Math.max(4, w * 0.01);
      ctx.translate(w / 2, h / 2);
      ctx.rotate(loop.phase * Math.PI * 0.5);
      const box = Math.min(w, h) * (0.45 + pulse * 0.18);
      ctx.strokeRect(-box / 2, -box / 2, box, box);
      ctx.restore();
    }
  }

  // Render Text Overlays — Full CapCut Text Engine parity with PreviewStage
  for (const txt of blueprint.textTrack) {
    if (timeSec < txt.startSec || timeSec > txt.endSec) continue;
    const tLocal = Math.max(0, timeSec - txt.startSec);
    const totalDur = Math.max(0.2, txt.endSec - txt.startSec);
    const kfScale = evaluateKeyframes(txt.keyframes?.scale, tLocal, txt.scale || 1);
    const kfOpacity = evaluateKeyframes(txt.keyframes?.opacity, tLocal, 1);
    const anim = evaluateTextAnimationState(txt, tLocal, totalDur);
    const kind = resolveTextPresetKind(txt);
    const is3D = kind === "3d";
    const isCaption = kind === "caption";
    const scaleFactor = Math.min(w, h) / 420;
    const pxSize = Math.max(
      18,
      Math.round(
        Math.min(w, h) *
          (is3D ? 0.088 : isCaption ? 0.048 : 0.062) *
          Math.max(0.25, kfScale * anim.scale),
      ),
    );
    const weight = txt.fontWeight ?? (is3D ? 900 : isCaption ? 800 : 700);
    const fontStyle = txt.italic ? "italic" : "normal";
    const fontStack = resolveFontCssStack(txt.fontFamily);
    const rawVisible = is3D ? (anim.visibleText || "").toUpperCase() : anim.visibleText || "";
    const lines = rawVisible.split(/\r?\n/);
    if (lines.length === 0 || (lines.length === 1 && lines[0].length === 0)) continue;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, kfOpacity * anim.opacity));
    ctx.translate(
      txt.x * w + anim.txPx * scaleFactor,
      txt.y * h + anim.tyPx * scaleFactor,
    );
    ctx.rotate((((txt.rotationDeg || 0) + anim.rotationDeg) * Math.PI) / 180);
    ctx.font = `${fontStyle} ${weight} ${pxSize}px ${fontStack}`;
    ctx.textAlign = txt.align || "center";
    ctx.textBaseline = "middle";
    if ("letterSpacing" in ctx && typeof txt.letterSpacing === "number") {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        `${(txt.letterSpacing * scaleFactor).toFixed(1)}px`;
    }

    const lineHeightPx = pxSize * (txt.lineHeight ?? (isCaption ? 1.25 : 1.12));
    const maxLineW = lines.reduce(
      (mx, line) => Math.max(mx, ctx.measureText(line).width),
      0,
    );
    const totalH = lineHeightPx * lines.length;
    const bgOp = txt.bgOpacity ?? (isCaption ? 0.84 : 0);

    if (bgOp > 0.01) {
      const padX = Math.max(10, Math.round(pxSize * (isCaption ? 0.45 : 0.34)));
      const padY = Math.max(6, Math.round(pxSize * (isCaption ? 0.24 : 0.16)));
      const boxW = maxLineW + padX * 2;
      const boxH = totalH + padY * 2;
      const rx =
        (txt.align || "center") === "left"
          ? -padX
          : (txt.align || "center") === "right"
            ? -maxLineW - padX
            : -boxW / 2;
      const ry = -boxH / 2;
      const rad = Math.min(boxH / 2, (txt.bgRadius ?? (isCaption ? 12 : 8)) * scaleFactor);
      ctx.save();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.fillStyle = hexToRgba(txt.bgColor || "#050406", bgOp);
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(rx, ry, boxW, boxH, rad);
      } else {
        ctx.rect(rx, ry, boxW, boxH);
      }
      ctx.fill();
      if (isCaption) {
        ctx.strokeStyle = hexToRgba(txt.captionHighlightColor || "#fde047", 0.35);
        ctx.lineWidth = Math.max(1, scaleFactor * 1.1);
        ctx.stroke();
      }
      ctx.restore();
    }

    const yStart = -((lines.length - 1) * lineHeightPx) / 2;
    const strokeW = (txt.strokeWidth ?? 0) * scaleFactor * 1.4;
    const glow = Math.max(0, Math.min(1, txt.glowStrength ?? 0));

    lines.forEach((line, idx) => {
      const ly = yStart + idx * lineHeightPx;

      // Glitch RGB split layer when Glitch In is active
      if (Math.abs(anim.glitchShiftX) > 0.5) {
        const gs = anim.glitchShiftX * scaleFactor;
        ctx.save();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(255,46,99,0.85)";
        ctx.fillText(line, gs, ly);
        ctx.fillStyle = "rgba(34,211,238,0.85)";
        ctx.fillText(line, -gs, ly);
        ctx.restore();
      }

      // True multi-layer 3D depth extrusion stack
      if (is3D) {
        const depthLayers = Math.max(0, Math.min(18, Math.round(txt.depth3D ?? 8)));
        const isNeon = txt.mode === "blender-3d-neon";
        for (let d = depthLayers; d >= 1; d--) {
          ctx.save();
          ctx.shadowColor = "transparent";
          ctx.fillStyle =
            d <= Math.ceil(depthLayers * 0.45)
              ? isNeon ? "#0f4c5c" : "#7c4a12"
              : isNeon ? "#0a1f2d" : "#2d1806";
          ctx.fillText(
            line,
            Math.round(d * 0.45 * scaleFactor),
            ly + Math.round(d * scaleFactor),
          );
          ctx.restore();
        }
      }

      // Caption active word highlight pill
      if (isCaption && (txt.captionStyle || "word-highlight") === "word-highlight") {
        const words = line.trim().split(/\s+/).filter(Boolean);
        if (words.length > 1) {
          const activeIdx = getActiveCaptionWordIndex(line, tLocal, totalDur);
          const spaceW = ctx.measureText(" ").width;
          const totalW = words.reduce((acc, wd, wi) => acc + ctx.measureText(wd).width + (wi > 0 ? spaceW : 0), 0);
          let cursorX = -totalW / 2;
          ctx.save();
          ctx.textAlign = "left";
          words.forEach((wd, wi) => {
            const ww = ctx.measureText(wd).width;
            if (wi === activeIdx) {
              ctx.fillStyle = txt.captionHighlightColor || "#fde047";
              if (typeof ctx.roundRect === "function") {
                ctx.beginPath();
                ctx.roundRect(cursorX - 4 * scaleFactor, ly - pxSize * 0.54, ww + 8 * scaleFactor, pxSize * 1.08, 5 * scaleFactor);
                ctx.fill();
              } else {
                ctx.fillRect(cursorX - 4 * scaleFactor, ly - pxSize * 0.54, ww + 8 * scaleFactor, pxSize * 1.08);
              }
              ctx.fillStyle = "#050406";
            } else {
              ctx.fillStyle = txt.colorHex || "#ffffff";
            }
            ctx.fillText(wd, cursorX, ly);
            cursorX += ww + spaceW;
          });
          ctx.restore();
          return;
        }
      }

      // Drop shadow / glow
      ctx.save();
      ctx.shadowColor =
        glow > 0.1
          ? txt.colorHex || "#e6be7a"
          : txt.shadowColor || "rgba(0,0,0,0.85)";
      ctx.shadowBlur = Math.round(
        ((txt.shadowBlur ?? (is3D ? 12 : 6)) + glow * 16) * scaleFactor,
      );
      ctx.shadowOffsetX = (txt.shadowOffsetX ?? 0) * scaleFactor;
      ctx.shadowOffsetY = (txt.shadowOffsetY ?? 2) * scaleFactor;

      if (strokeW > 0.3) {
        ctx.strokeStyle = txt.strokeColor || "#050406";
        ctx.lineWidth = strokeW;
        ctx.lineJoin = "round";
        ctx.strokeText(line, 0, ly);
      }

      ctx.fillStyle = txt.colorHex || (is3D ? "#f7d692" : "#ffffff");
      ctx.fillText(line, 0, ly);
      ctx.restore();
    });

    ctx.restore();
  }

  ctx.restore();
}

export interface RecorderCandidate {
  mimeType: string;
  ext: "mp4" | "webm";
  codecLabel: string;
  withAudio: boolean;
  omitBitrate?: boolean;
}

/**
 * Selects the minimum H.264 level hex code (ITU-T H.264 Table A-1) required
 * for the given pixel dimensions and frame rate. Using Level 3.0 (42E01E) for
 * 1080p/2K/4K causes Chromium's encoder to throw
 * "The given encoder configuration is not supported by the encoder."
 */
export function pickAvcLevelHex(
  width: number,
  height: number,
  fps: number,
): string {
  const mbW = Math.ceil(width / 16);
  const mbH = Math.ceil(height / 16);
  const frameMacroblocks = mbW * mbH;
  const macroblocksPerSec = frameMacroblocks * Math.max(1, fps);

  if (frameMacroblocks <= 1620 && macroblocksPerSec <= 40_500) return "1E"; // 3.0
  if (frameMacroblocks <= 3600 && macroblocksPerSec <= 108_000) return "1F"; // 3.1
  if (frameMacroblocks <= 5120 && macroblocksPerSec <= 216_000) return "20"; // 3.2
  if (frameMacroblocks <= 8192 && macroblocksPerSec <= 245_760) return "28"; // 4.0
  if (frameMacroblocks <= 8704 && macroblocksPerSec <= 522_240) return "2A"; // 4.2
  if (frameMacroblocks <= 22_080 && macroblocksPerSec <= 589_824) return "32"; // 5.0
  if (frameMacroblocks <= 36_864 && macroblocksPerSec <= 983_040) return "33"; // 5.1
  return "34"; // 5.2
}

export function buildRecorderCandidates(
  hasAudio: boolean,
  width: number,
  height: number,
  fps: number,
): RecorderCandidate[] {
  const level = pickAvcLevelHex(width, height, fps);
  const candidates: RecorderCandidate[] = [];

  if (hasAudio) {
    candidates.push(
      {
        mimeType: `video/mp4;codecs=avc1.6400${level},mp4a.40.2`,
        ext: "mp4",
        codecLabel: "H.264 Local",
        withAudio: true,
      },
      {
        mimeType: `video/mp4;codecs=avc1.4D00${level},mp4a.40.2`,
        ext: "mp4",
        codecLabel: "H.264 Local",
        withAudio: true,
      },
      {
        mimeType: `video/mp4;codecs=avc1.42E0${level},mp4a.40.2`,
        ext: "mp4",
        codecLabel: "H.264 Local",
        withAudio: true,
      },
      {
        mimeType: "video/mp4",
        ext: "mp4",
        codecLabel: "H.264 Local",
        withAudio: true,
      },
      {
        mimeType: "video/webm;codecs=vp9,opus",
        ext: "webm",
        codecLabel: "VP9 Local",
        withAudio: true,
      },
      {
        mimeType: "video/webm;codecs=vp8,opus",
        ext: "webm",
        codecLabel: "VP8 Local",
        withAudio: true,
      },
      {
        mimeType: "video/webm",
        ext: "webm",
        codecLabel: "WebM Local",
        withAudio: true,
      },
    );
  }

  // Video-only candidates (primary when muted, or automatic fallback if audio muxing fails)
  candidates.push(
    {
      mimeType: `video/mp4;codecs=avc1.6400${level}`,
      ext: "mp4",
      codecLabel: "H.264 Local",
      withAudio: false,
    },
    {
      mimeType: `video/mp4;codecs=avc1.4D00${level}`,
      ext: "mp4",
      codecLabel: "H.264 Local",
      withAudio: false,
    },
    {
      mimeType: `video/mp4;codecs=avc1.42E0${level}`,
      ext: "mp4",
      codecLabel: "H.264 Local",
      withAudio: false,
    },
    {
      mimeType: "video/mp4",
      ext: "mp4",
      codecLabel: "H.264 Local",
      withAudio: false,
    },
    {
      mimeType: "video/webm;codecs=vp9",
      ext: "webm",
      codecLabel: "VP9 Local",
      withAudio: false,
    },
    {
      mimeType: "video/webm;codecs=vp8",
      ext: "webm",
      codecLabel: "VP8 Local",
      withAudio: false,
    },
    {
      mimeType: "video/webm",
      ext: "webm",
      codecLabel: "WebM Local",
      withAudio: false,
    },
    {
      mimeType: "video/webm",
      ext: "webm",
      codecLabel: "WebM Local",
      withAudio: false,
      omitBitrate: true,
    },
    {
      mimeType: "",
      ext: "webm",
      codecLabel: "Local Video",
      withAudio: false,
      omitBitrate: true,
    },
  );

  return candidates;
}

export function isEncoderConfigUnsupportedError(err: unknown): boolean {
  if (!err) return false;
  const name =
    err instanceof Error
      ? err.name
      : typeof err === "object" && "name" in err
        ? String((err as { name: unknown }).name)
        : "";
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : String(err);
  const lower = `${name} ${msg}`.toLowerCase();
  return (
    lower.includes("encoder configuration") ||
    lower.includes("not supported") ||
    lower.includes("notsupportederror") ||
    lower.includes("encodingerror") ||
    lower.includes("unsupported") ||
    lower.includes("invalidmodificationerror")
  );
}

export function unwrapRecorderError(event: unknown): Error {
  if (event instanceof Error) return event;
  if (event && typeof event === "object") {
    const recErr = (event as { error?: unknown }).error;
    if (recErr instanceof Error) return recErr;
    if (recErr && typeof recErr === "object" && "message" in recErr) {
      return new Error(String((recErr as { message: unknown }).message));
    }
    if ("message" in event) {
      return new Error(String((event as { message: unknown }).message));
    }
  }
  return new Error("Local video encoder failed to initialize.");
}

export interface EncoderFallbackAttempt {
  resolution: ExportResolution;
  fps: ExportFps;
  width: number;
  height: number;
  downscaled: boolean;
}

/**
 * Generates a deduplicated fallback ladder starting with the requested
 * resolution/fps and stepping down to universal hardware/software sizes if
 * the device encoder rejects high resolution or 60fps.
 */
export function getEncoderFallbackLadder(
  resolution: ExportResolution,
  fps: ExportFps,
  aspectRatio: EditorAspectRatio,
): EncoderFallbackAttempt[] {
  const specs: Array<{ resolution: ExportResolution; fps: ExportFps }> = [
    { resolution, fps },
    { resolution, fps: fps > 30 ? 30 : fps },
    { resolution: "1080p", fps: 30 },
    { resolution: "720p", fps: 30 },
    { resolution: "480p", fps: 30 },
  ];
  const seen = new Set<string>();
  const out: EncoderFallbackAttempt[] = [];
  for (const s of specs) {
    const dims = getExportDimensions(s.resolution, aspectRatio);
    const key = `${dims.width}x${dims.height}@${s.fps}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      resolution: s.resolution,
      fps: s.fps,
      width: dims.width,
      height: dims.height,
      downscaled: out.length > 0,
    });
  }
  return out;
}

function filterSupportedCandidates(
  candidates: RecorderCandidate[],
): RecorderCandidate[] {
  if (typeof MediaRecorder === "undefined") return [];
  const supportsFn =
    typeof MediaRecorder.isTypeSupported === "function"
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : () => true;
  return candidates.filter((c) => !c.mimeType || supportsFn(c.mimeType));
}

interface ActiveRecorderSession {
  recorder: MediaRecorder;
  chunks: BlobPart[];
  candidate: RecorderCandidate;
  effectiveMimeType: string;
  stoppedPromise: Promise<Blob>;
  getFatalError: () => Error | null;
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      // Ignore already-stopped track errors
    }
  });
}

async function tryStartCandidateSession(
  videoStream: MediaStream,
  audioTracks: MediaStreamTrack[],
  candidate: RecorderCandidate,
  videoBitsPerSecond: number,
  drawInitialFrame: () => Promise<void>,
  videoTrack?: MediaStreamTrack & { requestFrame?: () => void },
): Promise<ActiveRecorderSession> {
  const stream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...(candidate.withAudio ? audioTracks : []),
  ]);

  const opts: MediaRecorderOptions = {};
  if (candidate.mimeType) opts.mimeType = candidate.mimeType;
  if (!candidate.omitBitrate && videoBitsPerSecond > 0) {
    opts.videoBitsPerSecond = videoBitsPerSecond;
  }

  const recorder =
    Object.keys(opts).length > 0
      ? new MediaRecorder(stream, opts)
      : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  let fatalError: Error | null = null;
  let resolveStopped!: (b: Blob) => void;
  let rejectStopped!: (e: Error) => void;
  let settled = false;

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    resolveStopped = (b) => {
      if (settled) return;
      settled = true;
      resolve(b);
    };
    rejectStopped = (e) => {
      if (settled) return;
      settled = true;
      reject(e);
    };
  });

  const effectiveMimeType =
    recorder.mimeType || candidate.mimeType || `video/${candidate.ext}`;

  // Prevent unhandled-rejection console errors if the encoder rejects asynchronously
  // during the startup probe before the caller awaits stoppedPromise.
  void stoppedPromise.catch(() => {});

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  recorder.onerror = (e) => {
    const err = unwrapRecorderError(e);
    fatalError = err;
    rejectStopped(err);
  };
  recorder.onstop = () => {
    if (fatalError) {
      rejectStopped(fatalError);
      return;
    }
    resolveStopped(new Blob(chunks, { type: effectiveMimeType }));
  };

  recorder.start(250);

  // Feed frame 0 immediately and briefly check if the browser's underlying
  // WebCodecs/MediaRecorder encoder rejects the config asynchronously.
  await drawInitialFrame();
  videoTrack?.requestFrame?.();
  await new Promise((r) => setTimeout(r, 120));

  if (fatalError) {
    try {
      if (recorder.state !== "inactive") recorder.stop();
    } catch {
      // Ignore cleanup stop errors
    }
    throw fatalError;
  }

  return {
    recorder,
    chunks,
    candidate,
    effectiveMimeType,
    stoppedPromise,
    getFatalError: () => fatalError,
  };
}

/**
 * Pure microsecond timestamp helper for WebCodecs VideoFrame / Muxer stamping.
 * Decouples exported video duration from wall-clock render speed so a 34.00s
 * timeline ALWAYS exports as exact 34.00s even if frames render slowly.
 */
export function computeFrameTimestampUs(
  frameIndex: number,
  fps: number,
): { timestampUs: number; durationUs: number } {
  const safeFps = Math.max(1, fps);
  const safeIndex = Math.max(0, Math.round(frameIndex));
  const durationUs = Math.round(1_000_000 / safeFps);
  const timestampUs = Math.round((safeIndex / safeFps) * 1_000_000);
  return { timestampUs, durationUs };
}

async function pickSupportedWebCodecsConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;
  const level = pickAvcLevelHex(width, height, fps);
  const codecs = [`avc1.6400${level}`, `avc1.4D00${level}`, `avc1.42E0${level}`];
  for (const codec of codecs) {
    for (const hardwareAcceleration of ["prefer-hardware", "prefer-software"] as const) {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        latencyMode: "quality",
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) return cfg;
      } catch {
        // Try next candidate
      }
    }
  }
  return null;
}

async function prepareSinglePassAudio(
  options: LocalExportOptions,
): Promise<{ packets: EncodedAudioPacket[]; channels: number; sampleRate: number } | null> {
  if (!options.blueprint || typeof OfflineAudioContext === "undefined") return null;
  try {
    const tracks = await collectBlueprintAudioTracks(options.blueprint, 48000);
    if (tracks.length === 0) return null;
    const mixed = await mixAudioSinglePassOffline(
      tracks,
      Math.max(0.5, options.durationSec),
      48000,
      2,
    );
    const packets = await encodeMixedAudioBufferToAac(mixed);
    if (!packets || packets.length === 0) return null;
    return {
      packets,
      channels: Math.min(2, Math.max(1, mixed.numberOfChannels)),
      sampleRate: mixed.sampleRate,
    };
  } catch {
    return null;
  }
}

async function exportViaWebCodecsMp4Muxer(
  options: LocalExportOptions,
  attempts: EncoderFallbackAttempt[],
): Promise<LocalExportResult | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }

  const audioResult = await prepareSinglePassAudio(options);
  const totalFrames = Math.max(1, Math.round(options.durationSec * options.fps));

  for (const attempt of attempts) {
    if (options.signal?.aborted) {
      throw new DOMException("Export cancelled by user", "AbortError");
    }

    const bitrate = getBitrateBps(attempt.resolution, options.bitratePreset);
    const videoConfig = await pickSupportedWebCodecsConfig(
      attempt.width,
      attempt.height,
      attempt.fps,
      bitrate,
    );
    if (!videoConfig) continue;

    const attemptTotalFrames = Math.max(1, Math.round(options.durationSec * attempt.fps));
    const estimatedMb = estimateFileSizeMb(
      options.durationSec,
      attempt.resolution,
      options.bitratePreset,
    );

    const canvas = document.createElement("canvas");
    canvas.width = attempt.width;
    canvas.height = attempt.height;

    const estimatedSingleChunkBytes =
      attempt.width *
      attempt.height *
      4 *
      Math.min(attemptTotalFrames, attempt.fps * 4);
    const canTryParallelWorkers =
      typeof Worker !== "undefined" &&
      typeof OffscreenCanvas !== "undefined" &&
      typeof createImageBitmap === "function" &&
      detectOptimalConcurrency({
        width: attempt.width,
        height: attempt.height,
        fps: attempt.fps,
        durationSec: options.durationSec,
        bitrate,
      }) > 1 &&
      estimatedSingleChunkBytes <= 180_000_000;

    // Path 1A: Parallel Chunked WebCodecs Workers (for medium-footprint timelines)
    if (canTryParallelWorkers) {
      const orchestrator = new ParallelExportOrchestrator();
      const abortHandler = () => orchestrator.abort();
      options.signal?.addEventListener("abort", abortHandler, { once: true });

      try {
        const chunkList = buildFrameAccurateChunks(options.durationSec, attempt.fps, 10);
        if (chunkList.length >= 2) {
          const parallelRes = await orchestrator.renderVideoParallel(
            {
              width: attempt.width,
              height: attempt.height,
              fps: attempt.fps,
              durationSec: options.durationSec,
              bitrate,
            },
            async (range: RenderChunkRange, w: number, h: number) => {
              const bitmaps: Array<{ frameIndex: number; bitmap: ImageBitmap }> = [];
              canvas.width = w;
              canvas.height = h;
              for (let f = range.startFrame; f < range.endFrame; f++) {
                if (options.signal?.aborted) {
                  throw new DOMException("Export cancelled by user", "AbortError");
                }
                const tSec = Math.min(options.durationSec, f / attempt.fps);
                await options.renderFrameAtTime(canvas, tSec);
                const bmp = await createImageBitmap(canvas);
                bitmaps.push({ frameIndex: f, bitmap: bmp });
              }
              return bitmaps;
            },
            (percent) => {
              const currentFrame = Math.round((percent / 100) * attemptTotalFrames);
              options.onProgress({
                percent: Math.min(98, percent),
                currentFrame,
                totalFrames: attemptTotalFrames,
                estimatedMb,
                writtenMb: Number(((percent / 100) * estimatedMb).toFixed(1)),
              });
            },
          );

          const muxer = new Muxer({
            target: new ArrayBufferTarget(),
            video: {
              codec: "avc",
              width: attempt.width,
              height: attempt.height,
              frameRate: attempt.fps,
            },
            audio: audioResult
              ? {
                  codec: "aac",
                  numberOfChannels: audioResult.channels,
                  sampleRate: audioResult.sampleRate,
                }
              : undefined,
            fastStart: "in-memory",
            firstTimestampBehavior: "offset",
          });

          const meta: EncodedVideoChunkMetadata | undefined = parallelRes.decoderConfig
            ? { decoderConfig: parallelRes.decoderConfig }
            : undefined;
          for (let i = 0; i < parallelRes.orderedPackets.length; i++) {
            const pkt = parallelRes.orderedPackets[i];
            muxer.addVideoChunkRaw(
              new Uint8Array(pkt.data),
              pkt.type,
              pkt.timestamp,
              pkt.duration,
              i === 0 ? meta : undefined,
            );
          }
          if (audioResult) {
            for (const aPkt of audioResult.packets) {
              muxer.addAudioChunk(aPkt.chunk, aPkt.meta);
            }
          }
          muxer.finalize();
          const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
          const url = URL.createObjectURL(blob);
          const safeName = (options.projectName || "VeloxCut_Export").replace(
            /[^a-zA-Z0-9_-]/g,
            "_",
          );
          const sizeMb = Number((blob.size / (1024 * 1024)).toFixed(2));
          return {
            blob,
            url,
            fileName: `${safeName}_${attempt.resolution}_${attempt.fps}fps.mp4`,
            mimeType: "video/mp4",
            sizeMb,
            codecLabel: `H.264 Parallel ×${parallelRes.usedConcurrency}`,
          };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        // Fall through cleanly to streaming single-pass WebCodecs below
      } finally {
        options.signal?.removeEventListener("abort", abortHandler);
      }
    }

    // Path 1B: Streaming Frame-by-Frame WebCodecs VideoEncoder -> mp4-muxer
    // Uses ~15MB flat RAM and exact synthetic microsecond timestamps so 34s -> exact 34.00s.
    try {
      const muxer = new Muxer({
        target: new ArrayBufferTarget(),
        video: {
          codec: "avc",
          width: attempt.width,
          height: attempt.height,
          frameRate: attempt.fps,
        },
        audio: audioResult
          ? {
              codec: "aac",
              numberOfChannels: audioResult.channels,
              sampleRate: audioResult.sampleRate,
            }
          : undefined,
        fastStart: "in-memory",
        firstTimestampBehavior: "offset",
      });

      let encoderErr: Error | null = null;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          muxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderErr = err instanceof Error ? err : new Error(String(err));
        },
      });
      encoder.configure(videoConfig);

      const gopSize = Math.max(1, Math.round(attempt.fps * 2));
      for (let f = 0; f < attemptTotalFrames; f++) {
        if (options.signal?.aborted) {
          try {
            encoder.close();
          } catch {
            // ignore
          }
          throw new DOMException("Export cancelled by user", "AbortError");
        }
        if (encoderErr) throw encoderErr;

        while (encoder.encodeQueueSize > 6) {
          await new Promise((r) => setTimeout(r, 4));
        }

        const timeSec = Math.min(options.durationSec, f / attempt.fps);
        await options.renderFrameAtTime(canvas, timeSec);

        const { timestampUs, durationUs } = computeFrameTimestampUs(f, attempt.fps);
        const frame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: durationUs,
        });
        encoder.encode(frame, { keyFrame: f % gopSize === 0 });
        frame.close();

        if (f % 4 === 0 || f === attemptTotalFrames - 1) {
          const percent = Math.min(99, ((f + 1) / attemptTotalFrames) * 100);
          options.onProgress({
            percent,
            currentFrame: f + 1,
            totalFrames: attemptTotalFrames,
            estimatedMb,
            writtenMb: Number(((percent / 100) * estimatedMb).toFixed(1)),
          });
        }
      }

      await encoder.flush();
      if (encoderErr) throw encoderErr;
      encoder.close();

      if (audioResult) {
        for (const aPkt of audioResult.packets) {
          muxer.addAudioChunk(aPkt.chunk, aPkt.meta);
        }
      }

      muxer.finalize();
      const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
      const url = URL.createObjectURL(blob);
      const safeName = (options.projectName || "VeloxCut_Export").replace(
        /[^a-zA-Z0-9_-]/g,
        "_",
      );
      const sizeMb = Number((blob.size / (1024 * 1024)).toFixed(2));
      const codecLabel = attempt.downscaled
        ? `H.264 Offline (${attempt.resolution})`
        : "H.264 Offline MP4";

      options.onProgress({
        percent: 100,
        currentFrame: attemptTotalFrames,
        totalFrames: attemptTotalFrames,
        estimatedMb,
        writtenMb: sizeMb || estimatedMb,
      });

      return {
        blob,
        url,
        fileName: `${safeName}_${attempt.resolution}_${attempt.fps}fps.mp4`,
        mimeType: "video/mp4",
        sizeMb,
        codecLabel,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (!isEncoderConfigUnsupportedError(err) && totalFrames > 0) {
        // Step down resolution/fps in ladder or fall back cleanly to MediaRecorder
        continue;
      }
    }
  }

  return null;
}

/**
 * 100% Offline Local Video Exporter
 * Primary path: WebCodecs VideoEncoder + ParallelExportOrchestrator + SinglePassAudioMixer + mp4-muxer
 * so every frame is stamped with exact synthetic microsecond timestamps (34s -> exact 34.00s).
 * Fallback path (browsers without WebCodecs): Wall-clock paced MediaRecorder capped strictly to durationSec.
 */
export async function exportVideoOffline(
  options: LocalExportOptions,
): Promise<LocalExportResult> {
  const attempts = getEncoderFallbackLadder(
    options.resolution,
    options.fps,
    options.aspectRatio,
  );

  const webCodecsResult = await exportViaWebCodecsMp4Muxer(options, attempts);
  if (webCodecsResult) {
    return webCodecsResult;
  }

  if (typeof MediaRecorder === "undefined") {
    throw new Error("Local video recording is not supported in this browser.");
  }

  // Optional Web Audio API track mixing (zero external calls, clean fallback)
  let audioCtx: AudioContext | null = null;
  let audioTracks: MediaStreamTrack[] = [];
  try {
    if (
      typeof AudioContext !== "undefined" &&
      options.audioTrack &&
      options.audioTrack.length > 0
    ) {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      const gain = audioCtx.createGain();
      gain.gain.value = 0.0001;
      const osc = audioCtx.createOscillator();
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      audioTracks = dest.stream.getAudioTracks();
    }
  } catch {
    audioCtx = null;
    audioTracks = [];
  }

  let lastError: Error | null = null;

  try {
    for (const attempt of attempts) {
      if (options.signal?.aborted) {
        throw new DOMException("Export cancelled by user", "AbortError");
      }

      const canvas = document.createElement("canvas");
      canvas.width = attempt.width;
      canvas.height = attempt.height;
      const videoStream = canvas.captureStream(attempt.fps);
      const videoTrack = videoStream.getVideoTracks()[0] as
        | (MediaStreamTrack & { requestFrame?: () => void })
        | undefined;

      const videoBitsPerSecond = getBitrateBps(
        attempt.resolution,
        options.bitratePreset,
      );
      const candidates = filterSupportedCandidates(
        buildRecorderCandidates(
          audioTracks.length > 0,
          attempt.width,
          attempt.height,
          attempt.fps,
        ),
      );

      let activeSession: ActiveRecorderSession | null = null;

      for (const candidate of candidates) {
        if (options.signal?.aborted) {
          stopStreamTracks(videoStream);
          throw new DOMException("Export cancelled by user", "AbortError");
        }
        try {
          activeSession = await tryStartCandidateSession(
            videoStream,
            audioTracks,
            candidate,
            videoBitsPerSecond,
            () => Promise.resolve(options.renderFrameAtTime(canvas, 0)),
            videoTrack,
          );
          break;
        } catch (err) {
          const unwrapped = unwrapRecorderError(err);
          lastError = unwrapped;
          if (!isEncoderConfigUnsupportedError(unwrapped)) {
            stopStreamTracks(videoStream);
            throw unwrapped;
          }
        }
      }

      if (!activeSession) {
        stopStreamTracks(videoStream);
        continue;
      }

      const totalFrames = Math.max(1, Math.ceil(options.durationSec * attempt.fps));
      const estimatedMb = estimateFileSizeMb(
        options.durationSec,
        attempt.resolution,
        options.bitratePreset,
      );
      const { recorder, candidate, effectiveMimeType, stoppedPromise } =
        activeSession;

      let encodeLoopFailedWithConfigError = false;

      try {
        // Wall-clock paced MediaRecorder loop so output NEVER exceeds options.durationSec
        const recStartMs = performance.now();
        const frameIntervalMs = 1000 / attempt.fps;
        let lastFrameTimeMs = -frameIntervalMs;

        while (true) {
          if (options.signal?.aborted) {
            if (recorder.state !== "inactive") recorder.stop();
            throw new DOMException("Export cancelled by user", "AbortError");
          }

          const midError = activeSession.getFatalError();
          if (midError) throw midError;

          const elapsedMs = performance.now() - recStartMs;
          const elapsedSec = elapsedMs / 1000;
          if (elapsedSec >= options.durationSec) break;

          if (elapsedMs - lastFrameTimeMs >= frameIntervalMs * 0.85) {
            lastFrameTimeMs = elapsedMs;
            const timeSec = Math.min(options.durationSec, elapsedSec);
            await options.renderFrameAtTime(canvas, timeSec);
            videoTrack?.requestFrame?.();

            const percent = Math.min(99, (elapsedSec / options.durationSec) * 100);
            const currentFrame = Math.min(
              totalFrames,
              Math.round(elapsedSec * attempt.fps),
            );
            options.onProgress({
              percent,
              currentFrame,
              totalFrames,
              estimatedMb,
              writtenMb: Number(((percent / 100) * estimatedMb).toFixed(1)),
            });
          }

          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        }

        if (recorder.state === "recording") {
          recorder.requestData();
        }
        if (recorder.state !== "inactive") {
          recorder.stop();
        }

        const blob = await stoppedPromise;
        stopStreamTracks(videoStream);

        const url = URL.createObjectURL(blob);
        const safeName = (options.projectName || "VeloxCut_Export").replace(
          /[^a-zA-Z0-9_-]/g,
          "_",
        );
        const ext = effectiveMimeType.includes("mp4") ? "mp4" : candidate.ext;
        const fileName = `${safeName}_${attempt.resolution}_${attempt.fps}fps.${ext}`;
        const sizeMb = Number((blob.size / (1024 * 1024)).toFixed(2));
        const codecLabel = attempt.downscaled
          ? `${candidate.codecLabel} (${attempt.resolution})`
          : candidate.codecLabel;

        return {
          blob,
          url,
          fileName,
          mimeType: effectiveMimeType,
          sizeMb,
          codecLabel,
        };
      } catch (err) {
        stopStreamTracks(videoStream);
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          // Ignore stop errors during fallback
        }
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        const unwrapped = unwrapRecorderError(err);
        lastError = unwrapped;
        if (isEncoderConfigUnsupportedError(unwrapped)) {
          encodeLoopFailedWithConfigError = true;
        } else {
          throw unwrapped;
        }
      }

      if (!encodeLoopFailedWithConfigError) {
        break;
      }
    }
  } finally {
    audioTracks.forEach((t) => {
      try {
        t.stop();
      } catch {
        // Ignore already stopped audio track
      }
    });
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
  }

  throw (
    lastError ??
    new Error("The given encoder configuration is not supported by the encoder.")
  );
}

export function triggerDeviceDownload(result: LocalExportResult): void {
  const a = document.createElement("a");
  a.href = result.url;
  a.download = result.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareOrSaveToGallery(
  result: LocalExportResult,
): Promise<boolean> {
  const file = new File([result.blob], result.fileName, {
    type: result.mimeType,
  });
  if (
    typeof navigator !== "undefined" &&
    navigator.share &&
    navigator.canShare &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: result.fileName,
        files: [file],
      });
      return true;
    } catch {
      triggerDeviceDownload(result);
      return false;
    }
  }
  triggerDeviceDownload(result);
  return false;
}
