import React, { useMemo, useState } from "react";
import {
  Activity,
  ChevronLeft,
  Download,
  Eye,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import type { ColorAdjustments, EditorBlueprint, ProColorGrading, VideoClip } from "../../../types/editor";
import {
  CAMERA_LOG_CST_PRESETS,
  computeVideoScopes,
  exportGradeToCubeLut,
  HSL_BAND_CHANNELS,
} from "../../../engine/pro/colorGradingEngine";
import { DEFAULT_COLOR_ADJUSTMENTS } from "../../../engine/shaders";

interface ProColorScopesModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  selectedClip: VideoClip | null;
  onClose: () => void;
  onUpdateClip: (clipId: string, updater: (c: VideoClip) => VideoClip) => void;
  onUpdateBlueprint: (updater: (prev: EditorBlueprint) => EditorBlueprint) => void;
  onBatchApplyColorToAll: (adj: ColorAdjustments) => void;
}

export const ProColorScopesModal: React.FC<ProColorScopesModalProps> = ({
  open,
  blueprint,
  selectedClip,
  onClose,
  onUpdateClip,
  onUpdateBlueprint,
  onBatchApplyColorToAll,
}) => {
  const [tab, setTab] = useState<"wheels" | "hsl" | "film" | "scopes">("wheels");
  const [activeHslBand, setActiveHslBand] = useState<string>("red");

  const targetClip = selectedClip ?? blueprint.videoTrack[0] ?? null;
  const adj: ColorAdjustments = targetClip?.adjustments ?? DEFAULT_COLOR_ADJUSTMENTS;
  const pro: ProColorGrading = adj.proGrading ?? {};

  // Generate deterministic live scopes preview from current grading curve & wheel params
  const scopes = useMemo(() => {
    const w = 64;
    const h = 36;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const exp = (adj.exposure ?? 0) * 65;
    const con = adj.contrast ?? 1;
    const sat = adj.saturation ?? 1;
    const liftLuma = (pro.lift?.luma ?? 0) * 40;
    const gainLuma = (pro.gain?.luma ?? 0) * 40;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const baseR = (x / w) * 235 + exp + liftLuma + gainLuma * (x / w);
        const baseG = ((x + y) / (w + h)) * 220 + exp + (adj.tint ?? 0) * 20;
        const baseB = (1 - x / w) * 210 + exp - (adj.temperature ?? 0) * 28;
        const lum = 0.2126 * baseR + 0.7152 * baseG + 0.0722 * baseB;
        const applyC = (v: number) => Math.max(0, Math.min(255, ((lum + (v - lum) * sat - 128) * con + 128)));
        rgba[idx] = applyC(baseR);
        rgba[idx + 1] = applyC(baseG);
        rgba[idx + 2] = applyC(baseB);
        rgba[idx + 3] = 255;
      }
    }
    return computeVideoScopes(rgba, w, h);
  }, [adj, pro]);

  if (!open || !targetClip) return null;

  const patchPro = (patch: Partial<ProColorGrading>) => {
    onUpdateClip(targetClip.id, (c) => ({
      ...c,
      adjustments: {
        ...c.adjustments,
        proGrading: { ...(c.adjustments.proGrading ?? {}), ...patch },
      },
    }));
  };

  const patchWheel = (
    wheel: "lift" | "gamma" | "gain" | "offset",
    field: "hue" | "sat" | "luma",
    val: number,
  ) => {
    const current = pro[wheel] ?? { hue: 0, sat: 0, luma: 0 };
    patchPro({ [wheel]: { ...current, [field]: val } });
  };

  const handleExportCubeLut = () => {
    const cubeText = exportGradeToCubeLut(adj, `${blueprint.title}_${targetClip.label}`, 17);
    const blob = new Blob([cubeText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(targetClip.label || "velox_grade").replace(/\s+/g, "_")}.cube`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const hslBandValues = pro.hslBands?.[activeHslBand] ?? { hue: 0, sat: 0, lum: 0 };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[85] max-h-[84vh] overflow-hidden rounded-t-3xl border-t border-[#e6be7a]/35 bg-[#0c090a] text-[#fff6ea] shadow-2xl flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to editor"
            className="rounded-lg border border-white/10 bg-white/5 p-1 text-zinc-300 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <Palette className="h-4 w-4 text-[#e6be7a]" />
          <span className="text-sm font-semibold text-[#e6be7a]">
            Pro Color & Scopes — {targetClip.label}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportCubeLut}
            className="flex items-center gap-1 rounded-lg border border-[#e6be7a]/40 bg-[#e6be7a]/15 px-2.5 py-1 text-[11px] font-medium text-[#e6be7a]"
          >
            <Download className="h-3 w-3" /> .CUBE
          </button>
          <button
            type="button"
            onClick={() => onBatchApplyColorToAll(adj)}
            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200 hover:border-[#e6be7a]/50"
          >
            Apply All
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pro Color"
            className="rounded-lg p-1 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Diagnostic Monitor Toggles + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#140e0d] px-3 py-2 text-xs">
        <div className="flex gap-1">
          {(
            [
              ["wheels", "Color Wheels & Log"],
              ["hsl", "8-Ch HSL & Split"],
              ["film", "Film & Presence"],
              ["scopes", "Live Video Scopes"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-2.5 py-1 font-medium ${
                tab === id
                  ? "bg-gradient-to-r from-[#ff2814]/80 to-[#e6be7a]/30 text-white border border-[#e6be7a]/40"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() =>
              onUpdateBlueprint((p) => ({
                ...p,
                diagnosticMode: p.diagnosticMode === "false-color" ? "none" : "false-color",
              }))
            }
            className={`rounded-md px-2 py-1 ${
              blueprint.diagnosticMode === "false-color"
                ? "bg-[#ff7a36] text-black font-semibold"
                : "bg-white/5 text-zinc-300"
            }`}
          >
            False Color
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateBlueprint((p) => ({
                ...p,
                diagnosticMode: p.diagnosticMode === "zebra" ? "none" : "zebra",
              }))
            }
            className={`rounded-md px-2 py-1 ${
              blueprint.diagnosticMode === "zebra"
                ? "bg-[#e6be7a] text-black font-semibold"
                : "bg-white/5 text-zinc-300"
            }`}
          >
            Zebra
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateBlueprint((p) => ({
                ...p,
                compareWipePct: p.compareWipePct == null ? 50 : null,
              }))
            }
            className={`rounded-md px-2 py-1 ${
              blueprint.compareWipePct != null
                ? "bg-[#ff2814] text-white font-semibold"
                : "bg-white/5 text-zinc-300"
            }`}
          >
            <Eye className="mr-1 inline h-3 w-3" /> Wipe
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === "wheels" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs text-zinc-300">
                Camera Log CST:
                <select
                  value={pro.cameraLog ?? "none"}
                  onChange={(e) =>
                    patchPro({ cameraLog: e.target.value as ProColorGrading["cameraLog"] })
                  }
                  className="ml-2 rounded-lg border border-white/15 bg-[#140e0d] px-2.5 py-1 text-xs text-[#e6be7a]"
                >
                  {CAMERA_LOG_CST_PRESETS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => patchPro({ lift: undefined, gamma: undefined, gain: undefined, offset: undefined, cameraLog: "none" })}
                className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" /> Reset Wheels
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(["lift", "gamma", "gain", "offset"] as const).map((wheel) => {
                const val = pro[wheel] ?? { hue: 0, sat: 0, luma: 0 };
                return (
                  <div
                    key={wheel}
                    className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#e6be7a]">
                      <span>{wheel}</span>
                      <span
                        className="h-3 w-3 rounded-full border border-white/30"
                        style={{
                          backgroundColor: `hsl(${val.hue}, ${Math.round(val.sat * 100)}%, ${50 + val.luma * 25}%)`,
                        }}
                      />
                    </div>
                    <label className="block text-[10px] text-zinc-400">
                      Hue ({Math.round(val.hue)}°)
                      <input
                        type="range"
                        min={0}
                        max={360}
                        value={val.hue}
                        onChange={(e) => patchWheel(wheel, "hue", Number(e.target.value))}
                        className="w-full accent-[#e6be7a]"
                      />
                    </label>
                    <label className="block text-[10px] text-zinc-400">
                      Tint Mix ({Math.round(val.sat * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={val.sat}
                        onChange={(e) => patchWheel(wheel, "sat", Number(e.target.value))}
                        className="w-full accent-[#ff7a36]"
                      />
                    </label>
                    <label className="block text-[10px] text-zinc-400">
                      Master Luma ({val.luma.toFixed(2)})
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={val.luma}
                        onChange={(e) => patchWheel(wheel, "luma", Number(e.target.value))}
                        className="w-full accent-white"
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "hsl" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {HSL_BAND_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveHslBand(ch.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ${
                    activeHslBand === ch.id
                      ? "border border-[#e6be7a] bg-white/10 text-white"
                      : "border border-white/10 bg-[#140e0d] text-zinc-400"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: ch.color }} />
                  {ch.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-white/10 bg-[#140e0d] p-3">
              {(["hue", "sat", "lum"] as const).map((field) => (
                <label key={field} className="text-xs text-zinc-300 capitalize">
                  {activeHslBand} {field}: {hslBandValues[field].toFixed(2)}
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={hslBandValues[field]}
                    onChange={(e) =>
                      patchPro({
                        hslBands: {
                          ...(pro.hslBands ?? {}),
                          [activeHslBand]: { ...hslBandValues, [field]: Number(e.target.value) },
                        },
                      })
                    }
                    className="mt-1 w-full accent-[#e6be7a]"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-xl border border-white/10 bg-[#140e0d] p-3">
              <label className="text-[11px] text-zinc-300">
                Highlights Hue ({Math.round(pro.splitHighlightHue ?? 40)}°)
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={pro.splitHighlightHue ?? 40}
                  onChange={(e) => patchPro({ splitHighlightHue: Number(e.target.value) })}
                  className="w-full accent-[#e6be7a]"
                />
              </label>
              <label className="text-[11px] text-zinc-300">
                Highlights Mix ({Math.round((pro.splitHighlightSat ?? 0) * 100)}%)
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={pro.splitHighlightSat ?? 0}
                  onChange={(e) => patchPro({ splitHighlightSat: Number(e.target.value) })}
                  className="w-full accent-[#ff7a36]"
                />
              </label>
              <label className="text-[11px] text-zinc-300">
                Shadow Hue ({Math.round(pro.splitShadowHue ?? 210)}°)
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={pro.splitShadowHue ?? 210}
                  onChange={(e) => patchPro({ splitShadowHue: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </label>
              <label className="text-[11px] text-zinc-300">
                Shadow Mix ({Math.round((pro.splitShadowSat ?? 0) * 100)}%)
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={pro.splitShadowSat ?? 0}
                  onChange={(e) => patchPro({ splitShadowSat: Number(e.target.value) })}
                  className="w-full accent-sky-400"
                />
              </label>
            </div>
          </div>
        )}

        {tab === "film" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              { key: "clarity" as const, label: "Clarity & Micro-Contrast", min: -1, max: 1 },
              { key: "dehaze" as const, label: "Atmospheric Dehaze", min: -1, max: 1 },
              { key: "vibrance" as const, label: "Skin-Safe Vibrance", min: -1, max: 1 },
              { key: "fade" as const, label: "Matte Black Fade Lift", min: 0, max: 1 },
              { key: "halation" as const, label: "35mm Film Halation", min: 0, max: 1 },
              { key: "bloom" as const, label: "Pro-Mist Highlight Bloom", min: 0, max: 1 },
              { key: "bleachBypass" as const, label: "Bleach Bypass", min: 0, max: 1 },
            ].map(({ key, label, min, max }) => (
              <label
                key={key}
                className="rounded-xl border border-white/10 bg-[#140e0d] p-3 text-xs text-zinc-300"
              >
                <div className="flex justify-between">
                  <span>{label}</span>
                  <span className="font-mono text-[#e6be7a]">{(pro[key] ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={0.05}
                  value={pro[key] ?? 0}
                  onChange={(e) => patchPro({ [key]: Number(e.target.value) })}
                  className="mt-1.5 w-full accent-[#ff7a36]"
                />
              </label>
            ))}
          </div>
        )}

        {tab === "scopes" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Waveform */}
            <div className="rounded-xl border border-white/10 bg-[#050406] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#e6be7a]">
                <span><Activity className="mr-1 inline h-3 w-3" /> Luma Waveform</span>
                <span className="text-zinc-400">Hi Clip {scopes.clippedHighlightPct}%</span>
              </div>
              <svg viewBox="0 0 192 80" className="h-24 w-full rounded bg-black/80">
                {scopes.waveformCols.map((col, idx) => (
                  <line
                    key={idx}
                    x1={idx * 4 + 2}
                    x2={idx * 4 + 2}
                    y1={80 - col.maxLuma * 76}
                    y2={80 - col.minLuma * 76}
                    stroke="#e6be7a"
                    strokeWidth="2.4"
                    strokeOpacity="0.85"
                  />
                ))}
              </svg>
            </div>

            {/* RGB Parade */}
            <div className="rounded-xl border border-white/10 bg-[#050406] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#e6be7a]">
                <span><Sliders className="mr-1 inline h-3 w-3" /> RGB Parade</span>
                <span className="text-zinc-400">Lo Crush {scopes.crushedShadowPct}%</span>
              </div>
              <svg viewBox="0 0 144 80" className="h-24 w-full rounded bg-black/80">
                {scopes.paradeCols.map((c, idx) => (
                  <g key={idx}>
                    <rect x={idx} y={80 - c.rAvg * 75} width="1" height={c.rAvg * 75} fill="#ef4444" opacity="0.8" />
                    <rect x={48 + idx} y={80 - c.gAvg * 75} width="1" height={c.gAvg * 75} fill="#22c55e" opacity="0.8" />
                    <rect x={96 + idx} y={80 - c.bAvg * 75} width="1" height={c.bAvg * 75} fill="#3b82f6" opacity="0.8" />
                  </g>
                ))}
              </svg>
            </div>

            {/* Vectorscope + Skin Line */}
            <div className="rounded-xl border border-white/10 bg-[#050406] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#e6be7a]">
                <span><Sparkles className="mr-1 inline h-3 w-3" /> Vectorscope</span>
                <span className="text-zinc-400">Skin Line Active</span>
              </div>
              <svg viewBox="0 0 100 100" className="mx-auto h-24 w-24 rounded-full bg-black/80 border border-white/10">
                <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.12)" />
                <line x1="50" y1="50" x2="28" y2="20" stroke="#e6be7a" strokeDasharray="2 2" strokeWidth="0.9" />
                {scopes.vectorPoints.slice(0, 120).map((pt, i) => (
                  <circle
                    key={i}
                    cx={pt.x * 100}
                    cy={pt.y * 100}
                    r="1.4"
                    fill={`rgb(${pt.r},${pt.g},${pt.b})`}
                  />
                ))}
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
