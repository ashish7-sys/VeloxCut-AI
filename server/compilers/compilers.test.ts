import test from "node:test";
import assert from "node:assert/strict";
import {
  computeCssPerspectivePx,
  computeSpeedRampTargetDurationMs,
  msToCapCutUs,
  solveCubicBezier,
  UUID_V4_UPPER_REGEX,
} from "./mathEngine";
import { aspectRatioDimensions, validateBlueprint } from "./blueprintValidator";
import { buildAutoProBlueprint } from "../sampleData";
import { buildEffectsCatalog } from "../effectsCatalog";
import { extractRegionFromEndpoint } from "../storageB2";

function makeFixtureBlueprint(aspectRatio: "9:16" | "16:9" | "1:1" = "9:16") {
  return buildAutoProBlueprint({
    projectId: "7C9E6679-7425-40DE-944B-E07FC1F90AE7",
    versionNumber: 1,
    title: "Unit Test Edit",
    editStyle: "velocity_phonk",
    aspectRatio,
    fps: 60,
    durationMs: 10000,
    bpm: 120,
    mediaRegistry: [
      {
        assetId: "vid_1",
        type: "video",
        uri: "/src/assets/images/clip_drift_night_1798542004652.jpg",
        filename: "clip1.mp4",
        durationMs: 10000,
        width: 1080,
        height: 1920,
        fps: 60,
      },
      {
        assetId: "aud_1",
        type: "audio",
        uri: "sfx:track1.wav",
        filename: "track1.mp3",
        durationMs: 12000,
      },
    ],
    heroText: "DROP",
  });
}

test("frame-snapped microsecond timing prevents beat drift", () => {
  assert.equal(msToCapCutUs(0, 60), 0);
  assert.equal(msToCapCutUs(1000, 60), 1_000_000);
});

test("cubic bezier solver and speed ramp integral compute accurately", () => {
  assert.equal(solveCubicBezier(0, [0.42, 0, 0.58, 1]), 0);
  assert.equal(solveCubicBezier(1, [0.42, 0, 0.58, 1]), 1);
  const mid = solveCubicBezier(0.5, [0.42, 0, 0.58, 1]);
  assert.ok(Math.abs(mid - 0.5) < 0.01);

  assert.equal(
    computeSpeedRampTargetDurationMs(4000, [
      { sourceProgress: 0, speedMultiplier: 2 },
      { sourceProgress: 1, speedMultiplier: 2 },
    ]),
    2000,
  );
  assert.equal(
    computeSpeedRampTargetDurationMs(1000, [
      { sourceProgress: 0, speedMultiplier: 1 },
      { sourceProgress: 1, speedMultiplier: 2 },
    ]),
    Math.round(1000 * Math.log(2)),
  );
});

test("3D pinhole perspective distance computes cleanly", () => {
  assert.equal(computeCssPerspectivePx(1080, 50, 36), 1500);
});

test("aspect ratio helper returns exact native 1080p dimensions", () => {
  assert.deepEqual(aspectRatioDimensions("9:16"), { width: 1080, height: 1920 });
  assert.deepEqual(aspectRatioDimensions("16:9"), { width: 1920, height: 1080 });
  assert.deepEqual(aspectRatioDimensions("1:1"), { width: 1080, height: 1080 });
});

test("UniversalEditBlueprint v3.0.0 validates native MP4 CRF 16-18 and 320kbps AAC", () => {
  for (const ar of ["9:16", "16:9", "1:1"] as const) {
    const bp = makeFixtureBlueprint(ar);
    const res = validateBlueprint(bp);
    assert.equal(res.valid, true, res.errors.join("; "));
    assert.equal(res.blueprint.schemaVersion, "3.0.0");
    assert.equal(res.blueprint.encodeSettings.container, "mp4");
    assert.equal(res.blueprint.encodeSettings.audioBitrateKbps, 320);
    assert.equal(res.blueprint.encodeSettings.loudnessLufs, -14);
    assert.ok(res.blueprint.encodeSettings.crf >= 16 && res.blueprint.encodeSettings.crf <= 18);
    assert.match(res.blueprint.projectId, UUID_V4_UPPER_REGEX);
  }
});

test("Native effects catalog curates Top 50 gl-transitions, custom GLSL, 15+ LUTs, 3D, and SFX", () => {
  const catalog = buildEffectsCatalog();
  const byKind = (k: string) => catalog.entries.filter((e) => e.kind === k).length;
  assert.ok(catalog.glTransitionsAvailableInPkg >= 50, "Expected gl-transitions package populated");
  assert.ok(byKind("gl_transition") >= 40, `Expected curated gl-transitions, got ${byKind("gl_transition")}`);
  assert.equal(byKind("custom_glsl"), 7);
  assert.equal(byKind("combo_preset"), 4);
  assert.ok(byKind("lut_cube") >= 15, `Expected 15+ LUTs, got ${byKind("lut_cube")}`);
  assert.equal(byKind("blender_3d"), 4);
  assert.equal(byKind("sfx_synth"), 6);
});

test("Backblaze B2 region extractor parses S3 endpoints accurately", () => {
  assert.equal(extractRegionFromEndpoint("https://s3.us-east-005.backblazeb2.com"), "us-east-005");
  assert.equal(extractRegionFromEndpoint("https://s3.eu-central-003.backblazeb2.com"), "eu-central-003");
  assert.equal(extractRegionFromEndpoint("https://s3.us-west-2.amazonaws.com"), "us-west-2");
});
