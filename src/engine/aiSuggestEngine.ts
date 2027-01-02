/**
 * VeloxCut AI — Context-Aware AI Suggest Engine
 * Powers the dedicated horizontal "AI Suggest" category tabs inside:
 * Effects, Speed Curves, Keyframe Graphs, Animations, Transitions, Filters, and Text Effects.
 * Works 100% deterministically offline and can be enriched when BYOK Gemini keys are active.
 */
import type {
  EasingPresetId,
  EditorBlueprint,
  EffectSpan,
  TextOverlay,
  VideoClip,
} from "../types/editor";
import { getClipDurationSec } from "./keyframeEngine";
import {
  PRO_TRANSITIONS_CATALOG,
  type ShaderEffectDef,
  VELOXCUT_SHADER_CATALOG,
} from "./shaders";
import { SPEED_CURVE_PRESETS, type SpeedCurvePreset } from "./speedCurveHelper";

export interface RankedAiRecommendation<T> {
  item: T;
  score: number;
  reason: string;
}

export interface AnimationRecommendation {
  id: string;
  tab: "in" | "out" | "combo";
  name: string;
  reason: string;
}

export interface GraphRecommendation {
  id: Exclude<EasingPresetId, "custom">;
  label: string;
  reason: string;
}

export interface TextEffectRecommendation {
  name: string;
  color: string;
  stroke: string;
  strokeW: number;
  glow: number;
  shadow: string;
  reason: string;
}

function getBeatDensity(bp: EditorBlueprint): number {
  const manualBeats = (bp.markers ?? []).filter((m) => (m.kind ?? "beat") === "beat").length;
  const audioBeats = (bp.audioTrack ?? []).reduce(
    (sum, a) => sum + (a.beatTimestampsSec?.length ?? 0),
    0,
  );
  const dur = Math.max(1, bp.totalDurationSec);
  return (manualBeats + audioBeats) / dur;
}

/** Suggests ranked shader effects tailored to the active clip, audio beat density, and lighting. */
export function suggestEffectsForContext(
  clip: VideoClip | null,
  bp: EditorBlueprint,
): Array<RankedAiRecommendation<ShaderEffectDef>> {
  const beatDensity = getBeatDensity(bp);
  const label = (clip?.label || bp.title || "").toLowerCase();
  const isFast = (clip?.speed ?? 1) > 1.15 || beatDensity >= 1.0;
  const isDark = (clip?.adjustments.exposure ?? 0) < -0.05 || /night|drift|phonk|neon|cyber/.test(label);

  const ranked = VELOXCUT_SHADER_CATALOG.map((sh) => {
    let score = 60;
    let reason = "Balanced cinematic polish for timeline pacing.";
    if (sh.id === "velocity-impact" && isFast) {
      score = 98;
      reason = "Matches fast playback & high beat frequency on your timeline.";
    } else if (sh.id === "bass-shockwave" && (bp.audioTrack.length > 0 || beatDensity > 0.4)) {
      score = 94;
      reason = "Syncs expanding radial pulse cleanly with detected beat drops.";
    } else if (sh.id === "cyber-glitch" && /glitch|cyber|tech|street|drift/.test(label)) {
      score = 92;
      reason = "Sharp RGB tear accents motion cuts and high-energy transitions.";
    } else if (sh.id === "halation-35mm" && (!isFast || (clip?.adjustments.contrast ?? 1) <= 1.15)) {
      score = 89;
      reason = "Warm 35mm highlight bloom adds filmic depth without harsh flicker.";
    } else if (sh.id === "neon-prism" && isDark) {
      score = 91;
      reason = "Lifts dark highlights with glowing chromatic edge energy.";
    }
    return { item: sh, score, reason };
  });

  return ranked.sort((a, b) => b.score - a.score).slice(0, 4);
}

/** Suggests ranked Speed Curve presets from SPEED_CURVE_PRESETS for the Speed > Curve > AI Suggest tab. */
export function suggestSpeedCurvesForContext(
  clip: VideoClip | null,
  bp?: EditorBlueprint,
): Array<RankedAiRecommendation<SpeedCurvePreset>> {
  const dur = clip ? getClipDurationSec(clip.trimStartSec, clip.trimEndSec, clip.speed) : 3;
  const beatDensity = bp ? getBeatDensity(bp) : 0.8;
  const presets = SPEED_CURVE_PRESETS.filter((p) => p.id !== "none" && p.id !== "custom");

  const ranked = presets.map((preset) => {
    let score = 65;
    let reason = "Smooth ramp balanced for general storytelling.";
    if (preset.id === "montage" && beatDensity >= 0.6) {
      score = 97;
      reason = "Rhythmic mid-clip slowdowns lock into your beat marks.";
    } else if (preset.id === "hero" && dur >= 2.2) {
      score = 94;
      reason = "Dramatic slow-motion centerpiece ideal for hero reveals.";
    } else if (preset.id === "bullet" && dur < 3.5) {
      score = 92;
      reason = "Fast entry decelerating into crisp impact focus.";
    } else if (preset.id === "flash_in") {
      score = 88;
      reason = "High-energy opening burst settling quickly to natural 1x speed.";
    } else if (preset.id === "jump_cut" && beatDensity >= 1.2) {
      score = 90;
      reason = "Snap acceleration punches high-BPM edits.";
    }
    return { item: preset, score, reason };
  });

  return ranked.sort((a, b) => b.score - a.score).slice(0, 4);
}

