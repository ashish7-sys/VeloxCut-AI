import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Diamond,
  Download,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Volume2,
  X,
} from "lucide-react";
import type {
  AdjustmentLayer,
  AiSuggestionItem,
  BlendMode,
  BuiltinSfxId,
  ColorAdjustments,
  CubicBezierCurve,
  EasingPresetId,
  EditorAspectRatio,
  EditorBlueprint,
  EffectSpan,
  MaskShape,
  TextOverlay,
  VideoClip,
} from "../../types/editor";
import {
  DEFAULT_COLOR_ADJUSTMENTS,
  LUT_LOOKS_CATALOG,
  PRO_TRANSITIONS_CATALOG,
  VELOXCUT_SHADER_CATALOG,
} from "../../engine/shaders";
import {
  EASING_PRESETS,
  getClipDurationSec,
} from "../../engine/capcutKeyframeEngine";
import { evaluateKeyframes } from "../../engine/keyframeEngine";
import {
  cacheOfflineAsset,
  listOfflineAssetIds,
  type OfflineAssetKind,
} from "../../engine/offlineEffectStore";
import { LiveEffectPreviewCanvas } from "./LiveEffectPreviewCanvas";
import { BUILTIN_SFX_PACK, playSynthSfx } from "../../lib/sfxPreview";
import { apiClient } from "../../lib/apiClient";
import {
  getCachedAssetPayload,
  getSyncedAssetsByKind,
} from "../../sync/liveAssetSync";
import {
  buildTextModePresetPatch,
  CAPCUT_TEXT_FONTS,
  resolveTextPresetKind,
  TEXT_ANIM_IN,
  TEXT_ANIM_LOOP,
  TEXT_ANIM_OUT,
  TEXT_ANIM_PREVIEW_CLASS,
  TEXT_COLOR_SWATCHES,
} from "../../engine/textEngine";
import { SpeedPanel } from "./SpeedPanel";
import {
  hydrateAndRegisterCustomFonts,
  loadCustomFonts,
  registerCustomFontFace,
  saveCustomFontToDb,
  toggleBrandFontFlag,
  type CustomFontEntry,
} from "../../lib/studioStorage";
import {
  suggestAnimationsForContext,
  suggestEffectsForContext,
  suggestKeyframeGraphsForContext,
  suggestTextEffectsForContext,
  suggestTransitionsForContext,
} from "../../engine/aiSuggestEngine";

export type EditorSheetType =
  | null
  | "effects"
  | "transitions"
  | "filters"
  | "adjust"
  | "speed"
  | "mask"
  | "chroma"
  | "graphs"
  | "animation"
  | "volume"
  | "opacity"
  | "blend"
  | "transform"
  | "audio"
  | "text"
  | "ratio"
  | "canvas";

interface BottomSheetsProps {
  activeSheet: EditorSheetType;
  blueprint: EditorBlueprint;
  selectedClip: VideoClip | null;
  selectedEffect: EffectSpan | null;
  selectedText: TextOverlay | null;
  selectedAdjustment?: AdjustmentLayer | null;
  currentTimeSec: number;
  isPlaying?: boolean;
  activeSegmentEasing: EasingPresetId;
  activeSegmentBezier?: CubicBezierCurve;
  onClose: () => void;
  onUpdateClip: (clipId: string, updater: (c: VideoClip) => VideoClip) => void;
  onUpdateClipTransform?: (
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
  ) => void;
  onAddEffect: (shaderId: EffectSpan["shaderId"], params?: Record<string, number>) => void;
  onUpdateEffectParam: (effectId: string, key: string, value: number) => void;
  onAddEffectKeyframe: (effectId: string, key: string, value: number) => void;
  onApplyTransition: (clipId: string, effectId: string, name: string, durationSec: number) => void;
  onApplyGraphCurve: (easing: EasingPresetId, customBezier?: CubicBezierCurve) => void;
  onAddSfx: (sfxId: BuiltinSfxId, label: string, durationSec: number) => void;
  onAutoDetectBeats: () => void;
  onAddText: (
    mode: TextOverlay["mode"],
    content: string,
    colorHex: string,
    depthMasked: boolean,
    extra?: Partial<TextOverlay>,
  ) => void;
  onUpdateText: (textId: string, updater: (t: TextOverlay) => TextOverlay) => void;
  onSetRatio: (ratio: EditorAspectRatio) => void;
  onSetCanvasBg: (bg: string) => void;
  onUpsertFilterSpan?: (lutId: string, lutName: string, intensity: number) => void;
  onUpsertAdjustSpan?: (patch: Partial<ColorAdjustments>, label?: string) => void;
  onApplyTransitionToAll?: (effectId: string, name: string, durationSec: number) => void;
  onApplyColorToAll?: (adj: ColorAdjustments) => void;
  onAutoPlayPreview?: (seekSec: number) => void;
  onPreviewTextLoop?: (seekSec: number, loopStartSec: number, loopEndSec: number) => void;
}

const SHEET_TITLES: Record<Exclude<EditorSheetType, null>, string> = {
  effects: "Shader Effects",
  transitions: "Transitions",
  filters: "LUT Filters",
  adjust: "Color Adjust",
  speed: "Speed & Curve",
  mask: "Mask Shape",
  chroma: "Chroma Key",
  graphs: "Easing Graph",
  animation: "Clip Animation",
  volume: "Clip Volume",
  opacity: "Opacity",
  blend: "Blend Mode",
  transform: "Transform",
  audio: "Audio & SFX",
  text: "Text & 3D Titles",
  ratio: "Aspect Ratio",
  canvas: "Canvas Backdrop",
};

const AI_SUGGEST_SHEETS: Array<Exclude<EditorSheetType, null>> = [
  "effects",
  "transitions",
  "graphs",
  "filters",
  "adjust",
];

const ADJUST_SLIDERS: Array<{
  key: keyof Omit<ColorAdjustments, "lutId" | "lutIntensity" | "proGrading">;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: "exposure", label: "Exposure", min: -1, max: 1, step: 0.02 },
  { key: "contrast", label: "Contrast", min: 0.5, max: 1.8, step: 0.02 },
  { key: "saturation", label: "Saturation", min: 0, max: 2, step: 0.02 },
  { key: "highlights", label: "Highlights", min: -1, max: 1, step: 0.02 },
  { key: "shadows", label: "Shadows", min: -1, max: 1, step: 0.02 },
  { key: "temperature", label: "Temperature", min: -1, max: 1, step: 0.02 },
  { key: "tint", label: "Tint", min: -1, max: 1, step: 0.02 },
  { key: "vignette", label: "Vignette", min: 0, max: 1, step: 0.02 },
  { key: "sharpen", label: "Sharpen", min: 0, max: 1, step: 0.02 },
  { key: "grain", label: "Film Grain", min: 0, max: 1, step: 0.02 },
];

const BLEND_MODES: BlendMode[] = [
  "normal",
  "screen",
  "add",
  "multiply",
  "overlay",
  "lighten",
  "darken",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
];
const MASK_SHAPES: MaskShape[] = [
  "none",
  "split",
  "filmstrip",
  "circle",
  "rectangle",
  "heart",
  "star",
  "polygon",
  "bezier",
  "mirror",
];
const ANIM_IN = ["None", "Zoom In", "Slide Up", "Pop Bounce", "Fade Blur", "Whip Left"];
const ANIM_OUT = ["None", "Zoom Out", "Slide Down", "Fade Out", "Flash Exit"];
const ANIM_COMBO = ["None", "Pendulum 3D", "Pulse Zoom", "Distort Warp", "Bounce Slide"];
const CANVAS_SWATCHES = [
  "#050406",
  "#0c090a",
  "linear-gradient(135deg,#042f2e,#0f172a)",
  "linear-gradient(135deg,#1e1b4b,#050406)",
  "linear-gradient(135deg,#4c0519,#0f172a)",
  "linear-gradient(135deg,#083344,#1e293b)",
  "#f8fafc",
];

