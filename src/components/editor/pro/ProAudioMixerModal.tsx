import React, { useMemo, useRef, useState } from "react";
import {
  Activity,
  AudioWaveform,
  ChevronLeft,
  Download,
  Mic,
  Music,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { AudioDspConfig, AudioTrackItem, EditorBlueprint } from "../../../types/editor";
import {
  calculateTapTempoBpm,
  EQ_BAND_FREQS_HZ,
  renderProceduralAudioMixBytes,
  scanAudioCopyrightRisk,
} from "../../../engine/pro/audioDspEngine";

interface ProAudioMixerModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  onClose: () => void;
  onUpdateBlueprint: (updater: (prev: EditorBlueprint) => EditorBlueprint) => void;
  onAddVisualizerLayer: (style: "bars" | "wave" | "radial") => void;
}

export const ProAudioMixerModal: React.FC<ProAudioMixerModalProps> = ({
  open,
  blueprint,
  onClose,
  onUpdateBlueprint,
  onAddVisualizerLayer,
}) => {
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(
    blueprint.audioTrack[0]?.id ?? null,
  );
  const [tapsMs, setTapsMs] = useState<number[]>([]);
  const [tapBpm, setTapBpm] = useState(120);
  const [metronomeActive, setMetronomeActive] = useState(false);
  const [copyrightReport, setCopyrightReport] = useState<ReturnType<typeof scanAudioCopyrightRisk> | null>(null);
  const metronomeTimerRef = useRef<number | null>(null);

  const activeTrack: AudioTrackItem | null = useMemo(
    () =>
      blueprint.audioTrack.find((a) => a.id === selectedTrackId) ??
      blueprint.audioTrack[0] ??
      null,
    [blueprint.audioTrack, selectedTrackId],
  );

  if (!open) return null;

  const patchTrackDsp = (trackId: string, patch: Partial<AudioDspConfig>) => {
    onUpdateBlueprint((prev) => ({
      ...prev,
      audioTrack: prev.audioTrack.map((a) =>
        a.id === trackId ? { ...a, dsp: { ...(a.dsp ?? {}), ...patch } } : a,
      ),
    }));
  };

  const patchTrack = (trackId: string, patch: Partial<AudioTrackItem>) => {
    onUpdateBlueprint((prev) => ({
      ...prev,
      audioTrack: prev.audioTrack.map((a) => (a.id === trackId ? { ...a, ...patch } : a)),
    }));
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const next = [...tapsMs.filter((t) => now - t < 3500), now];
    setTapsMs(next);
    const bpm = calculateTapTempoBpm(next);
    setTapBpm(bpm);
    if (activeTrack && next.length >= 3) {
      const interval = 60 / bpm;
      const beats: number[] = [];
      for (let t = 0; t < activeTrack.durationSec; t += interval) {
        beats.push(Number(t.toFixed(3)));
      }
      patchTrack(activeTrack.id, { beatTimestampsSec: beats });
    }
  };

  const toggleMetronome = () => {
    if (metronomeActive) {
      if (metronomeTimerRef.current) window.clearInterval(metronomeTimerRef.current);
      metronomeTimerRef.current = null;
      setMetronomeActive(false);
      return;
    }
    setMetronomeActive(true);
    const ctx = new AudioContext();
    const playClick = () => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.value = 1040;
      g.gain.setValueAtTime(0.18, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    };
    playClick();
    metronomeTimerRef.current = window.setInterval(playClick, Math.round(60000 / Math.max(40, tapBpm)));
  };

  const handleExportWavStems = () => {
    const wavBytes = renderProceduralAudioMixBytes(
      blueprint.audioTrack,
      blueprint.totalDurationSec,
      44100,
    );
    const wavCopy = new Uint8Array(wavBytes.byteLength);
    wavCopy.set(wavBytes);
    const blob = new Blob([wavCopy.buffer], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(blueprint.title || "velox_audio").replace(/\s+/g, "_")}_master.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const eqBands = activeTrack?.dsp?.eqBandsDb ?? [0, 0, 0, 0, 0];

  return (
    <div className="fixed inset-x-0 bottom-0 z-[85] max-h-[84vh] overflow-hidden rounded-t-3xl border-t border-[#e6be7a]/35 bg-[#0c090a] text-[#fff6ea] shadow-2xl flex flex-col">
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
          <AudioWaveform className="h-4 w-4 text-[#e6be7a]" />
          <span className="text-sm font-semibold text-[#e6be7a]">
            Pro Multi-Bus Audio Mixer & DSP
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportWavStems}
            className="flex items-center gap-1 rounded-lg border border-[#e6be7a]/40 bg-[#e6be7a]/15 px-2.5 py-1 text-[11px] font-medium text-[#e6be7a]"
          >
            <Download className="h-3 w-3" /> Export .WAV
          </button>
          <button
            type="button"
            onClick={() => setCopyrightReport(scanAudioCopyrightRisk(blueprint.audioTrack))}
            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200"
          >
            Copyright Scan
          </button>
          <button type="button" onClick={onClose} aria-label="Close Mixer" className="p-1 text-zinc-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Track Channel Strips */}
        {blueprint.audioTrack.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#140e0d] p-4 text-center text-xs text-zinc-400">
            No audio clips on timeline yet. Add sound, voiceover, or extract audio to mix stems & EQ.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {blueprint.audioTrack.map((track) => {
              const isSel = activeTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  onClick={() => setSelectedTrackId(track.id)}
                  className={`cursor-pointer rounded-xl border p-3 space-y-2 transition ${
                    isSel
                      ? "border-[#e6be7a] bg-[#1a1110]"
                      : "border-white/10 bg-[#140e0d]"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-white">
                      <Music className="mr-1.5 inline h-3.5 w-3.5 text-[#e6be7a]" />
                      {track.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          patchTrackDsp(track.id, { muted: !track.dsp?.muted });
                        }}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          track.dsp?.muted ? "bg-red-500 text-white" : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {track.dsp?.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          patchTrackDsp(track.id, { solo: !track.dsp?.solo });
                        }}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          track.dsp?.solo ? "bg-[#e6be7a] text-black" : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        S
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
                    <label>
                      Gain ({Math.round(track.volume * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.05}
                        value={track.volume}
                        onChange={(e) => patchTrack(track.id, { volume: Number(e.target.value) })}
                        className="w-full accent-[#e6be7a]"
                      />
                    </label>
                    <label>
                      Pan ({(track.dsp?.pan ?? 0).toFixed(2)})
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={track.dsp?.pan ?? 0}
                        onChange={(e) => patchTrackDsp(track.id, { pan: Number(e.target.value) })}
                        className="w-full accent-[#ff7a36]"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 5-Band Parametric EQ & DSP Switches for Active Track */}
        {activeTrack && (
          <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#e6be7a]">
                <Sliders className="mr-1 inline h-3.5 w-3.5" /> 5-Band Parametric EQ & Stem Isolation
              </span>
              <select
                value={activeTrack.dsp?.stemFilter ?? "full"}
                onChange={(e) =>
                  patchTrackDsp(activeTrack.id, {
                    stemFilter: e.target.value as AudioDspConfig["stemFilter"],
                  })
                }
                className="rounded-lg border border-white/15 bg-black/60 px-2 py-1 text-[11px] text-[#e6be7a]"
              >
                <option value="full">Stem: Full Mix</option>
                <option value="vocals">Stem: Vocals Only</option>
                <option value="drums">Stem: Drums & Perc</option>
                <option value="bass">Stem: Sub Bass</option>
                <option value="instrumental">Stem: Instrumental</option>
              </select>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {EQ_BAND_FREQS_HZ.map((freq, idx) => (
                <label key={freq} className="text-center text-[10px] text-zinc-400">
                  <div>{freq >= 1000 ? `${freq / 1000}kHz` : `${freq}Hz`}</div>
                  <div className="font-mono text-[#e6be7a]">{eqBands[idx] > 0 ? `+${eqBands[idx]}` : eqBands[idx]}dB</div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={eqBands[idx]}
                    onChange={(e) => {
                      const next = [...eqBands] as [number, number, number, number, number];
                      next[idx] = Number(e.target.value);
                      patchTrackDsp(activeTrack.id, { eqBandsDb: next });
                    }}
                    className="mt-1 w-full accent-[#ff7a36]"
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                { key: "compressor" as const, label: "Compressor" },
                { key: "deEsser" as const, label: "De-Esser" },
                { key: "noiseGate" as const, label: "Noise Gate" },
                { key: "autoDucking" as const, label: "Auto-Ducking" },
                { key: "normalizeLufs" as const, label: "-14 LUFS Norm" },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => patchTrackDsp(activeTrack.id, { [key]: !activeTrack.dsp?.[key] })}
                  className={`rounded-lg px-2.5 py-1 ${
                    activeTrack.dsp?.[key]
                      ? "bg-[#e6be7a] text-black font-semibold"
                      : "bg-white/5 text-zinc-300"
                  }`}
                >
                  {label}
                </button>
              ))}
              <select
                value={activeTrack.dsp?.reverbPreset ?? "none"}
                onChange={(e) =>
                  patchTrackDsp(activeTrack.id, {
                    reverbPreset: e.target.value as AudioDspConfig["reverbPreset"],
                  })
                }
                className="rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-[11px] text-zinc-200"
              >
                <option value="none">Reverb: Dry</option>
                <option value="room">Studio Room</option>
                <option value="hall">Concert Hall</option>
                <option value="cathedral">Cathedral</option>
                <option value="muffled">Muffled Party Next Door</option>
              </select>
            </div>
          </div>
        )}

        {/* Tap Tempo, Metronome & Spectrum Visualizer */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#e6be7a]">Tap-Tempo & Metronome</div>
              <div className="text-[11px] text-zinc-400">Live BPM: {tapBpm} BPM</div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleTapTempo}
                className="rounded-lg bg-[#ff7a36] px-3 py-1.5 text-xs font-semibold text-black"
              >
                TAP BEAT
              </button>
              <button
                type="button"
                onClick={toggleMetronome}
                className={`rounded-lg px-2.5 py-1.5 text-xs ${
                  metronomeActive ? "bg-emerald-500 text-black font-semibold" : "bg-white/10 text-zinc-200"
                }`}
              >
                <Mic className="mr-1 inline h-3 w-3" />
                {metronomeActive ? "Stop" : "Click"}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#e6be7a]">Audio Spectrum Layer</div>
              <div className="text-[11px] text-zinc-400">Add live reactive visualizer to canvas</div>
            </div>
            <div className="flex gap-1">
              {(["bars", "wave", "radial"] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onAddVisualizerLayer(style)}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] capitalize text-white hover:border-[#e6be7a]"
                >
                  <Activity className="mr-1 inline h-3 w-3 text-[#e6be7a]" />
                  {style}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Copyright Scan Report */}
        {copyrightReport && (
          <div className="rounded-xl border border-white/10 bg-black/50 p-3 space-y-1.5 text-xs">
            <div className="font-semibold text-[#e6be7a]">Pre-Publish Copyright Safety Scan</div>
            {copyrightReport.length === 0 ? (
              <div className="text-zinc-400">No external music tracks detected — 100% cleared.</div>
            ) : (
              copyrightReport.map((r) => (
                <div key={r.trackId} className="flex items-center justify-between rounded bg-white/5 px-2.5 py-1.5">
                  <span className="truncate">{r.label}</span>
                  <span className={`flex items-center gap-1 text-[11px] ${r.risk === "safe" ? "text-emerald-400" : "text-amber-300"}`}>
                    {r.risk === "safe" ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                    {r.reason}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
