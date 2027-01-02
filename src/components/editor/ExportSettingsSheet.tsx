import React from "react";
import { Download, Film, Gauge, HardDrive, QrCode, SlidersHorizontal, X } from "lucide-react";
import type { EditorAspectRatio } from "../../types/editor";
import {
  estimateFileSizeMb,
  getExportDimensions,
  type ExportBitratePreset,
  type ExportFps,
  type ExportResolution,
} from "../../engine/localVideoExporter";

interface ExportSettingsSheetProps {
  open: boolean;
  projectTitle: string;
  aspectRatio: EditorAspectRatio;
  durationSec: number;
  resolution: ExportResolution;
  fps: ExportFps;
  bitratePreset: ExportBitratePreset;
  proxyPreview: boolean;
  aiUhd?: boolean;
  onToggleAiUhd?: () => void;
  onChangeResolution: (res: ExportResolution) => void;
  onChangeFps: (fps: ExportFps) => void;
  onChangeBitratePreset: (preset: ExportBitratePreset) => void;
  onToggleProxyPreview: () => void;
  onClose: () => void;
  onConfirmExport: () => void;
  onBuildQr?: () => void;
  onExportGif?: () => void;
  onExportWav?: () => void;
  onExportStillPng?: () => void;
}

const RESOLUTIONS: ExportResolution[] = ["480p", "720p", "1080p", "2K", "4K"];
const FPS_LIST: ExportFps[] = [24, 30, 60];
const BITRATES: Array<{ id: ExportBitratePreset; label: string; sub: string }> = [
  { id: "low", label: "Low", sub: "Smaller file" },
  { id: "recommended", label: "Recommended", sub: "Balanced" },
  { id: "high", label: "High", sub: "Max detail" },
];
const CODECS = ["H.264", "HEVC", "VP9", "AV1"] as const;
const RATE_MODES = ["VBR", "CBR", "CRF"] as const;

