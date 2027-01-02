import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import type { ColorAdjustments, EditorBlueprint, TextOverlay, VideoClip } from "../../types/editor";
import {
  buildCssFilterFromAdjust,
  buildMaskClipPath,
  computeContinuousEffectPhase,
  EFFECT_CYCLE_DURATION_SEC,
} from "../../engine/shaders";
import { evaluateKeyframes, getClipDurationSec } from "../../engine/keyframeEngine";
import { computeAnimationTransform } from "../../engine/capcutKeyframeEngine";
import { isVideoFile } from "../../engine/mediaProbe";
import { getOrCreateMediaObjectUrl } from "../../engine/mediaBlobStore";
import {
  computeContainDrawRect,
  computeCropSourceRect,
  createWebGL2VideoRenderer,
  type WebGL2VideoRenderer,
} from "../../engine/webglVideoRenderer";
import { computeAdaptiveProxySize } from "../../engine/preview/GpuPreviewRenderer";
import { LruFrameCache } from "../../engine/memory/LruFrameCache";
import {
  buildTextCssShadow,
  evaluateTextAnimationState,
  getActiveCaptionWordIndex,
  hexToRgba,
  resolveFontCssStack,
  resolveTextPresetKind,
} from "../../engine/textEngine";
import { buildEffectStackCssFilter } from "../../engine/pro/proShadersCatalog";
import { evaluatePropertyExpression } from "../../engine/pro/expressionAndNodeEngine";
import { buildProCssFilter } from "../../engine/pro/colorGradingEngine";
import { loadUxPrefs } from "../../engine/pro/uxPreferences";

function resolveCssBlendMode(mode: VideoClip["blendMode"]): React.CSSProperties["mixBlendMode"] {
  if (mode === "add" || mode === "lighter") return "plus-lighter";
  return mode as React.CSSProperties["mixBlendMode"];
}

interface PreviewStageProps {
  blueprint: EditorBlueprint;
  currentTimeSec: number;
  selectedClipId: string | null;
  selectedTextId?: string | null;
  onSelectClip: (clipId: string) => void;
  onSelectText?: (textId: string) => void;
  onDeselect: () => void;
  onUpdateClipTransform: (
    clipId: string,
    patch: {
      x?: number;
      y?: number;
      scale?: number;
      rotationDeg?: number;
      flipX?: boolean;
      flipY?: boolean;
      opacity?: number;
    },
  ) => void;
  subscribePlayhead?: (listener: (tSec: number) => void) => () => void;
  isPlaying?: boolean;
  isScrubbing?: boolean;
  proxyPreview?: boolean;
  badgeText?: string;
}

const ASPECT_CLASS: Record<EditorBlueprint["aspectRatio"], string> = {
  "9:16": "aspect-[9/16] h-full max-h-full max-w-full",
  "4:5": "aspect-[4/5] h-full max-h-full max-w-full",
  "1:1": "aspect-square h-full max-h-full max-w-full",
  "16:9": "aspect-video w-full max-w-full max-h-full",
};

const ASPECT_DIMS: Record<EditorBlueprint["aspectRatio"], { w: number; h: number }> = {
  "9:16": { w: 540, h: 960 },
  "4:5": { w: 640, h: 800 },
  "1:1": { w: 720, h: 720 },
  "16:9": { w: 960, h: 540 },
};

const SNAP_THRESHOLD_PX = 8;

function isSafeNonCorsUrl(url: string): boolean {
  return url.startsWith("blob:") || url.startsWith("data:");
}

function isClipVideoSource(clip: VideoClip | null): boolean {
  if (!clip) return false;
  if (clip.previewUrl && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(clip.previewUrl)) {
    return false;
  }
  if (clip.mediaType === "video") return true;
  if (clip.previewUrl && isVideoFile(clip.previewUrl)) return true;
  return false;
}

function findActiveClip(
  clips: VideoClip[],
  timeSec: number,
): { clip: VideoClip | null; index: number; localTime: number; duration: number; nextClip: VideoClip | null } {
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    if (timeSec >= c.timelineStartSec && timeSec < c.timelineStartSec + dur) {
      return {
        clip: c,
        index: i,
        localTime: timeSec - c.timelineStartSec,
        duration: dur,
        nextClip: clips[i + 1] ?? null,
      };
    }
  }
  const last = clips[clips.length - 1] ?? null;
  if (!last) return { clip: null, index: -1, localTime: 0, duration: 1, nextClip: null };
  const dur = getClipDurationSec(last.trimStartSec, last.trimEndSec, last.speed);
  return { clip: last, index: clips.length - 1, localTime: dur, duration: dur, nextClip: null };
}

