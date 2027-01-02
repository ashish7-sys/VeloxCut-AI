import { z } from "zod";
import type { AspectRatio, UniversalEditBlueprint } from "../../src/types/blueprint";
import { ARGB_HEX_REGEX, UUID_V4_UPPER_REGEX, generateUpperUuidV4, normalizeHexARGB } from "./mathEngine";

const vec2Schema = z.tuple([z.number().finite(), z.number().finite()]);
const vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const bezierSchema = z.tuple([
  z.number().min(0).max(1),
  z.number().finite(),
  z.number().min(0).max(1),
  z.number().finite(),
]);

function makeKeyframeSchema<T extends z.ZodTypeAny>(valSchema: T) {
  return z.object({
    timeMs: z.number().finite().min(0),
    value: valSchema,
    interpolation: z.enum(["linear", "bezier", "hold"]),
    bezier: bezierSchema.optional(),
  });
}

const effectSchema = z.object({
  type: z.enum([
    "rgb_split",
    "neon_bloom",
    "halation",
    "velocity_ramp",
    "camera_shake",
    "film_grain",
    "vignette",
    "vhs_scanlines",
    "exposure_flash",
    "motion_blur",
    "kinetic_captions",
    "color_grade_lut",
  ]),
  params: z.record(
    z.string(),
    z.union([
      z.number().finite(),
      z.string(),
      z.boolean(),
      vec2Schema,
      z.array(makeKeyframeSchema(z.number().finite())),
    ]),
  ),
});

const clipSchema = z.object({
  clipId: z.string().min(1),
  label: z.string().min(1),
  assetId: z.string().optional(),
  parentClipId: z.string().optional(),
  timelineStartMs: z.number().int().min(0),
  timelineEndMs: z.number().int().min(1),
  sourceInMs: z.number().int().min(0).optional(),
  sourceOutMs: z.number().int().min(0).optional(),
  transitionIn: z
    .object({
      engine: z.enum(["gl_transition", "custom_glsl"]),
      name: z.string().min(1),
      durationMs: z.number().int().min(60).max(2000),
    })
    .optional(),
  speedRamp: z
    .object({
      mode: z.enum(["constant", "curve"]),
      constantSpeed: z.number().positive().max(16).optional(),
      opticalFlow: z.boolean(),
      curvePoints: z
        .array(
          z.object({
            sourceProgress: z.number().min(0).max(1),
            speedMultiplier: z.number().positive().max(16),
          }),
        )
        .optional(),
    })
    .optional(),
  depthMasking: z
    .object({
      enabled: z.boolean(),
      mode: z.enum(["alpha_matte", "luma_matte", "chroma_key", "subject_depth"]),
      matteAssetId: z.string().optional(),
      featherPx: z.number().min(0).max(200).optional(),
      textBehindSubjectGroupId: z.string().optional(),
    })
    .optional(),
  text: z
    .object({
      content: z.string(),
      fontName: z.string().min(1),
      fontSize: z.number().positive().max(400),
      colorHexARGB: z.string().regex(ARGB_HEX_REGEX),
      align: z.enum(["left", "center", "right"]),
      wrapWidth: z.number().positive(),
      strokeColorHexARGB: z.string().regex(ARGB_HEX_REGEX).optional(),
      strokeSizePx: z.number().min(0).max(40).optional(),
      shadowColorHexARGB: z.string().regex(ARGB_HEX_REGEX).optional(),
      shadowSizePx: z.number().min(0).max(80).optional(),
    })
    .optional(),
  audio: z
    .object({
      volumeKeyframes: z.array(makeKeyframeSchema(z.number().min(0).max(2))),
      fadeInMs: z.number().min(0).optional(),
      fadeOutMs: z.number().min(0).optional(),
      duckUnderTrackIds: z.array(z.string()).optional(),
    })
    .optional(),
  transform: z
    .object({
      location: z.union([vec3Schema, z.array(makeKeyframeSchema(vec3Schema))]),
      pivot: vec2Schema.optional(),
      scale: z.union([vec2Schema, z.array(makeKeyframeSchema(vec2Schema))]),
      rotationDeg: z.union([z.number().finite(), z.array(makeKeyframeSchema(z.number().finite()))]),
      opacity: z.union([
        z.number().min(0).max(1),
        z.array(makeKeyframeSchema(z.number().min(0).max(1))),
      ]),
    })
    .optional(),
  effects: z.array(effectSchema).optional(),
});

