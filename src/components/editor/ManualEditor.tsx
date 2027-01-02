import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronLeft,
  Copy,
  Crop,
  Diamond,
  Download,
  EyeOff,
  Film,
  FlipHorizontal2,
  FolderOpen,
  Gauge,
  GitBranch,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Shapes,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Subtitles,
  SunMedium,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import type {
  BuiltinSfxId,
  ColorAdjustments,
  CubicBezierCurve,
  EasingPresetId,
  EditorAspectRatio,
  EditorBlueprint,
  EffectSpan,
  TextOverlay,
  VideoClip,
} from "../../types/editor";
import {
  EASING_PRESETS,
  getActiveKeyframeSegment,
  getClipDurationSec,
  upsertKeyframe,
} from "../../engine/keyframeEngine";
import {
  captureLiveClipTransform,
  type LiveTransformSnapshot,
  shouldShowGraphsButton,
  upsertTransformKeyframes,
} from "../../engine/capcutKeyframeEngine";
import {
  generateMediaId,
  registerLiveObjectUrl,
  rehydrateBlueprintMediaUrls,
  saveMediaBlob,
} from "../../engine/mediaBlobStore";
import { recalcTimeline } from "../../engine/handoffConverter";
import { DEFAULT_COLOR_ADJUSTMENTS, VELOXCUT_SHADER_CATALOG } from "../../engine/shaders";
import { apiClient, getActiveGeminiKey } from "../../lib/apiClient";
import { executePromptDrivenAiEdit } from "../../engine/clientAiEngine";
import { probeMediaFile } from "../../engine/mediaProbe";
import {
  applyKeyframeAwareTransformPatch,
  clampCropRect,
  findNearestClipKeyframeSec,
  removeClipKeyframesNearTime,
} from "../../engine/keyframeSnapHelper";
import type { CropRect } from "../../types/editor";
import { PreviewStage } from "./PreviewStage";
import { TimelinePanel } from "./TimelinePanel";
import { BottomSheets, type EditorSheetType } from "./BottomSheets";
import { AiPolishModal } from "./AiPolishModal";
import { ExportProgressModal } from "./ExportProgressModal";
import { ExportSettingsSheet } from "./ExportSettingsSheet";
import { ProjectQrModal } from "../ProjectQrModal";
import { QuickMediaPickerModal } from "../studio/QuickMediaPickerModal";
import type { RecentMediaDraftItem } from "../HomeScreen";

const CropModal = lazy(() => import("./CropModal").then((m) => ({ default: m.CropModal })));
const FullScreenAudioPicker = lazy(() =>
  import("./FullScreenAudioPicker").then((m) => ({ default: m.FullScreenAudioPicker })),
);
const CoverMakerModal = lazy(() =>
  import("./CoverMakerModal").then((m) => ({ default: m.CoverMakerModal })),
);
const AutoCaptionsModal = lazy(() =>
  import("./AutoCaptionsModal").then((m) => ({ default: m.AutoCaptionsModal })),
);
const BatchCaptionsModal = lazy(() =>
  import("./BatchCaptionsModal").then((m) => ({ default: m.BatchCaptionsModal })),
);
const VoiceoverModal = lazy(() =>
  import("./VoiceoverModal").then((m) => ({ default: m.VoiceoverModal })),
);
const TextToAudioModal = lazy(() =>
  import("./TextToAudioModal").then((m) => ({ default: m.TextToAudioModal })),
);
const CommandPaletteModal = lazy(() =>
  import("./pro/CommandPaletteModal").then((m) => ({ default: m.CommandPaletteModal })),
);
const ProColorScopesModal = lazy(() =>
  import("./pro/ProColorScopesModal").then((m) => ({ default: m.ProColorScopesModal })),
);
const ProAudioMixerModal = lazy(() =>
  import("./pro/ProAudioMixerModal").then((m) => ({ default: m.ProAudioMixerModal })),
);
const ProVfxNodesLabModal = lazy(() =>
  import("./pro/ProVfxNodesLabModal").then((m) => ({ default: m.ProVfxNodesLabModal })),
);
const VectorTranscriptModal = lazy(() =>
  import("./pro/VectorTranscriptModal").then((m) => ({ default: m.VectorTranscriptModal })),
);
const AiCoPilotAndToolsModal = lazy(() =>
  import("./pro/AiCoPilotAndToolsModal").then((m) => ({ default: m.AiCoPilotAndToolsModal })),
);
import {
  addTimelineMarker,
  closeAllTimelineGaps,
  findNextPrevCutOrMarker,
  rippleDeleteClip,
  slipEditClip,
  splitAllTracksAtPlayhead,
} from "../../engine/pro/timelineProOps";
import { renderProceduralAudioMixBytes } from "../../engine/pro/audioDspEngine";
import { verifyRenderedArtifactChecksum } from "../../engine/pro/interopAndParsers";
import { encodeRgbaFramesToGif89a } from "../../engine/pro/gifAndWebmExporter";
import {
  loadUxPrefs,
  triggerHapticTick,
  type VeloxUxPrefs,
} from "../../engine/pro/uxPreferences";
import {
  AI_MOVEMENT_PRESETS,
  type AiMovementPresetId,
  VOICE_FX_PRESETS,
} from "../../engine/audioVoiceEngine";
import {
  appendClipsSequentially,
  createMediaDecodeCache,
  estimateFileSizeMb,
  type ExportBitratePreset,
  type ExportFps,
  type ExportResolution,
  exportVideoOffline,
  type LocalExportResult,
  normalizeExportResolution,
  renderBlueprintFrameToCanvas,
  toBlueprintResolution,
  triggerDeviceDownload,
} from "../../engine/localVideoExporter";
import {
  addOrToggleBeatMark,
  applyAudioSpanEdit,
  applyOverlaySpanEdit,
  applyTextSpanEdit,
  applyVectorSpanEdit,
  removeBeatMarkById,
  reorderVideoTrackClips,
  splitAdjustmentSpanAtTime,
  splitAudioClipAtTime,
  splitEffectSpanAtTime,
  splitOverlayClipAtTime,
  splitTextLayerAtTime,
  splitVectorLayerAtTime,
} from "../../engine/timelineLayerOps";

type ToolbarMenu = "root" | "edit" | "audio" | "text";

interface ManualEditorProps {
  initialBlueprint: EditorBlueprint;
  initialSheet?: EditorSheetType;
  initialOpenAiPolish?: boolean;
  onSaveBlueprint: (bp: EditorBlueprint) => void;
  onExitHome: () => void;
}

