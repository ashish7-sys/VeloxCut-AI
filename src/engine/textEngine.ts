/**
 * VeloxCut AI — Complete CapCut Text Engine
 * Provides 14 built-in/web font presets (including Devanagari/Hindi-clean Noto Sans),
 * full Style configuration helpers (stroke, shadow, background box, spacing, alignment),
 * and frame-accurate IN / OUT / LOOP text animations shared identically across
 * PreviewStage and localVideoExporter.ts.
 */
import type { TextOverlay } from "../types/editor";

export interface TextFontPreset {
  id: string;
  label: string;
  family: string;
  cssStack: string;
  sample: string;
  defaultWeight: number;
  defaultItalic?: boolean;
}

export const CAPCUT_TEXT_FONTS: TextFontPreset[] = [
  {
    id: "modern-sans",
    label: "Modern Sans",
    family: "Plus Jakarta Sans",
    cssStack: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    sample: "Velox",
    defaultWeight: 800,
  },
  {
    id: "bold-impact",
    label: "Bold Impact",
    family: "Bebas Neue",
    cssStack: '"Bebas Neue", Impact, "Arial Narrow", sans-serif',
    sample: "IMPACT",
    defaultWeight: 400,
  },
  {
    id: "cinematic-serif",
    label: "Cinematic Serif",
    family: "Playfair Display",
    cssStack: '"Playfair Display", Georgia, "Times New Roman", serif',
    sample: "Cinema",
    defaultWeight: 700,
  },
  {
    id: "neon-tech",
    label: "Neon Tech",
    family: "Orbitron",
    cssStack: '"Orbitron", "Space Grotesk", monospace',
    sample: "CYBER",
    defaultWeight: 700,
  },
  {
    id: "handwritten",
    label: "Handwritten",
    family: "Caveat",
    cssStack: '"Caveat", "Brush Script MT", cursive',
    sample: "Story",
    defaultWeight: 700,
  },
  {
    id: "monospace",
    label: "Monospace",
    family: "JetBrains Mono",
    cssStack: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
    sample: "01:24",
    defaultWeight: 700,
  },
  {
    id: "italic-display",
    label: "Italic Display",
    family: "Playfair Display",
    cssStack: '"Playfair Display", Georgia, serif',
    sample: "Vogue",
    defaultWeight: 800,
    defaultItalic: true,
  },
  {
    id: "devanagari-hindi",
    label: "Hindi / Noto",
    family: "Noto Sans Devanagari",
    cssStack: '"Noto Sans Devanagari", "Plus Jakarta Sans", system-ui, sans-serif',
    sample: "नमस्ते",
    defaultWeight: 700,
  },
  {
    id: "street-condensed",
    label: "Street Heavy",
    family: "Oswald",
    cssStack: '"Oswald", "Arial Narrow", sans-serif',
    sample: "DRIFT",
    defaultWeight: 700,
  },
  {
    id: "retro-script",
    label: "Retro Script",
    family: "Pacifico",
    cssStack: '"Pacifico", "Brush Script MT", cursive',
    sample: "Glow",
    defaultWeight: 400,
  },
  {
    id: "space-grotesk",
    label: "Future Geo",
    family: "Space Grotesk",
    cssStack: '"Space Grotesk", "Inter", sans-serif',
    sample: "PULSE",
    defaultWeight: 700,
  },
  {
    id: "heavy-title",
    label: "Montserrat",
    family: "Montserrat",
    cssStack: '"Montserrat", system-ui, sans-serif',
    sample: "BOLD",
    defaultWeight: 900,
  },
  {
    id: "clean-ui",
    label: "Clean UI",
    family: "Inter",
    cssStack: '"Inter", system-ui, -apple-system, sans-serif',
    sample: "Clean",
    defaultWeight: 700,
  },
  {
    id: "editorial-dm",
    label: "Editorial",
    family: "DM Sans",
    cssStack: '"DM Sans", system-ui, sans-serif',
    sample: "Frame",
    defaultWeight: 700,
  },
];

export const TEXT_ANIM_IN = [
  "None",
  "Fade In",
  "Pop Bounce",
  "Typewriter",
  "Slide Up",
  "Zoom In",
  "Glitch In",
  "Throw In",
] as const;

