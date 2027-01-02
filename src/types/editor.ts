/**
 * VeloxCut AI v3 — Canonical Editor Blueprint Schema (Manual Editor + AI Edit Handoff)
 */
export type EditorAspectRatio = "9:16" | "16:9" | "1:1" | "4:5";
export type FrameRate = 24 | 30 | 60;
export type ProFrameRate = 23.976 | 24 | 25 | 30 | 50 | 60 | 120;
export type WorkingColorSpace = "rec709" | "display-p3" | "rec2020" | "hdr10-hlg";
export type BlendMode =
  | "normal"
  | "screen"
  | "add"
  | "multiply"
  | "overlay"
  | "lighten"
  | "darken"
  | "color-dodge"
  | "color-burn"
  | "hard-light"
  | "soft-light"
  | "difference"
  | "exclusion"
  | "hue"
  | "saturation"
  | "color"
  | "luminosity"
  | "plus-lighter"
  | "lighter";
export type MaskShape = "none" | "split" | "filmstrip" | "circle" | "rectangle" | "star" | "mirror" | "polygon" | "heart" | "bezier";
export type EasingPresetId =
  | "linear"
  | "ease-in"
  | "ease-out"
  | "ease-in-out"
  | "out-expo"
  | "beat-bounce"
  | "hero-snap"
  | "spring"
  | "custom";

