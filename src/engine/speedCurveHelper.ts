/**
 * VeloxCut AI — Pure Speed Curve & Duration Math Helper
 * Supports 0.1x–100x Normal speed, interactive 0.1x–10x Curve points,
 * presets (None, Custom, Montage, Hero, Bullet, Jump Cut, Flash In, Flash Out),
 * and Velocity FX presets.
 */
import type { SpeedCurvePoint } from "../types/editor";

export type SpeedCurvePresetId =
  | "none"
  | "custom"
  | "montage"
  | "hero"
  | "bullet"
  | "jump_cut"
  | "flash_in"
  | "flash_out";

export interface SpeedCurvePreset {
  id: SpeedCurvePresetId;
  label: string;
  points: SpeedCurvePoint[];
}

export const SPEED_CURVE_PRESETS: SpeedCurvePreset[] = [
  {
    id: "none",
    label: "None",
    points: [
      { progress: 0, speed: 1 },
      { progress: 1, speed: 1 },
    ],
  },
  {
    id: "custom",
    label: "Custom",
    points: [
      { progress: 0, speed: 1 },
      { progress: 0.25, speed: 1.8 },
      { progress: 0.5, speed: 0.5 },
      { progress: 0.75, speed: 2.2 },
      { progress: 1, speed: 1 },
    ],
  },
  {
    id: "montage",
    label: "Montage",
    points: [
      { progress: 0, speed: 1.5 },
      { progress: 0.2, speed: 3.5 },
      { progress: 0.45, speed: 0.55 },
      { progress: 0.75, speed: 1.1 },
      { progress: 1, speed: 2.8 },
    ],
  },
  {
    id: "hero",
    label: "Hero",
    points: [
      { progress: 0, speed: 1.2 },
      { progress: 0.3, speed: 3.8 },
      { progress: 0.55, speed: 0.35 },
      { progress: 0.8, speed: 3.2 },
      { progress: 1, speed: 1.0 },
    ],
  },
  {
    id: "bullet",
    label: "Bullet",
    points: [
      { progress: 0, speed: 4.5 },
      { progress: 0.35, speed: 0.4 },
      { progress: 0.65, speed: 0.4 },
      { progress: 1, speed: 4.5 },
    ],
  },
  {
    id: "jump_cut",
    label: "Jump Cut",
    points: [
      { progress: 0, speed: 1.0 },
      { progress: 0.32, speed: 5.0 },
      { progress: 0.5, speed: 0.8 },
      { progress: 0.7, speed: 5.0 },
      { progress: 1, speed: 1.0 },
    ],
  },
  {
    id: "flash_in",
    label: "Flash In",
    points: [
      { progress: 0, speed: 5.0 },
      { progress: 0.25, speed: 0.6 },
      { progress: 0.6, speed: 1.0 },
      { progress: 1, speed: 1.0 },
    ],
  },
  {
    id: "flash_out",
    label: "Flash Out",
    points: [
      { progress: 0, speed: 1.0 },
      { progress: 0.45, speed: 1.0 },
      { progress: 0.75, speed: 0.55 },
      { progress: 1, speed: 5.0 },
    ],
  },
];

export const VELOCITY_EFFECT_PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  points: SpeedCurvePoint[];
}> = [
  {
    id: "vel_beat_drop",
    label: "Beat Drop",
    desc: "Fast build → deep slow-mo impact",
    points: [
      { progress: 0, speed: 2.8 },
      { progress: 0.42, speed: 0.3 },
      { progress: 0.72, speed: 0.6 },
      { progress: 1, speed: 2.4 },
    ],
  },
  {
    id: "vel_whip_sync",
    label: "Whip Sync",
    desc: "Triple spike snap for phonk edits",
    points: [
      { progress: 0, speed: 4.0 },
      { progress: 0.2, speed: 0.5 },
      { progress: 0.5, speed: 4.2 },
      { progress: 0.75, speed: 0.5 },
      { progress: 1, speed: 3.5 },
    ],
  },
  {
    id: "vel_smooth_ramps",
    label: "Smooth Ramps",
    desc: "Balanced cinematic slow/fast flow",
    points: [
      { progress: 0, speed: 1.0 },
      { progress: 0.3, speed: 2.2 },
      { progress: 0.6, speed: 0.5 },
      { progress: 1, speed: 1.4 },
    ],
  },
  {
    id: "vel_hyper_burst",
    label: "Hyper Burst",
    desc: "Ultra fast intro & outro punch",
    points: [
      { progress: 0, speed: 7.5 },
      { progress: 0.25, speed: 0.9 },
      { progress: 0.75, speed: 0.9 },
      { progress: 1, speed: 7.5 },
    ],
  },
];

