import type {
  AgencyPassLog,
  AspectRatio,
  BeatMarker,
  BlueprintClip,
  ComboPresetId,
  EditStyle,
  IrVersionRecord,
  MediaRegistryItem,
  ProjectSummary,
  RenderJobRecord,
  UniversalEditBlueprint,
  VisionQAReport,
} from "../src/types/blueprint";
import { aspectRatioDimensions } from "./compilers/blueprintValidator";
import { deterministicUpperUuidV4, msToCapCutUs, normalizeHexARGB } from "./compilers/mathEngine";

export const DEMO_POSTERS = {
  drift: "/src/assets/images/clip_drift_night_1798542004652.jpg",
  runner: "/src/assets/images/clip_street_runner_1798542005605.jpg",
  watch: "/src/assets/images/clip_product_watch_1798542007154.jpg",
  skyline: "/src/assets/images/clip_rooftop_skyline_1798542005455.jpg",
};

export function generateBeatGrid(
  bpm: number,
  durationMs: number,
  fps: 30 | 60,
): { bpm: number; beats: BeatMarker[] } {
  const beatIntervalMs = 60000 / bpm;
  const beats: BeatMarker[] = [];
  let idx = 0;

  for (let t = 0; t <= durationMs; t += beatIntervalMs) {
    const timeMs = Math.round(t);
    const frame = Math.round((timeMs / 1000) * fps);
    const timeUs = msToCapCutUs(timeMs, fps);
    const isDownbeat = idx % 4 === 0;
    const progress = durationMs > 0 ? timeMs / durationMs : 0;

    let baseRms = 0.38;
    if (progress >= 0.25 && progress <= 0.82) {
      baseRms = isDownbeat ? 0.92 : 0.72;
    } else if (progress > 0.82) {
      baseRms = Math.max(0.18, 0.55 * (1 - (progress - 0.82) / 0.18));
    } else {
      baseRms = 0.28 + progress * 1.1;
    }
    const rmsEnergy = Number(
      Math.max(0.12, Math.min(0.99, baseRms + (idx % 2 === 0 ? 0.04 : -0.05))).toFixed(3),
    );
    const isDropPeak = isDownbeat && progress >= 0.24 && progress <= 0.78 && rmsEnergy >= 0.78;

    beats.push({ frame, timeMs, timeUs, isDownbeat, rmsEnergy, isDropPeak });
    idx++;
  }

  return { bpm, beats };
}