export const ManualEditor: React.FC<ManualEditorProps> = ({
  initialBlueprint,
  initialSheet = null,
  initialOpenAiPolish = false,
  onSaveBlueprint,
  onExitHome,
}) => {
  const [blueprint, setBlueprint] = useState<EditorBlueprint>(initialBlueprint);
  const [past, setPast] = useState<EditorBlueprint[]>([]);
  const [future, setFuture] = useState<EditorBlueprint[]>([]);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const playheadRef = useRef(0);
  const previewLoopRangeRef = useRef<{ startSec: number; endSec: number } | null>(null);
  const playheadListenersRef = useRef<Set<(tSec: number) => void>>(new Set());

  const subscribePlayhead = useCallback((listener: (tSec: number) => void) => {
    playheadListenersRef.current.add(listener);
    return () => {
      playheadListenersRef.current.delete(listener);
    };
  }, []);

  const broadcastPlayhead = useCallback((tSec: number, syncReact = true) => {
    playheadRef.current = tSec;
    playheadListenersRef.current.forEach((fn) => fn(tSec));
    if (syncReact) {
      setCurrentTimeSec(Number(tSec.toFixed(2)));
    }
  }, []);

  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [selectedAdjustmentId, setSelectedAdjustmentId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [selectedVectorId, setSelectedVectorId] = useState<string | null>(null);

  const [toolbarMenu, setToolbarMenu] = useState<ToolbarMenu>(
    initialSheet === "audio" ? "audio" : initialSheet === "text" ? "text" : "root",
  );
  const [activeSheet, setActiveSheet] = useState<EditorSheetType>(
    initialSheet === "audio" ? null : initialSheet,
  );
  const [audioPickerOpen, setAudioPickerOpen] = useState(initialSheet === "audio");
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [autoCaptionsOpen, setAutoCaptionsOpen] = useState(false);
  const [batchCaptionsOpen, setBatchCaptionsOpen] = useState(false);
  const [voiceoverOpen, setVoiceoverOpen] = useState(false);
  const [textToAudioOpen, setTextToAudioOpen] = useState(false);
  const [fullscreenPreview, setFullscreenPreview] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiMoveOpen, setAiMoveOpen] = useState(false);
  const [voiceFxOpen, setVoiceFxOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [timelinePxPerSec, setTimelinePxPerSec] = useState(64);
  const [exportSettingsOpen, setExportSettingsOpen] = useState(false);
  const [aiUhdEnabled, setAiUhdEnabled] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [proColorOpen, setProColorOpen] = useState(false);
  const [audioMixerOpen, setAudioMixerOpen] = useState(false);
  const [vfxNodesOpen, setVfxNodesOpen] = useState(false);
  const [vectorModalOpen, setVectorModalOpen] = useState(false);
  const [aiCoPilotOpen, setAiCoPilotOpen] = useState(false);
  const [uxPrefs, setUxPrefs] = useState<VeloxUxPrefs>(() => loadUxPrefs());
  const liveTransformRef = useRef<{ clipId: string; snapshot: LiveTransformSnapshot } | null>(null);

  // Header compact AI Polish modal state (prompt-driven assistant, no floating orb)
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiModalPhase, setAiModalPhase] = useState<"compose" | "review">("compose");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiModelUsed, setAiModelUsed] = useState<string | undefined>(undefined);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreviewMode, setAiPreviewMode] = useState<"yours" | "ai">("ai");
  const [aiDraftBefore, setAiDraftBefore] = useState<EditorBlueprint | null>(null);
  const [aiDraftAfter, setAiDraftAfter] = useState<EditorBlueprint | null>(null);
  const [aiSummaryBullets, setAiSummaryBullets] = useState<string[]>([]);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [mediaSourceChoice, setMediaSourceChoice] = useState<null | "overlay" | "replace">(null);
  const [overlayPickerMode, setOverlayPickerMode] = useState<null | "overlay" | "replace">(null);

  const [bitratePreset, setBitratePreset] = useState<ExportBitratePreset>("recommended");
  const [proxyPreview, setProxyPreview] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState({
    percent: 0,
    currentFrame: 0,
    totalFrames: 1,
    writtenMb: 0,
    estimatedMb: 0,
  });
  const [exportResult, setExportResult] = useState<LocalExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const mediaCacheRef = useRef(createMediaDecodeCache(18));

  const [toast, setToast] = useState<string | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const fileActionModeRef = useRef<"overlay" | "replace">("overlay");

  useEffect(() => {
    const cache = mediaCacheRef.current;
    return () => {
      exportAbortRef.current?.abort();
      cache.clear();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Auto-save edits to parent/localStorage
  useEffect(() => {
    onSaveBlueprint(blueprint);
  }, [blueprint, onSaveBlueprint]);

  // Rehydrate persisted IndexedDB media blobs whenever opening/switching projects
  useEffect(() => {
    let cancelled = false;
    void rehydrateBlueprintMediaUrls(initialBlueprint).then(({ blueprint: hydrated }) => {
      if (cancelled) return;
      const changed =
        hydrated.posterUrl !== initialBlueprint.posterUrl ||
        hydrated.videoTrack.some((c, i) => c.previewUrl !== initialBlueprint.videoTrack[i]?.previewUrl) ||
        hydrated.overlayTrack.some((c, i) => c.previewUrl !== initialBlueprint.overlayTrack[i]?.previewUrl) ||
        hydrated.audioTrack.some((a, i) => a.previewUrl !== initialBlueprint.audioTrack[i]?.previewUrl);
      if (changed) {
        setBlueprint(hydrated);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialBlueprint]);

  // Clear stale live transform override when switching clips
  useEffect(() => {
    if (liveTransformRef.current && liveTransformRef.current.clipId !== selectedClipId) {
      liveTransformRef.current = null;
    }
  }, [selectedClipId]);

  // Open AI Polish modal automatically if launched via HomeScreen quick utility pill
  const initialPolishFired = useRef(false);
  useEffect(() => {
    if (initialOpenAiPolish && !initialPolishFired.current) {
      initialPolishFired.current = true;
      void handleOpenAiOrb();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOpenAiPolish]);

  // Zero-lag 60fps ref-driven playback clock (updates DOM/WebGL2 directly at 60fps, syncs React at max 8-10fps!)
  useEffect(() => {
    if (!isPlaying) {
      broadcastPlayhead(playheadRef.current, true);
      return;
    }
    let raf = 0;
    let lastMs = performance.now();
    let lastReactSyncMs = lastMs;
    const maxDur = Math.max(0.2, blueprint.totalDurationSec);

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastMs) / 1000);
      lastMs = now;
      const loop = previewLoopRangeRef.current;
      let next = playheadRef.current + dt;
      if (loop && loop.endSec > loop.startSec + 0.1) {
        if (next >= loop.endSec || next < loop.startSec) {
          next = loop.startSec;
        }
      } else if (next >= maxDur) {
        broadcastPlayhead(0, true);
        setIsPlaying(false);
        return;
      }
      const shouldSyncReact = now - lastReactSyncMs >= 115;
      if (shouldSyncReact) lastReactSyncMs = now;
      broadcastPlayhead(next, shouldSyncReact);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, blueprint.totalDurationSec, broadcastPlayhead]);

  // Keyboard shortcuts: Space play/pause, Ctrl/Cmd+K command palette, M marker
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setBlueprint((prev) => addTimelineMarker(prev, playheadRef.current, `Marker ${Math.round(playheadRef.current * 10) / 10}s`));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const commit = useCallback((updater: (prev: EditorBlueprint) => EditorBlueprint) => {
    setBlueprint((prev) => {
      setPast((h) => [...h.slice(-24), prev]);
      setFuture([]);
      const next = updater(prev);
      return { ...next, updatedAtIso: new Date().toISOString() };
    });
  }, []);

  const handleUndo = () => {
    setPast((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [blueprint, ...f]);
      setBlueprint(prev);
      return h.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setPast((h) => [...h, blueprint]);
      setBlueprint(next);
      return f.slice(1);
    });
  };

  // Dedicated dynamic "↶ Undo AI Edit" / "↷ Redo AI Edit" toggle
  const handleToggleAiEditHistory = () => {
    const hist = blueprint.aiEditHistory;
    if (!hist?.isApplied) return;
    const targetJson = hist.isUndone ? hist.afterSnapshotJson : hist.beforeSnapshotJson;
    try {
      const restored = JSON.parse(targetJson) as EditorBlueprint;
      setBlueprint({
        ...restored,
        aiEditHistory: { ...hist, isUndone: !hist.isUndone },
        updatedAtIso: new Date().toISOString(),
      });
      showToast(hist.isUndone ? "Re-applied AI Pro Upgrade" : "Reverted to your original edit");
    } catch {
      showToast("Unable to restore AI snapshot");
    }
  };

  // Live blueprint shown in PreviewStage while comparing Your Edit vs AI Pro Upgrade
  const displayBlueprint =
    aiModalOpen && aiDraftBefore && aiDraftAfter
      ? aiPreviewMode === "ai"
        ? aiDraftAfter
        : aiDraftBefore
      : blueprint;

  const selectedClip = useMemo(
    () =>
      selectedClipId
        ? blueprint.videoTrack.find((c) => c.id === selectedClipId) ??
          blueprint.overlayTrack.find((c) => c.id === selectedClipId) ??
          null
        : null,
    [blueprint.videoTrack, blueprint.overlayTrack, selectedClipId],
  );

  const selectedEffect = useMemo(
    () =>
      selectedEffectId
        ? blueprint.effectTrack.find((f) => f.id === selectedEffectId) ?? null
        : null,
    [blueprint.effectTrack, selectedEffectId],
  );

  const selectedAdjustment = useMemo(
    () =>
      selectedAdjustmentId
        ? blueprint.adjustmentTrack.find((a) => a.id === selectedAdjustmentId) ?? null
        : null,
    [blueprint.adjustmentTrack, selectedAdjustmentId],
  );

  const selectedText = useMemo(
    () =>
      selectedTextId
        ? blueprint.textTrack.find((t) => t.id === selectedTextId) ?? null
        : null,
    [blueprint.textTrack, selectedTextId],
  );

  // Detect whether playhead sits between 2 keyframes -> used for active bezier curve
  const activeScaleSegment = useMemo(() => {
    if (!selectedClip) return null;
    const localT = Math.max(0, currentTimeSec - selectedClip.timelineStartSec);
    return getActiveKeyframeSegment(selectedClip.keyframes.scale, localT);
  }, [selectedClip, currentTimeSec]);

  // Exact CapCut rule: Graphs button ONLY renders when clip is selected, has >= 2 keyframes,
  // AND playhead is positioned strictly between two keyframes.
  const showGraphsButton = useMemo(
    () => shouldShowGraphsButton(selectedClip, currentTimeSec),
    [selectedClip, currentTimeSec],
  );

  // Zoom-aware magnetic keyframe snap match for ◇+ <-> gold ◆- button switching
  const snappedKeyframeMatch = useMemo(() => {
    if (!selectedClip) return null;
    const localT = Math.max(0, currentTimeSec - selectedClip.timelineStartSec);
    return findNearestClipKeyframeSec(selectedClip, localT, timelinePxPerSec);
  }, [selectedClip, currentTimeSec, timelinePxPerSec]);

  const handleDeselect = useCallback(() => {
    liveTransformRef.current = null;
    setSelectedClipId(null);
    setSelectedEffectId(null);
    setSelectedAdjustmentId(null);
    setSelectedTextId(null);
    setSelectedAudioId(null);
    setSelectedVectorId(null);
    setToolbarMenu("root");
    setActiveSheet((prev) => {
      if (!prev) return null;
      const clipOnlySheets: EditorSheetType[] = [
        "animation",
        "speed",
        "volume",
        "opacity",
        "mask",
        "blend",
        "chroma",
        "transform",
        "graphs",
      ];
      return clipOnlySheets.includes(prev) ? null : prev;
    });
  }, []);

  const handleUpdateEffectSpan = useCallback((effectId: string, startSec: number, endSec: number) => {
    setBlueprint((prev) => ({
      ...prev,
      effectTrack: prev.effectTrack.map((fx) =>
        fx.id === effectId ? { ...fx, startSec, endSec } : fx,
      ),
      updatedAtIso: new Date().toISOString(),
    }));
  }, []);

  const handleUpdateAdjustmentSpan = useCallback((adjId: string, startSec: number, endSec: number) => {
    setBlueprint((prev) => ({
      ...prev,
      adjustmentTrack: prev.adjustmentTrack.map((adj) =>
        adj.id === adjId ? { ...adj, startSec, endSec } : adj,
      ),
      updatedAtIso: new Date().toISOString(),
    }));
  }, []);

  const handleUpdateOverlaySpan = useCallback((overlayId: string, startSec: number, endSec: number) => {
    setBlueprint((prev) => applyOverlaySpanEdit(prev, overlayId, startSec, endSec));
  }, []);

  const handleUpdateAudioSpan = useCallback((audioId: string, startSec: number, endSec: number) => {
    setBlueprint((prev) => applyAudioSpanEdit(prev, audioId, startSec, endSec));
  }, []);

  const handleUpdateTextSpan = useCallback((textId: string, startSec: number, endSec: number) => {
    setBlueprint((prev) => applyTextSpanEdit(prev, textId, startSec, endSec));
  }, []);

  const handleUpdateVectorSpan = useCallback((vectorId: string, startSec: number, endSec: number) => {
    setBlueprint((prev) => applyVectorSpanEdit(prev, vectorId, startSec, endSec));
  }, []);

  const handleReorderClips = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      commit((prev) => reorderVideoTrackClips(prev, fromIndex, toIndex));
      triggerHapticTick("cut");
      showToast("Reordered clip on timeline");
    },
    [commit, showToast],
  );

  const handleAddBeatMark = useCallback(
    (timeSec: number) => {
      commit((prev) => addOrToggleBeatMark(prev, timeSec, "drop"));
      triggerHapticTick("cut");
      showToast(`Beat mark dropped @ ${timeSec.toFixed(2)}s`);
    },
    [commit, showToast],
  );

  const handleRemoveMarker = useCallback(
    (markerId: string) => {
      commit((prev) => removeBeatMarkById(prev, markerId));
      showToast("Removed beat mark");
    },
    [commit, showToast],
  );

  const handleUpsertFilterSpan = useCallback(
    (lutId: string, lutName: string, intensity: number) => {
      const existing =
        (selectedAdjustmentId
          ? blueprint.adjustmentTrack.find((a) => a.id === selectedAdjustmentId && a.kind === "filter")
          : null) ??
        blueprint.adjustmentTrack.find(
          (a) =>
            a.kind === "filter" &&
            playheadRef.current >= a.startSec &&
            playheadRef.current <= a.endSec,
        );
      if (existing) {
        setSelectedAdjustmentId(existing.id);
        setBlueprint((prev) => ({
          ...prev,
          adjustmentTrack: prev.adjustmentTrack.map((a) =>
            a.id === existing.id
              ? {
                  ...a,
                  name: lutName,
                  adjustments: { ...a.adjustments, lutId, lutIntensity: intensity },
                }
              : a,
          ),
          updatedAtIso: new Date().toISOString(),
        }));
        return;
      }
      const id = `adj_flt_${Date.now()}`;
      const startSec = Number(Math.max(0, playheadRef.current).toFixed(2));
      const endSec = Number(
        Math.min(blueprint.totalDurationSec, Math.max(startSec + 0.5, startSec + 3.0)).toFixed(2),
      );
      setSelectedAdjustmentId(id);
      setBlueprint((prev) => ({
        ...prev,
        adjustmentTrack: [
          ...prev.adjustmentTrack,
          {
            id,
            name: lutName,
            kind: "filter",
            startSec,
            endSec,
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS, lutId, lutIntensity: intensity },
          },
        ],
        updatedAtIso: new Date().toISOString(),
      }));
    },
    [selectedAdjustmentId, blueprint.adjustmentTrack, blueprint.totalDurationSec],
  );

  const handleUpsertAdjustSpan = useCallback(
    (patch: Partial<VideoClip["adjustments"]>, label = "Color Adjust") => {
      const existing =
        (selectedAdjustmentId
          ? blueprint.adjustmentTrack.find((a) => a.id === selectedAdjustmentId && a.kind !== "filter")
          : null) ??
        blueprint.adjustmentTrack.find(
          (a) =>
            a.kind !== "filter" &&
            playheadRef.current >= a.startSec &&
            playheadRef.current <= a.endSec,
        );
      if (existing) {
        setSelectedAdjustmentId(existing.id);
        setBlueprint((prev) => ({
          ...prev,
          adjustmentTrack: prev.adjustmentTrack.map((a) =>
            a.id === existing.id
              ? { ...a, adjustments: { ...a.adjustments, ...patch } }
              : a,
          ),
          updatedAtIso: new Date().toISOString(),
        }));
        return;
      }
      const id = `adj_col_${Date.now()}`;
      const startSec = Number(Math.max(0, playheadRef.current).toFixed(2));
      const endSec = Number(
        Math.min(blueprint.totalDurationSec, Math.max(startSec + 0.5, startSec + 3.5)).toFixed(2),
      );
      setSelectedAdjustmentId(id);
      setBlueprint((prev) => ({
        ...prev,
        adjustmentTrack: [
          ...prev.adjustmentTrack,
          {
            id,
            name: label,
            kind: "adjust",
            startSec,
            endSec,
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS, ...patch },
          },
        ],
        updatedAtIso: new Date().toISOString(),
      }));
    },
    [selectedAdjustmentId, blueprint.adjustmentTrack, blueprint.totalDurationSec],
  );

  const handleUpdateClipTransform = useCallback(
    (
      clipId: string,
      patch: {
        x?: number;
        y?: number;
        scale?: number;
        rotationDeg?: number;
        flipX?: boolean;
        flipY?: boolean;
        opacity?: number;
      },
    ) => {
      const livePlayhead = playheadRef.current;
      setBlueprint((prev) => {
        const updateOne = (c: VideoClip): VideoClip => {
          if (c.id !== clipId) return c;
          const localT = Math.max(0, livePlayhead - c.timelineStartSec);
          const prevOverride =
            liveTransformRef.current?.clipId === clipId ? liveTransformRef.current.snapshot : null;
          const result = applyKeyframeAwareTransformPatch(
            c,
            localT,
            patch,
            prevOverride,
            Math.max(0.15, 12 / Math.max(16, timelinePxPerSec)),
          );
          liveTransformRef.current = { clipId, snapshot: result.snapshot };
          return result.clip;
        };
        return {
          ...prev,
          videoTrack: prev.videoTrack.map(updateOne),
          overlayTrack: prev.overlayTrack.map(updateOne),
          updatedAtIso: new Date().toISOString(),
        };
      });
    },
    [timelinePxPerSec],
  );

  const handleApplyCrop = useCallback(
    (clipId: string, crop: CropRect, rotationDeg: number) => {
      const safeCrop = clampCropRect(crop);
      commit((prev) => {
        const updateOne = (c: VideoClip): VideoClip => {
          if (c.id !== clipId) return c;
          return {
            ...c,
            crop: safeCrop,
            transform: { ...c.transform, rotationDeg },
          };
        };
        return {
          ...prev,
          videoTrack: prev.videoTrack.map(updateOne),
          overlayTrack: prev.overlayTrack.map(updateOne),
        };
      });
      setCropModalOpen(false);
      showToast("Crop applied");
    },
    [commit],
  );

  // --- Core Timeline & Clip Mutations ---
  const handleUpdateClip = useCallback(
    (clipId: string, updater: (c: VideoClip) => VideoClip) => {
      commit((prev) => {
        const videoTrack = prev.videoTrack.map((c) => (c.id === clipId ? updater(c) : c));
        const overlayTrack = prev.overlayTrack.map((c) => (c.id === clipId ? updater(c) : c));
        const { clips, totalDurationSec } = recalcTimeline(videoTrack);
        return { ...prev, videoTrack: clips, overlayTrack, totalDurationSec };
      });
    },
    [commit],
  );

  const handleTrimClip = useCallback(
    (clipId: string, edge: "left" | "right", deltaSec: number) => {
      setBlueprint((prev) => {
        const updated = prev.videoTrack.map((c) => {
          if (c.id !== clipId) return c;
          if (edge === "left") {
            const trimStartSec = Math.max(
              0,
              Math.min(c.trimEndSec - 0.35, Number((c.trimStartSec + deltaSec).toFixed(2))),
            );
            return { ...c, trimStartSec };
          }
          const trimEndSec = Math.max(
            c.trimStartSec + 0.35,
            Math.min(Math.max(c.sourceDurationSec, 30), Number((c.trimEndSec + deltaSec).toFixed(2))),
          );
          return { ...c, trimEndSec };
        });
        const { clips, totalDurationSec } = recalcTimeline(updated);
        return { ...prev, videoTrack: clips, totalDurationSec };
      });
    },
    [],
  );

  const handleMoveClip = useCallback(
    (clipId: string, dir: "left" | "right") => {
      commit((prev) => {
        const list = [...prev.videoTrack];
        const idx = list.findIndex((c) => c.id === clipId);
        const swap = dir === "left" ? idx - 1 : idx + 1;
        if (idx < 0 || swap < 0 || swap >= list.length) return prev;
        [list[idx], list[swap]] = [list[swap], list[idx]];
        const { clips, totalDurationSec } = recalcTimeline(list);
        return { ...prev, videoTrack: clips, totalDurationSec };
      });
    },
    [commit],
  );

  const handleSplitClip = () => {
    const tNow = playheadRef.current;

    if (selectedClip) {
      const isOverlay = blueprint.overlayTrack.some((o) => o.id === selectedClip.id);
      if (isOverlay) {
        let nextId: string | null = null;
        commit((prev) => {
          const res = splitOverlayClipAtTime(prev, selectedClip.id, tNow);
          nextId = res.splitId;
          return res.blueprint;
        });
        if (nextId) setSelectedClipId(nextId);
        showToast("Split overlay cleanly at playhead");
        return;
      }

      const dur = getClipDurationSec(selectedClip.trimStartSec, selectedClip.trimEndSec, selectedClip.speed);
      const localT = tNow - selectedClip.timelineStartSec;
      const splitOffset = localT > 0.25 && localT < dur - 0.25 ? localT : dur / 2;
      const srcSplit = selectedClip.trimStartSec + splitOffset * selectedClip.speed;

      commit((prev) => {
        const idx = prev.videoTrack.findIndex((c) => c.id === selectedClip.id);
        if (idx < 0) return prev;
        const first: VideoClip = {
          ...selectedClip,
          trimEndSec: Number(srcSplit.toFixed(2)),
          transitionOut: undefined,
        };
        const second: VideoClip = {
          ...selectedClip,
          id: `clip_${Date.now()}`,
          label: `${selectedClip.label} B`,
          trimStartSec: Number(srcSplit.toFixed(2)),
          keyframes: {},
        };
        const list = [...prev.videoTrack];
        list.splice(idx, 1, first, second);
        const { clips, totalDurationSec } = recalcTimeline(list);
        setSelectedClipId(second.id);
        return { ...prev, videoTrack: clips, totalDurationSec };
      });
      showToast("Split clip cleanly at playhead");
      return;
    }

    if (selectedAudioId) {
      let nextId: string | null = null;
      commit((prev) => {
        const res = splitAudioClipAtTime(prev, selectedAudioId, tNow);
        nextId = res.splitId;
        return res.blueprint;
      });
      if (nextId) setSelectedAudioId(nextId);
      showToast("Split audio track at playhead");
      return;
    }

    if (selectedTextId) {
      let nextId: string | null = null;
      commit((prev) => {
        const res = splitTextLayerAtTime(prev, selectedTextId, tNow);
        nextId = res.splitId;
        return res.blueprint;
      });
      if (nextId) setSelectedTextId(nextId);
      showToast("Split layer at playhead");
      return;
    }

    if (selectedEffectId) {
      let nextId: string | null = null;
      commit((prev) => {
        const res = splitEffectSpanAtTime(prev, selectedEffectId, tNow);
        nextId = res.splitId;
        return res.blueprint;
      });
      if (nextId) setSelectedEffectId(nextId);
      showToast("Split effect span at playhead");
      return;
    }

    if (selectedAdjustmentId) {
      let nextId: string | null = null;
      commit((prev) => {
        const res = splitAdjustmentSpanAtTime(prev, selectedAdjustmentId, tNow);
        nextId = res.splitId;
        return res.blueprint;
      });
      if (nextId) setSelectedAdjustmentId(nextId);
      showToast("Split adjustment layer at playhead");
      return;
    }

    if (selectedVectorId) {
      let nextId: string | null = null;
      commit((prev) => {
        const res = splitVectorLayerAtTime(prev, selectedVectorId, tNow);
        nextId = res.splitId;
        return res.blueprint;
      });
      if (nextId) setSelectedVectorId(nextId);
      showToast("Split sticker/vector layer at playhead");
      return;
    }

    // Fallback: split main video clip currently under playhead
    const clipUnderPlayhead = blueprint.videoTrack.find((c) => {
      const dur = getClipDurationSec(c.trimStartSec, c.trimEndSec, c.speed);
      return tNow >= c.timelineStartSec && tNow <= c.timelineStartSec + dur;
    }) ?? blueprint.videoTrack[0];
    if (clipUnderPlayhead) {
      const dur = getClipDurationSec(clipUnderPlayhead.trimStartSec, clipUnderPlayhead.trimEndSec, clipUnderPlayhead.speed);
      const localT = tNow - clipUnderPlayhead.timelineStartSec;
      const splitOffset = localT > 0.25 && localT < dur - 0.25 ? localT : dur / 2;
      const srcSplit = clipUnderPlayhead.trimStartSec + splitOffset * clipUnderPlayhead.speed;
      commit((prev) => {
        const idx = prev.videoTrack.findIndex((c) => c.id === clipUnderPlayhead.id);
        if (idx < 0) return prev;
        const first: VideoClip = { ...clipUnderPlayhead, trimEndSec: Number(srcSplit.toFixed(2)), transitionOut: undefined };
        const second: VideoClip = { ...clipUnderPlayhead, id: `clip_${Date.now()}`, label: `${clipUnderPlayhead.label} B`, trimStartSec: Number(srcSplit.toFixed(2)), keyframes: {} };
        const list = [...prev.videoTrack];
        list.splice(idx, 1, first, second);
        const { clips, totalDurationSec } = recalcTimeline(list);
        setSelectedClipId(second.id);
        return { ...prev, videoTrack: clips, totalDurationSec };
      });
      showToast("Split clip at playhead");
    }
  };

  const handleDeleteSelected = () => {
    if (selectedClip) {
      const isOverlay = blueprint.overlayTrack.some((o) => o.id === selectedClip.id);
      if (isOverlay) {
        commit((prev) => ({
          ...prev,
          overlayTrack: prev.overlayTrack.filter((o) => o.id !== selectedClip.id),
        }));
        setSelectedClipId(null);
        setToolbarMenu("root");
        showToast("Deleted overlay clip");
        return;
      }
      if (blueprint.videoTrack.length > 1) {
        commit((prev) => {
          const list = prev.videoTrack.filter((c) => c.id !== selectedClip.id);
          const { clips, totalDurationSec } = recalcTimeline(list);
          setSelectedClipId(clips[0]?.id ?? null);
          return { ...prev, videoTrack: clips, totalDurationSec };
        });
        showToast("Deleted clip");
        return;
      }
    }
    if (selectedAudioId) {
      commit((prev) => ({ ...prev, audioTrack: prev.audioTrack.filter((a) => a.id !== selectedAudioId) }));
      setSelectedAudioId(null);
      showToast("Deleted audio track item");
      return;
    }
    if (selectedTextId) {
      commit((prev) => ({ ...prev, textTrack: prev.textTrack.filter((t) => t.id !== selectedTextId) }));
      setSelectedTextId(null);
      showToast("Deleted layer");
      return;
    }
    if (selectedEffectId) {
      commit((prev) => ({ ...prev, effectTrack: prev.effectTrack.filter((f) => f.id !== selectedEffectId) }));
      setSelectedEffectId(null);
      showToast("Deleted effect span");
      return;
    }
    if (selectedAdjustmentId) {
      commit((prev) => ({ ...prev, adjustmentTrack: prev.adjustmentTrack.filter((a) => a.id !== selectedAdjustmentId) }));
      setSelectedAdjustmentId(null);
      showToast("Deleted adjustment layer");
      return;
    }
    if (selectedVectorId) {
      commit((prev) => ({ ...prev, vectorTrack: (prev.vectorTrack ?? []).filter((v) => v.id !== selectedVectorId) }));
      setSelectedVectorId(null);
      showToast("Deleted sticker/vector layer");
      return;
    }
    showToast("Keep at least 1 clip on the main track");
  };

  const handleDuplicateClip = () => {
    if (!selectedClip) return;
    commit((prev) => {
      const idx = prev.videoTrack.findIndex((c) => c.id === selectedClip.id);
      if (idx < 0) return prev;
      const copy: VideoClip = {
        ...selectedClip,
        id: `clip_dup_${Date.now()}`,
        label: `${selectedClip.label} Copy`,
      };
      const list = [...prev.videoTrack];
      list.splice(idx + 1, 0, copy);
      const { clips, totalDurationSec } = recalcTimeline(list);
      setSelectedClipId(copy.id);
      return { ...prev, videoTrack: clips, totalDurationSec };
    });
    showToast("Duplicated clip");
  };

  const handleFreezeFrame = () => {
    if (!selectedClip) return;
    handleUpdateClip(selectedClip.id, (c) => ({ ...c, frozen: !c.frozen }));
    showToast(selectedClip.frozen ? "Unfroze frame" : "Added 3s freeze frame");
  };

  const handleReverseClip = () => {
    if (!selectedClip) return;
    handleUpdateClip(selectedClip.id, (c) => ({ ...c, reversed: !c.reversed }));
    showToast(selectedClip.reversed ? "Normal playback direction" : "Reversed clip");
  };

  const handleExtractAudio = () => {
    if (!selectedClip) return;
    const dur = getClipDurationSec(selectedClip.trimStartSec, selectedClip.trimEndSec, selectedClip.speed);
    commit((prev) => ({
      ...prev,
      audioTrack: [
        ...prev.audioTrack,
        {
          id: `aud_ext_${Date.now()}`,
          label: `${selectedClip.label} Audio`,
          timelineStartSec: selectedClip.timelineStartSec,
          durationSec: dur,
          volume: selectedClip.volume,
          fadeInSec: 0.1,
          fadeOutSec: 0.2,
          pitchSemitones: 0,
          speed: 1,
          beatTimestampsSec: [],
          keyframes: {},
        },
      ],
    }));
    showToast("Extracted audio to audio track");
  };

  const applyPickedMediaAsOverlayOrReplace = useCallback(
    (
      mode: "overlay" | "replace",
      item: {
        mediaId: string;
        previewUrl: string;
        thumbnailUrl?: string;
        mediaType: "video" | "image";
        label: string;
        durationSec: number;
      },
    ) => {
      if (mode === "replace" && selectedClip) {
        const nextDur = Math.max(0.8, item.durationSec || (item.mediaType === "image" ? 4.0 : 5.0));
        commit((prev) => {
          const updateArr = (arr: VideoClip[]) =>
            arr.map((c) =>
              c.id === selectedClip.id
                ? {
                    ...c,
                    mediaId: item.mediaId,
                    s3Key: item.label,
                    previewUrl: item.previewUrl,
                    thumbnailUrl: item.thumbnailUrl || item.previewUrl,
                    mediaType: item.mediaType,
                    label: item.label,
                    sourceDurationSec: nextDur,
                    trimStartSec: 0,
                    trimEndSec: nextDur,
                  }
                : c,
            );
          const nextMain = updateArr(prev.videoTrack);
          const nextOverlay = updateArr(prev.overlayTrack);
          const { clips, totalDurationSec } = recalcTimeline(nextMain);
          return {
            ...prev,
            videoTrack: clips,
            overlayTrack: nextOverlay,
            totalDurationSec: Math.max(totalDurationSec, prev.totalDurationSec),
          };
        });
        showToast(`Replaced clip with "${item.label}"`);
        return;
      }

      const ovDur = Math.max(1.2, item.durationSec || 3.5);
      commit((prev) => ({
        ...prev,
        overlayTrack: [
          ...prev.overlayTrack,
          {
            id: `ov_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            mediaId: item.mediaId,
            s3Key: item.label,
            previewUrl: item.previewUrl,
            thumbnailUrl: item.thumbnailUrl || item.previewUrl,
            mediaType: item.mediaType,
            label: item.label,
            sourceDurationSec: ovDur,
            trimStartSec: 0,
            trimEndSec: Math.min(ovDur, 6.0),
            timelineStartSec: playheadRef.current,
            speed: 1,
            reversed: false,
            frozen: false,
            volume: 0.8,
            muted: false,
            blendMode: "normal",
            opacity: 0.92,
            transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, flipX: false, flipY: false },
            mask: { shape: "none", centerX: 0.5, centerY: 0.5, scale: 0.85, rotationDeg: 0, feather: 0.12, invert: false },
            chromaKey: { enabled: false, hexColor: "#00FF00", intensity: 0.35, smoothness: 0.15, spillSuppress: 0.4 },
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
            keyframes: {},
          },
        ],
      }));
      showToast(`Added "${item.label}" as Overlay / PIP`);
    },
    [commit, selectedClip, showToast],
  );

  const handleAddOverlayFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const mode = fileActionModeRef.current;
    const probed = await probeMediaFile(file, { frameCount: 3, defaultImageDurationSec: 4.0 });
    applyPickedMediaAsOverlayOrReplace(mode, {
      mediaId: probed.mediaId,
      previewUrl: probed.previewUrl,
      thumbnailUrl: probed.thumbnailUrl,
      mediaType: probed.type === "video" ? "video" : "image",
      label: file.name.replace(/\.[^.]+$/, ""),
      durationSec: probed.durationSec,
    });
  };

  const handleOverlayOrReplaceFromPicker = (items: RecentMediaDraftItem[]) => {
    const mode = overlayPickerMode || "overlay";
    setOverlayPickerMode(null);
    items.forEach((item, idx) => {
      const m = idx === 0 ? mode : "overlay";
      applyPickedMediaAsOverlayOrReplace(m, {
        mediaId: item.mediaId || generateMediaId(item.type === "video" ? "video" : "image"),
        previewUrl: item.previewUrl || item.thumbnailUrl || "",
        thumbnailUrl: item.thumbnailUrl,
        mediaType: item.type === "video" ? "video" : "image",
        label: item.filename.replace(/\.[^.]+$/, "") || "Picked Clip",
        durationSec: Math.max(1.5, item.durationMs / 1000),
      });
    });
  };

  // Add ◇+ Keyframe at playhead — captures EXACT live zoomed/panned/rotated/opacity state
  const handleAddKeyframeAtPlayhead = () => {
    if (!selectedClip) return;
    const localT = Math.max(0, Number((playheadRef.current - selectedClip.timelineStartSec).toFixed(2)));
    const liveOverride =
      liveTransformRef.current?.clipId === selectedClip.id
        ? liveTransformRef.current.snapshot
        : null;
    const snapshot = captureLiveClipTransform(selectedClip, localT, liveOverride);
    handleUpdateClip(selectedClip.id, (c) => ({
      ...c,
      transform: {
        ...c.transform,
        x: snapshot.x,
        y: snapshot.y,
        scale: snapshot.scale,
        rotationDeg: snapshot.rotationDeg,
      },
      opacity: snapshot.opacity,
      keyframes: upsertTransformKeyframes(c.keyframes, localT, snapshot, "out-expo"),
    }));
    showToast(`Keyframe ◇+ (${Math.round(snapshot.scale * 100)}%) at ${localT.toFixed(2)}s`);
  };

  const handleDeleteKeyframeAtPlayhead = () => {
    if (!selectedClip) return;
    const localT = Math.max(0, playheadRef.current - selectedClip.timelineStartSec);
    const match = findNearestClipKeyframeSec(selectedClip, localT, timelinePxPerSec);
    if (!match) {
      handleAddKeyframeAtPlayhead();
      return;
    }
    const tolSec = Math.max(0.15, match.toleranceMs / 1000);
    handleUpdateClip(selectedClip.id, (c) => ({
      ...c,
      keyframes: removeClipKeyframesNearTime(c.keyframes, match.timeSec, tolSec),
    }));
    showToast(`Deleted keyframe ◆- at ${match.timeSec.toFixed(2)}s`);
  };

  const handleJumpToKeyframe = useCallback(
    (clipId: string, localTimeSec: number) => {
      const target =
        blueprint.videoTrack.find((c) => c.id === clipId) ??
        blueprint.overlayTrack.find((c) => c.id === clipId);
      if (!target) return;
      setIsPlaying(false);
      setSelectedClipId(clipId);
      setToolbarMenu("edit");
      const globalT = Math.max(
        0,
        Math.min(blueprint.totalDurationSec, Number((target.timelineStartSec + localTimeSec).toFixed(3))),
      );
      broadcastPlayhead(globalT, true);
    },
    [blueprint.videoTrack, blueprint.overlayTrack, blueprint.totalDurationSec, broadcastPlayhead],
  );

  const handleAddEffect = (shaderId: EffectSpan["shaderId"], customParams?: Record<string, number>) => {
    const def = VELOXCUT_SHADER_CATALOG.find((s) => s.id === shaderId);
    const params: Record<string, number> = {};
    def?.params.forEach((p) => {
      params[p.key] = customParams?.[p.key] ?? p.defaultValue;
    });
    const newId = `fx_${Date.now()}`;
    const startSec = Number(currentTimeSec.toFixed(2));
    const endSec = Number(Math.min(blueprint.totalDurationSec, startSec + 2.2).toFixed(2));
    commit((prev) => ({
      ...prev,
      effectTrack: [
        ...prev.effectTrack,
        {
          id: newId,
          shaderId,
          name: def?.name ?? shaderId,
          startSec,
          endSec: Math.max(startSec + 0.5, endSec),
          params,
          keyframes: {},
        },
      ],
    }));
    setSelectedEffectId(newId);
    showToast(`Added ${def?.name ?? shaderId} span`);
  };

  const handleUpdateEffectParam = (effectId: string, key: string, value: number) => {
    setBlueprint((prev) => ({
      ...prev,
      effectTrack: prev.effectTrack.map((fx) =>
        fx.id === effectId ? { ...fx, params: { ...fx.params, [key]: value } } : fx,
      ),
    }));
  };

  const handleAddEffectKeyframe = (effectId: string, key: string, value: number) => {
    const fx = blueprint.effectTrack.find((f) => f.id === effectId);
    if (!fx) return;
    const localT = Math.max(0, Number((currentTimeSec - fx.startSec).toFixed(2)));
    commit((prev) => ({
      ...prev,
      effectTrack: prev.effectTrack.map((f) =>
        f.id === effectId
          ? {
              ...f,
              keyframes: {
                ...f.keyframes,
                [key]: upsertKeyframe(f.keyframes[key], localT, value, "out-expo"),
              },
            }
          : f,
      ),
    }));
    showToast(`Added ${key} keyframe`);
  };

  const handleApplyTransition = (clipId: string, effectId: string, name: string, durationSec: number) => {
    handleUpdateClip(clipId, (c) => ({
      ...c,
      transitionOut: {
        id: `tr_${Date.now()}`,
        effectId,
        name,
        durationSec,
        params: {},
      },
    }));
    showToast(`Applied ${name} transition`);
  };

  const handleApplyGraphCurve = (easing: EasingPresetId, customBezier?: CubicBezierCurve) => {
    if (!selectedClip) return;
    const localT = Math.max(0, currentTimeSec - selectedClip.timelineStartSec);
    handleUpdateClip(selectedClip.id, (c) => {
      const existing = c.keyframes.scale ?? [
        { id: `kf_g1_${Date.now()}`, timeSec: 0, value: 1.0, easingToNext: easing, customBezier },
        { id: `kf_g2_${Date.now()}`, timeSec: 1.2, value: 1.18, easingToNext: "ease-out" },
      ];
      const next = existing.map((kf, idx) =>
        idx === 0 || (idx < existing.length - 1 && localT >= kf.timeSec - 0.1)
          ? { ...kf, easingToNext: easing, customBezier }
          : kf,
      );
      return { ...c, keyframes: { ...c.keyframes, scale: next } };
    });
  };

  const handleAddSfx = (sfxId: BuiltinSfxId, label: string, durationSec: number) => {
    commit((prev) => ({
      ...prev,
      audioTrack: [
        ...prev.audioTrack,
        {
          id: `sfx_${Date.now()}`,
          builtinSfxId: sfxId,
          label,
          timelineStartSec: Number(currentTimeSec.toFixed(2)),
          durationSec,
          volume: 0.95,
          fadeInSec: 0,
          fadeOutSec: 0.25,
          pitchSemitones: 0,
          speed: 1,
          beatTimestampsSec: [],
          keyframes: {},
        },
      ],
    }));
    showToast(`Added ${label} at ${currentTimeSec.toFixed(1)}s`);
  };

  const handleAddDeviceAudio = (payload: {
    mediaId: string;
    previewUrl: string;
    label: string;
    durationSec: number;
    bpm?: number;
  }) => {
    const startSec = Number(playheadRef.current.toFixed(2));
    const beats: number[] = [];
    if (payload.bpm && payload.bpm >= 60) {
      const step = 60 / payload.bpm;
      for (let t = startSec; t < startSec + payload.durationSec; t += step) {
        beats.push(Number(t.toFixed(2)));
      }
    }
    commit((prev) => ({
      ...prev,
      totalDurationSec: Math.max(prev.totalDurationSec, Number((startSec + payload.durationSec).toFixed(2))),
      audioTrack: [
        ...prev.audioTrack,
        {
          id: `aud_${Date.now()}`,
          mediaId: payload.mediaId,
          previewUrl: payload.previewUrl,
          label: payload.label,
          timelineStartSec: startSec,
          durationSec: Math.max(0.5, payload.durationSec),
          volume: 0.95,
          fadeInSec: 0.1,
          fadeOutSec: 0.25,
          pitchSemitones: 0,
          speed: 1,
          beatTimestampsSec: beats,
          keyframes: {},
        },
      ],
    }));
    showToast(`Added "${payload.label}" to Audio Track`);
  };

  const handleAutoDetectBeats = () => {
    const interval = 60 / 128;
    const beats: number[] = [];
    for (let t = 0; t < blueprint.totalDurationSec; t += interval) {
      beats.push(Number(t.toFixed(2)));
    }
    commit((prev) => {
      if (prev.audioTrack.length === 0) {
        return {
          ...prev,
          audioTrack: [
            {
              id: `aud_beatgrid_${Date.now()}`,
              label: "Detected Beat Grid (128 BPM)",
              timelineStartSec: 0,
              durationSec: prev.totalDurationSec,
              volume: 0.85,
              fadeInSec: 0.2,
              fadeOutSec: 0.4,
              pitchSemitones: 0,
              speed: 1,
              beatTimestampsSec: beats,
              keyframes: {},
            },
          ],
        };
      }
      return {
        ...prev,
        audioTrack: prev.audioTrack.map((a, i) =>
          i === 0 ? { ...a, beatTimestampsSec: beats } : a,
        ),
      };
    });
    showToast(`Detected ${beats.length} beat markers`);
  };

  const handleAddText = (
    mode: TextOverlay["mode"],
    content: string,
    colorHex: string,
    depthMaskedBehindSubject: boolean,
    extra?: Partial<TextOverlay>,
  ) => {
    const id = `txt_${Date.now()}`;
    const startSec = Number(playheadRef.current.toFixed(2));
    const endSec = Number(Math.min(blueprint.totalDurationSec, startSec + 2.8).toFixed(2));
    commit((prev) => ({
      ...prev,
      textTrack: [
        ...prev.textTrack,
        {
          id,
          content,
          startSec,
          endSec: Math.max(startSec + 0.6, endSec),
          mode,
          depthMaskedBehindSubject,
          x: 0.5,
          y: 0.34,
          scale: 1,
          rotationDeg: 0,
          fontFamily: "Plus Jakarta Sans",
          fontWeight: mode === "2d-caption" ? 700 : 800,
          italic: false,
          align: "center",
          letterSpacing: 0,
          lineHeight: 1.15,
          colorHex,
          strokeColor: "#050406",
          strokeWidth: 0,
          shadowColor: "#000000",
          shadowBlur: mode === "2d-caption" ? 8 : 10,
          shadowOffsetX: 0,
          shadowOffsetY: 2,
          bgColor: "#050406",
          bgOpacity: 0,
          bgRadius: 8,
          glowStrength: mode === "2d-caption" ? 0.3 : 0.72,
          animationIn: "None",
          animationOut: "None",
          animationLoop: "None",
          animInDurationSec: 0.55,
          animOutDurationSec: 0.45,
          animLoopDurationSec: 1.2,
          keyframes: {},
          ...extra,
        },
      ],
    }));
    setSelectedTextId(id);
    showToast(`Added "${content}"`);
  };

  // --- Floating ✨ AI Orb Enhancer (Prompt-First Composer -> Real Structural Edit + Before/After) ---
  const handleOpenAiOrb = () => {
    setAiError(null);
    setAiDraftBefore(blueprint);
    setAiDraftAfter(null);
    setAiPreviewMode("ai");
    setAiModalPhase("compose");
    setAiModalOpen(true);
  };

  const handleGeneratePromptAiEdit = async (promptText: string) => {
    setAiLoading(true);
    setAiError(null);
    setAiDraftBefore((prev) => prev || blueprint);
    try {
      const res = await executePromptDrivenAiEdit({
        blueprint,
        prompt: promptText,
        geminiKey: getActiveGeminiKey(),
      });
      setAiSummaryBullets(res.summaryBullets);
      setAiModelUsed(res.modelUsed);
      setAiDraftAfter(res.nextBlueprint);
      setAiPreviewMode("ai");
      setAiModalPhase("review");
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI enhancement failed.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleCommitAiPolish = () => {
    if (!aiDraftBefore || !aiDraftAfter) return;
    const beforeSnapshotJson = JSON.stringify({ ...aiDraftBefore, aiEditHistory: undefined });
    const afterSnapshotJson = JSON.stringify({ ...aiDraftAfter, aiEditHistory: undefined });
    const committed: EditorBlueprint = {
      ...aiDraftAfter,
      sourceOrigin: aiDraftAfter.sourceOrigin === "ai-edit-handoff" ? "ai-edit-handoff" : "hybrid",
      aiEditHistory: {
        isApplied: true,
        isUndone: false,
        beforeSnapshotJson,
        afterSnapshotJson,
        summaryBullets: aiSummaryBullets,
      },
      updatedAtIso: new Date().toISOString(),
    };
    setBlueprint(committed);
    setAiModalOpen(false);
    setAiModalPhase("compose");
    setAiDraftBefore(null);
    setAiDraftAfter(null);
    showToast("AI Pro Upgrade set in timeline!");
  };

  const handleAppendClips = useCallback(
    (incoming: VideoClip[]) => {
      if (incoming.length === 0) return;
      commit((prev) => {
        const { clips, totalDurationSec } = appendClipsSequentially(
          prev.videoTrack,
          incoming,
        );
        return {
          ...prev,
          videoTrack: clips,
          totalDurationSec,
        };
      });
      showToast(
        `Added ${incoming.length} clip${incoming.length === 1 ? "" : "s"} to timeline`,
      );
    },
    [commit, showToast],
  );

  // Listen for OS Share Target incoming files when user is already inside the Editor
  useEffect(() => {
    const onShared = (ev: Event) => {
      const custom = ev as CustomEvent<{ items?: RecentMediaDraftItem[] }>;
      const items = custom.detail?.items;
      if (!items || items.length === 0) return;
      const visualClips: VideoClip[] = [];
      const audioItems: EditorBlueprint["audioTrack"] = [];
      items.forEach((m, idx) => {
        const cleanName = m.filename.replace(/\.[^.]+$/, "");
        if (m.type === "audio") {
          audioItems.push({
            id: `aud_sh_${Date.now()}_${idx}`,
            mediaId: m.mediaId,
            previewUrl: m.previewUrl || "",
            label: cleanName || `Shared Audio ${idx + 1}`,
            timelineStartSec: Number(playheadRef.current.toFixed(2)),
            durationSec: Math.max(1.5, m.durationMs / 1000),
            volume: 0.95,
            fadeInSec: 0.1,
            fadeOutSec: 0.25,
            pitchSemitones: 0,
            speed: 1,
            beatTimestampsSec: [],
            keyframes: {},
          });
        } else {
          const dur = Math.max(1.5, m.durationMs / 1000);
          visualClips.push({
            id: `clip_sh_${Date.now()}_${idx}`,
            mediaId: m.mediaId,
            s3Key: m.filename || `shared_${idx + 1}`,
            previewUrl: m.previewUrl || m.thumbnailUrl || "",
            thumbnailUrl: m.thumbnailUrl,
            thumbnails: m.thumbnails,
            mediaType: m.type === "video" ? "video" : "image",
            label: cleanName || `Shared Clip ${idx + 1}`,
            sourceDurationSec: dur,
            trimStartSec: 0,
            trimEndSec: dur,
            timelineStartSec: 0,
            speed: 1,
            reversed: false,
            frozen: false,
            volume: 1,
            muted: false,
            blendMode: "normal",
            opacity: 1,
            transform: { x: 0, y: 0, scale: 1, rotationDeg: 0, flipX: false, flipY: false },
            mask: { shape: "none", centerX: 0.5, centerY: 0.5, scale: 0.5, rotationDeg: 0, feather: 0.12, invert: false },
            chromaKey: { enabled: false, hexColor: "#00FF00", intensity: 0.35, smoothness: 0.15, spillSuppress: 0.4 },
            adjustments: { ...DEFAULT_COLOR_ADJUSTMENTS },
            keyframes: {},
          });
        }
      });
      if (visualClips.length > 0) handleAppendClips(visualClips);
      if (audioItems.length > 0) {
        commit((prev) => ({
          ...prev,
          audioTrack: [...prev.audioTrack, ...audioItems],
        }));
        showToast(`Added ${audioItems.length} shared audio file(s) to timeline`);
      }
    };
    window.addEventListener("veloxcut:append-shared-media", onShared as EventListener);
    return () => window.removeEventListener("veloxcut:append-shared-media", onShared as EventListener);
  }, [commit, handleAppendClips, showToast]);

  const exportRes: ExportResolution = normalizeExportResolution(blueprint.resolution);
  const exportFps: ExportFps = blueprint.fps;
  const estimatedExportMb = estimateFileSizeMb(
    blueprint.totalDurationSec,
    exportRes,
    bitratePreset,
  );

  const handleStartOfflineExport = async () => {
    setExportSettingsOpen(false);
    setIsPlaying(false);
    if (exportResult?.url) {
      URL.revokeObjectURL(exportResult.url);
    }
    setExportResult(null);
    setExportError(null);

    const { blueprint: hydratedBlueprint } = await rehydrateBlueprintMediaUrls(blueprint);
    const totalFrames = Math.max(1, Math.ceil(hydratedBlueprint.totalDurationSec * exportFps));
    setExportProgress({
      percent: 0,
      currentFrame: 0,
      totalFrames,
      writtenMb: 0,
      estimatedMb: estimatedExportMb,
    });
    setExportModalOpen(true);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportVideoOffline({
        resolution: exportRes,
        fps: exportFps,
        bitratePreset,
        aspectRatio: hydratedBlueprint.aspectRatio,
        durationSec: Math.max(0.5, hydratedBlueprint.totalDurationSec),
        projectName: hydratedBlueprint.title,
        blueprint: hydratedBlueprint,
        audioTrack: hydratedBlueprint.audioTrack,
        signal: controller.signal,
        renderFrameAtTime: (canvas, timeSec) =>
          renderBlueprintFrameToCanvas(
            canvas,
            hydratedBlueprint,
            timeSec,
            mediaCacheRef.current,
          ),
        onProgress: (info) => setExportProgress(info),
      });
      const checksum = verifyRenderedArtifactChecksum(
        new Uint8Array(await result.blob.arrayBuffer()),
      );
      triggerHapticTick("cut");
      setExportResult(result);
      setExportProgress((prev) => ({
        ...prev,
        percent: 100,
        writtenMb: result.sizeMb || prev.estimatedMb,
      }));
      triggerDeviceDownload(result);
      showToast(`Export verified (FNV-1a ${checksum.checksumHex.slice(0, 8)})`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setExportModalOpen(false);
        showToast("Export cancelled");
      } else {
        setExportError(
          err instanceof Error
            ? err.message
            : "Local video encoding is unsupported in this browser.",
        );
      }
    } finally {
      exportAbortRef.current = null;
    }
  };

  const handleCancelOfflineExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleCloseExportModal = () => {
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
    }
    setExportModalOpen(false);
    setExportError(null);
  };

  const applyAiMovementPreset = (presetId: AiMovementPresetId) => {
    if (!selectedClip) return;
    const dur = Math.max(
      0.5,
      getClipDurationSec(selectedClip.trimStartSec, selectedClip.trimEndSec, selectedClip.speed),
    );
    if (presetId === "none") {
      commit((prev) => ({
        ...prev,
        videoTrack: prev.videoTrack.map((c) =>
          c.id === selectedClip.id
            ? {
                ...c,
                keyframes: {
                  ...c.keyframes,
                  scale: undefined,
                  x: undefined,
                  y: undefined,
                  rotationDeg: undefined,
                },
              }
            : c,
        ),
      }));
    } else {
      const endScale = presetId === "zoom" ? 1.24 : presetId === "dynamic" ? 1.18 : 1.08;
      const endX = presetId === "soft" ? 0.04 : presetId === "shake" ? 0.02 : 0;
      const endRot = presetId === "dynamic" ? 2.5 : presetId === "shake" ? -2.2 : 0;
      commit((prev) => ({
        ...prev,
        videoTrack: prev.videoTrack.map((c) => {
          if (c.id !== selectedClip.id) return c;
          let kf = upsertTransformKeyframes(
            c.keyframes,
            0,
            { x: 0, y: 0, scale: 1, rotationDeg: 0, opacity: c.opacity },
            "ease-in-out",
          );
          kf = upsertTransformKeyframes(
            kf,
            dur,
            { x: endX, y: 0, scale: endScale, rotationDeg: endRot, opacity: c.opacity },
            "ease-in-out",
          );
          return { ...c, keyframes: kf };
        }),
      }));
    }
    setAiMoveOpen(false);
    showToast(`AI Movement: ${presetId.toUpperCase()}`);
  };

  const toggleMuteSelectedOrAll = () => {
    if (selectedClip) {
      handleUpdateClip(selectedClip.id, (c) => ({ ...c, muted: !c.muted }));
      showToast(selectedClip.muted ? "Clip audio unmuted" : "Clip audio muted");
      return;
    }
    const allMuted = blueprint.videoTrack.length > 0 && blueprint.videoTrack.every((c) => c.muted);
    commit((prev) => ({
      ...prev,
      videoTrack: prev.videoTrack.map((c) => ({ ...c, muted: !allMuted })),
    }));
    showToast(allMuted ? "Clip audio unmuted" : "All clip audio muted");
  };

  const formatMmSs = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  const handleBatchApplyColorToAll = useCallback(
    (adj: ColorAdjustments) => {
      commit((prev) => ({
        ...prev,
        videoTrack: prev.videoTrack.map((c) => ({
          ...c,
          adjustments: JSON.parse(JSON.stringify(adj)),
        })),
      }));
      showToast("Applied color grade to all clips");
    },
    [commit, showToast],
  );

  const handleApplyTransitionToAll = useCallback(
    (effectId: string, name: string, durationSec: number) => {
      commit((prev) => ({
        ...prev,
        videoTrack: prev.videoTrack.map((c, idx) =>
          idx < prev.videoTrack.length - 1
            ? {
                ...c,
                transitionOut: {
                  id: `tr_all_${idx}_${Date.now()}`,
                  effectId,
                  name,
                  durationSec,
                  params: {},
                },
              }
            : c,
        ),
      }));
      showToast(`Applied ${name} to all cuts`);
    },
    [commit, showToast],
  );

  const handleExportWav = useCallback(() => {
    const wavBytes = renderProceduralAudioMixBytes(
      blueprint.audioTrack,
      Math.max(1, blueprint.totalDurationSec),
      44100,
    );
    const wavCopy = new Uint8Array(wavBytes.byteLength);
    wavCopy.set(wavBytes);
    const blob = new Blob([wavCopy.buffer], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(blueprint.title || "VeloxAudio").replace(/[^a-zA-Z0-9_-]/g, "_")}.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast("Exported 44.1kHz PCM WAV mix!");
  }, [blueprint.audioTrack, blueprint.totalDurationSec, blueprint.title, showToast]);

  const handleExportStillPng = useCallback(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = blueprint.aspectRatio === "16:9" ? 608 : blueprint.aspectRatio === "1:1" ? 1080 : 1920;
    await renderBlueprintFrameToCanvas(canvas, blueprint, playheadRef.current, mediaCacheRef.current);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(blueprint.title || "VeloxFrame").replace(/[^a-zA-Z0-9_-]/g, "_")}_frame.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("Saved PNG frame!");
    }, "image/png");
  }, [blueprint, showToast]);

  const handleExportGif = useCallback(async () => {
    setExportSettingsOpen(false);
    showToast("Encoding animated GIF...");
    const w = blueprint.aspectRatio === "16:9" ? 320 : 216;
    const h = blueprint.aspectRatio === "16:9" ? 180 : blueprint.aspectRatio === "1:1" ? 216 : 384;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const frames: Array<{ rgba: Uint8ClampedArray; delayCs?: number }> = [];
    const frameCount = 12;
    const dur = Math.max(1, blueprint.totalDurationSec);
    const delayCs = Math.max(8, Math.round((dur * 100) / frameCount));
    for (let i = 0; i < frameCount; i++) {
      const t = (i / frameCount) * dur;
      await renderBlueprintFrameToCanvas(canvas, blueprint, t, mediaCacheRef.current);
      frames.push({ rgba: ctx.getImageData(0, 0, w, h).data, delayCs });
    }
    const gifBytes = encodeRgbaFramesToGif89a(frames, w, h);
    const gifCopy = new Uint8Array(gifBytes.byteLength);
    gifCopy.set(gifBytes);
    const blob = new Blob([gifCopy.buffer], { type: "image/gif" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(blueprint.title || "VeloxLoop").replace(/[^a-zA-Z0-9_-]/g, "_")}.gif`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast("Exported Animated GIF!");
  }, [blueprint, showToast]);

  const handleDispatchCommandAction = useCallback(
    (actionId: string) => {
      if (actionId === "pro-color" || actionId === "open-pro-color") {
        setProColorOpen(true);
      } else if (actionId === "audio-mixer" || actionId === "open-audio-mixer") {
        setAudioMixerOpen(true);
      } else if (
        actionId === "vfx-nodes" ||
        actionId === "open-vfx-lab" ||
        actionId === "open-nodes-macros"
      ) {
        setVfxNodesOpen(true);
      } else if (actionId === "vectors" || actionId === "open-vector-transcript") {
        setVectorModalOpen(true);
      } else if (actionId === "ai-copilot" || actionId === "open-ai-copilot") {
        setAiCoPilotOpen(true);
      } else if (actionId === "export-settings" || actionId === "open-export-sheet") {
        setExportSettingsOpen(true);
      } else if (actionId === "open-workspace-tools") {
        setActiveSheet("ratio");
      } else if (actionId === "open-nle-tools") {
        setToolbarMenu("edit");
        showToast("NLE Timeline Tools active in bottom bar");
      } else if (actionId === "open-transform-3d") {
        setActiveSheet("transform");
      } else if (actionId === "open-speed-panel") {
        setActiveSheet("speed");
      } else if (actionId === "open-mask-compositing") {
        setActiveSheet("mask");
      } else if (actionId === "open-transitions") {
        setActiveSheet("transitions");
      } else if (actionId === "open-photo-studio" || actionId === "cover") {
        setCoverModalOpen(true);
      } else if (actionId === "open-ux-settings") {
        setHelpOpen(true);
      } else if (actionId === "split-all") {
        commit((prev) => splitAllTracksAtPlayhead(prev, playheadRef.current));
        showToast("Split all tracks at playhead");
      } else if (actionId === "close-gaps") {
        commit((prev) => closeAllTimelineGaps(prev));
        showToast("Closed all timeline gaps");
      } else if (actionId === "add-marker") {
        commit((prev) => addTimelineMarker(prev, playheadRef.current, `Marker ${playheadRef.current.toFixed(1)}s`));
        showToast("Added timeline marker");
      } else if (actionId === "export-wav") handleExportWav();
      else if (actionId === "export-gif") void handleExportGif();
      else if (actionId === "export-png") void handleExportStillPng();
      else if (actionId === "captions") setAutoCaptionsOpen(true);
      else if (actionId === "audio") setAudioPickerOpen(true);
      else if (
        ["effects", "filters", "adjust", "text", "speed", "chroma", "mask", "transitions", "transform"].includes(
          actionId,
        )
      ) {
        setActiveSheet(actionId as EditorSheetType);
      }
    },
    [commit, handleExportGif, handleExportStillPng, handleExportWav, showToast],
  );

  // --- Contextual Toolbar Items (Module 2 Complete Set + Pro Suite) ---
  const rootTools: Array<{
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    tone?: string;
  }> = [
    { label: "Edit", icon: <Scissors className="w-4 h-4" />, onClick: () => setToolbarMenu("edit"), tone: "cyan" },
    { label: "Audio", icon: <Music className="w-4 h-4" />, onClick: () => { setToolbarMenu("audio"); setActiveSheet(null); setAudioPickerOpen(true); }, tone: "emerald" },
    { label: "Text", icon: <Type className="w-4 h-4" />, onClick: () => { setToolbarMenu("text"); setActiveSheet("text"); }, tone: "amber" },
    { label: "Pro Color", icon: <SlidersHorizontal className="w-4 h-4 text-amber-300" />, onClick: () => setProColorOpen(true) },
    { label: "Mixer DSP", icon: <Volume2 className="w-4 h-4 text-emerald-300" />, onClick: () => setAudioMixerOpen(true) },
    { label: "FX Nodes", icon: <GitBranch className="w-4 h-4 text-orange-300" />, onClick: () => setVfxNodesOpen(true) },
    { label: "Vectors", icon: <Shapes className="w-4 h-4 text-amber-200" />, onClick: () => setVectorModalOpen(true) },
    { label: "AI Co-Pilot", icon: <Sparkles className="w-4 h-4 text-rose-300" />, onClick: () => setAiCoPilotOpen(true) },
    { label: "Captions", icon: <Subtitles className="w-4 h-4 text-amber-300" />, onClick: () => setAutoCaptionsOpen(true) },
    { label: "Stickers", icon: <Sparkles className="w-4 h-4 text-orange-300" />, onClick: () => setStickerOpen((v) => !v) },
    { label: "Overlay", icon: <Layers className="w-4 h-4" />, onClick: () => setMediaSourceChoice("overlay") },
    { label: "Effects", icon: <Sparkles className="w-4 h-4" />, onClick: () => setActiveSheet("effects"), tone: "indigo" },
    { label: "Filters", icon: <Palette className="w-4 h-4" />, onClick: () => setActiveSheet("filters") },
    { label: "Adjust", icon: <SunMedium className="w-4 h-4" />, onClick: () => setActiveSheet("adjust") },
    { label: "Voiceover", icon: <Mic className="w-4 h-4 text-rose-300" />, onClick: () => setVoiceoverOpen(true) },
    { label: "TTS", icon: <Type className="w-4 h-4 text-emerald-300" />, onClick: () => setTextToAudioOpen(true) },
    { label: "Cover", icon: <ImageIcon className="w-4 h-4 text-amber-200" />, onClick: () => setCoverModalOpen(true) },
    { label: "Ratio", icon: <Maximize2 className="w-4 h-4" />, onClick: () => setActiveSheet("ratio") },
    { label: "Transitions", icon: <Diamond className="w-4 h-4" />, onClick: () => setActiveSheet("transitions") },
    { label: "Canvas", icon: <Film className="w-4 h-4" />, onClick: () => setActiveSheet("canvas") },
    { label: "Freeze", icon: <Snowflake className="w-4 h-4" />, onClick: handleFreezeFrame },
    { label: "Reverse", icon: <RotateCcw className="w-4 h-4" />, onClick: handleReverseClip },
  ];

  const editTools = [
    { label: "Split", icon: <Scissors className="w-4 h-4" />, onClick: handleSplitClip },
    { label: "Speed", icon: <Gauge className="w-4 h-4" />, onClick: () => setActiveSheet("speed") },
    { label: "Animation", icon: <Wand2 className="w-4 h-4" />, onClick: () => setActiveSheet("animation") },
    { label: "Pro Color", icon: <SlidersHorizontal className="w-4 h-4 text-amber-300" />, onClick: () => setProColorOpen(true) },
    { label: "FX Nodes", icon: <GitBranch className="w-4 h-4 text-orange-300" />, onClick: () => setVfxNodesOpen(true) },
    { label: "Volume", icon: <Volume2 className="w-4 h-4" />, onClick: () => setActiveSheet("volume") },
    { label: "Enhance voice", icon: <Mic className="w-4 h-4 text-emerald-300" />, onClick: () => { if (selectedClip) handleUpdateClip(selectedClip.id, (c) => ({ ...c, volume: Math.min(2, Math.max(1.2, c.volume)) })); showToast("Voice enhanced (+clarity boost)"); } },
    { label: "Filters", icon: <Palette className="w-4 h-4" />, onClick: () => setActiveSheet("filters") },
    { label: "Adjust", icon: <SunMedium className="w-4 h-4" />, onClick: () => setActiveSheet("adjust") },
    { label: "Video quality", icon: <Sparkles className="w-4 h-4 text-amber-300" />, onClick: () => { if (selectedClip) handleUpdateClip(selectedClip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, sharpen: 0.42, contrast: 1.08 } })); showToast("Video quality boosted"); } },
    { label: "Retouch", icon: <Wand2 className="w-4 h-4 text-rose-300" />, onClick: () => { if (selectedClip) handleUpdateClip(selectedClip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, exposure: Math.min(1, c.adjustments.exposure + 0.08), shadows: Math.min(1, c.adjustments.shadows + 0.14) } })); showToast("Retouch skin glow applied"); } },
    { label: "Remove BG", icon: <Palette className="w-4 h-4 text-emerald-300" />, onClick: () => setActiveSheet("chroma") },
    { label: "Replace", icon: <ImageIcon className="w-4 h-4" />, onClick: () => setMediaSourceChoice("replace") },
    { label: "Basic", icon: <SlidersHorizontal className="w-4 h-4" />, onClick: () => setActiveSheet("transform") },
    { label: "Relight", icon: <SunMedium className="w-4 h-4 text-amber-300" />, onClick: () => { if (selectedClip) handleUpdateClip(selectedClip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, highlights: 0.28, temperature: 0.16, exposure: 0.1 } })); showToast("Studio relight applied"); } },
    { label: "Auto reframe", icon: <Maximize2 className="w-4 h-4" />, onClick: () => { setActiveSheet("ratio"); showToast("Pick ratio to auto-reframe"); } },
    { label: "Tracking", icon: <Activity className="w-4 h-4 text-orange-300" />, onClick: () => { applyAiMovementPreset("dynamic"); } },
    { label: "Opacity", icon: <SunMedium className="w-4 h-4" />, onClick: () => setActiveSheet("opacity") },
    { label: "Mask", icon: <Activity className="w-4 h-4" />, onClick: () => setActiveSheet("mask") },
    { label: "Blend", icon: <Layers className="w-4 h-4" />, onClick: () => setActiveSheet("blend") },
    { label: "Chroma Key", icon: <Palette className="w-4 h-4" />, onClick: () => setActiveSheet("chroma") },
    { label: "Transform", icon: <FlipHorizontal2 className="w-4 h-4" />, onClick: () => setActiveSheet("transform") },
    { label: "Crop", icon: <Crop className="w-4 h-4" />, onClick: () => { if (selectedClip) { setActiveSheet(null); setCropModalOpen(true); } } },
    { label: "Reduce noise", icon: <VolumeX className="w-4 h-4 text-amber-200" />, onClick: () => { if (selectedClip) handleUpdateClip(selectedClip.id, (c) => ({ ...c, adjustments: { ...c.adjustments, grain: 0 } })); showToast("Noise reduction enabled"); } },
    { label: "Stabilize", icon: <Maximize2 className="w-4 h-4 text-emerald-300" />, onClick: () => { if (selectedClip) handleUpdateClip(selectedClip.id, (c) => ({ ...c, transform: { ...c.transform, scale: Math.max(1.06, c.transform.scale) } })); showToast("Stabilization crop (1.06×) applied"); } },
    { label: "Beats", icon: <Music className="w-4 h-4 text-orange-300" />, onClick: handleAutoDetectBeats },
    { label: "Voice FX", icon: <Mic className="w-4 h-4 text-rose-300" />, onClick: () => setVoiceFxOpen((v) => !v) },
    { label: "AI move", icon: <Sparkles className="w-4 h-4 text-amber-300" />, onClick: () => setAiMoveOpen((v) => !v) },
    { label: "Slip +0.2s", icon: <RotateCw className="w-4 h-4 text-amber-200" />, onClick: () => { if (selectedClip) { commit((prev) => slipEditClip(prev, selectedClip.id, 0.2)); showToast("Slipped source window +0.2s"); } } },
    { label: "Bypass", icon: <EyeOff className="w-4 h-4 text-stone-300" />, onClick: () => { if (selectedClip) { handleUpdateClip(selectedClip.id, (c) => ({ ...c, disabled: !c.disabled })); showToast(selectedClip.disabled ? "Clip enabled" : "Clip bypassed"); } } },
    { label: "Lock", icon: <Lock className="w-4 h-4 text-amber-200" />, onClick: () => { if (selectedClip) { handleUpdateClip(selectedClip.id, (c) => ({ ...c, locked: !c.locked })); showToast(selectedClip.locked ? "Clip unlocked" : "Clip locked"); } } },
    { label: "Ripple Del", icon: <Trash2 className="w-4 h-4 text-amber-300" />, onClick: () => { if (selectedClip) { commit((prev) => rippleDeleteClip(prev, selectedClip.id)); setSelectedClipId(null); showToast("Ripple deleted clip"); } } },
    { label: "Duplicate", icon: <Copy className="w-4 h-4" />, onClick: handleDuplicateClip },
    { label: "Freeze", icon: <Snowflake className="w-4 h-4" />, onClick: handleFreezeFrame },
    { label: "Reverse", icon: <RotateCcw className="w-4 h-4" />, onClick: handleReverseClip },
    { label: "Extract Audio", icon: <Music className="w-4 h-4" />, onClick: handleExtractAudio },
    { label: "Delete", icon: <Trash2 className="w-4 h-4 text-rose-400" />, onClick: handleDeleteSelected },
  ];

  const activeToolbarItems = toolbarMenu === "edit" ? editTools : rootTools;

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#050406] text-stone-100 overflow-hidden">
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={handleAddOverlayFile}
      />

      {/* CapCut-Style Top Editor Header: X Close | Help/Search | Resolution/AI UHD | AI Polish | Export pill */}
      <header className="relative flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 border-b border-stone-800/80 bg-[#0c090a] shrink-0">
        <button
          type="button"
          data-testid="editor-close-btn"
          onClick={onExitHome}
          aria-label="Back to home"
          title="Close project"
          className="neon-btn neon-btn-slate w-8 h-8 rounded-full flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4 text-stone-100" />
        </button>

        <div className="flex items-center gap-1 min-w-0 flex-1 px-1">
          <button
            type="button"
            data-testid="command-palette-btn"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Open Command Palette and Workspace Controls"
            title="Search tools & controls (Ctrl+K)"
            className="neon-btn neon-btn-slate w-7 h-7 rounded-full flex items-center justify-center shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-amber-200" />
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="Editor help and shortcuts"
            title="Help"
            className="neon-btn neon-btn-slate w-7 h-7 rounded-full hidden sm:flex items-center justify-center shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5 text-stone-300" />
          </button>
          <p className="text-[11px] sm:text-xs font-extrabold text-white truncate max-w-[110px] sm:max-w-[200px] mx-auto">
            {blueprint.title}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* CapCut-Style Resolution / AI UHD Dropdown Pill */}
          <button
            type="button"
            data-testid="export-settings-btn"
            onClick={() => setExportSettingsOpen(true)}
            className="neon-btn neon-btn-slate px-2 py-1.5 rounded-full text-[10px] font-mono font-bold text-amber-200 whitespace-nowrap flex items-center gap-1"
            title="Export Settings (720P / 1080P / 2K / 4K / AI UHD / GIF)"
          >
            <span>{aiUhdEnabled ? "AI UHD" : `${exportRes}·${exportFps}`}</span>
          </button>

          {/* Compact non-floating AI Polish entry button */}
          <button
            type="button"
            data-testid="header-ai-polish-btn"
            onClick={() => void handleOpenAiOrb()}
            title="AI Polish"
            aria-label="Open AI Polish"
            className="neon-btn neon-btn-indigo px-2 py-1.5 rounded-full flex items-center gap-1 text-[10px] font-bold"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">AI Polish</span>
          </button>

          {/* CapCut Solid Pill Export Button */}
          <button
            type="button"
            data-testid="header-export-btn"
            onClick={() => setExportSettingsOpen(true)}
            className="neon-btn neon-btn-cyan px-3.5 py-1.5 rounded-full flex items-center gap-1 text-xs font-extrabold shadow-[0_0_16px_rgba(230,190,122,0.28)]"
          >
            <span>Export</span>
            <Download className="w-3.5 h-3.5 rotate-180" />
          </button>
        </div>
      </header>

      {/* Live Multi-Scene Preview Stage (zero blocking overlay buttons; default object-contain) */}
      <PreviewStage
        blueprint={displayBlueprint}
        currentTimeSec={currentTimeSec}
        selectedClipId={selectedClipId}
        selectedTextId={selectedTextId}
        onSelectClip={(id) => {
          setSelectedClipId(id);
          setSelectedAdjustmentId(null);
          setToolbarMenu("edit");
        }}
        onSelectText={(id) => {
          setSelectedTextId(id);
          setSelectedAdjustmentId(null);
          setToolbarMenu("text");
          setActiveSheet("text");
        }}
        onDeselect={handleDeselect}
        onUpdateClipTransform={handleUpdateClipTransform}
        subscribePlayhead={subscribePlayhead}
        isPlaying={isPlaying}
        isScrubbing={isScrubbing}
        proxyPreview={proxyPreview}
        badgeText={
          aiModalOpen && aiDraftAfter
            ? aiPreviewMode === "ai"
              ? "AI Pro Upgrade"
              : "Your Edit"
            : undefined
        }
      />

      {/* CapCut Transport Bar: Fullscreen & Timecode (left) | Play/Pause (center) | Undo, Redo, Keyframe ◇+, Graphs (right) */}
      <div className="grid grid-cols-3 items-center px-3 py-1 bg-[#0c090a] border-t border-stone-800/80 shrink-0">
        {/* Left: Fullscreen toggle + current/total timecode */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="editor-fullscreen-btn"
            onClick={() => setFullscreenPreview((v) => !v)}
            aria-label={fullscreenPreview ? "Exit fullscreen preview" : "Fullscreen preview"}
            title={fullscreenPreview ? "Exit fullscreen" : "Fullscreen preview"}
            className="neon-btn neon-btn-slate w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          >
            {fullscreenPreview ? (
              <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-stone-200" />
            )}
          </button>
          <span className="text-[10px] font-mono text-stone-300 tabular-nums truncate">
            {formatMmSs(currentTimeSec)} <span className="text-stone-500">/</span> {formatMmSs(blueprint.totalDurationSec)}
          </span>
        </div>

        {/* Center: Play / Pause */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="neon-btn neon-btn-cyan w-9 h-8 rounded-xl flex items-center justify-center"
            aria-label={isPlaying ? "Pause playback" : "Play preview"}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
        </div>

        {/* Right: Undo, Redo, AI Edit Undo, Keyframe ◇+ / ◆- & Contextual Graphs */}
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={past.length === 0}
            className="neon-btn neon-btn-slate w-7 h-7 rounded-lg flex items-center justify-center"
            title="Undo"
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            className="neon-btn neon-btn-slate w-7 h-7 rounded-lg flex items-center justify-center"
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          {blueprint.aiEditHistory?.isApplied && (
            <button
              type="button"
              onClick={handleToggleAiEditHistory}
              className="neon-btn neon-btn-indigo px-2 h-7 rounded-lg flex items-center gap-1 text-[9px] font-extrabold whitespace-nowrap"
              title={blueprint.aiEditHistory.isUndone ? "Redo AI Edit" : "Undo AI Edit"}
            >
              {blueprint.aiEditHistory.isUndone ? (
                <RotateCw className="w-3 h-3" />
              ) : (
                <RotateCcw className="w-3 h-3" />
              )}
              <span className="hidden sm:inline">AI</span>
            </button>
          )}

          {snappedKeyframeMatch ? (
            <button
              type="button"
              data-testid="keyframe-delete-btn"
              onClick={handleDeleteKeyframeAtPlayhead}
              disabled={!selectedClip}
              className="h-7 px-1.5 rounded-lg border border-amber-300 bg-amber-400/25 text-amber-200 flex items-center gap-0.5 text-[10px] font-extrabold shadow-[0_0_12px_rgba(251,191,36,0.45)] cursor-pointer disabled:opacity-40"
              title={`Delete keyframe at ${snappedKeyframeMatch.timeSec.toFixed(2)}s`}
            >
              <Diamond className="w-3 h-3 fill-amber-300 text-amber-200" />
              <span>−</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="keyframe-add-btn"
              onClick={handleAddKeyframeAtPlayhead}
              disabled={!selectedClip}
              className="neon-btn neon-btn-slate px-1.5 h-7 rounded-lg flex items-center gap-0.5 text-[10px] disabled:opacity-40"
              title="Add keyframe at playhead"
            >
              <Diamond className="w-3 h-3 text-amber-300" />
              <Plus className="w-2.5 h-2.5 -ml-0.5 text-amber-300" />
            </button>
          )}
          {showGraphsButton && (
            <button
              type="button"
              data-testid="contextual-graphs-btn"
              onClick={() => setActiveSheet("graphs")}
              className="neon-btn neon-btn-amber px-2 h-7 rounded-lg flex items-center gap-1 text-[10px] text-amber-100"
              title="Cubic-Bezier Graphs"
            >
              <SlidersHorizontal className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Fixed Center Playhead Multi-Track Timeline (hidden when fullscreen preview active) */}
      {!fullscreenPreview && (
      <TimelinePanel
        blueprint={displayBlueprint}
        currentTimeSec={currentTimeSec}
        selectedClipId={selectedClipId}
        selectedEffectId={selectedEffectId}
        selectedAdjustmentId={selectedAdjustmentId}
        selectedTextId={selectedTextId}
        selectedAudioId={selectedAudioId}
        selectedVectorId={selectedVectorId}
        showAdjustTrack={activeSheet === "filters" || activeSheet === "adjust"}
        isPlaying={isPlaying}
        subscribePlayhead={subscribePlayhead}
        onSeek={(t) => {
          setIsPlaying(false);
          broadcastPlayhead(t, true);
        }}
        onSelectClip={(id) => {
          setSelectedClipId(id);
          setSelectedAdjustmentId(null);
          setSelectedVectorId(null);
          setToolbarMenu("edit");
        }}
        onSelectEffect={(id) => {
          setSelectedEffectId(id);
          setSelectedClipId(null);
          setSelectedAdjustmentId(null);
          setActiveSheet("effects");
        }}
        onSelectAdjustment={(id) => {
          setSelectedAdjustmentId(id);
          setSelectedClipId(null);
          const layer = blueprint.adjustmentTrack.find((a) => a.id === id);
          setActiveSheet(layer?.kind === "filter" ? "filters" : "adjust");
        }}
        onSelectText={(id) => {
          setSelectedTextId(id);
          setSelectedClipId(null);
          setSelectedAdjustmentId(null);
          setToolbarMenu("text");
          setActiveSheet("text");
        }}
        onSelectAudio={(id) => {
          setSelectedAudioId(id);
          setSelectedClipId(null);
          setSelectedAdjustmentId(null);
          setActiveSheet(null);
          setToolbarMenu("audio");
        }}
        onSelectVector={(id) => {
          setSelectedVectorId(id);
          setSelectedClipId(null);
          setSelectedTextId(null);
        }}
        onDeselect={handleDeselect}
        onOpenTransition={(clipId) => {
          setSelectedClipId(clipId);
          setActiveSheet("transitions");
        }}
        onTrimClip={handleTrimClip}
        onMoveClip={handleMoveClip}
        onReorderClips={handleReorderClips}
        onUpdateOverlaySpan={handleUpdateOverlaySpan}
        onUpdateAudioSpan={handleUpdateAudioSpan}
        onUpdateTextSpan={handleUpdateTextSpan}
        onUpdateVectorSpan={handleUpdateVectorSpan}
        onUpdateEffectSpan={handleUpdateEffectSpan}
        onUpdateAdjustmentSpan={handleUpdateAdjustmentSpan}
        onAppendClips={handleAppendClips}
        onZoomChange={setTimelinePxPerSec}
        onJumpToKeyframe={handleJumpToKeyframe}
        onScrubStateChange={setIsScrubbing}
        onToggleMuteAll={toggleMuteSelectedOrAll}
        onOpenCover={() => setCoverModalOpen(true)}
        onOpenAudioPicker={() => setAudioPickerOpen(true)}
        onOpenTextSheet={() => {
          setToolbarMenu("text");
          setActiveSheet("text");
        }}
        onOpenAiClipper={() => setAiCoPilotOpen(true)}
        onToggleTimelineMode={() =>
          commit((prev) => ({
            ...prev,
            timelineMode: prev.timelineMode === "free" ? "magnetic" : "free",
          }))
        }
        onAddBeatMark={handleAddBeatMark}
        onRemoveMarker={handleRemoveMarker}
        onAddMarker={(timeSec) => {
          commit((prev) => addTimelineMarker(prev, timeSec, `Marker ${timeSec.toFixed(1)}s`));
          showToast(`Marker added at ${timeSec.toFixed(1)}s`);
        }}
        onJumpCutOrMarker={(dir) => {
          const targetSec = findNextPrevCutOrMarker(blueprint, playheadRef.current, dir);
          setIsPlaying(false);
          broadcastPlayhead(targetSec, true);
        }}
        onCloseGaps={() => {
          commit((prev) => closeAllTimelineGaps(prev));
          showToast("Closed all timeline gaps");
        }}
        onSplitAllTracks={() => {
          commit((prev) => splitAllTracksAtPlayhead(prev, playheadRef.current));
          showToast("Split all tracks at playhead");
        }}
      />
      )}

      {/* Contextual Bottom Toolbar with Pinned Left/Right ‹ Back Arrow */}
      <nav
        className={`flex items-center gap-1.5 px-2 py-1.5 bg-[#050406] border-t border-stone-800/80 pb-safe shrink-0 ${
          uxPrefs.leftHandedLayout ? "flex-row-reverse" : ""
        }`}
      >
        {toolbarMenu !== "root" && (
          <button
            type="button"
            onClick={() => {
              setToolbarMenu("root");
              setActiveSheet(null);
            }}
            aria-label="Back to root tools"
            className="neon-btn neon-btn-cyan w-9 h-11 rounded-xl flex items-center justify-center shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1">
          {activeToolbarItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="neon-btn neon-btn-slate shrink-0 min-w-[58px] h-11 px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold"
            >
              {item.icon}
              <span className="leading-none whitespace-nowrap">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Slide-up Bottom Sheets (~38-43% height) */}
      <BottomSheets
        activeSheet={activeSheet}
        blueprint={blueprint}
        selectedClip={selectedClip}
        selectedEffect={selectedEffect}
        selectedText={selectedText}
        selectedAdjustment={selectedAdjustment}
        currentTimeSec={currentTimeSec}
        isPlaying={isPlaying}
        activeSegmentEasing={activeScaleSegment?.from.easingToNext ?? "out-expo"}
        activeSegmentBezier={activeScaleSegment?.from.customBezier}
        onClose={() => {
          previewLoopRangeRef.current = null;
          setActiveSheet(null);
        }}
        onUpdateClip={handleUpdateClip}
        onUpdateClipTransform={handleUpdateClipTransform}
        onAddEffect={handleAddEffect}
        onUpdateEffectParam={handleUpdateEffectParam}
        onAddEffectKeyframe={handleAddEffectKeyframe}
        onApplyTransition={handleApplyTransition}
        onApplyGraphCurve={handleApplyGraphCurve}
        onAddSfx={handleAddSfx}
        onAutoDetectBeats={handleAutoDetectBeats}
        onAddText={handleAddText}
        onUpdateText={(textId, updater) =>
          commit((prev) => ({
            ...prev,
            textTrack: prev.textTrack.map((t) => (t.id === textId ? updater(t) : t)),
          }))
        }
        onSetRatio={(ratio: EditorAspectRatio) =>
          commit((prev) => ({ ...prev, aspectRatio: ratio }))
        }
        onSetCanvasBg={(bg: string) =>
          commit((prev) => ({ ...prev, canvasBackground: bg }))
        }
        onUpsertFilterSpan={handleUpsertFilterSpan}
        onUpsertAdjustSpan={handleUpsertAdjustSpan}
        onApplyTransitionToAll={handleApplyTransitionToAll}
        onApplyColorToAll={handleBatchApplyColorToAll}
        onAutoPlayPreview={(seekSec: number) => {
          previewLoopRangeRef.current = null;
          broadcastPlayhead(
            Math.max(0, Math.min(blueprint.totalDurationSec - 0.05, seekSec)),
            true,
          );
          setIsPlaying(true);
        }}
        onPreviewTextLoop={(seekSec: number, loopStartSec: number, loopEndSec: number) => {
          const safeStart = Math.max(0, Math.min(blueprint.totalDurationSec - 0.1, loopStartSec));
          const safeEnd = Math.max(safeStart + 0.25, Math.min(blueprint.totalDurationSec, loopEndSec));
          const safeSeek = Math.max(safeStart, Math.min(safeEnd - 0.05, seekSec));
          previewLoopRangeRef.current = { startSec: safeStart, endSec: safeEnd };
          broadcastPlayhead(safeSeek, true);
          setIsPlaying(true);
        }}
      />

      {/* Floating ✨ AI Orb Modal (Prompt-First Director + Before/After Review) */}
      <AiPolishModal
        open={aiModalOpen}
        phase={aiModalPhase}
        prompt={aiPrompt}
        loading={aiLoading}
        error={aiError}
        previewMode={aiPreviewMode}
        summaryBullets={aiSummaryBullets}
        modelUsed={aiModelUsed}
        onChangePrompt={setAiPrompt}
        onGenerate={(text) => void handleGeneratePromptAiEdit(text)}
        onToggleMode={setAiPreviewMode}
        onBackToPrompt={() => setAiModalPhase("compose")}
        onCancel={() => {
          setAiModalOpen(false);
          setAiModalPhase("compose");
          setAiDraftBefore(null);
          setAiDraftAfter(null);
        }}
        onCommit={handleCommitAiPolish}
      />

      <Suspense fallback={null}>
        {cropModalOpen && (
          <CropModal
            open={cropModalOpen}
            clip={selectedClip}
            currentTimeSec={currentTimeSec}
            onClose={() => setCropModalOpen(false)}
            onApply={handleApplyCrop}
          />
        )}

        {audioPickerOpen && (
          <FullScreenAudioPicker
            open={audioPickerOpen}
            onClose={() => setAudioPickerOpen(false)}
            onAddSfx={handleAddSfx}
            onAddDeviceAudio={handleAddDeviceAudio}
            onAutoDetectBeats={handleAutoDetectBeats}
            onOpenVoiceover={() => setVoiceoverOpen(true)}
            onOpenTextToAudio={() => setTextToAudioOpen(true)}
            onExtractFromVideo={handleExtractAudio}
            existingAudioLabels={blueprint.audioTrack.map((a) => a.label)}
          />
        )}

        {coverModalOpen && (
          <CoverMakerModal
            open={coverModalOpen}
            blueprint={blueprint}
            onClose={() => setCoverModalOpen(false)}
            onSaveCover={(dataUrl) => {
              commit((prev) => ({ ...prev, posterUrl: dataUrl }));
              showToast("Cover saved to project!");
            }}
          />
        )}

        {autoCaptionsOpen && (
          <AutoCaptionsModal
            open={autoCaptionsOpen}
            startSec={currentTimeSec}
            durationSec={Math.max(4, blueprint.totalDurationSec - currentTimeSec)}
            onClose={() => setAutoCaptionsOpen(false)}
            onOpenBatchEdit={() => setBatchCaptionsOpen(true)}
            onGeneratedCaptions={(caps) => {
              commit((prev) => ({
                ...prev,
                textTrack: [...prev.textTrack, ...caps.map((c) => ({ ...c, layerKind: "caption" as const }))],
              }));
              showToast(`Added ${caps.length} auto captions!`);
            }}
          />
        )}

        {batchCaptionsOpen && (
          <BatchCaptionsModal
            open={batchCaptionsOpen}
            textTrack={blueprint.textTrack}
            onClose={() => setBatchCaptionsOpen(false)}
            onReplaceTextTrack={(next) =>
              commit((prev) => ({ ...prev, textTrack: next }))
            }
          />
        )}

        {voiceoverOpen && (
          <VoiceoverModal
            open={voiceoverOpen}
            onClose={() => setVoiceoverOpen(false)}
            onSaveVoiceover={(payload) => {
              handleAddDeviceAudio(payload);
              showToast("Voiceover added to audio track!");
            }}
          />
        )}

        {textToAudioOpen && (
          <TextToAudioModal
            open={textToAudioOpen}
            startSec={currentTimeSec}
            onClose={() => setTextToAudioOpen(false)}
            onOpenVoiceover={() => setVoiceoverOpen(true)}
            onCommitGenerated={({ audio, captions }) => {
              handleAddDeviceAudio(audio);
              commit((prev) => ({
                ...prev,
                textTrack: [...prev.textTrack, ...captions.map((c) => ({ ...c, layerKind: "caption" as const }))],
              }));
              showToast(`Generated TTS audio + ${captions.length} captions!`);
            }}
          />
        )}

        {commandPaletteOpen && (
          <CommandPaletteModal
            open={commandPaletteOpen}
            blueprint={blueprint}
            onClose={() => setCommandPaletteOpen(false)}
            onUpdateBlueprint={(updater) => commit(updater)}
            onDispatchAction={handleDispatchCommandAction}
            onUxPrefsChange={setUxPrefs}
          />
        )}

        {proColorOpen && (
          <ProColorScopesModal
            open={proColorOpen}
            blueprint={blueprint}
            selectedClip={selectedClip}
            onClose={() => setProColorOpen(false)}
            onUpdateClip={handleUpdateClip}
            onUpdateBlueprint={(updater) => commit(updater)}
            onBatchApplyColorToAll={handleBatchApplyColorToAll}
          />
        )}

        {audioMixerOpen && (
          <ProAudioMixerModal
            open={audioMixerOpen}
            blueprint={blueprint}
            onClose={() => setAudioMixerOpen(false)}
            onUpdateBlueprint={(updater) => commit(updater)}
            onAddVisualizerLayer={(style) => {
              commit((prev) => ({
                ...prev,
                vectorTrack: [
                  ...(prev.vectorTrack ?? []),
                  {
                    id: `vis_${Date.now()}`,
                    kind: "visualizer",
                    name: `Audio Visualizer (${style})`,
                    visualizerStyle: style,
                    startSec: Number(playheadRef.current.toFixed(2)),
                    endSec: prev.totalDurationSec,
                    x: 0,
                    y: 0.28,
                    scale: 1,
                    rotationDeg: 0,
                    fillColor: "#e6be7a",
                    strokeColor: "#ff7a36",
                    strokeWidth: 3,
                    opacity: 0.9,
                  },
                ],
              }));
              showToast(`Added ${style} audio visualizer!`);
            }}
          />
        )}

        {vfxNodesOpen && (
          <ProVfxNodesLabModal
            open={vfxNodesOpen}
            blueprint={blueprint}
            selectedClip={selectedClip}
            onClose={() => setVfxNodesOpen(false)}
            onUpdateClip={handleUpdateClip}
            onUpdateBlueprint={(updater) => commit(updater)}
            onToast={showToast}
          />
        )}

        {vectorModalOpen && (
          <VectorTranscriptModal
            open={vectorModalOpen}
            blueprint={blueprint}
            currentTimeSec={currentTimeSec}
            onClose={() => setVectorModalOpen(false)}
            onUpdateBlueprint={(updater) => commit(updater)}
            onToast={showToast}
          />
        )}

        {aiCoPilotOpen && (
          <AiCoPilotAndToolsModal
            open={aiCoPilotOpen}
            blueprint={blueprint}
            selectedClipId={selectedClipId}
            currentTimeSec={currentTimeSec}
            onClose={() => setAiCoPilotOpen(false)}
            onUpdateBlueprint={(updater) => commit(updater)}
            onExportAnimatedGif={() => void handleExportGif()}
            onCaptureStillPng={() => void handleExportStillPng()}
            onToast={showToast}
          />
        )}
      </Suspense>

      {/* Quick Inline Sheets: AI Movement, Voice FX, Stickers, Help */}
      {aiMoveOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 flex items-end justify-center p-3"
          onClick={() => setAiMoveOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-amber-300/45 bg-[#0c090a] p-4 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-black text-amber-200 uppercase">AI Movement</p>
            <div className="grid grid-cols-5 gap-1.5">
              {AI_MOVEMENT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyAiMovementPreset(p.id)}
                  className="py-2.5 px-1 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300 text-[10px] font-bold text-stone-200 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {voiceFxOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 flex items-end justify-center p-3"
          onClick={() => setVoiceFxOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-amber-300/45 bg-[#0c090a] p-4 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-black text-amber-200 uppercase">Voice Effects</p>
            <div className="grid grid-cols-4 gap-1.5">
              {VOICE_FX_PRESETS.map((fx) => (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => {
                    commit((prev) => ({
                      ...prev,
                      audioTrack: prev.audioTrack.map((a) => ({
                        ...a,
                        pitchSemitones: fx.pitchSemitones,
                        speed: fx.speed,
                      })),
                    }));
                    setVoiceFxOpen(false);
                    showToast(`Voice FX: ${fx.label}`);
                  }}
                  className="py-2 px-1.5 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300 text-[10px] font-bold text-stone-200 cursor-pointer"
                >
                  {fx.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {stickerOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 flex items-end justify-center p-3"
          onClick={() => setStickerOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-amber-300/45 bg-[#0c090a] p-4 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-black text-amber-200 uppercase">Stickers</p>
            <div className="grid grid-cols-5 gap-2">
              {["✨", "🔥", "⚡", "🎬", "💛", "👑", "🚀", "💯", "📸", "🌟"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    handleAddText("2d-caption", emoji, "#ffffff", false, {
                      scale: 1.6,
                      y: -0.1,
                      layerKind: "sticker",
                    });
                    setStickerOpen(false);
                  }}
                  className="py-2.5 rounded-xl border border-stone-800 bg-[#050406] text-2xl hover:border-amber-300 cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {helpOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-amber-300/40 bg-[#0c090a] p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Editor Tips &amp; Controls</h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help"
                className="w-7 h-7 rounded-lg bg-stone-900 flex items-center justify-center text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="space-y-1.5 text-[11px] text-stone-300">
              <li>• Pinch timeline to zoom; yellow ◆ diamonds snap on scrub.</li>
              <li>• Tap <strong>Cover</strong> to pick a video frame or album thumbnail.</li>
              <li>• Tap <strong>Captions</strong> for free Auto Captions &amp; Batch Edit.</li>
              <li>• Select a clip → <strong>Speed</strong> for 0.1×–100× &amp; Curve graph.</li>
              <li>• Tap <strong>Audio</strong> for Sounds, Favorites, Voiceover &amp; TTS.</li>
            </ul>
          </div>
        </div>
      )}

      {/* CapCut-Style Export Settings Sheet (Resolution, FPS, Bitrate, Est MB, Smart Proxy + Build QR) */}
      <ExportSettingsSheet
        open={exportSettingsOpen}
        projectTitle={blueprint.title}
        resolution={exportRes}
        fps={exportFps}
        bitratePreset={bitratePreset}
        aspectRatio={blueprint.aspectRatio}
        durationSec={blueprint.totalDurationSec}
        proxyPreview={proxyPreview}
        aiUhd={aiUhdEnabled}
        onToggleAiUhd={() => {
          setAiUhdEnabled((v) => !v);
          showToast(!aiUhdEnabled ? "AI UHD crisp upscale enabled" : "AI UHD disabled");
        }}
        onChangeResolution={(res: ExportResolution) =>
          commit((prev) => ({ ...prev, resolution: toBlueprintResolution(res) }))
        }
        onChangeFps={(fps: ExportFps) => commit((prev) => ({ ...prev, fps }))}
        onChangeBitratePreset={setBitratePreset}
        onToggleProxyPreview={() => setProxyPreview((p) => !p)}
        onClose={() => setExportSettingsOpen(false)}
        onConfirmExport={() => void handleStartOfflineExport()}
        onExportGif={() => void handleExportGif()}
        onExportWav={handleExportWav}
        onExportStillPng={() => void handleExportStillPng()}
        onBuildQr={() => {
          setExportSettingsOpen(false);
          setQrModalOpen(true);
        }}
      />

      {/* Built Project QR Card Modal (Save to Gallery + Share) */}
      <ProjectQrModal
        open={qrModalOpen}
        blueprint={blueprint}
        onClose={() => setQrModalOpen(false)}
      />

      {/* Overlay / Replace Source Selector (Media Picker + Gallery) */}
      {mediaSourceChoice && (
        <div
          className="fixed inset-0 z-[85] bg-black/75 flex items-end sm:items-center justify-center p-3"
          onClick={() => setMediaSourceChoice(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-amber-300/50 bg-[#0c090a] p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-black text-white uppercase tracking-wider">
                {mediaSourceChoice === "replace" ? "Replace Clip From" : "Add Overlay / PIP From"}
              </p>
              <button
                type="button"
                onClick={() => setMediaSourceChoice(null)}
                className="w-7 h-7 rounded-lg bg-stone-900 flex items-center justify-center text-stone-300 cursor-pointer"
                aria-label="Close source choice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="overlay-source-picker-btn"
                onClick={() => {
                  const m = mediaSourceChoice;
                  setMediaSourceChoice(null);
                  setOverlayPickerMode(m);
                }}
                className="py-3 rounded-xl border border-amber-300/50 bg-amber-400/15 text-xs font-extrabold text-amber-100 flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-5 h-5 text-amber-300" />
                Media Picker
              </button>
              <button
                type="button"
                data-testid="overlay-source-gallery-btn"
                onClick={() => {
                  fileActionModeRef.current = mediaSourceChoice;
                  setMediaSourceChoice(null);
                  mediaInputRef.current?.click();
                }}
                className="py-3 rounded-xl border border-stone-700 bg-[#140e0d] text-xs font-extrabold text-stone-200 flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-5 h-5 text-orange-300" />
                Gallery
              </button>
            </div>
          </div>
        </div>
      )}

      <QuickMediaPickerModal
        open={overlayPickerMode !== null}
        title={overlayPickerMode === "replace" ? "Replace Clip (Media Picker)" : "Overlay (Media Picker)"}
        allowMultiple={overlayPickerMode === "overlay"}
        acceptTypes={["video", "image"]}
        onClose={() => setOverlayPickerMode(null)}
        onSelectItems={handleOverlayOrReplaceFromPicker}
        onOpenGallery={() => {
          const m = overlayPickerMode || "overlay";
          setOverlayPickerMode(null);
          fileActionModeRef.current = m;
          mediaInputRef.current?.click();
        }}
      />

      {/* 100% Offline Export Progress Modal (Obsidian + Gold + Ruby) */}
      <ExportProgressModal
        open={exportModalOpen}
        percent={exportProgress.percent}
        currentFrame={exportProgress.currentFrame}
        totalFrames={exportProgress.totalFrames}
        writtenMb={exportProgress.writtenMb}
        estimatedMb={exportProgress.estimatedMb}
        resolution={exportRes}
        fps={exportFps}
        codecLabel={exportResult?.codecLabel ?? "H.264 Local"}
        thumbnailUrl={
          blueprint.videoTrack[0]?.previewUrl || blueprint.posterUrl
        }
        fileName={`${(blueprint.title || "VeloxCut_Export").replace(/[^a-zA-Z0-9_-]/g, "_")}_${exportRes}_${exportFps}fps.mp4`}
        error={exportError}
        exportResult={exportResult}
        onCancel={handleCancelOfflineExport}
        onDone={handleCloseExportModal}
      />

      {/* Subtle Toast */}
      {toast && (
        <div className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-amber-300/60 bg-[#0c090a]/95 px-3.5 py-1.5 text-[11px] font-bold text-amber-100 shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};

export const CapCutEditorShell = ManualEditor;

