import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Minus,
  Music,
  Palette,
  Plus,
  Scissors,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Type,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { EditorBlueprint, VideoClip } from "../../types/editor";
import type { RecentMediaDraftItem } from "../HomeScreen";
import { QuickMediaPickerModal } from "../studio/QuickMediaPickerModal";
import { getClipDurationSec } from "../../engine/keyframeEngine";
import {
  collectClipKeyframeTimesSec,
  findNearestClipKeyframeSec,
} from "../../engine/keyframeSnapHelper";
import {
  classifyTextTrackKind,
  collectAllSnapTargetsSec,
  computeReorderTargetIndex,
  snapTimeToBeatMarks,
} from "../../engine/timelineLayerOps";
import { DEFAULT_COLOR_ADJUSTMENTS } from "../../engine/shaders";
import { getSafeImageThumb, probeMediaFile } from "../../engine/mediaProbe";

interface TimelinePanelProps {
  blueprint: EditorBlueprint;
  currentTimeSec: number;
  selectedClipId: string | null;
  selectedEffectId: string | null;
  selectedAdjustmentId: string | null;
  selectedTextId: string | null;
  selectedAudioId: string | null;
  selectedVectorId?: string | null;
  showAdjustTrack: boolean;
  isPlaying: boolean;
  subscribePlayhead?: (listener: (tSec: number) => void) => () => void;
  onSeek: (timeSec: number) => void;
  onSelectClip: (clipId: string) => void;
  onSelectEffect: (effectId: string) => void;
  onSelectAdjustment: (adjustmentId: string) => void;
  onSelectText: (textId: string) => void;
  onSelectAudio: (audioId: string) => void;
  onSelectVector?: (vectorId: string) => void;
  onDeselect: () => void;
  onOpenTransition: (clipId: string) => void;
  onTrimClip: (clipId: string, edge: "left" | "right", deltaSec: number) => void;
  onMoveClip: (clipId: string, dir: "left" | "right") => void;
  onReorderClips?: (fromIndex: number, toIndex: number) => void;
  onUpdateOverlaySpan?: (overlayId: string, startSec: number, endSec: number) => void;
  onUpdateAudioSpan?: (audioId: string, startSec: number, endSec: number) => void;
  onUpdateTextSpan?: (textId: string, startSec: number, endSec: number) => void;
  onUpdateVectorSpan?: (vectorId: string, startSec: number, endSec: number) => void;
  onUpdateEffectSpan: (effectId: string, startSec: number, endSec: number) => void;
  onUpdateAdjustmentSpan: (adjId: string, startSec: number, endSec: number) => void;
  onAppendClips?: (clips: VideoClip[]) => void;
  onZoomChange?: (pxPerSec: number) => void;
  onJumpToKeyframe?: (clipId: string, localTimeSec: number) => void;
  onScrubStateChange?: (isScrubbing: boolean) => void;
  onToggleTimelineMode?: () => void;
  onAddBeatMark?: (timeSec: number) => void;
  onRemoveMarker?: (markerId: string) => void;
  onAddMarker?: (timeSec: number) => void;
  onJumpCutOrMarker?: (dir: "prev" | "next") => void;
  onCloseGaps?: () => void;
  onSplitAllTracks?: () => void;
  onToggleMuteAll?: () => void;
  onOpenCover?: () => void;
  onOpenAudioPicker?: () => void;
  onOpenTextSheet?: () => void;
  onOpenAiClipper?: () => void;
}

type SpanDragState = {
  kind: "effect" | "adjust" | "overlay" | "audio" | "text" | "vector";
  id: string;
  mode: "move" | "left" | "right";
  startX: number;
  origStart: number;
  origEnd: number;
};

