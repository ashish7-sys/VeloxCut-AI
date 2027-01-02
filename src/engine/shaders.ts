/**
 * VeloxCut AI v3 — Pro WebGL GLSL Shader Definitions, Transitions & LUT Catalog
 */
import type { ColorAdjustments, EffectSpan, MaskConfig } from "../types/editor";

export interface ShaderParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface ShaderEffectDef {
  id: EffectSpan["shaderId"];
  name: string;
  category: "Popular" | "Phonk" | "Velocity" | "Glitch" | "Cinema" | "Neon" | "Retro";
  description: string;
  params: ShaderParamDef[];
}

export const VELOXCUT_SHADER_CATALOG: ShaderEffectDef[] = [
  {
    id: "velocity-impact",
    name: "Velocity Impact",
    category: "Velocity",
    description: "Zoom blur + damped shake + exposure punch + RGB split synced to beat.",
    params: [
      { key: "zoomBlur", label: "Zoom Blur", min: 0, max: 1, step: 0.01, defaultValue: 0.72 },
      { key: "shakeFreq", label: "Shake Freq", min: 5, max: 80, step: 1, defaultValue: 48, unit: "Hz" },
      { key: "shakeAmpX", label: "Shake X", min: 0, max: 0.06, step: 0.002, defaultValue: 0.016 },
      { key: "shakeAmpY", label: "Shake Y", min: 0, max: 0.06, step: 0.002, defaultValue: 0.014 },
      { key: "rotationTilt", label: "Tilt Angle", min: 0, max: 0.12, step: 0.005, defaultValue: 0.032 },
      { key: "exposureFlash", label: "Flash Punch", min: 0, max: 1, step: 0.01, defaultValue: 0.55 },
      { key: "rgbSplit", label: "RGB Split", min: 0, max: 0.04, step: 0.001, defaultValue: 0.012 },
    ],
  },
  {
    id: "cyber-glitch",
    name: "Cyber Glitch Tear",
    category: "Glitch",
    description: "Sync-torn slices with chromatic displacement and CRT scanlines.",
    params: [
      { key: "sliceDensity", label: "Slice Density", min: 6, max: 64, step: 1, defaultValue: 26 },
      { key: "tearOffset", label: "Tear Offset", min: 0, max: 0.35, step: 0.01, defaultValue: 0.16 },
      { key: "rgbSplit", label: "Chroma Split", min: 0, max: 0.06, step: 0.001, defaultValue: 0.025 },
      { key: "scanlines", label: "CRT Scanlines", min: 0, max: 1, step: 0.01, defaultValue: 0.45 },
      { key: "fpsStutter", label: "Glitch Rate", min: 4, max: 30, step: 1, defaultValue: 16, unit: "fps" },
    ],
  },
  {
    id: "bass-shockwave",
    name: "Bass Shockwave",
    category: "Phonk",
    description: "Expanding radial refraction ripple triggered on sub hits.",
    params: [
      { key: "ringWidth", label: "Ring Width", min: 0.03, max: 0.28, step: 0.01, defaultValue: 0.11 },
      { key: "refraction", label: "Lens Warp", min: 0, max: 0.28, step: 0.01, defaultValue: 0.13 },
      { key: "prismBoost", label: "Prism Glow", min: 0, max: 1.5, step: 0.05, defaultValue: 0.75 },
      { key: "speed", label: "Wave Speed", min: 0.4, max: 3.0, step: 0.1, defaultValue: 1.4 },
    ],
  },
  {
    id: "halation-35mm",
    name: "35mm Halation",
    category: "Cinema",
    description: "Red-orange highlight bleed with anamorphic flare and organic grain.",
    params: [
      { key: "threshold", label: "Threshold", min: 0.2, max: 0.95, step: 0.01, defaultValue: 0.58 },
      { key: "glowRadius", label: "Halo Spread", min: 0.005, max: 0.05, step: 0.002, defaultValue: 0.022 },
      { key: "warmth", label: "Red Halation", min: 0, max: 2, step: 0.05, defaultValue: 1.1 },
      { key: "flare", label: "Cyan Flare", min: 0, max: 2, step: 0.05, defaultValue: 0.9 },
      { key: "grain", label: "Film Grain", min: 0, max: 0.3, step: 0.01, defaultValue: 0.09 },
    ],
  },
  {
    id: "neon-prism",
    name: "Neon Warp Prism",
    category: "Neon",
    description: "Liquid swirl ripple with glowing chromatic prism edge cycle.",
    params: [
      { key: "swirlStrength", label: "Liquid Swirl", min: 0, max: 2, step: 0.05, defaultValue: 0.75 },
      { key: "waveRipple", label: "Wave Ripple", min: 0, max: 0.05, step: 0.002, defaultValue: 0.012 },
      { key: "edgeGlow", label: "Edge Neon", min: 0, max: 3, step: 0.05, defaultValue: 1.65 },
      { key: "colorSpeed", label: "Hue Cycle", min: 0, max: 6, step: 0.1, defaultValue: 2.5 },
    ],
  },
];

