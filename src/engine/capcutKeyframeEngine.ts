/**
 * VeloxCut AI — CapCut Parity Keyframe & Speed Curve Runtime Engine (TypeScript fallback for C++ WASM)
 * Mirrors cpp-engine/include/keyframe_math.hpp for 60fps browser preview.
 */
import type { CubicBezierCurve, KeyframePoint, SpeedCurvePoint } from "../types/editor";
import type { EasingType, Keyframe } from "../types/capcutEditor";
import {
  EASING_PRESETS,
  evaluateCubicBezier,
  evaluateKeyframes,
  evaluateSpeedCurve,
  getActiveKeyframeSegment,
  getClipDurationSec,
  SPEED_CURVE_PRESETS,
  upsertKeyframe,
} from "./keyframeEngine";

export const CAPCUT_SPEED_CURVES: Record<string, SpeedCurvePoint[]> = {
  ...SPEED_CURVE_PRESETS,
  Montage: [
    { progress: 0, speed: 1.0 },
    { progress: 0.2, speed: 4.5 },
    { progress: 0.45, speed: 0.45 },
    { progress: 0.72, speed: 3.8 },
    { progress: 1, speed: 1.0 },
  ],
  Hero: [
    { progress: 0, speed: 1.4 },
    { progress: 0.35, speed: 4.2 },
    { progress: 0.55, speed: 0.28 },
    { progress: 0.8, speed: 3.5 },
    { progress: 1, speed: 1.0 },
  ],
  Bullet: [
    { progress: 0, speed: 5.0 },
    { progress: 0.35, speed: 0.3 },
    { progress: 0.65, speed: 0.3 },
    { progress: 1, speed: 4.5 },
  ],
  "Jump Cut": [
    { progress: 0, speed: 1.0 },
    { progress: 0.28, speed: 5.2 },
    { progress: 0.32, speed: 0.75 },
    { progress: 0.68, speed: 5.2 },
    { progress: 0.72, speed: 0.75 },
    { progress: 1, speed: 1.0 },
  ],
  "Flash In": [
    { progress: 0, speed: 5.5 },
    { progress: 0.25, speed: 1.4 },
    { progress: 1, speed: 0.9 },
  ],
  "Flash Out": [
    { progress: 0, speed: 0.9 },
    { progress: 0.75, speed: 1.4 },
    { progress: 1, speed: 5.5 },
  ],
};

/** Snap arbitrary playhead timestamp cleanly to the nearest frame boundary. */
export function snapToFrameSec(timeSec: number, fps: number): number {
  const safeFps = Math.max(1, fps);
  return Math.round(timeSec * safeFps) / safeFps;
}

/** Evaluate YCbCr distance + green/blue spill suppression matching cpp-engine/include/chroma_key.hpp. */
export function evaluateChromaKeyPixel(
  r: number,
  g: number,
  b: number,
  keyR: number,
  keyG: number,
  keyB: number,
  intensity = 0.35,
  smoothness = 0.15,
  spillSuppress = 0.4,
): { r: number; g: number; b: number; a: number } {
  const toCb = (cr: number, cg: number, cb: number) => 0.5 - 0.168736 * cr - 0.331264 * cg + 0.5 * cb;
  const toCr = (cr: number, cg: number, cb: number) => 0.5 + 0.5 * cr - 0.418688 * cg - 0.081312 * cb;
  const dcb = toCb(r, g, b) - toCb(keyR, keyG, keyB);
  const dcr = toCr(r, g, b) - toCr(keyR, keyG, keyB);
  const dist = Math.sqrt(dcb * dcb + dcr * dcr);

  const thresh = Math.max(0.02, intensity * 0.55);
  const feather = Math.max(0.01, smoothness * 0.35);
  const t = Math.max(0, Math.min(1, (dist - thresh) / feather));
  const alpha = t * t * (3 - 2 * t);

  const spill = spillSuppress * (1 - alpha);
  let nr = r;
  let ng = g;
  let nb = b;
  if (keyG >= keyR && keyG >= keyB) {
    const avgRB = 0.5 * (nr + nb);
    if (ng > avgRB) ng += (avgRB - ng) * spill;
  } else if (keyB > keyR) {
    const avgRG = 0.5 * (nr + ng);
    if (nb > avgRG) nb += (avgRG - nb) * spill;
  }

  return {
    r: Math.max(0, Math.min(1, nr)),
    g: Math.max(0, Math.min(1, ng)),
    b: Math.max(0, Math.min(1, nb)),
    a: alpha,
  };
}

