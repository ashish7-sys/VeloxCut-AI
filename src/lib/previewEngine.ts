import type {
  BlueprintClip,
  BlueprintKeyframe,
  CubicBezier,
  UniversalEditBlueprint,
  Vec2,
} from "../types/blueprint";

function solveBezierY(t: number, bezier: CubicBezier): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = bezier;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
    const dx = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
    if (Math.abs(dx) < 1e-5) break;
    u = Math.max(0, Math.min(1, u - (x - t) / dx));
  }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
}

export function sampleScalarKeyframes(
  val: number | BlueprintKeyframe<number>[] | undefined,
  timeMs: number,
  fallback: number,
): number {
  if (typeof val === "number") return val;
  if (!val || val.length === 0) return fallback;
  if (timeMs <= val[0].timeMs) return val[0].value;
  if (timeMs >= val[val.length - 1].timeMs) return val[val.length - 1].value;

  for (let i = 0; i < val.length - 1; i++) {
    const k0 = val[i];
    const k1 = val[i + 1];
    if (timeMs >= k0.timeMs && timeMs <= k1.timeMs) {
      if (k1.interpolation === "hold") return k0.value;
      const t = (timeMs - k0.timeMs) / Math.max(1, k1.timeMs - k0.timeMs);
      const eased = k0.interpolation === "bezier" && k0.bezier ? solveBezierY(t, k0.bezier) : t;
      return k0.value + (k1.value - k0.value) * eased;
    }
  }
  return fallback;
}

export function sampleVec2Scale(
  val: Vec2 | BlueprintKeyframe<Vec2>[] | undefined,
  timeMs: number,
): Vec2 {
  if (!val) return [1, 1];
  if (Array.isArray(val) && typeof val[0] === "number") return val as Vec2;
  const kfs = val as BlueprintKeyframe<Vec2>[];
  if (kfs.length === 0) return [1, 1];
  if (timeMs <= kfs[0].timeMs) return kfs[0].value;
  if (timeMs >= kfs[kfs.length - 1].timeMs) return kfs[kfs.length - 1].value;

  for (let i = 0; i < kfs.length - 1; i++) {
    const k0 = kfs[i];
    const k1 = kfs[i + 1];
    if (timeMs >= k0.timeMs && timeMs <= k1.timeMs) {
      const t = (timeMs - k0.timeMs) / Math.max(1, k1.timeMs - k0.timeMs);
      const eased = k0.interpolation === "bezier" && k0.bezier ? solveBezierY(t, k0.bezier) : t;
      return [
        k0.value[0] + (k1.value[0] - k0.value[0]) * eased,
        k0.value[1] + (k1.value[1] - k0.value[1]) * eased,
      ];
    }
  }
  return [1, 1];
}

export interface PreviewFrameState {
  activeBgClip: BlueprintClip | null;
  activeTextClip: BlueprintClip | null;
  activeFgClip: BlueprintClip | null;
  scale: number;
  rotationDeg: number;
  shakeX: number;
  shakeY: number;
  flashAlpha: number;
  textScale: number;
  textOpacity: number;
  textColorHex: string;
  activeBeatStrength: number;
  isDropMoment: boolean;
}

export function argbToCss(argb: string | undefined, fallback = "#e6be7a"): string {
  if (!argb) return fallback;
  if (/^#[0-9a-fA-F]{8}$/.test(argb)) return `#${argb.slice(3)}`;
  if (/^#[0-9a-fA-F]{6}$/.test(argb)) return argb;
  return fallback;
}

export function evaluateBlueprintFrame(
  blueprint: UniversalEditBlueprint,
  timeMs: number,
): PreviewFrameState {
  const bgTrack = blueprint.tracks.find((t) => t.type === "video" && t.zIndex === 0);
  const textTrack = blueprint.tracks.find((t) => t.type === "text");
  const fgTrack = blueprint.tracks.find((t) => t.type === "video" && t.zIndex >= 2);

  const activeBgClip =
    bgTrack?.clips.find((c) => timeMs >= c.timelineStartMs && timeMs <= c.timelineEndMs) ??
    bgTrack?.clips[0] ??
    null;
  const activeTextClip =
    textTrack?.clips.find((c) => timeMs >= c.timelineStartMs && timeMs <= c.timelineEndMs) ?? null;
  const activeFgClip =
    fgTrack?.clips.find((c) => timeMs >= c.timelineStartMs && timeMs <= c.timelineEndMs) ?? null;

  let scale = 1.0;
  let rotationDeg = 0;
  let shakeX = 0;
  let shakeY = 0;
  let flashAlpha = 0;

  if (activeBgClip) {
    const [sx] = sampleVec2Scale(activeBgClip.transform?.scale, timeMs);
    scale = sx;
    rotationDeg = sampleScalarKeyframes(activeBgClip.transform?.rotationDeg, timeMs, 0);

    const flashEff = activeBgClip.effects?.find((e) => e.type === "exposure_flash");
    if (flashEff && Array.isArray(flashEff.params.exposure)) {
      const val = sampleScalarKeyframes(
        flashEff.params.exposure as BlueprintKeyframe<number>[],
        timeMs,
        0,
      );
      flashAlpha = Math.max(0, Math.min(0.85, val * 0.65));
    }

    const shakeEff = activeBgClip.effects?.find((e) => e.type === "camera_shake");
    if (shakeEff) {
      const mag = typeof shakeEff.params.magnitude === "number" ? shakeEff.params.magnitude : 0;
      const elapsed = Math.max(0, timeMs - activeBgClip.timelineStartMs);
      const decay = Math.exp(-elapsed / 380);
      const freq = typeof shakeEff.params.freqHz === "number" ? shakeEff.params.freqHz : 12.0;
      shakeX = Math.sin((elapsed / 1000) * freq * Math.PI * 1.5) * mag * decay * 0.6;
      shakeY = Math.cos((elapsed / 1000) * freq * Math.PI * 1.2) * mag * decay * 0.45;
    }
  }

  let textScale = 1.0;
  let textOpacity = 0;
  let textColorHex = "#e6be7a";
  if (activeTextClip?.text) {
    const [tsx] = sampleVec2Scale(activeTextClip.transform?.scale, timeMs);
    textScale = tsx;
    textOpacity = sampleScalarKeyframes(activeTextClip.transform?.opacity, timeMs, 1);
    textColorHex = argbToCss(activeTextClip.text.colorHexARGB, "#e6be7a");
  }

  let activeBeatStrength = 0;
  let isDropMoment = false;
  for (const beat of blueprint.audioBeatGrid.beats) {
    const dist = Math.abs(timeMs - beat.timeMs);
    const windowMs = beat.isDropPeak ? 260 : 140;
    if (dist < windowMs) {
      const strength = (1 - dist / windowMs) * beat.rmsEnergy;
      if (strength > activeBeatStrength) {
        activeBeatStrength = strength;
        isDropMoment = beat.isDropPeak;
      }
    }
  }

  return {
    activeBgClip,
    activeTextClip,
    activeFgClip,
    scale,
    rotationDeg,
    shakeX,
    shakeY,
    flashAlpha,
    textScale,
    textOpacity,
    textColorHex,
    activeBeatStrength,
    isDropMoment,
  };
}
