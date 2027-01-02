/**
 * VeloxCut AI — Interactive Video Speed Panel (Module 3)
 * Sub-tabs: Normal (0.1x–100x slider + duration preview + Keep pitch + Smooth slow-mo),
 * Curve (8 presets + draggable SVG graph 0.1x–10x + Add/Delete beat + Reset + quality dropdown),
 * Velocity (quick FX presets).
 */
import React, { useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw, Sparkles } from "lucide-react";
import type { EditorBlueprint, SpeedCurvePoint, VideoClip } from "../../types/editor";
import { suggestSpeedCurvesForContext } from "../../engine/aiSuggestEngine";
import {
  addCurveBeatPoint,
  clampCurveSpeed,
  computeAdjustedDurationSec,
  removeCurveBeatPoint,
  sliderValueToSpeed,
  SPEED_CURVE_PRESETS,
  speedToSliderValue,
  VELOCITY_EFFECT_PRESETS,
} from "../../engine/speedCurveHelper";

interface SpeedPanelProps {
  clip: VideoClip;
  blueprint?: EditorBlueprint;
  onUpdateClip: (clipId: string, updater: (c: VideoClip) => VideoClip) => void;
}

export const SpeedPanel: React.FC<SpeedPanelProps> = ({ clip, blueprint, onUpdateClip }) => {
  const [subTab, setSubTab] = useState<"normal" | "curve" | "velocity">("normal");
  const [curveCategory, setCurveCategory] = useState<"presets" | "ai">("presets");
  const [keepPitch, setKeepPitch] = useState(true);
  const [smoothSlowMo, setSmoothSlowMo] = useState(false);
  const [smoothQuality, setSmoothQuality] = useState<"faster" | "better">("faster");
  const [selectedPtIdx, setSelectedPtIdx] = useState<number>(1);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  const curveSuggestions = useMemo(
    () => suggestSpeedCurvesForContext(clip, blueprint),
    [blueprint, clip],
  );

  const sourceSpan = Math.max(0.2, clip.trimEndSec - clip.trimStartSec);
  const curvePoints: SpeedCurvePoint[] =
    clip.speedCurve && clip.speedCurve.length >= 2
      ? clip.speedCurve
      : SPEED_CURVE_PRESETS[0].points;

  const adjustedDur = computeAdjustedDurationSec(
    sourceSpan,
    clip.speed,
    subTab === "curve" || (clip.speedCurve && clip.speedCurve.length >= 2) ? clip.speedCurve : undefined,
  );

  const updateCurvePoints = (next: SpeedCurvePoint[]) => {
    const sorted = [...next].sort((a, b) => a.progress - b.progress);
    onUpdateClip(clip.id, (c) => ({ ...c, speedCurve: sorted }));
  };

  // SVG Graph geometry
  const W = 320;
  const H = 132;
  const padX = 16;
  const padY = 14;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;
  const speedToY = (spd: number) => {
    const norm = Math.log10(Math.max(0.1, Math.min(10, spd))) + 1; // 0..2
    return padY + innerH - (norm / 2) * innerH;
  };
  const yToSpeed = (y: number) => {
    const ratio = 1 - Math.max(0, Math.min(1, (y - padY) / innerH));
    const logVal = ratio * 2 - 1;
    return clampCurveSpeed(Math.pow(10, logVal));
  };
  const ptToX = (p: number) => padX + Math.max(0, Math.min(1, p)) * innerW;

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = dragIdxRef.current;
    if (idx === null || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const ry = ((e.clientY - rect.top) / rect.height) * H;
    const rx = ((e.clientX - rect.left) / rect.width) * W;
    const nextSpeed = yToSpeed(ry);
    const next = curvePoints.map((pt, i) => {
      if (i !== idx) return pt;
      const isEdge = i === 0 || i === curvePoints.length - 1;
      const nextProg = isEdge
        ? pt.progress
        : Number(
            Math.max(
              curvePoints[i - 1].progress + 0.04,
              Math.min(curvePoints[i + 1].progress - 0.04, (rx - padX) / innerW),
            ).toFixed(3),
          );
      return { progress: nextProg, speed: nextSpeed };
    });
    updateCurvePoints(next);
  };

  const pathD = curvePoints
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${ptToX(pt.progress).toFixed(1)} ${speedToY(pt.speed).toFixed(1)}`)
    .join(" ");

  return (
    <div data-testid="speed-panel" className="space-y-3">
      {/* Sub-Menu Tabs: Normal | Curve | Velocity */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#050406] border border-stone-800 p-1">
        {(
          [
            { id: "normal", label: "Normal" },
            { id: "curve", label: "Curve" },
            { id: "velocity", label: "Velocity" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`speed-tab-${tab.id}`}
            onClick={() => setSubTab(tab.id)}
            className={`py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition ${
              subTab === tab.id
                ? "bg-amber-400/25 text-amber-100 border border-amber-300/50"
                : "text-stone-400 border border-transparent"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Live Duration Preview */}
      <div className="flex items-center justify-between text-[11px] font-mono px-1">
        <span className="text-stone-400">
          Duration:{" "}
          <strong className="text-white">{sourceSpan.toFixed(1)}s</strong> →{" "}
          <strong data-testid="speed-duration-preview" className="text-amber-300">
            {adjustedDur.toFixed(1)}s
          </strong>
        </span>
        {subTab === "normal" && (
          <span className="text-amber-200 font-black">{clip.speed.toFixed(clip.speed < 1 ? 2 : 1)}x</span>
        )}
      </div>

      {subTab === "normal" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <input
              type="range"
              aria-label="Normal clip speed"
              min={0}
              max={100}
              step={1}
              value={speedToSliderValue(clip.speed)}
              onChange={(e) => {
                const nextSpd = sliderValueToSpeed(Number(e.target.value));
                onUpdateClip(clip.id, (c) => ({
                  ...c,
                  speed: nextSpd,
                  speedCurve: undefined,
                }));
              }}
              className="w-full accent-amber-400"
            />
            <div className="flex justify-between text-[10px] font-mono text-stone-500">
              {["0.1x", "1x", "2x", "5x", "10x", "100x"].map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    onUpdateClip(clip.id, (c) => ({
                      ...c,
                      speed: parseFloat(lbl),
                      speedCurve: undefined,
                    }))
                  }
                  className="hover:text-amber-200 cursor-pointer"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-stone-800 bg-[#050406] text-[11px] font-bold text-stone-200 cursor-pointer">
              <span>Keep pitch</span>
              <input
                type="checkbox"
                checked={keepPitch}
                onChange={(e) => setKeepPitch(e.target.checked)}
                className="accent-amber-400 w-3.5 h-3.5"
              />
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded-xl border border-stone-800 bg-[#050406] text-[11px] font-bold text-stone-200 cursor-pointer">
              <span>Smooth slow-mo</span>
              <input
                type="checkbox"
                checked={smoothSlowMo}
                onChange={(e) => setSmoothSlowMo(e.target.checked)}
                className="accent-amber-400 w-3.5 h-3.5"
              />
            </label>
          </div>
        </div>
      )}

      {subTab === "curve" && (
        <div className="space-y-2.5">
          {/* Interactive Draggable Graph */}
          <div className="rounded-xl border border-stone-800 bg-[#050406] p-2 space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-mono text-stone-400">
                Point #{selectedPtIdx + 1}:{" "}
                <strong className="text-amber-300">
                  {(curvePoints[selectedPtIdx]?.speed ?? 1).toFixed(2)}x
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const { points, addedIndex } = addCurveBeatPoint(curvePoints, 0.5);
                    updateCurvePoints(points);
                    setSelectedPtIdx(addedIndex);
                  }}
                  className="px-2 py-1 rounded-md border border-amber-300/50 bg-amber-400/15 text-amber-100 font-bold flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Beat
                </button>
                <button
                  type="button"
                  disabled={curvePoints.length <= 2 || selectedPtIdx === 0 || selectedPtIdx === curvePoints.length - 1}
                  onClick={() => {
                    const next = removeCurveBeatPoint(curvePoints, selectedPtIdx);
                    updateCurvePoints(next);
                    setSelectedPtIdx(Math.max(0, selectedPtIdx - 1));
                  }}
                  className="px-2 py-1 rounded-md border border-stone-700 bg-stone-900 text-stone-300 font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-40"
                >
                  <Minus className="w-3 h-3" /> Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateCurvePoints(SPEED_CURVE_PRESETS[0].points);
                    setSelectedPtIdx(0);
                  }}
                  aria-label="Reset curve"
                  className="p-1 rounded-md border border-stone-700 bg-stone-900 text-stone-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-32 touch-none select-none"
              onPointerMove={handleSvgPointerMove}
              onPointerUp={() => (dragIdxRef.current = null)}
              onPointerCancel={() => (dragIdxRef.current = null)}
              onPointerLeave={() => (dragIdxRef.current = null)}
            >
              {[10, 1, 0.1].map((spd) => (
                <g key={spd}>
                  <line
                    x1={padX}
                    y1={speedToY(spd)}
                    x2={W - padX}
                    y2={speedToY(spd)}
                    stroke={spd === 1 ? "rgba(230,190,122,0.35)" : "rgba(255,255,255,0.08)"}
                    strokeDasharray={spd === 1 ? "4 3" : undefined}
                  />
                  <text
                    x={4}
                    y={speedToY(spd) + 3}
                    fontSize="8"
                    fill="rgba(214,211,209,0.55)"
                    fontFamily="monospace"
                  >
                    {spd}x
                  </text>
                </g>
              ))}
              <path
                d={pathD}
                fill="none"
                stroke="#e6be7a"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {curvePoints.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={ptToX(pt.progress)}
                  cy={speedToY(pt.speed)}
                  r={selectedPtIdx === idx ? 7 : 5.5}
                  fill={selectedPtIdx === idx ? "#ff7a36" : "#fff8de"}
                  stroke="#050406"
                  strokeWidth="2"
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    dragIdxRef.current = idx;
                    setSelectedPtIdx(idx);
                  }}
                />
              ))}
            </svg>
          </div>

          {/* Horizontal Category Bar: AI Suggest | 8 Curve Presets */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              data-testid="speed-curve-ai-suggest-tab"
              onClick={() => setCurveCategory((c) => (c === "ai" ? "presets" : "ai"))}
              className={`shrink-0 px-3 py-1.5 rounded-xl border text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                curveCategory === "ai"
                  ? "border-amber-300 bg-amber-400/20 text-amber-100"
                  : "border-stone-800 bg-[#140e0d] text-amber-200 hover:border-amber-300/60"
              }`}
            >
              <Sparkles className="w-3 h-3 text-amber-300" />
              AI Suggest
            </button>
            {SPEED_CURVE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setCurveCategory("presets");
                  updateCurvePoints(preset.points);
                }}
                className="shrink-0 px-3 py-1.5 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300/60 text-[11px] font-bold text-stone-200 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {curveCategory === "ai" && (
            <div data-testid="speed-curve-ai-results" className="grid grid-cols-2 gap-1.5">
              {curveSuggestions.map(({ item, score, reason }) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updateCurvePoints(item.points)}
                  className="p-2 rounded-xl border border-amber-300/45 bg-[#140e0d] hover:border-amber-300 text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-extrabold text-amber-200 truncate">
                      {item.label}
                    </span>
                    <span className="text-[9px] font-mono text-amber-300">{score}%</span>
                  </div>
                  <p className="text-[10px] text-stone-300 mt-0.5 line-clamp-2">{reason}</p>
                </button>
              ))}
            </div>
          )}

          {/* Smooth Slow-Mo Quality Dropdown */}
          <div className="flex items-center justify-between px-3 py-2 rounded-xl border border-stone-800 bg-[#050406] text-[11px]">
            <span className="font-bold text-stone-300">Smooth slow-mo</span>
            <select
              value={smoothQuality}
              onChange={(e) => setSmoothQuality(e.target.value as "faster" | "better")}
              className="rounded-lg border border-stone-700 bg-[#0c090a] px-2 py-1 text-[11px] font-bold text-amber-200 outline-none"
            >
              <option value="faster">Faster process</option>
              <option value="better">Better quality</option>
            </select>
          </div>
        </div>
      )}

      {subTab === "velocity" && (
        <div className="grid grid-cols-2 gap-2">
          {VELOCITY_EFFECT_PRESETS.map((fx) => (
            <button
              key={fx.id}
              type="button"
              onClick={() => {
                updateCurvePoints(fx.points);
                setSubTab("curve");
              }}
              className="p-2.5 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300/55 text-left cursor-pointer"
            >
              <p className="text-xs font-extrabold text-amber-200">{fx.label}</p>
              <p className="text-[10px] text-stone-400 mt-0.5">{fx.desc}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