/** Draggable SVG Cubic-Bezier Editor */
const BezierGraphEditor: React.FC<{
  bezier: CubicBezierCurve;
  onChange: (next: CubicBezierCurve) => void;
}> = ({ bezier, onChange }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragging = useRef<"p1" | "p2" | null>(null);

  const size = 180;
  const pad = 22;
  const inner = size - pad * 2;
  const toX = (u: number) => pad + u * inner;
  const toY = (v: number) => pad + (1 - Math.max(-0.25, Math.min(1.6, v))) * inner;

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const u = Math.max(0, Math.min(1, (rx * size - pad) / inner));
    const v = Math.max(-0.2, Math.min(1.55, 1 - (ry * size - pad) / inner));
    if (dragging.current === "p1") {
      onChange({ ...bezier, x1: Number(u.toFixed(2)), y1: Number(v.toFixed(2)) });
    } else {
      onChange({ ...bezier, x2: Number(u.toFixed(2)), y2: Number(v.toFixed(2)) });
    }
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${size} ${size}`}
      className="w-36 h-36 rounded-xl border border-stone-800/80 bg-[#050406] touch-none shrink-0"
      onPointerMove={handlePointer}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
      onPointerLeave={() => (dragging.current = null)}
    >
      {/* Grid */}
      {[0.25, 0.5, 0.75].map((g) => (
        <React.Fragment key={g}>
          <line x1={toX(g)} y1={pad} x2={toX(g)} y2={size - pad} stroke="rgba(230,190,122,0.14)" />
          <line x1={pad} y1={toY(g)} x2={size - pad} y2={toY(g)} stroke="rgba(230,190,122,0.14)" />
        </React.Fragment>
      ))}
      <rect x={pad} y={pad} width={inner} height={inner} fill="none" stroke="rgba(230,190,122,0.28)" />
      <line x1={toX(0)} y1={toY(0)} x2={toX(1)} y2={toY(1)} stroke="rgba(230,190,122,0.2)" strokeDasharray="3 3" />

      {/* Handle tangent lines */}
      <line x1={toX(0)} y1={toY(0)} x2={toX(bezier.x1)} y2={toY(bezier.y1)} stroke="#e6be7a" strokeWidth="1.5" opacity="0.7" />
      <line x1={toX(1)} y1={toY(1)} x2={toX(bezier.x2)} y2={toY(bezier.y2)} stroke="#ff9d2e" strokeWidth="1.5" opacity="0.7" />

      {/* Curve Path */}
      <path
        d={`M ${toX(0)} ${toY(0)} C ${toX(bezier.x1)} ${toY(bezier.y1)}, ${toX(bezier.x2)} ${toY(bezier.y2)}, ${toX(1)} ${toY(1)}`}
        fill="none"
        stroke="#e6be7a"
        strokeWidth="3"
        strokeLinecap="round"
      />

      {/* Draggable P1 & P2 */}
      <circle
        cx={toX(bezier.x1)}
        cy={toY(bezier.y1)}
        r={7}
        fill="#e6be7a"
        stroke="#050406"
        strokeWidth="2"
        className="cursor-grab"
        onPointerDown={(e) => {
          e.stopPropagation();
          dragging.current = "p1";
        }}
      />
      <circle
        cx={toX(bezier.x2)}
        cy={toY(bezier.y2)}
        r={7}
        fill="#ff9d2e"
        stroke="#050406"
        strokeWidth="2"
        className="cursor-grab"
        onPointerDown={(e) => {
          e.stopPropagation();
          dragging.current = "p2";
        }}
      />
    </svg>
  );
};

export const BottomSheets: React.FC<BottomSheetsProps> = ({
  activeSheet,
  blueprint,
  selectedClip,
  selectedEffect,
  selectedText,
  selectedAdjustment = null,
  currentTimeSec,
  isPlaying = false,
  activeSegmentEasing,
  activeSegmentBezier,
  onClose,
  onUpdateClip,
  onUpdateClipTransform,
  onAddEffect,
  onUpdateEffectParam,
  onAddEffectKeyframe,
  onApplyTransition,
  onApplyGraphCurve,
  onAddSfx,
  onAutoDetectBeats,
  onAddText,
  onUpdateText,
  onSetRatio,
  onSetCanvasBg,
  onUpsertFilterSpan,
  onUpsertAdjustSpan,
  onApplyTransitionToAll,
  onApplyColorToAll,
  onAutoPlayPreview,
  onPreviewTextLoop,
}) => {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<AiSuggestionItem[]>([]);
  const [suggestionsSheet, setSuggestionsSheet] = useState<EditorSheetType>(null);

  const [effectCategory, setEffectCategory] = useState<string>("All");
  const [trCategory, setTrCategory] = useState<string>("All");
  const [lutCategory, setLutCategory] = useState<string>("All");
  const [graphCategory, setGraphCategory] = useState<"All" | "AI Suggest" | "Smooth" | "Punchy">("All");
  const [animTab, setAnimTab] = useState<"in" | "out" | "combo" | "ai">("in");
  const [trDuration, setTrDuration] = useState<number>(
    selectedClip?.transitionOut?.durationSec ?? 0.3,
  );
  const [customBezier, setCustomBezier] = useState<CubicBezierCurve>(
    activeSegmentBezier ?? EASING_PRESETS["out-expo"],
  );
  const [draftText, setDraftText] = useState("VELOX DROP");
  const [draftTextColor, setDraftTextColor] = useState("#e6be7a");
  const [draftTextFont, setDraftTextFont] = useState("Plus Jakarta Sans");
  const [draftDepthMask, setDraftDepthMask] = useState(true);
  const [textTab, setTextTab] = useState<"2d" | "3d" | "captions">("3d");
  const [textEditorTab, setTextEditorTab] = useState<
    "font" | "style" | "effects" | "bubble" | "animation"
  >("font");
  const [textEffectsTab, setTextEffectsTab] = useState<"all" | "ai">("all");
  const [textAnimSubTab, setTextAnimSubTab] = useState<"in" | "out" | "loop">("in");
  const [customFonts, setCustomFonts] = useState<CustomFontEntry[]>(() => loadCustomFonts());
  const [brandFontsOnly, setBrandFontsOnly] = useState(false);
  const [fontLangFilter, setFontLangFilter] = useState<"All" | "English" | "Hindi" | "Mono">("All");
  const [fontSearchQuery, setFontSearchQuery] = useState("");
  const customFontInputRef = useRef<HTMLInputElement | null>(null);
  const [audioTab, setAudioTab] = useState<"sfx" | "beats">("sfx");
  const [adjustTab, setAdjustTab] = useState<"adjust" | "luts" | "hsl">("adjust");
  const [activeAdjustKey, setActiveAdjustKey] = useState<
    keyof Omit<ColorAdjustments, "lutId" | "lutIntensity">
  >("exposure");
  const [offlineIds, setOfflineIds] = useState<Set<string>>(() => new Set());

  const aiEffectRecs = useMemo(
    () => suggestEffectsForContext(selectedClip, blueprint),
    [selectedClip, blueprint],
  );
  const aiTransitionRecs = useMemo(
    () => suggestTransitionsForContext(blueprint),
    [blueprint],
  );
  const aiGraphRecs = useMemo(
    () => suggestKeyframeGraphsForContext(selectedClip),
    [selectedClip],
  );
  const aiAnimRecs = useMemo(
    () => suggestAnimationsForContext(selectedClip, blueprint),
    [selectedClip, blueprint],
  );
  const aiTextEffectRecs = useMemo(
    () => suggestTextEffectsForContext(selectedText),
    [selectedText],
  );
  const aiFilterRecs = useMemo(() => {
    const isDark = (selectedClip?.adjustments.exposure ?? 0) < -0.05;
    const targetIds = isDark
      ? ["lut_warm_golden_hour", "lut_tokyo_drift", "lut_anime_vibrant", "lut_phonk_dark_teal"]
      : ["lut_phonk_dark_teal", "lut_moody_cinema", "lut_warm_golden_hour", "lut_vintage_35mm"];
    return LUT_LOOKS_CATALOG.filter((l) => targetIds.includes(l.id));
  }, [selectedClip]);

  useEffect(() => {
    void listOfflineAssetIds().then(setOfflineIds);
  }, [activeSheet]);

  useEffect(() => {
    void hydrateAndRegisterCustomFonts().then((loaded) => {
      if (loaded.length > 0) setCustomFonts(loaded);
    });
  }, []);

  useEffect(() => {
    if (activeSheet === "text" && selectedText) {
      const k = resolveTextPresetKind(selectedText);
      setTextTab(k === "caption" ? "captions" : k);
    }
  }, [activeSheet, selectedText]);

  const handleDownloadOffline = async (
    e: React.MouseEvent,
    id: string,
    kind: OfflineAssetKind,
    name: string,
    payload: unknown = {},
  ) => {
    e.stopPropagation();
    await cacheOfflineAsset(id, kind, name, payload);
    setOfflineIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  if (!activeSheet) return null;

  const canSuggest = AI_SUGGEST_SHEETS.includes(activeSheet);
  const visibleSuggestions = suggestionsSheet === activeSheet ? suggestions : [];

  const handleRequestSuggestions = async () => {
    if (!canSuggest) return;
    setAiLoading(true);
    setAiError(null);
    setSuggestionsSheet(activeSheet);
    try {
      const resp = await apiClient.suggestEditor(
        activeSheet as "effects" | "transitions" | "graphs" | "filters" | "adjust",
        {
          clipLabel: selectedClip?.label,
          aspectRatio: blueprint.aspectRatio,
          totalDurationSec: blueprint.totalDurationSec,
          currentLut: selectedClip?.adjustments.lutId,
          editTitle: blueprint.title,
          playheadSec: currentTimeSec,
        },
      );
      setSuggestions(resp.suggestions);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not load AI suggestions.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplySuggestion = (s: AiSuggestionItem) => {
    if (activeSheet === "effects") {
      onAddEffect(s.id as EffectSpan["shaderId"], s.params);
    } else if (activeSheet === "transitions" && selectedClip) {
      onApplyTransition(
        selectedClip.id,
        s.id,
        s.name,
        Number(s.params?.durationSec ?? trDuration ?? 0.3),
      );
    } else if (activeSheet === "graphs") {
      const preset = s.id as Exclude<EasingPresetId, "custom">;
      if (EASING_PRESETS[preset]) {
        setCustomBezier(EASING_PRESETS[preset]);
        onApplyGraphCurve(preset, EASING_PRESETS[preset]);
      }
    } else if (activeSheet === "filters" && selectedClip) {
      onUpdateClip(selectedClip.id, (c) => ({
        ...c,
        adjustments: { ...c.adjustments, lutId: s.id },
      }));
    } else if (activeSheet === "adjust" && selectedClip && s.params) {
      onUpdateClip(selectedClip.id, (c) => ({
        ...c,
        adjustments: { ...c.adjustments, ...s.params },
      }));
    }
  };

  const isCompactFloatingSheet = activeSheet === "adjust" || activeSheet === "filters";

  const canStepBack =
    (activeSheet === "text" && textEditorTab !== "font") ||
    (activeSheet === "audio" && audioTab !== "sfx") ||
    (activeSheet === "adjust" && adjustTab !== "adjust") ||
    (activeSheet === "transitions" && trCategory !== "All") ||
    (activeSheet === "filters" && lutCategory !== "All");

  const handleStepBack = () => {
    if (activeSheet === "text" && textEditorTab !== "font") {
      setTextEditorTab("font");
      return;
    }
    if (activeSheet === "audio" && audioTab !== "sfx") {
      setAudioTab("sfx");
      return;
    }
    if (activeSheet === "adjust" && adjustTab !== "adjust") {
      setAdjustTab("adjust");
      return;
    }
    if (activeSheet === "transitions" && trCategory !== "All") {
      setTrCategory("All");
      return;
    }
    if (activeSheet === "filters" && lutCategory !== "All") {
      setLutCategory("All");
      return;
    }
    onClose();
  };

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 flex flex-col bg-[#0c090a] border-t border-amber-400/35 shadow-[0_-14px_44px_rgba(0,0,0,0.88)] rounded-t-2xl pb-safe ${
        isCompactFloatingSheet ? "max-h-[30vh] min-h-[170px]" : "max-h-[46vh] min-h-[235px]"
      }`}
    >
      {/* Header: ‹ Step Back | ✕ Cancel | Title | ✓ Apply */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-stone-800/80 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="sheet-step-back-btn"
            onClick={handleStepBack}
            className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
            aria-label={canStepBack ? "Back one step" : "Back to toolbar"}
            title={canStepBack ? "Back one step" : "Back to toolbar"}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
            aria-label="Cancel and close sheet"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="text-center">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
            {SHEET_TITLES[activeSheet]}
          </h3>
          {selectedClip && (
            <p className="text-[10px] text-stone-300 truncate max-w-[180px]">
              {selectedClip.label}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="neon-btn neon-btn-cyan w-8 h-8 rounded-lg flex items-center justify-center"
          aria-label="Apply and close sheet"
        >
          <Check className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Sheet Content */}
      <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5">
        {/* Pinned AI Suggestions Results Tray (Never auto-applies!) */}
        {canSuggest && (aiLoading || aiError || visibleSuggestions.length > 0) && (
          <div className="rounded-xl border border-amber-300/40 bg-amber-400/8 p-2 space-y-1.5">
            {aiLoading ? (
              <div className="flex items-center gap-2 text-xs text-amber-200 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Ranking top 3 fits for your current cut...
              </div>
            ) : aiError ? (
              <p className="text-[11px] text-rose-300">{aiError}</p>
            ) : (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {visibleSuggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleApplySuggestion(s)}
                    className="shrink-0 w-[190px] text-left rounded-lg border border-amber-300/50 bg-[#140e0d] p-2 hover:border-amber-300 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-extrabold text-amber-300">
                        #{s.rank} {s.rank === 1 ? "Best Fit" : "Alt"}
                      </span>
                      <span className="text-[10px] font-bold text-stone-300 truncate">
                        {s.name}
                      </span>
                    </div>
                    <p className="text-[10px] text-stone-300 mt-1 line-clamp-2">
                      {s.reason}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* --- EFFECTS SHEET (CapCut Horizontal Category Tabs incl. "AI Suggest" + 4-Column Grid) --- */}
        {activeSheet === "effects" && (
          <div className="space-y-3">
            {/* Horizontal Category Tabs (All | AI Suggest | Popular | Phonk | Velocity | Glitch | Cinema | Neon | Retro) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {["All", "AI Suggest", "Popular", "Phonk", "Velocity", "Glitch", "Cinema", "Neon", "Retro"].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`effects-cat-tab-${cat.toLowerCase().replace(/\s+/g, "-")}`}
                    onClick={() => setEffectCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer border flex items-center gap-1 ${
                      effectCategory === cat
                        ? "border-amber-300 bg-amber-400/20 text-amber-100"
                        : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-stone-700"
                    }`}
                  >
                    {cat === "AI Suggest" && <Sparkles className="w-3 h-3 text-amber-300" />}
                    {cat}
                  </button>
                ),
              )}
            </div>

            {effectCategory === "AI Suggest" ? (
              <div data-testid="effects-ai-suggest-panel" className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-bold text-amber-200 uppercase tracking-wide">
                    Matched to your clip & beat pacing
                  </span>
                  <button
                    type="button"
                    onClick={handleRequestSuggestions}
                    className="px-2 py-0.5 rounded-md border border-amber-300/50 bg-amber-400/10 text-[10px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-2.5 h-2.5" /> Live AI Rank
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {aiEffectRecs.map(({ item: sh, score, reason }) => {
                    const isActive = selectedEffect?.shaderId === sh.id;
                    return (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => {
                          onAddEffect(sh.id);
                          onAutoPlayPreview?.(Math.max(0, currentTimeSec - 0.15));
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-1.5 text-left cursor-pointer transition ${
                          isActive
                            ? "border-amber-300 bg-amber-400/15"
                            : "border-stone-800 bg-[#140e0d] hover:border-amber-300/60"
                        }`}
                      >
                        <div className="w-12 h-10 rounded-lg overflow-hidden shrink-0 border border-stone-800">
                          <LiveEffectPreviewCanvas effectId={sh.id} kind="effect" width={64} height={48} paused={isPlaying} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-extrabold text-white truncate">{sh.name}</span>
                            <span className="text-[9px] font-mono text-amber-300 shrink-0">{score}%</span>
                          </div>
                          <p className="text-[9px] text-stone-400 line-clamp-2 mt-0.5 leading-tight">{reason}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {VELOXCUT_SHADER_CATALOG.filter(
                  (sh) =>
                    effectCategory === "All" ||
                    effectCategory === "Popular" ||
                    sh.category === effectCategory,
                ).map((sh) => {
                  const isCached = offlineIds.has(sh.id);
                  const isActive = selectedEffect?.shaderId === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => {
                        onAddEffect(sh.id);
                        onAutoPlayPreview?.(Math.max(0, currentTimeSec - 0.15));
                      }}
                      className={`relative aspect-[4/3] rounded-xl border overflow-hidden text-left cursor-pointer transition active:scale-95 ${
                        isActive
                          ? "border-amber-300 ring-1 ring-amber-300"
                          : "border-stone-800/80 hover:border-orange-400/70"
                      }`}
                    >
                      <LiveEffectPreviewCanvas effectId={sh.id} kind="effect" paused={isPlaying} />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-1.5 py-1">
                        <span className="block text-[9px] font-bold text-white leading-tight truncate">
                          {sh.name}
                        </span>
                      </div>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => void handleDownloadOffline(e, sh.id, "effect", sh.name, sh)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            void handleDownloadOffline(
                              e as unknown as React.MouseEvent,
                              sh.id,
                              "effect",
                              sh.name,
                              sh,
                            );
                          }
                        }}
                        title={isCached ? "Cached offline (0ms)" : "Download for offline use"}
                        className={`absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center border ${
                          isCached
                            ? "bg-emerald-500/90 border-emerald-200 text-[#050406]"
                            : "bg-black/65 border-white/40 text-white"
                        }`}
                      >
                        {isCached ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Download className="w-2.5 h-2.5" />}
                      </span>
                    </button>
                  );
                })}

                {/* Dynamically synced Backblaze B2 effects (zero APK reinstall) */}
                {getSyncedAssetsByKind("effect")
                  .filter(
                    (synced) =>
                      effectCategory === "All" ||
                      effectCategory === "Popular" ||
                      synced.category === effectCategory,
                  )
                  .map((synced) => {
                    const payload = getCachedAssetPayload<{
                      shaderBase?: EffectSpan["shaderId"];
                      defaults?: Record<string, number>;
                    }>(synced.id);
                    const isCached = offlineIds.has(synced.id);
                    return (
                      <button
                        key={synced.id}
                        type="button"
                        onClick={() => {
                          onAddEffect(payload?.shaderBase || "velocity-impact", payload?.defaults);
                          onAutoPlayPreview?.(Math.max(0, currentTimeSec - 0.15));
                        }}
                        className="relative aspect-[4/3] rounded-xl border border-emerald-400/60 overflow-hidden text-left cursor-pointer active:scale-95"
                      >
                        <LiveEffectPreviewCanvas
                          effectId={payload?.shaderBase || synced.id}
                          kind="effect"
                          paused={isPlaying}
                        />
                        <span className="absolute top-1 left-1 rounded bg-[#050406]/80 border border-emerald-400/60 px-1 py-0.5 text-[7px] font-extrabold text-emerald-300 uppercase leading-none">
                          LIVE
                        </span>
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-1.5 py-1">
                          <span className="block text-[9px] font-bold text-white leading-tight truncate">
                            {synced.name}
                          </span>
                        </div>
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) =>
                            void handleDownloadOffline(e, synced.id, "effect", synced.name, payload ?? {})
                          }
                          className={`absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center border ${
                            isCached
                              ? "bg-emerald-500/90 border-emerald-200 text-[#050406]"
                              : "bg-black/65 border-white/40 text-white"
                          }`}
                        >
                          {isCached ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Download className="w-2.5 h-2.5" />}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}

            {selectedEffect && (
              <div className="rounded-xl border border-stone-800 bg-[#050406]/70 p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-amber-200">
                  {selectedEffect.name} — Parameters
                </p>
                {(
                  VELOXCUT_SHADER_CATALOG.find((s) => s.id === selectedEffect.shaderId)?.params ?? []
                ).map((p) => {
                  const val = selectedEffect.params[p.key] ?? p.defaultValue;
                  return (
                    <div key={p.key} className="flex items-center gap-2">
                      <span className="text-[10px] text-stone-300 w-24 shrink-0 truncate">
                        {p.label}
                      </span>
                      <input
                        type="range"
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        value={val}
                        onChange={(e) =>
                          onUpdateEffectParam(selectedEffect.id, p.key, Number(e.target.value))
                        }
                        className="studio-slider flex-1"
                      />
                      <span className="text-[10px] font-mono text-amber-300 w-10 text-right">
                        {val.toFixed(p.step < 0.01 ? 3 : p.step < 1 ? 2 : 0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAddEffectKeyframe(selectedEffect.id, p.key, val)}
                        className="neon-btn neon-btn-amber w-6 h-6 rounded-md flex items-center justify-center shrink-0"
                        title="Add keyframe for parameter"
                      >
                        <Diamond className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* --- TRANSITIONS SHEET --- */}
        {activeSheet === "transitions" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {["All", "AI Suggest", "Popular", "Zoom", "Motion", "Glitch", "Light", "Impact"].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  data-testid={`transitions-cat-tab-${cat.toLowerCase().replace(/\s+/g, "-")}`}
                  onClick={() => setTrCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer border flex items-center gap-1 ${
                    trCategory === cat
                      ? "border-amber-300 bg-amber-400/20 text-amber-100"
                      : "border-stone-800 bg-[#140e0d] text-stone-300"
                  }`}
                >
                  {cat === "AI Suggest" && <Sparkles className="w-3 h-3 text-amber-300" />}
                  {cat}
                </button>
              ))}
            </div>

            {trCategory === "AI Suggest" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-bold text-amber-200 uppercase tracking-wide">
                    Beat & momentum matched transitions
                  </span>
                  <button
                    type="button"
                    onClick={handleRequestSuggestions}
                    className="px-2 py-0.5 rounded-md border border-amber-300/50 bg-amber-400/10 text-[10px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-2.5 h-2.5" /> Live AI Rank
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {aiTransitionRecs.map(({ item: tr, score, reason }) => {
                    const isActive = selectedClip?.transitionOut?.effectId === tr.effectId;
                    return (
                      <button
                        key={tr.effectId}
                        type="button"
                        onClick={() => {
                          if (!selectedClip) return;
                          setTrDuration(tr.defaultDurationSec);
                          onApplyTransition(
                            selectedClip.id,
                            tr.effectId,
                            tr.name,
                            tr.defaultDurationSec,
                          );
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-1.5 text-left cursor-pointer ${
                          isActive
                            ? "border-amber-300 bg-amber-400/15"
                            : "border-stone-800 bg-[#140e0d] hover:border-amber-300/60"
                        }`}
                      >
                        <div className="w-12 h-10 rounded-lg overflow-hidden shrink-0 border border-stone-800">
                          <LiveEffectPreviewCanvas effectId={tr.effectId} kind="transition" width={64} height={48} paused={isPlaying} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-extrabold text-white truncate">{tr.name}</span>
                            <span className="text-[9px] font-mono text-amber-300">{score}%</span>
                          </div>
                          <p className="text-[9px] text-stone-400 line-clamp-2 mt-0.5 leading-tight">{reason}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {PRO_TRANSITIONS_CATALOG.filter(
                  (t) => trCategory === "All" || t.category === trCategory,
                ).map((tr) => {
                  const isCached = offlineIds.has(tr.effectId);
                  const isActive = selectedClip?.transitionOut?.effectId === tr.effectId;
                  return (
                    <button
                      key={tr.effectId}
                      type="button"
                      onClick={() => {
                        if (!selectedClip) return;
                        setTrDuration(tr.defaultDurationSec);
                        onApplyTransition(
                          selectedClip.id,
                          tr.effectId,
                          tr.name,
                          tr.defaultDurationSec,
                        );
                        const dur = getClipDurationSec(
                          selectedClip.trimStartSec,
                          selectedClip.trimEndSec,
                          selectedClip.speed,
                        );
                        onAutoPlayPreview?.(
                          Math.max(0, selectedClip.timelineStartSec + dur - tr.defaultDurationSec - 0.3),
                        );
                      }}
                      className={`relative aspect-[4/3] rounded-xl border overflow-hidden text-left cursor-pointer active:scale-95 ${
                        isActive ? "border-amber-300 ring-1 ring-amber-300" : "border-stone-800/80"
                      }`}
                    >
                      <LiveEffectPreviewCanvas effectId={tr.effectId} kind="transition" paused={isPlaying} />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-1.5 py-1">
                        <span className="block text-[9px] font-bold text-white leading-tight truncate">
                          {tr.name}
                        </span>
                      </div>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) =>
                          void handleDownloadOffline(e, tr.effectId, "transition", tr.name, tr)
                        }
                        title={isCached ? "Cached offline (0ms)" : "Download for offline use"}
                        className={`absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center border ${
                          isCached
                            ? "bg-emerald-500/90 border-emerald-200 text-[#050406]"
                            : "bg-black/65 border-white/40 text-white"
                        }`}
                      >
                        {isCached ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Download className="w-2.5 h-2.5" />}
                      </span>
                    </button>
                  );
                })}

                {getSyncedAssetsByKind("transition")
                  .filter((t) => trCategory === "All" || t.category === trCategory)
                  .map((syncedTr) => {
                    const p = getCachedAssetPayload<{ durationSec?: number; baseEffectId?: string }>(
                      syncedTr.id,
                    );
                    const dur = p?.durationSec ?? 0.32;
                    const isCached = offlineIds.has(syncedTr.id);
                    return (
                      <button
                        key={syncedTr.id}
                        type="button"
                        onClick={() => {
                          if (!selectedClip) return;
                          setTrDuration(dur);
                          onApplyTransition(
                            selectedClip.id,
                            p?.baseEffectId || syncedTr.id,
                            syncedTr.name,
                            dur,
                          );
                          const clipDur = getClipDurationSec(
                            selectedClip.trimStartSec,
                            selectedClip.trimEndSec,
                            selectedClip.speed,
                          );
                          onAutoPlayPreview?.(
                            Math.max(0, selectedClip.timelineStartSec + clipDur - dur - 0.3),
                          );
                        }}
                        className={`relative aspect-[4/3] rounded-xl border overflow-hidden text-left cursor-pointer active:scale-95 ${
                          selectedClip?.transitionOut?.effectId === (p?.baseEffectId || syncedTr.id)
                            ? "border-emerald-400 ring-1 ring-emerald-400"
                            : "border-emerald-400/60"
                        }`}
                      >
                        <LiveEffectPreviewCanvas
                          effectId={p?.baseEffectId || syncedTr.id}
                          kind="transition"
                          paused={isPlaying}
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-1.5 py-1">
                          <span className="block text-[9px] font-bold text-emerald-200 leading-tight truncate">
                            {syncedTr.name}
                          </span>
                        </div>
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) =>
                            void handleDownloadOffline(e, syncedTr.id, "transition", syncedTr.name, p ?? {})
                          }
                          className={`absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center border ${
                            isCached
                              ? "bg-emerald-500/90 border-emerald-200 text-[#050406]"
                              : "bg-black/65 border-white/40 text-white"
                          }`}
                        >
                          {isCached ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : <Download className="w-2.5 h-2.5" />}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}

            <div className="flex items-center gap-3 px-1">
              <span className="text-[11px] text-stone-300 w-16 shrink-0">Duration</span>
              <input
                type="range"
                min={0.12}
                max={1.2}
                step={0.02}
                value={trDuration}
                onChange={(e) => {
                  const d = Number(e.target.value);
                  setTrDuration(d);
                  if (selectedClip?.transitionOut) {
                    onApplyTransition(
                      selectedClip.id,
                      selectedClip.transitionOut.effectId,
                      selectedClip.transitionOut.name,
                      d,
                    );
                  }
                }}
                className="studio-slider flex-1"
              />
              <span className="text-xs font-mono text-amber-300 w-10 text-right">
                {trDuration.toFixed(2)}s
              </span>
              {onApplyTransitionToAll && (
                <button
                  type="button"
                  data-testid="apply-transition-all-btn"
                  onClick={() => {
                    const active = selectedClip?.transitionOut;
                    onApplyTransitionToAll(
                      active?.effectId || "tr_cross_dissolve",
                      active?.name || "Dissolve",
                      trDuration,
                    );
                  }}
                  className="neon-btn neon-btn-amber px-2.5 py-1 text-[10px] rounded-lg shrink-0"
                >
                  Apply to All
                </button>
              )}
            </div>
          </div>
        )}

        {/* --- FILTERS / LUT SHEET (CapCut-style Span Track + Intensity Slider + AI Suggest Tab) --- */}
        {activeSheet === "filters" && (() => {
          const activeFilterSpan =
            selectedAdjustment?.kind === "filter"
              ? selectedAdjustment
              : blueprint.adjustmentTrack.find(
                  (a) =>
                    a.kind === "filter" &&
                    currentTimeSec >= a.startSec &&
                    currentTimeSec <= a.endSec,
                ) ?? null;
          const activeLutId =
            activeFilterSpan?.adjustments.lutId ??
            selectedClip?.adjustments.lutId ??
            "lut_none";
          const activeIntensity =
            activeFilterSpan?.adjustments.lutIntensity ??
            selectedClip?.adjustments.lutIntensity ??
            1;
          const applyLut = (lutId: string, lutName: string, intensity = activeIntensity) => {
            if (onUpsertFilterSpan) {
              onUpsertFilterSpan(lutId, lutName, intensity);
            } else if (selectedClip) {
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                adjustments: { ...c.adjustments, lutId, lutIntensity: intensity },
              }));
            }
          };
          const activeLutMeta = LUT_LOOKS_CATALOG.find((l) => l.id === activeLutId);
          const displayedLuts =
            lutCategory === "AI Suggest"
              ? aiFilterRecs
              : LUT_LOOKS_CATALOG.filter((l) => lutCategory === "All" || l.category === lutCategory);
          return (
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 px-1">
                <span className="text-[10px] font-bold text-stone-300 w-14 shrink-0">
                  Intensity
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={activeIntensity}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    if (activeLutId && activeLutId !== "lut_none") {
                      applyLut(activeLutId, activeLutMeta?.name ?? activeFilterSpan?.name ?? "Filter", nextVal);
                    } else if (onUpsertFilterSpan) {
                      onUpsertFilterSpan("lut_cinema_gold", "Cinema Gold", nextVal);
                    } else if (selectedClip) {
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        adjustments: { ...c.adjustments, lutIntensity: nextVal },
                      }));
                    }
                  }}
                  className="studio-slider flex-1"
                />
                <span className="text-[10px] font-mono text-amber-300 w-9 text-right">
                  {Math.round(activeIntensity * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {["All", "AI Suggest", "Popular", "Phonk", "Cinema", "Anime", "Retro", "Clean"].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`filters-cat-tab-${cat.toLowerCase().replace(/\s+/g, "-")}`}
                    onClick={() => setLutCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer border flex items-center gap-1 ${
                      lutCategory === cat
                        ? "border-amber-300 bg-amber-400/20 text-amber-100"
                        : "border-stone-800 bg-[#140e0d] text-stone-300"
                    }`}
                  >
                    {cat === "AI Suggest" && <Sparkles className="w-3 h-3 text-amber-300" />}
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {displayedLuts.map((lut) => {
                  const isCached = offlineIds.has(lut.id);
                  return (
                    <button
                      key={lut.id}
                      type="button"
                      onClick={() => applyLut(lut.id, lut.name, activeIntensity)}
                      className={`relative shrink-0 w-16 h-16 rounded-xl border overflow-hidden flex flex-col cursor-pointer ${
                        activeLutId === lut.id
                          ? "border-amber-300 ring-1 ring-amber-300"
                          : "border-stone-800"
                      }`}
                    >
                      <div className="flex-1 w-full" style={{ background: lut.swatch }} />
                      <span className="text-[8px] font-bold text-stone-200 bg-[#050406] px-1 py-0.5 truncate w-full text-center">
                        {lut.name}
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) =>
                          void handleDownloadOffline(e, lut.id, "lut", lut.name, lut)
                        }
                        className={`absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center border ${
                          isCached
                            ? "bg-emerald-500/90 border-emerald-200 text-[#050406]"
                            : "bg-black/65 border-white/40 text-white"
                        }`}
                      >
                        {isCached ? <Check className="w-2 h-2 stroke-[3]" /> : <Download className="w-2 h-2" />}
                      </span>
                    </button>
                  );
                })}

                {getSyncedAssetsByKind("lut").map((syncedLut) => {
                  const p = getCachedAssetPayload<{ swatch?: string }>(syncedLut.id);
                  return (
                    <button
                      key={syncedLut.id}
                      type="button"
                      onClick={() => applyLut("lut_phonk_dark_teal", syncedLut.name, activeIntensity)}
                      className="shrink-0 w-16 h-16 rounded-xl border border-emerald-400/60 overflow-hidden flex flex-col cursor-pointer"
                    >
                      <div
                        className="flex-1 w-full"
                        style={{ background: p?.swatch || "linear-gradient(135deg,#cf954c,#0f172a)" }}
                      />
                      <span className="text-[8px] font-bold text-emerald-200 bg-[#050406] px-1 py-0.5 truncate w-full text-center">
                        {syncedLut.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* --- ADJUST / COLOR GRADING (CapCut-style Span Track + Floating Slider + Custom LUTs Tab) --- */}
        {activeSheet === "adjust" && (() => {
          const activeAdjustSpan =
            selectedAdjustment?.kind !== "filter" && selectedAdjustment
              ? selectedAdjustment
              : blueprint.adjustmentTrack.find(
                  (a) =>
                    a.kind !== "filter" &&
                    currentTimeSec >= a.startSec &&
                    currentTimeSec <= a.endSec,
                ) ?? null;
          const currentAdj: ColorAdjustments =
            activeAdjustSpan?.adjustments ??
            selectedClip?.adjustments ??
            DEFAULT_COLOR_ADJUSTMENTS;
          const applyAdjPatch = (patch: Partial<ColorAdjustments>, label?: string) => {
            if (onUpsertAdjustSpan) {
              onUpsertAdjustSpan(patch, label);
            } else if (selectedClip) {
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                adjustments: { ...c.adjustments, ...patch },
              }));
            }
          };
          return (
            <div className="space-y-2">
              {/* Compact Tab Bar: Adjust | Custom LUTs | HSL | AI Suggest | Reset */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: "adjust", label: "Adjust" },
                    { id: "luts", label: "Custom LUTs" },
                    { id: "hsl", label: "HSL" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAdjustTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border shrink-0 cursor-pointer ${
                      adjustTab === t.id
                        ? "border-amber-300 bg-amber-400/20 text-amber-100"
                        : "border-stone-800 bg-[#140e0d] text-stone-400"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleRequestSuggestions}
                  className="vx-pinned-ai-card shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold text-white cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-amber-300" /> AI
                </button>
                {onApplyColorToAll && (
                  <button
                    type="button"
                    data-testid="apply-color-all-btn"
                    onClick={() => onApplyColorToAll(currentAdj)}
                    className="neon-btn neon-btn-amber shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold"
                  >
                    Apply All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => applyAdjPatch({ ...DEFAULT_COLOR_ADJUSTMENTS, lutId: currentAdj.lutId }, "Color Adjust")}
                  className="neon-btn neon-btn-slate shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px]"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>

              {adjustTab === "luts" ? (
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {LUT_LOOKS_CATALOG.map((lut) => (
                    <button
                      key={lut.id}
                      type="button"
                      onClick={() => {
                        if (onUpsertFilterSpan) {
                          onUpsertFilterSpan(lut.id, lut.name, currentAdj.lutIntensity ?? 1);
                        } else {
                          applyAdjPatch({ lutId: lut.id }, lut.name);
                        }
                      }}
                      className={`shrink-0 w-16 h-14 rounded-xl border overflow-hidden flex flex-col cursor-pointer ${
                        currentAdj.lutId === lut.id
                          ? "border-amber-300 ring-1 ring-amber-300"
                          : "border-stone-800"
                      }`}
                    >
                      <div className="flex-1 w-full" style={{ background: lut.swatch }} />
                      <span className="text-[8px] font-bold text-stone-200 bg-[#050406] px-1 py-0.5 truncate w-full text-center">
                        {lut.name}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  {/* Floating Slim Slider for Currently Active Parameter (keeps ~70% preview clear!) */}
                  {(() => {
                    const activeDef =
                      ADJUST_SLIDERS.find((s) => s.key === activeAdjustKey) ?? ADJUST_SLIDERS[0];
                    const val = currentAdj[activeDef.key];
                    return (
                      <div className="flex items-center gap-2.5 rounded-xl bg-[#050406]/90 border border-stone-800/80 px-2.5 py-1.5">
                        <span className="text-[10px] font-bold text-amber-200 w-20 shrink-0 truncate">
                          {activeDef.label}
                        </span>
                        <input
                          type="range"
                          min={activeDef.min}
                          max={activeDef.max}
                          step={activeDef.step}
                          value={val}
                          onChange={(e) =>
                            applyAdjPatch(
                              { [activeDef.key]: Number(e.target.value) },
                              activeDef.label,
                            )
                          }
                          className="studio-slider flex-1"
                        />
                        <span className="text-[10px] font-mono text-amber-300 w-10 text-right">
                          {val.toFixed(2)}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Single Horizontal Row of Adjust / HSL Tools */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {(adjustTab === "hsl"
                      ? ADJUST_SLIDERS.filter((s) =>
                          ["saturation", "temperature", "tint", "highlights", "shadows"].includes(
                            s.key,
                          ),
                        )
                      : ADJUST_SLIDERS
                    ).map((s) => {
                      const isSelected = activeAdjustKey === s.key;
                      const val = currentAdj[s.key];
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => setActiveAdjustKey(s.key)}
                          className={`shrink-0 min-w-[68px] px-2.5 py-1.5 rounded-xl border text-center cursor-pointer transition ${
                            isSelected
                              ? "border-amber-300 bg-amber-400/22 text-amber-100"
                              : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-stone-700"
                          }`}
                        >
                          <span className="block text-[10px] font-bold whitespace-nowrap">
                            {s.label}
                          </span>
                          <span className="block text-[9px] font-mono text-amber-300/85">
                            {val.toFixed(1)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* --- CUBIC-BEZIER GRAPH SHEET (Horizontal Category Tabs incl. AI Suggest) --- */}
        {activeSheet === "graphs" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(["All", "AI Suggest", "Smooth", "Punchy"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  data-testid={`graphs-cat-tab-${tab.toLowerCase().replace(/\s+/g, "-")}`}
                  onClick={() => setGraphCategory(tab)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer border flex items-center gap-1 ${
                    graphCategory === tab
                      ? "border-amber-300 bg-amber-400/20 text-amber-100"
                      : "border-stone-800 bg-[#140e0d] text-stone-300"
                  }`}
                >
                  {tab === "AI Suggest" && <Sparkles className="w-3 h-3 text-amber-300" />}
                  {tab}
                </button>
              ))}
            </div>

            <div className="flex gap-3 items-start">
              <BezierGraphEditor
                bezier={customBezier}
                onChange={(next) => {
                  setCustomBezier(next);
                  onApplyGraphCurve("custom", next);
                }}
              />
              <div className="flex-1 space-y-1.5">
                {graphCategory === "AI Suggest" ? (
                  <div data-testid="graphs-ai-suggest-list" className="space-y-1.5">
                    {aiGraphRecs.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setCustomBezier(EASING_PRESETS[g.id]);
                          onApplyGraphCurve(g.id, EASING_PRESETS[g.id]);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-left cursor-pointer ${
                          activeSegmentEasing === g.id
                            ? "border-amber-300 bg-amber-400/20 text-amber-100"
                            : "border-stone-800 bg-[#140e0d] text-stone-200 hover:border-amber-300/60"
                        }`}
                      >
                        <p className="text-[10px] font-extrabold text-amber-200">{g.label}</p>
                        <p className="text-[9px] text-stone-400 line-clamp-1">{g.reason}</p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(EASING_PRESETS) as Array<Exclude<EasingPresetId, "custom">>)
                      .filter((id) => {
                        if (graphCategory === "Smooth") return /ease|out-expo|smooth/.test(id);
                        if (graphCategory === "Punchy") return /snap|bounce|spring|in/.test(id);
                        return true;
                      })
                      .map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setCustomBezier(EASING_PRESETS[id]);
                            onApplyGraphCurve(id, EASING_PRESETS[id]);
                          }}
                          className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold capitalize cursor-pointer ${
                            activeSegmentEasing === id
                              ? "border-amber-400 bg-amber-500/22 text-amber-200"
                              : "border-stone-800/80 bg-[#140e0d] border-stone-700"
                          }`}
                        >
                          {id.replace(/-/g, " ")}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>
            <p className="text-[10px] text-stone-300 font-mono">
              cubic-bezier({customBezier.x1}, {customBezier.y1}, {customBezier.x2}, {customBezier.y2})
            </p>
          </div>
        )}

        {/* --- SPEED & CURVE SHEET (Module 3 Interactive Engine) --- */}
        {activeSheet === "speed" && selectedClip && (
          <SpeedPanel clip={selectedClip} blueprint={blueprint} onUpdateClip={onUpdateClip} />
        )}

        {/* --- MASK SHAPE SHEET --- */}
        {activeSheet === "mask" && selectedClip && (
          <div className="space-y-2.5">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {MASK_SHAPES.map((shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      mask: { ...c.mask, shape },
                    }))
                  }
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold capitalize shrink-0 cursor-pointer ${
                    selectedClip.mask.shape === shape
                      ? "border-amber-300 bg-amber-400/20 text-amber-100"
                      : "border-stone-800 bg-[#140e0d] border-stone-700"
                  }`}
                >
                  {shape}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-stone-300 w-12">Scale</span>
                <input
                  type="range"
                  min={0.15}
                  max={1.6}
                  step={0.05}
                  value={selectedClip.mask.scale}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      mask: { ...c.mask, scale: Number(e.target.value) },
                    }))
                  }
                  className="studio-slider flex-1"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-stone-300 w-12">Y Pos</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.02}
                  value={selectedClip.mask.centerY}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      mask: { ...c.mask, centerY: Number(e.target.value) },
                    }))
                  }
                  className="studio-slider flex-1"
                />
              </div>
            </div>
          </div>
        )}

        {/* --- CHROMA KEY SHEET --- */}
        {activeSheet === "chroma" && selectedClip && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedClip.chromaKey.enabled}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      chromaKey: { ...c.chromaKey, enabled: e.target.checked },
                    }))
                  }
                  className="accent-emerald-400"
                />
                Enable Chroma Key
              </label>
              <input
                type="color"
                value={selectedClip.chromaKey.hexColor}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    chromaKey: { ...c.chromaKey, hexColor: e.target.value },
                  }))
                }
                className="w-8 h-7 rounded bg-transparent border border-stone-800 cursor-pointer"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-stone-300 w-20">Intensity</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={selectedClip.chromaKey.intensity}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    chromaKey: { ...c.chromaKey, intensity: Number(e.target.value) },
                  }))
                }
                className="studio-slider studio-slider-emerald flex-1"
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-stone-300 w-20">Spill Fix</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={selectedClip.chromaKey.spillSuppress}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    chromaKey: { ...c.chromaKey, spillSuppress: Number(e.target.value) },
                  }))
                }
                className="studio-slider studio-slider-emerald flex-1"
              />
            </div>
          </div>
        )}

        {/* --- ANIMATION SHEET (Exact CapCut In / Out / Combo / AI Suggest Tabs + Duration Slider) --- */}
        {activeSheet === "animation" && selectedClip && (() => {
          const clipDur = getClipDurationSec(
            selectedClip.trimStartSec,
            selectedClip.trimEndSec,
            selectedClip.speed,
          );
          const maxAnimDur = Math.max(0.4, Math.min(3.0, Number(clipDur.toFixed(1))));
          const activeDur =
            animTab === "in"
              ? selectedClip.animInDurationSec ?? 0.5
              : animTab === "out"
                ? selectedClip.animOutDurationSec ?? 0.5
                : selectedClip.animComboDurationSec ?? Math.min(1.8, clipDur);
          const renderAnimCard = (
            label: string,
            active: boolean,
            accentClass: string,
            onPick: () => void,
            isLive?: boolean,
          ) => (
            <button
              key={label}
              type="button"
              onClick={onPick}
              className={`relative aspect-[4/3] rounded-xl border overflow-hidden text-left cursor-pointer transition active:scale-95 ${
                active ? accentClass : "border-stone-800/80 hover:border-amber-300/60"
              }`}
            >
              <LiveEffectPreviewCanvas effectId={label} kind="animation" width={96} height={72} paused={isPlaying} />
              {isLive && (
                <span className="absolute top-1 left-1 rounded bg-[#050406]/80 border border-emerald-400/60 px-1 py-0.5 text-[7px] font-extrabold text-emerald-300 uppercase leading-none">
                  LIVE
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-1.5 py-1">
                <span className="block text-[9px] font-bold text-white leading-tight truncate">
                  {label}
                </span>
              </div>
            </button>
          );
          return (
            <div className="space-y-3">
              {/* CapCut Exact Horizontal Tabs: In | Out | Combo | AI Suggest */}
              <div className="flex items-center gap-1.5 border-b border-stone-800/80 pb-2">
                {(
                  [
                    { id: "in", label: "In" },
                    { id: "out", label: "Out" },
                    { id: "combo", label: "Combo" },
                    { id: "ai", label: "AI Suggest" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`anim-tab-${t.id}`}
                    onClick={() => setAnimTab(t.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer border flex items-center gap-1 ${
                      animTab === t.id
                        ? "border-amber-300 bg-amber-400/20 text-amber-100"
                        : "border-transparent text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {t.id === "ai" && <Sparkles className="w-3 h-3 text-amber-300" />}
                    {t.label}
                  </button>
                ))}
              </div>

              {animTab === "in" && (
                <div className="grid grid-cols-4 gap-2">
                  {ANIM_IN.map((a) =>
                    renderAnimCard(
                      a,
                      (selectedClip.animationIn || "None") === a,
                      "border-amber-300 ring-1 ring-amber-300",
                      () => {
                        onUpdateClip(selectedClip.id, (c) => ({ ...c, animationIn: a }));
                        if (a !== "None") {
                          onAutoPlayPreview?.(selectedClip.timelineStartSec);
                        }
                      },
                    ),
                  )}
                </div>
              )}

              {animTab === "out" && (
                <div className="grid grid-cols-4 gap-2">
                  {ANIM_OUT.map((a) =>
                    renderAnimCard(
                      a,
                      (selectedClip.animationOut || "None") === a,
                      "border-orange-400 ring-1 ring-orange-400",
                      () => {
                        onUpdateClip(selectedClip.id, (c) => ({ ...c, animationOut: a }));
                        if (a !== "None") {
                          onAutoPlayPreview?.(
                            Math.max(
                              selectedClip.timelineStartSec,
                              selectedClip.timelineStartSec + clipDur - 0.9,
                            ),
                          );
                        }
                      },
                    ),
                  )}
                </div>
              )}

              {animTab === "combo" && (
                <div className="grid grid-cols-4 gap-2">
                  {ANIM_COMBO.map((a) =>
                    renderAnimCard(
                      a,
                      (selectedClip.animationCombo || "None") === a,
                      "border-amber-400 ring-1 ring-amber-400",
                      () => {
                        onUpdateClip(selectedClip.id, (c) => ({ ...c, animationCombo: a }));
                        if (a !== "None") {
                          onAutoPlayPreview?.(selectedClip.timelineStartSec);
                        }
                      },
                    ),
                  )}
                  {getSyncedAssetsByKind("clip-animation").map((syncedAnim) =>
                    renderAnimCard(
                      syncedAnim.name,
                      (selectedClip.animationCombo || "None") === syncedAnim.name,
                      "border-emerald-400 ring-1 ring-emerald-400",
                      () => {
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          animationCombo: syncedAnim.name,
                        }));
                        onAutoPlayPreview?.(selectedClip.timelineStartSec);
                      },
                      true,
                    ),
                  )}
                </div>
              )}

              {animTab === "ai" && (
                <div data-testid="anim-ai-suggest-list" className="grid grid-cols-2 gap-2">
                  {aiAnimRecs.map((rec) => {
                    const isApplied =
                      (rec.tab === "in" && selectedClip.animationIn === rec.name) ||
                      (rec.tab === "out" && selectedClip.animationOut === rec.name) ||
                      (rec.tab === "combo" && selectedClip.animationCombo === rec.name);
                    return (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => {
                          onUpdateClip(selectedClip.id, (c) =>
                            rec.tab === "in"
                              ? { ...c, animationIn: rec.name }
                              : rec.tab === "out"
                                ? { ...c, animationOut: rec.name }
                                : { ...c, animationCombo: rec.name },
                          );
                          onAutoPlayPreview?.(selectedClip.timelineStartSec);
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-1.5 text-left cursor-pointer ${
                          isApplied
                            ? "border-amber-300 bg-amber-400/15"
                            : "border-stone-800 bg-[#140e0d] hover:border-amber-300/60"
                        }`}
                      >
                        <div className="w-12 h-10 rounded-lg overflow-hidden shrink-0 border border-stone-800">
                          <LiveEffectPreviewCanvas effectId={rec.name} kind="animation" width={64} height={48} paused={isPlaying} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-extrabold text-white truncate">{rec.name}</span>
                            <span className="text-[8px] font-bold uppercase text-amber-300 shrink-0">{rec.tab}</span>
                          </div>
                          <p className="text-[9px] text-stone-400 line-clamp-2 mt-0.5 leading-tight">{rec.reason}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* CapCut Bottom Duration Slider (0.1s – 3.0s) */}
              {animTab !== "ai" && (
                <div className="flex items-center gap-2.5 rounded-xl bg-[#050406] border border-stone-800 px-3 py-2">
                  <span className="text-[10px] font-bold text-stone-300 w-14 shrink-0">Duration</span>
                  <input
                    type="range"
                    data-testid="anim-duration-slider"
                    min={0.1}
                    max={maxAnimDur}
                    step={0.1}
                    value={Math.min(maxAnimDur, activeDur)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onUpdateClip(selectedClip.id, (c) =>
                        animTab === "in"
                          ? { ...c, animInDurationSec: v }
                          : animTab === "out"
                            ? { ...c, animOutDurationSec: v }
                            : { ...c, animComboDurationSec: v },
                      );
                    }}
                    className="studio-slider studio-slider-amber flex-1"
                  />
                  <span className="text-[11px] font-mono text-amber-300 w-10 text-right tabular-nums">
                    {Math.min(maxAnimDur, activeDur).toFixed(1)}s
                  </span>
                </div>
              )}
            </div>
          );
        })()}

        {/* --- VOLUME SHEET --- */}
        {activeSheet === "volume" && selectedClip && (
          <div className="flex items-center gap-3 py-3">
            <Volume2 className="w-4 h-4 text-emerald-300" />
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={selectedClip.muted ? 0 : selectedClip.volume}
              onChange={(e) =>
                onUpdateClip(selectedClip.id, (c) => ({
                  ...c,
                  volume: Number(e.target.value),
                  muted: Number(e.target.value) === 0,
                }))
              }
              className="studio-slider studio-slider-emerald flex-1"
            />
            <span className="text-xs font-mono text-emerald-300 w-12 text-right">
              {Math.round((selectedClip.muted ? 0 : selectedClip.volume) * 100)}%
            </span>
          </div>
        )}

        {/* --- OPACITY SHEET --- */}
        {activeSheet === "opacity" && selectedClip && (() => {
          const localT = Math.max(0, currentTimeSec - selectedClip.timelineStartSec);
          const liveOpacity = evaluateKeyframes(
            selectedClip.keyframes.opacity,
            localT,
            selectedClip.opacity,
          );
          return (
            <div className="flex items-center gap-3 py-3">
              <span className="text-xs text-stone-300 w-16">Opacity</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.02}
                value={liveOpacity}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (onUpdateClipTransform) {
                    onUpdateClipTransform(selectedClip.id, { opacity: val });
                  } else {
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, opacity: val }));
                  }
                }}
                className="studio-slider flex-1"
              />
              <span className="text-xs font-mono text-amber-300 w-12 text-right">
                {Math.round(liveOpacity * 100)}%
              </span>
            </div>
          );
        })()}

        {/* --- BLEND MODE SHEET --- */}
        {activeSheet === "blend" && selectedClip && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar py-2">
            {BLEND_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateClip(selectedClip.id, (c) => ({ ...c, blendMode: mode }))}
                className={`px-3 py-2 rounded-xl border text-xs font-bold capitalize shrink-0 cursor-pointer ${
                  selectedClip.blendMode === mode
                    ? "border-amber-300 bg-amber-400/20 text-amber-100"
                    : "border-stone-800 bg-[#140e0d] border-stone-700"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        )}

        {/* --- TRANSFORM SHEET (Live Keyframe-Aware Scale, Rotate, Flip X/Y, Reset) --- */}
        {activeSheet === "transform" && selectedClip && (() => {
          const localT = Math.max(0, currentTimeSec - selectedClip.timelineStartSec);
          const liveScale = evaluateKeyframes(
            selectedClip.keyframes.scale,
            localT,
            selectedClip.transform.scale,
          );
          const liveRot = evaluateKeyframes(
            selectedClip.keyframes.rotationDeg,
            localT,
            selectedClip.transform.rotationDeg,
          );
          const applyTransformPatch = (patch: {
            x?: number;
            y?: number;
            scale?: number;
            rotationDeg?: number;
            flipX?: boolean;
            flipY?: boolean;
          }) => {
            if (onUpdateClipTransform) {
              onUpdateClipTransform(selectedClip.id, patch);
            } else {
              onUpdateClip(selectedClip.id, (c) => ({
                ...c,
                transform: { ...c.transform, ...patch },
              }));
            }
          };
          return (
            <div className="space-y-3" data-testid="transform-sheet">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] text-stone-300 w-12">Scale</span>
                <input
                  type="range"
                  data-testid="transform-scale-slider"
                  min={0.1}
                  max={5.0}
                  step={0.05}
                  value={Math.max(0.1, Math.min(5.0, liveScale))}
                  onChange={(e) => applyTransformPatch({ scale: Number(e.target.value) })}
                  className="studio-slider flex-1"
                />
                <span
                  data-testid="transform-scale-value"
                  className="text-[11px] font-mono text-amber-300 w-12 text-right tabular-nums"
                >
                  {Math.round(liveScale * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] text-stone-300 w-12">Rotate</span>
                <input
                  type="range"
                  data-testid="transform-rotate-slider"
                  min={-180}
                  max={180}
                  step={1}
                  value={Math.max(-180, Math.min(180, liveRot))}
                  onChange={(e) => applyTransformPatch({ rotationDeg: Number(e.target.value) })}
                  className="studio-slider flex-1"
                />
                <span
                  data-testid="transform-rotate-value"
                  className="text-[11px] font-mono text-amber-300 w-12 text-right tabular-nums"
                >
                  {Math.round(liveRot)}°
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  data-testid="transform-flip-x"
                  onClick={() => applyTransformPatch({ flipX: !selectedClip.transform.flipX })}
                  className={`neon-btn flex-1 py-1.5 text-xs ${
                    selectedClip.transform.flipX ? "neon-btn-cyan" : "neon-btn-slate"
                  }`}
                >
                  Flip X
                </button>
                <button
                  type="button"
                  data-testid="transform-flip-y"
                  onClick={() => applyTransformPatch({ flipY: !selectedClip.transform.flipY })}
                  className={`neon-btn flex-1 py-1.5 text-xs ${
                    selectedClip.transform.flipY ? "neon-btn-cyan" : "neon-btn-slate"
                  }`}
                >
                  Flip Y
                </button>
                <button
                  type="button"
                  data-testid="transform-reset"
                  onClick={() =>
                    applyTransformPatch({
                      x: 0,
                      y: 0,
                      scale: 1,
                      rotationDeg: 0,
                      flipX: false,
                      flipY: false,
                    })
                  }
                  className="neon-btn neon-btn-slate px-3 py-1.5 text-xs"
                >
                  Reset
                </button>
              </div>
            </div>
          );
        })()}

        {/* --- AUDIO & BUILT-IN SFX PACK SHEET --- */}
        {activeSheet === "audio" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAudioTab("sfx")}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  audioTab === "sfx"
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                    : "border-stone-800 bg-[#140e0d] border-stone-700"
                }`}
              >
                Built-in SFX Pack
              </button>
              <button
                type="button"
                onClick={() => setAudioTab("beats")}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  audioTab === "beats"
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : "border-stone-800 bg-[#140e0d] border-stone-700"
                }`}
              >
                Beat Auto-Detect
              </button>
            </div>

            {audioTab === "sfx" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BUILTIN_SFX_PACK.map((sfx) => (
                  <div
                    key={sfx.id}
                    className="rounded-xl border border-emerald-500/35 bg-[#140e0d] p-2 flex flex-col gap-1.5"
                  >
                    <span className="text-[11px] font-bold text-white truncate">{sfx.name}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => playSynthSfx(sfx.id)}
                        className="neon-btn neon-btn-slate px-2 py-1 text-[10px] rounded-md"
                      >
                        Play
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAddSfx(
                            sfx.id as BuiltinSfxId,
                            sfx.name,
                            Math.max(0.8, sfx.durationMs / 1000),
                          )
                        }
                        className="neon-btn neon-btn-emerald flex-1 py-1 text-[10px] rounded-md"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-center justify-between gap-3">
                <p className="text-xs text-amber-100">
                  Place beat-grid dots across your audio track at 128 BPM to snap cuts & FX.
                </p>
                <button
                  type="button"
                  onClick={onAutoDetectBeats}
                  className="neon-btn neon-btn-amber shrink-0 px-3 py-1.5 text-xs"
                >
                  Auto-Detect
                </button>
              </div>
            )}
          </div>
        )}

        {/* --- TEXT & BLENDER 3D TITLES SHEET (COMPLETE CAPCUT TEXT ENGINE) --- */}
        {activeSheet === "text" && (
          <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-0.5">
            {/* Quick Layer Type + Live Content Editor */}
            <div className="flex items-center gap-1.5">
              {(["3d", "2d", "captions"] as const).map((tab) => {
                const presetKind = tab === "captions" ? "caption" : tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    data-testid={`text-mode-tab-${tab}`}
                    onClick={() => {
                      setTextTab(tab);
                      if (selectedText) {
                        const preset = buildTextModePresetPatch(presetKind);
                        onUpdateText(selectedText.id, (t) => ({
                          ...t,
                          ...preset,
                        }));
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[9px] font-bold border uppercase cursor-pointer whitespace-nowrap ${
                      textTab === tab
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-stone-800 bg-[#140e0d] text-stone-400"
                    }`}
                  >
                    {tab === "3d" ? "3D Title" : tab === "2d" ? "2D Text" : "Caption"}
                  </button>
                );
              })}
              <button
                type="button"
                data-testid="add-text-layer-btn"
                onClick={() => {
                  const presetKind = textTab === "captions" ? "caption" : textTab;
                  const preset = buildTextModePresetPatch(presetKind);
                  onAddText(
                    preset.mode ?? "2d-caption",
                    draftText.trim() ||
                      (textTab === "captions"
                        ? "DROP IN 3 2 1"
                        : textTab === "3d"
                          ? "VELOX DROP"
                          : "Clean Title"),
                    preset.colorHex ?? draftTextColor,
                    presetKind === "3d" ? draftDepthMask : false,
                    preset,
                  );
                }}
                className="neon-btn neon-btn-amber px-2.5 py-1 text-[10px] ml-auto shrink-0"
              >
                + Place New
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="text-content-input"
                value={selectedText ? selectedText.content : draftText}
                onChange={(e) => {
                  const val = e.target.value;
                  if (selectedText) {
                    onUpdateText(selectedText.id, (t) => ({ ...t, content: val }));
                  } else {
                    setDraftText(val);
                  }
                }}
                placeholder="Type overlay title..."
                className="flex-1 rounded-xl border border-stone-800 bg-[#050406] px-3 py-1.5 text-xs text-white focus:border-amber-300 outline-none"
              />
              {selectedText && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateText(selectedText.id, (t) => ({
                      ...t,
                      mode: t.mode === "2d-caption" ? "blender-3d-neon" : "2d-caption",
                    }))
                  }
                  className={`px-2 py-1.5 rounded-lg border text-[9px] font-extrabold uppercase shrink-0 cursor-pointer ${
                    selectedText.mode !== "2d-caption"
                      ? "border-amber-300 bg-amber-400/20 text-amber-100"
                      : "border-stone-800 bg-[#140e0d] text-stone-400"
                  }`}
                >
                  {selectedText.mode !== "2d-caption" ? "3D ON" : "2D"}
                </button>
              )}
            </div>

            {/* CapCut Font | Style | Effects (ART) | Bubble | Animation Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: "font", label: "Fonts" },
                  { id: "style", label: "Styles" },
                  { id: "effects", label: "Effects" },
                  { id: "bubble", label: "Bubble" },
                  { id: "animation", label: "Anim" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`text-tab-${tab.id}`}
                  onClick={() => setTextEditorTab(tab.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl border text-[10px] font-extrabold uppercase tracking-wide cursor-pointer ${
                    textEditorTab === tab.id
                      ? "border-amber-300 bg-amber-400/20 text-amber-100"
                      : "border-stone-800 bg-[#140e0d] text-stone-400"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <input
                ref={customFontInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = async () => {
                    const name = f.name.replace(/\.[^.]+$/, "").slice(0, 22);
                    const family = `Custom_${name.replace(/[^a-zA-Z0-9]/g, "")}_${Date.now()}`;
                    const entry: CustomFontEntry = {
                      id: family,
                      name,
                      family,
                      dataUrl: String(reader.result || ""),
                      isBrand: brandFontsOnly,
                      language: "All",
                      addedAtIso: new Date().toISOString(),
                    };
                    await registerCustomFontFace(entry);
                    const next = await saveCustomFontToDb(entry);
                    setCustomFonts(next);
                    setDraftTextFont(family);
                    if (selectedText) {
                      onUpdateText(selectedText.id, (t) => ({ ...t, fontFamily: family }));
                    }
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </div>

            {/* ART EFFECTS TAB (Module 7 + Horizontal AI Suggest Tab) */}
            {textEditorTab === "effects" && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "ai", label: "AI Suggest" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-testid={`text-effects-tab-${t.id}`}
                      onClick={() => setTextEffectsTab(t.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                        textEffectsTab === t.id
                          ? "border-amber-300 bg-amber-400/20 text-amber-100"
                          : "border-stone-800 bg-[#140e0d] text-stone-300"
                      }`}
                    >
                      {t.id === "ai" && <Sparkles className="w-3 h-3 text-amber-300" />}
                      {t.label}
                    </button>
                  ))}
                </div>

                {textEffectsTab === "ai" ? (
                  <div data-testid="text-effects-ai-list" className="grid grid-cols-2 gap-2">
                    {aiTextEffectRecs.map((fx) => (
                      <button
                        key={fx.name}
                        type="button"
                        onClick={() => {
                          if (selectedText) {
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              colorHex: fx.color,
                              strokeColor: fx.stroke,
                              strokeWidth: fx.strokeW,
                              glowStrength: fx.glow,
                              shadowColor: fx.shadow,
                              shadowBlur: 12,
                            }));
                          }
                        }}
                        className="p-2 rounded-xl border border-amber-300/45 bg-[#140e0d] hover:border-amber-300 text-left cursor-pointer flex items-center gap-2"
                      >
                        <span
                          className="w-10 h-8 rounded-lg bg-[#050406] border border-stone-800 flex items-center justify-center text-xs font-black shrink-0"
                          style={{ color: fx.color, WebkitTextStroke: `1px ${fx.stroke}` }}
                        >
                          ART
                        </span>
                        <div className="min-w-0">
                          <span className="block text-[10px] font-extrabold text-amber-200 truncate">
                            {fx.name}
                          </span>
                          <span className="block text-[9px] text-stone-400 line-clamp-2 leading-tight">
                            {fx.reason}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { name: "Gold Neon", color: "#fff4cf", stroke: "#cf954c", strokeW: 3, glow: 0.9, shadow: "#ff7a36" },
                      { name: "Crimson Fire", color: "#ffffff", stroke: "#ff2814", strokeW: 4, glow: 0.95, shadow: "#7f1d1d" },
                      { name: "Cyber Outline", color: "#050406", stroke: "#e6be7a", strokeW: 4, glow: 0.6, shadow: "#e6be7a" },
                      { name: "Soft Glow", color: "#fff8de", stroke: "#050406", strokeW: 1, glow: 0.85, shadow: "#ff5e3a" },
                      { name: "Bold Ink", color: "#fef3c7", stroke: "#050406", strokeW: 5, glow: 0.15, shadow: "#000000" },
                      { name: "Ember Pop", color: "#ff7a36", stroke: "#fff8de", strokeW: 2, glow: 0.5, shadow: "#050406" },
                    ].map((fx) => (
                      <button
                        key={fx.name}
                        type="button"
                        onClick={() => {
                          if (selectedText) {
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              colorHex: fx.color,
                              strokeColor: fx.stroke,
                              strokeWidth: fx.strokeW,
                              glowStrength: fx.glow,
                              shadowColor: fx.shadow,
                              shadowBlur: 12,
                            }));
                          }
                        }}
                        className="py-2.5 px-1 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300/60 text-center cursor-pointer"
                      >
                        <span
                          className="block text-sm font-black tracking-wide"
                          style={{ color: fx.color, WebkitTextStroke: `1px ${fx.stroke}` }}
                        >
                          ART
                        </span>
                        <span className="block text-[9px] text-stone-400 mt-0.5">{fx.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SPEECH / TAG BUBBLES TAB (Module 7) */}
            {textEditorTab === "bubble" && (
              <div className="grid grid-cols-3 gap-2">
                {[
                  { name: "None", bg: "transparent", opacity: 0, radius: 0, color: "#fff8de" },
                  { name: "Obsidian Pill", bg: "#0c090a", opacity: 0.9, radius: 999, color: "#fff8de" },
                  { name: "Gold Tag", bg: "#e6be7a", opacity: 0.95, radius: 10, color: "#050406" },
                  { name: "Ember Tape", bg: "#ff5e3a", opacity: 0.92, radius: 6, color: "#ffffff" },
                  { name: "Crimson Stamp", bg: "#991b1b", opacity: 0.9, radius: 14, color: "#fff8de" },
                  { name: "Soft Ivory", bg: "#fff8de", opacity: 0.92, radius: 16, color: "#050406" },
                ].map((b) => (
                  <button
                    key={b.name}
                    type="button"
                    onClick={() => {
                      if (selectedText) {
                        onUpdateText(selectedText.id, (t) => ({
                          ...t,
                          bgColor: b.bg,
                          bgOpacity: b.opacity,
                          bgRadius: b.radius,
                          colorHex: b.color,
                        }));
                      }
                    }}
                    className="p-2 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300/60 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <span
                      className="px-2.5 py-0.5 text-[10px] font-black border border-white/10"
                      style={{
                        background: b.bg === "transparent" ? "none" : b.bg,
                        borderRadius: b.radius || 4,
                        color: b.color,
                      }}
                    >
                      Tag
                    </span>
                    <span className="text-[9px] text-stone-400">{b.name}</span>
                  </button>
                ))}
              </div>
            )}

            {/* FONT TAB (Screenshots 27-28: Search | Add font | Brand fonts | Language Filter | Font Grid + IndexedDB Custom Fonts) */}
            {textEditorTab === "font" && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <div className="relative flex-1 min-w-[96px]">
                    <Search className="w-3 h-3 text-stone-500 absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      data-testid="font-search-input"
                      value={fontSearchQuery}
                      onChange={(e) => setFontSearchQuery(e.target.value)}
                      placeholder="Search fonts"
                      className="w-full pl-6 pr-2 py-1 rounded-lg border border-stone-800 bg-[#050406] text-[10px] text-white outline-none focus:border-amber-300"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="add-custom-font-btn"
                    onClick={() => customFontInputRef.current?.click()}
                    className="shrink-0 px-2.5 py-1 rounded-lg border border-amber-300/50 bg-amber-400/15 text-[10px] font-extrabold text-amber-100 cursor-pointer"
                  >
                    Add font
                  </button>
                  <button
                    type="button"
                    data-testid="brand-fonts-filter-btn"
                    onClick={() => setBrandFontsOnly((b) => !b)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                      brandFontsOnly
                        ? "border-amber-300 bg-amber-400/20 text-amber-100"
                        : "border-stone-800 bg-[#140e0d] text-stone-300"
                    }`}
                  >
                    <Star className={`w-2.5 h-2.5 ${brandFontsOnly ? "fill-amber-300 text-amber-300" : ""}`} />
                    Brand fonts
                  </button>
                  <select
                    aria-label="Font language filter"
                    value={fontLangFilter}
                    onChange={(e) =>
                      setFontLangFilter(e.target.value as "All" | "English" | "Hindi" | "Mono")
                    }
                    className="shrink-0 rounded-lg border border-stone-800 bg-[#050406] px-2 py-1 text-[10px] font-bold text-stone-200 outline-none"
                  >
                    <option value="All">All</option>
                    <option value="English">English</option>
                    <option value="Hindi">Hindi</option>
                    <option value="Mono">Mono</option>
                  </select>
                </div>

                {customFonts.length > 0 && (
                  <div data-testid="custom-fonts-list" className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {customFonts
                      .filter(
                        (cf) =>
                          (!brandFontsOnly || cf.isBrand) &&
                          (!fontSearchQuery.trim() ||
                            cf.name.toLowerCase().includes(fontSearchQuery.trim().toLowerCase())),
                      )
                      .map((cf) => {
                        const isActive = (selectedText?.fontFamily ?? draftTextFont) === cf.family;
                        return (
                          <div
                            key={cf.id}
                            className={`shrink-0 flex items-center gap-1 rounded-lg border px-2 py-1 ${
                              isActive
                                ? "border-amber-300 bg-amber-400/20 text-amber-100"
                                : "border-amber-300/35 bg-amber-400/8 text-amber-100"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                void registerCustomFontFace(cf);
                                setDraftTextFont(cf.family);
                                if (selectedText) {
                                  onUpdateText(selectedText.id, (t) => ({ ...t, fontFamily: cf.family }));
                                }
                              }}
                              className="text-[10px] font-bold cursor-pointer"
                              style={{ fontFamily: cf.family }}
                            >
                              {cf.name}
                            </button>
                            <button
                              type="button"
                              aria-label="Toggle brand font"
                              onClick={() => void toggleBrandFontFlag(cf.id).then(setCustomFonts)}
                              className="p-0.5 text-amber-300 cursor-pointer"
                            >
                              <Star className={`w-2.5 h-2.5 ${cf.isBrand ? "fill-amber-300" : "opacity-50"}`} />
                            </button>
                          </div>
                        );
                      })}
                  </div>
                )}

                {!brandFontsOnly && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {CAPCUT_TEXT_FONTS.filter((font) => {
                      const matchesLang =
                        fontLangFilter === "All" ||
                        (fontLangFilter === "Hindi" && font.id === "devanagari-hindi") ||
                        (fontLangFilter === "Mono" && font.id === "monospace") ||
                        (fontLangFilter === "English" && font.id !== "devanagari-hindi");
                      const matchesSearch =
                        !fontSearchQuery.trim() ||
                        font.label.toLowerCase().includes(fontSearchQuery.trim().toLowerCase()) ||
                        font.family.toLowerCase().includes(fontSearchQuery.trim().toLowerCase());
                      return matchesLang && matchesSearch;
                    }).map((font) => {
                      const activeFont = selectedText?.fontFamily ?? draftTextFont;
                      const isActive = activeFont === font.family;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          data-testid={`font-preset-${font.id}`}
                          onClick={() => {
                            setDraftTextFont(font.family);
                            if (selectedText) {
                              onUpdateText(selectedText.id, (t) => ({
                                ...t,
                                fontFamily: font.family,
                                fontWeight: font.defaultWeight,
                                italic: Boolean(font.defaultItalic),
                              }));
                            } else {
                              onAddText(
                                textTab === "3d" ? "blender-3d-neon" : "2d-caption",
                                draftText.trim() || font.sample,
                                draftTextColor,
                                draftDepthMask,
                                {
                                  fontFamily: font.family,
                                  fontWeight: font.defaultWeight,
                                  italic: Boolean(font.defaultItalic),
                                },
                              );
                            }
                          }}
                          className={`rounded-xl border px-2 py-2 text-center cursor-pointer transition-colors ${
                            isActive
                              ? "border-amber-300 bg-amber-400/18 text-amber-100"
                              : "border-stone-800 bg-[#140e0d] text-stone-200 hover:border-stone-700"
                          }`}
                        >
                          <span
                            className="block text-sm leading-tight truncate"
                            style={{
                              fontFamily: font.cssStack,
                              fontWeight: font.defaultWeight,
                              fontStyle: font.defaultItalic ? "italic" : "normal",
                            }}
                          >
                            {font.sample}
                          </span>
                          <span className="block text-[9px] text-stone-400 mt-0.5 truncate">
                            {font.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* STYLE TAB */}
            {textEditorTab === "style" && (
              <div className="space-y-2.5">
                {!selectedText && (
                  <p className="text-[10px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    Tap <strong>+ Place New</strong> above to edit stroke, shadow, box, and spacing live.
                  </p>
                )}

                {/* Color Swatches + Native Picker */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TEXT_COLOR_SWATCHES.map((hex) => {
                    const curr = (selectedText?.colorHex ?? draftTextColor).toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Color ${hex}`}
                        onClick={() => {
                          setDraftTextColor(hex);
                          if (selectedText) {
                            onUpdateText(selectedText.id, (t) => ({ ...t, colorHex: hex }));
                          }
                        }}
                        className={`w-6 h-6 rounded-full border cursor-pointer ${
                          curr === hex.toLowerCase()
                            ? "border-amber-300 ring-2 ring-amber-300/60"
                            : "border-white/25"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={selectedText?.colorHex ?? draftTextColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setDraftTextColor(hex);
                      if (selectedText) {
                        onUpdateText(selectedText.id, (t) => ({ ...t, colorHex: hex }));
                      }
                    }}
                    className="w-7 h-7 rounded bg-transparent border border-stone-700 cursor-pointer"
                  />
                </div>

                {selectedText && (
                  <>
                    {/* Bold / Italic / Align / Depth Mask */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateText(selectedText.id, (t) => ({
                            ...t,
                            fontWeight: (t.fontWeight ?? 700) >= 800 ? 500 : 900,
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-black cursor-pointer ${
                          (selectedText.fontWeight ?? 700) >= 800
                            ? "border-amber-300 bg-amber-400/20 text-amber-100"
                            : "border-stone-800 bg-[#140e0d] text-stone-400"
                        }`}
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateText(selectedText.id, (t) => ({ ...t, italic: !t.italic }))
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] italic font-bold cursor-pointer ${
                          selectedText.italic
                            ? "border-amber-300 bg-amber-400/20 text-amber-100"
                            : "border-stone-800 bg-[#140e0d] text-stone-400"
                        }`}
                      >
                        I
                      </button>
                      {(["left", "center", "right"] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() =>
                            onUpdateText(selectedText.id, (t) => ({ ...t, align: al }))
                          }
                          className={`px-2 py-1 rounded-lg border text-[9px] font-bold uppercase cursor-pointer ${
                            (selectedText.align || "center") === al
                              ? "border-amber-300 bg-amber-400/20 text-amber-100"
                              : "border-stone-800 bg-[#140e0d] text-stone-400"
                          }`}
                        >
                          {al[0]}
                        </button>
                      ))}
                      <label className="ml-auto flex items-center gap-1.5 text-[10px] text-stone-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedText.depthMaskedBehindSubject}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              depthMaskedBehindSubject: e.target.checked,
                            }))
                          }
                          className="accent-amber-300"
                        />
                        Depth Mask
                      </label>
                    </div>

                    {/* 3D Title Exclusive Controls (Depth & Perspective Tilt) */}
                    {resolveTextPresetKind(selectedText) === "3d" && (
                      <div className="rounded-xl border border-amber-400/35 bg-amber-500/8 p-2.5 space-y-2">
                        <p className="text-[9px] font-black uppercase tracking-wider text-amber-200">
                          3D Extrusion Controls
                        </p>
                        <div className="grid grid-cols-3 gap-2 text-[10px] text-stone-200">
                          <label className="space-y-0.5">
                            <span className="flex justify-between">
                              <span>Depth</span>
                              <span className="font-mono text-amber-200">{selectedText.depth3D ?? 8}</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={18}
                              step={1}
                              value={selectedText.depth3D ?? 8}
                              onChange={(e) =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  depth3D: Number(e.target.value),
                                }))
                              }
                              className="studio-slider studio-slider-amber w-full"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="flex justify-between">
                              <span>Tilt X</span>
                              <span className="font-mono text-amber-200">{selectedText.perspectiveTiltX ?? 14}°</span>
                            </span>
                            <input
                              type="range"
                              min={-28}
                              max={28}
                              step={1}
                              value={selectedText.perspectiveTiltX ?? 14}
                              onChange={(e) =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  perspectiveTiltX: Number(e.target.value),
                                }))
                              }
                              className="studio-slider studio-slider-amber w-full"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="flex justify-between">
                              <span>Tilt Y</span>
                              <span className="font-mono text-amber-200">{selectedText.perspectiveTiltY ?? -10}°</span>
                            </span>
                            <input
                              type="range"
                              min={-28}
                              max={28}
                              step={1}
                              value={selectedText.perspectiveTiltY ?? -10}
                              onChange={(e) =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  perspectiveTiltY: Number(e.target.value),
                                }))
                              }
                              className="studio-slider studio-slider-amber w-full"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Caption Exclusive Controls (Word Highlight Color & Pill Style) */}
                    {resolveTextPresetKind(selectedText) === "caption" && (
                      <div className="rounded-xl border border-amber-300/35 bg-[#120e0f] p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-stone-300">Highlight</span>
                          {["#fde047", "#22d3ee", "#ff5e3a", "#34d399", "#a78bfa"].map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Caption highlight ${hex}`}
                              onClick={() =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  captionHighlightColor: hex,
                                }))
                              }
                              className={`w-5 h-5 rounded-full border cursor-pointer ${
                                (selectedText.captionHighlightColor || "#fde047").toLowerCase() === hex
                                  ? "border-white ring-1 ring-amber-300"
                                  : "border-white/25"
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          {(["word-highlight", "pill"] as const).map((cs) => (
                            <button
                              key={cs}
                              type="button"
                              onClick={() =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  captionStyle: cs,
                                }))
                              }
                              className={`px-2 py-0.5 rounded-md border text-[9px] font-bold uppercase cursor-pointer ${
                                (selectedText.captionStyle || "word-highlight") === cs
                                  ? "border-amber-300 bg-amber-400/20 text-amber-100"
                                  : "border-stone-800 bg-[#050406] text-stone-400"
                              }`}
                            >
                              {cs === "word-highlight" ? "Active Word" : "Full Pill"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Stroke, Shadow, BG Box, Spacing, Glow */}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-3 text-[10px] text-stone-300 pt-0.5">
                      <label className="space-y-1">
                        <span className="flex justify-between items-center">
                          <span>Stroke</span>
                          <span className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={selectedText.strokeColor || "#050406"}
                              onChange={(e) =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  strokeColor: e.target.value,
                                }))
                              }
                              className="w-4 h-4 rounded-sm border border-stone-600 bg-transparent p-0 overflow-hidden cursor-pointer"
                            />
                            <span className="font-mono">{(selectedText.strokeWidth ?? 0).toFixed(1)}</span>
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={6}
                          step={0.5}
                          value={selectedText.strokeWidth ?? 0}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              strokeWidth: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="flex justify-between items-center">
                          <span>Glow</span>
                          <span className="font-mono">{Math.round((selectedText.glowStrength ?? 0) * 100)}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedText.glowStrength ?? 0}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              glowStrength: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="flex justify-between items-center">
                          <span>Shadow Blur</span>
                          <span className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={selectedText.shadowColor || "#000000"}
                              onChange={(e) =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  shadowColor: e.target.value,
                                }))
                              }
                              className="w-4 h-4 rounded-sm border border-stone-600 bg-transparent p-0 overflow-hidden cursor-pointer"
                            />
                            <span className="font-mono">{selectedText.shadowBlur ?? 8}</span>
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={30}
                          step={1}
                          value={selectedText.shadowBlur ?? 8}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              shadowBlur: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="flex justify-between items-center">
                          <span>Shadow X / Y</span>
                          <span className="font-mono">
                            {selectedText.shadowOffsetX ?? 0}/{selectedText.shadowOffsetY ?? 2}
                          </span>
                        </span>
                        <div className="flex gap-1.5 pt-0.5">
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={1}
                            value={selectedText.shadowOffsetX ?? 0}
                            onChange={(e) =>
                              onUpdateText(selectedText.id, (t) => ({
                                ...t,
                                shadowOffsetX: Number(e.target.value),
                              }))
                            }
                            className="studio-slider studio-slider-amber w-1/2"
                          />
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={1}
                            value={selectedText.shadowOffsetY ?? 2}
                            onChange={(e) =>
                              onUpdateText(selectedText.id, (t) => ({
                                ...t,
                                shadowOffsetY: Number(e.target.value),
                              }))
                            }
                            className="studio-slider studio-slider-amber w-1/2"
                          />
                        </div>
                      </label>

                      <label className="space-y-1">
                        <span className="flex justify-between items-center">
                          <span>BG Box</span>
                          <span className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={selectedText.bgColor || "#050406"}
                              onChange={(e) =>
                                onUpdateText(selectedText.id, (t) => ({
                                  ...t,
                                  bgColor: e.target.value,
                                }))
                              }
                              className="w-4 h-4 rounded-sm border border-stone-600 bg-transparent p-0 overflow-hidden cursor-pointer"
                            />
                            <span className="font-mono">{Math.round((selectedText.bgOpacity ?? 0) * 100)}%</span>
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={selectedText.bgOpacity ?? 0}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              bgOpacity: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="flex justify-between">
                          <span>Box Radius</span>
                          <span className="font-mono">{selectedText.bgRadius ?? 8}px</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          step={1}
                          value={selectedText.bgRadius ?? 8}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              bgRadius: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="flex justify-between">
                          <span>Letter Spacing</span>
                          <span className="font-mono">{(selectedText.letterSpacing ?? 0).toFixed(1)}px</span>
                        </span>
                        <input
                          type="range"
                          min={-2}
                          max={12}
                          step={0.5}
                          value={selectedText.letterSpacing ?? 0}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              letterSpacing: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <span className="flex justify-between">
                          <span>Line Height</span>
                          <span className="font-mono">{(selectedText.lineHeight ?? 1.15).toFixed(2)}</span>
                        </span>
                        <input
                          type="range"
                          min={0.9}
                          max={2.2}
                          step={0.05}
                          value={selectedText.lineHeight ?? 1.15}
                          onChange={(e) =>
                            onUpdateText(selectedText.id, (t) => ({
                              ...t,
                              lineHeight: Number(e.target.value),
                            }))
                          }
                          className="studio-slider studio-slider-amber w-full"
                        />
                      </label>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ANIMATION TAB (IN / OUT / LOOP + Duration + Auto-Preview) */}
            {textEditorTab === "animation" && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {(["in", "out", "loop"] as const).map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      data-testid={`text-anim-sub-${sub}`}
                      onClick={() => setTextAnimSubTab(sub)}
                      className={`py-1 rounded-lg border text-[10px] font-bold uppercase cursor-pointer ${
                        textAnimSubTab === sub
                          ? "border-amber-300 bg-amber-400/20 text-amber-100"
                          : "border-stone-800 bg-[#140e0d] text-stone-400"
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>

                {!selectedText && (
                  <p className="text-[10px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    Tap any animation below to place a new animated text layer automatically.
                  </p>
                )}

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {(textAnimSubTab === "in"
                    ? TEXT_ANIM_IN
                    : textAnimSubTab === "out"
                      ? TEXT_ANIM_OUT
                      : TEXT_ANIM_LOOP
                  ).map((preset) => {
                    const activePreset =
                      textAnimSubTab === "in"
                        ? selectedText?.animationIn || "None"
                        : textAnimSubTab === "out"
                          ? selectedText?.animationOut || "None"
                          : selectedText?.animationLoop || "None";
                    const isActive = activePreset === preset;
                    const animClass = TEXT_ANIM_PREVIEW_CLASS[preset] || "";
                    return (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`text-anim-preset-${preset.toLowerCase().replace(/\s+/g, "-")}`}
                        onClick={() => {
                          if (selectedText) {
                            onUpdateText(selectedText.id, (t) =>
                              textAnimSubTab === "in"
                                ? { ...t, animationIn: preset }
                                : textAnimSubTab === "out"
                                  ? { ...t, animationOut: preset }
                                  : { ...t, animationLoop: preset },
                            );
                            if (preset !== "None") {
                              const outDur = Math.max(0.35, selectedText.animOutDurationSec ?? 0.55);
                              const seek =
                                textAnimSubTab === "out"
                                  ? Math.max(selectedText.startSec, selectedText.endSec - outDur - 0.15)
                                  : selectedText.startSec;
                              if (onPreviewTextLoop) {
                                onPreviewTextLoop(seek, selectedText.startSec, selectedText.endSec);
                              } else {
                                onAutoPlayPreview?.(seek);
                              }
                            }
                          } else {
                            const presetKind = textTab === "captions" ? "caption" : textTab;
                            const basePreset = buildTextModePresetPatch(presetKind);
                            const extra: Partial<TextOverlay> = {
                              ...basePreset,
                              fontFamily: draftTextFont,
                              ...(textAnimSubTab === "in"
                                ? { animationIn: preset }
                                : textAnimSubTab === "out"
                                  ? { animationOut: preset }
                                  : { animationLoop: preset }),
                            };
                            onAddText(
                              basePreset.mode ?? "2d-caption",
                              draftText.trim() ||
                                (textTab === "captions" ? "DROP IN 3 2 1" : "VELOX DROP"),
                              basePreset.colorHex ?? draftTextColor,
                              presetKind === "3d" ? draftDepthMask : false,
                              extra,
                            );
                          }
                        }}
                        className={`flex flex-col items-center justify-between gap-1 rounded-xl border p-2 cursor-pointer transition-colors overflow-hidden ${
                          isActive
                            ? "border-amber-300 bg-amber-400/20 text-amber-100 shadow-[0_0_12px_rgba(230,190,122,0.25)]"
                            : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-stone-700"
                        }`}
                      >
                        <div className="w-full h-9 rounded-lg bg-[#050406] border border-white/10 flex items-center justify-center overflow-hidden">
                          <span
                            className={`inline-block text-sm font-black tracking-wide ${
                              isActive ? "text-amber-200" : "text-white"
                            } ${animClass}`}
                          >
                            {preset === "Typewriter" ? "Velox" : "Aa"}
                          </span>
                        </div>
                        <span className="text-[9px] font-bold leading-none truncate w-full text-center">
                          {preset}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedText && (
                  <label className="block text-[10px] text-stone-300 space-y-0.5 pt-1 border-t border-stone-800/80">
                    <span className="flex justify-between">
                      <span>
                        {textAnimSubTab === "in"
                          ? "IN Duration"
                          : textAnimSubTab === "out"
                            ? "OUT Duration"
                            : "LOOP Cycle Speed"}
                      </span>
                      <span className="font-mono text-amber-200">
                        {(textAnimSubTab === "in"
                          ? selectedText.animInDurationSec ?? 0.55
                          : textAnimSubTab === "out"
                            ? selectedText.animOutDurationSec ?? 0.45
                            : selectedText.animLoopDurationSec ?? 1.2
                        ).toFixed(2)}
                        s
                      </span>
                    </span>
                    <input
                      type="range"
                      min={textAnimSubTab === "loop" ? 0.35 : 0.15}
                      max={textAnimSubTab === "loop" ? 3.0 : 1.8}
                      step={0.05}
                      value={
                        textAnimSubTab === "in"
                          ? selectedText.animInDurationSec ?? 0.55
                          : textAnimSubTab === "out"
                            ? selectedText.animOutDurationSec ?? 0.45
                            : selectedText.animLoopDurationSec ?? 1.2
                      }
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateText(selectedText.id, (t) =>
                          textAnimSubTab === "in"
                            ? { ...t, animInDurationSec: val }
                            : textAnimSubTab === "out"
                              ? { ...t, animOutDurationSec: val }
                              : { ...t, animLoopDurationSec: val },
                        );
                      }}
                      className="studio-slider studio-slider-amber w-full"
                    />
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        {/* --- ASPECT RATIO SHEET --- */}
        {activeSheet === "ratio" && (
          <div className="grid grid-cols-4 gap-2 py-2">
            {(["9:16", "16:9", "1:1", "4:5"] as EditorAspectRatio[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onSetRatio(r)}
                className={`py-3 rounded-xl border text-xs font-extrabold cursor-pointer ${
                  blueprint.aspectRatio === r
                    ? "border-amber-300 bg-amber-400/22 text-amber-100 shadow-[0_0_12px_rgba(230,190,122,0.28)]"
                    : "border-stone-800 bg-[#140e0d] border-stone-700"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        )}

        {/* --- CANVAS BACKDROP SHEET --- */}
        {activeSheet === "canvas" && (
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-2">
            {CANVAS_SWATCHES.map((bg) => (
              <button
                key={bg}
                type="button"
                onClick={() => onSetCanvasBg(bg)}
                className={`w-14 h-14 rounded-xl border-2 shrink-0 cursor-pointer ${
                  blueprint.canvasBackground === bg ? "border-amber-300" : "text-stone-300"
                }`}
                style={{ background: bg }}
                aria-label="Select canvas backdrop"
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