export const blueprintSchema = z.object({
  schemaVersion: z.literal("3.0.0"),
  projectId: z.string().regex(UUID_V4_UPPER_REGEX),
  versionNumber: z.number().int().min(1),
  title: z.string().min(1).max(140),
  editStyle: z.enum(["auto_pro", "velocity_phonk", "cinematic_3d", "anime_amv", "vlog_tech"]),
  aspectRatio: z.enum(["9:16", "16:9", "1:1"]),
  comboPreset: z
    .enum(["velocity_impact", "phonk_dark_edit", "anime_amv_pulse", "cinematic_3d_hook"])
    .optional(),
  lutPresetId: z.string().max(80).optional(),
  referenceVibeSummary: z.string().max(600).optional(),
  encodeSettings: z.object({
    container: z.literal("mp4"),
    codec: z.literal("h264"),
    crf: z.number().int().min(16).max(18),
    pixelFormat: z.literal("yuv420p"),
    faststart: z.literal(true),
    audioCodec: z.literal("aac"),
    audioBitrateKbps: z.literal(320),
    loudnessLufs: z.literal(-14),
    sidechainDucking: z.boolean(),
  }),
  canvas: z.object({
    width: z.number().int().min(240).max(7680),
    height: z.number().int().min(240).max(7680),
    fps: z.union([z.literal(30), z.literal(60)]),
    durationMs: z.number().int().min(500).max(3_600_000),
    bgColorHexARGB: z.string().regex(ARGB_HEX_REGEX),
  }),
  audioBeatGrid: z.object({
    bpm: z.number().min(40).max(240),
    beats: z.array(
      z.object({
        frame: z.number().int().min(0),
        timeMs: z.number().int().min(0),
        timeUs: z.number().int().min(0),
        isDownbeat: z.boolean(),
        rmsEnergy: z.number().min(0).max(1),
        isDropPeak: z.boolean(),
      }),
    ),
  }),
  mediaRegistry: z.array(
    z.object({
      assetId: z.string().min(1),
      type: z.enum([
        "video",
        "image",
        "audio",
        "sfx",
        "reference_video",
        "matte_video",
        "overlay_3d_rgba",
        "broll_stock",
      ]),
      uri: z.string().min(1),
      s3Key: z.string().optional(),
      filename: z.string().min(1),
      durationMs: z.number().int().min(0),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      fps: z.number().positive().optional(),
      sizeBytes: z.number().int().nonnegative().optional(),
      subjectBBox: z
        .object({
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
          w: z.number().min(0).max(1),
          h: z.number().min(0).max(1),
          confidence: z.number().min(0).max(1),
        })
        .optional(),
    }),
  ),
  brollAnd3DTriggers: z.array(
    z.object({
      triggerId: z.string().min(1),
      timeStartMs: z.number().int().min(0),
      timeEndMs: z.number().int().min(1),
      kind: z.enum([
        "metallic_extruded_title",
        "neon_glow_3d_text",
        "glassmorphic_info_card",
        "subject_depth_mask",
        "stock_broll",
        "blender_camera_flythrough",
      ]),
      prompt: z.string().min(1),
      sourceAssetId: z.string().optional(),
      cameraPreset: z
        .enum(["dolly_zoom", "orbit_360", "whip_pan_left", "drop_punch_z"])
        .optional(),
    }),
  ),
  camera3DRig: z.object({
    enabled: z.boolean(),
    lensMm: z.number().min(10).max(300),
    sensorWidthMm: z.number().min(8).max(70),
    sensorFit: z.enum(["HORIZONTAL", "VERTICAL"]),
    shutterAngleDeg: z.number().min(0).max(720),
    shutterPhaseDeg: z.number().min(-360).max(360),
    nullRigKeyframes: z.object({
      masterPosition: z.array(makeKeyframeSchema(vec3Schema)).optional(),
      tiltXDeg: z.array(makeKeyframeSchema(z.number().finite())).optional(),
      panYDeg: z.array(makeKeyframeSchema(z.number().finite())).optional(),
      dollyZ: z.array(makeKeyframeSchema(z.number().finite())).optional(),
      rollZDeg: z.array(makeKeyframeSchema(z.number().finite())).optional(),
    }),
  }),
  tracks: z.array(
    z.object({
      trackId: z.string().min(1),
      type: z.enum(["video", "text", "overlay_3d", "audio", "sfx", "adjustment"]),
      zIndex: z.number().int(),
      clips: z.array(clipSchema),
    }),
  ),
});

export interface ValidationResult {
  valid: boolean;
  blueprint: UniversalEditBlueprint;
  errors: string[];
  warnings: string[];
}

export function aspectRatioDimensions(aspect: AspectRatio): { width: number; height: number } {
  switch (aspect) {
    case "16:9":
      return { width: 1920, height: 1080 };
    case "1:1":
      return { width: 1080, height: 1080 };
    case "9:16":
    default:
      return { width: 1080, height: 1920 };
  }
}

