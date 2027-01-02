/**
 * VeloxCut AI — Pure Caption Splitting, Style Presets & Batch Caption Operations
 * 100% Free & Unlocked (zero Pro locks).
 */
import type { TextOverlay } from "../types/editor";

export interface CaptionStylePreset {
  id: string;
  name: string;
  colorHex: string;
  highlightColor: string;
  bgColor: string;
  bgOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  fontFamily: string;
  captionStyle: "pill" | "underline" | "word-highlight";
}

export const FREE_CAPTION_PRESETS: CaptionStylePreset[] = [
  {
    id: "cap_velox_gold",
    name: "Velox Gold",
    colorHex: "#fff8de",
    highlightColor: "#e6be7a",
    bgColor: "#0c090a",
    bgOpacity: 0.78,
    strokeColor: "#050406",
    strokeWidth: 2,
    fontFamily: "Montserrat",
    captionStyle: "word-highlight",
  },
  {
    id: "cap_ember_pop",
    name: "Ember Pop",
    colorHex: "#ffffff",
    highlightColor: "#ff7a36",
    bgColor: "#140908",
    bgOpacity: 0.85,
    strokeColor: "#000000",
    strokeWidth: 3,
    fontFamily: "Anton",
    captionStyle: "pill",
  },
  {
    id: "cap_crimson_reel",
    name: "Crimson Reel",
    colorHex: "#ffffff",
    highlightColor: "#ff2814",
    bgColor: "#050406",
    bgOpacity: 0.68,
    strokeColor: "#050406",
    strokeWidth: 2,
    fontFamily: "Oswald",
    captionStyle: "underline",
  },
  {
    id: "cap_clean_minimal",
    name: "Clean Minimal",
    colorHex: "#f5f5f4",
    highlightColor: "#fde68a",
    bgColor: "#000000",
    bgOpacity: 0.55,
    strokeColor: "#000000",
    strokeWidth: 1,
    fontFamily: "Inter",
    captionStyle: "pill",
  },
  {
    id: "cap_cinema_amber",
    name: "Cinema Amber",
    colorHex: "#fef3c7",
    highlightColor: "#fb923c",
    bgColor: "#0c090a",
    bgOpacity: 0.42,
    strokeColor: "#050406",
    strokeWidth: 2,
    fontFamily: "Playfair Display",
    captionStyle: "underline",
  },
  {
    id: "cap_neon_glow",
    name: "Solar Glow",
    colorHex: "#fff7ed",
    highlightColor: "#ff5e3a",
    bgColor: "#0a0709",
    bgOpacity: 0.72,
    strokeColor: "#ff2e63",
    strokeWidth: 2,
    fontFamily: "Bebas Neue",
    captionStyle: "word-highlight",
  },
];

const FILLER_REGEX = /\b(um+|uh+|er+|ah+|like|you know|basically|actually|sort of|kind of)\b/gi;

export function stripFillerWords(text: string): string {
  return text
    .replace(FILLER_REGEX, "")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/,\s*,+/g, ",")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/^,\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function splitScriptIntoCaptionLines(
  script: string,
  options?: { removeFillers?: boolean; maxWordsPerLine?: number },
): string[] {
  const maxWords = Math.max(3, options?.maxWordsPerLine ?? 9);
  const rawLines = script
    .split(/\r?\n/)
    .map((line) => (options?.removeFillers ? stripFillerWords(line) : line.trim()))
    .filter(Boolean);

  const output: string[] = [];
  for (const line of rawLines) {
    const words = line.split(/\s+/);
    if (words.length <= maxWords) {
      output.push(line);
      continue;
    }
    for (let i = 0; i < words.length; i += maxWords) {
      output.push(words.slice(i, i + maxWords).join(" "));
    }
  }
  return output;
}

export function buildCaptionOverlaysFromLines(params: {
  lines: string[];
  startSec: number;
  totalDurationSec: number;
  preset: CaptionStylePreset;
  bilingual?: boolean;
  secondaryLines?: string[];
}): TextOverlay[] {
  const { lines, startSec, totalDurationSec, preset, bilingual, secondaryLines } = params;
  if (lines.length === 0) return [];
  const usableDur = Math.max(lines.length * 1.1, totalDurationSec);
  const segDur = usableDur / lines.length;

  return lines.map((line, i) => {
    const sub = bilingual && secondaryLines?.[i] ? `\n${secondaryLines[i]}` : "";
    const segStart = Number((startSec + i * segDur).toFixed(2));
    const segEnd = Number((startSec + (i + 1) * segDur).toFixed(2));
    return {
      id: `cap_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      content: `${line}${sub}`,
      startSec: segStart,
      endSec: Math.max(segStart + 0.5, segEnd),
      mode: "2d-caption",
      depthMaskedBehindSubject: false,
      x: 0,
      y: 0.34,
      scale: 0.92,
      rotationDeg: 0,
      fontFamily: preset.fontFamily,
      fontWeight: 800,
      align: "center",
      colorHex: preset.colorHex,
      strokeColor: preset.strokeColor,
      strokeWidth: preset.strokeWidth,
      bgColor: preset.bgColor,
      bgOpacity: preset.bgOpacity,
      bgRadius: 12,
      glowStrength: 0.2,
      textPresetKind: "caption",
      captionHighlightColor: preset.highlightColor,
      captionStyle: preset.captionStyle,
      animationIn: "Pop",
      animInDurationSec: 0.25,
      keyframes: {},
    };
  });
}

export function batchDeleteTextOverlays(
  track: TextOverlay[],
  selectedIds: Set<string>,
): TextOverlay[] {
  return track.filter((t) => !selectedIds.has(t.id));
}

export function formatCaptionTimestamp(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}.${tenths}`;
}
