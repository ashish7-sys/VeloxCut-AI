import test from "node:test";
import assert from "node:assert/strict";
import type { EditorBlueprint, VideoClip } from "../../types/editor";
import { DEFAULT_COLOR_ADJUSTMENTS } from "../shaders";
import {
  addTimelineMarker,
  closeAllTimelineGaps,
  copySelectiveAttributes,
  findNextPrevCutOrMarker,
  findTimelineGaps,
  groupCompoundClip,
  rateStretchClip,
  recalcTimelineByMode,
  rippleDeleteClip,
  rollEditJunction,
  slideEditClip,
  slipEditClip,
  splitAllTracksAtPlayhead,
  splitClipByDetectedScenes,
  ungroupCompoundClip,
} from "./timelineProOps";
import {
  buildProCssFilter,
  computeVideoScopes,
  evaluateColorGradePixel,
  exportGradeToCubeLut,
  mapLumaToFalseColorRgb,
} from "./colorGradingEngine";
import {
  PRO_TRANSITIONS_CATALOG,
  PRO_VFX_SHADERS_CATALOG,
  STARTER_CUSTOM_GLSL_SHADER,
  buildEffectStackCssFilter,
  validateCustomGlslShader,
} from "./proShadersCatalog";
import {
  calculateTapTempoBpm,
  computeDuckingGainAtTime,
  computeLufsNormalizeGain,
  encodePcmChannelsToWavBytes,
  renderProceduralAudioMixBytes,
  scanAudioCopyrightRisk,
} from "./audioDspEngine";
import {
  cleanFillerWordsFromCaptions,
  exportBlueprintToEdl,
  exportBlueprintToFcpxml,
  exportTextTrackToSrt,
  exportTextTrackToVtt,
  importExternalProjectText,
  parseSubtitleFileToTextOverlays,
  removeTranscriptWordsAndTighten,
  verifyRenderedArtifactChecksum,
} from "./interopAndParsers";
import {
  FEATURE_AUDIT_520,
  evaluatePropertyExpression,
  replayMacroOnClip,
  searchFeatureRegistry,
  simplifyKeyframes,
} from "./expressionAndNodeEngine";
import { encodeRgbaFramesToGif89a } from "./gifAndWebmExporter";

function makeClip(id: string, startSec: number, durSec = 4): VideoClip {
  return {
    id,
    s3Key: `${id}.mp4`,
    previewUrl: "",
    mediaType: "video",
    label: id,
    sourceDurationSec: 12,
    trimStartSec: 0,
    trimEndSec: durSec,
    timelineStartSec: startSec,
    speed: 1,
    reversed: false,
    frozen: false,
    volume: 1,
    muted: false,
    blendMode: "normal",
    opacity: 1,
    transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, flipX: false, flipY: false },
    mask: { shape: "none", centerX: 0.5, centerY: 0.5, scale: 1, rotationDeg: 0, feather: 0, invert: false },
    chromaKey: { enabled: false, hexColor: "#00ff00", intensity: 0.4, smoothness: 0.2, spillSuppress: 0.3 },
    adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
    keyframes: {},
  };
}

function makeBlueprint(): EditorBlueprint {
  const c1 = makeClip("c1", 0, 4);
  const c2 = makeClip("c2", 4, 4);
  const c3 = makeClip("c3", 8, 4);
  return {
    schemaVersion: "3.0.0",
    projectId: "proj_test",
    ownerUid: "user_1",
    title: "Test Project",
    aspectRatio: "9:16",
    fps: 30,
    resolution: "1080p",
    canvasBackground: "#050406",
    totalDurationSec: 12,
    timelineMode: "magnetic",
    videoTrack: [c1, c2, c3],
    overlayTrack: [],
    effectTrack: [],
    adjustmentTrack: [],
    textTrack: [
      {
        id: "t1",
        content: "Hello um world",
        startSec: 1,
        endSec: 5,
        mode: "2d-caption",
        x: 0,
        y: 0.3,
        scale: 1,
        rotationDeg: 0,
        fontFamily: "Inter",
        fontWeight: 700,
        colorHex: "#ffffff",
        glowStrength: 0,
        depthMaskedBehindSubject: false,
        keyframes: {},
      },
    ],
    audioTrack: [
      {
        id: "a1",
        builtinSfxId: "sfx_sub_drop",
        label: "Sub Drop SFX",
        timelineStartSec: 2,
        durationSec: 2,
        volume: 0.9,
        fadeInSec: 0,
        fadeOutSec: 0.2,
        pitchSemitones: 0,
        speed: 1,
        beatTimestampsSec: [2.5],
        keyframes: {},
      },
    ],
    sourceOrigin: "manual",
    updatedAtIso: new Date().toISOString(),
  };
}

