import test from "node:test";
import assert from "node:assert/strict";
import { createStarterManualBlueprint } from "../engine/handoffConverter";
import { DEFAULT_COLOR_ADJUSTMENTS } from "../engine/shaders";
import type { EditorBlueprint } from "../types/editor";
import {
  addOrToggleBeatMark,
  applyAudioSpanEdit,
  applyOverlaySpanEdit,
  applyTextSpanEdit,
  applyVectorSpanEdit,
  classifyTextTrackKind,
  collectAllSnapTargetsSec,
  computeReorderTargetIndex,
  removeBeatMarkById,
  reorderVideoTrackClips,
  snapTimeToBeatMarks,
  splitAdjustmentSpanAtTime,
  splitAudioClipAtTime,
  splitEffectSpanAtTime,
  splitOverlayClipAtTime,
  splitTextLayerAtTime,
  splitVectorLayerAtTime,
  swapTrackClipOrder,
} from "../engine/timelineLayerOps";
import {
  suggestAnimationsForContext,
  suggestEffectsForContext,
  suggestKeyframeGraphsForContext,
  suggestSpeedCurvesForContext,
  suggestTextEffectsForContext,
  suggestTransitionsForContext,
} from "../engine/aiSuggestEngine";
import {
  loadCustomFonts,
  loadCustomFontsFromDb,
  saveCustomFonts,
} from "../lib/studioStorage";

function makeSampleBlueprint(): EditorBlueprint {
  const base = createStarterManualBlueprint({
    ownerUid: "u_test",
    title: "Master Test",
    aspectRatio: "9:16",
    mediaFiles: [
      { filename: "Drift Night Cut.mp4", type: "video", durationMs: 4000 },
      { filename: "City Reveal.mp4", type: "video", durationMs: 6000 },
    ],
  });
  return {
    ...base,
    totalDurationSec: 10,
    videoTrack: base.videoTrack.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            id: "v1",
            transform: { ...c.transform, scale: 1.1 },
            adjustments: { ...c.adjustments, exposure: -0.1, contrast: 1.1 },
          }
        : { ...c, id: "v2" },
    ),
    overlayTrack: [
      {
        ...base.videoTrack[0],
        id: "ov1",
        label: "PIP 1",
        timelineStartSec: 1,
        trimStartSec: 0,
        trimEndSec: 5,
        sourceDurationSec: 6,
        muted: true,
        volume: 0,
        transform: { ...base.videoTrack[0].transform, scale: 0.45 },
      },
    ],
    audioTrack: [
      {
        id: "aud1",
        label: "Phonk Beat",
        previewUrl: "",
        timelineStartSec: 0,
        durationSec: 8,
        volume: 1,
        fadeInSec: 0,
        fadeOutSec: 0,
        pitchSemitones: 0,
        speed: 1,
        beatTimestampsSec: [1.5, 3.0, 4.5],
        keyframes: {},
      },
    ],
    textTrack: [
      {
        id: "txt1",
        content: "VELOX CUT",
        mode: "2d-caption",
        layerKind: "text",
        startSec: 0.5,
        endSec: 4.5,
        x: 0.5,
        y: 0.25,
        scale: 1,
        rotationDeg: 0,
        fontFamily: "Inter",
        colorHex: "#ffffff",
        glowStrength: 0.4,
        depthMaskedBehindSubject: false,
        keyframes: {},
      },
      {
        id: "cap1",
        content: "Auto caption line",
        mode: "2d-caption",
        layerKind: "caption",
        textPresetKind: "caption",
        startSec: 1.0,
        endSec: 5.0,
        x: 0.5,
        y: 0.8,
        scale: 1,
        rotationDeg: 0,
        fontFamily: "Inter",
        colorHex: "#fff4cf",
        glowStrength: 0.2,
        depthMaskedBehindSubject: false,
        keyframes: {},
      },
      {
        id: "stk_emoji",
        content: "🔥",
        mode: "2d-caption",
        startSec: 2.0,
        endSec: 6.0,
        x: 0.7,
        y: 0.3,
        scale: 1.4,
        rotationDeg: 0,
        fontFamily: "sans-serif",
        colorHex: "#ffffff",
        glowStrength: 0,
        depthMaskedBehindSubject: false,
        keyframes: {},
      },
    ],
    effectTrack: [
      {
        id: "eff1",
        name: "Velocity Impact",
        shaderId: "velocity-impact",
        startSec: 1.0,
        endSec: 5.0,
        params: { speed: 1, intensity: 0.85 },
        keyframes: {},
      },
    ],
    adjustmentTrack: [
      {
        id: "adj1",
        name: "Teal Orange",
        kind: "filter",
        startSec: 0.5,
        endSec: 6.5,
        adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS, contrast: 1.15, saturation: 1.2 },
      },
    ],
    vectorTrack: [
      {
        id: "vec1",
        name: "HUD Ring",
        kind: "shape",
        shapeType: "circle",
        startSec: 1.2,
        endSec: 5.2,
        x: 0,
        y: 0,
        scale: 1,
        rotationDeg: 0,
        fillColor: "#e6be7a",
        strokeColor: "#ff7a36",
        strokeWidth: 2,
        opacity: 1,
      },
    ],
  };
}

