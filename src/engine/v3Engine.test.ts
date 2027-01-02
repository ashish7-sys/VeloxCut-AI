import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EASING_PRESETS,
  evaluateCubicBezier,
  evaluateKeyframes,
  evaluateSpeedCurve,
  getActiveKeyframeSegment,
  getClipDurationSec,
  SPEED_CURVE_PRESETS,
  upsertKeyframe,
} from "./keyframeEngine";
import {
  buildAiEditedBlueprint,
  convertAiProjectToEditorBlueprint,
  createStarterManualBlueprint,
  recalcTimeline,
} from "./handoffConverter";
import {
  formatDurationLabel,
  getSafeImageThumb,
  isAudioFile,
  isVideoFile,
} from "./mediaProbe";
import { buildAutoProBlueprint } from "../../server/sampleData";
import type { ProjectSummary } from "../types/blueprint";
import {
  detectGeminiKeyType,
  EYE_REVEAL_LOCK_MS,
  maskApiKey,
} from "../auth/byokVerification";
import {
  CURRENT_APP_VERSION,
  CURRENT_OTA_VERSION,
} from "../sync/liveAssetSync";
import {
  GEMINI_FREE_TIER_MODELS,
  parseGoogleApiError,
} from "../../server/agencyOrchestrator";
import {
  applyEasing,
  CAPCUT_SPEED_CURVES,
  captureLiveClipTransform,
  computeAnimationTransform,
  evaluateChromaKeyPixel,
  evaluateClipTransform,
  shouldShowGraphsButton,
  snapToFrameSec,
  toggleKeyframeAtTime,
  upsertTransformKeyframes,
} from "./capcutKeyframeEngine";
import {
  clearMemoryMediaStoreForTests,
  getMediaBlob,
  rehydrateBlueprintMediaUrls,
  saveMediaBlob,
} from "./mediaBlobStore";
import {
  build3DExtrusionTextShadow,
  buildTextCssShadow,
  buildTextModePresetPatch,
  CAPCUT_TEXT_FONTS,
  evaluateTextAnimationState,
  getActiveCaptionWordIndex,
  hexToRgba,
  resolveFontCssStack,
  TEXT_ANIM_IN,
  TEXT_ANIM_LOOP,
  TEXT_ANIM_OUT,
  TEXT_ANIM_PREVIEW_CLASS,
} from "./textEngine";
import {
  computeContainDrawRect,
  computeCropSourceRect,
  resolveLutUniformTint,
} from "./webglVideoRenderer";
import {
  applyKeyframeAwareTransformPatch,
  clampCropRect,
  collectClipKeyframeTimesSec,
  computeAspectPresetCrop,
  findNearestClipKeyframeSec,
  findNearestKeyframe,
  getKeyframeSnapToleranceMs,
  removeClipKeyframesNearTime,
} from "./keyframeSnapHelper";
import {
  BUILTIN_EFFECTS_CATALOG,
  cacheOfflineAsset,
  clearOfflineAssets,
  downloadEffectForOffline,
  getOfflineAsset,
  getOfflineEffectIds,
  listOfflineAssetIds,
  seedDefaultOfflineEffects,
} from "./offlineEffectStore";
import {
  evalChromaKeyHybrid,
  evalCubicBezierHybrid,
  getActiveEngineBackend,
  getActiveEngineVersion,
  initVeloxWasmBridge,
} from "./wasmBridge";
import {
  buildCssFilterFromAdjust,
  computeContinuousEffectPhase,
  DEFAULT_COLOR_ADJUSTMENTS,
} from "./shaders";
import {
  appendClipsSequentially,
  buildRecorderCandidates,
  estimateFileSizeMb,
  getBitrateBps,
  getEncoderFallbackLadder,
  getExportDimensions,
  isEncoderConfigUnsupportedError,
  normalizeExportResolution,
  pickAvcLevelHex,
  toEvenDimension,
  unwrapRecorderError,
} from "./localVideoExporter";

describe("VeloxCut v3 Keyframe & Graph Engine", () => {
  it("evaluates linear and out-expo cubic-bezier accurately", () => {
    assert.ok(Math.abs(evaluateCubicBezier(0.5, EASING_PRESETS.linear) - 0.5) < 0.01);
    const outExpoMid = evaluateCubicBezier(0.5, EASING_PRESETS["out-expo"]);
    assert.ok(outExpoMid > 0.8, `Expected out-expo(0.5) > 0.8, got ${outExpoMid}`);
    assert.equal(evaluateCubicBezier(0, EASING_PRESETS["beat-bounce"]), 0);
    assert.equal(evaluateCubicBezier(1, EASING_PRESETS["beat-bounce"]), 1);
  });

  it("evaluates keyframe tracks and detects active segment for Graphs button glow", () => {
    const kfs = [
      { id: "k1", timeSec: 0, value: 1.0, easingToNext: "out-expo" as const },
      { id: "k2", timeSec: 2, value: 2.0, easingToNext: "linear" as const },
    ];
    assert.equal(evaluateKeyframes(kfs, 0, 1), 1.0);
    assert.equal(evaluateKeyframes(kfs, 2, 1), 2.0);
    const mid = evaluateKeyframes(kfs, 1, 1);
    assert.ok(mid > 1.75 && mid < 2.0, `Expected eased mid value near 2.0, got ${mid}`);
    assert.ok(getActiveKeyframeSegment(kfs, 1.0) !== null);
    assert.equal(getActiveKeyframeSegment(kfs, 3.5), null);
  });

  it("upserts keyframes cleanly and evaluates speed curves", () => {
    const added = upsertKeyframe([], 1.25, 1.5, "beat-bounce");
    assert.equal(added.length, 1);
    const replaced = upsertKeyframe(added, 1.26, 1.8, "beat-bounce");
    assert.equal(replaced.length, 1);
    assert.equal(replaced[0].value, 1.8);

    const midBullet = evaluateSpeedCurve(SPEED_CURVE_PRESETS.Bullet, 0.5);
    assert.equal(midBullet, 0.3);
    assert.equal(getClipDurationSec(0, 4, 2), 2);
  });
});

