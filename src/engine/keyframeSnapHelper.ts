/**
 * VeloxCut AI — Magnetic Keyframe Snap, Tolerance, Crop Clamp, & Transform Sync Helpers
 * Zoom-aware snap tolerance: >= 150ms OR +/-12px at the current timeline zoom level.
 */
import type { CropRect, KeyframePoint, KeyframeTrackMap, VideoClip } from "../types/editor";
import { captureLiveClipTransform, type LiveTransformSnapshot } from "./capcutKeyframeEngine";
import { upsertKeyframe } from "./keyframeEngine";

export const DEFAULT_CROP_RECT: CropRect = { x: 0, y: 0, width: 1, height: 1 };

export interface NearestKeyframeMatch<T> {
  keyframe: T;
  deltaMs: number;
  toleranceMs: number;
}

export interface NearestKeyframeSecMatch {
  timeSec: number;
  deltaMs: number;
  toleranceMs: number;
}

/**
 * Computes zoom-aware snap tolerance in milliseconds.
 * Always at least 150ms, expanding to +/-12px when zoomed out.
 */
export function getKeyframeSnapToleranceMs(pixelsPerSecond = 64): number {
  const safePxPerSec = Math.max(16, pixelsPerSecond);
  return Math.max(150, (12 / safePxPerSec) * 1000);
}

/**
 * Finds the nearest millisecond-keyed keyframe within zoom-aware tolerance.
 */
export function findNearestKeyframe<T extends { timeMs: number }>(
  keyframes: T[],
  playheadMs: number,
  pixelsPerSecond = 64,
): NearestKeyframeMatch<T> | null {
  if (!keyframes || keyframes.length === 0) return null;
  const toleranceMs = getKeyframeSnapToleranceMs(pixelsPerSecond);
  let best: T | null = null;
  let bestDelta = Infinity;

  for (const kf of keyframes) {
    const delta = Math.abs(kf.timeMs - playheadMs);
    if (delta <= toleranceMs && delta < bestDelta) {
      bestDelta = delta;
      best = kf;
    }
  }

  return best ? { keyframe: best, deltaMs: bestDelta, toleranceMs } : null;
}

/**
 * Collects deduplicated, sorted keyframe timestamps (in clip-local seconds)
 * across all keyframe tracks on a clip.
 */
export function collectClipKeyframeTimesSec(clip: VideoClip | null | undefined): number[] {
  if (!clip?.keyframes) return [];
  const raw: number[] = [];
  for (const arr of Object.values(clip.keyframes)) {
    if (!Array.isArray(arr)) continue;
    for (const pt of arr) {
      if (pt && Number.isFinite(pt.timeSec)) {
        raw.push(Number(pt.timeSec.toFixed(3)));
      }
    }
  }
  raw.sort((a, b) => a - b);
  const deduped: number[] = [];
  for (const t of raw) {
    if (deduped.length === 0 || Math.abs(t - deduped[deduped.length - 1]) > 0.025) {
      deduped.push(t);
    }
  }
  return deduped;
}

/**
 * Finds the nearest KeyframePoint timestamp (in seconds) within zoom-aware tolerance.
 */
export function findNearestKeyframeSec(
  points: KeyframePoint[] | number[] | undefined,
  localTimeSec: number,
  pixelsPerSecond = 64,
): NearestKeyframeSecMatch | null {
  if (!points || points.length === 0) return null;
  const toleranceMs = getKeyframeSnapToleranceMs(pixelsPerSecond);
  const toleranceSec = toleranceMs / 1000;
  let bestTimeSec: number | null = null;
  let bestDeltaSec = Infinity;

  for (const item of points) {
    const t = typeof item === "number" ? item : item.timeSec;
    const delta = Math.abs(t - localTimeSec);
    if (delta <= toleranceSec && delta < bestDeltaSec) {
      bestDeltaSec = delta;
      bestTimeSec = t;
    }
  }

  return bestTimeSec !== null
    ? { timeSec: bestTimeSec, deltaMs: bestDeltaSec * 1000, toleranceMs }
    : null;
}

/**
 * Finds the nearest keyframe on ANY transform/opacity track of a clip.
 */
export function findNearestClipKeyframeSec(
  clip: VideoClip | null | undefined,
  clipLocalTimeSec: number,
  pixelsPerSecond = 64,
): NearestKeyframeSecMatch | null {
  const times = collectClipKeyframeTimesSec(clip);
  return findNearestKeyframeSec(times, clipLocalTimeSec, pixelsPerSecond);
}

/**
 * Removes all keyframes across every track within toleranceSec of targetLocalTimeSec.
 */
export function removeClipKeyframesNearTime(
  keyframes: KeyframeTrackMap,
  targetLocalTimeSec: number,
  toleranceSec = 0.15,
): KeyframeTrackMap {
  const next: KeyframeTrackMap = {};
  for (const [key, arr] of Object.entries(keyframes)) {
    if (!Array.isArray(arr)) continue;
    const filtered = arr.filter((pt) => Math.abs(pt.timeSec - targetLocalTimeSec) > toleranceSec);
    if (filtered.length > 0) {
      next[key] = filtered;
    }
  }
  return next;
}

/**
 * Clamps normalized crop coordinates safely inside [0..1] with a guaranteed minimum size.
 */
export function clampCropRect(crop: Partial<CropRect> | undefined, minSize = 0.08): CropRect {
  const rawW = Number.isFinite(crop?.width) ? (crop!.width as number) : 1;
  const rawH = Number.isFinite(crop?.height) ? (crop!.height as number) : 1;
  const width = Math.max(minSize, Math.min(1, rawW));
  const height = Math.max(minSize, Math.min(1, rawH));
  const rawX = Number.isFinite(crop?.x) ? (crop!.x as number) : 0;
  const rawY = Number.isFinite(crop?.y) ? (crop!.y as number) : 0;
  const x = Math.max(0, Math.min(1 - width, rawX));
  const y = Math.max(0, Math.min(1 - height, rawY));
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    width: Number(width.toFixed(4)),
    height: Number(height.toFixed(4)),
  };
}