function mergeAdjustments(base: ColorAdjustments, layers: ColorAdjustments[]): ColorAdjustments {
  let merged: ColorAdjustments = { ...base };
  for (const adj of layers) {
    merged = {
      ...merged,
      lutId: adj.lutId && adj.lutId !== "none" ? adj.lutId : merged.lutId,
      lutIntensity: adj.lutId && adj.lutId !== "none" ? adj.lutIntensity : merged.lutIntensity,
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

export const PreviewStage: React.FC<PreviewStageProps> = ({
  blueprint,
  currentTimeSec,
  selectedClipId,
  selectedTextId = null,
  onSelectClip,
  onSelectText,
  onDeselect,
  onUpdateClipTransform,
  subscribePlayhead,
  isPlaying = false,
  isScrubbing = false,
  proxyPreview = true,
  badgeText,
}) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const clipSurfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<WebGL2VideoRenderer | null>(null);
  const hiddenVideoPoolHostRef = useRef<HTMLDivElement | null>(null);
  const videoPoolRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const imagePoolRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const lruFrameCacheRef = useRef<LruFrameCache<ImageBitmap>>(new LruFrameCache(36));
  const pendingBitmapKeysRef = useRef<Set<string>>(new Set());
  const recoveredUrlRef = useRef<Map<string, string>>(new Map());
  const textElRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const shockwaveRef = useRef<HTMLDivElement | null>(null);
  const prismRef = useRef<HTMLDivElement | null>(null);
  const glitchRef = useRef<HTMLDivElement | null>(null);
  const halationRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: "drag" | "pinch" | "scale-handle" | "rotate-handle";
    clipId: string;
    startX: number;
    startY: number;
    baseTx: number;
    baseTy: number;
    baseScale: number;
    baseRot: number;
    startDist?: number;
    startAngle?: number;
    centerX?: number;
    centerY?: number;
  } | null>(null);

  const [snapGuideX, setSnapGuideX] = useState(false);
  const [snapGuideY, setSnapGuideY] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [hasLiveFrame, setHasLiveFrame] = useState(false);
  const [recoveredUrls, setRecoveredUrls] = useState<Record<string, string>>({});

  // Keep latest reactive state readable inside the 60fps imperative render callback without re-subscribing
  const latestRef = useRef({
    blueprint,
    isPlaying,
    isScrubbing,
    currentTimeSec,
    proxyPreview,
  });
  latestRef.current = { blueprint, isPlaying, isScrubbing, currentTimeSec, proxyPreview };

  const active = useMemo(
    () => findActiveClip(blueprint.videoTrack, currentTimeSec),
    [blueprint.videoTrack, currentTimeSec],
  );
  const activeIsVideo = isClipVideoSource(active.clip);
  const activeMediaUrl =
    (active.clip && recoveredUrls[active.clip.id]) || active.clip?.previewUrl || "";

  // Recover expired blob URLs from IndexedDB mediaBlobStore automatically
  const recoverClipUrl = useCallback(async (clip: VideoClip): Promise<string | null> => {
    if (!clip.mediaId) return null;
    try {
      const fresh = await getOrCreateMediaObjectUrl(clip.mediaId);
      if (fresh) {
        recoveredUrlRef.current.set(clip.id, fresh);
        setRecoveredUrls((prev) => (prev[clip.id] === fresh ? prev : { ...prev, [clip.id]: fresh }));
      }
      return fresh;
    } catch {
      return null;
    }
  }, []);

  // Draw the current active <video> or <img> frame onto the WebGL2 <canvas> (with 2D fallback)
  const renderLiveMediaCanvas = useCallback(
    (tSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      const { blueprint: bp } = latestRef.current;
      const act = findActiveClip(bp.videoTrack, tSec);
      const clip = act.clip;
      if (!clip) {
        glRendererRef.current?.clear();
        return false;
      }

      const activeAdjLayers = (bp.adjustmentTrack ?? [])
        .filter((l) => tSec >= l.startSec && tSec <= l.endSec)
        .map((l) => l.adjustments);
      const merged =
        activeAdjLayers.length > 0
          ? mergeAdjustments(clip.adjustments, activeAdjLayers)
          : clip.adjustments;
      const actFx = (bp.effectTrack ?? []).filter((f) => tSec >= f.startSec && tSec <= f.endSec);
      const velocityBoost = actFx.some((f) => f.shaderId === "velocity-impact");
      const halationBoost = actFx.some((f) => f.shaderId === "halation-35mm");

      const isVid = isClipVideoSource(clip);
      const localT = Math.max(0, Math.min(act.duration, tSec - clip.timelineStartSec));
      const frameBucketKey = `${clip.id}@${Math.round(localT * 10)}`;
      const fastDraft = Boolean(latestRef.current.isScrubbing);

      let source: TexImageSource | null = null;
      let srcW = 0;
      let srcH = 0;

      if (isVid) {
        const cachedBitmap = fastDraft ? lruFrameCacheRef.current.get(frameBucketKey) : undefined;
        if (cachedBitmap) {
          source = cachedBitmap;
          srcW = cachedBitmap.width;
          srcH = cachedBitmap.height;
        } else {
          const vid = videoPoolRef.current.get(clip.id);
          if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
            source = vid;
            srcW = vid.videoWidth;
            srcH = vid.videoHeight;
            if (
              typeof createImageBitmap === "function" &&
              !lruFrameCacheRef.current.has(frameBucketKey) &&
              !pendingBitmapKeysRef.current.has(frameBucketKey)
            ) {
              pendingBitmapKeysRef.current.add(frameBucketKey);
              void createImageBitmap(vid)
                .then((bmp) => {
                  lruFrameCacheRef.current.set(frameBucketKey, bmp);
                })
                .catch(() => {})
                .finally(() => {
                  pendingBitmapKeysRef.current.delete(frameBucketKey);
                });
            }
          } else {
            const fallbackBitmap = lruFrameCacheRef.current.get(frameBucketKey);
            if (fallbackBitmap) {
              source = fallbackBitmap;
              srcW = fallbackBitmap.width;
              srcH = fallbackBitmap.height;
            }
          }
        }
      } else {
        const img = imagePoolRef.current.get(clip.id);
        if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
          source = img;
          srcW = img.naturalWidth;
          srcH = img.naturalHeight;
        }
      }

      if (!source || srcW === 0 || srcH === 0) return false;

      // Evaluate live keyframed + animation + transition transform for GPU shader uniforms
      const kfScale = evaluateKeyframes(clip.keyframes.scale, localT, clip.transform.scale);
      const kfRot = evaluateKeyframes(
        clip.keyframes.rotationDeg,
        localT,
        clip.transform.rotationDeg,
      );
      const anim = computeAnimationTransform(
        clip.animationIn,
        clip.animationOut,
        clip.animationCombo,
        localT,
        act.duration,
      );
      let trScale = 1;
      if (clip.transitionOut) {
        const timeLeft = act.duration - localT;
        const trDur = Math.max(0.12, clip.transitionOut.durationSec);
        if (timeLeft >= 0 && timeLeft <= trDur) {
          const p = 1 - timeLeft / trDur;
          if (
            clip.transitionOut.effectId.toLowerCase().includes("zoom") ||
            clip.transitionOut.effectId === "SimpleZoom"
          ) {
            trScale = 1 + p * 0.24;
          }
        }
      }
      const gpuScale = Math.max(0.05, kfScale * trScale * anim.scale);
      const gpuRotationDeg = kfRot + anim.rotationDeg;

      const renderer = glRendererRef.current;
      if (renderer && renderer.isWebGL2) {
        const ok = renderer.renderFrame(source, srcW, srcH, {
          adjust: fastDraft ? null : merged,
          velocityBoost: fastDraft ? false : velocityBoost,
          halationBoost: fastDraft ? false : halationBoost,
          crop: clip.crop,
          scale: gpuScale,
          rotationDeg: gpuRotationDeg,
          flipX: clip.transform.flipX,
          flipY: clip.transform.flipY,
          chromaKey: fastDraft ? undefined : clip.chromaKey,
        });
        if (ok) return true;
      }

      // Safe 2D Canvas fallback if WebGL2 context is unavailable on old WebView
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cropRect = computeCropSourceRect(srcW, srcH, clip.crop);
      const rect = computeContainDrawRect(cropRect.sw, cropRect.sh, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width * 0.5, canvas.height * 0.5);
      ctx.rotate((gpuRotationDeg * Math.PI) / 180);
      ctx.scale(
        gpuScale * (clip.transform.flipX ? -1 : 1),
        gpuScale * (clip.transform.flipY ? -1 : 1),
      );
      try {
        ctx.filter = fastDraft ? "none" : buildCssFilterFromAdjust(merged);
      } catch {
        ctx.filter = "none";
      }
      try {
        ctx.drawImage(
          source,
          cropRect.sx,
          cropRect.sy,
          cropRect.sw,
          cropRect.sh,
          -rect.w * 0.5,
          -rect.h * 0.5,
          rect.w,
          rect.h,
        );
      } catch {
        ctx.restore();
        return false;
      }
      ctx.restore();
      return true;
    },
    [],
  );

  // Initialize WebGL2 renderer once when canvas mounts with Adaptive Proxy Resolution (<=720p in preview)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dims = ASPECT_DIMS[blueprint.aspectRatio];
    const sized = computeAdaptiveProxySize(dims.w, dims.h, proxyPreview, 720);
    canvas.width = sized.width;
    canvas.height = sized.height;

    if (!glRendererRef.current) {
      glRendererRef.current = createWebGL2VideoRenderer(canvas);
    }
    setCanvasReady(true);

    return () => {
      // Dispose only on final unmount
    };
  }, [blueprint.aspectRatio, proxyPreview]);

  useEffect(() => {
    const frameCache = lruFrameCacheRef.current;
    return () => {
      frameCache.clear();
      glRendererRef.current?.dispose();
      glRendererRef.current = null;
      videoPoolRef.current.forEach((v) => {
        try {
          v.pause();
          v.removeAttribute("src");
          v.load();
        } catch {
          // ignore
        }
      });
      videoPoolRef.current.clear();
      imagePoolRef.current.clear();
    };
  }, []);

  // Maintain persistent hidden <video> pool mapped to every video clip in the timeline
  useEffect(() => {
    const host = hiddenVideoPoolHostRef.current;
    if (!host) return;
    const pool = videoPoolRef.current;
    const liveIds = new Set<string>();

    for (const clip of blueprint.videoTrack) {
      if (!isClipVideoSource(clip)) continue;
      liveIds.add(clip.id);

      const url = recoveredUrlRef.current.get(clip.id) || clip.previewUrl || "";
      if (!url && clip.mediaId) {
        void recoverClipUrl(clip);
        continue;
      }
      if (!url) continue;

      let vid = pool.get(clip.id);
      if (!vid) {
        vid = document.createElement("video");
        vid.playsInline = true;
        vid.setAttribute("playsinline", "");
        vid.setAttribute("webkit-playsinline", "");
        vid.preload = "auto";
        vid.muted = Boolean(clip.muted);
        if (!isSafeNonCorsUrl(url)) {
          vid.crossOrigin = "anonymous";
        }
        vid.style.position = "absolute";
        vid.style.width = "1px";
        vid.style.height = "1px";
        vid.style.opacity = "0";
        vid.style.pointerEvents = "none";

        const clipRef = clip;
        const onFrameReady = () => {
          const ok = renderLiveMediaCanvas(latestRef.current.currentTimeSec);
          if (ok) setHasLiveFrame(true);
        };
        const onVideoError = () => {
          if (clipRef.mediaId) {
            void recoverClipUrl(clipRef).then((freshUrl) => {
              if (freshUrl && vid) {
                vid.removeAttribute("crossorigin");
                vid.src = freshUrl;
                vid.load();
              }
            });
          }
        };
        vid.addEventListener("loadeddata", onFrameReady);
        vid.addEventListener("canplay", onFrameReady);
        vid.addEventListener("seeked", onFrameReady);
        vid.addEventListener("error", onVideoError);
        host.appendChild(vid);
        pool.set(clip.id, vid);
      }

      if (vid.dataset.srcUrl !== url) {
        vid.dataset.srcUrl = url;
        if (isSafeNonCorsUrl(url)) {
          vid.removeAttribute("crossorigin");
        } else {
          vid.crossOrigin = "anonymous";
        }
        vid.src = url;
        vid.load();
      }
      vid.muted = Boolean(clip.muted);
      vid.volume = Math.max(0, Math.min(1, clip.volume ?? 1));
    }

    // Cleanup removed clips from pool
    pool.forEach((vid, id) => {
      if (!liveIds.has(id)) {
        try {
          vid.pause();
          vid.removeAttribute("src");
          vid.remove();
        } catch {
          // ignore
        }
        pool.delete(id);
      }
    });
  }, [blueprint.videoTrack, recoveredUrls, recoverClipUrl, renderLiveMediaCanvas]);

  // Preload image clips into imagePoolRef so WebGL2/Canvas can draw them cleanly
  useEffect(() => {
    const imgPool = imagePoolRef.current;
    for (const clip of blueprint.videoTrack) {
      if (isClipVideoSource(clip)) continue;
      const url = recoveredUrlRef.current.get(clip.id) || clip.previewUrl || "";
      if (!url && clip.mediaId) {
        void recoverClipUrl(clip);
        continue;
      }
      if (!url) continue;
      let img = imgPool.get(clip.id);
      if (!img || img.dataset.srcUrl !== url) {
        img = new Image();
        img.dataset.srcUrl = url;
        if (!isSafeNonCorsUrl(url)) {
          img.crossOrigin = "anonymous";
        }
        img.onload = () => {
          const ok = renderLiveMediaCanvas(latestRef.current.currentTimeSec);
          if (ok) setHasLiveFrame(true);
        };
        img.onerror = () => {
          if (clip.mediaId) {
            void recoverClipUrl(clip);
          }
        };
        img.src = url;
        imgPool.set(clip.id, img);
      }
    }
  }, [blueprint.videoTrack, recoveredUrls, recoverClipUrl, renderLiveMediaCanvas]);

  // Sync active <video> play/pause/seek state & repaint canvas immediately on prop changes
  useEffect(() => {
    const pool = videoPoolRef.current;
    const activeId = active.clip?.id ?? null;

    pool.forEach((vid, id) => {
      if (id !== activeId && !vid.paused) {
        vid.pause();
      }
    });

    if (active.clip && activeIsVideo) {
      const vid = pool.get(active.clip.id);
      if (vid) {
        const rate = Math.max(0.25, Math.min(4, active.clip.speed || 1));
        if (Math.abs(vid.playbackRate - rate) > 0.01) vid.playbackRate = rate;
        vid.muted = Boolean(active.clip.muted);
        vid.volume = Math.max(0, Math.min(1, active.clip.volume ?? 1));
        const maxSrcDur =
          Number.isFinite(vid.duration) && vid.duration > 0
            ? vid.duration
            : active.clip.sourceDurationSec;
        const desired = Math.max(
          0,
          Math.min(maxSrcDur, active.clip.trimStartSec + active.localTime * rate),
        );
        if (vid.readyState >= 1 && Math.abs((vid.currentTime || 0) - desired) > (isPlaying ? 0.22 : 0.04)) {
          try {
            vid.currentTime = desired;
          } catch {
            // ignore before metadata ready
          }
        }
        if (isPlaying) {
          if (vid.paused) vid.play().catch(() => {});
        } else if (!vid.paused) {
          vid.pause();
        }
      }
    }

    const ok = renderLiveMediaCanvas(currentTimeSec);
    if (ok) setHasLiveFrame(true);
  }, [active.clip, active.localTime, activeIsVideo, currentTimeSec, isPlaying, canvasReady, blueprint.adjustmentTrack, blueprint.effectTrack, renderLiveMediaCanvas]);

  const isSelectedClipActive = Boolean(active.clip && selectedClipId === active.clip.id);

  const currentEvalTransform = useMemo(() => {
    const c = active.clip;
    if (!c) return { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: 1 };
    const kf = c.keyframes ?? {};
    const tr = c.transform ?? { x: 0, y: 0, scale: 1, rotationDeg: 0 };
    return {
      x: evaluateKeyframes(kf.x, active.localTime, tr.x ?? 0),
      y: evaluateKeyframes(kf.y, active.localTime, tr.y ?? 0),
      scale: evaluateKeyframes(kf.scale, active.localTime, tr.scale ?? 1),
      rotationDeg: evaluateKeyframes(
        kf.rotationDeg,
        active.localTime,
        tr.rotationDeg ?? 0,
      ),
      opacity: evaluateKeyframes(kf.opacity, active.localTime, c.opacity ?? 1),
    };
  }, [active.clip, active.localTime]);

  const animEval = useMemo(() => {
    const c = active.clip;
    if (!c) {
      return { tx: 0, ty: 0, scale: 1, rotationDeg: 0, opacity: 1, blurPx: 0, flash: 0 };
    }
    return computeAnimationTransform(
      c.animationIn,
      c.animationOut,
      c.animationCombo,
      active.localTime,
      active.duration,
    );
  }, [active.clip, active.localTime, active.duration]);

  const activeOverlays = useMemo(
    () =>
      (blueprint.overlayTrack ?? []).filter((o) => {
        const dur = getClipDurationSec(o.trimStartSec, o.trimEndSec, o.speed);
        return currentTimeSec >= o.timelineStartSec && currentTimeSec <= o.timelineStartSec + dur;
      }),
    [blueprint.overlayTrack, currentTimeSec],
  );

  const activeEffects = useMemo(
    () =>
      (blueprint.effectTrack ?? []).filter(
        (fx) => currentTimeSec >= fx.startSec && currentTimeSec <= fx.endSec,
      ),
    [blueprint.effectTrack, currentTimeSec],
  );

  const activeAdjustLayers = useMemo(
    () =>
      (blueprint.adjustmentTrack ?? []).filter(
        (adj) => currentTimeSec >= adj.startSec && currentTimeSec <= adj.endSec,
      ),
    [blueprint.adjustmentTrack, currentTimeSec],
  );

  const activeTexts = useMemo(
    () =>
      (blueprint.textTrack ?? []).filter(
        (t) => currentTimeSec >= t.startSec && currentTimeSec <= t.endSec,
      ),
    [blueprint.textTrack, currentTimeSec],
  );

  const mergedAdjust = useMemo(() => {
    if (!active.clip) return null;
    if (activeAdjustLayers.length === 0) return active.clip.adjustments;
    return mergeAdjustments(
      active.clip.adjustments,
      activeAdjustLayers.map((l) => l.adjustments),
    );
  }, [active.clip, activeAdjustLayers]);

  // Compute keyframed + animation + continuous-looping velocity transform for active clip
  const computeClipStyleAtTime = useCallback((tSec: number) => {
    const bp = latestRef.current.blueprint;
    const act = findActiveClip(bp.videoTrack, tSec);
    const c = act.clip;
    if (!c) {
      return {
        surfaceTransform: "none",
        transform: "none",
        fallbackInnerTransform: "none",
        opacity: 1,
        flash: 0,
      };
    }
    const localT = Math.max(0, Math.min(act.duration, tSec - c.timelineStartSec));
    const kf = c.keyframes ?? {};
    const tr = c.transform ?? { x: 0, y: 0, scale: 1, rotationDeg: 0 };
    const exprCtxBase = { t: localT, fps: bp.fps || 30, duration: act.duration };
    const rawTx = evaluateKeyframes(kf.x, localT, tr.x ?? 0);
    const rawTy = evaluateKeyframes(kf.y, localT, tr.y ?? 0);
    const rawScale = evaluateKeyframes(kf.scale, localT, tr.scale ?? 1);
    const rawRot = evaluateKeyframes(kf.rotationDeg, localT, tr.rotationDeg ?? 0);
    const tx = c.expressions?.x
      ? evaluatePropertyExpression(c.expressions.x, { ...exprCtxBase, baseValue: rawTx })
      : rawTx;
    const ty = c.expressions?.y
      ? evaluatePropertyExpression(c.expressions.y, { ...exprCtxBase, baseValue: rawTy })
      : rawTy;
    const scale = c.expressions?.scale
      ? evaluatePropertyExpression(c.expressions.scale, { ...exprCtxBase, baseValue: rawScale })
      : rawScale;
    const rot = c.expressions?.rotationDeg
      ? evaluatePropertyExpression(c.expressions.rotationDeg, { ...exprCtxBase, baseValue: rawRot })
      : rawRot;
    const baseOp = evaluateKeyframes(kf.opacity, localT, c.opacity ?? 1);
    const anim = computeAnimationTransform(
      c.animationIn,
      c.animationOut,
      c.animationCombo,
      localT,
      act.duration,
    );

    let trScale = 1;
    let trShiftX = 0;
    let flash = anim.flash;
    if (c.transitionOut) {
      const timeLeft = act.duration - localT;
      const trDur = Math.max(0.12, c.transitionOut.durationSec);
      if (timeLeft >= 0 && timeLeft <= trDur) {
        const p = 1 - timeLeft / trDur;
        if (
          c.transitionOut.effectId.toLowerCase().includes("zoom") ||
          c.transitionOut.effectId === "SimpleZoom"
        ) {
          trScale = 1 + p * 0.24;
        } else if (
          c.transitionOut.effectId.toLowerCase().includes("whip") ||
          c.transitionOut.effectId === "DirectionalWarp"
        ) {
          trShiftX = -p * 34;
        } else if (c.transitionOut.effectId.toLowerCase().includes("shake")) {
          trShiftX = Math.sin(p * 42) * 8;
        }
        if (c.transitionOut.effectId === "flash-cut" || c.transitionOut.effectId === "ImpactFrames") {
          flash = Math.max(flash, Math.pow(p, 2) * 0.85);
        } else if (c.transitionOut.effectId === "FilmBurn" || c.transitionOut.effectId === "BloomDissolve") {
          flash = Math.max(flash, Math.sin(p * Math.PI) * 0.45);
        }
      }
    }

    const velFx = bp.effectTrack.find(
      (f) => f.shaderId === "velocity-impact" && tSec >= f.startSec && tSec <= f.endSec,
    );
    let shakeX = 0;
    let shakeY = 0;
    if (velFx) {
      const loop = computeContinuousEffectPhase(tSec, velFx.startSec, EFFECT_CYCLE_DURATION_SEC["velocity-impact"]);
      const ampX = (velFx.params.shakeAmpX ?? 0.015) * 180;
      const ampY = (velFx.params.shakeAmpY ?? 0.012) * 180;
      const freq = velFx.params.shakeFreq ?? 42;
      const damp = Math.exp(-loop.loopTimeSec * 1.45);
      shakeX = Math.sin(loop.loopTimeSec * freq) * ampX * damp;
      shakeY = Math.cos(loop.loopTimeSec * freq * 0.85) * ampY * damp;
    }

    const totalScale = scale * trScale * anim.scale;
    const sx = c.transform.flipX ? -totalScale : totalScale;
    const sy = c.transform.flipY ? -totalScale : totalScale;
    const totalTx = tx + trShiftX + shakeX + anim.tx;
    const totalTy = ty + shakeY + anim.ty;
    const totalRot = rot + anim.rotationDeg;

    return {
      // Translate-only on clipSurfaceRef so WebGL2 vertex uniforms (u_scale/u_rotation/u_flipX/u_flipY) handle GPU transforms with zero double-scaling
      surfaceTransform: `translate3d(${totalTx.toFixed(1)}px, ${totalTy.toFixed(1)}px, 0)`,
      // Full CSS transform reserved for non-WebGL2 <img> fallback before first frame uploads
      transform: `translate3d(${totalTx.toFixed(1)}px, ${totalTy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${totalRot.toFixed(1)}deg)`,
      fallbackInnerTransform: `scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${totalRot.toFixed(1)}deg)`,
      opacity: Math.max(0, Math.min(1, baseOp * anim.opacity)),
      flash,
    };
  }, []);

  // Build perspective + transform string for any text overlay at time tSec
  const buildTextTransformCss = (txt: TextOverlay, tSec: number) => {
    const tLocal = Math.max(0, tSec - txt.startSec);
    const totalDur = Math.max(0.2, txt.endSec - txt.startSec);
    const kfScale = evaluateKeyframes(txt.keyframes.scale, tLocal, txt.scale || 1);
    const kfOpacity = evaluateKeyframes(txt.keyframes.opacity, tLocal, 1);
    const anim = evaluateTextAnimationState(txt, tLocal, totalDur);
    const kind = resolveTextPresetKind(txt);
    const finalScale = Math.max(0.05, kfScale * anim.scale);
    const finalOpacity = Math.max(0, Math.min(1, kfOpacity * anim.opacity));
    const finalRot = (txt.rotationDeg || 0) + anim.rotationDeg;
    const tiltX = kind === "3d" ? (txt.perspectiveTiltX ?? 14) : 0;
    const tiltY = kind === "3d" ? (txt.perspectiveTiltY ?? -10) : 0;
    const persp = kind === "3d" ? `perspective(680px) rotateX(${tiltX.toFixed(1)}deg) rotateY(${tiltY.toFixed(1)}deg) ` : "";
    return {
      anim,
      opacity: finalOpacity,
      transform: `${persp}translate(calc(-50% + ${anim.txPx.toFixed(1)}px), calc(-50% + ${anim.tyPx.toFixed(1)}px)) scale(${finalScale.toFixed(3)}) rotate(${finalRot.toFixed(1)}deg)`,
    };
  };

  // Single 60fps imperative DOM + WebGL2 texture upload subscriber (ZERO React re-render per frame!)
  useEffect(() => {
    if (!subscribePlayhead) return;
    return subscribePlayhead((tSec) => {
      const bp = latestRef.current.blueprint;
      const surface = clipSurfaceRef.current;
      if (surface) {
        const res = computeClipStyleAtTime(tSec);
        surface.style.transform = res.surfaceTransform;
        surface.style.opacity = res.opacity.toFixed(3);
        if (flashRef.current) {
          flashRef.current.style.opacity = res.flash.toFixed(3);
        }
      }

      // Lock active <video> currentTime and upload live frame to WebGL2 canvas
      const act = findActiveClip(bp.videoTrack, tSec);
      const clip = act.clip;
      if (clip && isClipVideoSource(clip)) {
        const vid = videoPoolRef.current.get(clip.id);
        if (vid && vid.readyState >= 1) {
          const rate = Math.max(0.25, Math.min(4, clip.speed || 1));
          const maxSrcDur =
            Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : clip.sourceDurationSec;
          const desired = Math.max(0, Math.min(maxSrcDur, clip.trimStartSec + act.localTime * rate));
          const driftThreshold = latestRef.current.isPlaying ? 0.2 : 0.03;
          if (Math.abs((vid.currentTime || 0) - desired) > driftThreshold) {
            try {
              vid.currentTime = desired;
            } catch {
              // ignore before ready
            }
          }
        }
      }
      renderLiveMediaCanvas(tSec);

      // Update active text animations imperatively via DOM refs at 60fps
      for (const txt of bp.textTrack) {
        const el = textElRefs.current.get(txt.id);
        if (!el) continue;
        if (tSec < txt.startSec || tSec > txt.endSec) {
          el.style.opacity = "0";
          continue;
        }
        const tState = buildTextTransformCss(txt, tSec);
        el.style.transform = tState.transform;
        el.style.opacity = tState.opacity.toFixed(3);
      }

      // Continuous seamless looping for Bass Shockwave ring
      if (shockwaveRef.current) {
        const fx = bp.effectTrack.find(
          (f) => f.shaderId === "bass-shockwave" && tSec >= f.startSec && tSec <= f.endSec,
        );
        if (fx) {
          const speed = fx.params.speed ?? 1.4;
          const loop = computeContinuousEffectPhase(
            tSec,
            fx.startSec,
            EFFECT_CYCLE_DURATION_SEC["bass-shockwave"] / Math.max(0.5, speed * 0.75),
          );
          const pct = Math.min(135, 18 + loop.phase * 115);
          shockwaveRef.current.style.width = `${pct.toFixed(1)}%`;
          shockwaveRef.current.style.height = `${pct.toFixed(1)}%`;
          shockwaveRef.current.style.opacity = `${Math.max(0, 0.9 - loop.phase * 0.85).toFixed(2)}`;
        }
      }

      // Continuous seamless looping for Neon Warp Prism hue & glow cycle
      if (prismRef.current) {
        const fx = bp.effectTrack.find(
          (f) => f.shaderId === "neon-prism" && tSec >= f.startSec && tSec <= f.endSec,
        );
        if (fx) {
          const loop = computeContinuousEffectPhase(
            tSec,
            fx.startSec,
            EFFECT_CYCLE_DURATION_SEC["neon-prism"],
          );
          const hue = (loop.phase * 360 * ((fx.params.colorSpeed ?? 2.5) / 2.5)) % 360;
          const pulse = 0.65 + 0.35 * Math.sin(loop.phase * Math.PI * 2);
          prismRef.current.style.filter = `hue-rotate(${hue.toFixed(0)}deg)`;
          prismRef.current.style.opacity = pulse.toFixed(2);
        }
      }

      // Continuous seamless looping for Cyber Glitch Tear
      if (glitchRef.current) {
        const fx = bp.effectTrack.find(
          (f) => f.shaderId === "cyber-glitch" && tSec >= f.startSec && tSec <= f.endSec,
        );
        if (fx) {
          const loop = computeContinuousEffectPhase(
            tSec,
            fx.startSec,
            EFFECT_CYCLE_DURATION_SEC["cyber-glitch"],
          );
          const shift = Math.sin(Math.floor(loop.loopTimeSec * 16) * 2.3) * 6;
          glitchRef.current.style.backgroundPosition = `0px ${(loop.phase * 16).toFixed(1)}px`;
          glitchRef.current.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0)`;
        }
      }

      // Continuous seamless looping for 35mm Halation breathing bloom
      if (halationRef.current) {
        const fx = bp.effectTrack.find(
          (f) => f.shaderId === "halation-35mm" && tSec >= f.startSec && tSec <= f.endSec,
        );
        if (fx) {
          const loop = computeContinuousEffectPhase(
            tSec,
            fx.startSec,
            EFFECT_CYCLE_DURATION_SEC["halation-35mm"],
          );
          halationRef.current.style.opacity = (0.55 + 0.35 * Math.sin(loop.phase * Math.PI * 2)).toFixed(2);
        }
      }
    });
  }, [subscribePlayhead, computeClipStyleAtTime, renderLiveMediaCanvas]);

  const clipRender = computeClipStyleAtTime(currentTimeSec);
  const boundingTransformCss = useMemo(() => {
    const { x, y, scale, rotationDeg } = currentEvalTransform;
    return `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rotationDeg.toFixed(1)}deg)`;
  }, [currentEvalTransform]);

  const maskClipPath = active.clip ? buildMaskClipPath(active.clip.mask) : undefined;
  const vignetteStrength = mergedAdjust?.vignette ?? 0;
  const grainStrength = Math.max(
    mergedAdjust?.grain ?? 0,
    activeEffects.find((f) => f.shaderId === "halation-35mm")?.params.grain ?? 0,
  );

  // --- Direct Canvas Pointer Gestures ---
  const beginClipPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!active.clip) return;
    e.stopPropagation();
    onSelectClip(active.clip.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      gestureRef.current = {
        mode: "drag",
        clipId: active.clip.id,
        startX: pts[0].x,
        startY: pts[0].y,
        baseTx: currentEvalTransform.x,
        baseTy: currentEvalTransform.y,
        baseScale: currentEvalTransform.scale,
        baseRot: currentEvalTransform.rotationDeg,
      };
    } else if (pts.length >= 2) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      gestureRef.current = {
        mode: "pinch",
        clipId: active.clip.id,
        startX: (pts[0].x + pts[1].x) * 0.5,
        startY: (pts[0].y + pts[1].y) * 0.5,
        baseTx: currentEvalTransform.x,
        baseTy: currentEvalTransform.y,
        baseScale: currentEvalTransform.scale,
        baseRot: currentEvalTransform.rotationDeg,
        startDist: Math.max(12, Math.hypot(dx, dy)),
        startAngle: (Math.atan2(dy, dx) * 180) / Math.PI,
      };
    }
  };

  const beginHandlePointer = (
    e: React.PointerEvent<HTMLButtonElement>,
    mode: "scale-handle" | "rotate-handle",
  ) => {
    if (!active.clip || !frameRef.current) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rect = frameRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 + currentEvalTransform.x;
    const cy = rect.top + rect.height / 2 + currentEvalTransform.y;
    const dist = Math.max(18, Math.hypot(e.clientX - cx, e.clientY - cy));
    const angle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
    gestureRef.current = {
      mode,
      clipId: active.clip.id,
      startX: e.clientX,
      startY: e.clientY,
      baseTx: currentEvalTransform.x,
      baseTy: currentEvalTransform.y,
      baseScale: currentEvalTransform.scale,
      baseRot: currentEvalTransform.rotationDeg,
      startDist: dist,
      startAngle: angle,
      centerX: cx,
      centerY: cy,
    };
  };

  const movePointer = (e: React.PointerEvent<HTMLElement>) => {
    const g = gestureRef.current;
    if (!g) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (g.mode === "pinch" && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.max(12, Math.hypot(dx, dy));
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const nextScale = Math.max(0.4, Math.min(3.2, g.baseScale * (dist / (g.startDist || dist))));
      const nextRot = g.baseRot + (angle - (g.startAngle || angle));
      onUpdateClipTransform(g.clipId, {
        scale: Number(nextScale.toFixed(3)),
        rotationDeg: Number(nextRot.toFixed(1)),
      });
      return;
    }

    if (g.mode === "drag") {
      const rawX = g.baseTx + (e.clientX - g.startX);
      const rawY = g.baseTy + (e.clientY - g.startY);
      const snapX = Math.abs(rawX) <= SNAP_THRESHOLD_PX;
      const snapY = Math.abs(rawY) <= SNAP_THRESHOLD_PX;
      setSnapGuideX(snapX);
      setSnapGuideY(snapY);
      onUpdateClipTransform(g.clipId, {
        x: Math.round(snapX ? 0 : Math.max(-280, Math.min(280, rawX))),
        y: Math.round(snapY ? 0 : Math.max(-320, Math.min(320, rawY))),
      });
      return;
    }

    if (g.mode === "scale-handle" && g.centerX !== undefined && g.centerY !== undefined) {
      const dist = Math.max(18, Math.hypot(e.clientX - g.centerX, e.clientY - g.centerY));
      const nextScale = Math.max(0.4, Math.min(3.2, g.baseScale * (dist / (g.startDist || dist))));
      onUpdateClipTransform(g.clipId, { scale: Number(nextScale.toFixed(3)) });
      return;
    }

    if (g.mode === "rotate-handle" && g.centerX !== undefined && g.centerY !== undefined) {
      const angle = (Math.atan2(e.clientY - g.centerY, e.clientX - g.centerX) * 180) / Math.PI;
      const rawRot = g.baseRot + (angle - (g.startAngle || angle));
      const snappedRot = Math.abs(rawRot % 90) < 4 ? Math.round(rawRot / 90) * 90 : rawRot;
      onUpdateClipTransform(g.clipId, { rotationDeg: Number(snappedRot.toFixed(1)) });
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      gestureRef.current = null;
      setSnapGuideX(false);
      setSnapGuideY(false);
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!active.clip) return;
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.07 : 0.93;
    const nextScale = Math.max(0.4, Math.min(3.2, currentEvalTransform.scale * factor));
    onSelectClip(active.clip.id);
    onUpdateClipTransform(active.clip.id, { scale: Number(nextScale.toFixed(3)) });
  };

  const hasGlitch = activeEffects.find((f) => f.shaderId === "cyber-glitch");
  const hasShockwave = activeEffects.find((f) => f.shaderId === "bass-shockwave");
  const hasHalation = activeEffects.find((f) => f.shaderId === "halation-35mm");
  const hasNeonPrism = activeEffects.find((f) => f.shaderId === "neon-prism");

  const shockLoop = hasShockwave
    ? computeContinuousEffectPhase(
        currentTimeSec,
        hasShockwave.startSec,
        EFFECT_CYCLE_DURATION_SEC["bass-shockwave"] /
          Math.max(0.5, (hasShockwave.params.speed ?? 1.4) * 0.75),
      )
    : null;
  const prismLoop = hasNeonPrism
    ? computeContinuousEffectPhase(
        currentTimeSec,
        hasNeonPrism.startSec,
        EFFECT_CYCLE_DURATION_SEC["neon-prism"],
      )
    : null;

  return (
    <div
      data-testid="preview-stage-letterbox"
      onClick={() => onDeselect()}
      className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-[#050406] px-3 py-1.5 overflow-hidden"
    >
      {/* Hidden persistent <video> decoder pool (NO crossOrigin on blob:/data: URLs!) */}
      <div
        ref={hiddenVideoPoolHostRef}
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] top-0 w-1 h-1 overflow-hidden opacity-0"
      />

      {/* Subtle Ambient Corner Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 20% 15%, rgba(230,190,122,0.06), transparent 45%), radial-gradient(circle at 80% 85%, rgba(255,95,35,0.07), transparent 45%)",
        }}
      />

      {/* Strict Viewport-Clipped Aspect Ratio Live Frame (zero obstructing badges!) */}
      <div
        ref={frameRef}
        data-testid="preview-stage-frame"
        onClick={(e) => {
          e.stopPropagation();
          if (active.clip) onSelectClip(active.clip.id);
        }}
        onWheel={handleWheelZoom}
        className={`relative ${ASPECT_CLASS[blueprint.aspectRatio]} rounded-2xl overflow-hidden border border-stone-800/60 shadow-2xl flex items-center justify-center touch-none`}
        style={{
          background: blueprint.canvasBackground || "#050406",
          clipPath: "inset(0px round 16px)",
          contain: "layout paint",
        }}
      >
        {active.clip && !active.clip.disabled ? (
          <div
            ref={clipSurfaceRef}
            data-testid="preview-clip-surface"
            onPointerDown={beginClipPointer}
            onPointerMove={movePointer}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            className="absolute inset-0 transition-none cursor-grab active:cursor-grabbing flex items-center justify-center bg-black"
            style={{
              opacity: clipRender.opacity,
              clipPath: maskClipPath,
              mixBlendMode: resolveCssBlendMode(active.clip.blendMode),
              transform: `${clipRender.surfaceTransform}${
                active.clip.transform.rotX || active.clip.transform.rotY || active.clip.transform.positionZ
                  ? ` perspective(700px) translateZ(${active.clip.transform.positionZ ?? 0}px) rotateX(${active.clip.transform.rotX ?? 0}deg) rotateY(${active.clip.transform.rotY ?? 0}deg)`
                  : ""
              }`,
              filter: [
                animEval.blurPx > 0.25 ? `blur(${animEval.blurPx.toFixed(1)}px)` : "",
                !isScrubbing ? buildEffectStackCssFilter(active.clip.effectStack) : "",
                !isScrubbing && mergedAdjust?.proGrading ? buildProCssFilter(mergedAdjust) : "",
              ]
                .filter(Boolean)
                .join(" ") || undefined,
            }}
          >
            {/* Primary Live WebGL2 Video / Image Texture Canvas */}
            <canvas
              ref={canvasRef}
              data-testid="preview-webgl2-canvas"
              className={`w-full h-full object-contain pointer-events-none select-none ${
                hasLiveFrame ? "opacity-100" : "opacity-0"
              }`}
            />

            {/* Instant zero-flash image fallback until WebGL2 uploads the first frame */}
            {!hasLiveFrame && activeMediaUrl && !activeIsVideo && (
              <img
                src={activeMediaUrl}
                alt={active.clip.label}
                draggable={false}
                data-testid="preview-clip-media"
                className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none"
                style={{
                  transform: clipRender.fallbackInnerTransform,
                  filter: mergedAdjust ? buildCssFilterFromAdjust(mergedAdjust) : undefined,
                }}
              />
            )}

            {/* Instant visible fallback poster while real video decodes its very first frame */}
            {!hasLiveFrame && activeIsVideo && !activeMediaUrl && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-stone-300 select-none">
                {active.clip.label}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-stone-300 px-4 text-center">Add a clip to start editing</p>
        )}

        {/* Magnetic Center Snap Guide Lines */}
        {snapGuideX && (
          <div
            data-testid="snap-guide-x"
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-px w-[1.5px] bg-amber-300 shadow-[0_0_8px_rgba(230,190,122,0.9)] z-30"
          />
        )}
        {snapGuideY && (
          <div
            data-testid="snap-guide-y"
            className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-px h-[1.5px] bg-amber-300 shadow-[0_0_8px_rgba(230,190,122,0.9)] z-30"
          />
        )}

        {/* CapCut-Style White Bounding Box + Corner Resize / Rotate Handles when selected */}
        {isSelectedClipActive && active.clip && (
          <div
            data-testid="preview-selection-box"
            className="pointer-events-none absolute inset-2.5 border-[1.75px] border-white/95 rounded-md z-20"
            style={{ transform: boundingTransformCss }}
          >
            {(["tl", "tr", "bl", "br"] as const).map((corner) => (
              <button
                key={corner}
                type="button"
                aria-label={`Resize handle ${corner}`}
                onPointerDown={(e) => beginHandlePointer(e, "scale-handle")}
                onPointerMove={movePointer}
                onPointerUp={endPointer}
                onPointerCancel={endPointer}
                onClick={(e) => e.stopPropagation()}
                className={`pointer-events-auto absolute w-3.5 h-3.5 rounded-full bg-white border border-stone-900 shadow cursor-nwse-resize ${
                  corner === "tl"
                    ? "-top-1.5 -left-1.5"
                    : corner === "tr"
                      ? "-top-1.5 -right-1.5"
                      : corner === "bl"
                        ? "-bottom-1.5 -left-1.5"
                        : "-bottom-1.5 -right-1.5"
                }`}
              />
            ))}
            <button
              type="button"
              aria-label="Rotate clip"
              onPointerDown={(e) => beginHandlePointer(e, "rotate-handle")}
              onPointerMove={movePointer}
              onPointerUp={endPointer}
              onPointerCancel={endPointer}
              onClick={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute top-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white/95 text-[#050406] border border-stone-900 shadow flex items-center justify-center cursor-grab"
            >
              <RotateCw className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Overlay / PIP Track Clips (default contain fit, no crossOrigin on blob URLs) */}
        {activeOverlays.map((ov) => {
          const ovIsVideo =
            (ov.mediaType === "video" || isVideoFile(ov.previewUrl)) &&
            !/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(ov.previewUrl);
          return (
            <div
              key={ov.id}
              className="pointer-events-none absolute w-[40%] aspect-[9/16] rounded-lg overflow-hidden border border-amber-300/60 shadow-lg bg-black/40"
              style={{
                left: `${50 + ov.transform.x * 0.25}%`,
                top: `${50 + ov.transform.y * 0.25}%`,
                transform: `translate(-50%, -50%) scale(${ov.transform.scale}) rotate(${ov.transform.rotationDeg}deg)`,
                opacity: ov.opacity,
                mixBlendMode: resolveCssBlendMode(ov.blendMode),
                clipPath: buildMaskClipPath(ov.mask),
              }}
            >
              {ovIsVideo ? (
                <video
                  src={ov.previewUrl}
                  playsInline
                  muted
                  preload="auto"
                  className="w-full h-full object-contain"
                />
              ) : (
                <img src={ov.previewUrl} alt={ov.label} className="w-full h-full object-contain" />
              )}
            </div>
          );
        })}

        {/* Active Shader Visual Layers (auto-dropped during fast scrub for low-latency 60fps, restored 80ms after stop) */}
        {!isScrubbing && hasGlitch && (
          <div
            ref={glitchRef}
            className="pointer-events-none absolute inset-0"
            style={{
              opacity: Math.min(0.85, (hasGlitch.params.scanlines ?? 0.45) + 0.15),
              backgroundImage:
                "repeating-linear-gradient(0deg, rgba(230,190,122,0.16) 0px, rgba(230,190,122,0.16) 1px, transparent 1px, transparent 4px)",
              boxShadow: "inset 4px 0 0 rgba(244,63,94,0.45), inset -4px 0 0 rgba(230,190,122,0.45)",
            }}
          />
        )}

        {!isScrubbing && hasShockwave && shockLoop && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              ref={shockwaveRef}
              className="rounded-full border-2 border-amber-300/80"
              style={{
                width: `${Math.min(135, 18 + shockLoop.phase * 115).toFixed(1)}%`,
                height: `${Math.min(135, 18 + shockLoop.phase * 115).toFixed(1)}%`,
                opacity: Math.max(0, 0.9 - shockLoop.phase * 0.85),
                boxShadow: "0 0 24px rgba(230,190,122,0.6), inset 0 0 18px rgba(255,157,46,0.5)",
              }}
            />
          </div>
        )}

        {!isScrubbing && hasHalation && (
          <div
            ref={halationRef}
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 25% 20%, rgba(251,113,133,0.22), transparent 55%), radial-gradient(circle at 75% 80%, rgba(230,190,122,0.16), transparent 55%)",
            }}
          />
        )}

        {!isScrubbing && hasNeonPrism && prismLoop && (
          <div
            ref={prismRef}
            data-testid="effect-neon-prism"
            className="pointer-events-none absolute inset-0 rounded-2xl"
            style={{
              boxShadow: "inset 0 0 26px rgba(255,157,46,0.65), inset 0 0 12px rgba(230,190,122,0.75)",
              filter: `hue-rotate(${((prismLoop.phase * 360 * ((hasNeonPrism.params.colorSpeed ?? 2.5) / 2.5)) % 360).toFixed(0)}deg)`,
            }}
          />
        )}

        {/* Custom AI-authored GLSL Effect Spans */}
        {!isScrubbing &&
          activeEffects
            .filter(
              (f) =>
                Boolean(f.customGlsl) ||
                !["cyber-glitch", "bass-shockwave", "halation-35mm", "neon-prism", "velocity-impact"].includes(
                  f.shaderId,
                ),
            )
            .map((fx) => {
              const codeHint = `${fx.customGlsl || ""} ${fx.name || ""}`.toLowerCase();
              const isGold = /gold|amber|warm|film|velox/.test(codeHint);
              const isCrimson = /crimson|red|fire|ember|blood|rose/.test(codeHint);
              const glowRgba = isCrimson
                ? "rgba(255, 56, 40, 0.34)"
                : isGold
                  ? "rgba(230, 190, 122, 0.32)"
                  : "rgba(56, 224, 255, 0.28)";
              const pulse = 0.55 + 0.35 * Math.sin(currentTimeSec * 4.2);
              return (
                <div
                  key={fx.id}
                  data-testid="effect-custom-glsl"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    opacity: pulse,
                    background: `radial-gradient(circle at 50% 48%, transparent 38%, ${glowRgba} 100%)`,
                    backgroundImage:
                      /scan|glitch|chroma|matrix/.test(codeHint)
                        ? `repeating-linear-gradient(0deg, ${glowRgba} 0px, ${glowRgba} 1px, transparent 1px, transparent 5px)`
                        : undefined,
                    boxShadow: `inset 0 0 28px ${glowRgba}`,
                  }}
                />
              );
            })}

        {/* Vignette & Film Grain */}
        {!isScrubbing && vignetteStrength > 0.02 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 50%, transparent 45%, rgba(0,0,0,${Math.min(0.85, vignetteStrength * 1.1).toFixed(2)}) 100%)`,
            }}
          />
        )}

        {!isScrubbing && grainStrength > 0.04 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              opacity: Math.min(0.32, grainStrength),
              backgroundImage:
                "radial-gradient(rgba(255,255,255,0.25) 0.5px, transparent 0.5px)",
              backgroundSize: "3px 3px",
            }}
          />
        )}

        {/* Transition & Animation Flash Burst */}
        <div
          ref={flashRef}
          className="pointer-events-none absolute inset-0 bg-white"
          style={{ opacity: clipRender.flash }}
        />

        {/* Text Overlays — Distinct 2D Text | 3D Extruded Title | Lower-Third Word-Highlight Caption */}
        {activeTexts.map((txt) => {
          const tLocal = Math.max(0, currentTimeSec - txt.startSec);
          const totalDur = Math.max(0.2, txt.endSec - txt.startSec);
          const tState = buildTextTransformCss(txt, currentTimeSec);
          const kind = resolveTextPresetKind(txt);
          const isSelected = selectedTextId === txt.id;
          const strokeW = txt.strokeWidth ?? 0;
          const bgOp = txt.bgOpacity ?? (kind === "caption" ? 0.84 : 0);
          const align = txt.align || "center";
          const fontWeight = txt.fontWeight ?? (kind === "3d" ? 900 : kind === "caption" ? 800 : 700);
          const letterSpacingPx = txt.letterSpacing ?? (kind === "3d" ? 1.5 : 0);
          const lineHeightVal = txt.lineHeight ?? (kind === "caption" ? 1.25 : 1.12);
          const isWordHighlightCaption =
            kind === "caption" && (txt.captionStyle || "word-highlight") === "word-highlight";
          const words = tState.anim.visibleText.split(/\s+/).filter(Boolean);
          const activeWordIdx = isWordHighlightCaption
            ? getActiveCaptionWordIndex(tState.anim.visibleText, tLocal, totalDur)
            : -1;

          return (
            <div
              key={txt.id}
              ref={(el) => {
                if (el) textElRefs.current.set(txt.id, el);
                else textElRefs.current.delete(txt.id);
              }}
              data-testid={`preview-text-${txt.id}`}
              data-text-kind={kind}
              onClick={(e) => {
                if (onSelectText) {
                  e.stopPropagation();
                  onSelectText(txt.id);
                }
              }}
              className={`absolute select-none whitespace-pre-wrap break-words z-20 ${
                kind === "caption" ? "max-w-[82%] leading-snug" : "max-w-[92%]"
              } ${onSelectText ? "pointer-events-auto cursor-pointer" : "pointer-events-none"} ${
                isSelected ? "ring-1 ring-amber-300/90 ring-offset-1 ring-offset-transparent" : ""
              }`}
              style={{
                left: `${txt.x * 100}%`,
                top: `${txt.y * 100}%`,
                transform: tState.transform,
                transformStyle: kind === "3d" ? "preserve-3d" : undefined,
                opacity: tState.opacity,
                fontFamily: resolveFontCssStack(txt.fontFamily),
                fontWeight,
                fontStyle: txt.italic ? "italic" : "normal",
                textAlign: align,
                letterSpacing: `${letterSpacingPx}px`,
                lineHeight: lineHeightVal,
                color: txt.colorHex || (kind === "3d" ? "#f7d692" : "#ffffff"),
                fontSize:
                  kind === "3d"
                    ? "clamp(22px, 5vw, 34px)"
                    : kind === "caption"
                      ? "clamp(13px, 2.8vw, 18px)"
                      : "clamp(16px, 3.4vw, 24px)",
                textTransform: kind === "3d" ? "uppercase" : undefined,
                WebkitTextStroke:
                  strokeW > 0
                    ? `${strokeW.toFixed(1)}px ${txt.strokeColor || "#050406"}`
                    : undefined,
                paintOrder: strokeW > 0 ? "stroke fill" : undefined,
                textShadow:
                  Math.abs(tState.anim.glitchShiftX) > 0.5
                    ? `${tState.anim.glitchShiftX.toFixed(1)}px 0 0 rgba(255,46,99,0.85), ${(-tState.anim.glitchShiftX).toFixed(1)}px 0 0 rgba(34,211,238,0.85), ${buildTextCssShadow(txt)}`
                    : buildTextCssShadow(txt),
                backgroundColor:
                  bgOp > 0.01 ? hexToRgba(txt.bgColor || "#050406", bgOp) : "transparent",
                border:
                  kind === "caption"
                    ? `1px solid ${hexToRgba(txt.captionHighlightColor || "#fde047", 0.35)}`
                    : undefined,
                borderRadius: `${txt.bgRadius ?? (kind === "caption" ? 12 : 8)}px`,
                padding:
                  kind === "caption"
                    ? "6px 12px"
                    : bgOp > 0.01
                      ? "4px 10px"
                      : "2px 6px",
              }}
            >
              {isWordHighlightCaption && words.length > 0 ? (
                <span className="inline-flex flex-wrap justify-center gap-x-1.5 gap-y-0.5">
                  {words.map((word, wIdx) => {
                    const isHi = wIdx === activeWordIdx;
                    return (
                      <span
                        key={`${wIdx}-${word}`}
                        style={{
                          color: isHi ? "#050406" : txt.colorHex || "#ffffff",
                          backgroundColor: isHi
                            ? txt.captionHighlightColor || "#fde047"
                            : "transparent",
                          borderRadius: isHi ? "5px" : undefined,
                          padding: isHi ? "0 4px" : undefined,
                        }}
                      >
                        {word}
                      </span>
                    );
                  })}
                </span>
              ) : (
                tState.anim.visibleText
              )}
            </div>
          );
        })}

        {/* Active Vector Shapes, Doodles, Charts, Cinema Letterbox, HUD, Weather & Audio Visualizer Layers */}
        {(blueprint.vectorTrack ?? [])
          .filter((v) => currentTimeSec >= v.startSec && currentTimeSec <= v.endSec)
          .map((vec) => {
            if (vec.kind === "letterbox") {
              return (
                <React.Fragment key={vec.id}>
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[11%] bg-black z-25" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[11%] bg-black z-25" />
                </React.Fragment>
              );
            }
            if (vec.kind === "hud") {
              return (
                <div
                  key={vec.id}
                  className="pointer-events-none absolute inset-3 border border-white/25 rounded-lg z-25 flex flex-col justify-between p-2 font-mono text-[10px] text-white/85"
                >
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1 text-red-400 font-bold">
                      <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" /> REC
                    </span>
                    <span>{currentTimeSec.toFixed(2)}s / {blueprint.fps}fps</span>
                  </div>
                  <div className="flex justify-between text-amber-200/80">
                    <span>ISO 800 • 1/120</span>
                    <span>BAT 94%</span>
                  </div>
                </div>
              );
            }
            if (vec.kind === "visualizer") {
              const barCount = 16;
              return (
                <div
                  key={vec.id}
                  className="pointer-events-none absolute inset-x-6 bottom-6 h-12 flex items-end justify-center gap-1 z-25"
                >
                  {Array.from({ length: barCount }).map((_, idx) => {
                    const hPct = 20 + Math.abs(Math.sin(currentTimeSec * 8 + idx * 0.7)) * 75;
                    return (
                      <div
                        key={idx}
                        className="w-1.5 rounded-t bg-gradient-to-t from-[#ff2814] via-[#ff7a36] to-[#e6be7a]"
                        style={{ height: `${hPct.toFixed(0)}%`, opacity: vec.opacity }}
                      />
                    );
                  })}
                </div>
              );
            }
            if (vec.kind === "weather") {
              return (
                <div
                  key={vec.id}
                  className="pointer-events-none absolute inset-0 overflow-hidden z-25"
                  style={{
                    backgroundImage:
                      vec.weatherKind === "rain"
                        ? "repeating-linear-gradient(108deg, rgba(200,230,255,0.22) 0px, rgba(200,230,255,0.22) 1px, transparent 1px, transparent 16px)"
                        : "radial-gradient(rgba(255,235,190,0.45) 1.5px, transparent 1.5px)",
                    backgroundSize: vec.weatherKind === "rain" ? "24px 24px" : "22px 22px",
                    backgroundPosition: `0px ${Math.round(currentTimeSec * 85)}px`,
                    opacity: vec.opacity,
                  }}
                />
              );
            }
            if (vec.kind === "chart" && vec.chartData) {
              const maxVal = Math.max(1, ...vec.chartData.map((d) => d.value));
              return (
                <div
                  key={vec.id}
                  className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[78%] rounded-xl border border-[#e6be7a]/40 bg-[#050406]/85 p-3 z-25"
                >
                  <div className="flex items-end gap-2 h-24">
                    {vec.chartData.map((row) => (
                      <div key={row.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          className="w-full rounded-t"
                          style={{
                            height: `${Math.round((row.value / maxVal) * 85)}%`,
                            backgroundColor: row.color || "#e6be7a",
                          }}
                        />
                        <span className="text-[9px] text-stone-200">{row.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }
            return (
              <svg
                key={vec.id}
                viewBox="0 0 100 100"
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 z-25"
                style={{ opacity: vec.opacity }}
              >
                {vec.kind === "doodle" && vec.points ? (
                  <polyline
                    fill="none"
                    stroke={vec.strokeColor}
                    strokeWidth={3}
                    strokeLinecap="round"
                    points={vec.points.map((p) => `${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`).join(" ")}
                  />
                ) : vec.shapeType === "circle" ? (
                  <circle cx="50" cy="50" r="34" fill={vec.fillColor} stroke={vec.strokeColor} strokeWidth="3" />
                ) : vec.shapeType === "star" ? (
                  <polygon
                    points="50,10 61,38 92,38 67,56 76,86 50,68 24,86 33,56 8,38 39,38"
                    fill={vec.fillColor}
                    stroke={vec.strokeColor}
                    strokeWidth="3"
                  />
                ) : (
                  <rect x="18" y="18" width="64" height="64" rx="10" fill={vec.fillColor} stroke={vec.strokeColor} strokeWidth="3" />
                )}
              </svg>
            );
          })}

        {/* Safe Zone Overlays (TikTok / Reels / Shorts UI guides) */}
        {blueprint.safeZonePreset && blueprint.safeZonePreset !== "none" && (
          <div className="pointer-events-none absolute inset-0 border-2 border-dashed border-amber-300/45 z-25">
            <div className="absolute inset-x-0 top-0 h-[12%] bg-red-500/12 border-b border-red-400/40" />
            <div className="absolute inset-x-0 bottom-0 h-[22%] bg-red-500/12 border-t border-red-400/40" />
            <div className="absolute right-0 top-[25%] bottom-[22%] w-[16%] bg-red-500/12 border-l border-red-400/40" />
            <span className="absolute top-1.5 right-2 rounded bg-black/70 px-1.5 py-0.5 text-[9px] uppercase text-amber-200">
              {blueprint.safeZonePreset} safe zone
            </span>
          </div>
        )}

        {/* Rule of Thirds / Golden Ratio / Center Crosshair Grids */}
        {blueprint.gridOverlay && blueprint.gridOverlay !== "none" && (
          <div className="pointer-events-none absolute inset-0 z-25">
            {blueprint.gridOverlay === "crosshair" ? (
              <>
                <div className="absolute inset-y-0 left-1/2 w-px bg-white/30" />
                <div className="absolute inset-x-0 top-1/2 h-px bg-white/30" />
              </>
            ) : (
              <>
                <div className="absolute inset-y-0 left-[33.3%] w-px bg-white/25" />
                <div className="absolute inset-y-0 left-[66.6%] w-px bg-white/25" />
                <div className="absolute inset-x-0 top-[33.3%] h-px bg-white/25" />
                <div className="absolute inset-x-0 top-[66.6%] h-px bg-white/25" />
              </>
            )}
          </div>
        )}

        {/* Diagnostic False Color / Zebra Overlay + Before/After Split Wipe */}
        {blueprint.diagnosticMode && blueprint.diagnosticMode !== "none" && (
          <div
            className="pointer-events-none absolute inset-0 z-25 mix-blend-color"
            style={{
              background:
                blueprint.diagnosticMode === "zebra"
                  ? "repeating-linear-gradient(45deg, rgba(255,40,20,0.28) 0px, rgba(255,40,20,0.28) 4px, transparent 4px, transparent 10px)"
                  : "linear-gradient(135deg, rgba(120,40,220,0.35), rgba(40,210,90,0.35), rgba(245,45,40,0.35))",
            }}
          />
        )}

        {blueprint.compareWipePct != null && (
          <div
            className="pointer-events-none absolute inset-y-0 z-30 border-r-2 border-[#e6be7a] bg-black/10 backdrop-grayscale"
            style={{ left: 0, width: `${Math.max(10, Math.min(90, blueprint.compareWipePct))}%` }}
          >
            <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[9px] text-zinc-200">
              Original
            </span>
          </div>
        )}

        {/* Optional Developer Performance HUD (off by default, toggle via Command Palette) */}
        {loadUxPrefs().showPerfHud && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 font-mono text-[9px] text-[#e6be7a] z-30">
            {blueprint.fps}fps • {blueprint.previewScale ?? 1}x • {blueprint.colorSpace ?? "rec709"}
          </div>
        )}

        {/* Optional Live Compare Badge (only shown in AI Polish before/after preview) */}
        {badgeText && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 rounded-lg border border-amber-300/50 bg-[#050406]/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200 z-30">
            {badgeText}
          </div>
        )}
      </div>
    </div>
  );
};
