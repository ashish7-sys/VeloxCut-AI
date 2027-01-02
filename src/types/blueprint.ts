export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type CubicBezier = [number, number, number, number];

export type AspectRatio = "9:16" | "16:9" | "1:1";

export type EditStyle =
  | "auto_pro"
  | "velocity_phonk"
  | "cinematic_3d"
  | "anime_amv"
  | "vlog_tech";

export type MediaAssetType =
  | "video"
  | "image"
  | "audio"
  | "sfx"
  | "reference_video"
  | "matte_video"
  | "overlay_3d_rgba"
  | "broll_stock";

export type EffectType =
  | "rgb_split"
  | "neon_bloom"
  | "halation"
  | "velocity_ramp"
  | "camera_shake"
  | "film_grain"
  | "vignette"
  | "vhs_scanlines"
  | "exposure_flash"
  | "motion_blur"
  | "kinetic_captions"
  | "color_grade_lut";

export type CustomGlslTransition =
  | "pull_zoom_blur"
  | "whip_pan_directional"
  | "spin_blur"
  | "glitch_tear"
  | "flash_cut"
  | "light_burn"
  | "shake_cut";

export type ComboPresetId =
  | "velocity_impact"
  | "phonk_dark_edit"
  | "anime_amv_pulse"
  | "cinematic_3d_hook";

export type Blender3DPresetId =
  | "metallic_extruded_title"
  | "neon_glow_3d_text"
  | "glassmorphic_info_card"
  | "subject_depth_mask";

export interface BeatMarker {
  frame: number;
  timeMs: number;
  timeUs: number;
  isDownbeat: boolean;
  rmsEnergy: number;
  isDropPeak: boolean;
}

export interface MediaRegistryItem {
  assetId: string;
  type: MediaAssetType;
  uri: string;
  s3Key?: string;
  filename: string;
  durationMs: number;
  width?: number;
  height?: number;
  fps?: number;
  sizeBytes?: number;
  subjectBBox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    confidence: number;
  };
}

export interface BrollOr3DTrigger {
  triggerId: string;
  timeStartMs: number;
  timeEndMs: number;
  kind: Blender3DPresetId | "stock_broll" | "blender_camera_flythrough";
  prompt: string;
  sourceAssetId?: string;
  cameraPreset?: "dolly_zoom" | "orbit_360" | "whip_pan_left" | "drop_punch_z";
}

export interface BlueprintKeyframe<T> {
  timeMs: number;
  value: T;
  interpolation: "linear" | "bezier" | "hold";
  bezier?: CubicBezier;
}

export interface BlueprintSpeedRamp {
  mode: "constant" | "curve";
  constantSpeed?: number;
  opticalFlow: boolean;
  curvePoints?: Array<{
    sourceProgress: number;
    speedMultiplier: number;
  }>;
}

export interface BlueprintEffect {
  type: EffectType;
  params: Record<string, number | string | boolean | Vec2 | BlueprintKeyframe<number>[]>;
}

export interface BlueprintClip {
  clipId: string;
  label: string;
  assetId?: string;
  parentClipId?: string;
  timelineStartMs: number;
  timelineEndMs: number;
  sourceInMs?: number;
  sourceOutMs?: number;
  transitionIn?: {
    engine: "gl_transition" | "custom_glsl";
    name: string;
    durationMs: number;
  };
  speedRamp?: BlueprintSpeedRamp;
  depthMasking?: {
    enabled: boolean;
    mode: "alpha_matte" | "luma_matte" | "chroma_key" | "subject_depth";
    matteAssetId?: string;
    featherPx?: number;
    textBehindSubjectGroupId?: string;
  };
  text?: {
    content: string;
    fontName: string;
    fontSize: number;
    colorHexARGB: string;
    align: "left" | "center" | "right";
    wrapWidth: number;
    strokeColorHexARGB?: string;
    strokeSizePx?: number;
    shadowColorHexARGB?: string;
    shadowSizePx?: number;
  };
  audio?: {
    volumeKeyframes: BlueprintKeyframe<number>[];
    fadeInMs?: number;
    fadeOutMs?: number;
    duckUnderTrackIds?: string[];
  };
  transform?: {
    location: Vec3 | BlueprintKeyframe<Vec3>[];
    pivot?: Vec2;
    scale: Vec2 | BlueprintKeyframe<Vec2>[];
    rotationDeg: number | BlueprintKeyframe<number>[];
    opacity: number | BlueprintKeyframe<number>[];
  };
  effects?: BlueprintEffect[];
}

export interface BlueprintTrack {
  trackId: string;
  type: "video" | "text" | "overlay_3d" | "audio" | "sfx" | "adjustment";
  zIndex: number;
  clips: BlueprintClip[];
}

export interface EncodeSettings {
  container: "mp4";
  codec: "h264";
  crf: number;
  pixelFormat: "yuv420p";
  faststart: true;
  audioCodec: "aac";
  audioBitrateKbps: 320;
  loudnessLufs: -14;
  sidechainDucking: boolean;
}