export function isFullFrameCrop(crop: CropRect | undefined): boolean {
  if (!crop) return true;
  return (
    Math.abs(crop.x) < 0.002 &&
    Math.abs(crop.y) < 0.002 &&
    Math.abs(crop.width - 1) < 0.002 &&
    Math.abs(crop.height - 1) < 0.002
  );
}

/**
 * Fits a centered crop rectangle for a given target aspect ratio (targetW / targetH)
 * relative to a media item's natural dimensions.
 */
export function computeAspectPresetCrop(
  mediaWidth: number,
  mediaHeight: number,
  aspectRatio: number | null,
): CropRect {
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    return { ...DEFAULT_CROP_RECT };
  }
  const mw = Math.max(1, mediaWidth);
  const mh = Math.max(1, mediaHeight);
  const mediaAspect = mw / mh;

  if (aspectRatio > mediaAspect) {
    // Wider than media: full width, crop top/bottom
    const height = Math.max(0.08, Math.min(1, mediaAspect / aspectRatio));
    return clampCropRect({ x: 0, y: (1 - height) * 0.5, width: 1, height });
  }
  // Taller than media: full height, crop left/right
  const width = Math.max(0.08, Math.min(1, aspectRatio / mediaAspect));
  return clampCropRect({ x: (1 - width) * 0.5, y: 0, width, height: 1 });
}

export interface ClipTransformPatch {
  x?: number;
  y?: number;
  scale?: number;
  rotationDeg?: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity?: number;
}

/**
 * Pure keyframe-aware transform/opacity updater.
 * Always updates base clip transform/opacity AND if any keyframes exist on the clip,
 * immediately upserts/updates the keyframe at the current local time (snapping if nearby)
 * so sliders & gestures visibly update PreviewStage at 60fps.
 */
export function applyKeyframeAwareTransformPatch(
  clip: VideoClip,
  clipLocalTimeSec: number,
  patch: ClipTransformPatch,
  liveOverride?: LiveTransformSnapshot | null,
  snapToleranceSec = 0.15,
): { clip: VideoClip; snapshot: LiveTransformSnapshot } {
  const localT = Math.max(0, Number(clipLocalTimeSec.toFixed(2)));
  const currentLive = captureLiveClipTransform(clip, localT, liveOverride ?? null);

  const clampedScale =
    patch.scale !== undefined ? Math.max(0.1, Math.min(5.0, patch.scale)) : currentLive.scale;
  const clampedOpacity =
    patch.opacity !== undefined ? Math.max(0, Math.min(1, patch.opacity)) : currentLive.opacity;

  const mergedSnapshot: LiveTransformSnapshot = {
    x: patch.x !== undefined ? patch.x : currentLive.x,
    y: patch.y !== undefined ? patch.y : currentLive.y,
    scale: clampedScale,
    rotationDeg: patch.rotationDeg !== undefined ? patch.rotationDeg : currentLive.rotationDeg,
    opacity: clampedOpacity,
  };

  const nextTransform = {
    ...clip.transform,
    ...(patch.x !== undefined ? { x: patch.x } : {}),
    ...(patch.y !== undefined ? { y: patch.y } : {}),
    ...(patch.scale !== undefined ? { scale: clampedScale } : {}),
    ...(patch.rotationDeg !== undefined ? { rotationDeg: patch.rotationDeg } : {}),
    ...(patch.flipX !== undefined ? { flipX: patch.flipX } : {}),
    ...(patch.flipY !== undefined ? { flipY: patch.flipY } : {}),
  };

  const nextOpacity = patch.opacity !== undefined ? clampedOpacity : clip.opacity;

  const hasAnyKeyframes = Object.values(clip.keyframes).some(
    (arr) => Array.isArray(arr) && arr.length > 0,
  );

  if (!hasAnyKeyframes) {
    return {
      clip: { ...clip, transform: nextTransform, opacity: nextOpacity },
      snapshot: mergedSnapshot,
    };
  }

  // Snap target timestamp onto nearest existing keyframe if within tolerance
  const nearest = findNearestClipKeyframeSec(clip, localT, 64);
  const targetT =
    nearest && nearest.deltaMs / 1000 <= Math.max(0.15, snapToleranceSec)
      ? Number(nearest.timeSec.toFixed(3))
      : localT;

  const nextKfs: KeyframeTrackMap = { ...clip.keyframes };
  if (patch.x !== undefined) {
    nextKfs.x = upsertKeyframe(nextKfs.x, targetT, mergedSnapshot.x, "out-expo");
  }
  if (patch.y !== undefined) {
    nextKfs.y = upsertKeyframe(nextKfs.y, targetT, mergedSnapshot.y, "out-expo");
  }
  if (patch.scale !== undefined) {
    nextKfs.scale = upsertKeyframe(nextKfs.scale, targetT, mergedSnapshot.scale, "out-expo");
  }
  if (patch.rotationDeg !== undefined) {
    nextKfs.rotationDeg = upsertKeyframe(
      nextKfs.rotationDeg,
      targetT,
      mergedSnapshot.rotationDeg,
      "out-expo",
    );
  }
  if (patch.opacity !== undefined) {
    nextKfs.opacity = upsertKeyframe(nextKfs.opacity, targetT, mergedSnapshot.opacity, "out-expo");
  }

  return {
    clip: { ...clip, transform: nextTransform, opacity: nextOpacity, keyframes: nextKfs },
    snapshot: mergedSnapshot,
  };
}
