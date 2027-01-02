import React, { useRef, useState } from "react";
import {
  BarChart3,
  ChevronLeft,
  Download,
  FileText,
  Film,
  Paintbrush,
  Plus,
  Scissors,
  Shapes,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { EditorBlueprint, VectorLayerItem } from "../../../types/editor";
import {
  cleanFillerWordsFromCaptions,
  exportTextTrackToSrt,
  exportTextTrackToVtt,
  parseSubtitleFileToTextOverlays,
  removeTranscriptWordsAndTighten,
} from "../../../engine/pro/interopAndParsers";

interface VectorTranscriptModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  currentTimeSec: number;
  onClose: () => void;
  onUpdateBlueprint: (updater: (prev: EditorBlueprint) => EditorBlueprint) => void;
  onToast: (msg: string) => void;
}

export const VectorTranscriptModal: React.FC<VectorTranscriptModalProps> = ({
  open,
  blueprint,
  currentTimeSec,
  onClose,
  onUpdateBlueprint,
  onToast,
}) => {
  const [tab, setTab] = useState<"vectors" | "doodle" | "charts" | "transcript">("vectors");
  const [shapeColor, setShapeColor] = useState("#e6be7a");
  const [trimEndPct, setTrimEndPct] = useState(100);
  const [repeaterCount, setRepeaterCount] = useState(1);
  const [csvText, setCsvText] = useState("Q1,42\nQ2,78\nQ3,64\nQ4,96");
  const [doodlePoints, setDoodlePoints] = useState<Array<{ x: number; y: number }>>([]);
  const doodleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  if (!open) return null;

  const addVectorLayer = (item: VectorLayerItem) => {
    onUpdateBlueprint((prev) => ({
      ...prev,
      vectorTrack: [...(prev.vectorTrack ?? []), item],
    }));
    onToast(`Added ${item.name} layer`);
  };

  const addParametricShape = (shapeType: VectorLayerItem["shapeType"]) => {
    const startSec = Number(currentTimeSec.toFixed(2));
    addVectorLayer({
      id: `vec_${Date.now()}`,
      kind: "shape",
      name: `Vector ${shapeType}`,
      shapeType,
      startSec,
      endSec: Number(Math.min(blueprint.totalDurationSec, startSec + 3.5).toFixed(2)),
      x: 0,
      y: 0,
      scale: 1,
      rotationDeg: 0,
      fillColor: shapeColor,
      strokeColor: "#ffffff",
      strokeWidth: 4,
      opacity: 0.92,
      trimStartPct: 0,
      trimEndPct,
      repeaterCount,
      dashed: false,
    });
  };

  const addGeneratorOverlay = (
    kind: "letterbox" | "hud" | "weather",
    name: string,
    weatherKind?: VectorLayerItem["weatherKind"],
  ) => {
    addVectorLayer({
      id: `gen_${Date.now()}`,
      kind,
      name,
      startSec: 0,
      endSec: blueprint.totalDurationSec,
      x: 0,
      y: 0,
      scale: 1,
      rotationDeg: 0,
      fillColor: "#e6be7a",
      strokeColor: "#e6be7a",
      strokeWidth: 2,
      opacity: 0.95,
      weatherKind,
      letterboxRatio: "2.39:1",
    });
  };

  const addChartLayer = (shapeType: "bar-chart" | "line-chart" | "pie-chart") => {
    const rows = csvText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, idx) => {
        const [label, rawVal] = l.split(",").map((s) => s.trim());
        return {
          label: label || `Item ${idx + 1}`,
          value: Math.max(1, Number(rawVal) || 25),
          color: idx % 2 === 0 ? "#e6be7a" : "#ff7a36",
        };
      });
    addVectorLayer({
      id: `chart_${Date.now()}`,
      kind: "chart",
      name: `Data ${shapeType}`,
      shapeType,
      startSec: Number(currentTimeSec.toFixed(2)),
      endSec: Number(Math.min(blueprint.totalDurationSec, currentTimeSec + 4).toFixed(2)),
      x: 0,
      y: 0.08,
      scale: 1,
      rotationDeg: 0,
      fillColor: "#e6be7a",
      strokeColor: "#ff7a36",
      strokeWidth: 3,
      opacity: 0.95,
      chartData: rows,
    });
  };

  const handleDoodleStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDrawingRef.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setDoodlePoints([{ x, y }]);
  };

  const handleDoodleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDoodlePoints((prev) => {
      const next = [...prev, { x, y }];
      const ctx = doodleCanvasRef.current?.getContext("2d");
      if (ctx && doodleCanvasRef.current) {
        ctx.clearRect(0, 0, doodleCanvasRef.current.width, doodleCanvasRef.current.height);
        ctx.strokeStyle = shapeColor;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        next.forEach((p, idx) => {
          const px = p.x * doodleCanvasRef.current!.width;
          const py = p.y * doodleCanvasRef.current!.height;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }
      return next;
    });
  };

  const commitDoodle = () => {
    isDrawingRef.current = false;
    if (doodlePoints.length < 3) return;
    addVectorLayer({
      id: `doodle_${Date.now()}`,
      kind: "doodle",
      name: "Hand Doodle Stroke",
      shapeType: "pen",
      startSec: Number(currentTimeSec.toFixed(2)),
      endSec: Number(Math.min(blueprint.totalDurationSec, currentTimeSec + 3).toFixed(2)),
      x: 0,
      y: 0,
      scale: 1,
      rotationDeg: 0,
      fillColor: "transparent",
      strokeColor: shapeColor,
      strokeWidth: 4,
      opacity: 1,
      points: doodlePoints,
    });
  };

  const handleImportSubtitles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSubtitleFileToTextOverlays(text);
    if (parsed.length === 0) {
      onToast("No subtitle cues found in file");
      return;
    }
    onUpdateBlueprint((prev) => ({ ...prev, textTrack: [...prev.textTrack, ...parsed] }));
    onToast(`Imported ${parsed.length} subtitles from ${file.name}`);
  };

  const handleDownloadSubtitle = (ext: "srt" | "vtt") => {
    const content =
      ext === "srt"
        ? exportTextTrackToSrt(blueprint.textTrack)
        : exportTextTrackToVtt(blueprint.textTrack);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(blueprint.title || "captions").replace(/\s+/g, "_")}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[85] max-h-[85vh] overflow-hidden rounded-t-3xl border-t border-[#e6be7a]/35 bg-[#0c090a] text-[#fff6ea] shadow-2xl flex flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} aria-label="Back to editor" className="rounded-lg border border-white/10 bg-white/5 p-1 text-zinc-300">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <Shapes className="h-4 w-4 text-[#e6be7a]" />
          <span className="text-sm font-semibold text-[#e6be7a]">
            Vector Shapes, Doodles, Charts & Transcript Studio
          </span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close Vector Studio" className="p-1 text-zinc-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex gap-1 border-b border-white/10 bg-[#140e0d] px-3 py-2 text-xs">
        {(
          [
            ["vectors", "Vector Shapes & Env"],
            ["doodle", "Doodle Pen"],
            ["charts", "Data Charts (CSV)"],
            ["transcript", "Transcript & SRT/VTT"],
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

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === "vectors" && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="rounded-xl border border-white/10 bg-[#140e0d] p-2.5">
                Fill Color
                <input
                  type="color"
                  value={shapeColor}
                  onChange={(e) => setShapeColor(e.target.value)}
                  className="mt-1 block h-7 w-full rounded bg-transparent"
                />
              </label>
              <label className="rounded-xl border border-white/10 bg-[#140e0d] p-2.5">
                Trim Path ({trimEndPct}%)
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={trimEndPct}
                  onChange={(e) => setTrimEndPct(Number(e.target.value))}
                  className="mt-2 w-full accent-[#e6be7a]"
                />
              </label>
              <label className="rounded-xl border border-white/10 bg-[#140e0d] p-2.5">
                Repeater ({repeaterCount}x)
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={repeaterCount}
                  onChange={(e) => setRepeaterCount(Number(e.target.value))}
                  className="mt-2 w-full accent-[#ff7a36]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {(["rect", "circle", "star", "polygon", "arrow"] as const).map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => addParametricShape(sh)}
                  className="rounded-xl border border-[#e6be7a]/30 bg-[#140e0d] px-3 py-2 text-xs capitalize text-white hover:border-[#e6be7a]"
                >
                  <Plus className="mr-1 inline h-3 w-3 text-[#e6be7a]" /> {sh}
                </button>
              ))}
            </div>

            <div className="border-t border-white/10 pt-3 space-y-2">
              <div className="text-xs font-semibold text-[#e6be7a]">Cinema & Weather Overlay Generators</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addGeneratorOverlay("letterbox", "2.39:1 Cinema Letterbox")}
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs"
                >
                  <Film className="mr-1 inline h-3.5 w-3.5 text-[#e6be7a]" /> 2.39:1 Letterbox
                </button>
                <button
                  type="button"
                  onClick={() => addGeneratorOverlay("hud", "REC Timecode Viewfinder")}
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs"
                >
                  <Sparkles className="mr-1 inline h-3.5 w-3.5 text-[#ff7a36]" /> REC HUD Overlay
                </button>
                {(["rain", "snow", "particles", "embers"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => addGeneratorOverlay("weather", `Weather: ${w}`, w)}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs capitalize"
                  >
                    + {w}
                  </button>
                ))}
              </div>
            </div>

            {(blueprint.vectorTrack ?? []).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-zinc-400">Active Vector / Overlay Layers</div>
                {(blueprint.vectorTrack ?? []).map((v) => (
                  <div key={v.id} className="flex items-center justify-between rounded-lg bg-black/40 px-3 py-1.5 text-xs">
                    <span>{v.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBlueprint((p) => ({
                          ...p,
                          vectorTrack: (p.vectorTrack ?? []).filter((x) => x.id !== v.id),
                        }))
                      }
                      className="text-red-400 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "doodle" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">
                <Paintbrush className="mr-1 inline h-3.5 w-3.5 text-[#e6be7a]" /> Draw freehand brush path below (auto-places on timeline)
              </span>
              <input
                type="color"
                value={shapeColor}
                onChange={(e) => setShapeColor(e.target.value)}
                className="h-7 w-10 rounded bg-transparent"
              />
            </div>
            <canvas
              ref={doodleCanvasRef}
              width={480}
              height={200}
              onPointerDown={handleDoodleStart}
              onPointerMove={handleDoodleMove}
              onPointerUp={commitDoodle}
              className="w-full touch-none rounded-2xl border border-[#e6be7a]/30 bg-[#050406] cursor-crosshair"
            />
          </div>
        )}

        {tab === "charts" && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#e6be7a]">
              <BarChart3 className="mr-1 inline h-4 w-4" /> CSV / Data-Driven Animated Chart Layer
            </div>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={4}
              className="w-full rounded-xl border border-white/15 bg-[#050406] p-3 font-mono text-xs text-white"
            />
            <div className="flex gap-2">
              {(["bar-chart", "line-chart", "pie-chart"] as const).map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => addChartLayer(ct)}
                  className="rounded-xl bg-[#e6be7a] px-3 py-1.5 text-xs font-semibold text-black capitalize"
                >
                  + Add {ct}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "transcript" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <label className="cursor-pointer flex items-center gap-1 rounded-lg border border-[#e6be7a]/40 bg-[#e6be7a]/15 px-2.5 py-1.5 text-xs text-[#e6be7a]">
                  <Upload className="h-3.5 w-3.5" /> Import .SRT / .VTT
                  <input type="file" accept=".srt,.vtt,.txt" onChange={handleImportSubtitles} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => handleDownloadSubtitle("srt")}
                  className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> .SRT
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSubtitle("vtt")}
                  className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs"
                >
                  <FileText className="h-3.5 w-3.5" /> .VTT
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateBlueprint((prev) => {
                    const { cleaned, removedCount } = cleanFillerWordsFromCaptions(prev.textTrack);
                    onToast(`Cleaned ${removedCount} filler words (um/uh/like)`);
                    return { ...prev, textTrack: cleaned };
                  });
                }}
                className="rounded-lg bg-[#ff7a36] px-2.5 py-1.5 text-xs font-semibold text-black"
              >
                <Scissors className="mr-1 inline h-3 w-3" /> Remove Fillers (Um/Uh)
              </button>
            </div>

            {blueprint.textTrack.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#140e0d] p-4 text-center text-xs text-zinc-400">
                Add Captions or import an .SRT / .VTT subtitle file to edit video cuts directly via transcript.
              </div>
            ) : (
              <div className="space-y-1.5">
                {blueprint.textTrack.map((txt) => (
                  <div
                    key={txt.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="mr-2 font-mono text-[10px] text-[#e6be7a]">
                        {txt.startSec.toFixed(1)}s–{txt.endSec.toFixed(1)}s
                      </span>
                      <span className="text-white">{txt.content}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const keep = new Set(
                          blueprint.textTrack.filter((x) => x.id !== txt.id).map((x) => x.id),
                        );
                        onUpdateBlueprint((prev) => removeTranscriptWordsAndTighten(prev, keep));
                        onToast("Deleted transcript segment & tightened timeline");
                      }}
                      className="rounded bg-red-500/20 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/30"
                    >
                      Cut Segment
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
