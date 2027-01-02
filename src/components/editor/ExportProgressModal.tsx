import React, { useEffect, useRef } from "react";
import {
  type LocalExportResult,
  shareOrSaveToGallery,
  triggerDeviceDownload,
} from "../../engine/localVideoExporter";

interface ExportProgressModalProps {
  open: boolean;
  percent: number;
  currentFrame: number;
  totalFrames: number;
  writtenMb: number;
  estimatedMb: number;
  resolution: string;
  fps: number;
  codecLabel?: string;
  thumbnailUrl?: string;
  fileName?: string;
  error?: string | null;
  exportResult: LocalExportResult | null;
  onCancel: () => void;
  onDone: () => void;
}

export const ExportProgressModal: React.FC<ExportProgressModalProps> = ({
  open,
  percent,
  currentFrame,
  totalFrames,
  writtenMb,
  estimatedMb,
  resolution,
  fps,
  codecLabel = "H.264 Local",
  thumbnailUrl,
  fileName = "VeloxCut_Export.mp4",
  error = null,
  exportResult,
  onCancel,
  onDone,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstTriggeredRef = useRef(false);
  const isComplete = Boolean(exportResult) || percent >= 100;

  useEffect(() => {
    if (!open) {
      burstTriggeredRef.current = false;
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const ambient = Array.from({ length: 32 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 1.8 + 0.6,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -(Math.random() * 0.35 + 0.12),
      alpha: Math.random() * 0.45 + 0.15,
      color: Math.random() > 0.35 ? "#e6be7a" : "#ff2814",
    }));

    const sparks: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      life: number;
      decay: number;
      color: string;
    }> = [];

    const spawnBurst = () => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight * 0.42;
      const colors = ["#fde68a", "#e6be7a", "#f59e0b", "#ff2814", "#ffffff"];
      for (let i = 0; i < 54; i++) {
        const angle = (Math.PI * 2 * i) / 54 + (Math.random() - 0.5) * 0.25;
        const speed = Math.random() * 5 + 2;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          r: Math.random() * 2.5 + 1.2,
          life: 1,
          decay: Math.random() * 0.018 + 0.012,
          color: colors[Math.floor(Math.random() * colors.length)],
        });
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      if (isComplete && !burstTriggeredRef.current) {
        burstTriggeredRef.current = true;
        spawnBurst();
      }

      for (const p of ambient) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) p.y = window.innerHeight + 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.97;
        s.vy = s.vy * 0.97 + 0.08;
        s.life -= s.decay;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = s.life;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [open, isComplete]);

  if (!open) return null;

  const clampedPct = Math.min(100, Math.max(0, percent));

  return (
    <div
      data-testid="export-progress-modal"
      className="fixed inset-0 z-[100] bg-[#050406] text-white flex flex-col overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-0"
      />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-5 pt-4 pb-3">
        <button
          type="button"
          onClick={isComplete || error ? onDone : onCancel}
          className="px-3 py-1.5 -ml-2 rounded-full text-sm font-medium text-stone-300 hover:text-white hover:bg-white/5 cursor-pointer"
        >
          {isComplete || error ? "Done" : "Cancel"}
        </button>

        <div className="px-3 py-1 rounded-full bg-white/5 border border-amber-300/20 backdrop-blur-md flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
          <span>
            {resolution} • {fps}fps • Offline
          </span>
        </div>
      </header>

      {/* Center Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6">
        <div className="relative w-[224px] h-[340px] flex items-center justify-center">
          {/* Glowing SVG Progress Border */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_0_12px_rgba(230,190,122,0.65)]"
            viewBox="0 0 240 364"
            fill="none"
          >
            <defs>
              <linearGradient
                id="vcExportGrad"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="50%" stopColor="#e6be7a" />
                <stop offset="100%" stopColor="#ff2814" />
              </linearGradient>
            </defs>
            <rect
              x="4"
              y="4"
              width="232"
              height="356"
              rx="26"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="3"
            />
            <rect
              x="4"
              y="4"
              width="232"
              height="356"
              rx="26"
              stroke="url(#vcExportGrad)"
              strokeWidth="3.5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={100}
              strokeDashoffset={100 - clampedPct}
              className="transition-[stroke-dashoffset] duration-150 ease-linear"
            />
          </svg>

          {/* Inner Thumbnail */}
          <div className="relative w-[212px] h-[328px] rounded-[22px] overflow-hidden bg-[#0c090a] border border-white/10">
            {thumbnailUrl ? (
              <img
                src={thumbnailUrl}
                alt="Export preview"
                className="w-full h-full object-contain bg-black"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#1c1412] via-[#0d0a10] to-[#1a0910]" />
            )}

            {/* Diagonal Golden Light-Scan Beam */}
            {!isComplete && !error && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-y-10 -left-1/2 w-[200%] bg-gradient-to-r from-transparent via-amber-300/25 to-transparent rotate-[22deg] animate-pulse"
                style={{
                  transform: `translateX(${(clampedPct * 0.65) % 45 - 22}%) rotate(22deg)`,
                }}
              />
            )}

            {/* Dimming Overlay */}
            <div
              className={`absolute inset-0 bg-black/55 backdrop-blur-[1.5px] transition-opacity duration-700 ${
                isComplete ? "opacity-0" : "opacity-100"
              }`}
            />

            {/* Center Percentage or Checkmark */}
            <div className="absolute inset-0 flex flex-col items-center justify-center z-10">
              {error ? (
                <div className="px-4 text-center">
                  <span className="text-sm font-bold text-rose-400">
                    Export Stopped
                  </span>
                  <p className="text-[11px] text-stone-300 mt-1">{error}</p>
                </div>
              ) : !isComplete ? (
                <>
                  <div className="flex items-baseline">
                    <span className="text-5xl font-extrabold tabular-nums bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-transparent">
                      {Math.floor(clampedPct)}
                    </span>
                    <span className="text-xl font-bold text-amber-300 ml-0.5">
                      %
                    </span>
                  </div>
                  <span className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-200/75">
                    EXPORTING
                  </span>
                </>
              ) : (
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-amber-500 via-amber-300 to-rose-500 p-[2px] shadow-[0_0_28px_rgba(230,190,122,0.65)] animate-bounce">
                  <div className="w-full h-full rounded-full bg-[#0c090a]/90 flex items-center justify-center">
                    <span className="text-2xl font-bold text-amber-200">✓</span>
                  </div>
                </div>
              )}
            </div>

            <div className="absolute bottom-3 left-3 z-10 px-2 py-0.5 rounded-md bg-black/65 border border-white/10 text-[10px] text-stone-200 truncate max-w-[180px]">
              {exportResult?.fileName || fileName}
            </div>
          </div>
        </div>

        {/* Telemetry OR Completion Actions */}
        <div className="w-full mt-7 flex flex-col items-center">
          {error ? (
            <button
              type="button"
              onClick={onDone}
              className="w-full max-w-[290px] py-3 rounded-2xl bg-white/10 border border-white/15 text-white font-semibold text-sm cursor-pointer"
            >
              Close
            </button>
          ) : !isComplete ? (
            <>
              <div className="text-[11.5px] font-medium text-stone-300 tabular-nums">
                Frame {currentFrame} / {totalFrames} • {writtenMb.toFixed(1)} /{" "}
                {estimatedMb.toFixed(1)} MB • {codecLabel}
              </div>
              <div className="relative w-full max-w-[290px] h-1.5 mt-3.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="relative h-full rounded-full bg-gradient-to-r from-amber-200 via-amber-400 to-rose-500 shadow-[0_0_12px_rgba(230,190,122,0.65)] transition-[width] duration-150 ease-linear"
                  style={{ width: `${clampedPct}%` }}
                />
              </div>
              <p className="mt-4 text-xs text-stone-400 text-center max-w-[260px]">
                Keep VeloxCut open and don&apos;t lock your screen
              </p>
            </>
          ) : (
            <div className="w-full flex flex-col items-center text-center">
              <h2 className="text-xl font-bold text-white">Saved to Gallery</h2>
              <p className="text-xs text-amber-200/80 mt-1 font-medium">
                Ready to share •{" "}
                {exportResult && exportResult.blob.size < 1024 * 1024
                  ? `${Math.max(1, Math.round(exportResult.blob.size / 1024))} KB`
                  : `${(exportResult?.sizeMb ?? estimatedMb).toFixed(2)} MB`}
              </p>
              <div className="w-full max-w-[290px] mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    exportResult && void shareOrSaveToGallery(exportResult)
                  }
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-500 to-rose-500 text-black font-bold text-sm cursor-pointer active:scale-95 transition"
                >
                  Share / Save Again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (exportResult) triggerDeviceDownload(exportResult);
                    onDone();
                  }}
                  className="w-full py-3 rounded-2xl bg-white/5 border border-white/10 text-white font-semibold text-sm cursor-pointer active:scale-95 transition"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