describe("VeloxCut v3 Handoff Converter", () => {
  it("creates starter manual blueprint and recalculates timeline sequentially", () => {
    const bp = createStarterManualBlueprint({
      ownerUid: "u1",
      title: "Test Manual Cut",
      aspectRatio: "9:16",
      mediaFiles: [
        { filename: "shot1.mp4", type: "video", durationMs: 4000 },
        { filename: "shot2.png", type: "image", durationMs: 3000 },
        { filename: "beat.mp3", type: "audio", durationMs: 7000 },
      ],
    });
    assert.equal(bp.schemaVersion, "3.0.0");
    assert.equal(bp.sourceOrigin, "manual");
    assert.equal(bp.videoTrack.length, 2);
    assert.equal(bp.audioTrack.length, 1);
    assert.equal(bp.videoTrack[0].timelineStartSec, 0);
    assert.equal(bp.videoTrack[1].timelineStartSec, 4);
    assert.equal(bp.totalDurationSec, 7);

    const recalc = recalcTimeline([bp.videoTrack[1], bp.videoTrack[0]]);
    assert.equal(recalc.clips[0].timelineStartSec, 0);
    assert.equal(recalc.clips[1].timelineStartSec, 3);
  });

  it("converts completed AI project faithfully to editable EditorBlueprint with FX, text, LUT & SFX", () => {
    const ir = buildAutoProBlueprint({
      projectId: "proj_ai_1",
      versionNumber: 1,
      title: "Night Drift",
      editStyle: "velocity_phonk",
      aspectRatio: "9:16",
      width: 1080,
      height: 1920,
      fps: 60,
      durationMs: 12000,
      bpm: 132,
      mediaRegistry: [
        {
          assetId: "a1",
          type: "video",
          uri: "/src/assets/images/clip_drift_night_1798542004652.jpg",
          filename: "drift.mp4",
          durationMs: 12000,
        },
      ],
      heroText: "DRIFT",
      accentHexARGB: "#ff22d3ee",
      shakeMag: 18,
      comboPreset: "phonk_dark_edit",
      lutPresetId: "lut_phonk_dark_teal",
    });

    const summary: ProjectSummary = {
      id: "proj_ai_1",
      title: "Night Drift",
      editStyle: "velocity_phonk",
      aspectRatio: "9:16",
      canvasWidth: 1080,
      canvasHeight: 1920,
      fps: 60,
      latestVersion: 1,
      posterUrl: "/src/assets/images/clip_drift_night_1798542004652.jpg",
      durationMs: 12000,
      bpm: 132,
      qaScore: 95,
      maxTimeBudgetSec: 1200,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      agencyLogs: [],
      versions: [
        {
          id: "v1",
          projectId: "proj_ai_1",
          versionNumber: 1,
          parentVersionNumber: null,
          userPrompt: "Hard phonk drift edit",
          beatsJson: ir.audioBeatGrid,
          blueprintJson: ir,
          qaScore: 95,
          qaReport: {
            pass: true,
            overallScore: 95,
            reviewer1Approved: true,
            reviewer2Approved: true,
            earlyExitTriggered: true,
            defects: [],
          },
          changeSummary: "Initial v1",
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const editorBp = convertAiProjectToEditorBlueprint(summary, "owner_1");
    assert.equal(editorBp.sourceOrigin, "ai-edit-handoff");
    assert.ok(editorBp.videoTrack.length >= 1);
    assert.ok(editorBp.effectTrack.length >= 2);
    assert.ok(editorBp.adjustmentTrack.length >= 1);
    assert.ok(editorBp.audioTrack.length >= 2);
    assert.equal(editorBp.adjustmentTrack[0].adjustments.lutId, "lut_phonk_dark_teal");
    assert.ok(editorBp.audioTrack[0].beatTimestampsSec.length > 0);
  });
});

describe("VeloxCut v3.1 BYOK Verification & Security Helpers", () => {
  it("detects valid AIza and AQ. Gemini keys and rejects invalid formats", () => {
    assert.equal(detectGeminiKeyType("AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q"), "AIza");
    assert.equal(detectGeminiKeyType("  AQ.Ab8RN6K1x2y3z4A5b6C7d8E9f0G1h2I3j  "), "AQ");
    assert.equal(detectGeminiKeyType("AIzaShort"), null);
    assert.equal(detectGeminiKeyType("sk-openai123456789012345678901234567890"), null);
    assert.equal(detectGeminiKeyType(""), null);
  });

  it("masks API keys safely and locks eye reveal to 60 seconds", () => {
    const masked = maskApiKey("AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q");
    assert.ok(masked.startsWith("AIzaSy"));
    assert.ok(masked.endsWith("p6Q") || masked.endsWith("5p6Q"));
    assert.ok(masked.includes("••••"));
    assert.equal(maskApiKey("short"), "••••••••••");
    assert.equal(EYE_REVEAL_LOCK_MS, 60_000);
  });

  it("exposes aligned v3.1 app and OTA bundle versions", () => {
    assert.equal(CURRENT_APP_VERSION, "3.1.0");
    assert.equal(CURRENT_OTA_VERSION, "3.1.0");
  });

  it("restricts Gemini models strictly to free-tier models with fallback", () => {
    assert.deepEqual([...GEMINI_FREE_TIER_MODELS], [
      "gemini-2.5-flash",
      "gemini-2.0-flash",
    ]);
  });

  it("parses exact Google API HTTP status codes and messages", () => {
    const e400 = parseGoogleApiError(
      400,
      JSON.stringify({
        error: { code: 400, status: "INVALID_ARGUMENT", message: "API key not valid." },
      }),
    );
    assert.equal(e400.httpStatus, 400);
    assert.equal(e400.errorCode, "INVALID_KEY");
    assert.ok(e400.formattedMessage.includes("400 Invalid Key (INVALID_ARGUMENT): API key not valid."));

    const e403 = parseGoogleApiError(
      403,
      JSON.stringify({
        error: { code: 403, status: "PERMISSION_DENIED", message: "API disabled in project." },
      }),
    );
    assert.equal(e403.httpStatus, 403);
    assert.equal(e403.errorCode, "PERMISSION_DENIED");
    assert.ok(e403.formattedMessage.includes("403 Permission Denied"));

    const e404 = parseGoogleApiError(
      404,
      JSON.stringify({
        error: { code: 404, status: "NOT_FOUND", message: "Model missing." },
      }),
    );
    assert.equal(e404.httpStatus, 404);
    assert.equal(e404.errorCode, "MODEL_NOT_FOUND");

    const e429 = parseGoogleApiError(
      429,
      JSON.stringify({
        error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded." },
      }),
    );
    assert.equal(e429.httpStatus, 429);
    assert.equal(e429.errorCode, "QUOTA_EXCEEDED");
    assert.ok(e429.formattedMessage.includes("429 Quota Exceeded"));
  });
});

describe("VeloxCut Hybrid C++/TS Engine, Offline Cache & WASM Bridge", () => {
  it("exposes all six CapCut speed curve presets with valid endpoints", () => {
    const requiredCurves = [
      "Montage",
      "Hero",
      "Bullet",
      "Jump Cut",
      "Flash In",
      "Flash Out",
    ];
    for (const name of requiredCurves) {
      const pts = CAPCUT_SPEED_CURVES[name];
      assert.ok(Array.isArray(pts) && pts.length >= 2, `Missing curve ${name}`);
      assert.equal(pts[0].progress, 0);
      assert.equal(pts[pts.length - 1].progress, 1);
    }
    assert.ok(evaluateSpeedCurve(CAPCUT_SPEED_CURVES.Hero, 0.55) < 0.4);
  });

  it("snaps playhead timestamps to frame boundaries and keys chroma pixels with spill suppression", () => {
    assert.equal(snapToFrameSec(1.016, 30), 1);
    assert.ok(Math.abs(snapToFrameSec(1.017, 60) - 1.0166666667) < 0.001);

    const keyedBg = evaluateChromaKeyPixel(0.05, 0.95, 0.08, 0.0, 1.0, 0.0, 0.35, 0.15, 0.4);
    assert.ok(keyedBg.a < 0.05, `Expected pure green background to be keyed out, got alpha ${keyedBg.a}`);

    const foreground = evaluateChromaKeyPixel(0.9, 0.2, 0.2, 0.0, 1.0, 0.0, 0.35, 0.15, 0.4);
    assert.ok(foreground.a > 0.95, `Expected red foreground to remain opaque, got alpha ${foreground.a}`);
  });

  it("stores, lists, retrieves, and clears offline effects via in-memory fallback", async () => {
    await clearOfflineAssets();
    assert.equal((await listOfflineAssetIds()).size, 0);

    await cacheOfflineAsset("fx_glitch", "effect", "Glitch Slice", { intensity: 0.7 });
    const ids = await listOfflineAssetIds();
    assert.equal(ids.has("fx_glitch"), true);

    const loaded = await getOfflineAsset("fx_glitch");
    assert.ok(loaded);
    assert.equal(loaded.name, "Glitch Slice");
    assert.deepEqual(JSON.parse(loaded.payloadJson), { intensity: 0.7 });

    await clearOfflineAssets();
    assert.equal(await getOfflineAsset("fx_glitch"), null);
  });

  it("defaults safely to ts-webgl2 backend without missing-WASM failures", async () => {
    const backend = await initVeloxWasmBridge(false);
    assert.equal(backend, "ts-webgl2");
    assert.equal(getActiveEngineBackend(), "ts-webgl2");
    assert.equal(getActiveEngineVersion(), "velox-ts-webgl2/3.1.0");
    assert.ok(Math.abs(evalCubicBezierHybrid(0.5, EASING_PRESETS.linear) - 0.5) < 0.01);
    const ck = evalChromaKeyHybrid(0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.35, 0.15, 0.4);
    assert.equal(ck.a, 0);
  });

  it("evaluates and toggles CapCut keyframe transforms and seeds offline catalog", async () => {
    assert.ok(applyEasing(0.5, "montage") > 0.9);
    assert.equal(applyEasing(0.5, "linear"), 0.5);

    const kfs = toggleKeyframeAtTime([], 500, { scale: 1.0, x: 0 });
    assert.equal(kfs.length, 1);
    const kfs2 = toggleKeyframeAtTime(kfs, 1500, { scale: 2.0, x: 0.4 });
    assert.equal(kfs2.length, 2);

    const mid = evaluateClipTransform(kfs2, 1000);
    assert.ok(mid.scale > 1.4 && mid.scale < 1.6);
    assert.equal(mid.hasKeyframeAtCurrentTime, false);

    const removed = toggleKeyframeAtTime(kfs2, 500);
    assert.equal(removed.length, 1);

    await clearOfflineAssets();
    await seedDefaultOfflineEffects();
    const seededIds = await getOfflineEffectIds();
    assert.equal(seededIds.has("fx_velocity_impact"), true);

    const uncached = BUILTIN_EFFECTS_CATALOG.find((fx) => !fx.isDownloaded);
    assert.ok(uncached);
    const downloaded = await downloadEffectForOffline(uncached);
    assert.equal(downloaded.isDownloaded, true);
    assert.equal((await getOfflineEffectIds()).has(uncached.id), true);
  });

  it("computes IN/OUT/COMBO clip animation transforms cleanly", () => {
    const idle = computeAnimationTransform("None", "None", "None", 1.0, 4.0);
    assert.equal(idle.scale, 1);
    assert.equal(idle.opacity, 1);
    assert.equal(idle.tx, 0);
    assert.equal(idle.ty, 0);

    const zoomInStart = computeAnimationTransform("Zoom In", "None", "None", 0.05, 4.0);
    assert.ok(zoomInStart.scale < 0.9, `Expected Zoom In start scale < 0.9, got ${zoomInStart.scale}`);
    assert.ok(zoomInStart.opacity < 1, `Expected Zoom In start opacity < 1, got ${zoomInStart.opacity}`);

    const fadeOutEnd = computeAnimationTransform("None", "Fade Out", "None", 3.9, 4.0);
    assert.ok(fadeOutEnd.opacity < 0.35, `Expected Fade Out end opacity < 0.35, got ${fadeOutEnd.opacity}`);

    const flashExit = computeAnimationTransform("None", "Flash Exit", "None", 3.7, 4.0);
    assert.ok(flashExit.flash > 0.2, `Expected Flash Exit flash > 0.2, got ${flashExit.flash}`);

    const pendulum = computeAnimationTransform("None", "None", "Pendulum 3D", 1.0, 4.0);
    assert.ok(Math.abs(pendulum.rotationDeg) > 4, `Expected Pendulum 3D rotation > 4deg, got ${pendulum.rotationDeg}`);
  });

  it("shows contextual Graphs button ONLY when clip selected, >=2 keyframes, and playhead strictly between them", () => {
    assert.equal(shouldShowGraphsButton(null, 1.0), false);

    const oneKf = {
      timelineStartSec: 2,
      keyframes: {
        scale: [{ id: "k1", timeSec: 0.5, value: 1.0, easingToNext: "linear" }],
      },
    };
    assert.equal(shouldShowGraphsButton(oneKf, 2.5), false);

    const twoKfs = {
      timelineStartSec: 2,
      keyframes: {
        scale: [
          { id: "k1", timeSec: 0.5, value: 1.0, easingToNext: "out-expo" },
          { id: "k2", timeSec: 2.5, value: 1.5, easingToNext: "linear" },
        ],
      },
    };
    // Before first keyframe
    assert.equal(shouldShowGraphsButton(twoKfs, 2.2), false);
    // Exactly on first keyframe
    assert.equal(shouldShowGraphsButton(twoKfs, 2.5), false);
    // Strictly between keyframes
    assert.equal(shouldShowGraphsButton(twoKfs, 3.5), true);
    // After last keyframe
    assert.equal(shouldShowGraphsButton(twoKfs, 4.8), false);
  });

  it("loops stretched shader effects continuously using modulo phase without freezing", () => {
    const startPhase = computeContinuousEffectPhase(1.0, 1.0, 2.0);
    assert.equal(startPhase.loopIndex, 0);
    assert.equal(startPhase.loopTimeSec, 0);
    assert.equal(startPhase.phase, 0);

    const exactLoop = computeContinuousEffectPhase(3.0, 1.0, 2.0);
    assert.equal(exactLoop.loopIndex, 1);
    assert.equal(exactLoop.loopTimeSec, 0);
    assert.equal(exactLoop.phase, 0);

    const stretched = computeContinuousEffectPhase(6.0, 1.0, 2.0);
    assert.equal(stretched.loopIndex, 2);
    assert.ok(Math.abs(stretched.loopTimeSec - 1.0) < 1e-6);
    assert.ok(Math.abs(stretched.phase - 0.5) < 1e-6);
    assert.ok(Math.abs(stretched.localTimeSec - 5.0) < 1e-6);
  });

  it("scales LUT filter CSS contribution proportionally to lutIntensity", () => {
    const zero = buildCssFilterFromAdjust({
      ...DEFAULT_COLOR_ADJUSTMENTS,
      lutId: "lut_phonk_dark_teal",
      lutIntensity: 0,
    });
    assert.equal(zero, "brightness(1.00) contrast(1.00) saturate(1.00)");

    const half = buildCssFilterFromAdjust({
      ...DEFAULT_COLOR_ADJUSTMENTS,
      lutId: "lut_phonk_dark_teal",
      lutIntensity: 0.5,
    });
    const full = buildCssFilterFromAdjust({
      ...DEFAULT_COLOR_ADJUSTMENTS,
      lutId: "lut_phonk_dark_teal",
      lutIntensity: 1,
    });
    assert.ok(half !== zero && half !== full, "Expected 0.5 intensity to blend between zero and full");
    assert.ok(full.includes("contrast(") && full.includes("saturate("));
  });

  it("computes accurate offline export dimensions, bitrates, and estimated MB", () => {
    assert.deepEqual(getExportDimensions("480p", "9:16"), { width: 480, height: 854 });
    assert.deepEqual(getExportDimensions("1080p", "1:1"), { width: 1080, height: 1080 });
    assert.deepEqual(getExportDimensions("2K", "16:9"), { width: 2560, height: 1440 });
    assert.deepEqual(getExportDimensions("4K", "9:16"), { width: 2160, height: 3840 });
    assert.equal(toEvenDimension(853), 854);

    assert.equal(normalizeExportResolution("2k"), "2K");
    assert.equal(normalizeExportResolution("4k"), "4K");
    assert.equal(getBitrateBps("1080p", "low"), 7_200_000);
    assert.equal(getBitrateBps("1080p", "recommended"), 12_000_000);
    assert.equal(getBitrateBps("1080p", "high"), 18_000_000);

    const estLow = estimateFileSizeMb(10, "1080p", "low");
    const estRec = estimateFileSizeMb(10, "1080p", "recommended");
    const estHigh = estimateFileSizeMb(10, "1080p", "high");
    assert.ok(estLow < estRec && estRec < estHigh, `Expected ${estLow} < ${estRec} < ${estHigh}`);
  });

  it("picks valid H.264 levels and builds safe encoder fallback candidates", () => {
    assert.equal(pickAvcLevelHex(480, 854, 30), "1F");
    assert.equal(pickAvcLevelHex(720, 1280, 30), "1F");
    assert.equal(pickAvcLevelHex(1080, 1920, 30), "28");
    assert.equal(pickAvcLevelHex(1080, 1920, 60), "2A");
    assert.equal(pickAvcLevelHex(1440, 2560, 30), "32");
    assert.equal(pickAvcLevelHex(2160, 3840, 30), "33");
    assert.equal(pickAvcLevelHex(2160, 3840, 60), "34");

    const candidates = buildRecorderCandidates(true, 1080, 1920, 30);
    assert.ok(candidates.some((c) => c.mimeType === "video/mp4;codecs=avc1.640028,mp4a.40.2"));
    assert.ok(!candidates.some((c) => c.mimeType.includes("avc1.42E01E")));
    assert.ok(candidates.some((c) => !c.withAudio && c.mimeType === "video/webm;codecs=vp8"));
    assert.equal(candidates[candidates.length - 1].mimeType, "");
    assert.equal(candidates[candidates.length - 1].omitBitrate, true);

    const err = unwrapRecorderError({
      error: new Error("The given encoder configuration is not supported by the encoder."),
    });
    assert.equal(isEncoderConfigUnsupportedError(err), true);
    assert.equal(isEncoderConfigUnsupportedError(new Error("Network timeout")), false);

    const ladder = getEncoderFallbackLadder("4K", 60, "9:16");
    assert.equal(ladder[0].resolution, "4K");
    assert.equal(ladder[0].fps, 60);
    assert.equal(ladder[0].downscaled, false);
    assert.ok(ladder.some((a) => a.resolution === "1080p" && a.fps === 30 && a.downscaled));
    assert.ok(ladder.some((a) => a.resolution === "720p" && a.fps === 30 && a.downscaled));
    assert.ok(ladder[ladder.length - 1].resolution === "480p");
  });

  it("appends Timeline + clips sequentially and extends total duration", () => {
    const starter = createStarterManualBlueprint({
      ownerUid: "u_append",
      title: "Append Test",
      aspectRatio: "9:16",
      mediaFiles: [{ filename: "a.mp4", type: "video", durationMs: 4000 }],
    });
    const extraClip = {
      ...starter.videoTrack[0],
      id: "clip_photo_1",
      label: "photo1",
      mediaType: "image" as const,
      sourceDurationSec: 3,
      trimStartSec: 0,
      trimEndSec: 3,
      timelineStartSec: 0,
    };
    const res = appendClipsSequentially(starter.videoTrack, [extraClip]);
    assert.equal(res.clips.length, 2);
    assert.equal(res.clips[0].timelineStartSec, 0);
    assert.equal(res.clips[1].timelineStartSec, 4);
    assert.equal(res.totalDurationSec, 7);
  });
});

describe("VeloxCut Media Probe & Background AI Edit Blueprint", () => {
  it("detects video and audio files by MIME type or extension", () => {
    assert.equal(isVideoFile({ type: "video/mp4", name: "clip" }), true);
    assert.equal(isVideoFile({ type: "", name: "gallery_item.MOV" }), true);
    assert.equal(isVideoFile("https://cdn.example.com/a.webm?token=1"), true);
    assert.equal(isVideoFile({ type: "image/jpeg", name: "photo.jpg" }), false);

    assert.equal(isAudioFile({ type: "audio/mpeg", name: "song" }), true);
    assert.equal(isAudioFile({ type: "", name: "drop.m4a" }), true);
    assert.equal(isAudioFile({ type: "video/mp4", name: "clip.mp4" }), false);
  });

  it("never exposes video blob URLs to <img> tags via getSafeImageThumb", () => {
    assert.equal(
      getSafeImageThumb({
        previewUrl: "blob:http://localhost/abc123",
        mediaType: "video",
      }),
      undefined,
    );
    assert.equal(
      getSafeImageThumb({
        previewUrl: "blob:http://localhost/abc123",
        thumbnailUrl: "data:image/jpeg;base64,/9j/4AAQ",
        mediaType: "video",
      }),
      "data:image/jpeg;base64,/9j/4AAQ",
    );
    assert.equal(
      getSafeImageThumb({
        previewUrl: "blob:http://localhost/img123",
        mediaType: "image",
      }),
      "blob:http://localhost/img123",
    );
    assert.equal(formatDurationLabel(65000, "video"), "01:05");
    assert.equal(formatDurationLabel(4000, "image"), "Photo");
  });

  it("builds a complete editable EditorBlueprint for AI Projects tab", () => {
    const bp = buildAiEditedBlueprint({
      ownerUid: "u_ai",
      title: "Phonk Drift AI",
      prompt: "Phonk Velocity Beat Sync",
      aspectRatio: "4:5",
      resolution: "2k",
      fps: 60,
      mediaFiles: [
        {
          filename: "drift.mp4",
          type: "video",
          durationMs: 7500,
          previewUrl: "blob:http://localhost/drift",
          thumbnailUrl: "data:image/jpeg;base64,thumb1",
          thumbnails: ["data:image/jpeg;base64,thumb1", "data:image/jpeg;base64,thumb2"],
        },
        {
          filename: "still.jpg",
          type: "image",
          durationMs: 4000,
          previewUrl: "blob:http://localhost/still",
        },
      ],
    });

    assert.equal(bp.sourceOrigin, "ai-edit-handoff");
    assert.equal(bp.aspectRatio, "4:5");
    assert.equal(bp.resolution, "2k");
    assert.equal(bp.fps, 60);
    assert.equal(bp.videoTrack.length, 2);
    assert.equal(bp.videoTrack[0].mediaType, "video");
    assert.equal(bp.videoTrack[0].thumbnails?.length, 2);
    assert.equal(bp.posterUrl, "data:image/jpeg;base64,thumb1");
    assert.ok(bp.effectTrack.length >= 2);
    assert.ok(bp.adjustmentTrack.length >= 1);
    assert.ok(bp.audioTrack.length >= 1);
    assert.ok(bp.textTrack.length >= 1);
    assert.ok(bp.videoTrack[0].transitionOut !== undefined);
  });
});

describe("VeloxCut Persistent Media, Live Keyframe Capture & CapCut Text Engine", () => {
  it("persists and rehydrates blueprint media blobs across reload without losing mediaId", async () => {
    clearMemoryMediaStoreForTests();
    const fakeBlob = new Blob(["velox-video-bytes"], { type: "video/mp4" });
    await saveMediaBlob(fakeBlob, { mediaId: "media_test_1", filename: "clip1.mp4" });

    const retrieved = await getMediaBlob("media_test_1");
    assert.ok(retrieved instanceof Blob);
    assert.equal(retrieved.type, "video/mp4");
    assert.equal(retrieved.size, fakeBlob.size);

    const bp = createStarterManualBlueprint({
      ownerUid: "u_persist",
      title: "Reload Test",
      aspectRatio: "9:16",
      mediaFiles: [
        {
          filename: "clip1.mp4",
          type: "video",
          durationMs: 4000,
          mediaId: "media_test_1",
          previewUrl: "blob:expired-old-url",
        },
        {
          filename: "missing.mp4",
          type: "video",
          durationMs: 3000,
          mediaId: "media_nonexistent",
          previewUrl: "blob:still-missing",
        },
      ],
    });

    const result = await rehydrateBlueprintMediaUrls(bp);
    assert.equal(result.restoredCount, 1);
    assert.equal(result.missingCount, 1);
    assert.equal(result.blueprint.videoTrack[0].mediaId, "media_test_1");
    assert.ok(result.blueprint.videoTrack[0].previewUrl?.startsWith("blob:"));
    assert.notEqual(result.blueprint.videoTrack[0].previewUrl, "blob:expired-old-url");
    // Missing mediaId must degrade gracefully without throwing
    assert.equal(result.blueprint.videoTrack[1].previewUrl, "blob:still-missing");
    clearMemoryMediaStoreForTests();
  });

  it("captures exact live zoomed/panned/rotated transform on ◇+ instead of resetting to scale 1", () => {
    const bp = createStarterManualBlueprint({
      ownerUid: "u_kf_live",
      title: "Live KF",
      aspectRatio: "9:16",
      mediaFiles: [{ filename: "a.mp4", type: "video", durationMs: 5000 }],
    });
    const clip = {
      ...bp.videoTrack[0],
      transform: { x: 42, y: -18, scale: 2.15, rotationDeg: 12.5, flipX: false, flipY: false },
      opacity: 0.85,
      keyframes: {},
    };

    const snap1 = captureLiveClipTransform(clip, 1.2);
    assert.deepEqual(snap1, { x: 42, y: -18, scale: 2.15, rotationDeg: 12.5, opacity: 0.85 });

    const updatedKfs = upsertTransformKeyframes(clip.keyframes, 1.2, snap1);
    assert.equal(updatedKfs.scale?.[0].value, 2.15);
    assert.equal(updatedKfs.x?.[0].value, 42);
    assert.equal(updatedKfs.y?.[0].value, -18);
    assert.equal(updatedKfs.rotationDeg?.[0].value, 12.5);
    assert.equal(updatedKfs.opacity?.[0].value, 0.85);

    // Override from active gesture takes precedence over stale blueprint state
    const snap2 = captureLiveClipTransform({ ...clip, keyframes: updatedKfs }, 1.2, {
      scale: 2.6,
      x: 64,
    });
    assert.equal(snap2.scale, 2.6);
    assert.equal(snap2.x, 64);
    assert.equal(snap2.y, -18);
    const updatedKfs2 = upsertTransformKeyframes(updatedKfs, 1.2, snap2);
    assert.equal(updatedKfs2.scale?.length, 1, "Should upsert existing keyframe at same timestamp");
    assert.equal(updatedKfs2.scale?.[0].value, 2.6);
  });

  it("provides 14+ CapCut fonts including Hindi/Noto and evaluates IN/OUT/LOOP text animations", () => {
    assert.ok(CAPCUT_TEXT_FONTS.length >= 14);
    assert.ok(
      CAPCUT_TEXT_FONTS.some((f) => f.family === "Noto Sans Devanagari" && f.sample === "नमस्ते"),
    );
    assert.ok(resolveFontCssStack("Orbitron").includes("Orbitron"));
    assert.equal(hexToRgba("#ff0000", 0.5), "rgba(255, 0, 0, 0.500)");

    assert.ok(TEXT_ANIM_IN.includes("Typewriter"));
    assert.ok(TEXT_ANIM_IN.includes("Glitch In"));
    assert.ok(TEXT_ANIM_IN.includes("Throw In"));
    assert.ok(TEXT_ANIM_OUT.includes("Shrink Out"));
    assert.ok(TEXT_ANIM_LOOP.includes("Neon Flicker"));
    assert.ok(TEXT_ANIM_LOOP.includes("Floating"));

    const baseTxt = {
      id: "t1",
      content: "VELOX DROP",
      startSec: 0,
      endSec: 3,
      mode: "blender-3d-neon" as const,
      depthMaskedBehindSubject: true,
      x: 0.5,
      y: 0.35,
      scale: 1,
      rotationDeg: 0,
      fontFamily: "Bebas Neue",
      colorHex: "#e6be7a",
      glowStrength: 0.6,
      shadowBlur: 12,
      shadowOffsetX: 2,
      shadowOffsetY: 4,
      animationIn: "Typewriter",
      animationOut: "Fade Out",
      animationLoop: "Wave",
      animInDurationSec: 1.0,
      animOutDurationSec: 0.5,
      keyframes: {},
    };

    const twMid = evaluateTextAnimationState(baseTxt, 0.3, 3);
    assert.ok(twMid.visibleText.length < baseTxt.content.length && twMid.visibleText.length > 0);
    assert.ok(twMid.tyPx !== 0 || twMid.rotationDeg !== 0, "Wave loop should animate offset/angle");

    const exiting = evaluateTextAnimationState(baseTxt, 2.85, 3);
    assert.ok(exiting.opacity < 0.7, "Fade Out should reduce opacity near endSec");

    const glitchStart = evaluateTextAnimationState(
      { ...baseTxt, animationIn: "Glitch In", animationLoop: "None" },
      0.12,
      3,
    );
    assert.ok(Math.abs(glitchStart.glitchShiftX) > 0, "Glitch In should produce RGB shift");

    const shadow = buildTextCssShadow(baseTxt);
    assert.ok(shadow.includes("2px 4px 12px"));
    assert.ok(shadow.includes("#e6be7a"));
  });

  it("builds distinct 2D Text, 3D Title, and Caption presets with full animation preview classes", () => {
    const p2d = buildTextModePresetPatch("2d");
    const p3d = buildTextModePresetPatch("3d");
    const pCap = buildTextModePresetPatch("caption");

    assert.equal(p2d.mode, "2d-caption");
    assert.equal(p2d.depth3D, 0);
    assert.equal(p2d.bgOpacity, 0);

    assert.equal(p3d.mode, "blender-3d-metallic");
    assert.ok((p3d.depth3D ?? 0) >= 6);
    assert.ok((p3d.perspectiveTiltX ?? 0) !== 0);
    const extShadow = build3DExtrusionTextShadow(p3d);
    assert.ok(extShadow.split(",").length >= 8);

    assert.equal(pCap.textPresetKind, "caption");
    assert.ok((pCap.y ?? 0) >= 0.72, "Caption should anchor near lower third");
    assert.ok((pCap.bgOpacity ?? 0) >= 0.7, "Caption should enable pill backdrop");
    assert.equal(pCap.captionStyle, "word-highlight");
    assert.equal(getActiveCaptionWordIndex("DROP IN NOW", 0.0, 3.0), 0);
    assert.equal(getActiveCaptionWordIndex("DROP IN NOW", 1.5, 3.0), 1);
    assert.equal(getActiveCaptionWordIndex("DROP IN NOW", 2.9, 3.0), 2);

    const allAnims = [...TEXT_ANIM_IN, ...TEXT_ANIM_OUT, ...TEXT_ANIM_LOOP];
    for (const animName of allAnims) {
      assert.ok(animName in TEXT_ANIM_PREVIEW_CLASS, `Missing preview class entry for ${animName}`);
      if (animName !== "None") {
        assert.ok(TEXT_ANIM_PREVIEW_CLASS[animName].startsWith("vx-anim-prev-"));
      }
    }
  });

  it("computes aspect-preserving WebGL2 contain rects and LUT uniform tints", () => {
    // 16:9 video inside 9:16 portrait canvas must pillarbox vertically with zero stretch
    const rect = computeContainDrawRect(1920, 1080, 540, 960);
    assert.ok(Math.abs(rect.w - 540) < 0.01);
    assert.ok(Math.abs(rect.h - 303.75) < 0.1);
    assert.ok(Math.abs(rect.y - (960 - rect.h) / 2) < 0.1);

    const noneLut = resolveLutUniformTint("none");
    assert.equal(noneLut.contrastMul, 1);
    assert.equal(noneLut.tintR, 0);

    const tealLut = resolveLutUniformTint("lut_phonk_dark_teal");
    assert.ok(tealLut.tintB > 0);
  });

  it("applies zoom-aware magnetic keyframe snap tolerance (>=150ms or +/-12px) and deletes snapped keyframes", () => {
    // At high zoom (120px/s), tolerance stays floored at 150ms
    assert.equal(getKeyframeSnapToleranceMs(120), 150);
    // At low zoom (32px/s), +/-12px expands tolerance to 375ms
    assert.equal(getKeyframeSnapToleranceMs(32), 375);

    const kfs = [{ timeMs: 1000, v: 1 }, { timeMs: 2500, v: 2 }];
    const hitNear = findNearestKeyframe(kfs, 1140, 120);
    assert.ok(hitNear);
    assert.equal(hitNear.keyframe.timeMs, 1000);
    assert.equal(findNearestKeyframe(kfs, 1200, 120), null);

    // Same 200ms miss snaps cleanly when zoomed out to 32px/s (375ms window)
    const hitZoomOut = findNearestKeyframe(kfs, 1200, 32);
    assert.ok(hitZoomOut);
    assert.equal(hitZoomOut.keyframe.timeMs, 1000);

    const bp = createStarterManualBlueprint({ ownerUid: "u_snap", title: "Snap Test" });
    const clip = {
      ...bp.videoTrack[0],
      keyframes: {
        scale: [
          { id: "k1", timeSec: 1.0, value: 1.2, easingToNext: "linear" as const },
          { id: "k2", timeSec: 2.0, value: 1.8, easingToNext: "linear" as const },
        ],
        x: [{ id: "k3", timeSec: 1.01, value: 25, easingToNext: "linear" as const }],
      },
    };
    const times = collectClipKeyframeTimesSec(clip);
    assert.deepEqual(times, [1.0, 2.0]);

    const match = findNearestClipKeyframeSec(clip, 1.12, 64);
    assert.ok(match);
    assert.equal(match.timeSec, 1.0);

    const removed = removeClipKeyframesNearTime(clip.keyframes, 1.0, 0.15);
    assert.equal(removed.scale?.length, 1);
    assert.equal(removed.scale?.[0].timeSec, 2.0);
    assert.equal(removed.x, undefined);
  });

  it("clamps normalized crop rects, computes aspect presets, and converts source crop pixels", () => {
    const clamped = clampCropRect({ x: -0.2, y: 0.9, width: 0.5, height: 0.5 });
    assert.equal(clamped.x, 0);
    assert.equal(clamped.y, 0.5);
    assert.equal(clamped.width, 0.5);
    assert.equal(clamped.height, 0.5);

    const squareFromLandscape = computeAspectPresetCrop(1920, 1080, 1);
    assert.ok(Math.abs(squareFromLandscape.width - 1080 / 1920) < 0.002);
    assert.equal(squareFromLandscape.height, 1);
    assert.ok(Math.abs(squareFromLandscape.x - (1 - squareFromLandscape.width) / 2) < 0.002);

    const srcRect = computeCropSourceRect(1000, 2000, { x: 0.1, y: 0.2, width: 0.5, height: 0.4 });
    assert.equal(srcRect.sx, 100);
    assert.equal(srcRect.sy, 400);
    assert.equal(srcRect.sw, 500);
    assert.equal(srcRect.sh, 800);
  });

  it("updates existing keyframes immediately when editing Transform sliders on keyframed clips", () => {
    const bp = createStarterManualBlueprint({ ownerUid: "u_tr", title: "Transform Sync" });
    const baseClip = bp.videoTrack[0];

    // Unkeyframed clip updates base transform & clamps scale inside [0.1..5.0]
    const unkf = applyKeyframeAwareTransformPatch(baseClip, 0.5, {
      scale: 6.2,
      flipX: true,
      rotationDeg: 45,
    });
    assert.equal(unkf.clip.transform.scale, 5.0);
    assert.equal(unkf.clip.transform.flipX, true);
    assert.equal(unkf.clip.transform.rotationDeg, 45);
    assert.equal(unkf.clip.keyframes.scale, undefined);

    // Keyframed clip MUST update the keyframe at current playhead so preview scales immediately
    const kfClip = {
      ...baseClip,
      keyframes: {
        scale: [{ id: "k_s1", timeSec: 1.0, value: 1.0, easingToNext: "linear" as const }],
      },
    };
    const updated = applyKeyframeAwareTransformPatch(kfClip, 1.05, { scale: 2.35, opacity: 0.7 });
    assert.equal(updated.clip.transform.scale, 2.35);
    assert.equal(updated.clip.keyframes.scale?.length, 1);
    assert.equal(updated.clip.keyframes.scale?.[0].value, 2.35);
    assert.equal(updated.clip.keyframes.opacity?.[0].value, 0.7);
  });
});





