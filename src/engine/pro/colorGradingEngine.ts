/**
 * VeloxCut AI — Pro Color Grading, .CUBE LUT I/O & Live Video Scopes Engine
 * Zero external dependencies. Runs cleanly in Browser Canvas & Node unit tests.
 */
import type { ColorAdjustments, ProColorGrading } from "../../types/editor";

export const CAMERA_LOG_CST_PRESETS: Array<{
  id: NonNullable<ProColorGrading["cameraLog"]>;
  name: string;
  contrastMul: number;
  satMul: number;
  brightOffset: number;
}> = [
  { id: "none", name: "Rec.709 (Standard)", contrastMul: 1.0, satMul: 1.0, brightOffset: 0 },
  { id: "slog3", name: "Sony S-Log3 -> Rec.709", contrastMul: 1.38, satMul: 1.28, brightOffset: 0.04 },
  { id: "clog", name: "Canon C-Log -> Rec.709", contrastMul: 1.28, satMul: 1.22, brightOffset: 0.02 },
  { id: "vlog", name: "Panasonic V-Log -> Rec.709", contrastMul: 1.34, satMul: 1.25, brightOffset: 0.03 },
  { id: "dlog", name: "DJI D-Log -> Rec.709", contrastMul: 1.32, satMul: 1.26, brightOffset: 0.02 },
  { id: "apple-log", name: "Apple Log -> Rec.709", contrastMul: 1.35, satMul: 1.24, brightOffset: 0.03 },
  { id: "logc", name: "ARRI LogC -> Rec.709", contrastMul: 1.3, satMul: 1.2, brightOffset: 0.02 },
];

