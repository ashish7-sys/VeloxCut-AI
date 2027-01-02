import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PREFS,
  UPLOAD_SIZE_LIMITS,
  formatBytesMb,
  sortProjects,
  estimateProjectSizeMb,
} from "../lib/studioStorage";
import {
  SPEED_CURVE_PRESETS,
  VELOCITY_EFFECT_PRESETS,
  clampNormalSpeed,
  clampCurveSpeed,
  sampleSpeedCurve,
  computeCurveAverageSpeed,
  computeAdjustedDurationSec,
  addCurveBeatPoint,
  removeCurveBeatPoint,
  speedToSliderValue,
  sliderValueToSpeed,
} from "./speedCurveHelper";
import {
  FREE_CAPTION_PRESETS,
  stripFillerWords,
  splitScriptIntoCaptionLines,
  buildCaptionOverlaysFromLines,
  batchDeleteTextOverlays,
  formatCaptionTimestamp,
} from "./captionHelper";
import {
  VOICE_PRESETS,
  VOICE_FX_PRESETS,
  AI_MOVEMENT_PRESETS,
  buildScriptDraftsOffline,
  runAudioCopyrightCheck,
} from "./audioVoiceEngine";
import type { EditorBlueprint } from "../types/editor";

test("studioStorage: DEFAULT_PREFS and upload size limits", () => {
  assert.equal(DEFAULT_PREFS.uploadSizeLimit, "100MB");
  assert.deepEqual(UPLOAD_SIZE_LIMITS, ["10MB", "100MB", "500MB", "1GB", "No limit"]);
  assert.equal(formatBytesMb(0), "0.0 MB");
  assert.equal(formatBytesMb(2048), "2 KB");
  assert.equal(formatBytesMb(5 * 1024 * 1024), "5.0 MB");
});

test("studioStorage: sortProjects supports newest, name, duration, and size", () => {
  const items = [
    { title: "Zebra", updatedAtIso: "2026-01-01T00:00:00.000Z", durationSec: 12, sizeMb: 20 },
    { title: "Alpha", updatedAtIso: "2026-03-01T00:00:00.000Z", durationSec: 5, sizeMb: 50 },
    { title: "Mid", updatedAtIso: "2026-02-01T00:00:00.000Z", durationSec: 30, sizeMb: 10 },
  ];
  assert.deepEqual(sortProjects(items, "newest").map((x) => x.title), ["Alpha", "Mid", "Zebra"]);
  assert.deepEqual(sortProjects(items, "name").map((x) => x.title), ["Alpha", "Mid", "Zebra"]);
  assert.deepEqual(sortProjects(items, "duration").map((x) => x.title), ["Mid", "Zebra", "Alpha"]);
  assert.deepEqual(sortProjects(items, "size").map((x) => x.title), ["Alpha", "Zebra", "Mid"]);

  const bp = { resolution: "4k", totalDurationSec: 10 } as EditorBlueprint;
  assert.equal(estimateProjectSizeMb(bp), 42);
});

test("speedCurveHelper: clamping, presets, and logarithmic slider round-trip", () => {
  assert.equal(SPEED_CURVE_PRESETS.length, 8);
  assert.equal(VELOCITY_EFFECT_PRESETS.length, 4);
  assert.equal(clampNormalSpeed(0.01), 0.1);
  assert.equal(clampNormalSpeed(250), 100);
  assert.equal(clampNormalSpeed(Number.NaN), 1);
  assert.equal(clampCurveSpeed(0.02), 0.1);
  assert.equal(clampCurveSpeed(42), 10);

  // 1x sits around slider value 33 (log10(1)=0 -> (0+1)/3*100)
  assert.equal(speedToSliderValue(1), 33);
  assert.equal(speedToSliderValue(0.1), 0);
  assert.equal(speedToSliderValue(100), 100);
  assert.equal(sliderValueToSpeed(0), 0.1);
  assert.equal(sliderValueToSpeed(100), 100);
  assert.ok(Math.abs(sliderValueToSpeed(speedToSliderValue(2)) - 2) <= 0.15);
});

test("speedCurveHelper: sampling, duration math, and beat point add/remove", () => {
  const flat = SPEED_CURVE_PRESETS.find((p) => p.id === "none")!.points;
  assert.equal(sampleSpeedCurve(flat, 0.5), 1);
  assert.equal(computeCurveAverageSpeed(flat), 1);
  assert.equal(computeAdjustedDurationSec(10, 2), 5);
  assert.equal(computeAdjustedDurationSec(10, 0.5), 20);
  assert.equal(computeAdjustedDurationSec(10, 1, flat), 10);

  const hero = SPEED_CURVE_PRESETS.find((p) => p.id === "hero")!.points;
  const heroDur = computeAdjustedDurationSec(10, 1, hero);
  assert.ok(heroDur > 2 && heroDur < 25);

  const { points: added, addedIndex } = addCurveBeatPoint(flat, 0.5);
  assert.equal(added.length, 3);
  assert.equal(addedIndex, 1);
  assert.equal(added[1].progress, 0.5);

  // Endpoints cannot be removed
  assert.equal(removeCurveBeatPoint(added, 0).length, 3);
  assert.equal(removeCurveBeatPoint(added, 2).length, 3);
  // Interior point can be removed
  assert.equal(removeCurveBeatPoint(added, 1).length, 2);
});

test("captionHelper: filler removal, splitting, overlay building, and batch delete", () => {
  assert.equal(FREE_CAPTION_PRESETS.length, 6);
  assert.equal(
    stripFillerWords("So um, like, we are basically here, you know!"),
    "So, we are here!",
  );
  // Verify filler words themselves are gone
  const cleaned = stripFillerWords("Um hello uh world basically ready");
  assert.equal(cleaned, "hello world ready");

  const lines = splitScriptIntoCaptionLines("one two three four five six\nseven eight", {
    maxWordsPerLine: 4,
  });
  assert.deepEqual(lines, ["one two three four", "five six", "seven eight"]);

  const overlays = buildCaptionOverlaysFromLines({
    lines,
    startSec: 2,
    totalDurationSec: 9,
    preset: FREE_CAPTION_PRESETS[0],
  });
  assert.equal(overlays.length, 3);
  assert.equal(overlays[0].startSec, 2);
  assert.equal(overlays[0].mode, "2d-caption");
  assert.equal(overlays[0].captionHighlightColor, FREE_CAPTION_PRESETS[0].highlightColor);

  const remaining = batchDeleteTextOverlays(overlays, new Set([overlays[1].id]));
  assert.equal(remaining.length, 2);
  assert.equal(formatCaptionTimestamp(65.45), "01:05.4");
});

test("audioVoiceEngine: presets, offline drafts, and copyright check", () => {
  assert.ok(VOICE_PRESETS.length >= 12);
  assert.ok(VOICE_FX_PRESETS.length >= 6);
  assert.equal(AI_MOVEMENT_PRESETS.length, 5);

  const drafts = buildScriptDraftsOffline("Tokyo night drive");
  assert.equal(drafts.length, 2);
  assert.match(drafts[0], /Tokyo night drive/);

  const report = runAudioCopyrightCheck(["Phonk Drive Beat", "my_random_song.mp3", "Voiceover_01"]);
  assert.equal(report.safeCount, 2);
  assert.equal(report.flaggedCount, 1);
  assert.equal(report.details[1].status, "review");
});