export interface CubicBezierCurve {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface KeyframePoint {
  id: string;
  /** Time in seconds relative to clip/span start (frame-rate independent) */
  timeSec: number;
  value: number;
  easingToNext: EasingPresetId;
  customBezier?: CubicBezierCurve;
  interpolationMode?: "linear" | "hold" | "bezier";
  loopMode?: "none" | "cycle" | "pingpong" | "offset";
}

export type KeyframeTrackMap = Partial<Record<string, KeyframePoint[]>>;

export interface MaskConfig {
  shape: MaskShape;
  centerX: number; // 0..1
  centerY: number; // 0..1
  scale: number; // 0.05..2.0
  rotationDeg: number;
  feather: number; // 0..1
  invert: boolean;
  expansion?: number; // -0.5..0.5
  opacity?: number; // 0..1
  bezierPoints?: Array<{ x: number; y: number }>;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  hexColor: string;
  intensity: number; // 0..1
  smoothness: number; // 0..1
  spillSuppress: number; // 0..1
  lumaKeyMode?: "off" | "dark" | "bright";
  lumaThreshold?: number;
}

export interface SpeedCurvePoint {
  progress: number; // 0..1 along clip
  speed: number; // 0.1..8.0
}

export interface ColorWheelValues {
  hue: number; // 0..360
  sat: number; // 0..1
  luma: number; // -1..1
}

export interface ProColorGrading {
  clarity?: number; // -1..1
  dehaze?: number; // -1..1
  fade?: number; // 0..1
  vibrance?: number; // -1..1
  whites?: number; // -1..1
  blacks?: number; // -1..1
  lift?: ColorWheelValues;
  gamma?: ColorWheelValues;
  gain?: ColorWheelValues;
  offset?: ColorWheelValues;
  splitHighlightHue?: number;
  splitHighlightSat?: number;
  splitShadowHue?: number;
  splitShadowSat?: number;
  splitBalance?: number;
  cameraLog?: "none" | "slog3" | "clog" | "vlog" | "dlog" | "apple-log" | "logc";
  halation?: number; // 0..1
  bloom?: number; // 0..1
  bleachBypass?: number; // 0..1
  hslBands?: Record<string, { hue: number; sat: number; lum: number }>;
  rgbCurves?: {
    master: Array<{ x: number; y: number }>;
    r: Array<{ x: number; y: number }>;
    g: Array<{ x: number; y: number }>;
    b: Array<{ x: number; y: number }>;
  };
}

export interface ColorAdjustments {
  exposure: number; // -1..1 (0 neutral)
  contrast: number; // 0.5..1.8 (1 neutral)
  saturation: number; // 0..2 (1 neutral)
  highlights: number; // -1..1
  shadows: number; // -1..1
  temperature: number; // -1..1
  tint: number; // -1..1
  vignette: number; // 0..1
  sharpen: number; // 0..1
  grain: number; // 0..1
  lutId?: string;
  lutIntensity?: number; // 0..1
  proGrading?: ProColorGrading;
}

export interface TransitionInstance {
  id: string;
  effectId: string;
  name: string;
  category?: string;
  durationSec: number; // 0.1..1.5
  params: Record<string, number>;
  audioCrossfade?: boolean;
  timingMode?: "overlap" | "stretch";
  soundSyncedSfxId?: BuiltinSfxId;
}

export interface CropRect {
  x: number; // 0..1 normalized left edge
  y: number; // 0..1 normalized top edge
  width: number; // 0.05..1 normalized width
  height: number; // 0.05..1 normalized height
}

export interface ProClipEffectNode {
  id: string;
  presetId: string;
  name: string;
  category: string;
  enabled: boolean;
  solo?: boolean;
  intensity: number; // 0..1
  params: Record<string, number>;
  customGlsl?: string;
}

export interface VideoClip {
  id: string;
  /** Permanent IndexedDB key in VeloxCutMediaBlobDB for reload-safe playback & export */
  mediaId?: string;
  s3Key: string;
  previewUrl: string;
  thumbnailUrl?: string;
  thumbnails?: string[];
  mediaType: "video" | "image";
  label: string;
  sourceDurationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  timelineStartSec: number;
  speed: number;
  speedCurve?: SpeedCurvePoint[];
  reversed: boolean;
  frozen: boolean;
  volume: number; // 0..2
  muted: boolean;
  blendMode: BlendMode;
  opacity: number; // 0..1
  animationIn?: string;
  animationOut?: string;
  animationCombo?: string;
  animInDurationSec?: number;
  animOutDurationSec?: number;
  animComboDurationSec?: number;
  transform: {
    x: number;
    y: number;
    scale: number;
    scaleY?: number;
    positionZ?: number;
    rotationDeg: number;
    rotX?: number;
    rotY?: number;
    anchorX?: number;
    anchorY?: number;
    flipX: boolean;
    flipY: boolean;
  };
  /** Normalized source crop bounds (0..1); defaults to full frame when undefined */
  crop?: CropRect;
  mask: MaskConfig;
  chromaKey: ChromaKeyConfig;
  adjustments: ColorAdjustments;
  keyframes: KeyframeTrackMap;
  /** Transition applied on the cut AFTER this clip */
  transitionOut?: TransitionInstance;
  /** Pro NLE & Compositing optional extensions */
  disabled?: boolean;
  locked?: boolean;
  hidden?: boolean;
  solo?: boolean;
  labelColor?: string;
  linkedAudioId?: string;
  parentId?: string;
  compoundChildren?: VideoClip[];
  frameSampling?: "nearest" | "blend" | "optical-flow" | "rife-ai";
  motionBlurShutterDeg?: number;
  posterizeFps?: number;
  boomerangLoop?: boolean;
  effectStack?: ProClipEffectNode[];
  expressions?: Record<string, string>;
  clipMarkers?: Array<{ id: string; timeSec: number; label: string; color?: string }>;
}

export interface EffectSpan {
  id: string;
  shaderId:
    | "velocity-impact"
    | "cyber-glitch"
    | "bass-shockwave"
    | "halation-35mm"
    | "neon-prism";
  name: string;
  startSec: number;
  endSec: number;
  params: Record<string, number>;
  keyframes: KeyframeTrackMap;
  enabled?: boolean;
  proEffectId?: string;
  customGlsl?: string;
}

export interface TextOverlay {
  id: string;
  content: string;
  startSec: number;
  endSec: number;
  mode: "2d-caption" | "blender-3d-metallic" | "blender-3d-neon" | "blender-3d-glass";
  depthMaskedBehindSubject: boolean;
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  fontFamily: string;
  fontWeight?: number;
  italic?: boolean;
  align?: "left" | "center" | "right";
  letterSpacing?: number;
  lineHeight?: number;
  colorHex: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  bgColor?: string;
  bgOpacity?: number;
  bgRadius?: number;
  glowStrength: number;
  animationIn?: string;
  animationOut?: string;
  animationLoop?: string;
  animInDurationSec?: number;
  animOutDurationSec?: number;
  animLoopDurationSec?: number;
  textPresetKind?: "2d" | "3d" | "caption";
  layerKind?: "text" | "caption" | "sticker";
  depth3D?: number;
  perspectiveTiltX?: number;
  perspectiveTiltY?: number;
  captionHighlightColor?: string;
  captionStyle?: "pill" | "underline" | "word-highlight";
  keyframes: KeyframeTrackMap;
  /** Pro typography & vector path extensions */
  gradientEndHex?: string;
  pathMode?: "straight" | "arc" | "wave" | "circle";
  dataMode?: "static" | "countdown" | "stopwatch" | "bpm" | "scramble";
  countdownStartSec?: number;
  bpmValue?: number;
  speakerTag?: string;
  bilingualSub?: string;
}

export type BuiltinSfxId =
  | "sfx_sub_drop"
  | "sfx_808_impact"
  | "sfx_cinematic_riser"
  | "sfx_reverse_swell"
  | "sfx_fast_whoosh"
  | "sfx_glitch_tick";

export interface AudioDspConfig {
  eqBandsDb?: [number, number, number, number, number]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 12kHz
  compressor?: boolean;
  compThresholdDb?: number;
  compRatio?: number;
  noiseGate?: boolean;
  deEsser?: boolean;
  reverbPreset?: "none" | "room" | "hall" | "cathedral" | "muffled";
  reverbMix?: number;
  delayMs?: number;
  delayFeedback?: number;
  bassBoostDb?: number;
  autoDucking?: boolean;
  normalizeLufs?: boolean;
  pan?: number; // -1..1
  solo?: boolean;
  muted?: boolean;
  fadeCurve?: "linear" | "log" | "s-curve";
  stemFilter?: "full" | "vocals" | "drums" | "bass" | "instrumental";
}

export interface AudioTrackItem {
  id: string;
  /** Permanent IndexedDB key in VeloxCutMediaBlobDB for reload-safe playback & export */
  mediaId?: string;
  s3Key?: string;
  builtinSfxId?: BuiltinSfxId;
  previewUrl?: string;
  label: string;
  timelineStartSec: number;
  durationSec: number;
  volume: number;
  fadeInSec: number;
  fadeOutSec: number;
  pitchSemitones: number;
  speed: number;
  beatTimestampsSec: number[];
  keyframes: KeyframeTrackMap;
  dsp?: AudioDspConfig;
  locked?: boolean;
}

export interface AdjustmentLayer {
  id: string;
  name: string;
  kind?: "filter" | "adjust";
  startSec: number;
  endSec: number;
  adjustments: ColorAdjustments;
}

export interface VectorLayerItem {
  id: string;
  kind: "shape" | "doodle" | "chart" | "visualizer" | "hud" | "letterbox" | "weather";
  name: string;
  shapeType?: "rect" | "circle" | "star" | "polygon" | "arrow" | "pen" | "bar-chart" | "line-chart" | "pie-chart";
  startSec: number;
  endSec: number;
  x: number; // -1..1 normalized offset
  y: number; // -1..1 normalized offset
  scale: number;
  rotationDeg: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  opacity: number;
  trimStartPct?: number; // 0..100
  trimEndPct?: number; // 0..100
  repeaterCount?: number;
  dashed?: boolean;
  points?: Array<{ x: number; y: number }>;
  chartData?: Array<{ label: string; value: number; color?: string }>;
  weatherKind?: "rain" | "snow" | "fog" | "particles" | "embers";
  letterboxRatio?: "2.35:1" | "2.39:1" | "1.85:1";
  visualizerStyle?: "bars" | "wave" | "radial";
}

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color: string;
  kind?: "beat" | "chapter";
}