export function buildAutoProBlueprint(params: {
  projectId: string;
  versionNumber: number;
  title: string;
  editStyle: EditStyle;
  aspectRatio?: AspectRatio;
  width?: number;
  height?: number;
  fps: 30 | 60;
  durationMs: number;
  bpm: number;
  mediaRegistry: MediaRegistryItem[];
  heroText?: string;
  accentHexARGB?: string;
  shakeMag?: number;
  comboPreset?: ComboPresetId;
  lutPresetId?: string;
  referenceVibeSummary?: string;
}): UniversalEditBlueprint {
  const aspectRatio: AspectRatio = params.aspectRatio ?? "9:16";
  const dims = aspectRatioDimensions(aspectRatio);
  const width = params.width ?? dims.width;
  const height = params.height ?? dims.height;
  const {
    projectId,
    versionNumber,
    title,
    editStyle,
    fps,
    durationMs,
    bpm,
    mediaRegistry,
    heroText,
    accentHexARGB = "#fff59e0b",
    shakeMag = 14,
    comboPreset = editStyle === "velocity_phonk"
      ? "phonk_dark_edit"
      : editStyle === "anime_amv"
        ? "anime_amv_pulse"
        : editStyle === "cinematic_3d"
          ? "cinematic_3d_hook"
          : "velocity_impact",
    lutPresetId = editStyle === "velocity_phonk"
      ? "lut_phonk_dark_teal"
      : editStyle === "anime_amv"
        ? "lut_anime_vibrant"
        : editStyle === "vlog_tech"
          ? "lut_matte_editorial"
          : "lut_moody_cinema",
    referenceVibeSummary,
  } = params;

  const audioBeatGrid = generateBeatGrid(bpm, durationMs, fps);
  const visualAssets = mediaRegistry.filter((a) => a.type === "video" || a.type === "image");
  const audioAssets = mediaRegistry.filter((a) => a.type === "audio");
  const sfxAssets = mediaRegistry.filter((a) => a.type === "sfx");

  const dropBeats = audioBeatGrid.beats.filter((b) => b.isDropPeak);
  const firstDrop = dropBeats[0] ?? audioBeatGrid.beats[Math.min(4, audioBeatGrid.beats.length - 1)];
  const dropMs = firstDrop ? firstDrop.timeMs : Math.round(durationMs * 0.3);

  const cutTimes: number[] = [0];
  for (const b of audioBeatGrid.beats) {
    if (b.timeMs <= 400 || b.timeMs >= durationMs - 600) continue;
    const inDrop = b.timeMs >= dropMs && b.timeMs <= durationMs * 0.84;
    if (inDrop && (editStyle === "velocity_phonk" || editStyle === "anime_amv" ? true : b.isDownbeat)) {
      if (b.timeMs - cutTimes[cutTimes.length - 1] >= 1200) cutTimes.push(b.timeMs);
    } else if (!inDrop && b.isDownbeat && b.timeMs - cutTimes[cutTimes.length - 1] >= 2200) {
      cutTimes.push(b.timeMs);
    }
  }
  cutTimes.push(durationMs);

  const proTransitions = [
    { engine: "custom_glsl" as const, name: "pull_zoom_blur", durationMs: 320 },
    { engine: "gl_transition" as const, name: "WhipPan", durationMs: 280 },
    { engine: "gl_transition" as const, name: "CrossZoom", durationMs: 300 },
    { engine: "custom_glsl" as const, name: "shake_cut", durationMs: 240 },
    { engine: "gl_transition" as const, name: "GlitchBands", durationMs: 220 },
  ];

  const bgClips: BlueprintClip[] = [];
  for (let i = 0; i < cutTimes.length - 1; i++) {
    const start = cutTimes[i];
    const end = cutTimes[i + 1];
    const asset = visualAssets[i % Math.max(1, visualAssets.length)];
    const isDropCut = start >= dropMs && i > 0;
    const isHeroDrop = Math.abs(start - dropMs) < 120;

    bgClips.push({
      clipId: `clip_bg_${i + 1}`,
      label: asset ? asset.filename.replace(/\.[^.]+$/, "") : `Shot ${i + 1}`,
      assetId: asset?.assetId,
      timelineStartMs: start,
      timelineEndMs: end,
      sourceInMs: 0,
      sourceOutMs: end - start,
      transitionIn: i > 0 ? proTransitions[i % proTransitions.length] : undefined,
      speedRamp: isDropCut
        ? {
            mode: "curve",
            opticalFlow: true,
            curvePoints: [
              { sourceProgress: 0.0, speedMultiplier: 2.4 },
              { sourceProgress: 0.38, speedMultiplier: 0.42 },
              { sourceProgress: 1.0, speedMultiplier: 1.0 },
            ],
          }
        : {
            mode: "constant",
            constantSpeed: 1.0,
            opticalFlow: false,
          },
      transform: {
        location: [width / 2, height / 2, 0],
        scale: isHeroDrop
          ? [
              { timeMs: start, value: [1.34, 1.34], interpolation: "bezier", bezier: [0, 0, 0.2, 1] },
              { timeMs: Math.min(end, start + 340), value: [1.04, 1.04], interpolation: "bezier", bezier: [0.32, 0.94, 0.6, 1] },
              { timeMs: end, value: [1.1, 1.1], interpolation: "linear" },
            ]
          : [
              { timeMs: start, value: [1.0, 1.0], interpolation: "linear" },
              { timeMs: end, value: [1.12, 1.12], interpolation: "bezier", bezier: [0.42, 0, 0.58, 1] },
            ],
        rotationDeg: isDropCut
          ? [
              { timeMs: start, value: i % 2 === 0 ? -1.8 : 1.8, interpolation: "bezier", bezier: [0, 0, 0.2, 1] },
              { timeMs: Math.min(end, start + 260), value: 0, interpolation: "linear" },
            ]
          : 0,
        opacity: 1,
      },
      effects: isHeroDrop
        ? [
            { type: "motion_blur", params: { strength: 0.9 } },
            {
              type: "exposure_flash",
              params: {
                exposure: [
                  { timeMs: start, value: 0.92, interpolation: "bezier", bezier: [0, 0, 0.2, 1] },
                  { timeMs: Math.min(end, start + 320), value: 0.0, interpolation: "linear" },
                ],
              },
            },
            { type: "camera_shake", params: { magnitude: shakeMag, freqHz: 14 } },
            { type: "rgb_split", params: { offsetPx: 6 } },
            { type: "color_grade_lut", params: { lutId: lutPresetId } },
          ]
        : [
            { type: "color_grade_lut", params: { lutId: lutPresetId } },
            { type: "film_grain", params: { amount: 0.06 } },
          ],
    });
  }

  const fgClipAsset = visualAssets[0];
  const heroTitle = (heroText || title.split(" ").slice(0, 2).join(" ")).toUpperCase();
  const textEndMs = Math.min(durationMs, dropMs + 2400);

  return {
    schemaVersion: "3.0.0",
    projectId,
    versionNumber,
    title,
    editStyle,
    aspectRatio,
    comboPreset,
    lutPresetId,
    referenceVibeSummary,
    encodeSettings: {
      container: "mp4",
      codec: "h264",
      crf: 17,
      pixelFormat: "yuv420p",
      faststart: true,
      audioCodec: "aac",
      audioBitrateKbps: 320,
      loudnessLufs: -14,
      sidechainDucking: true,
    },
    canvas: {
      width,
      height,
      fps,
      durationMs,
      bgColorHexARGB: "#ff0b0d11",
    },
    audioBeatGrid,
    mediaRegistry,
    brollAnd3DTriggers: [
      {
        triggerId: "trig_3d_drop",
        timeStartMs: dropMs,
        timeEndMs: textEndMs,
        kind: editStyle === "cinematic_3d" ? "metallic_extruded_title" : "neon_glow_3d_text",
        prompt: `Transparent RGBA 3D title "${heroTitle}" behind foreground subject with 180deg shutter motion blur`,
        cameraPreset: "drop_punch_z",
      },
    ],
    camera3DRig: {
      enabled: true,
      lensMm: 50,
      sensorWidthMm: 36,
      sensorFit: width >= height ? "HORIZONTAL" : "VERTICAL",
      shutterAngleDeg: 180,
      shutterPhaseDeg: -90,
      nullRigKeyframes: {
        masterPosition: [
          { timeMs: 0, value: [width / 2, height / 2, 0], interpolation: "linear" },
          { timeMs: dropMs, value: [width / 2, height / 2, -160], interpolation: "bezier", bezier: [0, 0, 0.2, 1] },
          { timeMs: Math.min(durationMs, dropMs + 500), value: [width / 2, height / 2, -20], interpolation: "bezier", bezier: [0.32, 0.94, 0.6, 1] },
        ],
        tiltXDeg: [
          { timeMs: 0, value: 0, interpolation: "linear" },
          { timeMs: dropMs, value: -3.5, interpolation: "bezier", bezier: [0, 0, 0.2, 1] },
          { timeMs: Math.min(durationMs, dropMs + 450), value: 0, interpolation: "linear" },
        ],
      },
    },
    tracks: [
      { trackId: "track_video_bg", type: "video", zIndex: 0, clips: bgClips },
      {
        trackId: "track_text_hero",
        type: "text",
        zIndex: 1,
        clips: [
          {
            clipId: "clip_txt_drop",
            label: "Hero Drop Title",
            timelineStartMs: dropMs,
            timelineEndMs: textEndMs,
            text: {
              content: heroTitle,
              fontName: "PlusJakartaSans-ExtraBold.ttf",
              fontSize: width >= height ? 112 : 124,
              colorHexARGB: normalizeHexARGB(accentHexARGB, "#fff59e0b"),
              align: "center",
              wrapWidth: Math.round(width * 0.86),
              strokeColorHexARGB: "#ff0b0d11",
              strokeSizePx: 4,
              shadowColorHexARGB: "#cc000000",
              shadowSizePx: 22,
            },
            transform: {
              location: [width / 2, Math.round(height * 0.34), 0],
              scale: [
                { timeMs: dropMs, value: [0.76, 0.76], interpolation: "bezier", bezier: [0, 0, 0.2, 1] },
                { timeMs: Math.min(textEndMs, dropMs + 260), value: [1.0, 1.0], interpolation: "bezier", bezier: [0.32, 0.94, 0.6, 1] },
              ],
              rotationDeg: 0,
              opacity: [
                { timeMs: dropMs, value: 0, interpolation: "linear" },
                { timeMs: Math.min(textEndMs, dropMs + 120), value: 1, interpolation: "linear" },
                { timeMs: Math.max(dropMs + 300, textEndMs - 220), value: 1, interpolation: "linear" },
                { timeMs: textEndMs, value: 0, interpolation: "linear" },
              ],
            },
            effects: [{ type: "neon_bloom", params: { intensity: 0.65, threshold: 0.72 } }],
          },
        ],
      },
      {
        trackId: "track_video_fg_cutout",
        type: "video",
        zIndex: 2,
        clips: fgClipAsset
          ? [
              {
                clipId: "clip_fg_subject",
                label: "FG Subject Depth Mask",
                assetId: fgClipAsset.assetId,
                timelineStartMs: dropMs,
                timelineEndMs: textEndMs,
                sourceInMs: 0,
                sourceOutMs: textEndMs - dropMs,
                depthMasking: {
                  enabled: true,
                  mode: "subject_depth",
                  matteAssetId: mediaRegistry.find((a) => a.type === "matte_video")?.assetId,
                  featherPx: 2.5,
                  textBehindSubjectGroupId: "grp_hero_drop",
                },
                transform: {
                  location: [width / 2, height / 2, 0],
                  scale: [1.04, 1.04],
                  rotationDeg: 0,
                  opacity: 1,
                },
              },
            ]
          : [],
      },
      {
        trackId: "track_audio_bgm",
        type: "audio",
        zIndex: 10,
        clips: [
          {
            clipId: "clip_audio_main",
            label: audioAssets[0]?.filename ?? "Master Music Bed",
            assetId: audioAssets[0]?.assetId,
            timelineStartMs: 0,
            timelineEndMs: durationMs,
            sourceInMs: 0,
            sourceOutMs: durationMs,
            audio: {
              volumeKeyframes: [
                { timeMs: 0, value: 0.85, interpolation: "linear" },
                { timeMs: dropMs, value: 1.0, interpolation: "linear" },
                { timeMs: Math.max(0, durationMs - 1000), value: 1.0, interpolation: "linear" },
                { timeMs: durationMs, value: 0.0, interpolation: "linear" },
              ],
              fadeInMs: 300,
              fadeOutMs: 1000,
              duckUnderTrackIds: sfxAssets.length > 0 ? ["track_sfx_hits"] : [],
            },
          },
        ],
      },
      {
        trackId: "track_sfx_hits",
        type: "sfx",
        zIndex: 11,
        clips: [
          {
            clipId: "clip_sfx_drop",
            label: "Synthesized Sub Bass Drop",
            assetId: sfxAssets[0]?.assetId,
            timelineStartMs: Math.max(0, dropMs - 80),
            timelineEndMs: Math.min(durationMs, dropMs + 1400),
            sourceInMs: 0,
            sourceOutMs: 1480,
            audio: {
              volumeKeyframes: [{ timeMs: Math.max(0, dropMs - 80), value: 1.1, interpolation: "linear" }],
            },
          },
        ],
      },
    ],
  };
}