export const ExportSettingsSheet: React.FC<ExportSettingsSheetProps> = ({
  open,
  projectTitle,
  aspectRatio,
  durationSec,
  resolution,
  fps,
  bitratePreset,
  proxyPreview,
  aiUhd = false,
  onToggleAiUhd,
  onChangeResolution,
  onChangeFps,
  onChangeBitratePreset,
  onToggleProxyPreview,
  onClose,
  onConfirmExport,
  onBuildQr,
  onExportGif,
  onExportWav,
  onExportStillPng,
}) => {
  const [codec, setCodec] = React.useState<(typeof CODECS)[number]>("H.264");
  const [rateMode, setRateMode] = React.useState<(typeof RATE_MODES)[number]>("VBR");
  const [alphaWebm, setAlphaWebm] = React.useState(false);

  if (!open) return null;

  const dims = getExportDimensions(resolution, aspectRatio);
  const estMb = estimateFileSizeMb(Math.max(0.5, durationSec), resolution, bitratePreset);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
      data-testid="export-settings-sheet"
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t sm:border border-amber-300/45 bg-[#0c090a] shadow-[0_-18px_48px_rgba(0,0,0,0.85)] px-4 pt-3 pb-6 pb-safe space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="mx-auto w-10 h-1 rounded-full bg-stone-700" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Export Settings
            </h2>
            <p className="text-[11px] text-stone-400 truncate max-w-[210px]">
              {projectTitle} · {dims.width}×{dims.height} · {durationSec.toFixed(1)}s
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onBuildQr && (
              <button
                type="button"
                data-testid="export-build-qr-btn"
                onClick={onBuildQr}
                className="neon-btn neon-btn-amber px-2.5 h-8 rounded-xl text-[11px] font-black flex items-center gap-1"
              >
                <QrCode className="w-3.5 h-3.5" />
                Build QR
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export settings"
              className="neon-btn neon-btn-slate w-8 h-8 rounded-xl flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Resolution + AI UHD */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
              <Film className="w-3.5 h-3.5" />
              Resolution
            </div>
            <div className="flex items-center gap-1.5">
              {onToggleAiUhd && (
                <button
                  type="button"
                  data-testid="export-ai-uhd-btn"
                  onClick={() => {
                    onToggleAiUhd();
                    if (!aiUhd) {
                      onChangeResolution("4K");
                      onChangeBitratePreset("high");
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                    aiUhd
                      ? "border-amber-300 bg-gradient-to-r from-amber-400/30 to-orange-500/25 text-amber-100 shadow-[0_0_12px_rgba(230,190,122,0.35)]"
                      : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-amber-300/40"
                  }`}
                >
                  AI UHD {aiUhd ? "ON" : "OFF"}
                </button>
              )}
              {onExportGif && (
                <button
                  type="button"
                  onClick={onExportGif}
                  className="px-2 py-1 rounded-lg border border-stone-800 bg-[#140e0d] text-[10px] font-extrabold text-amber-200 hover:border-amber-300/40 cursor-pointer"
                >
                  GIF
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {RESOLUTIONS.map((res) => (
              <button
                key={res}
                type="button"
                data-testid={`export-res-${res}`}
                onClick={() => onChangeResolution(res)}
                className={`py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                  resolution === res
                    ? "border-amber-300 bg-gradient-to-br from-amber-400/28 to-orange-500/20 text-white shadow-[0_0_14px_rgba(230,190,122,0.28)]"
                    : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-stone-700"
                }`}
              >
                {res}
              </button>
            ))}
          </div>
        </section>

        {/* Frame Rate */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            <Gauge className="w-3.5 h-3.5" />
            Frame Rate
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FPS_LIST.map((rate) => (
              <button
                key={rate}
                type="button"
                data-testid={`export-fps-${rate}`}
                onClick={() => onChangeFps(rate)}
                className={`py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                  fps === rate
                    ? "border-amber-300 bg-amber-400/22 text-white shadow-[0_0_12px_rgba(230,190,122,0.22)]"
                    : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-stone-700"
                }`}
              >
                {rate} fps
              </button>
            ))}
          </div>
        </section>

        {/* Bitrate / Code Rate */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Bitrate / Code Rate
          </div>
          <div className="grid grid-cols-3 gap-2">
            {BITRATES.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`export-bitrate-${preset.id}`}
                onClick={() => onChangeBitratePreset(preset.id)}
                className={`py-2 rounded-xl border text-center transition cursor-pointer ${
                  bitratePreset === preset.id
                    ? "border-amber-300 bg-amber-400/22 text-white shadow-[0_0_12px_rgba(230,190,122,0.22)]"
                    : "border-stone-800 bg-[#140e0d] text-stone-300 hover:border-stone-700"
                }`}
              >
                <span className="block text-xs font-extrabold">{preset.label}</span>
                <span className="block text-[9px] text-stone-400">{preset.sub}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Pro Codec, Rate Control & Transparent Alpha */}
        <section className="rounded-2xl border border-stone-800 bg-[#140e0d] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1">
              {CODECS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCodec(c)}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    codec === c ? "bg-[#e6be7a] text-black" : "bg-black/40 text-stone-300"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              {RATE_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRateMode(m)}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    rateMode === m ? "bg-[#ff7a36] text-black" : "bg-black/40 text-stone-300"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/5 text-[10px]">
            <button
              type="button"
              onClick={() => setAlphaWebm((v) => !v)}
              className={`rounded-lg px-2 py-1 ${
                alphaWebm ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/50" : "bg-black/40 text-stone-400"
              }`}
            >
              Alpha Transparency {alphaWebm ? "ON" : "OFF"}
            </button>
            <div className="flex gap-1.5">
              {onExportWav && (
                <button
                  type="button"
                  onClick={onExportWav}
                  className="rounded-lg bg-white/10 px-2 py-1 text-amber-200 hover:bg-white/20"
                >
                  .WAV Audio
                </button>
              )}
              {onExportGif && (
                <button
                  type="button"
                  onClick={onExportGif}
                  className="rounded-lg bg-white/10 px-2 py-1 text-amber-200 hover:bg-white/20"
                >
                  Animated .GIF
                </button>
              )}
              {onExportStillPng && (
                <button
                  type="button"
                  onClick={onExportStillPng}
                  className="rounded-lg bg-white/10 px-2 py-1 text-amber-200 hover:bg-white/20"
                >
                  Still .PNG
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Estimated File Size + Smart Proxy Preview */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-[#050406] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <span className="block text-[10px] uppercase tracking-wider text-stone-400 font-bold">
                Estimated File Size ({codec} · {rateMode})
              </span>
              <span
                data-testid="estimated-size-mb"
                className="text-sm font-mono font-black text-amber-200"
              >
                ~{estMb.toFixed(1)} MB
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleProxyPreview}
            className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-bold cursor-pointer transition ${
              proxyPreview
                ? "border-emerald-400/70 bg-emerald-500/18 text-emerald-200"
                : "border-stone-800 bg-[#140e0d] text-stone-400"
            }`}
          >
            Proxy {proxyPreview ? "720p ON" : "OFF"}
          </button>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          data-testid="confirm-export-device-btn"
          onClick={onConfirmExport}
          className="w-full py-3.5 rounded-2xl text-sm font-black tracking-wide text-[#050406] flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(230,190,122,0.38)] active:scale-[0.99] transition cursor-pointer"
          style={{
            background: "linear-gradient(135deg, #fff4cf 0%, #e6be7a 45%, #ff7a36 100%)",
          }}
        >
          <Download className="w-4 h-4" />
          Export to Device
        </button>
      </div>
    </div>
  );
};