export function sanitizeBlueprint(raw: UniversalEditBlueprint): UniversalEditBlueprint {
  const cloned: UniversalEditBlueprint = JSON.parse(JSON.stringify(raw));
  cloned.schemaVersion = "3.0.0";
  if (!UUID_V4_UPPER_REGEX.test(cloned.projectId || "")) {
    cloned.projectId = generateUpperUuidV4();
  } else {
    cloned.projectId = cloned.projectId.toUpperCase();
  }

  cloned.aspectRatio =
    cloned.aspectRatio === "16:9" || cloned.aspectRatio === "1:1" ? cloned.aspectRatio : "9:16";
  cloned.encodeSettings = {
    container: "mp4",
    codec: "h264",
    crf: Math.min(18, Math.max(16, cloned.encodeSettings?.crf ?? 17)),
    pixelFormat: "yuv420p",
    faststart: true,
    audioCodec: "aac",
    audioBitrateKbps: 320,
    loudnessLufs: -14,
    sidechainDucking: cloned.encodeSettings?.sidechainDucking ?? true,
  };

  cloned.canvas.bgColorHexARGB = normalizeHexARGB(cloned.canvas.bgColorHexARGB, "#ff0b0d11");
  cloned.canvas.durationMs = Math.max(500, Math.round(cloned.canvas.durationMs));
  cloned.canvas.fps = cloned.canvas.fps === 30 ? 30 : 60;

  const validAssetIds = new Set(cloned.mediaRegistry.map((a) => a.assetId));
  cloned.tracks.sort((a, b) => a.zIndex - b.zIndex);

  for (const track of cloned.tracks) {
    for (const clip of track.clips) {
      clip.timelineStartMs = Math.max(0, Math.round(clip.timelineStartMs));
      clip.timelineEndMs = Math.min(
        cloned.canvas.durationMs,
        Math.max(clip.timelineStartMs + 100, Math.round(clip.timelineEndMs)),
      );
      if (clip.assetId && !validAssetIds.has(clip.assetId)) {
        clip.assetId = undefined;
      }
      if (clip.text) {
        clip.text.colorHexARGB = normalizeHexARGB(clip.text.colorHexARGB, "#ffffffff");
        if (clip.text.strokeColorHexARGB) {
          clip.text.strokeColorHexARGB = normalizeHexARGB(clip.text.strokeColorHexARGB, "#ff0b0d11");
        }
        if (clip.text.shadowColorHexARGB) {
          clip.text.shadowColorHexARGB = normalizeHexARGB(clip.text.shadowColorHexARGB, "#cc000000");
        }
      }
      if (clip.transform) {
        for (const prop of ["location", "scale", "rotationDeg", "opacity"] as const) {
          const v = clip.transform[prop];
          if (Array.isArray(v) && v.length > 0 && typeof v[0] === "object") {
            const kfs = v as Array<{
              timeMs: number;
              interpolation: "linear" | "bezier" | "hold";
              bezier?: [number, number, number, number];
            }>;
            kfs.sort((a, b) => a.timeMs - b.timeMs);
            for (const kf of kfs) {
              kf.timeMs = Math.max(clip.timelineStartMs, Math.min(clip.timelineEndMs, Math.round(kf.timeMs)));
              if (kf.interpolation === "bezier" && !kf.bezier) {
                kf.bezier = [0, 0, 0.2, 1];
              }
            }
          }
        }
      }
    }
  }

  return cloned;
}

export function validateBlueprint(raw: unknown): ValidationResult {
  const sanitized = sanitizeBlueprint(raw as UniversalEditBlueprint);
  const parsed = blueprintSchema.safeParse(sanitized);
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join(".")}: ${issue.message}`);
    }
    return { valid: false, blueprint: sanitized, errors, warnings };
  }

  const bp = parsed.data;
  const assetIds = new Set(bp.mediaRegistry.map((a) => a.assetId));
  const clipIds = new Set<string>();

  for (const track of bp.tracks) {
    for (const clip of track.clips) {
      if (clipIds.has(clip.clipId)) {
        errors.push(`Duplicate clipId detected: ${clip.clipId}`);
      }
      clipIds.add(clip.clipId);
      if (clip.timelineEndMs <= clip.timelineStartMs) {
        errors.push(`Clip ${clip.clipId} has invalid bounds ${clip.timelineStartMs}-${clip.timelineEndMs}`);
      }
      if (clip.assetId && !assetIds.has(clip.assetId)) {
        errors.push(`Clip ${clip.clipId} references unknown assetId ${clip.assetId}`);
      }
    }
  }

  if (bp.mediaRegistry.length > 25) {
    warnings.push("Media registry exceeds recommended 20 user files + derived assets.");
  }
  if (bp.audioBeatGrid.beats.length === 0) {
    warnings.push("audioBeatGrid contains 0 beats; drop-synced transitions may not align.");
  }

  return {
    valid: errors.length === 0,
    blueprint: bp,
    errors,
    warnings,
  };
}