/** Suggests ranked Cubic-Bezier easing curves for Keyframe Graphs > AI Suggest tab. */
export function suggestKeyframeGraphsForContext(
  clip: VideoClip | null,
): GraphRecommendation[] {
  const kfCount = Object.values(clip?.keyframes ?? {}).reduce(
    (sum, arr) => sum + (arr?.length ?? 0),
    0,
  );
  const isZoom = (clip?.transform.scale ?? 1) > 1.05 || kfCount >= 2;
  return [
    {
      id: isZoom ? "out-expo" : "hero-snap",
      label: isZoom ? "Out Expo" : "Hero Snap",
      reason: "Snappy launch with silky deceleration on transform & scale keyframes.",
    },
    {
      id: "beat-bounce",
      label: "Beat Bounce",
      reason: "Micro-overshoot rebounds naturally on rhythmic punch-ins.",
    },
    {
      id: "spring",
      label: "Spring",
      reason: "Elastic follow-through ideal for whip pans and pop-in motion.",
    },
    {
      id: "ease-in-out",
      label: "Ease In-Out",
      reason: "Balanced S-curve for subtle camera push and smooth pans.",
    },
  ];
}

/** Suggests ranked Clip Animations (In / Out / Combo) for Animations > AI Suggest tab. */
export function suggestAnimationsForContext(
  clip: VideoClip | null,
  bp: EditorBlueprint,
): AnimationRecommendation[] {
  const beatDensity = getBeatDensity(bp);
  const isFirst = clip ? bp.videoTrack[0]?.id === clip.id : true;
  return [
    {
      id: "in_whip",
      tab: "in",
      name: isFirst ? "Zoom In" : "Whip Left",
      reason: isFirst
        ? "Clean opening push-in sets immediate visual focus."
        : "Fast directional whip blends seamlessly from previous cut.",
    },
    {
      id: "combo_pulse",
      tab: "combo",
      name: beatDensity > 0.7 ? "Pulse Zoom" : "Pendulum 3D",
      reason: beatDensity > 0.7
        ? "Matches beat marks with rhythmic optical pulse."
        : "Adds subtle 3D motion drift to static or slow shots.",
    },
    {
      id: "in_pop",
      tab: "in",
      name: "Pop Bounce",
      reason: "High-impact spring entrance for punchy social edits.",
    },
    {
      id: "out_fade",
      tab: "out",
      name: "Zoom Out",
      reason: "Smooth pull-back exit prevents abrupt hard cuts.",
    },
  ];
}

/** Suggests ranked Text ART styles for Text > Effects > AI Suggest tab. */
export function suggestTextEffectsForContext(
  text: TextOverlay | null,
): TextEffectRecommendation[] {
  const is3d = text ? text.mode !== "2d-caption" : true;
  return [
    {
      name: "Gold Neon",
      color: "#fff4cf",
      stroke: "#cf954c",
      strokeW: 3,
      glow: 0.9,
      shadow: "#ff7a36",
      reason: is3d
        ? "High-contrast warm gold rim pops clearly over dark & daylight footage."
        : "Radiant headline finish with crisp readability.",
    },
    {
      name: "Crimson Fire",
      color: "#ffffff",
      stroke: "#ff2814",
      strokeW: 4,
      glow: 0.95,
      shadow: "#7f1d1d",
      reason: "Bold crimson edge outline built for high-impact hooks.",
    },
    {
      name: "Ember Pop",
      color: "#ff7a36",
      stroke: "#fff8de",
      strokeW: 2,
      glow: 0.5,
      shadow: "#050406",
      reason: "Clean ivory border keeps typography legible across busy motion frames.",
    },
    {
      name: "Soft Glow",
      color: "#fff8de",
      stroke: "#050406",
      strokeW: 1,
      glow: 0.85,
      shadow: "#ff5e3a",
      reason: "Minimalist studio sheen without heavy outline thickness.",
    },
  ];
}

/** Suggests ranked transitions for Transitions > AI Suggest tab. */
export function suggestTransitionsForContext(
  bp: EditorBlueprint,
): Array<RankedAiRecommendation<(typeof PRO_TRANSITIONS_CATALOG)[number]>> {
  const beatDensity = getBeatDensity(bp);
  return PRO_TRANSITIONS_CATALOG.map((tr) => {
    let score = 60;
    let reason = "Clean cut blend.";
    if (tr.effectId === "pull-zoom-blur" && beatDensity >= 0.5) {
      score = 96;
      reason = "Optical zoom blur bridges beat cuts smoothly.";
    } else if (tr.effectId === "whip-pan") {
      score = 93;
      reason = "Natural directional momentum between scenes.";
    } else if (tr.effectId === "flash-cut") {
      score = 91;
      reason = "Crisp exposure hit aligned with high-energy cuts.";
    } else if (tr.effectId === "BloomDissolve") {
      score = 86;
      reason = "Gentle highlight bloom transition for atmospheric pacing.";
    }
    return { item: tr, score, reason };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

/** Helper to check if an effectId matches an EffectSpan shaderId safely. */
export function isValidShaderId(id: string): id is EffectSpan["shaderId"] {
  return VELOXCUT_SHADER_CATALOG.some((s) => s.id === id);
}
