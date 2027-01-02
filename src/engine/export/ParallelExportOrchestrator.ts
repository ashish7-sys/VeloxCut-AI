import {
  buildFrameAccurateChunks,
  detectOptimalConcurrency,
  type ExportSpec,
  type RenderChunkRange,
} from "./DeviceConcurrency";
import type {
  ChunkWorkerRequest,
  ChunkWorkerResponse,
  SerializedEncodedPacket,
  WorkerPreRenderedFrame,
} from "./ChunkRenderWorker";

export interface ParallelExportResult {
  orderedPackets: SerializedEncodedPacket[];
  decoderConfig?: VideoDecoderConfig;
  usedConcurrency: number;
  elapsedMs: number;
}

export type FrameProvider = (
  chunk: RenderChunkRange,
  width: number,
  height: number,
) => Promise<WorkerPreRenderedFrame[]>;

export class ParallelExportOrchestrator {
  private activeWorkers = new Set<Worker>();
  private aborted = false;

  abort(): void {
    this.aborted = true;
    for (const w of this.activeWorkers) {
      w.terminate();
    }
    this.activeWorkers.clear();
  }

  async renderVideoParallel(
    spec: ExportSpec,
    frameProviderOrPayload: FrameProvider | unknown,
    onProgress?: (percent: number, activeWorkers: number) => void,
    forcedConcurrency?: number,
  ): Promise<ParallelExportResult> {
    const startTime = performance.now();
    this.aborted = false;

    const concurrency = Math.max(
      1,
      forcedConcurrency ?? detectOptimalConcurrency(spec),
    );
    const chunks = buildFrameAccurateChunks(spec.durationSec, spec.fps, 10);
    const totalFrames = Math.max(1, Math.round(spec.durationSec * spec.fps));

    const chunkProgress = new Map<number, number>();
    const results = new Array<ChunkWorkerResponse>(chunks.length);
    let nextQueueIdx = 0;

    const emitProgress = () => {
      let done = 0;
      for (const v of chunkProgress.values()) done += v;
      const pct = Math.min(99, Math.round((done / totalFrames) * 100));
      onProgress?.(pct, this.activeWorkers.size);
    };

    const runChunk = async (
      range: RenderChunkRange,
    ): Promise<ChunkWorkerResponse> => {
      if (this.aborted) throw new DOMException("Export cancelled by user", "AbortError");

      const preRenderedFrames =
        typeof frameProviderOrPayload === "function"
          ? await (frameProviderOrPayload as FrameProvider)(range, spec.width, spec.height)
          : undefined;

      if (this.aborted) {
        for (const f of preRenderedFrames ?? []) {
          try {
            f.bitmap.close();
          } catch {
            // ignore
          }
        }
        throw new DOMException("Export cancelled by user", "AbortError");
      }

      return new Promise((resolve, reject) => {
        const worker = new Worker(new URL("./ChunkRenderWorker.ts", import.meta.url), {
          type: "module",
        });
        this.activeWorkers.add(worker);

        worker.onmessage = (e: MessageEvent) => {
          const data = e.data;
          if (data?.type === "progress") {
            chunkProgress.set(data.chunkIndex, data.completedFrames);
            emitProgress();
            return;
          }
          this.activeWorkers.delete(worker);
          worker.terminate();
          if (data.error) {
            reject(new Error(data.error));
          } else {
            chunkProgress.set(range.chunkIndex, range.endFrame - range.startFrame);
            emitProgress();
            resolve(data as ChunkWorkerResponse);
          }
        };

        worker.onerror = (err) => {
          this.activeWorkers.delete(worker);
          worker.terminate();
          reject(new Error(err.message || "Chunk worker crashed"));
        };

        const req: ChunkWorkerRequest = {
          chunkIndex: range.chunkIndex,
          startFrame: range.startFrame,
          endFrame: range.endFrame,
          width: spec.width,
          height: spec.height,
          fps: spec.fps,
          bitrate: spec.bitrate,
          preRenderedFrames,
          timelinePayload:
            typeof frameProviderOrPayload === "function"
              ? undefined
              : frameProviderOrPayload,
        };
        const transferables = (preRenderedFrames ?? []).map((f) => f.bitmap);
        worker.postMessage(req, transferables);
      });
    };

    const workersCount = Math.min(concurrency, chunks.length);
    const poolRunner = async (): Promise<void> => {
      while (nextQueueIdx < chunks.length && !this.aborted) {
        const myIdx = nextQueueIdx++;
        const chunk = chunks[myIdx];
        results[myIdx] = await runChunk(chunk);
      }
    };

    try {
      await Promise.all(Array.from({ length: workersCount }, () => poolRunner()));
    } catch (err) {
      this.abort();
      if (concurrency > 1 && !(err instanceof DOMException && err.name === "AbortError")) {
        // Automatic fallback to single-worker WebCodecs if device restricts concurrent encoders
        return this.renderVideoParallel(spec, frameProviderOrPayload, onProgress, 1);
      }
      throw err;
    }

    const orderedPackets: SerializedEncodedPacket[] = [];
    let decoderConfig: VideoDecoderConfig | undefined;

    for (const res of results) {
      if (!decoderConfig && res.decoderConfig) decoderConfig = res.decoderConfig;
      for (const pkt of res.packets) {
        orderedPackets.push(pkt);
      }
    }

    onProgress?.(100, 0);
    return {
      orderedPackets,
      decoderConfig,
      usedConcurrency: workersCount,
      elapsedMs: Math.round(performance.now() - startTime),
    };
  }
}
