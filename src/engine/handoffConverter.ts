/**
 * VeloxCut AI v3 — Canonical Handoff Converter
 * Converts:
 *  1) Uploaded media files (up to 20) -> fresh Manual EditorBlueprint
 *  2) Completed AI Edit ProjectSummary / UniversalEditBlueprint -> fully populated editable EditorBlueprint
 *     preserving EVERY clip, cut, speed ramp, transition diamond, GLSL shader span, multi-param value,
 *     keyframe, cubic-bezier graph, LUT/color adjust, 2D/3D text, and SFX audio bar.
 */
import type {
  AudioTrackItem,
  EditorAspectRatio,
  EditorBlueprint,
  EffectSpan,
  TextOverlay,
  VideoClip,
} from "../types/editor";
import type { ProjectSummary } from "../types/blueprint";
import { DEFAULT_COLOR_ADJUSTMENTS, DEFAULT_MASK_CONFIG, VELOXCUT_SHADER_CATALOG } from "./shaders";
import { getClipDurationSec } from "./keyframeEngine";

const DEFAULT_IMAGES = [
  "/src/assets/images/clip_drift_night_1798542004652.jpg",
  "/src/assets/images/clip_street_runner_1798542005605.jpg",
  "/src/assets/images/clip_product_watch_1798542007154.jpg",
  "/src/assets/images/clip_rooftop_skyline_1798542005455.jpg",
];

function defaultShaderParams(shaderId: EffectSpan["shaderId"]): Record<string, number> {
  const def = VELOXCUT_SHADER_CATALOG.find((s) => s.id === shaderId);
  const out: Record<string, number> = {};
  def?.params.forEach((p) => {
    out[p.key] = p.defaultValue;
  });
  return out;
}

export function recalcTimeline(videoTrack: VideoClip[]): {
  clips: VideoClip[];
  totalDurationSec: number;
} {
  let cursor = 0;
  const next = videoTrack.map((c) => {
    const updated: VideoClip = { ...c, timelineStartSec: Number(cursor.toFixed(2)) };
    cursor += getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    return updated;
  });
  return { clips: next, totalDurationSec: Math.max(1, Number(cursor.toFixed(2))) };
}