test("timelineProOps: magnetic vs free mode, gap closing, ripple delete, roll/slip/slide/rate-stretch", () => {
  const c1 = makeClip("c1", 0, 3);
  const c2 = makeClip("c2", 6, 3);
  const gaps = findTimelineGaps([c1, c2]);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].startSec, 3);
  assert.equal(gaps[0].endSec, 6);

  const freeRes = recalcTimelineByMode([c1, c2], "free");
  assert.equal(freeRes.clips[1].timelineStartSec, 6);
  assert.equal(freeRes.totalDurationSec, 9);

  const magRes = recalcTimelineByMode([c1, c2], "magnetic");
  assert.equal(magRes.clips[1].timelineStartSec, 3);
  assert.equal(magRes.totalDurationSec, 6);

  let bp = makeBlueprint();
  bp.videoTrack[1].timelineStartSec = 6;
  bp.videoTrack[2].timelineStartSec = 10;
  bp = closeAllTimelineGaps(bp);
  assert.equal(bp.videoTrack[1].timelineStartSec, 4);
  assert.equal(bp.totalDurationSec, 12);

  const afterRipple = rippleDeleteClip(bp, "c1");
  assert.equal(afterRipple.videoTrack.length, 2);
  assert.equal(afterRipple.totalDurationSec, 8);

  const afterSlip = slipEditClip(bp, "c1", 2);
  assert.equal(afterSlip.videoTrack[0].trimStartSec, 2);
  assert.equal(afterSlip.videoTrack[0].trimEndSec, 6);
  assert.equal(afterSlip.totalDurationSec, 12);

  const afterRoll = rollEditJunction(bp, "c1", 1);
  assert.equal(afterRoll.videoTrack[0].trimEndSec, 5);
  assert.equal(afterRoll.videoTrack[1].trimStartSec, 1);
  assert.equal(afterRoll.totalDurationSec, 12);

  const afterSlide = slideEditClip(bp, "c2", 1);
  assert.equal(afterSlide.videoTrack[0].trimEndSec, 5);
  assert.equal(afterSlide.videoTrack[2].trimStartSec, 1);

  const stretched = rateStretchClip(bp, "c1", 2);
  assert.equal(stretched.videoTrack[0].speed, 2);
  assert.equal(stretched.totalDurationSec, 10);
});

test("timelineProOps: splitAll, compound clips, selective copy, markers, scene cut", () => {
  let bp = makeBlueprint();
  bp = splitAllTracksAtPlayhead(bp, 2);
  assert.equal(bp.videoTrack.length, 4);
  assert.equal(bp.textTrack.length, 2);

  const grouped = groupCompoundClip(bp, [bp.videoTrack[0].id, bp.videoTrack[1].id], "Intro Group");
  assert.equal(grouped.videoTrack.length, 3);
  assert.ok(grouped.videoTrack[0].compoundChildren?.length === 2);

  const ungrouped = ungroupCompoundClip(grouped, grouped.videoTrack[0].id);
  assert.equal(ungrouped.videoTrack.length, 4);

  const src = makeClip("src", 0, 4);
  src.speed = 1.75;
  src.adjustments.contrast = 1.4;
  const copied = copySelectiveAttributes(src, [makeClip("dst", 4, 4)], ["color", "speed"]);
  assert.equal(copied[0].speed, 1.75);
  assert.equal(copied[0].adjustments.contrast, 1.4);

  bp = addTimelineMarker(bp, 5.5, "Beat Drop");
  const nextJump = findNextPrevCutOrMarker(bp, 4.1, "next");
  assert.equal(nextJump, 5.5);
  const prevJump = findNextPrevCutOrMarker(bp, 5.6, "prev");
  assert.equal(prevJump, 5.5);

  const fresh = makeBlueprint();
  const sceneSplit = splitClipByDetectedScenes(fresh, "c1", [1.5, 2.8]);
  assert.equal(sceneSplit.videoTrack.length, 5);
});

