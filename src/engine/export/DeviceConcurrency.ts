export interface ExportSpec {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  bitrate: number;
}

export function detectOptimalConcurrency(
  spec: ExportSpec,
  env?: { cores?: number; deviceMemoryGB?: number },
): number {
  const cores =
    env?.cores ??
    (typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4);
  const deviceMemoryGB =
    env?.deviceMemoryGB ??
    (typeof navigator !== "undefined"
      ? (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4
      : 4);
  const is4K = Math.max(spec.width, spec.height) >= 2160;

  // Short videos (< 8s) don't benefit from multi-worker overhead
  if (spec.durationSec < 8) return 1;

  // Low/mid RAM mobile or 4K export -> keep RAM safe at 2 parallel chunks
  if (deviceMemoryGB <= 4 || is4K) return 2;

  // Standard 6-8GB mobile at 1080p -> 3 to 4 parallel chunks
  if (deviceMemoryGB <= 8) return Math.min(4, Math.max(2, Math.floor(cores / 2)));

  // High-end / Desktop -> up to 6 parallel chunks
  return Math.min(6, Math.max(3, Math.floor(cores / 2)));
}

export interface RenderChunkRange {
  chunkIndex: number;
  startFrame: number;
  endFrame: number; // exclusive
  fps: number;
}

/**
 * Splits timeline into exact integer frame ranges so transitions,
 * keyframes, speed curves, and output duration stay 100% frame-accurate.
 */
export function buildFrameAccurateChunks(
  durationSec: number,
  fps: number,
  targetChunkDurationSec = 12,
): RenderChunkRange[] {
  const safeFps = Math.max(1, Math.round(fps));
  const totalFrames = Math.max(1, Math.round(durationSec * safeFps));
  const framesPerChunk = Math.max(safeFps * 4, Math.round(targetChunkDurationSec * safeFps));
  const chunks: RenderChunkRange[] = [];

  let chunkIndex = 0;
  for (let start = 0; start < totalFrames; start += framesPerChunk) {
    const end = Math.min(totalFrames, start + framesPerChunk);
    chunks.push({ chunkIndex, startFrame: start, endFrame: end, fps: safeFps });
    chunkIndex++;
  }
  return chunks;
}
