import crypto from "node:crypto";
import type { CubicBezier, Vec2 } from "../../src/types/blueprint";

export const UUID_V4_UPPER_REGEX =
  /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/;

export const ARGB_HEX_REGEX = /^#[0-9a-fA-F]{8}$/;

export function generateUpperUuidV4(): string {
  return crypto.randomUUID().toUpperCase();
}

/**
 * Deterministic UUID-4-formatted ID derived from a seed string so repeated
 * compilations of the same blueprint version remain byte-stable and unique.
 */
export function deterministicUpperUuidV4(seed: string): string {
  const hash = crypto.createHash("sha256").update(seed).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
  const hex = bytes.toString("hex").toUpperCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Frame-snapped integer microsecond conversion per File 1 Section 2.1:
 * us(t_ms, fps) = round(round((t_ms / 1000) * fps) * (1_000_000 / fps))
 */
export function msToCapCutUs(timeMs: number, fps: number): number {
  const safeFps = fps > 0 ? fps : 60;
  const frame = Math.round((timeMs / 1000) * safeFps);
  return Math.round(frame * (1_000_000 / safeFps));
}

export function capCutSegmentDurationUs(
  timelineStartMs: number,
  timelineEndMs: number,
  fps: number,
): number {
  return Math.max(0, msToCapCutUs(timelineEndMs, fps) - msToCapCutUs(timelineStartMs, fps));
}

/**
 * Alight Motion normalized keyframe time t in [0, 1].
 */
export function msToNormalizedAmTime(
  timeMs: number,
  clipStartMs: number,
  clipEndMs: number,
): number {
  const span = clipEndMs - clipStartMs;
  if (span <= 0) return 0;
  const t = (timeMs - clipStartMs) / span;
  return Number(Math.max(0, Math.min(1, t)).toFixed(6));
}

/**
 * Top-left pixel coordinates -> CapCut center-origin normalized coordinates.
 * nx = (px - W/2) / (W/2), ny = -(py - H/2) / (H/2)
 */
export function pixelToCapCutNormalized(
  px: number,
  py: number,
  canvasWidth: number,
  canvasHeight: number,
): Vec2 {
  const halfW = canvasWidth / 2;
  const halfH = canvasHeight / 2;
  const nx = halfW > 0 ? (px - halfW) / halfW : 0;
  const ny = halfH > 0 ? -(py - halfH) / halfH : 0;
  return [Number(nx.toFixed(6)), Number(ny.toFixed(6))];
}

/**
 * CapCut FreeCurveInOut relative Bezier handles from normalized [x1, y1, x2, y2].
 */
export function bezierToCapCutHandles(
  bezier: CubicBezier,
  deltaTimeUs: number,
  deltaValue: number,
): {
  rightControl: { x: number; y: number };
  leftControl: { x: number; y: number };
} {
  const [x1, y1, x2, y2] = bezier;
  return {
    rightControl: {
      x: Number((x1 * deltaTimeUs).toFixed(2)),
      y: Number((y1 * deltaValue).toFixed(6)),
    },
    leftControl: {
      x: Number((-(1 - x2) * deltaTimeUs).toFixed(2)),
      y: Number((-(1 - y2) * deltaValue).toFixed(6)),
    },
  };
}

/**
 * Exact UTF-16 code unit length for CapCut materials.texts[].content styles[].range.
 */
export function utf16CodeUnitLength(text: string): number {
  return Buffer.byteLength(text, "utf16le") / 2;
}

/**
 * Cubic-Bezier solver using 8 Newton-Raphson iterations with 16-step bisection fallback.
 */
export function solveCubicBezier(t: number, bezier: CubicBezier): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  const [x1, y1, x2, y2] = bezier;
  const sampleX = (u: number) =>
    3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
  const sampleY = (u: number) =>
    3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  const sampleDerivX = (u: number) =>
    3 * (1 - u) * (1 - u) * x1 +
    6 * (1 - u) * u * (x2 - x1) +
    3 * u * u * (1 - x2);

  let u = t;
  let converged = false;

  for (let i = 0; i < 8; i++) {
    const err = sampleX(u) - t;
    if (Math.abs(err) < 1e-6) {
      converged = true;
      break;
    }
    const dx = sampleDerivX(u);
    if (Math.abs(dx) < 1e-6) {
      break;
    }
    u = Math.max(0, Math.min(1, u - err / dx));
  }

  if (!converged) {
    let low = 0;
    let high = 1;
    u = t;
    for (let i = 0; i < 16; i++) {
      const x = sampleX(u);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) {
        low = u;
      } else {
        high = u;
      }
      u = (low + high) / 2;
    }
  }

  return sampleY(u);
}

