/// <reference lib="webworker" />

export interface WorkerPreRenderedFrame {
  frameIndex: number;
  bitmap: ImageBitmap;
}

export interface ChunkWorkerRequest {
  chunkIndex: number;
  startFrame: number;
  endFrame: number;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  codecLevelHex?: string;
  preRenderedFrames?: WorkerPreRenderedFrame[];
  timelinePayload?: unknown;
}

export interface SerializedEncodedPacket {
  type: "key" | "delta";
  timestamp: number; // microseconds (global timeline timestamp)
  duration: number; // microseconds
  data: ArrayBuffer;
}

export interface ChunkWorkerResponse {
  chunkIndex: number;
  packets: SerializedEncodedPacket[];
  decoderConfig?: VideoDecoderConfig;
  error?: string;
}

function buildH264CodecCandidates(
  width: number,
  height: number,
  fps: number,
  levelHex?: string,
): string[] {
  const mbW = Math.ceil(width / 16);
  const mbH = Math.ceil(height / 16);
  const mbs = mbW * mbH;
  const mbPerSec = mbs * Math.max(1, fps);
  const lvl =
    levelHex ??
    (mbs <= 1620 && mbPerSec <= 40_500
      ? "1E"
      : mbs <= 3600 && mbPerSec <= 108_000
        ? "1F"
        : mbs <= 5120 && mbPerSec <= 216_000
          ? "20"
          : mbs <= 8192 && mbPerSec <= 245_760
            ? "28"
            : mbs <= 8704 && mbPerSec <= 522_240
              ? "2A"
              : mbs <= 22_080 && mbPerSec <= 589_824
                ? "32"
                : "33");
  return [`avc1.6400${lvl}`, `avc1.4D00${lvl}`, `avc1.42E0${lvl}`];
}

self.onmessage = async (event: MessageEvent<ChunkWorkerRequest>) => {
  const {
    chunkIndex,
    startFrame,
    endFrame,
    width,
    height,
    fps,
    bitrate,
    codecLevelHex,
    preRenderedFrames,
  } = event.data;

  const frameMap = new Map<number, ImageBitmap>();
  for (const item of preRenderedFrames ?? []) {
    frameMap.set(item.frameIndex, item.bitmap);
  }

  try {
    if (typeof VideoEncoder === "undefined") {
      throw new Error("WebCodecs VideoEncoder is not supported on this browser.");
    }

    const candidates = buildH264CodecCandidates(width, height, fps, codecLevelHex);
    let chosenConfig: VideoEncoderConfig | null = null;
    for (const codec of candidates) {
      for (const accel of ["prefer-hardware", "prefer-software"] as const) {
        const cfg: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          hardwareAcceleration: accel,
          latencyMode: "quality",
        };
        try {
          const sup = await VideoEncoder.isConfigSupported(cfg);
          if (sup.supported) {
            chosenConfig = cfg;
            break;
          }
        } catch {
          // try next
        }
      }
      if (chosenConfig) break;
    }

    if (!chosenConfig) {
      throw new Error("No supported H.264 WebCodecs encoder config found.");
    }

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Failed to create OffscreenCanvas 2D context.");

    const packets: SerializedEncodedPacket[] = [];
    let capturedConfig: VideoDecoderConfig | undefined;
    let fatalEncoderError: Error | null = null;

    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (meta?.decoderConfig && !capturedConfig) {
          capturedConfig = meta.decoderConfig;
        }
        const buf = new ArrayBuffer(chunk.byteLength);
        chunk.copyTo(buf);
        packets.push({
          type: chunk.type,
          timestamp: chunk.timestamp,
          duration: chunk.duration ?? Math.round(1_000_000 / fps),
          data: buf,
        });
      },
      error: (err) => {
        fatalEncoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    encoder.configure(chosenConfig);

    const frameDurationUs = Math.round(1_000_000 / fps);
    const gopSize = Math.max(1, Math.round(fps * 2)); // Keyframe every 2 seconds

    for (let f = startFrame; f < endFrame; f++) {
      if (fatalEncoderError) throw fatalEncoderError;

      while (encoder.encodeQueueSize > 6) {
        await new Promise((r) => setTimeout(r, 4));
      }

      const globalTimeSec = f / fps;
      const globalTimestampUs = Math.round(globalTimeSec * 1_000_000);

      const transferred = frameMap.get(f);
      if (transferred) {
        ctx.drawImage(transferred, 0, 0, width, height);
        try {
          transferred.close();
        } catch {
          // ignore
        }
        frameMap.delete(f);
      } else {
        ctx.fillStyle = "#050406";
        ctx.fillRect(0, 0, width, height);
      }

      const frame = new VideoFrame(canvas, {
        timestamp: globalTimestampUs,
        duration: frameDurationUs,
      });

      // CRITICAL: Force IDR Keyframe at chunk start (f === startFrame) for seamless lossless stitching
      const isKeyFrame = f === startFrame || (f - startFrame) % gopSize === 0;
      encoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      if ((f - startFrame) % 10 === 0 || f === endFrame - 1) {
        self.postMessage({
          type: "progress",
          chunkIndex,
          completedFrames: f - startFrame + 1,
          totalChunkFrames: endFrame - startFrame,
        });
      }
    }

    await encoder.flush();
    encoder.close();

    const transferables = packets.map((p) => p.data);
    const response: ChunkWorkerResponse = {
      chunkIndex,
      packets,
      decoderConfig: capturedConfig,
    };
    self.postMessage(response, { transfer: transferables });
  } catch (err) {
    for (const bmp of frameMap.values()) {
      try {
        bmp.close();
      } catch {
        // ignore
      }
    }
    const response: ChunkWorkerResponse = {
      chunkIndex,
      packets: [],
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