export const TEXT_ANIM_OUT = [
  "None",
  "Fade Out",
  "Zoom Out",
  "Slide Down",
  "Shrink Out",
] as const;

export const TEXT_ANIM_LOOP = [
  "None",
  "Wave",
  "Pulse",
  "Shake",
  "Neon Flicker",
  "Floating",
] as const;

export const TEXT_COLOR_SWATCHES = [
  "#ffffff",
  "#e6be7a",
  "#ffb347",
  "#ff5e3a",
  "#ff2e63",
  "#22d3ee",
  "#34d399",
  "#a78bfa",
  "#fde047",
  "#050406",
];

export function resolveFontCssStack(fontFamily?: string): string {
  if (!fontFamily) return CAPCUT_TEXT_FONTS[0].cssStack;
  const preset = CAPCUT_TEXT_FONTS.find(
    (f) => f.family.toLowerCase() === fontFamily.toLowerCase() || f.id === fontFamily,
  );
  return preset ? preset.cssStack : `"${fontFamily}", system-ui, sans-serif`;
}

export function hexToRgba(hex: string | undefined, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const raw = (hex || "#050406").trim().replace(/^#/, "");
  let r = 5;
  let g = 4;
  let b = 6;
  if (raw.length === 3) {
    r = parseInt(raw[0] + raw[0], 16) || 0;
    g = parseInt(raw[1] + raw[1], 16) || 0;
    b = parseInt(raw[2] + raw[2], 16) || 0;
  } else if (raw.length >= 6) {
    r = parseInt(raw.slice(0, 2), 16) || 0;
    g = parseInt(raw.slice(2, 4), 16) || 0;
    b = parseInt(raw.slice(4, 6), 16) || 0;
  }
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha.toFixed(3)})`;
}

export const TEXT_ANIM_PREVIEW_CLASS: Record<string, string> = {
  None: "",
  "Fade In": "vx-anim-prev-fade-in",
  "Pop Bounce": "vx-anim-prev-pop-bounce",
  Typewriter: "vx-anim-prev-typewriter",
  "Slide Up": "vx-anim-prev-slide-up",
  "Zoom In": "vx-anim-prev-zoom-in",
  "Glitch In": "vx-anim-prev-glitch-in",
  "Throw In": "vx-anim-prev-throw-in",
  "Fade Out": "vx-anim-prev-fade-out",
  "Zoom Out": "vx-anim-prev-zoom-out",
  "Slide Down": "vx-anim-prev-slide-down",
  "Shrink Out": "vx-anim-prev-shrink-out",
  Wave: "vx-anim-prev-wave",
  Pulse: "vx-anim-prev-pulse",
  Shake: "vx-anim-prev-shake",
  "Neon Flicker": "vx-anim-prev-neon-flicker",
  Floating: "vx-anim-prev-floating",
};

export function resolveTextPresetKind(txt?: Partial<TextOverlay> | null): "2d" | "3d" | "caption" {
  if (!txt) return "3d";
  if (txt.textPresetKind) return txt.textPresetKind;
  if (txt.mode && txt.mode !== "2d-caption") return "3d";
  if ((txt.bgOpacity ?? 0) >= 0.45 && (txt.y ?? 0.5) >= 0.65) return "caption";
  return "2d";
}

export function buildTextModePresetPatch(
  kind: "2d" | "3d" | "caption",
): Partial<TextOverlay> {
  if (kind === "3d") {
    return {
      textPresetKind: "3d",
      mode: "blender-3d-metallic",
      y: 0.36,
      fontFamily: "Montserrat",
      fontWeight: 900,
      colorHex: "#f7d692",
      depth3D: 8,
      perspectiveTiltX: 14,
      perspectiveTiltY: -10,
      strokeColor: "#3b230a",
      strokeWidth: 0.5,
      shadowColor: "rgba(0,0,0,0.92)",
      shadowBlur: 14,
      shadowOffsetX: 2,
      shadowOffsetY: 6,
      bgOpacity: 0,
      glowStrength: 0.72,
      letterSpacing: 1.5,
      lineHeight: 1.08,
      captionStyle: undefined,
    };
  }
  if (kind === "caption") {
    return {
      textPresetKind: "caption",
      mode: "2d-caption",
      y: 0.79,
      fontFamily: "Plus Jakarta Sans",
      fontWeight: 800,
      colorHex: "#ffffff",
      depth3D: 0,
      perspectiveTiltX: 0,
      perspectiveTiltY: 0,
      strokeColor: "#050406",
      strokeWidth: 0,
      shadowColor: "rgba(0,0,0,0.55)",
      shadowBlur: 4,
      shadowOffsetX: 0,
      shadowOffsetY: 1,
      bgColor: "#050406",
      bgOpacity: 0.84,
      bgRadius: 12,
      glowStrength: 0,
      letterSpacing: 0,
      lineHeight: 1.25,
      captionStyle: "word-highlight",
      captionHighlightColor: "#fde047",
    };
  }
  return {
    textPresetKind: "2d",
    mode: "2d-caption",
    y: 0.44,
    fontFamily: "Plus Jakarta Sans",
    fontWeight: 700,
    colorHex: "#ffffff",
    depth3D: 0,
    perspectiveTiltX: 0,
    perspectiveTiltY: 0,
    strokeColor: "#050406",
    strokeWidth: 0.5,
    shadowColor: "rgba(0,0,0,0.8)",
    shadowBlur: 8,
    shadowOffsetX: 0,
    shadowOffsetY: 2,
    bgOpacity: 0,
    bgRadius: 8,
    glowStrength: 0.1,
    letterSpacing: 0,
    lineHeight: 1.15,
    captionStyle: undefined,
  };
}

export function getActiveCaptionWordIndex(
  text: string,
  localTimeSec: number,
  durationSec: number,
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return 0;
  const dur = Math.max(0.2, durationSec);
  const progress = Math.max(0, Math.min(0.999, localTimeSec / dur));
  return Math.min(words.length - 1, Math.floor(progress * words.length));
}

export function build3DExtrusionTextShadow(txt: Partial<TextOverlay>): string {
  const depth = Math.max(0, Math.min(18, Math.round(txt.depth3D ?? 8)));
  if (depth <= 0) return "";
  const isNeon = txt.mode === "blender-3d-neon";
  const layers: string[] = [];
  for (let i = 1; i <= depth; i++) {
    const shade = i <= Math.ceil(depth * 0.45)
      ? isNeon ? "#0f4c5c" : "#7c4a12"
      : isNeon ? "#0a1f2d" : "#2d1806";
    const ox = Math.round(i * 0.45);
    const oy = i;
    layers.push(`${ox}px ${oy}px 0px ${shade}`);
  }
  layers.push(`0px ${depth + 4}px ${Math.max(8, depth * 2)}px rgba(0,0,0,0.88)`);
  return layers.join(", ");
}

export function buildTextCssShadow(txt: TextOverlay): string {
  const parts: string[] = [];
  const kind = resolveTextPresetKind(txt);
  if (kind === "3d") {
    const ext = build3DExtrusionTextShadow(txt);
    if (ext) parts.push(ext);
  }
  const blur = txt.shadowBlur ?? (kind === "3d" ? 12 : 6);
  const ox = txt.shadowOffsetX ?? 0;
  const oy = txt.shadowOffsetY ?? 2;
  const sColor = txt.shadowColor || "rgba(0,0,0,0.85)";
  if (blur > 0 || ox !== 0 || oy !== 0) {
    parts.push(`${ox}px ${oy}px ${blur}px ${sColor}`);
  }
  if ((txt.glowStrength ?? 0) > 0.05) {
    const glowPx = Math.round(txt.glowStrength * (kind === "3d" ? 24 : 14));
    parts.push(`0 0 ${glowPx}px ${txt.colorHex || "#e6be7a"}`);
  }
  return parts.length > 0 ? parts.join(", ") : "none";
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeOutBack(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export interface TextAnimationEval {
  visibleText: string;
  txPx: number;
  tyPx: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
  glitchShiftX: number;
  waveOffsetSeed?: number;
}

/**
 * Pure frame-accurate evaluator for CapCut Text IN, OUT, and LOOP animations.
 * Shared identically by PreviewStage and localVideoExporter.ts.
 */
export function evaluateTextAnimationState(
  txt: TextOverlay,
  localTimeSec: number,
  totalDurationSec: number,
): TextAnimationEval {
  const dur = Math.max(0.2, totalDurationSec);
  const t = Math.max(0, Math.min(dur, localTimeSec));
  const inDur = Math.max(0.15, Math.min(dur * 0.65, txt.animInDurationSec ?? 0.55));
  const outDur = Math.max(0.15, Math.min(dur * 0.65, txt.animOutDurationSec ?? 0.45));
  const loopDur = Math.max(0.3, txt.animLoopDurationSec ?? 1.2);

  let visibleText = txt.content || "";
  let txPx = 0;
  let tyPx = 0;
  let scale = 1;
  let rotationDeg = 0;
  let opacity = 1;
  let glitchShiftX = 0;

  // --- IN ANIMATION ---
  const animIn = txt.animationIn || "None";
  if (animIn !== "None" && t < inDur) {
    const p = t / inDur;
    const e = easeOutCubic(p);
    switch (animIn) {
      case "Fade In":
        opacity *= e;
        break;
      case "Pop Bounce":
      case "Pop Zoom":
        scale *= Math.max(0.05, easeOutBack(p));
        opacity *= Math.min(1, p * 2.5);
        break;
      case "Typewriter": {
        const chars = Math.max(1, Math.ceil(p * visibleText.length));
        visibleText = visibleText.slice(0, chars);
        break;
      }
      case "Slide Up":
        tyPx += (1 - e) * 44;
        opacity *= e;
        break;
      case "Zoom In":
        scale *= 0.3 + e * 0.7;
        opacity *= Math.min(1, p * 2.0);
        break;
      case "Glitch In":
        glitchShiftX = Math.sin(p * 48) * (1 - p) * 14;
        txPx += Math.cos(p * 32) * (1 - p) * 6;
        opacity *= p < 0.12 ? 0.3 : p < 0.25 ? 0.95 : p < 0.36 ? 0.45 : 1;
        break;
      case "Throw In":
        txPx += -(1 - e) * 120;
        rotationDeg += -(1 - e) * 22;
        scale *= 0.8 + e * 0.2;
        opacity *= Math.min(1, p * 2.2);
        break;
      default:
        break;
    }
  }

  // --- OUT ANIMATION ---
  const animOut = txt.animationOut || "None";
  const timeRemaining = dur - t;
  if (animOut !== "None" && timeRemaining < outDur) {
    const p = 1 - Math.max(0, timeRemaining) / outDur; // 0 -> 1 exiting
    const e = easeOutCubic(p);
    switch (animOut) {
      case "Fade Out":
        opacity *= 1 - e;
        break;
      case "Zoom Out":
        scale *= 1 + e * 0.75;
        opacity *= 1 - e;
        break;
      case "Slide Down":
        tyPx += e * 48;
        opacity *= 1 - e;
        break;
      case "Shrink Out":
        scale *= Math.max(0.05, 1 - e * 0.9);
        opacity *= 1 - e;
        break;
      default:
        break;
    }
  }

  // --- LOOP ANIMATION ---
  const animLoop = txt.animationLoop || "None";
  if (animLoop !== "None") {
    const phase = (t % loopDur) / loopDur;
    const rad = phase * Math.PI * 2;
    switch (animLoop) {
      case "Wave":
        tyPx += Math.sin(rad) * 7;
        rotationDeg += Math.cos(rad) * 3.5;
        break;
      case "Pulse":
        scale *= 1 + Math.sin(rad) * 0.08;
        break;
      case "Shake":
        txPx += Math.sin(rad * 6) * 3.5;
        tyPx += Math.cos(rad * 5) * 2.2;
        rotationDeg += Math.sin(rad * 4) * 1.4;
        break;
      case "Neon Flicker": {
        const flicker = Math.sin(t * 28) * Math.cos(t * 17);
        opacity *= flicker < -0.58 ? 0.35 : 1;
        break;
      }
      case "Floating":
        tyPx += Math.sin(rad) * 9;
        txPx += Math.sin(rad * 0.5) * 4;
        break;
      default:
        break;
    }
  }

  return {
    visibleText,
    txPx,
    tyPx,
    scale,
    rotationDeg,
    opacity: Math.max(0, Math.min(1, opacity)),
    glitchShiftX,
  };
}