export interface ProjectSnapshotRecord {
  id: string;
  label: string;
  createdAtIso: string;
  blueprintJson: string;
}

export interface TrackMetaState {
  locked?: boolean;
  hidden?: boolean;
  muted?: boolean;
  solo?: boolean;
  height?: "compact" | "normal" | "expanded";
}

export interface EditorBlueprint {
  schemaVersion: "3.0.0";
  projectId: string;
  ownerUid: string;
  title: string;
  aspectRatio: EditorAspectRatio;
  fps: FrameRate;
  proFps?: ProFrameRate;
  resolution: "480p" | "720p" | "1080p" | "2k" | "4k";
  proResolutionLabel?: "480p" | "720p" | "1080p" | "2k" | "4k" | "8k" | "custom";
  customDimensions?: { width: number; height: number };
  colorSpace?: WorkingColorSpace;
  canvasBackground: string;
  totalDurationSec: number;
  videoTrack: VideoClip[];
  overlayTrack: VideoClip[];
  effectTrack: EffectSpan[];
  adjustmentTrack: AdjustmentLayer[];
  textTrack: TextOverlay[];
  audioTrack: AudioTrackItem[];
  vectorTrack?: VectorLayerItem[];
  markers?: TimelineMarker[];
  snapshots?: ProjectSnapshotRecord[];
  timelineMode?: "magnetic" | "free";
  magneticSnap?: boolean;
  safeZonePreset?: "none" | "reels" | "shorts" | "tiktok";
  gridOverlay?: "none" | "thirds" | "golden" | "crosshair";
  previewScale?: 1 | 0.5 | 0.25 | 0.125;
  diagnosticMode?: "none" | "false-color" | "zebra";
  compareWipePct?: number | null;
  watermarkText?: string;
  trackStates?: Record<string, TrackMetaState>;
  inOutRange?: { inSec: number; outSec: number } | null;
  sourceOrigin: "manual" | "ai-edit-handoff" | "hybrid";
  posterUrl?: string;
  aiEditHistory?: {
    isApplied: boolean;
    isUndone: boolean;
    beforeSnapshotJson: string;
    afterSnapshotJson: string;
    summaryBullets: string[];
  };
  strictViewportClip?: boolean;
  updatedAtIso: string;
}

export interface AiSuggestionItem {
  rank: number;
  id: string;
  name: string;
  reason: string;
  params?: Record<string, number>;
}

export interface AiEditJobRecord {
  id: string;
  title: string;
  prompt: string;
  aspectRatio: EditorAspectRatio;
  resolution: EditorBlueprint["resolution"];
  fps: FrameRate;
  autoExport: boolean;
  status: "running" | "done" | "error";
  stepIndex: number;
  statusText: string;
  progressPct: number;
  exportPercent?: number;
  thumbnailUrl?: string;
  blueprintId?: string;
  error?: string;
  createdAtIso: string;
  completedAtIso?: string;
}