export const HSL_BAND_CHANNELS = [
  { id: "red", label: "Red", color: "#ef4444" },
  { id: "orange", label: "Orange", color: "#f97316" },
  { id: "yellow", label: "Yellow", color: "#eab308" },
  { id: "green", label: "Green", color: "#22c55e" },
  { id: "aqua", label: "Aqua", color: "#06b6d4" },
  { id: "blue", label: "Blue", color: "#3b82f6" },
  { id: "purple", label: "Purple", color: "#a855f7" },
  { id: "magenta", label: "Magenta", color: "#ec4899" },
] as const;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hueToRgb(hueDeg: number, sat: number): [number, number, number] {
  const h = (((hueDeg % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  let r = 0, g = 0, b = 0;
  if (h < 1) [r, g, b] = [1, x, 0];
  else if (h < 2) [r, g, b] = [x, 1, 0];
  else if (h < 3) [r, g, b] = [0, 1, x];
  else if (h < 4) [r, g, b] = [0, x, 1];
  else if (h < 5) [r, g, b] = [x, 0, 1];
  else [r, g, b] = [1, 0, x];
  return [1 + (r - 0.5) * sat, 1 + (g - 0.5) * sat, 1 + (b - 0.5) * sat];
}

/** Evaluates RGB triplet [0..1] through adjustments + ProColorGrading (Wheels, Log CST, Split Tone, Fade) */
export function evaluateColorGradePixel(
  rIn: number,
  gIn: number,
  bIn: number,
  adj: ColorAdjustments,
): [number, number, number] {
  const pro = adj.proGrading;
  const cst = CAMERA_LOG_CST_PRESETS.find((c) => c.id === pro?.cameraLog) ?? CAMERA_LOG_CST_PRESETS[0];

  let r = rIn + (adj.exposure ?? 0) * 0.45 + cst.brightOffset;
  let g = gIn + (adj.exposure ?? 0) * 0.45 + cst.brightOffset;
  let b = bIn + (adj.exposure ?? 0) * 0.45 + cst.brightOffset;

  // Temperature / Tint
  r += (adj.temperature ?? 0) * 0.14;
  b -= (adj.temperature ?? 0) * 0.14;
  g += (adj.tint ?? 0) * 0.12;

  // Contrast + Clarity + Dehaze + Log CST
  const contrast = (adj.contrast ?? 1) * cst.contrastMul * (1 + (pro?.clarity ?? 0) * 0.22 + (pro?.dehaze ?? 0) * 0.25);
  r = (r - 0.5) * contrast + 0.5;
  g = (g - 0.5) * contrast + 0.5;
  b = (b - 0.5) * contrast + 0.5;

  // Lift / Gamma / Gain Wheels
  if (pro?.lift) {
    const [lr, lg, lb] = hueToRgb(pro.lift.hue, pro.lift.sat * 0.35);
    const lumaShift = pro.lift.luma * 0.15;
    r += lumaShift + (lr - 1) * (1 - clamp01(r)) * 0.25;
    g += lumaShift + (lg - 1) * (1 - clamp01(g)) * 0.25;
    b += lumaShift + (lb - 1) * (1 - clamp01(b)) * 0.25;
  }
  if (pro?.gamma) {
    const [gr, gg, gb] = hueToRgb(pro.gamma.hue, pro.gamma.sat * 0.3);
    const mid = Math.max(0.45, 1 - pro.gamma.luma * 0.35);
    r = Math.pow(clamp01(r), mid) * gr;
    g = Math.pow(clamp01(g), mid) * gg;
    b = Math.pow(clamp01(b), mid) * gb;
  }
  if (pro?.gain) {
    const [hr, hg, hb] = hueToRgb(pro.gain.hue, pro.gain.sat * 0.35);
    const gainMult = 1 + pro.gain.luma * 0.35;
    r *= hr * gainMult;
    g *= hg * gainMult;
    b *= hb * gainMult;
  }

  // Saturation + Vibrance + Bleach Bypass
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const bleach = pro?.bleachBypass ?? 0;
  const sat = (adj.saturation ?? 1) * cst.satMul * (1 - bleach * 0.55) + (pro?.vibrance ?? 0) * 0.35;
  r = luma + (r - luma) * sat;
  g = luma + (g - luma) * sat;
  b = luma + (b - luma) * sat;

  // Split toning
  if (pro && ((pro.splitHighlightSat ?? 0) > 0 || (pro.splitShadowSat ?? 0) > 0)) {
    const bal = pro.splitBalance ?? 0;
    const pivot = 0.5 + bal * 0.25;
    if (luma > pivot && (pro.splitHighlightSat ?? 0) > 0) {
      const [sr, sg, sb] = hueToRgb(pro.splitHighlightHue ?? 40, (pro.splitHighlightSat ?? 0) * 0.4);
      const w = (luma - pivot) / Math.max(0.1, 1 - pivot);
      r = r * (1 - w * 0.35) + r * sr * (w * 0.35);
      g = g * (1 - w * 0.35) + g * sg * (w * 0.35);
      b = b * (1 - w * 0.35) + b * sb * (w * 0.35);
    } else if (luma <= pivot && (pro.splitShadowSat ?? 0) > 0) {
      const [sr, sg, sb] = hueToRgb(pro.splitShadowHue ?? 210, (pro.splitShadowSat ?? 0) * 0.4);
      const w = (pivot - luma) / Math.max(0.1, pivot);
      r = r * (1 - w * 0.35) + r * sr * (w * 0.35);
      g = g * (1 - w * 0.35) + g * sg * (w * 0.35);
      b = b * (1 - w * 0.35) + b * sb * (w * 0.35);
    }
  }

  // Matte fade / black lift
  const fade = pro?.fade ?? 0;
  if (fade > 0) {
    const lift = fade * 0.14;
    r = lift + r * (1 - lift);
    g = lift + g * (1 - lift);
    b = lift + b * (1 - lift);
  }

  return [clamp01(r), clamp01(g), clamp01(b)];
}

/** Exports the active ColorAdjustments + ProColorGrading as a standard 3D .CUBE LUT file string */
export function exportGradeToCubeLut(
  adj: ColorAdjustments,
  title = "VeloxCut Grade",
  gridSize = 17,
): string {
  const N = Math.max(5, Math.min(33, Math.round(gridSize)));
  const lines: string[] = [
    `# Created by VeloxCut AI Pro Color Engine`,
    `TITLE "${title.replace(/"/g, "'")}"`,
    `LUT_3D_SIZE ${N}`,
    `DOMAIN_MIN 0.0 0.0 0.0`,
    `DOMAIN_MAX 1.0 1.0 1.0`,
    "",
  ];
  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        const [or, og, ob] = evaluateColorGradePixel(r / (N - 1), g / (N - 1), b / (N - 1), adj);
        lines.push(`${or.toFixed(6)} ${og.toFixed(6)} ${ob.toFixed(6)}`);
      }
    }
  }
  return lines.join("\n");
}

/** Builds a CSS filter approximation including Pro Color Grading tweaks for instant 60fps canvas preview */
export function buildProCssFilter(adj: ColorAdjustments): string {
  const pro = adj.proGrading;
  const cst = CAMERA_LOG_CST_PRESETS.find((c) => c.id === pro?.cameraLog) ?? CAMERA_LOG_CST_PRESETS[0];
  const brightness = Math.max(0.25, Math.min(2.2, 1 + (adj.exposure ?? 0) * 0.45 + cst.brightOffset + (pro?.fade ?? 0) * 0.08));
  const contrast = Math.max(0.4, Math.min(2.4, (adj.contrast ?? 1) * cst.contrastMul * (1 + (pro?.clarity ?? 0) * 0.2 - (pro?.fade ?? 0) * 0.15)));
  const saturate = Math.max(0, Math.min(2.6, (adj.saturation ?? 1) * cst.satMul * (1 - (pro?.bleachBypass ?? 0) * 0.5) + (pro?.vibrance ?? 0) * 0.3));
  const hueRotate = (adj.tint ?? 0) * 18 + (pro?.splitHighlightHue ? (pro.splitHighlightHue - 180) * 0.03 : 0);
  const sepia = Math.max(0, Math.min(0.8, (adj.temperature ?? 0) > 0 ? adj.temperature * 0.24 : 0));
  return `brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) hue-rotate(${hueRotate.toFixed(1)}deg) sepia(${sepia.toFixed(3)})`;
}

