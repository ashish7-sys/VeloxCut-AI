/**
 * VeloxCut AI v3 — Pure Math Keyframe & Cubic-Bezier Graph Engine
 * 100% offline, zero AI tokens, frame-rate independent (evaluates in seconds).
 */
import type {
  CubicBezierCurve,
  EasingPresetId,
  KeyframePoint,
  SpeedCurvePoint,
} from "../types/editor";

export const EASING_PRESETS: Record<Exclude<EasingPresetId, "custom">, CubicBezierCurve> = {
  linear: { x1: 0.0, y1: 0.0, x2: 1.0, y2: 1.0 },
  "ease-in": { x1: 0.42, y1: 0.0, x2: 1.0, y2: 1.0 },
  "ease-out": { x1: 0.0, y1: 0.0, x2: 0.58, y2: 1.0 },
  "ease-in-out": { x1: 0.42, y1: 0.0, x2: 0.58, y2: 1.0 },
  "out-expo": { x1: 0.16, y1: 1.0, x2: 0.3, y2: 1.0 },
  "beat-bounce": { x1: 0.34, y1: 1.56, x2: 0.64, y2: 1.0 },
  "hero-snap": { x1: 0.85, y1: 0.0, x2: 0.15, y2: 1.0 },
  spring: { x1: 0.22, y1: 1.38, x2: 0.36, y2: 1.0 },
};

export const SPEED_CURVE_PRESETS: Record<string, SpeedCurvePoint[]> = {
  Montage: [
    { progress: 0.0, speed: 1.0 },
    { progress: 0.25, speed: 2.8 },
    { progress: 0.5, speed: 0.45 },
    { progress: 0.75, speed: 2.5 },
    { progress: 1.0, speed: 1.0 },
  ],
  Hero: [
    { progress: 0.0, speed: 1.8 },
    { progress: 0.35, speed: 0.35 },
    { progress: 0.65, speed: 0.35 },
    { progress: 1.0, speed: 2.2 },
  ],
  Bullet: [
    { progress: 0.0, speed: 3.2 },
    { progress: 0.3, speed: 0.3 },
    { progress: 0.7, speed: 0.3 },
    { progress: 1.0, speed: 3.2 },
  ],
  FlashIn: [
    { progress: 0.0, speed: 3.8 },
    { progress: 0.45, speed: 0.6 },
    { progress: 1.0, speed: 1.0 },
  ],
  FlashOut: [
    { progress: 0.0, speed: 1.0 },
    { progress: 0.55, speed: 0.6 },
    { progress: 1.0, speed: 3.8 },
  ],
};

function sampleCurveX(t: number, x1: number, x2: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  return ((ax * t + bx) * t + cx) * t;
}

function sampleCurveY(t: number, y1: number, y2: number): number {
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  return ((ay * t + by) * t + cy) * t;
}

function sampleCurveDerivX(t: number, x1: number, x2: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  return (3 * ax * t + 2 * bx) * t + cx;
}

export function evaluateCubicBezier(x: number, b: CubicBezierCurve): number {
  const u = Math.max(0, Math.min(1, x));
  if (u === 0 || u === 1) return u;
  let t = u;
  for (let i = 0; i < 6; i++) {
    const err = sampleCurveX(t, b.x1, b.x2) - u;
    if (Math.abs(err) < 1e-5) break;
    const d = sampleCurveDerivX(t, b.x1, b.x2);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  t = Math.max(0, Math.min(1, t));
  return sampleCurveY(t, b.y1, b.y2);
}

export function evaluateKeyframes(
  points: KeyframePoint[] | undefined,
  timeSec: number,
  fallbackValue: number,
): number {
  if (!points || points.length === 0) return fallbackValue;
  const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
  if (timeSec <= sorted[0].timeSec) return sorted[0].value;
  if (timeSec >= sorted[sorted.length - 1].timeSec) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = Math.max(1e-6, b.timeSec - a.timeSec);
      const localX = (timeSec - a.timeSec) / span;
      const bezier =
        a.easingToNext === "custom" && a.customBezier
          ? a.customBezier
          : EASING_PRESETS[a.easingToNext === "custom" ? "ease-in-out" : a.easingToNext];
      const eased = evaluateCubicBezier(localX, bezier);
      return a.value + (b.value - a.value) * eased;
    }
  }
  return fallbackValue;
}

export function getActiveKeyframeSegment(
  points: KeyframePoint[] | undefined,
  timeSec: number,
): { from: KeyframePoint; to: KeyframePoint } | null {
  if (!points || points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
  for (let i = 0; i < sorted.length - 1; i++) {
    if (timeSec >= sorted[i].timeSec - 0.05 && timeSec <= sorted[i + 1].timeSec + 0.05) {
      return { from: sorted[i], to: sorted[i + 1] };
    }
  }
  return null;
}

export function evaluateSpeedCurve(
  curve: SpeedCurvePoint[] | undefined,
  progress: number,
): number {
  if (!curve || curve.length === 0) return 1.0;
  const p = Math.max(0, Math.min(1, progress));
  const sorted = [...curve].sort((a, b) => a.progress - b.progress);
  if (p <= sorted[0].progress) return sorted[0].speed;
  if (p >= sorted[sorted.length - 1].progress) return sorted[sorted.length - 1].speed;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.progress && p <= b.progress) {
      const t = (p - a.progress) / Math.max(1e-6, b.progress - a.progress);
      return a.speed + (b.speed - a.speed) * t;
    }
  }
  return 1.0;
}

export function upsertKeyframe(
  points: KeyframePoint[] | undefined,
  timeSec: number,
  value: number,
  easing: EasingPresetId = "ease-out",
): KeyframePoint[] {
  const list = [...(points ?? [])];
  const roundedTime = Math.max(0, Number(timeSec.toFixed(2)));
  const existingIdx = list.findIndex((p) => Math.abs(p.timeSec - roundedTime) < 0.08);
  if (existingIdx >= 0) {
    list[existingIdx] = { ...list[existingIdx], value };
    return list.sort((a, b) => a.timeSec - b.timeSec);
  }
  list.push({
    id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timeSec: roundedTime,
    value,
    easingToNext: easing,
  });
  return list.sort((a, b) => a.timeSec - b.timeSec);
}

export function getClipDurationSec(trimStartSec: number, trimEndSec: number, speed = 1): number {
  const raw = Math.max(0.2, trimEndSec - trimStartSec);
  return Math.max(0.2, raw / Math.max(0.1, speed));
}