test("colorGradingEngine: pixel grade, .CUBE LUT export, CSS filter, scopes, false color", () => {
  const adj = {
    ...DEFAULT_COLOR_ADJUSTMENTS,
    exposure: 0.2,
    contrast: 1.15,
    proGrading: {
      cameraLog: "slog3" as const,
      fade: 0.1,
      clarity: 0.2,
      vibrance: 0.15,
      lift: { hue: 200, sat: 0.2, luma: 0.05 },
      gamma: { hue: 40, sat: 0.1, luma: 0 },
      gain: { hue: 35, sat: 0.2, luma: 0.1 },
    },
  };
  const [r, g, b] = evaluateColorGradePixel(0.5, 0.5, 0.5, adj);
  assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);

  const cube = exportGradeToCubeLut(adj, "Obsidian Gold", 17);
  const lines = cube.split("\n").filter((l) => /^\d\.\d{6}\s+\d\.\d{6}\s+\d\.\d{6}$/.test(l));
  assert.ok(cube.includes("LUT_3D_SIZE 17"));
  assert.equal(lines.length, 17 * 17 * 17);

  const css = buildProCssFilter(adj);
  assert.ok(css.includes("brightness(") && css.includes("contrast("));

  // Create 4x4 test RGBA frame (half dark, half bright)
  const rgba = new Uint8ClampedArray(48 * 36 * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    const bright = (i / 4) % 2 === 0;
    rgba[i] = bright ? 250 : 5;
    rgba[i + 1] = bright ? 248 : 5;
    rgba[i + 2] = bright ? 245 : 5;
    rgba[i + 3] = 255;
  }
  const scopes = computeVideoScopes(rgba, 48, 36);
  assert.equal(scopes.lumaHist.length, 32);
  assert.ok(scopes.clippedHighlightPct > 0);
  assert.ok(scopes.crushedShadowPct > 0);

  assert.deepEqual(mapLumaToFalseColorRgb(0.02), [120, 40, 220]);
  assert.deepEqual(mapLumaToFalseColorRgb(0.95), [245, 45, 40]);
});

test("proShadersCatalog: catalogs, stack CSS filter & safe GLSL validator", () => {
  assert.ok(PRO_VFX_SHADERS_CATALOG.length >= 30);
  assert.ok(PRO_TRANSITIONS_CATALOG.length >= 20);
  const css = buildEffectStackCssFilter([
    { id: "n1", presetId: "optical-glow", name: "Glow", category: "Light & Glow", enabled: true, intensity: 0.7, params: {} },
    { id: "n2", presetId: "gaussian-blur", name: "Blur", category: "Blur & Stylize", enabled: false, intensity: 0.8, params: {} },
  ]);
  assert.ok(css.includes("drop-shadow") && !css.includes("blur("));
  assert.equal(validateCustomGlslShader(STARTER_CUSTOM_GLSL_SHADER).ok, true);
  assert.equal(validateCustomGlslShader("bad shader").ok, false);
});

test("audioDspEngine: tap-tempo, LUFS normalize, ducking, WAV header & copyright scan", () => {
  // 500ms interval -> 120 BPM
  assert.equal(calculateTapTempoBpm([1000, 1500, 2000, 2500]), 120);

  const quiet = new Float32Array(1000).fill(0.05);
  const gain = computeLufsNormalizeGain(quiet, -14);
  assert.ok(gain > 1);

  assert.equal(
    computeDuckingGainAtTime(2.5, [{ timelineStartSec: 2, durationSec: 2 }], 0.35),
    0.35,
  );
  assert.equal(
    computeDuckingGainAtTime(0.5, [{ timelineStartSec: 2, durationSec: 2 }], 0.35),
    1.0,
  );

  const wav = encodePcmChannelsToWavBytes([new Float32Array(512), new Float32Array(512)], 48000);
  const header = String.fromCharCode(wav[0], wav[1], wav[2], wav[3], wav[8], wav[9], wav[10], wav[11]);
  assert.equal(header, "RIFFWAVE");
  assert.equal(wav.byteLength, 44 + 512 * 2 * 2);

  const bp = makeBlueprint();
  const mixWav = renderProceduralAudioMixBytes(bp.audioTrack, 3, 44100);
  assert.equal(String.fromCharCode(mixWav[0], mixWav[1], mixWav[2], mixWav[3]), "RIFF");

  const scan = scanAudioCopyrightRisk([
    ...bp.audioTrack,
    {
      id: "ext1",
      label: "Commercial Song.mp3",
      timelineStartSec: 0,
      durationSec: 10,
      volume: 1,
      fadeInSec: 0,
      fadeOutSec: 0,
      pitchSemitones: 0,
      speed: 1,
      beatTimestampsSec: [],
      keyframes: {},
    },
  ]);
  assert.equal(scan[0].risk, "safe");
  assert.equal(scan[1].risk, "review");
});