export interface TransitionPresetDef {
  effectId: string;
  name: string;
  category: "Popular" | "Zoom" | "Motion" | "Glitch" | "Light" | "Impact";
  defaultDurationSec: number;
}

export const PRO_TRANSITIONS_CATALOG: TransitionPresetDef[] = [
  { effectId: "pull-zoom-blur", name: "Pull-In Zoom Blur", category: "Zoom", defaultDurationSec: 0.32 },
  { effectId: "whip-pan", name: "Whip Pan", category: "Motion", defaultDurationSec: 0.28 },
  { effectId: "WhipSpin", name: "Whip Spin", category: "Motion", defaultDurationSec: 0.34 },
  { effectId: "CrossZoom", name: "Cross Zoom", category: "Zoom", defaultDurationSec: 0.32 },
  { effectId: "SimpleZoom", name: "Zoom Punch", category: "Popular", defaultDurationSec: 0.26 },
  { effectId: "GlitchBands", name: "Glitch Tear", category: "Glitch", defaultDurationSec: 0.24 },
  { effectId: "GlitchDisplace", name: "RGB Glitch", category: "Glitch", defaultDurationSec: 0.26 },
  { effectId: "flash-cut", name: "Flash Cut", category: "Impact", defaultDurationSec: 0.2 },
  { effectId: "FilmBurn", name: "Light Burn", category: "Light", defaultDurationSec: 0.42 },
  { effectId: "Shockwave", name: "Bass Shockwave", category: "Impact", defaultDurationSec: 0.36 },
  { effectId: "DirectionalWarp", name: "Warp Slide", category: "Motion", defaultDurationSec: 0.3 },
  { effectId: "BloomDissolve", name: "Bloom Fade", category: "Light", defaultDurationSec: 0.45 },
  { effectId: "ImpactFrames", name: "Impact Flash", category: "Popular", defaultDurationSec: 0.22 },
  { effectId: "ShakeCut", name: "Shake Cut", category: "Impact", defaultDurationSec: 0.25 },
  { effectId: "VhsTracking", name: "VHS Tear", category: "Glitch", defaultDurationSec: 0.32 },
];

export interface LutLookDef {
  id: string;
  name: string;
  category: "Popular" | "Phonk" | "Cinema" | "Anime" | "Retro" | "Clean";
  cssFilter: string;
  swatch: string;
}

