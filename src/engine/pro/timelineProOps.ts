/**
 * VeloxCut AI — Pro NLE Timeline Operations Engine (Pure TypeScript, Zero DOM)
 * Covers Magnetic/Free-Floating modes, Ripple Trim/Delete, Roll/Slip/Slide/Rate-Stretch,
 * Split-All, Compound Clips, Selective Attribute Copy, Gap Closer, Markers & Scene Cuts.
 */
import type {
  EditorBlueprint,
  TimelineMarker,
  VideoClip,
} from "../../types/editor";
import { getClipDurationSec } from "../keyframeEngine";

export type SelectiveAttributeGroup = "color" | "speed" | "effects" | "transform" | "mask" | "chroma";

export function recalcTimelineByMode(
  clips: VideoClip[],
  mode: "magnetic" | "free" = "magnetic",
): { clips: VideoClip[]; totalDurationSec: number } {
  if (mode === "free") {
    let maxEnd = 0;
    const normalized = clips.map((c) => {
      const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
      const start = Math.max(0, Number(c.timelineStartSec.toFixed(3)));
      maxEnd = Math.max(maxEnd, start + dur);
      return { ...c, timelineStartSec: start };
    });
    return {
      clips: normalized,
      totalDurationSec: Number(Math.max(0.5, maxEnd).toFixed(2)),
    };
  }

  let cursor = 0;
  const packed = clips.map((c) => {
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    const updated: VideoClip = {
      ...c,
      timelineStartSec: Number(cursor.toFixed(3)),
    };
    cursor += dur;
    return updated;
  });
  return {
    clips: packed,
    totalDurationSec: Number(Math.max(0.5, cursor).toFixed(2)),
  };
}

export function findTimelineGaps(clips: VideoClip[]): Array<{ startSec: number; endSec: number; durationSec: number }> {
  const sorted = [...clips].sort((a, b) => a.timelineStartSec - b.timelineStartSec);
  const gaps: Array<{ startSec: number; endSec: number; durationSec: number }> = [];
  let cursor = 0;
  for (const clip of sorted) {
    const start = Math.max(0, clip.timelineStartSec);
    if (start - cursor > 0.03) {
      gaps.push({
        startSec: Number(cursor.toFixed(3)),
        endSec: Number(start.toFixed(3)),
        durationSec: Number((start - cursor).toFixed(3)),
      });
    }
    const dur = getClipDurationSec(clip.trimStartSec, clip.trimEndSec, clip.speed);
    cursor = Math.max(cursor, start + dur);
  }
  return gaps;
}

export function closeAllTimelineGaps(bp: EditorBlueprint): EditorBlueprint {
  const sorted = [...bp.videoTrack].sort((a, b) => a.timelineStartSec - b.timelineStartSec);
  const { clips, totalDurationSec } = recalcTimelineByMode(sorted, "magnetic");
  return {
    ...bp,
    timelineMode: "magnetic",
    videoTrack: clips,
    totalDurationSec,
    updatedAtIso: new Date().toISOString(),
  };
}

export function rippleDeleteClip(bp: EditorBlueprint, clipId: string): EditorBlueprint {
  const target = bp.videoTrack.find((c) => c.id === clipId);
  if (!target) {
    return {
      ...bp,
      overlayTrack: bp.overlayTrack.filter((o) => o.id !== clipId),
      updatedAtIso: new Date().toISOString(),
    };
  }
  if (bp.videoTrack.length <= 1) return bp;
  const dur = getClipDurationSec(target.trimStartSec, target.trimEndSec, target.speed);
  const targetEnd = target.timelineStartSec + dur;
  const remaining = bp.videoTrack.filter((c) => c.id !== clipId);
  const { clips, totalDurationSec } = recalcTimelineByMode(remaining, "magnetic");

  // Shift downstream tracks cleanly
  const shiftAfter = (sec: number) => (sec >= targetEnd - 0.01 ? Math.max(0, Number((sec - dur).toFixed(3))) : sec);
  return {
    ...bp,
    videoTrack: clips,
    totalDurationSec,
    overlayTrack: bp.overlayTrack.map((o) => ({ ...o, timelineStartSec: shiftAfter(o.timelineStartSec) })),
    textTrack: bp.textTrack.map((t) => ({
      ...t,
      startSec: shiftAfter(t.startSec),
      endSec: Math.max(0.2, shiftAfter(t.endSec)),
    })),
    audioTrack: bp.audioTrack.map((a) => ({ ...a, timelineStartSec: shiftAfter(a.timelineStartSec) })),
    effectTrack: bp.effectTrack.map((f) => ({
      ...f,
      startSec: shiftAfter(f.startSec),
      endSec: Math.max(0.2, shiftAfter(f.endSec)),
    })),
    updatedAtIso: new Date().toISOString(),
  };
}