export function clampNormalSpeed(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Number(Math.max(0.1, Math.min(100, val)).toFixed(2));
}

export function clampCurveSpeed(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Number(Math.max(0.1, Math.min(10, val)).toFixed(2));
}

export function sampleSpeedCurve(points: SpeedCurvePoint[], progress: number): number {
  if (!points || points.length === 0) return 1;
  const sorted = [...points].sort((a, b) => a.progress - b.progress);
  const p = Math.max(0, Math.min(1, progress));
  if (p <= sorted[0].progress) return clampCurveSpeed(sorted[0].speed);
  if (p >= sorted[sorted.length - 1].progress) {
    return clampCurveSpeed(sorted[sorted.length - 1].speed);
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.progress && p <= b.progress) {
      const span = Math.max(0.0001, b.progress - a.progress);
      const t = (p - a.progress) / span;
      return clampCurveSpeed(a.speed + (b.speed - a.speed) * t);
    }
  }
  return 1;
}

/**
 * Estimates average effective speed multiplier for a curve using midpoint integration.
 */
export function computeCurveAverageSpeed(points?: SpeedCurvePoint[]): number {
  if (!points || points.length < 2) return 1;
  const steps = 40;
  let invSum = 0;
  for (let i = 0; i < steps; i++) {
    const p = (i + 0.5) / steps;
    const s = Math.max(0.1, sampleSpeedCurve(points, p));
    invSum += 1 / s;
  }
  const effectiveDurationRatio = invSum / steps;
  return Number((1 / Math.max(0.01, effectiveDurationRatio)).toFixed(3));
}

export function computeAdjustedDurationSec(
  sourceSpanSec: number,
  speed: number,
  curve?: SpeedCurvePoint[],
): number {
  const safeSpan = Math.max(0.1, sourceSpanSec);
  if (curve && curve.length >= 2) {
    const avg = computeCurveAverageSpeed(curve);
    return Number(Math.max(0.1, safeSpan / Math.max(0.1, avg)).toFixed(2));
  }
  return Number(Math.max(0.1, safeSpan / clampNormalSpeed(speed)).toFixed(2));
}

export function addCurveBeatPoint(
  points: SpeedCurvePoint[],
  progress: number,
): { points: SpeedCurvePoint[]; addedIndex: number } {
  const clampedP = Number(Math.max(0.04, Math.min(0.96, progress)).toFixed(3));
  const sorted = [...points].sort((a, b) => a.progress - b.progress);
  const existingIdx = sorted.findIndex((pt) => Math.abs(pt.progress - clampedP) < 0.03);
  if (existingIdx >= 0) {
    return { points: sorted, addedIndex: existingIdx };
  }
  const nextPoint: SpeedCurvePoint = {
    progress: clampedP,
    speed: sampleSpeedCurve(sorted, clampedP),
  };
  const next = [...sorted, nextPoint].sort((a, b) => a.progress - b.progress);
  return {
    points: next,
    addedIndex: next.findIndex((pt) => pt.progress === clampedP),
  };
}

export function removeCurveBeatPoint(
  points: SpeedCurvePoint[],
  index: number,
): SpeedCurvePoint[] {
  const sorted = [...points].sort((a, b) => a.progress - b.progress);
  if (sorted.length <= 2 || index <= 0 || index >= sorted.length - 1) return sorted;
  return sorted.filter((_, i) => i !== index);
}

/** Logarithmic slider mapping so 0.1x–100x feels smooth & precise around 1x */
export function speedToSliderValue(speed: number): number {
  const s = clampNormalSpeed(speed);
  // log10(0.1)=-1, log10(1)=0, log10(100)=2 -> map [-1, 2] to [0, 100]
  return Math.round(((Math.log10(s) + 1) / 3) * 100);
}

export function sliderValueToSpeed(sliderVal: number): number {
  const v = Math.max(0, Math.min(100, sliderVal));
  const logVal = (v / 100) * 3 - 1;
  const raw = Math.pow(10, logVal);
  if (raw < 1) return Number(raw.toFixed(2));
  if (raw < 10) return Number(raw.toFixed(1));
  return Math.round(raw);
}