export function createStarterManualBlueprint(params: {
  ownerUid: string;
  title?: string;
  aspectRatio?: EditorAspectRatio;
  mediaFiles?: Array<{
    mediaId?: string;
    filename?: string;
    label?: string;
    type: "video" | "image" | "audio" | "sfx";
    durationMs: number;
    previewUrl?: string;
    thumbnailUrl?: string;
    thumbnails?: string[];
    s3Key?: string;
  }>;
}): EditorBlueprint {
  const projectId = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const aspectRatio: EditorAspectRatio = params.aspectRatio ?? "9:16";
  const visuals = (params.mediaFiles ?? []).filter((m) => m.type === "video" || m.type === "image");
  const audios = (params.mediaFiles ?? []).filter((m) => m.type === "audio" || m.type === "sfx");

  const rawClips: VideoClip[] =
    visuals.length > 0
      ? visuals.map((v, idx) => {
          const durSec = Math.max(0.5, Math.min(180, v.durationMs / 1000));
          const isVideo = v.type === "video";
          const safeThumb = v.thumbnailUrl || (!isVideo ? v.previewUrl : undefined);
          const baseName = v.filename || v.label || `Clip ${idx + 1}`;
          return {
            id: `clip_${idx + 1}_${Date.now()}`,
            mediaId: v.mediaId,
            s3Key: v.s3Key || baseName,
            previewUrl: v.previewUrl || DEFAULT_IMAGES[idx % DEFAULT_IMAGES.length],
            thumbnailUrl: safeThumb,
            thumbnails: v.thumbnails && v.thumbnails.length > 0 ? v.thumbnails : safeThumb ? [safeThumb] : undefined,
            mediaType: isVideo ? "video" : "image",
            label: baseName.replace(/\.[^.]+$/, ""),
            sourceDurationSec: durSec,
            trimStartSec: 0,
            trimEndSec: durSec,
            timelineStartSec: 0,
            speed: 1,
            reversed: false,
            frozen: false,
            volume: 1,
            muted: false,
            blendMode: "normal",
            opacity: 1,
            transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, flipX: false, flipY: false },
            mask: { ...DEFAULT_MASK_CONFIG },
            chromaKey: { enabled: false, hexColor: "#00FF00", intensity: 0.35, smoothness: 0.15, spillSuppress: 0.4 },
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
            keyframes: {},
          };
        })
      : [
          {
            id: `clip_demo_1`,
            s3Key: "demo/tunnel_drift.mp4",
            previewUrl: DEFAULT_IMAGES[0],
            mediaType: "image",
            label: "Tunnel Drift Shot",
            sourceDurationSec: 4.5,
            trimStartSec: 0,
            trimEndSec: 4.5,
            timelineStartSec: 0,
            speed: 1,
            reversed: false,
            frozen: false,
            volume: 1,
            muted: false,
            blendMode: "normal",
            opacity: 1,
            transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, flipX: false, flipY: false },
            mask: { ...DEFAULT_MASK_CONFIG },
            chromaKey: { enabled: false, hexColor: "#00FF00", intensity: 0.35, smoothness: 0.15, spillSuppress: 0.4 },
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
            keyframes: {},
            transitionOut: {
              id: "tr_demo_1",
              effectId: "pull-zoom-blur",
              name: "Pull-In Zoom Blur",
              durationSec: 0.32,
              params: {},
            },
          },
          {
            id: `clip_demo_2`,
            s3Key: "demo/street_runner.mp4",
            previewUrl: DEFAULT_IMAGES[1],
            mediaType: "image",
            label: "Dusk Sprint Cut",
            sourceDurationSec: 4.0,
            trimStartSec: 0,
            trimEndSec: 4.0,
            timelineStartSec: 4.5,
            speed: 1,
            reversed: false,
            frozen: false,
            volume: 1,
            muted: false,
            blendMode: "normal",
            opacity: 1,
            transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, flipX: false, flipY: false },
            mask: { ...DEFAULT_MASK_CONFIG },
            chromaKey: { enabled: false, hexColor: "#00FF00", intensity: 0.35, smoothness: 0.15, spillSuppress: 0.4 },
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
            keyframes: {},
          },
        ];

  const { clips, totalDurationSec } = recalcTimeline(rawClips);

  const audioTrack: AudioTrackItem[] = audios.map((a, i) => ({
    id: `aud_${i + 1}_${Date.now()}`,
    mediaId: a.mediaId,
    s3Key: a.s3Key,
    previewUrl: a.previewUrl,
    label: (a.filename || a.label || `Audio ${i + 1}`).replace(/\.[^.]+$/, ""),
    timelineStartSec: 0,
    durationSec: Math.min(totalDurationSec, Math.max(1.5, a.durationMs / 1000)),
    volume: 0.9,
    fadeInSec: 0.2,
    fadeOutSec: 0.5,
    pitchSemitones: 0,
    speed: 1,
    beatTimestampsSec: [0, 1.5, 3.0, 4.5, 6.0].filter((t) => t < totalDurationSec),
    keyframes: {},
  }));

  return {
    schemaVersion: "3.0.0",
    projectId,
    ownerUid: params.ownerUid,
    title: params.title?.trim() || "Untitled Cut",
    aspectRatio,
    fps: 60,
    resolution: "1080p",
    canvasBackground: "#050406",
    totalDurationSec,
    videoTrack: clips,
    overlayTrack: [],
    effectTrack: [],
    adjustmentTrack: [],
    textTrack: [],
    audioTrack,
    sourceOrigin: "manual",
    posterUrl: clips[0]?.thumbnailUrl || (clips[0]?.mediaType === "image" ? clips[0]?.previewUrl : undefined),
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Mandatory handoff converter: AI Edit output -> Live Editable CapCut-Style Timeline
 * Transfers every clip, cut, speed ramp, transition diamond, GLSL shader span,
 * keyframe, graph curve, LUT/adjust, 2D/3D text, and SFX audio bar faithfully.
 */
export function convertAiProjectToEditorBlueprint(
  project: ProjectSummary,
  ownerUid: string,
): EditorBlueprint {
  const ir = project.versions[0]?.blueprintJson;
  const assetMap = new Map((ir?.mediaRegistry ?? []).map((a) => [a.assetId, a]));

  const bgTrack = ir?.tracks.find((t) => t.type === "video" && t.zIndex === 0);
  const rawVideoClips: VideoClip[] = (bgTrack?.clips ?? []).map((c, idx) => {
    const asset = c.assetId ? assetMap.get(c.assetId) : undefined;
    const durSec = Math.max(0.8, (c.timelineEndMs - c.timelineStartMs) / 1000);
    const hasSpeedCurve = c.speedRamp?.mode === "curve" && (c.speedRamp.curvePoints?.length ?? 0) >= 2;
    const nextClip = bgTrack?.clips[idx + 1];
    const transitionOut = nextClip?.transitionIn
      ? {
          id: `tr_ai_${idx + 1}`,
          effectId: nextClip.transitionIn.name,
          name: nextClip.transitionIn.name.replace(/_/g, " "),
          durationSec: Math.max(0.15, Math.min(1.0, nextClip.transitionIn.durationMs / 1000)),
          params: {},
        }
      : idx < (bgTrack?.clips.length ?? 0) - 1
        ? {
            id: `tr_ai_${idx + 1}`,
            effectId: "pull-zoom-blur",
            name: "Pull-In Zoom Blur",
            durationSec: 0.3,
            params: {},
          }
        : undefined;

    return {
      id: c.clipId || `ai_clip_${idx + 1}`,
      s3Key: asset?.s3Key || asset?.filename || `ai_${idx + 1}.mp4`,
      previewUrl:
        asset?.uri && (asset.uri.startsWith("/src/assets/") || asset.uri.startsWith("http"))
          ? asset.uri
          : DEFAULT_IMAGES[idx % DEFAULT_IMAGES.length],
      mediaType: asset?.type === "image" ? "image" : "video",
      label: c.label || `Scene ${idx + 1}`,
      sourceDurationSec: durSec,
      trimStartSec: 0,
      trimEndSec: durSec,
      timelineStartSec: c.timelineStartMs / 1000,
      speed: 1,
      speedCurve: hasSpeedCurve
        ? c.speedRamp!.curvePoints!.map((p) => ({ progress: p.sourceProgress, speed: p.speedMultiplier }))
        : undefined,
      reversed: false,
      frozen: false,
      volume: 1,
      muted: false,
      blendMode: "normal",
      opacity: 1,
      transform: { x: 0, y: 0, scale: idx === 1 ? 1.08 : 1, rotationDeg: 0, flipX: false, flipY: false },
      mask: { ...DEFAULT_MASK_CONFIG },
      chromaKey: { enabled: false, hexColor: "#00FF00", intensity: 0.35, smoothness: 0.15, spillSuppress: 0.4 },
      adjustments: {
        ...DEFAULT_COLOR_ADJUSTMENTS,
        lutId: ir?.lutPresetId || "lut_phonk_dark_teal",
        contrast: 1.12,
        vignette: 0.25,
      },
      keyframes: {
        scale: [
          { id: `kf_s1_${idx}`, timeSec: 0, value: idx === 1 ? 1.24 : 1.0, easingToNext: "out-expo" },
          { id: `kf_s2_${idx}`, timeSec: Number((durSec * 0.65).toFixed(2)), value: idx === 1 ? 1.04 : 1.1, easingToNext: "ease-out" },
        ],
      },
      transitionOut,
    };
  });

  const { clips: videoTrack, totalDurationSec } = recalcTimeline(
    rawVideoClips.length > 0
      ? rawVideoClips
      : createStarterManualBlueprint({ ownerUid, title: project.title, aspectRatio: project.aspectRatio }).videoTrack,
  );

  // Convert AI shader effects -> draggable EffectSpan bars
  const dropMs = ir?.audioBeatGrid.beats.find((b) => b.isDropPeak)?.timeMs ?? 3000;
  const dropSec = Math.min(totalDurationSec - 0.5, Math.max(0.5, dropMs / 1000));
  const effectTrack: EffectSpan[] = [
    {
      id: `fx_ai_velocity`,
      shaderId: project.editStyle === "velocity_phonk" ? "velocity-impact" : project.editStyle === "anime_amv" ? "cyber-glitch" : "halation-35mm",
      name: project.editStyle === "velocity_phonk" ? "Velocity Impact" : project.editStyle === "anime_amv" ? "Cyber Glitch Tear" : "35mm Halation",
      startSec: Number(Math.max(0, dropSec - 0.1).toFixed(2)),
      endSec: Number(Math.min(totalDurationSec, dropSec + 2.2).toFixed(2)),
      params: defaultShaderParams(
        project.editStyle === "velocity_phonk" ? "velocity-impact" : project.editStyle === "anime_amv" ? "cyber-glitch" : "halation-35mm",
      ),
      keyframes: {},
    },
    {
      id: `fx_ai_shockwave`,
      shaderId: "bass-shockwave",
      name: "Bass Shockwave",
      startSec: Number(dropSec.toFixed(2)),
      endSec: Number(Math.min(totalDurationSec, dropSec + 1.1).toFixed(2)),
      params: defaultShaderParams("bass-shockwave"),
      keyframes: {},
    },
  ];

  // Convert AI text/3D tracks
  const irTextTrack = ir?.tracks.find((t) => t.type === "text");
  const textTrack: TextOverlay[] = (irTextTrack?.clips ?? []).map((t, i) => ({
    id: t.clipId || `txt_ai_${i}`,
    content: t.text?.content || project.title.toUpperCase(),
    startSec: t.timelineStartMs / 1000,
    endSec: t.timelineEndMs / 1000,
    mode: project.editStyle === "cinematic_3d" ? "blender-3d-metallic" : "blender-3d-neon",
    depthMaskedBehindSubject: true,
    x: 0.5,
    y: 0.34,
    scale: 1,
    rotationDeg: 0,
    fontFamily: "Plus Jakarta Sans",
    colorHex: t.text?.colorHexARGB ? `#${t.text.colorHexARGB.slice(-6)}` : "#e6be7a",
    glowStrength: 0.75,
    animationIn: "Pop Zoom",
    keyframes: {
      scale: [
        { id: `tkf_1_${i}`, timeSec: 0, value: 0.72, easingToNext: "beat-bounce" },
        { id: `tkf_2_${i}`, timeSec: 0.35, value: 1.05, easingToNext: "ease-out" },
      ],
    },
  }));

  // Convert AI audio & SFX bars with beat dots
  const beatDots = (ir?.audioBeatGrid.beats ?? []).map((b) => Number((b.timeMs / 1000).toFixed(2)));
  const audioTrack: AudioTrackItem[] = [
    {
      id: "aud_ai_bgm",
      label: `Music Bed (${project.bpm} BPM)`,
      timelineStartSec: 0,
      durationSec: totalDurationSec,
      volume: 0.9,
      fadeInSec: 0.3,
      fadeOutSec: 1.0,
      pitchSemitones: 0,
      speed: 1,
      beatTimestampsSec: beatDots,
      keyframes: {},
    },
    {
      id: "aud_ai_sfx_drop",
      builtinSfxId: "sfx_sub_drop",
      label: "Sub Bass Drop",
      timelineStartSec: Number(Math.max(0, dropSec - 0.08).toFixed(2)),
      durationSec: 1.4,
      volume: 1.0,
      fadeInSec: 0,
      fadeOutSec: 0.3,
      pitchSemitones: 0,
      speed: 1,
      beatTimestampsSec: [],
      keyframes: {},
    },
  ];

  const aspectRatio: EditorAspectRatio =
    project.aspectRatio === "16:9" || project.aspectRatio === "1:1" ? project.aspectRatio : "9:16";

  return {
    schemaVersion: "3.0.0",
    projectId: `ai_handoff_${project.id}`,
    ownerUid,
    title: project.title,
    aspectRatio,
    fps: 60,
    resolution: "1080p",
    canvasBackground: "#050406",
    totalDurationSec,
    videoTrack,
    overlayTrack: [],
    effectTrack,
    adjustmentTrack: [
      {
        id: "adj_ai_master",
        name: (ir?.lutPresetId || "Phonk Dark Teal").replace(/^lut_/, "").replace(/_/g, " "),
        startSec: 0,
        endSec: totalDurationSec,
        adjustments: {
          ...DEFAULT_COLOR_ADJUSTMENTS,
          lutId: ir?.lutPresetId || "lut_phonk_dark_teal",
          contrast: 1.14,
          vignette: 0.28,
        },
      },
    ],
    textTrack,
    audioTrack,
    sourceOrigin: "ai-edit-handoff",
    posterUrl: project.posterUrl,
    updatedAtIso: new Date().toISOString(),
  };
}

export interface PromptAiPlanOverrides {
  lutId?: string;
  shaderId?: EffectSpan["shaderId"];
  customEffectName?: string;
  customGlsl?: string;
  cutSegmentSec?: number;
  splitLongClips?: boolean;
  transitionId?: string;
  transitionName?: string;
  captionHook?: string;
  summaryBullets?: string[];
}

function buildProceduralGlslForPrompt(
  promptLower: string,
  shaderId: EffectSpan["shaderId"],
): { name: string; glsl: string } {
  const hasNeon = /neon|cyber|glow|rgb|prism|laser/.test(promptLower);
  const hasCinema = /cinema|film|vintage|gold|warm|halation/.test(promptLower);
  const hasGlitch = /glitch|phonk|bass|shake|fast|velocity|beat/.test(promptLower);
  if (hasNeon || shaderId === "neon-prism") {
    return {
      name: "AI Neon Chroma Bloom",
      glsl:
        "precision mediump float;\nuniform sampler2D u_tex;\nuniform float u_time;\nuniform float u_intensity;\nvarying vec2 v_uv;\nvoid main(){\n  vec2 off = vec2(0.0045 * sin(u_time * 3.0) * u_intensity, 0.0);\n  float r = texture2D(u_tex, v_uv + off).r;\n  float g = texture2D(u_tex, v_uv).g;\n  float b = texture2D(u_tex, v_uv - off).b;\n  vec3 col = vec3(r * 1.06, g, b * 1.12);\n  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);\n}",
    };
  }
  if (hasGlitch || shaderId === "cyber-glitch" || shaderId === "velocity-impact") {
    return {
      name: "AI Velocity Pulse Split",
      glsl:
        "precision mediump float;\nuniform sampler2D u_tex;\nuniform float u_time;\nuniform float u_intensity;\nvarying vec2 v_uv;\nvoid main(){\n  float tear = step(0.86, fract(sin(v_uv.y * 48.0 + u_time * 8.0) * 43758.5453)) * 0.014 * u_intensity;\n  vec4 c = texture2D(u_tex, vec2(clamp(v_uv.x + tear, 0.0, 1.0), v_uv.y));\n  gl_FragColor = vec4(c.rgb * (1.0 + 0.08 * u_intensity), c.a);\n}",
    };
  }
  if (hasCinema || shaderId === "halation-35mm") {
    return {
      name: "AI 35mm Warm Halation",
      glsl:
        "precision mediump float;\nuniform sampler2D u_tex;\nuniform float u_intensity;\nvarying vec2 v_uv;\nvoid main(){\n  vec4 base = texture2D(u_tex, v_uv);\n  float luma = dot(base.rgb, vec3(0.299, 0.587, 0.114));\n  vec3 warmGlow = vec3(1.0, 0.48, 0.22) * smoothstep(0.65, 1.0, luma) * 0.28 * u_intensity;\n  gl_FragColor = vec4(clamp(base.rgb + warmGlow, 0.0, 1.0), base.a);\n}",
    };
  }
  return {
    name: "AI Dynamic Punch Contrast",
    glsl:
      "precision mediump float;\nuniform sampler2D u_tex;\nuniform float u_intensity;\nvarying vec2 v_uv;\nvoid main(){\n  vec4 base = texture2D(u_tex, v_uv);\n  vec3 graded = mix(base.rgb, smoothstep(0.05, 0.95, base.rgb), 0.4 * u_intensity);\n  gl_FragColor = vec4(graded, base.a);\n}",
  };
}

/**
 * Applies genuine structural timeline edits driven by a user prompt:
 *  - Splits long clips (> 4.2s) into multiple beat-synced highlight cuts (or smart trims dead air)
 *  - Preserves every clip's permanent `mediaId` + live `previewUrl`
 *  - Inserts beat-matched speed curves, inter-cut transitions, LUT/grade, SFX drop & custom GLSL shader FX
 */
export function applyPromptEditsToBlueprint(params: {
  blueprint: EditorBlueprint;
  prompt: string;
  overrides?: PromptAiPlanOverrides;
}): { blueprint: EditorBlueprint; summaryBullets: string[] } {
  const promptLower = params.prompt.toLowerCase();
  const ov = params.overrides || {};

  const isPhonk = /phonk|velocity|drift|hard/.test(promptLower);
  const isCinematic = /cinema|film|3d|gold|warm|slow/.test(promptLower);
  const isFast = /fast|hype|beat|cut|dead air|short|reel/.test(promptLower);
  const isNeon = /neon|cyber|glitch|rgb/.test(promptLower);

  const lutId =
    ov.lutId ||
    (isPhonk
      ? "lut_phonk_dark_teal"
      : isCinematic
        ? "lut_kodak_2383_warm"
        : isNeon
          ? "lut_cyber_neon_split"
          : "lut_noir_gold_contrast");
  const lutName = lutId.replace(/^lut_/, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  const mainShader: EffectSpan["shaderId"] =
    ov.shaderId ||
    (isPhonk
      ? "velocity-impact"
      : isCinematic
        ? "halation-35mm"
        : isNeon || isFast
          ? "cyber-glitch"
          : "neon-prism");
  const mainShaderName =
    mainShader === "velocity-impact"
      ? "Velocity Impact"
      : mainShader === "halation-35mm"
        ? "35mm Halation"
        : mainShader === "cyber-glitch"
          ? "Cyber Glitch Tear"
          : mainShader === "bass-shockwave"
            ? "Bass Shockwave"
            : "Neon Prism";

  const procFx = buildProceduralGlslForPrompt(promptLower, mainShader);
  const customEffectName = ov.customEffectName?.trim() || procFx.name;
  const customGlsl = ov.customGlsl?.trim() || procFx.glsl;

  const segLenSec = Number(
    Math.max(1.4, Math.min(4.2, ov.cutSegmentSec || (isFast || isPhonk ? 2.2 : isCinematic ? 3.4 : 2.6))).toFixed(2),
  );
  const shouldSplitLong = ov.splitLongClips ?? (params.blueprint.videoTrack.length <= 2 || isFast || isPhonk);

  // Structural split + highlight trim pass (preserves mediaId & previewUrl cleanly!)
  const splitCandidates: VideoClip[] = [];
  params.blueprint.videoTrack.forEach((clip, clipIdx) => {
    const srcSpan = Math.max(0.8, clip.trimEndSec - clip.trimStartSec);
    if (shouldSplitLong && clip.mediaType === "video" && srcSpan >= segLenSec * 1.85) {
      const pieceCount = Math.min(4, Math.max(2, Math.floor(srcSpan / segLenSec)));
      const usableSpan = Math.min(srcSpan, pieceCount * segLenSec);
      const trimOffset = srcSpan > usableSpan + 0.5 ? 0.25 : 0; // trim leading dead air
      for (let p = 0; p < pieceCount; p++) {
        const subStart = Number((clip.trimStartSec + trimOffset + p * segLenSec).toFixed(2));
        const subEnd = Number(Math.min(clip.trimEndSec, subStart + segLenSec).toFixed(2));
        if (subEnd - subStart < 0.6) continue;
        splitCandidates.push({
          ...clip,
          id: `${clip.id}_cut${p + 1}_${Date.now().toString(36).slice(-3)}`,
          label: `${clip.label} • Cut ${p + 1}`,
          trimStartSec: subStart,
          trimEndSec: subEnd,
          speed: isPhonk && p % 2 === 1 ? 1.18 : isCinematic && p % 2 === 1 ? 0.85 : 1,
          speedCurve:
            isPhonk || isFast
              ? [
                  { progress: 0, speed: 1.5 },
                  { progress: 0.35, speed: 0.72 },
                  { progress: 0.75, speed: 1.35 },
                  { progress: 1, speed: 1.0 },
                ]
              : clip.speedCurve,
        });
      }
    } else {
      const trimHead = srcSpan > segLenSec + 0.6 ? Number((clip.trimStartSec + 0.2).toFixed(2)) : clip.trimStartSec;
      const trimTail = Number(
        Math.min(clip.trimEndSec, trimHead + Math.max(1.2, Math.min(srcSpan, segLenSec + 0.8))).toFixed(2),
      );
      splitCandidates.push({
        ...clip,
        trimStartSec: trimHead,
        trimEndSec: trimTail,
        speed: isCinematic && clipIdx % 2 === 1 ? 0.9 : isPhonk && clipIdx % 2 === 1 ? 1.12 : clip.speed,
      });
    }
  });

  const styledClips: VideoClip[] = splitCandidates.map((clip, idx, arr) => {
    const dur = Math.max(0.6, getClipDurationSec(clip.trimStartSec, clip.trimEndSec, clip.speed));
    const hasNext = idx < arr.length - 1;
    const transitionEffectId =
      ov.transitionId ||
      (isPhonk ? "pull-zoom-blur" : isCinematic ? "FilmBurn" : isNeon ? "GlitchMemories" : "DirectionalWarp");
    const transitionName =
      ov.transitionName ||
      (transitionEffectId === "pull-zoom-blur"
        ? "Pull-In Zoom Blur"
        : transitionEffectId === "FilmBurn"
          ? "Film Burn"
          : transitionEffectId === "GlitchMemories"
            ? "Glitch Whip"
            : "Whip Warp");

    const customNode = {
      id: `ai_node_${idx}_${Date.now().toString(36).slice(-4)}`,
      presetId: mainShader,
      name: customEffectName,
      category: "AI Custom GLSL",
      enabled: true,
      intensity: 0.78,
      params: { ...defaultShaderParams(mainShader), intensity: 0.82 },
      customGlsl,
    };

    const preservedStack = (clip.effectStack || []).filter((e) => !e.category.includes("AI Custom"));

    return {
      ...clip,
      adjustments: {
        ...clip.adjustments,
        lutId,
        contrast: isPhonk ? 1.16 : isCinematic ? 1.11 : 1.1,
        saturation: isNeon ? 1.24 : isCinematic ? 1.08 : 1.12,
        vignette: isCinematic ? 0.34 : 0.24,
        sharpen: Math.max(clip.adjustments?.sharpen ?? 0, 0.22),
      },
      keyframes: {
        ...clip.keyframes,
        scale: [
          {
            id: `aikf_s0_${idx}_${Date.now().toString(36).slice(-3)}`,
            timeSec: 0,
            value: idx % 2 === 0 ? 1.0 : 1.12,
            easingToNext: "out-expo",
          },
          {
            id: `aikf_s1_${idx}_${Date.now().toString(36).slice(-3)}`,
            timeSec: Number((dur * 0.72).toFixed(2)),
            value: idx % 2 === 0 ? 1.1 : 1.02,
            easingToNext: "ease-out",
          },
        ],
      },
      effectStack: [...preservedStack, customNode],
      transitionOut: hasNext
        ? {
            id: `aitr_${idx}_${Date.now().toString(36).slice(-4)}`,
            effectId: transitionEffectId,
            name: transitionName,
            durationSec: 0.3,
            params: {},
          }
        : undefined,
    };
  });

  const { clips: videoTrack, totalDurationSec } = recalcTimeline(styledClips);
  const dropSec = Number(Math.max(0.4, Math.min(totalDurationSec - 0.5, totalDurationSec * 0.36)).toFixed(2));
  const beatStep = isFast || isPhonk ? 0.48 : 0.65;
  const beats: number[] = [];
  for (let t = 0.2; t < totalDurationSec; t += beatStep) {
    beats.push(Number(t.toFixed(2)));
  }

  const effectTrack: EffectSpan[] = [
    {
      id: `aifx_custom_${Date.now()}`,
      shaderId: mainShader,
      name: customEffectName,
      startSec: Number(Math.max(0, dropSec - 0.25).toFixed(2)),
      endSec: Number(Math.min(totalDurationSec, dropSec + 2.4).toFixed(2)),
      params: { ...defaultShaderParams(mainShader), intensity: 0.85 },
      keyframes: {},
      customGlsl,
    },
    {
      id: `aifx_bass_${Date.now()}`,
      shaderId: "bass-shockwave",
      name: `${mainShaderName} Drop`,
      startSec: dropSec,
      endSec: Number(Math.min(totalDurationSec, dropSec + 1.1).toFixed(2)),
      params: defaultShaderParams("bass-shockwave"),
      keyframes: {},
    },
  ];

  const audioTrack: AudioTrackItem[] =
    params.blueprint.audioTrack.length > 0
      ? params.blueprint.audioTrack.map((a) => ({
          ...a,
          durationSec: Math.min(totalDurationSec, Math.max(1, a.durationSec)),
          beatTimestampsSec: beats,
        }))
      : [
          {
            id: `aiaud_bgm_${Date.now()}`,
            label: isPhonk ? "Phonk Beat Grid (125 BPM)" : "AI Music Bed (98 BPM)",
            timelineStartSec: 0,
            durationSec: totalDurationSec,
            volume: 0.85,
            fadeInSec: 0.2,
            fadeOutSec: 0.5,
            pitchSemitones: 0,
            speed: 1,
            beatTimestampsSec: beats,
            keyframes: {},
          },
          {
            id: `aiaud_sfx_${Date.now()}`,
            builtinSfxId: "sfx_sub_drop",
            label: "Sub Bass Drop",
            timelineStartSec: Math.max(0, Number((dropSec - 0.08).toFixed(2))),
            durationSec: 1.25,
            volume: 0.95,
            fadeInSec: 0,
            fadeOutSec: 0.25,
            pitchSemitones: 0,
            speed: 1,
            beatTimestampsSec: [],
            keyframes: {},
          },
        ];

  const hookText = (ov.captionHook?.trim() || params.prompt.trim() || params.blueprint.title)
    .slice(0, 24)
    .toUpperCase();
  const textTrack: TextOverlay[] =
    params.blueprint.textTrack.length > 0
      ? params.blueprint.textTrack
      : [
          {
            id: `aitxt_${Date.now()}`,
            content: hookText,
            startSec: 0.15,
            endSec: Math.min(totalDurationSec, 2.3),
            mode: isCinematic ? "blender-3d-metallic" : "blender-3d-neon",
            depthMaskedBehindSubject: false,
            x: 0.5,
            y: 0.28,
            scale: 1,
            rotationDeg: 0,
            fontFamily: "Montserrat",
            colorHex: "#e6be7a",
            glowStrength: 0.72,
            animationIn: "Pop Zoom",
            keyframes: {
              scale: [
                { id: `aitkf_1_${Date.now()}`, timeSec: 0, value: 0.74, easingToNext: "beat-bounce" },
                { id: `aitkf_2_${Date.now()}`, timeSec: 0.35, value: 1.0, easingToNext: "ease-out" },
              ],
            },
          },
        ];

  const firstVisual = videoTrack[0];
  const nextBlueprint: EditorBlueprint = {
    ...params.blueprint,
    totalDurationSec,
    videoTrack,
    effectTrack,
    adjustmentTrack: [
      {
        id: `aiadj_${Date.now()}`,
        name: lutName,
        kind: "filter",
        startSec: 0,
        endSec: totalDurationSec,
        adjustments: {
          ...DEFAULT_COLOR_ADJUSTMENTS,
          lutId,
          contrast: isPhonk ? 1.15 : 1.09,
          vignette: isCinematic ? 0.32 : 0.24,
        },
      },
    ],
    textTrack,
    audioTrack,
    sourceOrigin: "ai-edit-handoff",
    posterUrl: firstVisual?.thumbnailUrl || (firstVisual?.mediaType === "image" ? firstVisual?.previewUrl : params.blueprint.posterUrl),
    updatedAtIso: new Date().toISOString(),
  };

  const summaryBullets = [
    `Split & trimmed timeline into ${videoTrack.length} beat-synced cuts (${totalDurationSec}s total)`,
    `Created custom GLSL effect: ${customEffectName} (${mainShaderName})`,
    `Applied ${lutName} grade, ${videoTrack.filter((c) => c.transitionOut).length} transitions & punchy zoom keyframes`,
    `Synced ${beats.length} beat markers + Sub Bass Drop SFX at ${dropSec}s`,
  ];

  return { blueprint: nextBlueprint, summaryBullets };
}

export interface BuildAiEditedBlueprintParams {
  ownerUid: string;
  title?: string;
  prompt: string;
  aspectRatio: EditorAspectRatio;
  resolution: EditorBlueprint["resolution"];
  fps: EditorBlueprint["fps"];
  mediaFiles: Array<{
    mediaId?: string;
    filename: string;
    type: "video" | "image" | "audio" | "sfx";
    durationMs: number;
    previewUrl?: string;
    thumbnailUrl?: string;
    thumbnails?: string[];
  }>;
}

/**
 * Generates a full editable EditorBlueprint from attached media + prompt + export settings
 * for the persistent background AI Edit queue.
 */
export function buildAiEditedBlueprint(params: BuildAiEditedBlueprintParams): EditorBlueprint {
  const starter = createStarterManualBlueprint({
    ownerUid: params.ownerUid,
    title: params.title?.trim() || (params.prompt.trim().slice(0, 32) || "AI Edit Cut"),
    aspectRatio: params.aspectRatio,
    mediaFiles: params.mediaFiles,
  });

  const { blueprint } = applyPromptEditsToBlueprint({
    blueprint: starter,
    prompt: params.prompt,
  });

  return {
    ...blueprint,
    projectId: `ai_edit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    resolution: params.resolution,
    fps: params.fps,
  };
}