type ReorderHoldState = {
  fromIndex: number;
  hoverIndex: number;
  label: string;
  thumb?: string;
};

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  blueprint,
  currentTimeSec,
  selectedClipId,
  selectedEffectId,
  selectedAdjustmentId,
  selectedTextId,
  selectedAudioId,
  selectedVectorId = null,
  showAdjustTrack,
  isPlaying,
  subscribePlayhead,
  onSeek,
  onSelectClip,
  onSelectEffect,
  onSelectAdjustment,
  onSelectText,
  onSelectAudio,
  onSelectVector,
  onDeselect,
  onOpenTransition,
  onTrimClip,
  onMoveClip,
  onReorderClips,
  onUpdateOverlaySpan,
  onUpdateAudioSpan,
  onUpdateTextSpan,
  onUpdateVectorSpan,
  onUpdateEffectSpan,
  onUpdateAdjustmentSpan,
  onAppendClips,
  onZoomChange,
  onJumpToKeyframe,
  onScrubStateChange,
  onToggleTimelineMode,
  onAddBeatMark,
  onRemoveMarker,
  onAddMarker,
  onJumpCutOrMarker,
  onCloseGaps,
  onSplitAllTracks,
  onToggleMuteAll,
  onOpenCover,
  onOpenAudioPicker,
  onOpenTextSheet,
  onOpenAiClipper,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const addClipInputRef = useRef<HTMLInputElement | null>(null);
  const timeReadoutRef = useRef<HTMLSpanElement | null>(null);
  const isProgrammaticScroll = useRef(false);
  const snapTimerRef = useRef<number | null>(null);
  const scrubTimerRef = useRef<number | null>(null);
  const isScrubbingRef = useRef(false);
  const [pxPerSec, setPxPerSec] = useState(64);
  const pxPerSecRef = useRef(pxPerSec);
  pxPerSecRef.current = pxPerSec;
  const [addChoiceOpen, setAddChoiceOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reorderState, setReorderState] = useState<ReorderHoldState | null>(null);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [visibleRangeSec, setVisibleRangeSec] = useState<{ start: number; end: number }>({
    start: 0,
    end: 24,
  });

  const snapTargetsSec = useMemo(() => collectAllSnapTargetsSec(blueprint), [blueprint]);
  const snapTargetsRef = useRef<number[]>(snapTargetsSec);
  snapTargetsRef.current = snapTargetsSec;

  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<{
    clipIdx: number;
    startX: number;
    startY: number;
    label: string;
    thumb?: string;
  } | null>(null);

  const emitScrubBurst = () => {
    if (!isScrubbingRef.current) {
      isScrubbingRef.current = true;
      onScrubStateChange?.(true);
    }
    if (scrubTimerRef.current) window.clearTimeout(scrubTimerRef.current);
    scrubTimerRef.current = window.setTimeout(() => {
      isScrubbingRef.current = false;
      onScrubStateChange?.(false);
    }, 80);
  };

  const syncVisibleRange = () => {
    const el = scrollRef.current;
    if (!el) return;
    const pps = Math.max(10, pxPerSecRef.current);
    const centerSec = el.scrollLeft / pps;
    const halfViewportSec = (el.clientWidth * 0.5) / pps + 2.5;
    const nextStart = Math.max(0, centerSec - halfViewportSec);
    const nextEnd = centerSec + halfViewportSec;
    setVisibleRangeSec((prev) =>
      Math.abs(prev.start - nextStart) > 0.45 || Math.abs(prev.end - nextEnd) > 0.45
        ? { start: nextStart, end: nextEnd }
        : prev,
    );
  };

  useEffect(() => {
    onZoomChange?.(pxPerSec);
    syncVisibleRange();
  }, [pxPerSec, onZoomChange]);

  useEffect(() => {
    syncVisibleRange();
    window.addEventListener("resize", syncVisibleRange);
    return () => {
      window.removeEventListener("resize", syncVisibleRange);
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      if (scrubTimerRef.current) window.clearTimeout(scrubTimerRef.current);
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const trimDragRef = useRef<{
    clipId: string;
    edge: "left" | "right";
    lastX: number;
  } | null>(null);

  const spanDragRef = useRef<SpanDragState | null>(null);
  const pinchPointersRef = useRef<Map<number, number>>(new Map());
  const pinchStartRef = useRef<{ dist: number; basePx: number } | null>(null);

  // Zero-lag 60fps imperative scroll + timecode readout during playback
  useEffect(() => {
    if (!subscribePlayhead) return;
    return subscribePlayhead((tSec) => {
      if (timeReadoutRef.current) {
        timeReadoutRef.current.textContent = `${tSec.toFixed(2)}s`;
      }
      const el = scrollRef.current;
      if (el) {
        const targetLeft = tSec * pxPerSecRef.current;
        if (Math.abs(el.scrollLeft - targetLeft) > 0.5) {
          isProgrammaticScroll.current = true;
          el.scrollLeft = targetLeft;
          requestAnimationFrame(() => {
            isProgrammaticScroll.current = false;
          });
        }
      }
    });
  }, [subscribePlayhead]);

  // Keep scroll aligned when paused/scrubbed/zoomed programmatically
  useEffect(() => {
    if (isPlaying) return;
    const el = scrollRef.current;
    if (!el) return;
    const targetLeft = currentTimeSec * pxPerSec;
    if (Math.abs(el.scrollLeft - targetLeft) > 2) {
      isProgrammaticScroll.current = true;
      el.scrollLeft = targetLeft;
      requestAnimationFrame(() => {
        isProgrammaticScroll.current = false;
      });
    }
  }, [currentTimeSec, pxPerSec, isPlaying]);

  const handleScroll = () => {
    syncVisibleRange();
    if (isProgrammaticScroll.current || !scrollRef.current) return;
    emitScrubBurst();
    const rawT = Math.max(
      0,
      Math.min(blueprint.totalDurationSec, scrollRef.current.scrollLeft / pxPerSecRef.current),
    );
    onSeek(Number(rawT.toFixed(2)));

    // Magnetic snap onto nearby Beat Marks or keyframe once scrubbing settles
    if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    snapTimerRef.current = window.setTimeout(() => {
      if (isPlaying) return;
      const beatSnap = snapTimeToBeatMarks(rawT, snapTargetsRef.current, pxPerSecRef.current, 9);
      if (beatSnap.didSnap && Math.abs(beatSnap.snappedSec - rawT) > 0.015) {
        setSnapGuideSec(beatSnap.matchedSec);
        window.setTimeout(() => setSnapGuideSec(null), 500);
        onSeek(beatSnap.snappedSec);
        return;
      }
      if (!selectedClipId) return;
      const sel =
        blueprint.videoTrack.find((c) => c.id === selectedClipId) ??
        blueprint.overlayTrack.find((c) => c.id === selectedClipId);
      if (!sel) return;
      const localT = rawT - sel.timelineStartSec;
      const dur = getClipDurationSec(sel.trimStartSec, sel.trimEndSec, sel.speed);
      if (localT < -0.25 || localT > dur + 0.25) return;
      const match = findNearestClipKeyframeSec(sel, localT, pxPerSecRef.current);
      if (match && match.deltaMs > 4) {
        const snappedGlobal = Math.max(
          0,
          Math.min(blueprint.totalDurationSec, Number((sel.timelineStartSec + match.timeSec).toFixed(3))),
        );
        onSeek(snappedGlobal);
      }
    }, 130);
  };

  // Global pointer listeners for clip trim handles + universal span move & stretch + press-and-hold reorder
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      // Cancel pending hold timer if user drags away before 320ms
      if (holdStartRef.current && holdTimerRef.current !== null && !reorderState) {
        if (Math.hypot(e.clientX - holdStartRef.current.startX, e.clientY - holdStartRef.current.startY) > 6) {
          window.clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
          holdStartRef.current = null;
        }
      }

      if (reorderState && scrollRef.current) {
        const rect = scrollRef.current.getBoundingClientRect();
        const padLeft = rect.width * 0.5;
        const timelineX = e.clientX - rect.left + scrollRef.current.scrollLeft - padLeft;
        const clipBoxes = blueprint.videoTrack.map((c) => ({
          leftPx: c.timelineStartSec * pxPerSecRef.current,
          widthPx: Math.max(28, getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed) * pxPerSecRef.current),
        }));
        const nextHover = computeReorderTargetIndex(timelineX, clipBoxes, reorderState.fromIndex);
        if (nextHover !== reorderState.hoverIndex) {
          navigator.vibrate?.(10);
          setReorderState((prev) => (prev ? { ...prev, hoverIndex: nextHover } : null));
        }
        return;
      }

      const trim = trimDragRef.current;
      if (trim) {
        const dx = e.clientX - trim.lastX;
        if (Math.abs(dx) < 2) return;
        trim.lastX = e.clientX;
        emitScrubBurst();
        onTrimClip(trim.clipId, trim.edge, dx / pxPerSecRef.current);
        return;
      }

      const span = spanDragRef.current;
      if (span) {
        const deltaSec = (e.clientX - span.startX) / pxPerSecRef.current;
        const maxDur = Math.max(1, blueprint.totalDurationSec + 6);
        const minLen = 0.25;
        let nextStart = span.origStart;
        let nextEnd = span.origEnd;

        if (span.mode === "move") {
          const len = Math.max(minLen, span.origEnd - span.origStart);
          const rawStart = Math.max(0, Math.min(maxDur - len, span.origStart + deltaSec));
          const snapped = snapTimeToBeatMarks(rawStart, snapTargetsRef.current, pxPerSecRef.current, 8);
          nextStart = snapped.snappedSec;
          nextEnd = nextStart + len;
          setSnapGuideSec(snapped.didSnap ? snapped.matchedSec : null);
        } else if (span.mode === "left") {
          const rawStart = Math.max(0, Math.min(span.origEnd - minLen, span.origStart + deltaSec));
          const snapped = snapTimeToBeatMarks(rawStart, snapTargetsRef.current, pxPerSecRef.current, 8);
          nextStart = Math.min(span.origEnd - minLen, snapped.snappedSec);
          setSnapGuideSec(snapped.didSnap ? snapped.matchedSec : null);
        } else if (span.mode === "right") {
          const rawEnd = Math.min(maxDur, Math.max(span.origStart + minLen, span.origEnd + deltaSec));
          const snapped = snapTimeToBeatMarks(rawEnd, snapTargetsRef.current, pxPerSecRef.current, 8);
          nextEnd = Math.max(span.origStart + minLen, snapped.snappedSec);
          setSnapGuideSec(snapped.didSnap ? snapped.matchedSec : null);
        }

        nextStart = Number(nextStart.toFixed(2));
        nextEnd = Number(nextEnd.toFixed(2));
        if (span.kind === "effect") {
          onUpdateEffectSpan(span.id, nextStart, nextEnd);
        } else if (span.kind === "adjust") {
          onUpdateAdjustmentSpan(span.id, nextStart, nextEnd);
        } else if (span.kind === "overlay") {
          onUpdateOverlaySpan?.(span.id, nextStart, nextEnd);
        } else if (span.kind === "audio") {
          onUpdateAudioSpan?.(span.id, nextStart, nextEnd);
        } else if (span.kind === "text") {
          onUpdateTextSpan?.(span.id, nextStart, nextEnd);
        } else if (span.kind === "vector") {
          onUpdateVectorSpan?.(span.id, nextStart, nextEnd);
        }
      }
    };
    const onUp = () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      holdStartRef.current = null;
      if (reorderState) {
        if (reorderState.fromIndex !== reorderState.hoverIndex) {
          onReorderClips?.(reorderState.fromIndex, reorderState.hoverIndex);
        }
        setReorderState(null);
      }
      trimDragRef.current = null;
      spanDragRef.current = null;
      setSnapGuideSec(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [
    blueprint.totalDurationSec,
    blueprint.videoTrack,
    onReorderClips,
    onTrimClip,
    onUpdateAdjustmentSpan,
    onUpdateAudioSpan,
    onUpdateEffectSpan,
    onUpdateOverlaySpan,
    onUpdateTextSpan,
    onUpdateVectorSpan,
    reorderState,
  ]);

  // 2-finger pinch-to-zoom directly on timeline track container
  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    pinchPointersRef.current.set(e.pointerId, e.clientX);
    if (pinchPointersRef.current.size === 2) {
      const xs = Array.from(pinchPointersRef.current.values());
      pinchStartRef.current = {
        dist: Math.max(24, Math.abs(xs[1] - xs[0])),
        basePx: pxPerSecRef.current,
      };
    }
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pinchPointersRef.current.has(e.pointerId)) return;
    pinchPointersRef.current.set(e.pointerId, e.clientX);
    if (pinchPointersRef.current.size === 2 && pinchStartRef.current) {
      const xs = Array.from(pinchPointersRef.current.values());
      const dist = Math.max(24, Math.abs(xs[1] - xs[0]));
      const next = Math.round(
        Math.max(32, Math.min(160, pinchStartRef.current.basePx * (dist / pinchStartRef.current.dist))),
      );
      setPxPerSec(next);
    }
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pinchPointersRef.current.delete(e.pointerId);
    if (pinchPointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
  };

  const handleAddMoreMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !onAppendClips) return;

    let cursorSec = blueprint.videoTrack.reduce((max, c) => {
      const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
      return Math.max(max, c.timelineStartSec + dur);
    }, 0);

    const newClips: VideoClip[] = [];
    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      const probed = await probeMediaFile(file, {
        frameCount: 4,
        defaultImageDurationSec: 3.0,
      });
      if (probed.type === "audio") continue;

      const isVideo = probed.type === "video";
      const durationSec = Math.max(0.5, probed.durationSec);
      const clip: VideoClip = {
        id: `clip_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        mediaId: probed.mediaId,
        s3Key: `local_${file.name}`,
        previewUrl: probed.previewUrl,
        thumbnailUrl: probed.thumbnailUrl,
        thumbnails: probed.thumbnails.length > 0 ? probed.thumbnails : undefined,
        mediaType: isVideo ? "video" : "image",
        label: file.name.replace(/\.[^/.]+$/, "") || (isVideo ? "Video" : "Photo"),
        sourceDurationSec: durationSec,
        trimStartSec: 0,
        trimEndSec: durationSec,
        timelineStartSec: Number(cursorSec.toFixed(3)),
        speed: 1,
        reversed: false,
        frozen: false,
        volume: 1,
        muted: false,
          blendMode: "normal",
          opacity: 1,
          transform: {
            x: 0,
            y: 0,
            scale: 1,
            rotationDeg: 0,
            flipX: false,
            flipY: false,
          },
          mask: {
            shape: "none",
            centerX: 0.5,
            centerY: 0.5,
            scale: 1,
            rotationDeg: 0,
            feather: 0.1,
            invert: false,
          },
          chromaKey: {
            enabled: false,
            hexColor: "#00ff00",
            intensity: 0.35,
            smoothness: 0.15,
            spillSuppress: 0.4,
          },
        adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
        keyframes: {},
      };
      cursorSec += durationSec;
      newClips.push(clip);
    }

    if (newClips.length > 0) onAppendClips(newClips);
    e.target.value = "";
  };

  const handleAddFromPicker = (picked: RecentMediaDraftItem[]) => {
    if (!onAppendClips || picked.length === 0) return;
    let cursorSec = blueprint.videoTrack.reduce((max, c) => {
      const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
      return Math.max(max, c.timelineStartSec + dur);
    }, 0);

    const newClips: VideoClip[] = [];
    for (let idx = 0; idx < picked.length; idx++) {
      const item = picked[idx];
      if (item.type === "audio" || item.type === "sfx") continue;
      const isVideo = item.type === "video";
      const durationSec = Math.max(0.8, (item.durationMs || 4000) / 1000);
      const clip: VideoClip = {
        id: `clip_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        mediaId: item.mediaId,
        s3Key: `picker_${item.filename}`,
        previewUrl: item.previewUrl || item.thumbnailUrl || "",
        thumbnailUrl: item.thumbnailUrl || item.previewUrl,
        thumbnails: item.thumbnails,
        mediaType: isVideo ? "video" : "image",
        label: item.filename.replace(/\.[^/.]+$/, "") || (isVideo ? "Video" : "Photo"),
        sourceDurationSec: durationSec,
        trimStartSec: 0,
        trimEndSec: durationSec,
        timelineStartSec: Number(cursorSec.toFixed(3)),
        speed: 1,
        reversed: false,
        frozen: false,
        volume: 1,
        muted: false,
        blendMode: "normal",
        opacity: 1,
        transform: {
          x: 0,
          y: 0,
          scale: 1,
          rotationDeg: 0,
          flipX: false,
          flipY: false,
        },
        mask: {
          shape: "none",
          centerX: 0.5,
          centerY: 0.5,
          scale: 1,
          rotationDeg: 0,
          feather: 0.1,
          invert: false,
        },
        chromaKey: {
          enabled: false,
          hexColor: "#00ff00",
          intensity: 0.35,
          smoothness: 0.15,
          spillSuppress: 0.4,
        },
        adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
        keyframes: {},
      };
      cursorSec += durationSec;
      newClips.push(clip);
    }
    if (newClips.length > 0) onAppendClips(newClips);
  };

  const lastClipEndSec = blueprint.videoTrack.reduce((max, c) => {
    const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
    return Math.max(max, c.timelineStartSec + dur);
  }, 0);
  const totalWidthPx = Math.max(260, blueprint.totalDurationSec * pxPerSec) + 64;
  const ticks = Array.from(
    { length: Math.ceil(blueprint.totalDurationSec) + 1 },
    (_, i) => i,
  );

  const selectedIndex = blueprint.videoTrack.findIndex((c) => c.id === selectedClipId);
  const textItems = blueprint.textTrack.filter((t) => classifyTextTrackKind(t) === "text");
  const captionItems = blueprint.textTrack.filter((t) => classifyTextTrackKind(t) === "caption");
  const stickerTextItems = blueprint.textTrack.filter((t) => classifyTextTrackKind(t) === "sticker");
  const vectorItems = blueprint.vectorTrack ?? [];

  const shouldRenderAdjustRow = showAdjustTrack || blueprint.adjustmentTrack.length > 0;
  const shouldRenderEffectRow = blueprint.effectTrack.length > 0;
  const shouldRenderTextRow = textItems.length > 0;
  const shouldRenderCaptionRow = captionItems.length > 0;
  const shouldRenderAudioRow = blueprint.audioTrack.length > 0;
  const shouldRenderStickerRow = vectorItems.length > 0 || stickerTextItems.length > 0;

  const allClipsMuted =
    blueprint.videoTrack.length > 0 && blueprint.videoTrack.every((c) => c.muted);
  const coverThumb =
    blueprint.posterUrl ||
    blueprint.videoTrack[0]?.thumbnailUrl ||
    blueprint.videoTrack[0]?.previewUrl;

  return (
    <div className="relative flex flex-col bg-[#0c090a] border-t border-stone-800/80 select-none shrink-0">
      {/* Compact Timeline Header Bar + One-Tap Alight Motion Beat Mark Button */}
      <div className="flex items-center justify-between px-3 py-1 border-b border-stone-800/70 gap-1">
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-stone-300 min-w-0">
          <span ref={timeReadoutRef} className="text-amber-300 font-bold tabular-nums shrink-0">
            {currentTimeSec.toFixed(2)}s
          </span>
          <span className="text-stone-500 hidden sm:inline">/</span>
          <span className="tabular-nums hidden sm:inline">{blueprint.totalDurationSec.toFixed(2)}s</span>
          {selectedIndex >= 0 && (
            <div className="ml-1 flex items-center gap-1">
              <button
                type="button"
                disabled={selectedIndex <= 0}
                onClick={() => selectedClipId && onMoveClip(selectedClipId, "left")}
                className="neon-btn neon-btn-slate px-1.5 py-0.5 text-[10px] rounded-md"
                title="Move clip earlier"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={selectedIndex >= blueprint.videoTrack.length - 1}
                onClick={() => selectedClipId && onMoveClip(selectedClipId, "right")}
                className="neon-btn neon-btn-slate px-1.5 py-0.5 text-[10px] rounded-md"
                title="Move clip later"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Alight Motion-Style One-Tap Beat Mark Button */}
          {onAddBeatMark && (
            <button
              type="button"
              data-testid="timeline-beat-mark-btn"
              onClick={() => onAddBeatMark(currentTimeSec)}
              title="Drop Alight Motion-style Beat Mark at playhead (works playing or paused)"
              aria-label="Drop Beat Mark"
              className="px-2 h-6 rounded-lg border border-[#ff2814]/70 bg-gradient-to-r from-[#ff2814]/25 to-[#e6be7a]/25 text-amber-100 text-[10px] font-black flex items-center gap-1 hover:border-amber-300 active:scale-95 cursor-pointer shadow-[0_0_10px_rgba(255,40,20,0.35)]"
            >
              <Bookmark className="w-3 h-3 text-[#ff2814] fill-[#ff2814]" />
              <span>Beat</span>
            </button>
          )}
          {onToggleTimelineMode && (
            <button
              type="button"
              onClick={onToggleTimelineMode}
              title="Toggle Magnetic vs Free-Floating Timeline"
              className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold border ${
                (blueprint.timelineMode ?? "magnetic") === "magnetic"
                  ? "border-amber-300/60 bg-amber-400/15 text-amber-200"
                  : "border-stone-700 bg-stone-900 text-stone-300"
              }`}
            >
              {(blueprint.timelineMode ?? "magnetic") === "magnetic" ? "MAG" : "FREE"}
            </button>
          )}
          {onJumpCutOrMarker && (
            <>
              <button
                type="button"
                onClick={() => onJumpCutOrMarker("prev")}
                aria-label="Jump to previous cut or marker"
                className="neon-btn neon-btn-slate px-1.5 h-6 rounded-lg text-[10px]"
              >
                ⏮
              </button>
              <button
                type="button"
                onClick={() => onJumpCutOrMarker("next")}
                aria-label="Jump to next cut or marker"
                className="neon-btn neon-btn-slate px-1.5 h-6 rounded-lg text-[10px]"
              >
                ⏭
              </button>
            </>
          )}
          {onAddMarker && (
            <button
              type="button"
              onClick={() => onAddMarker(currentTimeSec)}
              aria-label="Add timeline marker"
              title="Add Chapter Marker"
              className="neon-btn neon-btn-slate px-1.5 h-6 rounded-lg text-[10px] text-amber-200 hidden sm:inline-flex items-center"
            >
              ⚑
            </button>
          )}
          {onSplitAllTracks && (
            <button
              type="button"
              onClick={onSplitAllTracks}
              aria-label="Split all tracks at playhead"
              title="Split All Tracks at Playhead"
              className="hidden sm:inline-flex items-center neon-btn neon-btn-slate px-1.5 h-6 rounded-lg text-[9px]"
            >
              SplitAll
            </button>
          )}
          {(blueprint.timelineMode === "free") && onCloseGaps && (
            <button
              type="button"
              onClick={onCloseGaps}
              className="px-1.5 h-6 rounded-lg bg-amber-400/20 text-amber-200 text-[9px] font-bold"
            >
              CloseGaps
            </button>
          )}
          <button
            type="button"
            onClick={() => setPxPerSec((z) => Math.max(32, z - 12))}
            aria-label="Zoom out timeline"
            className="neon-btn neon-btn-slate w-6 h-6 rounded-lg flex items-center justify-center"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="text-[10px] font-mono text-stone-400 w-8 text-center tabular-nums hidden sm:inline">
            {pxPerSec}px
          </span>
          <button
            type="button"
            onClick={() => setPxPerSec((z) => Math.min(160, z + 12))}
            aria-label="Zoom in timeline"
            className="neon-btn neon-btn-slate w-6 h-6 rounded-lg flex items-center justify-center"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Bird's-Eye Timeline Minimap Scrubber */}
      <div
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          onSeek(Number((frac * blueprint.totalDurationSec).toFixed(2)));
        }}
        className="relative h-2 w-full bg-[#050406] border-b border-stone-800/70 cursor-pointer flex overflow-hidden"
        title="Timeline Minimap Scrubber (click to jump)"
      >
        {blueprint.videoTrack.map((c) => {
          const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
          const leftPct = (c.timelineStartSec / Math.max(0.5, blueprint.totalDurationSec)) * 100;
          const widthPct = (dur / Math.max(0.5, blueprint.totalDurationSec)) * 100;
          return (
            <div
              key={c.id}
              className="absolute top-0 bottom-0 bg-amber-400/35 border-r border-black/70"
              style={{ left: `${leftPct}%`, width: `${Math.max(1, widthPct)}%` }}
            />
          );
        })}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-[#ff2814]"
          style={{ left: `${Math.min(100, (currentTimeSec / Math.max(0.5, blueprint.totalDurationSec)) * 100)}%` }}
        />
      </div>

      {/* Press-and-Hold Compact Thumbnail Strip Banner */}
      {reorderState && (
        <div
          data-testid="timeline-reorder-strip"
          className="flex items-center justify-center gap-1.5 px-3 py-1 bg-[#140e0d] border-b border-amber-300/60 shadow-[0_0_16px_rgba(230,190,122,0.3)] z-40"
        >
          <span className="text-[9px] font-black uppercase tracking-wider text-amber-200">
            Reorder Clip → Slot {reorderState.hoverIndex + 1}
          </span>
          <div className="flex items-center gap-1 overflow-x-auto max-w-[260px]">
            {blueprint.videoTrack.map((c, idx) => (
              <span
                key={c.id}
                className={`px-2 py-0.5 rounded text-[9px] font-bold border ${
                  idx === reorderState.hoverIndex
                    ? "border-amber-300 bg-amber-400/35 text-white scale-105"
                    : idx === reorderState.fromIndex
                      ? "border-orange-400/60 bg-orange-500/20 text-amber-200 opacity-75"
                      : "border-stone-800 bg-[#050406] text-stone-400"
                }`}
              >
                {idx + 1}. {c.label.slice(0, 8)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Comfortable Uncluttered Multi-Track Scroll Body with Fixed Center Playhead & CapCut Left Gutter */}
      <div className="relative h-[204px] sm:h-[230px] overflow-hidden">
        <div className="vx-center-playhead" />

        {/* CapCut Left Rail beside Main Track: Mute Audio, Cover Thumbnail & AI Clipper shortcut */}
        <div className="pointer-events-auto absolute left-1.5 top-7 z-30 flex flex-col gap-1 bg-[#0c090a]/90 backdrop-blur-sm border border-stone-800/80 rounded-xl p-1 shadow-lg">
          <div className="flex items-center gap-1">
            {onToggleMuteAll && (
              <button
                type="button"
                data-testid="editor-mute-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMuteAll();
                }}
                aria-label="Toggle clip audio mute"
                title="Mute / Unmute clip audio"
                className="w-8 h-9 rounded-lg bg-[#140e0d] border border-stone-800 hover:border-amber-300/60 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
              >
                {allClipsMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-stone-200" />
                )}
                <span className="text-[7px] font-bold text-stone-400 leading-none">Mute</span>
              </button>
            )}
            {onOpenCover && (
              <button
                type="button"
                data-testid="editor-cover-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCover();
                }}
                aria-label="Edit video cover"
                title="Cover Maker"
                className="relative w-8 h-9 rounded-lg overflow-hidden bg-[#140e0d] border border-amber-300/45 hover:border-amber-300 flex items-end justify-center cursor-pointer"
              >
                {coverThumb ? (
                  <img
                    src={coverThumb}
                    alt="Cover"
                    className="absolute inset-0 w-full h-full object-cover opacity-80"
                  />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-amber-200 mb-3" />
                )}
                <span className="relative z-10 w-full bg-black/75 text-[7px] font-bold text-amber-100 text-center py-0.5 leading-none">
                  Cover
                </span>
              </button>
            )}
          </div>
          {onOpenAiClipper && (
            <button
              type="button"
              data-testid="timeline-ai-clipper-btn"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAiClipper();
              }}
              title="AI Clipper & Smart Co-Pilot"
              aria-label="AI Clipper"
              className="w-full py-0.5 rounded-md bg-gradient-to-r from-[#ff7a36]/20 to-[#e6be7a]/20 border border-amber-300/40 text-[8px] font-black text-amber-200 flex items-center justify-center gap-0.5 cursor-pointer"
            >
              <Scissors className="w-2.5 h-2.5" />
              <span>AI Clip</span>
            </button>
          )}
        </div>

        <div
          ref={scrollRef}
          data-testid="timeline-empty-surface"
          onScroll={handleScroll}
          onClick={() => onDeselect()}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          className="h-full overflow-x-auto overflow-y-auto no-scrollbar touch-pan-x"
          style={{
            paddingLeft: "50%",
            paddingRight: "50%",
            WebkitOverflowScrolling: "touch",
          }}
        >
          <div className="relative py-2 space-y-2 min-h-full" style={{ width: `${totalWidthPx}px` }}>
            {/* Time Ruler + Alight Motion Red/Gold Beat Marks */}
            <div className="relative h-4 border-b border-stone-800/80">
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="absolute top-0 flex flex-col items-start"
                  style={{ left: `${sec * pxPerSec}px` }}
                >
                  <div className="w-px h-2 bg-stone-700" />
                  <span className="text-[9px] font-mono text-stone-400 pl-0.5 leading-none">
                    {sec}s
                  </span>
                </div>
              ))}
              {(blueprint.markers ?? []).map((m) => {
                const isBeat = (m.kind ?? "beat") === "beat";
                return (
                  <div
                    key={m.id}
                    className="absolute top-0 z-20 -translate-x-1/2"
                    style={{ left: `${m.timeSec * pxPerSec}px` }}
                  >
                    <button
                      type="button"
                      data-testid={isBeat ? "timeline-beat-mark" : "timeline-marker"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeek(m.timeSec);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onRemoveMarker?.(m.id);
                      }}
                      title={`${m.label} (double-tap to remove)`}
                      className={`h-3.5 px-1 rounded text-[8px] font-black cursor-pointer flex items-center gap-0.5 ${
                        isBeat
                          ? "bg-gradient-to-r from-[#ff2814] to-[#e6be7a] text-white shadow-[0_0_8px_rgba(255,40,20,0.85)]"
                          : "bg-amber-400 text-black"
                      }`}
                    >
                      <span>{isBeat ? "♦" : "⚑"}</span>
                    </button>
                    {/* Crisp vertical beat hairline spanning across tracks */}
                    <div
                      className="pointer-events-none mx-auto w-[1.5px] h-[178px]"
                      style={{
                        background: isBeat
                          ? "linear-gradient(180deg, rgba(255,40,20,0.95) 0%, rgba(230,190,122,0.55) 55%, rgba(255,40,20,0) 100%)"
                          : "rgba(230,190,122,0.35)",
                      }}
                    />
                  </div>
                );
              })}

              {/* Magnetic snap alignment guide line */}
              {snapGuideSec !== null && (
                <div
                  className="pointer-events-none absolute top-0 w-0.5 h-[186px] bg-amber-300 shadow-[0_0_10px_#e6be7a] z-30"
                  style={{ left: `${snapGuideSec * pxPerSec}px` }}
                />
              )}
            </div>

            {/* Track 1: Main Video Track + Press-and-Hold Reorder + Draggable Trim Handles + Transitions */}
            <div className="relative h-12">
              {blueprint.videoTrack.length === 0 && (
                <div className="flex items-center gap-1.5 text-[10px] text-stone-400 h-full">
                  <Film className="w-3.5 h-3.5" /> Video track empty
                </div>
              )}
              {blueprint.videoTrack.map((clip: VideoClip, idx: number) => {
                const dur = getClipDurationSec(clip.trimStartSec, clip.trimEndSec, clip.speed);
                const leftPx = clip.timelineStartSec * pxPerSec;
                const widthPx = Math.max(28, dur * pxPerSec);
                const isSelected = clip.id === selectedClipId;
                const isHoldDragging = reorderState?.fromIndex === idx;
                const isHoverTarget = reorderState && reorderState.hoverIndex === idx && reorderState.fromIndex !== idx;
                const hasNext = idx < blueprint.videoTrack.length - 1;
                const uniqueKfTimes = collectClipKeyframeTimesSec(clip);

                return (
                  <React.Fragment key={clip.id}>
                    <div
                      data-testid={`timeline-video-clip-${idx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectClip(clip.id);
                      }}
                      onPointerDown={(e) => {
                        if (e.button !== 0 && e.pointerType === "mouse") return;
                        holdStartRef.current = {
                          clipIdx: idx,
                          startX: e.clientX,
                          startY: e.clientY,
                          label: clip.label,
                          thumb: clip.thumbnailUrl || clip.previewUrl,
                        };
                        if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
                        if (onReorderClips && blueprint.videoTrack.length > 1) {
                          holdTimerRef.current = window.setTimeout(() => {
                            if (!holdStartRef.current) return;
                            navigator.vibrate?.(15);
                            onSelectClip(clip.id);
                            setReorderState({
                              fromIndex: holdStartRef.current.clipIdx,
                              hoverIndex: holdStartRef.current.clipIdx,
                              label: holdStartRef.current.label,
                              thumb: holdStartRef.current.thumb,
                            });
                          }, 320);
                        }
                      }}
                      className={`absolute top-0 h-12 rounded-lg overflow-hidden cursor-pointer transition-transform ${
                        isHoldDragging
                          ? "scale-105 z-40 ring-2 ring-amber-300 shadow-[0_10px_28px_rgba(230,190,122,0.65)]"
                          : isHoverTarget
                            ? "z-30 ring-2 ring-orange-400"
                            : isSelected
                              ? "vx-clip-selected z-20"
                              : "border border-stone-800/80 hover:border-amber-400/60"
                      }`}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    >
                      {(() => {
                        const clipEndSec = clip.timelineStartSec + dur;
                        const clipInViewport =
                          clipEndSec >= visibleRangeSec.start &&
                          clip.timelineStartSec <= visibleRangeSec.end;
                        if (!clipInViewport) {
                          return <div className="w-full h-full bg-[#140e0d]" />;
                        }
                        const stripFrames = (clip.thumbnails ?? []).filter((u) => Boolean(u));
                        const safeThumb = getSafeImageThumb({
                          thumbnailUrl: clip.thumbnailUrl,
                          thumbnails: stripFrames,
                          previewUrl: clip.previewUrl,
                          mediaType: clip.mediaType,
                        });
                        if (stripFrames.length > 1) {
                          return (
                            <div className="flex w-full h-full">
                              {stripFrames.map((src, fi) => {
                                const segStart = clip.timelineStartSec + (fi / stripFrames.length) * dur;
                                const segEnd = clip.timelineStartSec + ((fi + 1) / stripFrames.length) * dur;
                                const tileVisible =
                                  segEnd >= visibleRangeSec.start && segStart <= visibleRangeSec.end;
                                return tileVisible ? (
                                  <img
                                    key={`${clip.id}_f_${fi}`}
                                    src={src}
                                    alt={clip.label}
                                    draggable={false}
                                    className="flex-1 min-w-0 h-full object-cover opacity-85"
                                  />
                                ) : (
                                  <div
                                    key={`${clip.id}_f_${fi}`}
                                    className="flex-1 min-w-0 h-full bg-[#140e0d]"
                                  />
                                );
                              })}
                            </div>
                          );
                        }
                        if (safeThumb) {
                          return (
                            <img
                              src={safeThumb}
                              alt={clip.label}
                              draggable={false}
                              className="w-full h-full object-cover opacity-85"
                            />
                          );
                        }
                        return (
                          <div className="w-full h-full bg-gradient-to-br from-[#211510] to-[#0c090a] flex items-center justify-center">
                            <Film className="w-4 h-4 text-amber-300/75" />
                          </div>
                        );
                      })()}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-0.5 flex items-center justify-between gap-1">
                        <span className="text-[9px] font-semibold text-white truncate">
                          {clip.label}
                        </span>
                        {clip.speed !== 1 && (
                          <span className="text-[8px] font-mono text-amber-300 shrink-0">
                            {clip.speed.toFixed(1)}x
                          </span>
                        )}
                      </div>

                      {/* Interactive Tappable Keyframe Diamond Markers */}
                      {uniqueKfTimes.map((kfTimeSec) => (
                        <button
                          key={`${clip.id}_kf_${kfTimeSec}`}
                          type="button"
                          data-testid={`timeline-kf-diamond-${kfTimeSec.toFixed(2)}`}
                          aria-label={`Jump to keyframe at ${kfTimeSec.toFixed(2)}s`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectClip(clip.id);
                            if (onJumpToKeyframe) {
                              onJumpToKeyframe(clip.id, kfTimeSec);
                            } else {
                              onSeek(Number((clip.timelineStartSec + kfTimeSec).toFixed(3)));
                            }
                          }}
                          className="absolute top-0 z-30 -translate-x-1/2 w-5 h-5 flex items-center justify-center cursor-pointer"
                          style={{
                            left: `${Math.min(widthPx - 6, Math.max(6, (kfTimeSec / Math.max(0.2, dur)) * widthPx))}px`,
                          }}
                        >
                          <span className="w-2.5 h-2.5 rotate-45 bg-amber-300 border border-stone-900 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
                        </button>
                      ))}

                      {isSelected && (
                        <>
                          <div
                            className="vx-trim-handle absolute left-0 top-0 rounded-l-md z-30"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              trimDragRef.current = {
                                clipId: clip.id,
                                edge: "left",
                                lastX: e.clientX,
                              };
                            }}
                          >
                            <span className="w-[2px] h-4 bg-stone-700 rounded-full" />
                          </div>
                          <div
                            className="vx-trim-handle absolute right-0 top-0 rounded-r-md z-30"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              trimDragRef.current = {
                                clipId: clip.id,
                                edge: "right",
                                lastX: e.clientX,
                              };
                            }}
                          >
                            <span className="w-[2px] h-4 bg-stone-700 rounded-full" />
                          </div>
                        </>
                      )}
                    </div>

                    {hasNext && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTransition(clip.id);
                        }}
                        title={
                          clip.transitionOut
                            ? `Transition: ${clip.transitionOut.name}`
                            : "Add transition"
                        }
                        aria-label="Edit clip transition"
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30 w-5 h-5 rotate-45 rounded-[4px] flex items-center justify-center border transition-transform active:scale-90 cursor-pointer ${
                          clip.transitionOut
                            ? "bg-gradient-to-br from-amber-300 to-orange-500 border-white shadow-[0_0_10px_rgba(230,190,122,0.8)]"
                            : "bg-[#140e0d] border-stone-700 hover:border-amber-300"
                        }`}
                        style={{ left: `${leftPx + widthPx}px` }}
                      >
                        <Diamond className="w-2.5 h-2.5 -rotate-45 text-white" />
                      </button>
                    )}
                  </React.Fragment>
                );
              })}

              {/* CapCut Exact Timeline "+" (Add Clip) Button with Dual Gallery + Media Picker Choice */}
              {onAppendClips && (
                <>
                  <input
                    ref={addClipInputRef}
                    data-testid="timeline-add-clip-input"
                    type="file"
                    accept="video/*,image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleAddMoreMedia(e)}
                  />
                  <div
                    style={{ left: `${Math.max(0, lastClipEndSec * pxPerSec + 12)}px` }}
                    className="absolute top-1.5 z-30"
                  >
                    <button
                      type="button"
                      data-testid="timeline-add-clip-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAddChoiceOpen((v) => !v);
                      }}
                      title="Add clips (Media Picker or Gallery)"
                      aria-label="Add clips from Media Picker or Gallery"
                      className="w-9 h-9 rounded-lg bg-white text-[#050406] font-black text-xl flex items-center justify-center shadow-[0_2px_10px_rgba(230,190,122,0.45)] ring-1 ring-amber-300/60 active:scale-95 transition-transform cursor-pointer"
                    >
                      <Plus className="w-5 h-5 stroke-[2.75]" />
                    </button>

                    {addChoiceOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute bottom-11 right-0 z-50 w-40 rounded-xl border border-amber-300/50 bg-[#0c090a] p-1.5 shadow-2xl space-y-1"
                      >
                        <button
                          type="button"
                          data-testid="timeline-add-picker-btn"
                          onClick={() => {
                            setAddChoiceOpen(false);
                            setPickerOpen(true);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg text-left text-[11px] font-bold text-amber-100 hover:bg-amber-400/20 flex items-center gap-2 cursor-pointer"
                        >
                          <Film className="w-3.5 h-3.5 text-amber-300" />
                          Media Picker
                        </button>
                        <button
                          type="button"
                          data-testid="timeline-add-gallery-btn"
                          onClick={() => {
                            setAddChoiceOpen(false);
                            addClipInputRef.current?.click();
                          }}
                          className="w-full px-2.5 py-2 rounded-lg text-left text-[11px] font-bold text-stone-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-orange-300" />
                          Gallery
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Track 2 (CapCut Contextual): Dedicated Filter / Adjust Span Track (Draggable & Resizable) */}
            {shouldRenderAdjustRow && (
              <div data-testid="timeline-adjust-track" className="relative h-7">
                {blueprint.adjustmentTrack.length === 0 ? (
                  <div className="h-7 flex items-center gap-1.5 text-[9px] text-amber-200/75 border border-dashed border-amber-400/35 bg-amber-500/5 rounded-md px-2">
                    <SlidersHorizontal className="w-3 h-3 text-amber-300" />
                    Tap a Filter or Adjust control to add a stretchable span
                  </div>
                ) : (
                  blueprint.adjustmentTrack.map((adj) => {
                    const isSelected = adj.id === selectedAdjustmentId;
                    const isFilter = adj.kind === "filter" || (adj.adjustments.lutId && adj.adjustments.lutId !== "none");
                    const leftPx = adj.startSec * pxPerSec;
                    const widthPx = Math.max(40, (adj.endSec - adj.startSec) * pxPerSec);
                    return (
                      <div
                        key={adj.id}
                        data-testid="adjustment-span-bar"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAdjustment(adj.id);
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectAdjustment(adj.id);
                          spanDragRef.current = {
                            kind: "adjust",
                            id: adj.id,
                            mode: "move",
                            startX: e.clientX,
                            origStart: adj.startSec,
                            origEnd: adj.endSec,
                          };
                        }}
                        className={`absolute top-0 h-7 rounded-md border flex items-center gap-1 px-2.5 text-[9px] font-bold cursor-grab active:cursor-grabbing ${
                          isSelected
                            ? "border-white bg-amber-500/35 text-white z-20 ring-1 ring-white/80"
                            : isFilter
                              ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                              : "border-amber-400/55 bg-amber-500/20 text-amber-100"
                        }`}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      >
                        {isFilter ? (
                          <Palette className="w-2.5 h-2.5 shrink-0" />
                        ) : (
                          <SlidersHorizontal className="w-2.5 h-2.5 shrink-0" />
                        )}
                        <span className="truncate">{adj.name}</span>
                        <span className="ml-auto font-mono text-[8px] opacity-75 shrink-0">
                          {(adj.endSec - adj.startSec).toFixed(1)}s
                        </span>

                        {isSelected && (
                          <>
                            <div
                              data-testid="adjust-handle-left"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                spanDragRef.current = {
                                  kind: "adjust",
                                  id: adj.id,
                                  mode: "left",
                                  startX: e.clientX,
                                  origStart: adj.startSec,
                                  origEnd: adj.endSec,
                                };
                              }}
                              className="absolute left-0 inset-y-0 w-2.5 bg-white rounded-l-md cursor-ew-resize flex items-center justify-center z-30"
                            >
                              <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                            </div>
                            <div
                              data-testid="adjust-handle-right"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                spanDragRef.current = {
                                  kind: "adjust",
                                  id: adj.id,
                                  mode: "right",
                                  startX: e.clientX,
                                  origStart: adj.startSec,
                                  origEnd: adj.endSec,
                                };
                              }}
                              className="absolute right-0 inset-y-0 w-2.5 bg-white rounded-r-md cursor-ew-resize flex items-center justify-center z-30"
                            >
                              <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Track 3: Overlay / PIP Track (Draggable + Left/Right Trim Handles) */}
            {blueprint.overlayTrack.length > 0 && (
              <div data-testid="timeline-overlay-track" className="relative h-7">
                {blueprint.overlayTrack.map((ov) => {
                  const dur = getClipDurationSec(ov.trimStartSec, ov.trimEndSec, ov.speed);
                  const isSelected = ov.id === selectedClipId;
                  return (
                    <div
                      key={ov.id}
                      data-testid="overlay-span-bar"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectClip(ov.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectClip(ov.id);
                        spanDragRef.current = {
                          kind: "overlay",
                          id: ov.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: ov.timelineStartSec,
                          origEnd: ov.timelineStartSec + dur,
                        };
                      }}
                      className={`absolute top-0 h-7 rounded-md border flex items-center gap-1 px-2.5 text-[9px] font-semibold cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? "border-amber-300 bg-amber-400/30 text-white z-20 ring-1 ring-white/75"
                          : "border-orange-500/50 bg-orange-500/20 text-orange-200"
                      }`}
                      style={{
                        left: `${ov.timelineStartSec * pxPerSec}px`,
                        width: `${Math.max(44, dur * pxPerSec)}px`,
                      }}
                    >
                      <Layers className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{ov.label}</span>
                      {isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = {
                                kind: "overlay",
                                id: ov.id,
                                mode: "left",
                                startX: e.clientX,
                                origStart: ov.timelineStartSec,
                                origEnd: ov.timelineStartSec + dur,
                              };
                            }}
                            className="absolute left-0 inset-y-0 w-2.5 bg-white rounded-l-md cursor-ew-resize flex items-center justify-center z-30"
                          >
                            <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                          </div>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = {
                                kind: "overlay",
                                id: ov.id,
                                mode: "right",
                                startX: e.clientX,
                                origStart: ov.timelineStartSec,
                                origEnd: ov.timelineStartSec + dur,
                              };
                            }}
                            className="absolute right-0 inset-y-0 w-2.5 bg-white rounded-r-md cursor-ew-resize flex items-center justify-center z-30"
                          >
                            <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Track 4: Draggable & Resizable Effect Spans (Left/Right white handles!) */}
            {shouldRenderEffectRow && (
              <div data-testid="timeline-effect-track" className="relative h-7">
                {blueprint.effectTrack.map((fx) => {
                  const isSelected = fx.id === selectedEffectId;
                  const leftPx = fx.startSec * pxPerSec;
                  const widthPx = Math.max(44, (fx.endSec - fx.startSec) * pxPerSec);
                  return (
                    <div
                      key={fx.id}
                      data-testid="effect-span-bar"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEffect(fx.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectEffect(fx.id);
                        spanDragRef.current = {
                          kind: "effect",
                          id: fx.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: fx.startSec,
                          origEnd: fx.endSec,
                        };
                      }}
                      className={`absolute top-0 h-7 rounded-md border flex items-center gap-1 px-2.5 text-[9px] font-bold cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? "border-white bg-gradient-to-r from-orange-500/50 to-amber-400/45 text-white shadow-[0_0_12px_rgba(255,95,35,0.45)] z-20 ring-1 ring-white/80"
                          : "border-orange-400/60 bg-orange-500/24 text-orange-100"
                      }`}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    >
                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{fx.name}</span>
                      <span className="ml-auto font-mono text-[8px] opacity-80 shrink-0">
                        {(fx.endSec - fx.startSec).toFixed(1)}s
                      </span>

                      {isSelected && (
                        <>
                          <div
                            data-testid="effect-handle-left"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = {
                                kind: "effect",
                                id: fx.id,
                                mode: "left",
                                startX: e.clientX,
                                origStart: fx.startSec,
                                origEnd: fx.endSec,
                              };
                            }}
                            className="absolute left-0 inset-y-0 w-2.5 bg-white rounded-l-md cursor-ew-resize flex items-center justify-center z-30"
                          >
                            <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                          </div>
                          <div
                            data-testid="effect-handle-right"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = {
                                kind: "effect",
                                id: fx.id,
                                mode: "right",
                                startX: e.clientX,
                                origStart: fx.startSec,
                                origEnd: fx.endSec,
                              };
                            }}
                            className="absolute right-0 inset-y-0 w-2.5 bg-white rounded-r-md cursor-ew-resize flex items-center justify-center z-30"
                          >
                            <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Track 5: Text / 3D Titles (Draggable + Left/Right Trim Handles) */}
            {shouldRenderTextRow && (
              <div data-testid="timeline-text-track" className="relative h-6">
                {textItems.map((txt) => {
                  const isSelected = txt.id === selectedTextId;
                  return (
                    <div
                      key={txt.id}
                      data-testid="text-span-bar"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectText(txt.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectText(txt.id);
                        spanDragRef.current = {
                          kind: "text",
                          id: txt.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: txt.startSec,
                          origEnd: txt.endSec,
                        };
                      }}
                      className={`absolute top-0 h-6 rounded-md border flex items-center gap-1 px-2.5 text-[9px] font-bold cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? "border-amber-300 bg-amber-500/35 text-white z-20 ring-1 ring-white/75"
                          : "border-amber-500/50 bg-amber-500/18 text-amber-200"
                      }`}
                      style={{
                        left: `${txt.startSec * pxPerSec}px`,
                        width: `${Math.max(44, (txt.endSec - txt.startSec) * pxPerSec)}px`,
                      }}
                    >
                      <Type className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{txt.content}</span>
                      {isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "text", id: txt.id, mode: "left", startX: e.clientX, origStart: txt.startSec, origEnd: txt.endSec };
                            }}
                            className="absolute left-0 inset-y-0 w-2 bg-white rounded-l-md cursor-ew-resize z-30"
                          />
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "text", id: txt.id, mode: "right", startX: e.clientX, origStart: txt.startSec, origEnd: txt.endSec };
                            }}
                            className="absolute right-0 inset-y-0 w-2 bg-white rounded-r-md cursor-ew-resize z-30"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Track 5B: Dedicated Auto-Captions Track (CapCut Orange Blocks, Draggable & Trimmable) */}
            {shouldRenderCaptionRow && (
              <div data-testid="timeline-caption-track" className="relative h-6">
                {captionItems.map((cap) => {
                  const isSelected = cap.id === selectedTextId;
                  return (
                    <div
                      key={cap.id}
                      data-testid="caption-span-bar"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectText(cap.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectText(cap.id);
                        spanDragRef.current = {
                          kind: "text",
                          id: cap.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: cap.startSec,
                          origEnd: cap.endSec,
                        };
                      }}
                      className={`absolute top-0 h-6 rounded-md border flex items-center gap-1 px-2.5 text-[9px] font-bold cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? "border-white bg-[#ff7a36]/55 text-white z-20 ring-1 ring-white/80"
                          : "border-[#ff7a36]/65 bg-[#ff7a36]/25 text-amber-100"
                      }`}
                      style={{
                        left: `${cap.startSec * pxPerSec}px`,
                        width: `${Math.max(44, (cap.endSec - cap.startSec) * pxPerSec)}px`,
                      }}
                    >
                      <Subtitles className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{cap.content}</span>
                      {isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "text", id: cap.id, mode: "left", startX: e.clientX, origStart: cap.startSec, origEnd: cap.endSec };
                            }}
                            className="absolute left-0 inset-y-0 w-2 bg-white rounded-l-md cursor-ew-resize z-30"
                          />
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "text", id: cap.id, mode: "right", startX: e.clientX, origStart: cap.startSec, origEnd: cap.endSec };
                            }}
                            className="absolute right-0 inset-y-0 w-2 bg-white rounded-r-md cursor-ew-resize z-30"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Track 6: Stickers & Vectors Track (Draggable & Trimmable) */}
            {shouldRenderStickerRow && (
              <div data-testid="timeline-sticker-track" className="relative h-6">
                {vectorItems.map((vec) => {
                  const isSelected = vec.id === selectedVectorId;
                  return (
                    <div
                      key={vec.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectVector?.(vec.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectVector?.(vec.id);
                        spanDragRef.current = {
                          kind: "vector",
                          id: vec.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: vec.startSec,
                          origEnd: vec.endSec,
                        };
                      }}
                      className={`absolute top-0 h-6 rounded-md border flex items-center gap-1 px-2 text-[9px] font-bold cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? "border-amber-300 bg-rose-500/35 text-white z-20 ring-1 ring-white/75"
                          : "border-rose-400/50 bg-rose-500/20 text-rose-100"
                      }`}
                      style={{
                        left: `${vec.startSec * pxPerSec}px`,
                        width: `${Math.max(40, (vec.endSec - vec.startSec) * pxPerSec)}px`,
                      }}
                    >
                      <Shapes className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{vec.name}</span>
                      {isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "vector", id: vec.id, mode: "left", startX: e.clientX, origStart: vec.startSec, origEnd: vec.endSec };
                            }}
                            className="absolute left-0 inset-y-0 w-2 bg-white rounded-l-md cursor-ew-resize z-30"
                          />
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "vector", id: vec.id, mode: "right", startX: e.clientX, origStart: vec.startSec, origEnd: vec.endSec };
                            }}
                            className="absolute right-0 inset-y-0 w-2 bg-white rounded-r-md cursor-ew-resize z-30"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
                {stickerTextItems.map((stk) => {
                  const isSelected = stk.id === selectedTextId;
                  return (
                    <div
                      key={stk.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectText(stk.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectText(stk.id);
                        spanDragRef.current = {
                          kind: "text",
                          id: stk.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: stk.startSec,
                          origEnd: stk.endSec,
                        };
                      }}
                      className={`absolute top-0 h-6 rounded-md border flex items-center gap-1 px-2 text-[9px] font-bold cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? "border-amber-300 bg-rose-500/35 text-white z-20 ring-1 ring-white/75"
                          : "border-rose-400/50 bg-rose-500/20 text-rose-100"
                      }`}
                      style={{
                        left: `${stk.startSec * pxPerSec}px`,
                        width: `${Math.max(38, (stk.endSec - stk.startSec) * pxPerSec)}px`,
                      }}
                    >
                      <span>{stk.content}</span>
                      {isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "text", id: stk.id, mode: "left", startX: e.clientX, origStart: stk.startSec, origEnd: stk.endSec };
                            }}
                            className="absolute left-0 inset-y-0 w-2 bg-white rounded-l-md cursor-ew-resize z-30"
                          />
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = { kind: "text", id: stk.id, mode: "right", startX: e.clientX, origStart: stk.startSec, origEnd: stk.endSec };
                            }}
                            className="absolute right-0 inset-y-0 w-2 bg-white rounded-r-md cursor-ew-resize z-30"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Track 7: Audio & Beat Dots (Draggable + Left/Right Trim Handles, or CapCut "+ Add audio" row) */}
            {shouldRenderAudioRow ? (
              <div data-testid="timeline-audio-track" className="relative h-7">
                {blueprint.audioTrack.map((aud) => {
                  const isSelected = aud.id === selectedAudioId;
                  return (
                    <div
                      key={aud.id}
                      data-testid="audio-span-bar"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAudio(aud.id);
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectAudio(aud.id);
                        spanDragRef.current = {
                          kind: "audio",
                          id: aud.id,
                          mode: "move",
                          startX: e.clientX,
                          origStart: aud.timelineStartSec,
                          origEnd: aud.timelineStartSec + aud.durationSec,
                        };
                      }}
                      className={`absolute top-0 h-7 rounded-md border flex items-center gap-1.5 px-2.5 text-[9px] font-semibold cursor-grab active:cursor-grabbing overflow-hidden ${
                        isSelected
                          ? "border-emerald-300 bg-emerald-500/35 text-white z-20 ring-1 ring-white/75"
                          : "border-emerald-500/45 bg-emerald-500/16 text-emerald-200"
                      }`}
                      style={{
                        left: `${aud.timelineStartSec * pxPerSec}px`,
                        width: `${Math.max(44, aud.durationSec * pxPerSec)}px`,
                      }}
                    >
                      <Music className="w-2.5 h-2.5 shrink-0 z-10" />
                      <span className="truncate z-10">{aud.label}</span>
                      {(() => {
                        const widthPx = Math.max(44, aud.durationSec * pxPerSec);
                        const barGap = pxPerSec < 48 ? 10 : pxPerSec < 90 ? 6 : 4;
                        const barCount = Math.min(80, Math.floor(widthPx / barGap));
                        return (
                          <div className="pointer-events-none absolute inset-x-1 bottom-0.5 h-3 flex items-end gap-[2px] opacity-35">
                            {Array.from({ length: barCount }, (_, wi) => {
                              const hPct = 25 + Math.abs(Math.sin(wi * 1.43 + aud.timelineStartSec)) * 75;
                              return (
                                <span
                                  key={wi}
                                  className="flex-1 bg-emerald-300 rounded-t-[1px]"
                                  style={{ height: `${hPct}%` }}
                                />
                              );
                            })}
                          </div>
                        );
                      })()}
                      {aud.beatTimestampsSec.map((b, bi) => {
                        const offsetPx = (b - aud.timelineStartSec) * pxPerSec;
                        if (offsetPx < 0 || offsetPx > aud.durationSec * pxPerSec) return null;
                        return (
                          <span
                            key={`${aud.id}_b_${bi}`}
                            className="pointer-events-none absolute bottom-1 w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_4px_#e6be7a]"
                            style={{ left: `${offsetPx}px` }}
                          />
                        );
                      })}
                      {isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = {
                                kind: "audio",
                                id: aud.id,
                                mode: "left",
                                startX: e.clientX,
                                origStart: aud.timelineStartSec,
                                origEnd: aud.timelineStartSec + aud.durationSec,
                              };
                            }}
                            className="absolute left-0 inset-y-0 w-2.5 bg-white rounded-l-md cursor-ew-resize flex items-center justify-center z-30"
                          >
                            <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                          </div>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              spanDragRef.current = {
                                kind: "audio",
                                id: aud.id,
                                mode: "right",
                                startX: e.clientX,
                                origStart: aud.timelineStartSec,
                                origEnd: aud.timelineStartSec + aud.durationSec,
                              };
                            }}
                            className="absolute right-0 inset-y-0 w-2.5 bg-white rounded-r-md cursor-ew-resize flex items-center justify-center z-30"
                          >
                            <span className="w-[2px] h-3 bg-stone-800 rounded-full" />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-0.5 pl-16">
                {onOpenAudioPicker && (
                  <button
                    type="button"
                    data-testid="timeline-add-audio-row"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenAudioPicker();
                    }}
                    className="h-6 px-2.5 rounded-md border border-dashed border-stone-700/80 bg-[#140e0d]/85 hover:border-amber-300/60 text-[10px] font-semibold text-stone-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Music className="w-3 h-3 text-emerald-300" />
                    <span>+ Add audio</span>
                  </button>
                )}
                {!shouldRenderTextRow && onOpenTextSheet && (
                  <button
                    type="button"
                    data-testid="timeline-add-text-row"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTextSheet();
                    }}
                    className="h-6 px-2.5 rounded-md border border-dashed border-stone-700/80 bg-[#140e0d]/85 hover:border-amber-300/60 text-[10px] font-semibold text-stone-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Type className="w-3 h-3 text-amber-300" />
                    <span>+ Add text</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {onAppendClips && (
        <QuickMediaPickerModal
          open={pickerOpen}
          title="Media Picker — Add to Timeline"
          allowMultiple
          acceptTypes={["video", "image"]}
          onClose={() => setPickerOpen(false)}
          onOpenGallery={() => addClipInputRef.current?.click()}
          onSelectItems={handleAddFromPicker}
        />
      )}
    </div>
  );
};
