/**
 * VeloxCut AI — Universal Timeline Layer Manipulation, Alight Motion Beat Marks,
 * Magnetic Snapping & Press-and-Hold Clip Reordering (Pure TypeScript, Zero DOM).
 */
import type {
  AudioTrackItem,
  EditorBlueprint,
  EffectSpan,
  TimelineMarker,
  VectorLayerItem,
  VideoClip,
} from "../types/editor";
import { getClipDurationSec } from "./keyframeEngine";
import { recalcTimelineByMode } from "./pro/timelineProOps";

/** Drops or toggles a crisp red/gold Alight Motion-style vertical beat mark on the timeline ruler. */
export function addOrToggleBeatMark(
  bp: EditorBlueprint,
  timeSec: number,
  mode: "drop" | "toggle" = "drop",
): EditorBlueprint {
  const safeT = Math.max(0, Math.min(Math.max(0.5, bp.totalDurationSec), Number(timeSec.toFixed(3))));
  const existing = bp.markers ?? [];
  const nearIdx = existing.findIndex(
    (m) => (m.kind ?? "beat") === "beat" && Math.abs(m.timeSec - safeT) <= 0.08,
  );

  if (nearIdx >= 0) {
    if (mode === "toggle") {
      const next = existing.filter((_, idx) => idx !== nearIdx);
      return { ...bp, markers: next, updatedAtIso: new Date().toISOString() };
    }
    // Slight deduplication guard while tapping rapidly during playback
    if (Math.abs(existing[nearIdx].timeSec - safeT) < 0.03) {
      return bp;
    }
  }

  const beatMarker: TimelineMarker = {
    id: `beat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    timeSec: safeT,
    label: `Beat @ ${safeT.toFixed(2)}s`,
    color: "#ff2814",
    kind: "beat",
  };
  const nextMarkers = [...existing, beatMarker].sort((a, b) => a.timeSec - b.timeSec);
  return {
    ...bp,
    markers: nextMarkers,
    updatedAtIso: new Date().toISOString(),
  };
}

export function removeBeatMarkById(bp: EditorBlueprint, markerId: string): EditorBlueprint {
  const nextMarkers = (bp.markers ?? []).filter((m) => m.id !== markerId);
  return { ...bp, markers: nextMarkers, updatedAtIso: new Date().toISOString() };
}

/** Collects manual Alight Motion beat marks + detected audio beat timestamps + cut boundaries for magnetic snap. */
export function collectAllSnapTargetsSec(bp: EditorBlueprint): number[] {
  const pts = new Set<number>([0, Number(bp.totalDurationSec.toFixed(3))]);
  for (const m of bp.markers ?? []) {
    pts.add(Number(m.timeSec.toFixed(3)));
  }
  for (const a of bp.audioTrack ?? []) {
    pts.add(Number(a.timelineStartSec.toFixed(3)));
    pts.add(Number((a.timelineStartSec + Math.max(0.2, a.durationSec)).toFixed(3)));
    for (const bt of a.beatTimestampsSec ?? []) {
      pts.add(Number(bt.toFixed(3)));
    }
  }
  for (const c of bp.videoTrack ?? []) {
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    pts.add(Number(c.timelineStartSec.toFixed(3)));
    pts.add(Number((c.timelineStartSec + dur).toFixed(3)));
  }
  return Array.from(pts).sort((a, b) => a - b);
}

/** Snaps a timestamp magnetically to the nearest beat mark or cut when within pixel threshold. */
export function snapTimeToBeatMarks(
  rawSec: number,
  snapTargetsSec: number[],
  pxPerSec: number,
  snapPxThreshold = 10,
): { snappedSec: number; didSnap: boolean; matchedSec: number | null } {
  const tolSec = snapPxThreshold / Math.max(12, pxPerSec);
  let bestTarget: number | null = null;
  let bestDelta = tolSec;
  for (const t of snapTargetsSec) {
    const d = Math.abs(rawSec - t);
    if (d <= bestDelta) {
      bestDelta = d;
      bestTarget = t;
    }
  }
  if (bestTarget !== null) {
    return {
      snappedSec: Number(Math.max(0, bestTarget).toFixed(3)),
      didSnap: true,
      matchedSec: bestTarget,
    };
  }
  return {
    snappedSec: Number(Math.max(0, rawSec).toFixed(3)),
    didSnap: false,
    matchedSec: null,
  };
}

/** Reorders contiguous clips on the main video track and cleanly recalculates timeline start times. */
export function reorderVideoTrackClips(
  bp: EditorBlueprint,
  fromIndex: number,
  toIndex: number,
): EditorBlueprint {
  const list = [...bp.videoTrack];
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return bp;
  }
  const [moved] = list.splice(fromIndex, 1);
  list.splice(toIndex, 0, moved);
  const { clips, totalDurationSec } = recalcTimelineByMode(list, bp.timelineMode ?? "magnetic");
  return {
    ...bp,
    videoTrack: clips,
    totalDurationSec,
    updatedAtIso: new Date().toISOString(),
  };
}

/** Computes target insertion index for Press-and-Hold horizontal clip reordering. */
export function computeReorderTargetIndex(
  dragCenterPx: number,
  clips: Array<{ leftPx: number; widthPx: number }>,
  fallbackIndex: number,
): number {
  if (clips.length <= 1) return 0;
  for (let i = 0; i < clips.length; i++) {
    const mid = clips[i].leftPx + clips[i].widthPx * 0.5;
    if (dragCenterPx < mid) {
      return i;
    }
  }
  return Math.max(0, Math.min(clips.length - 1, clips.length - 1 >= 0 ? clips.length - 1 : fallbackIndex));
}

/** Reorders non-magnetic floating tracks (overlay / audio) visually & swaps start times if needed. */
export function swapTrackClipOrder<T extends { id: string; timelineStartSec: number }>(
  items: T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const copy = [...items];
  const fromStart = copy[fromIndex].timelineStartSec;
  const toStart = copy[toIndex].timelineStartSec;
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  copy[toIndex] = { ...copy[toIndex], timelineStartSec: toStart };
  copy[fromIndex] = { ...copy[fromIndex], timelineStartSec: fromStart };
  return copy;
}

/** Move or trim an Overlay/PIP clip cleanly with timeline bounds. */
export function applyOverlaySpanEdit(
  bp: EditorBlueprint,
  overlayId: string,
  startSec: number,
  endSec: number,
): EditorBlueprint {
  const safeStart = Math.max(0, Number(startSec.toFixed(3)));
  const safeEnd = Math.max(safeStart + 0.25, Number(endSec.toFixed(3)));
  const nextOverlay = bp.overlayTrack.map((ov) => {
    if (ov.id !== overlayId) return ov;
    const targetDur = Math.max(0.25, safeEnd - safeStart);
    const maxSrc = Math.max(ov.sourceDurationSec, targetDur * ov.speed, 30);
    const nextTrimEnd = Math.min(maxSrc, Number((ov.trimStartSec + targetDur * ov.speed).toFixed(3)));
    return {
      ...ov,
      timelineStartSec: safeStart,
      trimEndSec: Math.max(ov.trimStartSec + 0.25, nextTrimEnd),
    };
  });
  return {
    ...bp,
    overlayTrack: nextOverlay,
    totalDurationSec: Math.max(bp.totalDurationSec, safeEnd),
    updatedAtIso: new Date().toISOString(),
  };
}

/** Move or trim an Audio track clip cleanly. */
export function applyAudioSpanEdit(
  bp: EditorBlueprint,
  audioId: string,
  startSec: number,
  endSec: number,
): EditorBlueprint {
  const safeStart = Math.max(0, Number(startSec.toFixed(3)));
  const safeEnd = Math.max(safeStart + 0.25, Number(endSec.toFixed(3)));
  const nextDur = Number((safeEnd - safeStart).toFixed(3));
  const nextAudio = bp.audioTrack.map((aud) => {
    if (aud.id !== audioId) return aud;
    const deltaStart = safeStart - aud.timelineStartSec;
    return {
      ...aud,
      timelineStartSec: safeStart,
      durationSec: nextDur,
      beatTimestampsSec: (aud.beatTimestampsSec ?? []).map((bt) =>
        Number(Math.max(0, bt + deltaStart).toFixed(3)),
      ),
    };
  });
  return {
    ...bp,
    audioTrack: nextAudio,
    updatedAtIso: new Date().toISOString(),
  };
}

/** Move or trim any Text, Caption, or Sticker overlay in textTrack. */
export function applyTextSpanEdit(
  bp: EditorBlueprint,
  textId: string,
  startSec: number,
  endSec: number,
): EditorBlueprint {
  const safeStart = Math.max(0, Number(startSec.toFixed(3)));
  const safeEnd = Math.max(safeStart + 0.25, Number(endSec.toFixed(3)));
  return {
    ...bp,
    textTrack: bp.textTrack.map((t) =>
      t.id === textId ? { ...t, startSec: safeStart, endSec: safeEnd } : t,
    ),
    updatedAtIso: new Date().toISOString(),
  };
}

/** Move or trim any Vector/Sticker item in vectorTrack. */
export function applyVectorSpanEdit(
  bp: EditorBlueprint,
  vectorId: string,
  startSec: number,
  endSec: number,
): EditorBlueprint {
  const safeStart = Math.max(0, Number(startSec.toFixed(3)));
  const safeEnd = Math.max(safeStart + 0.25, Number(endSec.toFixed(3)));
  return {
    ...bp,
    vectorTrack: (bp.vectorTrack ?? []).map((v) =>
      v.id === vectorId ? { ...v, startSec: safeStart, endSec: safeEnd } : v,
    ),
    updatedAtIso: new Date().toISOString(),
  };
}

/** Split an Overlay/PIP clip cleanly at playheadSec. */
export function splitOverlayClipAtTime(
  bp: EditorBlueprint,
  overlayId: string,
  playheadSec: number,
): { blueprint: EditorBlueprint; splitId: string | null } {
  const idx = bp.overlayTrack.findIndex((o) => o.id === overlayId);
  if (idx < 0) return { blueprint: bp, splitId: null };
  const target = bp.overlayTrack[idx];
  const dur = getClipDurationSec(target.trimStartSec, target.trimEndSec, target.speed);
  const localT = playheadSec - target.timelineStartSec;
  const offset = localT > 0.2 && localT < dur - 0.2 ? localT : dur / 2;
  if (dur <= 0.45) return { blueprint: bp, splitId: null };

  const srcSplit = target.trimStartSec + offset * target.speed;
  const splitId = `${target.id}_b_${Date.now().toString(36)}`;
  const first: VideoClip = {
    ...target,
    trimEndSec: Number(srcSplit.toFixed(3)),
    transitionOut: undefined,
  };
  const second: VideoClip = {
    ...target,
    id: splitId,
    label: `${target.label} B`,
    timelineStartSec: Number((target.timelineStartSec + offset).toFixed(3)),
    trimStartSec: Number(srcSplit.toFixed(3)),
    keyframes: {},
  };
  const next = [...bp.overlayTrack];
  next.splice(idx, 1, first, second);
  return {
    blueprint: { ...bp, overlayTrack: next, updatedAtIso: new Date().toISOString() },
    splitId,
  };
}

/** Split an Audio clip cleanly at playheadSec. */
export function splitAudioClipAtTime(
  bp: EditorBlueprint,
  audioId: string,
  playheadSec: number,
): { blueprint: EditorBlueprint; splitId: string | null } {
  const idx = bp.audioTrack.findIndex((a) => a.id === audioId);
  if (idx < 0) return { blueprint: bp, splitId: null };
  const target = bp.audioTrack[idx];
  const dur = Math.max(0.25, target.durationSec);
  if (dur <= 0.45) return { blueprint: bp, splitId: null };
  const localT = playheadSec - target.timelineStartSec;
  const offset = localT > 0.2 && localT < dur - 0.2 ? localT : dur / 2;
  const splitGlobal = Number((target.timelineStartSec + offset).toFixed(3));
  const splitId = `${target.id}_b_${Date.now().toString(36)}`;

  const first: AudioTrackItem = {
    ...target,
    durationSec: Number(offset.toFixed(3)),
    beatTimestampsSec: (target.beatTimestampsSec ?? []).filter((b) => b < splitGlobal),
  };
  const second: AudioTrackItem = {
    ...target,
    id: splitId,
    label: `${target.label} B`,
    timelineStartSec: splitGlobal,
    durationSec: Number((dur - offset).toFixed(3)),
    beatTimestampsSec: (target.beatTimestampsSec ?? []).filter((b) => b >= splitGlobal),
    keyframes: {},
  };
  const next = [...bp.audioTrack];
  next.splice(idx, 1, first, second);
  return {
    blueprint: { ...bp, audioTrack: next, updatedAtIso: new Date().toISOString() },
    splitId,
  };
}

/** Split a Text / Caption / Sticker overlay cleanly at playheadSec. */
export function splitTextLayerAtTime(
  bp: EditorBlueprint,
  textId: string,
  playheadSec: number,
): { blueprint: EditorBlueprint; splitId: string | null } {
  const idx = bp.textTrack.findIndex((t) => t.id === textId);
  if (idx < 0) return { blueprint: bp, splitId: null };
  const target = bp.textTrack[idx];
  const dur = target.endSec - target.startSec;
  if (dur <= 0.45) return { blueprint: bp, splitId: null };
  const localT = playheadSec - target.startSec;
  const offset = localT > 0.2 && localT < dur - 0.2 ? localT : dur / 2;
  const splitAt = Number((target.startSec + offset).toFixed(3));
  const splitId = `${target.id}_b_${Date.now().toString(36)}`;
  const next = [...bp.textTrack];
  next.splice(
    idx,
    1,
    { ...target, endSec: splitAt },
    { ...target, id: splitId, startSec: splitAt, keyframes: {} },
  );
  return {
    blueprint: { ...bp, textTrack: next, updatedAtIso: new Date().toISOString() },
    splitId,
  };
}

/** Split an Effect span cleanly at playheadSec. */
export function splitEffectSpanAtTime(
  bp: EditorBlueprint,
  effectId: string,
  playheadSec: number,
): { blueprint: EditorBlueprint; splitId: string | null } {
  const idx = bp.effectTrack.findIndex((f) => f.id === effectId);
  if (idx < 0) return { blueprint: bp, splitId: null };
  const target = bp.effectTrack[idx];
  const dur = target.endSec - target.startSec;
  if (dur <= 0.45) return { blueprint: bp, splitId: null };
  const localT = playheadSec - target.startSec;
  const offset = localT > 0.2 && localT < dur - 0.2 ? localT : dur / 2;
  const splitAt = Number((target.startSec + offset).toFixed(3));
  const splitId = `${target.id}_b_${Date.now().toString(36)}`;
  const first: EffectSpan = { ...target, endSec: splitAt };
  const second: EffectSpan = { ...target, id: splitId, name: `${target.name} B`, startSec: splitAt, keyframes: {} };
  const next = [...bp.effectTrack];
  next.splice(idx, 1, first, second);
  return {
    blueprint: { ...bp, effectTrack: next, updatedAtIso: new Date().toISOString() },
    splitId,
  };
}

/** Split a Filter / Adjustment span cleanly at playheadSec. */
export function splitAdjustmentSpanAtTime(
  bp: EditorBlueprint,
  adjId: string,
  playheadSec: number,
): { blueprint: EditorBlueprint; splitId: string | null } {
  const idx = bp.adjustmentTrack.findIndex((a) => a.id === adjId);
  if (idx < 0) return { blueprint: bp, splitId: null };
  const target = bp.adjustmentTrack[idx];
  const dur = target.endSec - target.startSec;
  if (dur <= 0.45) return { blueprint: bp, splitId: null };
  const localT = playheadSec - target.startSec;
  const offset = localT > 0.2 && localT < dur - 0.2 ? localT : dur / 2;
  const splitAt = Number((target.startSec + offset).toFixed(3));
  const splitId = `${target.id}_b_${Date.now().toString(36)}`;
  const next = [...bp.adjustmentTrack];
  next.splice(
    idx,
    1,
    { ...target, endSec: splitAt },
    { ...target, id: splitId, startSec: splitAt },
  );
  return {
    blueprint: { ...bp, adjustmentTrack: next, updatedAtIso: new Date().toISOString() },
    splitId,
  };
}

/** Split a Sticker / Vector layer cleanly at playheadSec. */
export function splitVectorLayerAtTime(
  bp: EditorBlueprint,
  vectorId: string,
  playheadSec: number,
): { blueprint: EditorBlueprint; splitId: string | null } {
  const list = bp.vectorTrack ?? [];
  const idx = list.findIndex((v) => v.id === vectorId);
  if (idx < 0) return { blueprint: bp, splitId: null };
  const target = list[idx];
  const dur = target.endSec - target.startSec;
  if (dur <= 0.45) return { blueprint: bp, splitId: null };
  const localT = playheadSec - target.startSec;
  const offset = localT > 0.2 && localT < dur - 0.2 ? localT : dur / 2;
  const splitAt = Number((target.startSec + offset).toFixed(3));
  const splitId = `${target.id}_b_${Date.now().toString(36)}`;
  const first: VectorLayerItem = { ...target, endSec: splitAt };
  const second: VectorLayerItem = { ...target, id: splitId, name: `${target.name} B`, startSec: splitAt };
  const next = [...list];
  next.splice(idx, 1, first, second);
  return {
    blueprint: { ...bp, vectorTrack: next, updatedAtIso: new Date().toISOString() },
    splitId,
  };
}

/** Classifies a textTrack item into Caption vs Sticker vs Text without breaking legacy blueprints. */
export function classifyTextTrackKind(txt: {
  layerKind?: "text" | "caption" | "sticker";
  textPresetKind?: "2d" | "3d" | "caption";
  captionStyle?: string;
  content?: string;
}): "caption" | "sticker" | "text" {
  if (txt.layerKind) return txt.layerKind;
  if (txt.textPresetKind === "caption" || Boolean(txt.captionStyle)) return "caption";
  const content = (txt.content || "").trim();
  if (content.length > 0 && content.length <= 4 && /[\p{Extended_Pictographic}\u2600-\u27BF]/u.test(content)) {
    return "sticker";
  }
  return "text";
}