test("interopAndParsers: SRT/VTT, filler cleanup, transcript tighten, FCPXML, EDL, import, checksum", () => {
  const bp = makeBlueprint();
  const srt = exportTextTrackToSrt(bp.textTrack);
  assert.ok(srt.includes("-->") && srt.includes("Hello um world"));
  const vtt = exportTextTrackToVtt(bp.textTrack);
  assert.ok(vtt.startsWith("WEBVTT"));

  const parsedSubs = parseSubtitleFileToTextOverlays(srt);
  assert.equal(parsedSubs.length, 1);
  assert.equal(parsedSubs[0].content, "Hello um world");

  const cleaned = cleanFillerWordsFromCaptions(bp.textTrack);
  assert.equal(cleaned.removedCount, 1);
  assert.equal(cleaned.cleaned[0].content, "Hello world");

  const tightened = removeTranscriptWordsAndTighten(bp, new Set<string>());
  assert.equal(tightened.textTrack.length, 0);
  assert.ok(tightened.totalDurationSec < bp.totalDurationSec);

  const xml = exportBlueprintToFcpxml(bp);
  assert.ok(xml.includes("<fcpxml") && xml.includes("Test Project"));

  const edl = exportBlueprintToEdl(bp);
  assert.ok(edl.includes("TITLE: TEST PROJECT") && edl.includes("FROM CLIP NAME: c1"));

  const reimported = importExternalProjectText(JSON.stringify(bp), "u2");
  assert.equal(reimported.videoTrack.length, 3);
  assert.equal(reimported.ownerUid, "u2");

  const capcutDraft = JSON.stringify({
    name: "My Draft",
    tracks: [{ type: "video", segments: [{ id: "s1", target_timerange: { start: 0, duration: 2_000_000 } }] }],
  });
  const importedDraft = importExternalProjectText(capcutDraft);
  assert.equal(importedDraft.title, "My Draft");
  assert.equal(importedDraft.videoTrack[0].trimEndSec, 2);

  const check = verifyRenderedArtifactChecksum(new Uint8Array(512).fill(42));
  assert.equal(check.ok, true);
  assert.equal(check.checksumHex.length, 8);
});

test("expressionAndNodeEngine & gifAndWebmExporter: 520 registry, safe expressions, simplify, macro, GIF89a", () => {
  assert.equal(FEATURE_AUDIT_520.length, 520);
  const uniqueCodes = new Set(FEATURE_AUDIT_520.map((f) => f.code));
  assert.equal(uniqueCodes.size, 520);
  assert.equal(FEATURE_AUDIT_520[0].code, "001");
  assert.equal(FEATURE_AUDIT_520[519].code, "520");

  const found = searchFeatureRegistry("Color Wheels", 10);
  assert.ok(found.some((f) => f.name.includes("Color Wheels")));

  const exprVal = evaluatePropertyExpression("clamp(value + abs(-0.5), 0, 2)", {
    t: 1,
    fps: 30,
    duration: 5,
    baseValue: 1.0,
  });
  assert.equal(exprVal, 1.5);

  const wiggleVal = evaluatePropertyExpression("value + wiggle(4, 0.2)", {
    t: 1.25,
    fps: 30,
    duration: 5,
    baseValue: 1.0,
  });
  assert.ok(wiggleVal >= 0.8 && wiggleVal <= 1.2);

  const simplified = simplifyKeyframes([
    { id: "k1", timeSec: 0, value: 0, easingToNext: "linear" },
    { id: "k2", timeSec: 1, value: 0.5, easingToNext: "linear" },
    { id: "k3", timeSec: 2, value: 1.0, easingToNext: "linear" },
  ]);
  assert.equal(simplified.length, 2);

  let bp = makeBlueprint();
  bp = replayMacroOnClip(bp, "c1", [
    { id: "m1", label: "2x Speed", actionType: "set-speed", payload: { speed: 2 } },
    { id: "m2", label: "LUT", actionType: "apply-lut", payload: { lutId: "teal-orange-pro" } },
  ]);
  assert.equal(bp.videoTrack[0].speed, 2);
  assert.equal(bp.videoTrack[0].adjustments.lutId, "teal-orange-pro");

  const frameRgba = new Uint8ClampedArray(8 * 8 * 4).fill(200);
  const gif = encodeRgbaFramesToGif89a([{ rgba: frameRgba, delayCs: 10 }], 8, 8);
  const sig = String.fromCharCode(gif[0], gif[1], gif[2], gif[3], gif[4], gif[5]);
  assert.equal(sig, "GIF89a");
  assert.equal(gif[gif.length - 1], 0x3b);
});