export function buildSeedDatabase(): {
  projects: ProjectSummary[];
  jobs: RenderJobRecord[];
} {
  const proj1Id = deterministicUpperUuidV4("seed_v2_midnight_drift");
  const proj2Id = deterministicUpperUuidV4("seed_v2_titanium_chrono");
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 1000 * 60 * 48).toISOString();
  const cleanupDate = new Date(Date.now() + 1000 * 60 * 60 * 48).toISOString();

  const media1: MediaRegistryItem[] = [
    {
      assetId: "asset_drift_01",
      type: "video",
      uri: DEMO_POSTERS.drift,
      s3Key: "raw/demo/midnight_drift/tunnel_drift_4k.mp4",
      filename: "tunnel_drift_4k.mp4",
      durationMs: 12000,
      width: 1080,
      height: 1920,
      fps: 60,
      subjectBBox: { x: 0.14, y: 0.44, w: 0.72, h: 0.28, confidence: 0.96 },
    },
    {
      assetId: "asset_runner_02",
      type: "video",
      uri: DEMO_POSTERS.runner,
      s3Key: "raw/demo/midnight_drift/dusk_sprint_raw.mp4",
      filename: "dusk_sprint_raw.mp4",
      durationMs: 9500,
      width: 1080,
      height: 1920,
      fps: 60,
      subjectBBox: { x: 0.2, y: 0.36, w: 0.42, h: 0.46, confidence: 0.94 },
    },
    {
      assetId: "asset_bgm_01",
      type: "audio",
      uri: "sfx:builtin_night_drive_128bpm.wav",
      filename: "night_drive_128bpm.mp3",
      durationMs: 16000,
    },
    {
      assetId: "asset_sfx_01",
      type: "sfx",
      uri: "sfx:sub_bass_drop.wav",
      filename: "sub_drop_impact.wav",
      durationMs: 1400,
    },
  ];

  const bp1v2 = buildAutoProBlueprint({
    projectId: proj1Id,
    versionNumber: 2,
    title: "Midnight Tunnel Drift",
    editStyle: "velocity_phonk",
    aspectRatio: "9:16",
    fps: 60,
    durationMs: 12000,
    bpm: 128,
    mediaRegistry: media1,
    heroText: "VELOCITY",
    accentHexARGB: "#fff59e0b",
    shakeMag: 22,
    comboPreset: "phonk_dark_edit",
    lutPresetId: "lut_phonk_dark_teal",
  });

  const qa1v2: VisionQAReport = {
    pass: true,
    overallScore: 96,
    reviewer1Approved: true,
    reviewer2Approved: true,
    earlyExitTriggered: true,
    defects: [],
  };

  const logs1: AgencyPassLog[] = [
    {
      id: deterministicUpperUuidV4("log_1_l1"),
      projectId: proj1Id,
      passNumber: 1,
      checkpoint: "pre_render",
      agentRole: "leader_1_creative",
      agentLabel: "Leader 1 · Creative Director",
      modelUsed: "gemini-2.5-flash",
      verdict: "plan",
      score: 94,
      summary: "Hook opens with tunnel headlight sweep; 128 BPM beat drop hits VELOCITY text behind car silhouette.",
      fixTickets: [],
      createdAt: earlier,
    },
    {
      id: deterministicUpperUuidV4("log_1_l2"),
      projectId: proj1Id,
      passNumber: 1,
      checkpoint: "pre_render",
      agentRole: "leader_2_technical",
      agentLabel: "Leader 2 · Technical VFX & Audio",
      modelUsed: "gemini-2.0-flash",
      verdict: "plan",
      score: 95,
      summary: "Assigned Phonk Dark Edit combo, Phonk Dark Teal .cube LUT, WhipPan/CrossZoom gl-transitions, CRF 17, -14 LUFS.",
      fixTickets: [],
      createdAt: earlier,
    },
    {
      id: deterministicUpperUuidV4("log_1_r1"),
      projectId: proj1Id,
      passNumber: 1,
      checkpoint: "mid_render_proxy_480p",
      agentRole: "reviewer_1_strict",
      agentLabel: "Reviewer 1 · Strict QA (480p Proxy)",
      modelUsed: "gemini-2.5-flash",
      verdict: "ticket",
      score: 84,
      summary: "480p proxy frame #225 shows hero caption slightly low near roofline; shift Y to 0.34.",
      fixTickets: ["Lift VELOCITY drop title Y anchor to 0.34 normalized so car headlights remain unobstructed."],
      createdAt: earlier,
    },
    {
      id: deterministicUpperUuidV4("log_1_r1_pass"),
      projectId: proj1Id,
      passNumber: 2,
      checkpoint: "mid_render_proxy_480p",
      agentRole: "reviewer_1_strict",
      agentLabel: "Reviewer 1 · Strict QA (480p Proxy)",
      modelUsed: "gemini-2.5-flash",
      verdict: "approved",
      score: 96,
      summary: "Caption clearance fixed on 480p proxy sheet. Beat cuts feel tight and punchy — approved.",
      fixTickets: [],
      createdAt: now,
    },
    {
      id: deterministicUpperUuidV4("log_1_r2"),
      projectId: proj1Id,
      passNumber: 2,
      checkpoint: "post_render_vision",
      agentRole: "reviewer_2_strict",
      agentLabel: "Reviewer 2 · Strict QA (Final Vision)",
      modelUsed: "gemini-2.0-flash",
      verdict: "approved",
      score: 96,
      summary: "Native 1080p60 H.264 CRF 17, 320kbps AAC at -14 LUFS verified with zero clipping — early exit approved.",
      fixTickets: [],
      createdAt: now,
    },
  ];

  const v2: IrVersionRecord = {
    id: deterministicUpperUuidV4("ir_v2_drift_native"),
    projectId: proj1Id,
    versionNumber: 2,
    parentVersionNumber: 1,
    userPrompt: "Auto Pro dark phonk velocity edit with crisp beat drops and 3D title",
    beatsJson: bp1v2.audioBeatGrid,
    blueprintJson: bp1v2,
    qaScore: 96,
    qaReport: qa1v2,
    changeSummary: "Native 1080p60 MP4 · Phonk Dark Edit combo + Phonk Dark Teal LUT.",
    createdAt: now,
  };

  const media2: MediaRegistryItem[] = [
    {
      assetId: "asset_watch_01",
      type: "video",
      uri: DEMO_POSTERS.watch,
      s3Key: "raw/demo/calibre_09/chronograph_macro.mp4",
      filename: "chronograph_macro.mp4",
      durationMs: 10000,
      width: 1920,
      height: 1080,
      fps: 60,
    },
    {
      assetId: "asset_skyline_02",
      type: "image",
      uri: DEMO_POSTERS.skyline,
      s3Key: "raw/demo/calibre_09/twilight_skyline_plate.jpg",
      filename: "twilight_skyline_plate.jpg",
      durationMs: 6000,
      width: 1920,
      height: 1080,
    },
  ];

  const bp2v1 = buildAutoProBlueprint({
    projectId: proj2Id,
    versionNumber: 1,
    title: "Calibre 09 Promo",
    editStyle: "cinematic_3d",
    aspectRatio: "16:9",
    fps: 60,
    durationMs: 10000,
    bpm: 108,
    mediaRegistry: media2,
    heroText: "CALIBRE 09",
    accentHexARGB: "#fff8fafc",
    shakeMag: 6,
    comboPreset: "cinematic_3d_hook",
    lutPresetId: "lut_moody_cinema",
  });

  const qa2v1: VisionQAReport = {
    pass: true,
    overallScore: 94,
    reviewer1Approved: true,
    reviewer2Approved: true,
    earlyExitTriggered: true,
    defects: [],
  };

  const p2v1: IrVersionRecord = {
    id: deterministicUpperUuidV4("ir_v1_watch_native"),
    projectId: proj2Id,
    versionNumber: 1,
    parentVersionNumber: null,
    userPrompt: "Minimal luxury 16:9 showcase with brushed titanium 3D title and moody cinema LUT",
    beatsJson: bp2v1.audioBeatGrid,
    blueprintJson: bp2v1,
    qaScore: 94,
    qaReport: qa2v1,
    changeSummary: "Native 1080p60 MP4 · Cinematic 3D Hook + Moody Cinema LUT.",
    createdAt: earlier,
  };

  const projects: ProjectSummary[] = [
    {
      id: proj1Id,
      title: "Midnight Tunnel Drift",
      editStyle: "velocity_phonk",
      aspectRatio: "9:16",
      canvasWidth: 1080,
      canvasHeight: 1920,
      fps: 60,
      latestVersion: 2,
      posterUrl: DEMO_POSTERS.drift,
      finalMp4S3Key: "renders/demo/midnight_drift_v2_1080p60.mp4",
      durationMs: 12000,
      bpm: 128,
      qaScore: 96,
      maxTimeBudgetSec: 1200,
      rawCleanupAfter: cleanupDate,
      createdAt: earlier,
      updatedAt: now,
      versions: [v2],
      agencyLogs: logs1,
    },
    {
      id: proj2Id,
      title: "Calibre 09 Promo",
      editStyle: "cinematic_3d",
      aspectRatio: "16:9",
      canvasWidth: 1920,
      canvasHeight: 1080,
      fps: 60,
      latestVersion: 1,
      posterUrl: DEMO_POSTERS.watch,
      finalMp4S3Key: "renders/demo/calibre_09_v1_1080p60.mp4",
      durationMs: 10000,
      bpm: 108,
      qaScore: 94,
      maxTimeBudgetSec: 1800,
      rawCleanupAfter: cleanupDate,
      createdAt: earlier,
      updatedAt: earlier,
      versions: [p2v1],
      agencyLogs: [],
    },
  ];

  const jobId = deterministicUpperUuidV4("seed_v2_job_drift");
  const jobs: RenderJobRecord[] = [
    {
      id: jobId,
      projectId: proj1Id,
      projectTitle: "Midnight Tunnel Drift",
      irVersionNumber: 2,
      status: "completed",
      timeBudgetSec: 1200,
      currentStage: "STAGE_7_COMPLETE",
      progressPct: 100,
      runnerType: "github_actions",
      qaScore: 96,
      qaReport: qa1v2,
      agencyLogs: logs1,
      directorEngine: "VeloxCut Agency (gemini-2.5-flash parallel)",
      proxyReady: true,
      startedAt: earlier,
      completedAt: now,
      createdAt: earlier,
      checkpoints: [
        {
          id: deterministicUpperUuidV4("v2_cp_1"),
          jobId,
          stage: "STAGE_1_PREFLIGHT",
          qaPassNumber: 0,
          completedStages: ["STAGE_1_PREFLIGHT"],
          artifactUrls: {},
          budgetConsumedSec: 6,
          message: "Upfront Pre-Flight Asset Inspection cleared (2 videos + BGM + built-in SFX).",
          createdAt: earlier,
        },
        {
          id: deterministicUpperUuidV4("v2_cp_2"),
          jobId,
          stage: "STAGE_2_AGENCY_LEADERS",
          qaPassNumber: 0,
          completedStages: ["STAGE_1_PREFLIGHT", "STAGE_2_AGENCY_LEADERS"],
          artifactUrls: {},
          budgetConsumedSec: 19,
          message: "Leader 1 & Leader 2 generated v3.0.0 native MP4 blueprint in parallel.",
          createdAt: earlier,
        },
        {
          id: deterministicUpperUuidV4("v2_cp_3"),
          jobId,
          stage: "STAGE_3_QA_PRE_RENDER",
          qaPassNumber: 1,
          completedStages: ["STAGE_1_PREFLIGHT", "STAGE_2_AGENCY_LEADERS", "STAGE_3_QA_PRE_RENDER"],
          artifactUrls: {},
          budgetConsumedSec: 28,
          message: "Checkpoint 1 passed: beat alignment, text bounds, and LUT profile verified.",
          createdAt: earlier,
        },
        {
          id: deterministicUpperUuidV4("v2_cp_4"),
          jobId,
          stage: "STAGE_4_PROXY_480P_GATE",
          qaPassNumber: 2,
          completedStages: [
            "STAGE_1_PREFLIGHT",
            "STAGE_2_AGENCY_LEADERS",
            "STAGE_3_QA_PRE_RENDER",
            "STAGE_4_PROXY_480P_GATE",
          ],
          artifactUrls: {},
          budgetConsumedSec: 52,
          message: "Checkpoint 2 (480p proxy preview): Reviewer 1 caught caption Y offset, Leader 2 fixed, approved.",
          createdAt: earlier,
        },
        {
          id: deterministicUpperUuidV4("v2_cp_5"),
          jobId,
          stage: "STAGE_5_NATIVE_1080P60_RENDER",
          qaPassNumber: 2,
          completedStages: [
            "STAGE_1_PREFLIGHT",
            "STAGE_2_AGENCY_LEADERS",
            "STAGE_3_QA_PRE_RENDER",
            "STAGE_4_PROXY_480P_GATE",
            "STAGE_5_NATIVE_1080P60_RENDER",
          ],
          artifactUrls: {},
          budgetConsumedSec: 84,
          message: "Encoded 1080p 60fps H.264 CRF 17 (+faststart) with 320kbps AAC at -14 LUFS.",
          createdAt: earlier,
        },
        {
          id: deterministicUpperUuidV4("v2_cp_6"),
          jobId,
          stage: "STAGE_6_QA_POST_RENDER",
          qaPassNumber: 2,
          completedStages: [
            "STAGE_1_PREFLIGHT",
            "STAGE_2_AGENCY_LEADERS",
            "STAGE_3_QA_PRE_RENDER",
            "STAGE_4_PROXY_480P_GATE",
            "STAGE_5_NATIVE_1080P60_RENDER",
            "STAGE_6_QA_POST_RENDER",
          ],
          artifactUrls: {},
          budgetConsumedSec: 96,
          message: "Checkpoint 3 (Final Vision QA): both Strict Reviewers approved — early exit triggered.",
          createdAt: now,
        },
        {
          id: deterministicUpperUuidV4("v2_cp_7"),
          jobId,
          stage: "STAGE_7_COMPLETE",
          qaPassNumber: 2,
          completedStages: [
            "STAGE_1_PREFLIGHT",
            "STAGE_2_AGENCY_LEADERS",
            "STAGE_3_QA_PRE_RENDER",
            "STAGE_4_PROXY_480P_GATE",
            "STAGE_5_NATIVE_1080P60_RENDER",
            "STAGE_6_QA_POST_RENDER",
            "STAGE_7_COMPLETE",
          ],
          artifactUrls: { mp4Key: "renders/demo/midnight_drift_v2_1080p60.mp4" },
          budgetConsumedSec: 98,
          message: "Saved final MP4 to private Backblaze B2; raw clips scheduled for 48h auto-cleanup.",
          createdAt: now,
        },
      ],
    },
  ];

  return { projects, jobs };
}