/**
 * Exact piecewise-linear speed-ramp target duration integral (File 1 Section 3.1).
 * For equal endpoints y_i == y_{i+1}: S * dx / y_i
 * For unequal endpoints: S * (dx / dy) * ln(y_{i+1} / y_i)
 */
export function computeSpeedRampTargetDurationMs(
  sourceDurationMs: number,
  curvePoints: Array<{ sourceProgress: number; speedMultiplier: number }>,
): number {
  if (sourceDurationMs <= 0) return 0;
  if (!curvePoints.length) return sourceDurationMs;

  const sorted = [...curvePoints]
    .filter((p) => p.speedMultiplier > 0)
    .sort((a, b) => a.sourceProgress - b.sourceProgress);

  if (sorted.length < 2) {
    const speed = sorted[0]?.speedMultiplier ?? 1;
    return sourceDurationMs / speed;
  }

  let total = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    const dx = Math.max(0, p1.sourceProgress - p0.sourceProgress);
    if (dx === 0) continue;
    const y0 = p0.speedMultiplier;
    const y1 = p1.speedMultiplier;
    const dy = y1 - y0;
    if (Math.abs(dy) < 1e-6) {
      total += sourceDurationMs * (dx / y0);
    } else {
      total += sourceDurationMs * (dx / dy) * Math.log(y1 / y0);
    }
  }
  return Math.round(total);
}

/**
 * Pinhole 3D perspective distance in CSS pixels (horizontal fit).
 */
export function computeCssPerspectivePx(
  canvasWidth: number,
  lensMm: number,
  sensorWidthMm: number,
): number {
  if (sensorWidthMm <= 0) return canvasWidth;
  return Number((canvasWidth * (lensMm / sensorWidthMm)).toFixed(2));
}

/**
 * Motion blur exposure shutter conversion for Blender.
 */
export function shutterAngleToBlenderFactor(shutterAngleDeg: number): number {
  return Number((Math.max(0, Math.min(720, shutterAngleDeg)) / 360).toFixed(4));
}

/**
 * Ensure color hex matches #AARRGGBB.
 */
export function normalizeHexARGB(color: string | undefined, fallback = "#ffffffff"): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (ARGB_HEX_REGEX.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return `#ff${trimmed.slice(1).toLowerCase()}`;
  return fallback;
}

/**
 * Convert #AARRGGBB to #RRGGBB for CapCut / CSS consumers.
 */
export function argbToRgbHex(argb: string): string {
  const norm = normalizeHexARGB(argb);
  return `#${norm.slice(3)}`;
}

/**
 * Convert #AARRGGBB to [r, g, b] floats in [0, 1] for CapCut / After Effects.
 */
export function argbToRgbFloatTuple(argb: string): [number, number, number] {
  const norm = normalizeHexARGB(argb);
  const r = parseInt(norm.slice(3, 5), 16) / 255;
  const g = parseInt(norm.slice(5, 7), 16) / 255;
  const b = parseInt(norm.slice(7, 9), 16) / 255;
  return [Number(r.toFixed(4)), Number(g.toFixed(4)), Number(b.toFixed(4))];
}

/**
 * Convert #AARRGGBB to alpha float in [0, 1].
 */
export function argbToAlpha(argb: string): number {
  const norm = normalizeHexARGB(argb);
  return Number((parseInt(norm.slice(1, 3), 16) / 255).toFixed(4));
}