export interface VideoScopesData {
  width: number;
  height: number;
  lumaHist: number[]; // 32 bins
  rHist: number[];
  gHist: number[];
  bHist: number[];
  waveformCols: Array<{ minLuma: number; avgLuma: number; maxLuma: number }>;
  paradeCols: Array<{ rAvg: number; gAvg: number; bAvg: number }>;
  vectorPoints: Array<{ x: number; y: number; r: number; g: number; b: number }>;
  clippedHighlightPct: number;
  crushedShadowPct: number;
}

/** Computes real Waveform, RGB Parade, Vectorscope, Histogram, and Zebra/Clip stats from RGBA pixels */
export function computeVideoScopes(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): VideoScopesData {
  const lumaHist = new Array<number>(32).fill(0);
  const rHist = new Array<number>(32).fill(0);
  const gHist = new Array<number>(32).fill(0);
  const bHist = new Array<number>(32).fill(0);

  const cols = 48;
  const colStep = Math.max(1, Math.floor(width / cols));
  const rowStep = Math.max(1, Math.floor(height / 36));
  const waveformCols: VideoScopesData["waveformCols"] = [];
  const paradeCols: VideoScopesData["paradeCols"] = [];
  const vectorPoints: VideoScopesData["vectorPoints"] = [];

  let totalSamples = 0;
  let clipped = 0;
  let crushed = 0;

  for (let c = 0; c < cols; c++) {
    const x = Math.min(width - 1, c * colStep);
    let minL = 1;
    let maxL = 0;
    let sumL = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;

    for (let y = 0; y < height; y += rowStep) {
      const idx = (y * width + x) * 4;
      const r = (rgba[idx] ?? 0) / 255;
      const g = (rgba[idx + 1] ?? 0) / 255;
      const b = (rgba[idx + 2] ?? 0) / 255;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      minL = Math.min(minL, luma);
      maxL = Math.max(maxL, luma);
      sumL += luma;
      sumR += r;
      sumG += g;
      sumB += b;
      count++;
      totalSamples++;
      if (luma >= 0.94) clipped++;
      if (luma <= 0.05) crushed++;

      const bin = Math.min(31, Math.max(0, Math.floor(luma * 31)));
      lumaHist[bin]++;
      rHist[Math.min(31, Math.floor(r * 31))]++;
      gHist[Math.min(31, Math.floor(g * 31))]++;
      bHist[Math.min(31, Math.floor(b * 31))]++;

      if (vectorPoints.length < 240) {
        const cb = -0.1687 * r - 0.3313 * g + 0.5 * b;
        const cr = 0.5 * r - 0.4187 * g - 0.0813 * b;
        vectorPoints.push({
          x: 0.5 + cb,
          y: 0.5 - cr,
          r: Math.round(r * 255),
          g: Math.round(g * 255),
          b: Math.round(b * 255),
        });
      }
    }

    const denom = Math.max(1, count);
    waveformCols.push({
      minLuma: count ? minL : 0,
      avgLuma: sumL / denom,
      maxLuma: count ? maxL : 0,
    });
    paradeCols.push({
      rAvg: sumR / denom,
      gAvg: sumG / denom,
      bAvg: sumB / denom,
    });
  }

  return {
    width,
    height,
    lumaHist,
    rHist,
    gHist,
    bHist,
    waveformCols,
    paradeCols,
    vectorPoints,
    clippedHighlightPct: totalSamples ? Number(((clipped / totalSamples) * 100).toFixed(1)) : 0,
    crushedShadowPct: totalSamples ? Number(((crushed / totalSamples) * 100).toFixed(1)) : 0,
  };
}

/** False Color IRE exposure palette mapper (0..255 luminance -> diagnostic RGB) */
export function mapLumaToFalseColorRgb(luma01: number): [number, number, number] {
  if (luma01 < 0.05) return [120, 40, 220]; // Crushed Purple
  if (luma01 < 0.2) return [30, 100, 240]; // Deep Shadow Blue
  if (luma01 < 0.42) return [35, 190, 190]; // Cyan Shadows
  if (luma01 < 0.56) return [40, 210, 90]; // Middle Grey Green (18%)
  if (luma01 < 0.72) return [240, 175, 190]; // Skin Tone IRE Pink
  if (luma01 < 0.9) return [245, 215, 50]; // High Key Yellow
  return [245, 45, 40]; // Clipped Overexposed Red
}
