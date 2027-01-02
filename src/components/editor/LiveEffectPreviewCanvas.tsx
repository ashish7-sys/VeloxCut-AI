import React, { useEffect, useRef, useState } from "react";
import {
  drawEffectPreviewFrame2D,
  type PreviewRenderKind,
} from "../../engine/capcutWebGLRenderer";

interface LiveEffectPreviewCanvasProps {
  effectId: string;
  kind: PreviewRenderKind;
  width?: number;
  height?: number;
  paused?: boolean;
  className?: string;
}

/**
 * Live animated canvas preview tile for Effects, Transitions, and Animation grids.
 * Automatically pauses its rAF loop when paused=true (e.g. during video playback)
 * OR when scrolled off-screen via IntersectionObserver, keeping idle CPU/GPU at 0%.
 */
export const LiveEffectPreviewCanvas: React.FC<LiveEffectPreviewCanvasProps> = ({
  effectId,
  kind,
  width = 112,
  height = 84,
  paused = false,
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.05 },
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const phaseOffset = (effectId.charCodeAt(0) + effectId.length * 17) * 0.13;
    // Always draw one crisp frame immediately so paused/off-screen tiles never appear blank
    drawEffectPreviewFrame2D(ctx, canvas.width, canvas.height, effectId, kind, phaseOffset + 0.35);

    if (paused || !inView) return;

    let rafId = 0;
    const startMs = performance.now();

    const loop = (now: number) => {
      const t = (now - startMs) / 1000 + phaseOffset;
      drawEffectPreviewFrame2D(ctx, canvas.width, canvas.height, effectId, kind, t);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [effectId, kind, paused, inView]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={`block w-full h-full object-cover ${className}`}
      aria-hidden="true"
    />
  );
};