export function rippleTrimClip(
  bp: EditorBlueprint,
  clipId: string,
  edge: "left" | "right",
  deltaSec: number,
): EditorBlueprint {
  const list = bp.videoTrack.map((c) => {
    if (c.id !== clipId) return c;
    if (edge === "left") {
      const nextStart = Math.max(0, Math.min(c.trimEndSec - 0.25, Number((c.trimStartSec + deltaSec).toFixed(3))));
      return { ...c, trimStartSec: nextStart };
    }
    const nextEnd = Math.max(
      c.trimStartSec + 0.25,
      Math.min(Math.max(c.sourceDurationSec, 60), Number((c.trimEndSec + deltaSec).toFixed(3))),
    );
    return { ...c, trimEndSec: nextEnd };
  });
  const { clips, totalDurationSec } = recalcTimelineByMode(list, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}

/** Roll edit: moves cut boundary between clip[idx] and clip[idx+1] without shifting timeline duration */
export function rollEditJunction(bp: EditorBlueprint, leftClipId: string, deltaSec: number): EditorBlueprint {
  const idx = bp.videoTrack.findIndex((c) => c.id === leftClipId);
  if (idx < 0 || idx >= bp.videoTrack.length - 1) return bp;
  const left = bp.videoTrack[idx];
  const right = bp.videoTrack[idx + 1];

  const minLeftRoom = -(left.trimEndSec - left.trimStartSec - 0.25);
  const maxLeftRoom = Math.max(0, right.trimEndSec - right.trimStartSec - 0.25);
  const clamped = Math.max(minLeftRoom, Math.min(maxLeftRoom, deltaSec));

  const nextLeft: VideoClip = {
    ...left,
    trimEndSec: Number((left.trimEndSec + clamped * left.speed).toFixed(3)),
  };
  const nextRight: VideoClip = {
    ...right,
    trimStartSec: Math.max(0, Number((right.trimStartSec + clamped * right.speed).toFixed(3))),
  };
  const list = [...bp.videoTrack];
  list[idx] = nextLeft;
  list[idx + 1] = nextRight;
  const { clips, totalDurationSec } = recalcTimelineByMode(list, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}

/** Slip edit: shifts source in/out window without changing timeline placement or duration */
export function slipEditClip(bp: EditorBlueprint, clipId: string, deltaSec: number): EditorBlueprint {
  const videoTrack = bp.videoTrack.map((c) => {
    if (c.id !== clipId) return c;
    const windowLen = Math.max(0.25, c.trimEndSec - c.trimStartSec);
    const maxStart = Math.max(0, c.sourceDurationSec - windowLen);
    const nextStart = Math.max(0, Math.min(maxStart, Number((c.trimStartSec + deltaSec).toFixed(3))));
    return {
      ...c,
      trimStartSec: nextStart,
      trimEndSec: Number((nextStart + windowLen).toFixed(3)),
    };
  });
  return { ...bp, videoTrack, updatedAtIso: new Date().toISOString() };
}

/** Slide edit: slides a clip earlier/later between its two neighbors, adjusting neighbors' lengths */
export function slideEditClip(bp: EditorBlueprint, clipId: string, deltaSec: number): EditorBlueprint {
  const idx = bp.videoTrack.findIndex((c) => c.id === clipId);
  if (idx <= 0 || idx >= bp.videoTrack.length - 1) return bp;
  const prevClip = bp.videoTrack[idx - 1];
  const nextClip = bp.videoTrack[idx + 1];
  const minDelta = -(prevClip.trimEndSec - prevClip.trimStartSec - 0.25);
  const maxDelta = nextClip.trimEndSec - nextClip.trimStartSec - 0.25;
  const clamped = Math.max(minDelta, Math.min(maxDelta, deltaSec));

  const list = [...bp.videoTrack];
  list[idx - 1] = {
    ...prevClip,
    trimEndSec: Number((prevClip.trimEndSec + clamped * prevClip.speed).toFixed(3)),
  };
  list[idx + 1] = {
    ...nextClip,
    trimStartSec: Math.max(0, Number((nextClip.trimStartSec + clamped * nextClip.speed).toFixed(3))),
  };
  const { clips, totalDurationSec } = recalcTimelineByMode(list, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}

/** Rate stretch: sets clip speed so timeline output duration matches targetDurationSec */
export function rateStretchClip(
  bp: EditorBlueprint,
  clipId: string,
  targetDurationSec: number,
): EditorBlueprint {
  const safeTarget = Math.max(0.2, targetDurationSec);
  const list = bp.videoTrack.map((c) => {
    if (c.id !== clipId) return c;
    const srcSpan = Math.max(0.2, c.trimEndSec - c.trimStartSec);
    const nextSpeed = Number(Math.max(0.1, Math.min(100, srcSpan / safeTarget)).toFixed(3));
    return { ...c, speed: nextSpeed };
  });
  const { clips, totalDurationSec } = recalcTimelineByMode(list, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}

export function splitAllTracksAtPlayhead(bp: EditorBlueprint, playheadSec: number): EditorBlueprint {
  const splitVideoList: VideoClip[] = [];
  for (const clip of bp.videoTrack) {
    const dur = getClipDurationSec(clip.trimStartSec, clip.trimEndSec, clip.speed);
    const end = clip.timelineStartSec + dur;
    if (!clip.locked && playheadSec > clip.timelineStartSec + 0.15 && playheadSec < end - 0.15) {
      const localOffset = playheadSec - clip.timelineStartSec;
      const srcSplit = clip.trimStartSec + localOffset * clip.speed;
      splitVideoList.push({
        ...clip,
        trimEndSec: Number(srcSplit.toFixed(3)),
        transitionOut: undefined,
      });
      splitVideoList.push({
        ...clip,
        id: `${clip.id}_b_${Math.random().toString(36).slice(2, 6)}`,
        label: `${clip.label} B`,
        trimStartSec: Number(srcSplit.toFixed(3)),
        keyframes: {},
      });
    } else {
      splitVideoList.push(clip);
    }
  }

  const splitTexts = bp.textTrack.flatMap((t) => {
    if (playheadSec > t.startSec + 0.15 && playheadSec < t.endSec - 0.15) {
      return [
        { ...t, endSec: Number(playheadSec.toFixed(3)) },
        {
          ...t,
          id: `${t.id}_b_${Math.random().toString(36).slice(2, 5)}`,
          startSec: Number(playheadSec.toFixed(3)),
        },
      ];
    }
    return [t];
  });

  const { clips, totalDurationSec } = recalcTimelineByMode(splitVideoList, bp.timelineMode ?? "magnetic");
  return {
    ...bp,
    videoTrack: clips,
    textTrack: splitTexts,
    totalDurationSec,
    updatedAtIso: new Date().toISOString(),
  };
}

export function groupCompoundClip(bp: EditorBlueprint, clipIds: string[], name = "Compound Clip"): EditorBlueprint {
  const uniqueIds = new Set(clipIds);
  const members = bp.videoTrack.filter((c) => uniqueIds.has(c.id));
  if (members.length < 2) return bp;

  const firstIdx = bp.videoTrack.findIndex((c) => uniqueIds.has(c.id));
  const totalSrcDur = members.reduce(
    (acc, c) => acc + getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed),
    0,
  );
  const compound: VideoClip = {
    ...members[0],
    id: `compound_${Date.now()}`,
    label: `${name} (${members.length})`,
    sourceDurationSec: totalSrcDur,
    trimStartSec: 0,
    trimEndSec: Number(totalSrcDur.toFixed(3)),
    speed: 1,
    compoundChildren: members,
    labelColor: "#e6be7a",
  };

  const remaining = bp.videoTrack.filter((c) => !uniqueIds.has(c.id));
  remaining.splice(Math.max(0, firstIdx), 0, compound);
  const { clips, totalDurationSec } = recalcTimelineByMode(remaining, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}

export function ungroupCompoundClip(bp: EditorBlueprint, compoundId: string): EditorBlueprint {
  const idx = bp.videoTrack.findIndex((c) => c.id === compoundId);
  if (idx < 0) return bp;
  const target = bp.videoTrack[idx];
  if (!target.compoundChildren || target.compoundChildren.length === 0) return bp;

  const nextList = [...bp.videoTrack];
  nextList.splice(idx, 1, ...target.compoundChildren);
  const { clips, totalDurationSec } = recalcTimelineByMode(nextList, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}

export function copySelectiveAttributes(
  source: VideoClip,
  targets: VideoClip[],
  groups: SelectiveAttributeGroup[],
): VideoClip[] {
  const set = new Set(groups);
  return targets.map((t) => {
    if (t.id === source.id) return t;
    return {
      ...t,
      adjustments: set.has("color") ? JSON.parse(JSON.stringify(source.adjustments)) : t.adjustments,
      speed: set.has("speed") ? source.speed : t.speed,
      speedCurve: set.has("speed") ? source.speedCurve : t.speedCurve,
      effectStack: set.has("effects") ? JSON.parse(JSON.stringify(source.effectStack ?? [])) : t.effectStack,
      transform: set.has("transform") ? { ...source.transform } : t.transform,
      mask: set.has("mask") ? { ...source.mask } : t.mask,
      chromaKey: set.has("chroma") ? { ...source.chromaKey } : t.chromaKey,
    };
  });
}

export function selectClipsBySide(
  clips: VideoClip[],
  playheadSec: number,
  side: "left" | "right",
): string[] {
  return clips
    .filter((c) => {
      const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
      const mid = c.timelineStartSec + dur * 0.5;
      return side === "left" ? mid <= playheadSec + 0.05 : mid >= playheadSec - 0.05;
    })
    .map((c) => c.id);
}

export function addTimelineMarker(
  bp: EditorBlueprint,
  timeSec: number,
  label: string,
  color = "#e6be7a",
): EditorBlueprint {
  const marker: TimelineMarker = {
    id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    timeSec: Number(Math.max(0, timeSec).toFixed(3)),
    label: label.trim() || `Marker @ ${timeSec.toFixed(1)}s`,
    color,
  };
  const nextMarkers = [...(bp.markers ?? []), marker].sort((a, b) => a.timeSec - b.timeSec);
  return { ...bp, markers: nextMarkers, updatedAtIso: new Date().toISOString() };
}

export function findNextPrevCutOrMarker(
  bp: EditorBlueprint,
  playheadSec: number,
  dir: "next" | "prev",
): number {
  const stops = new Set<number>([0, bp.totalDurationSec]);
  for (const c of bp.videoTrack) {
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    stops.add(Number(c.timelineStartSec.toFixed(3)));
    stops.add(Number((c.timelineStartSec + dur).toFixed(3)));
  }
  for (const m of bp.markers ?? []) {
    stops.add(Number(m.timeSec.toFixed(3)));
  }
  const sorted = Array.from(stops).sort((a, b) => a - b);
  if (dir === "next") {
    return sorted.find((s) => s > playheadSec + 0.04) ?? bp.totalDurationSec;
  }
  const reversed = [...sorted].reverse();
  return reversed.find((s) => s < playheadSec - 0.04) ?? 0;
}

/** Heuristic Smart Scene Cut splitter: divides a long clip at beat points or balanced editorial intervals */
export function splitClipByDetectedScenes(
  bp: EditorBlueprint,
  clipId: string,
  cutOffsetsSec: number[],
): EditorBlueprint {
  const idx = bp.videoTrack.findIndex((c) => c.id === clipId);
  if (idx < 0) return bp;
  const clip = bp.videoTrack[idx];
  const srcLen = Math.max(0.5, clip.trimEndSec - clip.trimStartSec);
  const validCuts = cutOffsetsSec
    .filter((t) => t > 0.3 && t < srcLen - 0.3)
    .sort((a, b) => a - b);
  if (validCuts.length === 0) return bp;

  const edges = [0, ...validCuts, srcLen];
  const pieces: VideoClip[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const start = clip.trimStartSec + edges[i];
    const end = clip.trimStartSec + edges[i + 1];
    pieces.push({
      ...clip,
      id: i === 0 ? clip.id : `${clip.id}_sc_${i}_${Date.now()}`,
      label: `${clip.label} #${i + 1}`,
      trimStartSec: Number(start.toFixed(3)),
      trimEndSec: Number(end.toFixed(3)),
      keyframes: i === 0 ? clip.keyframes : {},
    });
  }
  const list = [...bp.videoTrack];
  list.splice(idx, 1, ...pieces);
  const { clips, totalDurationSec } = recalcTimelineByMode(list, bp.timelineMode ?? "magnetic");
  return { ...bp, videoTrack: clips, totalDurationSec, updatedAtIso: new Date().toISOString() };
}