export interface EvaluatedTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  hasKeyframeAtCurrentTime: boolean;
}

const DEFAULT_TRANSFORM: EvaluatedTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  hasKeyframeAtCurrentTime: false,
};

export function applyEasing(t: number, easing: EasingType): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case "easeIn":
      return clamped * clamped * clamped;
    case "easeOut":
      return 1 - Math.pow(1 - clamped, 3);
    case "easeInOut":
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
    case "montage":
      return 1 - Math.pow(1 - clamped, 4);
    case "hero":
      return clamped < 0.5
        ? 8 * Math.pow(clamped, 4)
        : 1 - Math.pow(-2 * clamped + 2, 4) / 2;
    case "bullet":
      return Math.sqrt(1 - Math.pow(clamped - 1, 2));
    case "linear":
    default:
      return clamped;
  }
}

export function evaluateClipTransform(
  keyframes: Keyframe[],
  clipLocalTimeMs: number,
  toleranceMs = 40,
): EvaluatedTransform {
  if (!keyframes || keyframes.length === 0) {
    return DEFAULT_TRANSFORM;
  }

  const sorted = [...keyframes].sort((a, b) => a.timeMs - b.timeMs);
  const exact = sorted.find((kf) => Math.abs(kf.timeMs - clipLocalTimeMs) <= toleranceMs);

  if (sorted.length === 1 || clipLocalTimeMs <= sorted[0].timeMs) {
    const first = sorted[0];
    return {
      x: first.x,
      y: first.y,
      scale: first.scale,
      rotation: first.rotation,
      opacity: first.opacity,
      hasKeyframeAtCurrentTime: Boolean(exact),
    };
  }

  const last = sorted[sorted.length - 1];
  if (clipLocalTimeMs >= last.timeMs) {
    return {
      x: last.x,
      y: last.y,
      scale: last.scale,
      rotation: last.rotation,
      opacity: last.opacity,
      hasKeyframeAtCurrentTime: Boolean(exact),
    };
  }

  let prev = sorted[0];
  let next = sorted[1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (clipLocalTimeMs >= sorted[i].timeMs && clipLocalTimeMs <= sorted[i + 1].timeMs) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(1, next.timeMs - prev.timeMs);
  const rawT = (clipLocalTimeMs - prev.timeMs) / span;
  const t = applyEasing(rawT, next.easing);
  const lerp = (a: number, b: number) => a + (b - a) * t;

  return {
    x: lerp(prev.x, next.x),
    y: lerp(prev.y, next.y),
    scale: lerp(prev.scale, next.scale),
    rotation: lerp(prev.rotation, next.rotation),
    opacity: lerp(prev.opacity, next.opacity),
    hasKeyframeAtCurrentTime: Boolean(exact),
  };
}

export function toggleKeyframeAtTime(
  keyframes: Keyframe[],
  clipLocalTimeMs: number,
  currentTransform?: Partial<EvaluatedTransform>,
): Keyframe[] {
  const toleranceMs = 40;
  const existingIdx = keyframes.findIndex(
    (kf) => Math.abs(kf.timeMs - clipLocalTimeMs) <= toleranceMs,
  );

  if (existingIdx !== -1) {
    return keyframes.filter((_, i) => i !== existingIdx);
  }

  const evaluated = evaluateClipTransform(keyframes, clipLocalTimeMs);
  const newKf: Keyframe = {
    id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timeMs: Math.round(clipLocalTimeMs),
    x: currentTransform?.x ?? evaluated.x,
    y: currentTransform?.y ?? evaluated.y,
    scale: currentTransform?.scale ?? evaluated.scale,
    rotation: currentTransform?.rotation ?? evaluated.rotation,
    opacity: currentTransform?.opacity ?? evaluated.opacity,
    easing: "easeInOut",
  };

  return [...keyframes, newKf].sort((a, b) => a.timeMs - b.timeMs);
}

export interface AnimationTransformResult {
  tx: number;
  ty: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
  blurPx: number;
  flash: number;
}

/**
 * Pure helper evaluating IN, OUT, and COMBO clip animations at local clip time.
 * Shared by PreviewStage live playback and unit tests.
 */
export function computeAnimationTransform(
  animIn: string | undefined,
  animOut: string | undefined,
  animCombo: string | undefined,
  localTimeSec: number,
  clipDurationSec: number,
): AnimationTransformResult {
  const dur = Math.max(0.2, clipDurationSec);
  const t = Math.max(0, Math.min(dur, localTimeSec));

  let tx = 0;
  let ty = 0;
  let scale = 1;
  let rotationDeg = 0;
  let opacity = 1;
  let blurPx = 0;
  let flash = 0;

  const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  const easeOutBack = (x: number) => {
    const p = Math.max(0, Math.min(1, x));
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  };

  // IN animation (first 0.55s or 40% of clip)
  const inName = (animIn || "None").toLowerCase();
  const inDur = Math.min(0.6, dur * 0.45);
  if (inName !== "none" && t < inDur) {
    const p = easeOutCubic(t / Math.max(0.05, inDur));
    if (inName.includes("zoom")) {
      scale *= 0.68 + 0.32 * p;
      opacity *= Math.min(1, p * 1.4);
    } else if (inName.includes("slide up")) {
      ty += (1 - p) * 58;
      opacity *= Math.min(1, p * 1.35);
    } else if (inName.includes("pop") || inName.includes("bounce")) {
      const b = easeOutBack(t / Math.max(0.05, inDur));
      scale *= 0.45 + 0.55 * b;
      opacity *= Math.min(1, p * 1.8);
    } else if (inName.includes("fade") || inName.includes("blur")) {
      opacity *= p;
      blurPx += (1 - p) * 10;
    } else if (inName.includes("whip")) {
      tx -= (1 - p) * 95;
      rotationDeg -= (1 - p) * 6;
      opacity *= Math.min(1, p * 1.5);
    } else {
      scale *= 0.85 + 0.15 * p;
      opacity *= p;
    }
  }

  // OUT animation (last 0.55s or 40% of clip)
  const outName = (animOut || "None").toLowerCase();
  const outDur = Math.min(0.6, dur * 0.45);
  const timeLeft = dur - t;
  if (outName !== "none" && timeLeft < outDur) {
    const p = easeOutCubic(1 - timeLeft / Math.max(0.05, outDur));
    if (outName.includes("zoom")) {
      scale *= 1 + p * 0.42;
      opacity *= 1 - p * 0.85;
    } else if (outName.includes("slide down")) {
      ty += p * 64;
      opacity *= 1 - p;
    } else if (outName.includes("fade")) {
      opacity *= 1 - p;
    } else if (outName.includes("flash")) {
      flash = Math.max(flash, Math.sin(p * Math.PI) * 0.82);
      opacity *= 1 - p * 0.65;
    } else {
      opacity *= 1 - p;
    }
  }

  // COMBO continuous animation across clip
  const comboName = (animCombo || "None").toLowerCase();
  if (comboName !== "none") {
    const norm = t / dur;
    if (comboName.includes("pendulum")) {
      rotationDeg += Math.sin(norm * Math.PI * 2) * 8;
      scale *= 1.04 + Math.abs(Math.sin(norm * Math.PI * 2)) * 0.04;
    } else if (comboName.includes("pulse")) {
      scale *= 1.0 + Math.abs(Math.sin(t * 5.2)) * 0.12;
    } else if (comboName.includes("distort") || comboName.includes("warp")) {
      scale *= 1.05 + Math.sin(t * 7.5) * 0.08;
      rotationDeg += Math.cos(t * 6.5) * 4;
      tx += Math.sin(t * 14) * 5;
    } else if (comboName.includes("bounce")) {
      ty += -Math.abs(Math.sin(t * 5.0)) * 18;
      tx += Math.sin(t * 2.5) * 14;
    } else {
      scale *= 1.04 + Math.sin(norm * Math.PI) * 0.08;
      rotationDeg += Math.sin(norm * Math.PI * 2) * 3;
    }
  }

  return {
    tx,
    ty,
    scale: Math.max(0.15, scale),
    rotationDeg,
    opacity: Math.max(0, Math.min(1, opacity)),
    blurPx,
    flash,
  };
}

/**
 * Exact CapCut contextual Graphs button rule:
 * Show ONLY when (a) a clip is selected, (b) that clip has >= 2 keyframes,
 * AND (c) the playhead sits strictly between two keyframes.
 */
export function shouldShowGraphsButton(
  clip: { timelineStartSec: number; keyframes: Record<string, Array<{ id: string; timeSec: number; value: number; easingToNext: string }> | undefined> } | null,
  currentTimeSec: number,
): boolean {
  if (!clip) return false;
  const localT = currentTimeSec - clip.timelineStartSec;
  if (localT < 0) return false;
  const tracks = Object.values(clip.keyframes);
  return tracks.some((arr) => {
    if (!arr || arr.length < 2) return false;
    const sorted = [...arr].sort((a, b) => a.timeSec - b.timeSec);
    return localT > sorted[0].timeSec + 0.01 && localT < sorted[sorted.length - 1].timeSec - 0.01;
  });
}

export interface LiveTransformSnapshot {
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
}

/**
 * Captures the exact live on-screen transform of a VideoClip at `localTimeSec`,
 * preferring any active gesture override from PreviewStage and otherwise
 * evaluating existing keyframe channels with fallback to base clip transform.
 * Never resets scale to 1.0 or position to (0, 0) when zoomed/panned!
 */
export function captureLiveClipTransform(
  clip: {
    transform: { x: number; y: number; scale: number; rotationDeg: number };
    opacity: number;
    keyframes: Record<string, KeyframePoint[] | undefined>;
  },
  localTimeSec: number,
  liveOverride?: Partial<LiveTransformSnapshot> | null,
): LiveTransformSnapshot {
  const safeT = Math.max(0, localTimeSec);
  const evalOrFallback = (
    key: string,
    baseVal: number,
    overrideVal: number | undefined,
  ): number => {
    if (typeof overrideVal === "number" && Number.isFinite(overrideVal)) {
      return overrideVal;
    }
    return evaluateKeyframes(clip.keyframes[key], safeT, baseVal);
  };

  return {
    x: Number(evalOrFallback("x", clip.transform.x, liveOverride?.x).toFixed(2)),
    y: Number(evalOrFallback("y", clip.transform.y, liveOverride?.y).toFixed(2)),
    scale: Number(
      Math.max(0.1, evalOrFallback("scale", clip.transform.scale, liveOverride?.scale)).toFixed(3),
    ),
    rotationDeg: Number(
      evalOrFallback("rotationDeg", clip.transform.rotationDeg, liveOverride?.rotationDeg).toFixed(1),
    ),
    opacity: Number(
      Math.max(0, Math.min(1, evalOrFallback("opacity", clip.opacity, liveOverride?.opacity))).toFixed(3),
    ),
  };
}

/**
 * Upserts all 5 transform channels (x, y, scale, rotationDeg, opacity) at
 * `localTimeSec` using the exact live on-screen snapshot.
 */
export function upsertTransformKeyframes(
  keyframes: Record<string, KeyframePoint[] | undefined>,
  localTimeSec: number,
  snapshot: LiveTransformSnapshot,
  easing: "linear" | "ease-in" | "ease-out" | "ease-in-out" | "out-expo" = "out-expo",
): Record<string, KeyframePoint[] | undefined> {
  const t = Math.max(0, Number(localTimeSec.toFixed(2)));
  return {
    ...keyframes,
    x: upsertKeyframe(keyframes.x, t, snapshot.x, easing),
    y: upsertKeyframe(keyframes.y, t, snapshot.y, easing),
    scale: upsertKeyframe(keyframes.scale, t, snapshot.scale, easing),
    rotationDeg: upsertKeyframe(keyframes.rotationDeg, t, snapshot.rotationDeg, easing),
    opacity: upsertKeyframe(keyframes.opacity, t, snapshot.opacity, easing),
  };
}

export {
  EASING_PRESETS,
  evaluateCubicBezier,
  evaluateKeyframes,
  evaluateSpeedCurve,
  getActiveKeyframeSegment,
  getClipDurationSec,
  upsertKeyframe,
};
export type { CubicBezierCurve, SpeedCurvePoint };