export const LUT_LOOKS_CATALOG: LutLookDef[] = [
  { id: "none", name: "Original", category: "Clean", cssFilter: "none", swatch: "linear-gradient(135deg,#334155,#64748b)" },
  { id: "lut_phonk_dark_teal", name: "Phonk Dark Teal", category: "Phonk", cssFilter: "contrast(1.22) saturate(0.9) hue-rotate(-8deg) brightness(0.92)", swatch: "linear-gradient(135deg,#042f2e,#0f172a)" },
  { id: "lut_moody_cinema", name: "Moody Cinema", category: "Cinema", cssFilter: "contrast(1.16) saturate(0.82) brightness(0.94)", swatch: "linear-gradient(135deg,#1e293b,#475569)" },
  { id: "lut_anime_vibrant", name: "Anime Vibrant", category: "Anime", cssFilter: "contrast(1.14) saturate(1.38) brightness(1.04)", swatch: "linear-gradient(135deg,#ec4899,#f7d692)" },
  { id: "lut_vintage_35mm", name: "Vintage 35mm", category: "Retro", cssFilter: "sepia(0.24) contrast(1.06) saturate(0.88) brightness(1.02)", swatch: "linear-gradient(135deg,#78350f,#d6d3d1)" },
  { id: "lut_high_contrast_bw", name: "High-Contrast B&W", category: "Cinema", cssFilter: "grayscale(1) contrast(1.35)", swatch: "linear-gradient(135deg,#020617,#e2e8f0)" },
  { id: "lut_warm_golden_hour", name: "Golden Hour", category: "Popular", cssFilter: "sepia(0.18) saturate(1.2) brightness(1.04) contrast(1.08)", swatch: "linear-gradient(135deg,#e6be7a,#9a3412)" },
  { id: "lut_midnight_cobalt", name: "Midnight Cobalt", category: "Phonk", cssFilter: "contrast(1.2) saturate(1.05) hue-rotate(14deg) brightness(0.9)", swatch: "linear-gradient(135deg,#1e3a8a,#020617)" },
  { id: "lut_cyber_neon", name: "Cyber Neon", category: "Anime", cssFilter: "contrast(1.24) saturate(1.42) hue-rotate(-14deg)", swatch: "linear-gradient(135deg,#ff2814,#cf954c)" },
  { id: "lut_bleach_bypass", name: "Bleach Bypass", category: "Cinema", cssFilter: "contrast(1.32) saturate(0.55)", swatch: "linear-gradient(135deg,#1f2937,#9ca3af)" },
  { id: "lut_tokyo_drift", name: "Tokyo Drift", category: "Phonk", cssFilter: "contrast(1.25) saturate(1.18) hue-rotate(-6deg)", swatch: "linear-gradient(135deg,#0d9488,#e6be7a)" },
  { id: "lut_matte_editorial", name: "Matte Editorial", category: "Clean", cssFilter: "contrast(0.95) saturate(0.94) brightness(1.04)", swatch: "linear-gradient(135deg,#334155,#cbd5e1)" },
  { id: "lut_emerald_noir", name: "Emerald Noir", category: "Phonk", cssFilter: "contrast(1.22) saturate(0.88) hue-rotate(28deg) brightness(0.9)", swatch: "linear-gradient(135deg,#064e3b,#09090b)" },
  { id: "lut_sunset_velvet", name: "Sunset Velvet", category: "Popular", cssFilter: "contrast(1.1) saturate(1.15) sepia(0.14) hue-rotate(-10deg)", swatch: "linear-gradient(135deg,#f43f5e,#312e81)" },
];

export const DEFAULT_COLOR_ADJUSTMENTS: ColorAdjustments = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  highlights: 0,
  shadows: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  sharpen: 0,
  grain: 0,
  lutId: "none",
  lutIntensity: 1,
};

export const DEFAULT_MASK_CONFIG: MaskConfig = {
  shape: "none",
  centerX: 0.5,
  centerY: 0.5,
  scale: 0.85,
  rotationDeg: 0,
  feather: 0.12,
  invert: false,
};

export const EFFECT_CYCLE_DURATION_SEC: Record<EffectSpan["shaderId"], number> = {
  "velocity-impact": 1.6,
  "cyber-glitch": 1.2,
  "bass-shockwave": 1.4,
  "halation-35mm": 2.4,
  "neon-prism": 2.0,
};

export interface EffectLoopPhase {
  /** Total elapsed time inside the effect span (>= 0) */
  localTimeSec: number;
  /** Seamless looped time within a single effect cycle [0, cycleDurationSec) */
  loopTimeSec: number;
  /** Normalized loop phase [0, 1) */
  phase: number;
  /** Completed loop iteration index (0, 1, 2, ...) */
  loopIndex: number;
  /** Cycle period in seconds */
  cycleDurationSec: number;
}

