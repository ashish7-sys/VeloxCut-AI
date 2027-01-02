export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5";

export type EasingType =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "montage"
  | "hero"
  | "bullet";

export interface Keyframe {
  id: string;
  timeMs: number; // relative to clip start
  x: number; // -1 to 1 normalized offset
  y: number; // -1 to 1 normalized offset
  scale: number; // 1.0 = 100%
  rotation: number; // degrees
  opacity: number; // 0 to 1
  easing: EasingType;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  keyColor: [number, number, number]; // Normalized RGB [0..1] e.g. [0, 1, 0] for green
  intensity: number; // 0 to 1
  shadow: number; // 0 to 1 (edge softness / spill suppression)
}

export interface BlurConfig {
  type: "none" | "gaussian" | "zoom" | "motion";
  strength: number; // 0 to 1
  angle: number; // degrees (for motion blur)
}

export interface ColorGradingConfig {
  brightness: number; // -1 to 1
  contrast: number; // -1 to 1
  saturation: number; // -1 to 1
  exposure: number; // -1 to 1
  sharpen: number; // 0 to 1
  vignette: number; // 0 to 1
  grain: number; // 0 to 1
  temperature: number; // -1 to 1
  lutId?: string; // Custom VeloxCut LUT
}

export interface EffectParams {
  intensity: number;
  speed: number;
  zoomBlur: number;
  shakeFreq: number;
  rgbSplit: number;
  flashPunch: number;
}

export interface EffectItem {
  id: string;
  name: string;
  category: "Trending" | "Velocity" | "Glitch" | "Phonk" | "Cinema" | "Blur";
  shaderId: number;
  defaultParams: EffectParams;
  isDownloaded: boolean; // True when cached in IndexedDB for offline use
  sizeKb: number;
}

export interface TransitionItem {
  id: string;
  name: string;
  category: "Basic" | "Camera" | "Glitch" | "Light";
  durationMs: number;
  shaderId: number;
  isDownloaded: boolean;
}

export interface TimelineClip {
  id: string;
  name: string;
  type: "video" | "image";
  src: string;
  thumbnailUrl?: string;
  startMs: number;
  durationMs: number;
  trimStartMs: number;
  trimEndMs: number;
  muted: boolean;
  volume: number; // 0 to 2
  speed: number; // 0.1 to 10
  keyframes: Keyframe[];
  activeEffectId: string | null;
  effectParams: EffectParams;
  transitionOutId: string | null;
  chromaKey: ChromaKeyConfig;
  blur: BlurConfig;
  colorGrading: ColorGradingConfig;
}

export interface AudioTrack {
  id: string;
  name: string;
  src: string;
  startMs: number;
  durationMs: number;
  volume: number;
  beatMarkersMs: number[]; // Yellow CapCut beat dots
}

export type ActiveSheetType =
  | "none"
  | "effects"
  | "transitions"
  | "filters"
  | "adjust"
  | "chromaKey"
  | "blur"
  | "speed"
  | "ratio"
  | "audio";

export interface ProjectSummary {
  id: string;
  name: string;
  thumbnailUrl: string;
  durationMs: number;
  sizeMb: number;
  updatedAt: string;
  aspectRatio: AspectRatio;
}