export interface UniversalEditBlueprint {
  schemaVersion: "3.0.0";
  projectId: string;
  versionNumber: number;
  title: string;
  editStyle: EditStyle;
  aspectRatio: AspectRatio;
  comboPreset?: ComboPresetId;
  lutPresetId?: string;
  referenceVibeSummary?: string;
  encodeSettings: EncodeSettings;
  canvas: {
    width: number;
    height: number;
    fps: 30 | 60;
    durationMs: number;
    bgColorHexARGB: string;
  };
  audioBeatGrid: {
    bpm: number;
    beats: BeatMarker[];
  };
  mediaRegistry: MediaRegistryItem[];
  brollAnd3DTriggers: BrollOr3DTrigger[];
  camera3DRig: {
    enabled: boolean;
    lensMm: number;
    sensorWidthMm: number;
    sensorFit: "HORIZONTAL" | "VERTICAL";
    shutterAngleDeg: number;
    shutterPhaseDeg: number;
    nullRigKeyframes: {
      masterPosition?: BlueprintKeyframe<Vec3>[];
      tiltXDeg?: BlueprintKeyframe<number>[];
      panYDeg?: BlueprintKeyframe<number>[];
      dollyZ?: BlueprintKeyframe<number>[];
      rollZDeg?: BlueprintKeyframe<number>[];
    };
  };
  tracks: BlueprintTrack[];
}

export type QACheckpointType = "pre_render" | "mid_render_proxy_480p" | "post_render_vision";

export type AgencyRole =
  | "leader_1_creative"
  | "leader_2_technical"
  | "reviewer_1_strict"
  | "reviewer_2_strict";

export interface AgencyPassLog {
  id: string;
  projectId: string;
  passNumber: number;
  checkpoint: QACheckpointType;
  agentRole: AgencyRole;
  agentLabel: string;
  modelUsed: string;
  verdict: "plan" | "ticket" | "approved";
  score: number;
  summary: string;
  fixTickets: string[];
  createdAt: string;
}

export interface VisionQADefect {
  frameNumber: number;
  timeMs: number;
  clipId: string;
  severity: "critical" | "warning";
  issueType:
    | "off_beat_cut"
    | "harsh_transition"
    | "dull_grading"
    | "clipped_audio"
    | "text_clipped_offscreen"
    | "text_covers_subject_face"
    | "motion_jitter"
    | "exposure_overblown";
  description: string;
  recommendedPatch: {
    targetPath: string;
    newValue: unknown;
  };
}

export interface VisionQAReport {
  pass: boolean;
  overallScore: number;
  reviewer1Approved: boolean;
  reviewer2Approved: boolean;
  earlyExitTriggered: boolean;
  defects: VisionQADefect[];
}

export type JobStage =
  | "STAGE_1_PREFLIGHT"
  | "STAGE_2_AGENCY_LEADERS"
  | "STAGE_3_QA_PRE_RENDER"
  | "STAGE_4_PROXY_480P_GATE"
  | "STAGE_5_NATIVE_1080P60_RENDER"
  | "STAGE_6_QA_POST_RENDER"
  | "STAGE_7_COMPLETE";

export type JobStatus = "queued" | "running" | "completed" | "failed" | "paused_budget";

export interface PreflightMissingItem {
  id: string;
  name: string;
  category: "sfx" | "bgm" | "broll" | "voiceover" | "logo" | "reference";
  whyNeeded: string;
  status: "missing" | "uploaded" | "builtin_or_skip";
  uploadedFilename?: string;
}

export interface AskAiEntry {
  question: string;
  guidance: string;
  externalSearchPrompt: string;
  note: string;
  createdAt: string;
}

export interface IrVersionRecord {
  id: string;
  projectId: string;
  versionNumber: number;
  parentVersionNumber: number | null;
  userPrompt: string;
  beatsJson: UniversalEditBlueprint["audioBeatGrid"];
  blueprintJson: UniversalEditBlueprint;
  qaScore: number;
  qaReport: VisionQAReport;
  changeSummary: string;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  ownerId?: string;
  title: string;
  editStyle: EditStyle;
  aspectRatio: AspectRatio;
  canvasWidth: number;
  canvasHeight: number;
  fps: 30 | 60;
  latestVersion: number;
  posterUrl: string;
  finalMp4S3Key?: string;
  signedDownloadUrl?: string;
  durationMs: number;
  bpm: number;
  qaScore: number;
  maxTimeBudgetSec: number;
  rawCleanupAfter?: string;
  createdAt: string;
  updatedAt: string;
  versions: IrVersionRecord[];
  referenceUrl?: string;
  referenceFilename?: string;
  agencyLogs: AgencyPassLog[];
}

export interface JobCheckpointRecord {
  id: string;
  jobId: string;
  stage: JobStage;
  qaPassNumber: number;
  completedStages: JobStage[];
  artifactUrls: Record<string, unknown>;
  budgetConsumedSec: number;
  message: string;
  createdAt: string;
}

export interface RenderJobRecord {
  id: string;
  projectId: string;
  projectTitle: string;
  irVersionNumber: number;
  status: JobStatus;
  timeBudgetSec: number;
  currentStage: JobStage;
  progressPct: number;
  runnerType: "github_actions" | "colab" | "kaggle" | "local";
  qaScore: number | null;
  qaReport?: VisionQAReport | null;
  agencyLogs: AgencyPassLog[];
  directorEngine: string;
  proxyReady?: boolean;
  errorMessage?: string | null;
  startedAt: string;
  completedAt?: string | null;
  createdAt: string;
  checkpoints: JobCheckpointRecord[];
}

export interface LearningLesson {
  id: string;
  category: string;
  rule: string;
  priority: number;
  active: boolean;
  sourceProjectId?: string;
  createdAt: string;
}

export interface EffectsCatalogEntry {
  effectId: string;
  name: string;
  kind:
    | "gl_transition"
    | "custom_glsl"
    | "fx_module"
    | "combo_preset"
    | "lut_cube"
    | "blender_3d"
    | "sfx_synth";
  category: string;
  description: string;
  parameters?: Record<string, string | number | boolean | string[]>;
}