/**
 * Seamless continuous modulo looping for stretched timeline effect spans.
 * E.g. a 2.0s cycle stretched to 5.0s loops continuously (2s + 2s + 1s).
 */
export function computeContinuousEffectPhase(
  playheadSec: number,
  spanStartSec: number,
  cycleDurationSec = 2.0,
): EffectLoopPhase {
  const safeCycle = Math.max(0.25, cycleDurationSec);
  const localTimeSec = Math.max(0, playheadSec - spanStartSec);
  const loopIndex = Math.floor(localTimeSec / safeCycle);
  const loopTimeSec = localTimeSec % safeCycle;
  return {
    localTimeSec,
    loopTimeSec,
    phase: loopTimeSec / safeCycle,
    loopIndex,
    cycleDurationSec: safeCycle,
  };
}

export function buildCssFilterFromAdjust(adj: ColorAdjustments): string {
  const parts: string[] = [];
  const lut = LUT_LOOKS_CATALOG.find((l) => l.id === adj.lutId);
  const lutWeight = Math.max(0, Math.min(1, adj.lutIntensity ?? 1));
  if (lut && lut.cssFilter !== "none" && lutWeight > 0.01) {
    if (lutWeight >= 0.98) {
      parts.push(lut.cssFilter);
    } else {
      // Scale numeric CSS filter functions smoothly by lutIntensity
      const scaled = lut.cssFilter.replace(
        /(contrast|saturate|brightness|sepia|grayscale)\(([\d.]+)\)/g,
        (_m, fn: string, valStr: string) => {
          const v = Number(valStr);
          const neutral = fn === "sepia" || fn === "grayscale" ? 0 : 1;
          return `${fn}(${(neutral + (v - neutral) * lutWeight).toFixed(2)})`;
        },
      );
      parts.push(scaled);
    }
  }
  const bright = Math.max(0.2, 1 + adj.exposure * 0.55 + adj.highlights * 0.12 + adj.shadows * 0.12);
  parts.push(`brightness(${bright.toFixed(2)})`);
  parts.push(`contrast(${Math.max(0.4, adj.contrast).toFixed(2)})`);
  parts.push(`saturate(${Math.max(0, adj.saturation).toFixed(2)})`);
  if (Math.abs(adj.temperature) > 0.02) {
    if (adj.temperature > 0) parts.push(`sepia(${(adj.temperature * 0.45).toFixed(2)})`);
    else parts.push(`hue-rotate(${Math.round(adj.temperature * 28)}deg)`);
  }
  if (Math.abs(adj.tint) > 0.02) {
    parts.push(`hue-rotate(${Math.round(adj.tint * 35)}deg)`);
  }
  return parts.join(" ");
}

export function buildMaskClipPath(mask: MaskConfig): string | undefined {
  if (!mask || mask.shape === "none") return undefined;
  const cx = Math.round(mask.centerX * 100);
  const cy = Math.round(mask.centerY * 100);
  const r = Math.max(8, Math.round(mask.scale * 48));
  if (mask.shape === "circle") return `circle(${r}% at ${cx}% ${cy}%)`;
  if (mask.shape === "rectangle") {
    const hw = Math.round(mask.scale * 42);
    const hh = Math.round(mask.scale * 34);
    return `inset(${Math.max(0, cy - hh)}% ${Math.max(0, 100 - (cx + hw))}% ${Math.max(0, 100 - (cy + hh))}% ${Math.max(0, cx - hw)}% round 10px)`;
  }
  if (mask.shape === "split") {
    return mask.invert ? `inset(${cy}% 0% 0% 0%)` : `inset(0% 0% ${100 - cy}% 0%)`;
  }
  if (mask.shape === "mirror") {
    return `inset(0% ${Math.max(4, Math.round((1 - mask.scale) * 35))}% 0% ${Math.max(4, Math.round((1 - mask.scale) * 35))}%)`;
  }
  if (mask.shape === "star") {
    return `polygon(50% 5%, 61% 35%, 95% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 5% 35%, 39% 35%)`;
  }
  return undefined;
}
