import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { evaluateBlueprintFrame } from "../lib/previewEngine";
import { formatTimecodeMs } from "../lib/timeBudgets";
import type { UniversalEditBlueprint } from "../types/blueprint";

interface BlueprintPreviewPlayerProps {
  blueprint: UniversalEditBlueprint;
  compact?: boolean;
}

export const BlueprintPreviewPlayer: React.FC<BlueprintPreviewPlayerProps> = ({
  blueprint,
  compact = false,
}) => {
  const [timeMs, setTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTriggeredBeatRef = useRef<number>(-1);

  const durationMs = Math.max(1000, blueprint.canvas.durationMs);
  const isPortrait = blueprint.canvas.height >= blueprint.canvas.width;

  const assetMap = useMemo(
    () => new Map(blueprint.mediaRegistry.map((a) => [a.assetId, a])),
    [blueprint.mediaRegistry],
  );

  // Reset playhead when blueprint switches
  useEffect(() => {
    setTimeMs(0);
    setIsPlaying(false);
    lastTriggeredBeatRef.current = -1;
  }, [blueprint.projectId, blueprint.versionNumber]);

  const playBeatPulse = (isDrop: boolean) => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") void ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isDrop ? "triangle" : "sine";
      const now = ctx.currentTime;
      osc.frequency.setValueAtTime(isDrop ? 135 : 92, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + (isDrop ? 0.19 : 0.08));
      gain.gain.setValueAtTime(isDrop ? 0.24 : 0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (isDrop ? 0.21 : 0.09));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {
      // Ignore blocked audio context
    }
  };

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = null;
      return;
    }

    const tick = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      setTimeMs((prev) => {
        const next = prev + dt;
        const wrapped = next >= durationMs ? 0 : next;
        if (wrapped < prev) lastTriggeredBeatRef.current = -1;

        for (let i = 0; i < blueprint.audioBeatGrid.beats.length; i++) {
          const b = blueprint.audioBeatGrid.beats[i];
          if (b.timeMs <= wrapped && i > lastTriggeredBeatRef.current) {
            if (b.isDownbeat || b.isDropPeak) {
              playBeatPulse(b.isDropPeak);
            }
            lastTriggeredBeatRef.current = i;
          }
        }
        return wrapped;
      });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, durationMs, blueprint.audioBeatGrid.beats, soundEnabled]);

  const frameState = evaluateBlueprintFrame(blueprint, timeMs);
  const bgAsset = frameState.activeBgClip?.assetId
    ? assetMap.get(frameState.activeBgClip.assetId)
    : blueprint.mediaRegistry.find((a) => a.type === "video" || a.type === "image");
  const bgSrc =
    bgAsset && (bgAsset.uri.startsWith("/src/assets/") || bgAsset.uri.startsWith("http"))
      ? bgAsset.uri
      : "/src/assets/images/clip_drift_night_1798542004652.jpg";

  const firstDropMs =
    blueprint.audioBeatGrid.beats.find((b) => b.isDropPeak)?.timeMs ?? Math.round(durationMs * 0.3);

  const progressPct = Math.min(100, Math.max(0, (timeMs / durationMs) * 100));

  return (
    <div className="space-y-3" data-testid="blueprint-preview-player">
      {/* Preview Viewport */}
      <div
        className={`relative mx-auto overflow-hidden rounded-xl bg-[#050608] border border-white/[0.1] ${
          isPortrait
            ? compact
              ? "aspect-[9/16] w-full max-w-[240px]"
              : "aspect-[9/16] max-h-[460px]"
            : "aspect-video w-full"
        }`}
      >
        {/* Layer 0: BG Video/Image plate with real keyframed scale, rotation & oscillate shake */}
        <img
          src={bgSrc}
          alt={blueprint.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover will-change-transform"
          style={{
            transform: `translate3d(${frameState.shakeX.toFixed(1)}px, ${frameState.shakeY.toFixed(1)}px, 0) scale(${frameState.scale.toFixed(3)}) rotate(${frameState.rotationDeg.toFixed(2)}deg)`,
          }}
        />

        {/* Measured readability scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/35 pointer-events-none" />

        {/* Layer 1: Hero Typography (Text-Behind-Subject stack) */}
        {frameState.activeTextClip?.text && frameState.textOpacity > 0.02 ? (
          <div
            className="absolute inset-x-0 top-[26%] flex items-center justify-center px-4 pointer-events-none will-change-transform"
            style={{
              opacity: frameState.textOpacity,
              transform: `scale(${frameState.textScale.toFixed(3)})`,
            }}
          >
            <span
              className="font-display font-extrabold tracking-tight text-center leading-none select-none"
              style={{
                color: frameState.textColorHex,
                fontSize: isPortrait ? "clamp(1.9rem, 3.8vw, 2.8rem)" : "clamp(2rem, 4.5vw, 3.4rem)",
                textShadow: "0 10px 28px rgba(0,0,0,0.85)",
              }}
            >
              {frameState.activeTextClip.text.content}
            </span>
          </div>
        ) : null}

        {/* Layer 2: Simulated FG depth-matte edge scrim on hero drops */}
        {frameState.activeFgClip?.depthMasking?.enabled && frameState.textOpacity > 0.05 ? (
          <div
            className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none"
            aria-hidden="true"
          />
        ) : null}

        {/* Exposure Flash overlay synced to drop peak */}
        {frameState.flashAlpha > 0.01 ? (
          <div
            className="absolute inset-0 bg-white pointer-events-none"
            style={{ opacity: frameState.flashAlpha }}
          />
        ) : null}

        {/* Subtle Viewport Header Meta */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[10px] font-mono text-white/90 pointer-events-none tabular-nums">
          <span className="whitespace-nowrap truncate">
            {blueprint.canvas.width}×{blueprint.canvas.height} · {blueprint.canvas.fps} fps
          </span>
          <span className="whitespace-nowrap shrink-0">v{blueprint.versionNumber}</span>
        </div>

        {/* Viewport Bottom Playhead Label */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[10px] font-mono text-white/90 pointer-events-none tabular-nums">
          <span className="whitespace-nowrap">
            {formatTimecodeMs(timeMs)} / {formatTimecodeMs(durationMs)}
          </span>
          <span
            className={`whitespace-nowrap shrink-0 ${
              frameState.isDropMoment ? "text-[#e6be7a] font-semibold" : "text-white/75"
            }`}
          >
            {frameState.isDropMoment ? "Drop peak" : `${blueprint.audioBeatGrid.bpm} BPM`}
          </span>
        </div>
      </div>

      {/* Controls & Jump to Drop */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? "Pause preview" : "Play preview"}
            className="min-h-[42px] px-3.5 rounded-lg bg-[#e6be7a] text-[#050406] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#e6be7a] transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimeMs(0);
              lastTriggeredBeatRef.current = -1;
            }}
            aria-label="Restart preview"
            className="min-h-[42px] min-w-[42px] rounded-lg bg-[#181D26] border border-white/[0.1] text-[#E2E8F0] hover:bg-[#222936] flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setTimeMs(Math.min(durationMs - 100, firstDropMs + 220))}
            className="min-h-[42px] px-3 rounded-lg bg-[#181D26] border border-white/[0.1] text-xs font-medium text-[#E2E8F0] hover:bg-[#222936] transition-colors cursor-pointer whitespace-nowrap"
          >
            Jump to drop
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((s) => !s)}
          aria-label={soundEnabled ? "Mute beat click" : "Enable beat click"}
          className={`min-h-[42px] min-w-[42px] rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
            soundEnabled
              ? "bg-[#f7d692]/15 border-[#f7d692]/40 text-[#f7d692]"
              : "bg-[#181D26] border-white/[0.1] text-[#94A3B8] hover:text-[#F1F5F9]"
          }`}
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* Beat Grid Energy Scrubber */}
      <div className="space-y-1.5">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Timeline beat scrubber"
          aria-valuemin={0}
          aria-valuemax={durationMs}
          aria-valuenow={Math.round(timeMs)}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setTimeMs(ratio * durationMs);
            lastTriggeredBeatRef.current = -1;
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setTimeMs((t) => Math.min(durationMs, t + 500));
            if (e.key === "ArrowLeft") setTimeMs((t) => Math.max(0, t - 500));
          }}
          className="relative h-12 rounded-lg bg-[#12161D] border border-white/[0.08] px-2 flex items-end gap-[2px] overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e6be7a]"
        >
          {blueprint.audioBeatGrid.beats.map((beat, idx) => {
            const heightPct = Math.round(18 + beat.rmsEnergy * 72);
            const active = timeMs >= beat.timeMs;
            return (
              <div
                key={`${beat.frame}_${idx}`}
                className="flex-1 rounded-t-[2px] transition-colors"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: beat.isDropPeak
                    ? active
                      ? "#e6be7a"
                      : "rgba(245, 158, 11, 0.38)"
                    : active
                      ? "#f7d692"
                      : "rgba(230,190,122, 0.22)",
                }}
              />
            );
          })}
          {/* Playhead hairline */}
          <div
            className="absolute top-0 bottom-0 w-[2px] bg-[#F8FAFC] pointer-events-none"
            style={{ left: `${progressPct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono text-[#94A3B8] tabular-nums">
          <span>
            {blueprint.audioBeatGrid.beats.length} beats ·{" "}
            {blueprint.audioBeatGrid.beats.filter((b) => b.isDropPeak).length} drops
          </span>
          {!compact ? <span>Amber: drop peak · Sky: beat grid</span> : null}
        </div>
      </div>
    </div>
  );
};