test("Alight Motion Beat Marks drop, toggle, remove, and magnetically snap", () => {
  let bp = makeSampleBlueprint();
  bp = addOrToggleBeatMark(bp, 2.345, "drop");
  assert.equal(bp.markers?.length, 1);
  assert.equal(bp.markers?.[0].kind, "beat");
  assert.equal(bp.markers?.[0].color, "#ff2814");

  const targets = collectAllSnapTargetsSec(bp);
  assert.ok(targets.includes(2.345));
  assert.ok(targets.includes(1.5));

  const snapHit = snapTimeToBeatMarks(2.36, targets, 100, 10);
  assert.equal(snapHit.didSnap, true);
  assert.equal(snapHit.snappedSec, 2.345);

  const snapMiss = snapTimeToBeatMarks(7.25, targets, 100, 10);
  assert.equal(snapMiss.didSnap, false);

  bp = addOrToggleBeatMark(bp, 2.35, "toggle");
  assert.equal(bp.markers?.length, 0);

  bp = addOrToggleBeatMark(bp, 5.1, "drop");
  const id = bp.markers![0].id;
  bp = removeBeatMarkById(bp, id);
  assert.equal(bp.markers?.length, 0);
});

test("Universal layer drag/trim/split across Overlay, Audio, Text, Caption, Effect, Adjust, Vector & Stickers", () => {
  let bp = makeSampleBlueprint();

  assert.equal(classifyTextTrackKind(bp.textTrack[0]), "text");
  assert.equal(classifyTextTrackKind(bp.textTrack[1]), "caption");
  assert.equal(classifyTextTrackKind(bp.textTrack[2]), "sticker");

  bp = applyOverlaySpanEdit(bp, "ov1", 2.0, 5.5);
  assert.equal(bp.overlayTrack[0].timelineStartSec, 2.0);
  assert.equal(bp.overlayTrack[0].trimEndSec, 3.5);

  bp = applyAudioSpanEdit(bp, "aud1", 1.0, 6.0);
  assert.equal(bp.audioTrack[0].timelineStartSec, 1.0);
  assert.equal(bp.audioTrack[0].durationSec, 5.0);

  bp = applyTextSpanEdit(bp, "cap1", 1.5, 4.8);
  assert.equal(bp.textTrack[1].startSec, 1.5);
  assert.equal(bp.textTrack[1].endSec, 4.8);

  bp = applyVectorSpanEdit(bp, "vec1", 2.0, 5.0);
  assert.equal(bp.vectorTrack?.[0].startSec, 2.0);
  assert.equal(bp.vectorTrack?.[0].endSec, 5.0);

  const ovRes = splitOverlayClipAtTime(bp, "ov1", 3.5);
  assert.ok(ovRes.splitId);
  assert.equal(ovRes.blueprint.overlayTrack.length, 2);

  const audRes = splitAudioClipAtTime(bp, "aud1", 3.0);
  assert.ok(audRes.splitId);
  assert.equal(audRes.blueprint.audioTrack.length, 2);

  const txtRes = splitTextLayerAtTime(bp, "cap1", 3.0);
  assert.ok(txtRes.splitId);
  assert.equal(txtRes.blueprint.textTrack.length, 4);

  const effRes = splitEffectSpanAtTime(bp, "eff1", 3.0);
  assert.ok(effRes.splitId);
  assert.equal(effRes.blueprint.effectTrack.length, 2);

  const adjRes = splitAdjustmentSpanAtTime(bp, "adj1", 3.5);
  assert.ok(adjRes.splitId);
  assert.equal(adjRes.blueprint.adjustmentTrack.length, 2);

  const vecRes = splitVectorLayerAtTime(bp, "vec1", 3.5);
  assert.ok(vecRes.splitId);
  assert.equal(vecRes.blueprint.vectorTrack?.length, 2);
});

test("Press-and-hold clip reordering swaps main video & sibling tracks cleanly", () => {
  const bp = makeSampleBlueprint();
  const targetIdx = computeReorderTargetIndex(
    550,
    [
      { leftPx: 0, widthPx: 400 },
      { leftPx: 400, widthPx: 600 },
    ],
    0,
  );
  assert.equal(targetIdx, 1);

  const reordered = reorderVideoTrackClips(bp, 0, 1);
  assert.equal(reordered.videoTrack[0].id, "v2");
  assert.equal(reordered.videoTrack[1].id, "v1");
  assert.equal(reordered.videoTrack[0].timelineStartSec, 0);
  assert.equal(reordered.videoTrack[1].timelineStartSec, 6);

  const swappedAud = swapTrackClipOrder(
    [
      { id: "a1", timelineStartSec: 0 },
      { id: "a2", timelineStartSec: 4 },
    ],
    0,
    1,
  );
  assert.equal(swappedAud[0].id, "a2");
  assert.equal(swappedAud[0].timelineStartSec, 0);
});

test("AI Suggest engine ranks valid library items across all editor panels", () => {
  const bp = addOrToggleBeatMark(makeSampleBlueprint(), 2.0, "drop");
  const clip = bp.videoTrack[0];

  const effects = suggestEffectsForContext(clip, bp);
  assert.ok(effects.length >= 3);
  assert.ok(effects[0].score >= effects[1].score);

  const curves = suggestSpeedCurvesForContext(clip, bp);
  assert.ok(curves.length >= 3);

  const graphs = suggestKeyframeGraphsForContext(clip);
  assert.ok(graphs.length >= 3);

  const anims = suggestAnimationsForContext(clip, bp);
  assert.ok(anims.some((a) => a.tab === "in"));
  assert.ok(anims.some((a) => a.tab === "out"));

  const textFx = suggestTextEffectsForContext(bp.textTrack[0]);
  assert.ok(textFx.length >= 3);

  const trans = suggestTransitionsForContext(bp);
  assert.ok(trans.length >= 3);
});

test("Custom font storage gracefully falls back in non-browser environment", async () => {
  saveCustomFonts([]);
  assert.deepEqual(loadCustomFonts(), []);
  const dbList = await loadCustomFontsFromDb();
  assert.ok(Array.isArray(dbList));
});
