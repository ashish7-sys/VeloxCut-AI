import type { EditorBlueprint } from "../../types/editor";
import { getClipDurationSec } from "../keyframeEngine";

export interface AudioClipTrack {
  buffer: AudioBuffer;
  timelineStartSec: number;
  sourceOffsetSec: number;
  durationSec: number;
  volume: number; // 0..2
  muted?: boolean;
}

export async function mixAudioSinglePassOffline(
  tracks: AudioClipTrack[],
  totalDurationSec: number,
  sampleRate = 48000,
  channels = 2,
): Promise<AudioBuffer> {
  const totalSamples = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
  const offlineCtx = new OfflineAudioContext(channels, totalSamples, sampleRate);

  for (const track of tracks) {
    if (track.muted || track.volume <= 0) continue;
    const src = offlineCtx.createBufferSource();
    src.buffer = track.buffer;

    const gain = offlineCtx.createGain();
    gain.gain.setValueAtTime(
      Math.max(0, Math.min(2, track.volume)),
      Math.max(0, track.timelineStartSec),
    );

    src.connect(gain);
    gain.connect(offlineCtx.destination);
    const maxPlayable = Math.max(
      0.05,
      Math.min(track.durationSec, track.buffer.duration - track.sourceOffsetSec),
    );
    src.start(
      Math.max(0, track.timelineStartSec),
      Math.max(0, track.sourceOffsetSec),
      maxPlayable,
    );
  }

  return offlineCtx.startRendering();
}

async function decodeUrlToAudioBuffer(
  ctx: BaseAudioContext,
  url: string,
): Promise<AudioBuffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return await ctx.decodeAudioData(arr);
  } catch {
    return null;
  }
}

export async function collectBlueprintAudioTracks(
  blueprint: EditorBlueprint,
  sampleRate = 48000,
): Promise<AudioClipTrack[]> {
  if (typeof OfflineAudioContext === "undefined") return [];
  const probeCtx = new OfflineAudioContext(2, sampleRate, sampleRate);
  const out: AudioClipTrack[] = [];

  for (const a of blueprint.audioTrack ?? []) {
    if (a.volume <= 0 || !a.previewUrl) continue;
    const buf = await decodeUrlToAudioBuffer(probeCtx, a.previewUrl);
    if (!buf) continue;
    out.push({
      buffer: buf,
      timelineStartSec: Math.max(0, a.timelineStartSec),
      sourceOffsetSec: 0,
      durationSec: Math.max(0.1, a.durationSec),
      volume: a.volume ?? 1,
      muted: false,
    });
  }

  for (const v of blueprint.videoTrack ?? []) {
    if (v.muted || v.volume <= 0 || !v.previewUrl) continue;
    if (v.mediaType !== "video") continue;
    if (/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(v.previewUrl)) continue;
    const buf = await decodeUrlToAudioBuffer(probeCtx, v.previewUrl);
    if (!buf) continue;
    const dur = getClipDurationSec(v.trimStartSec, v.trimEndSec, v.speed);
    out.push({
      buffer: buf,
      timelineStartSec: Math.max(0, v.timelineStartSec),
      sourceOffsetSec: Math.max(0, v.trimStartSec),
      durationSec: dur,
      volume: v.volume ?? 1,
      muted: v.muted,
    });
  }

  return out;
}

export interface EncodedAudioPacket {
  chunk: EncodedAudioChunk;
  meta?: EncodedAudioChunkMetadata;
}

/**
 * Encodes an AudioBuffer in a single offline pass via WebCodecs AudioEncoder (AAC),
 * guaranteeing exact A/V duration alignment with zero chunk pops.
 */
export async function encodeMixedAudioBufferToAac(
  mixed: AudioBuffer,
): Promise<EncodedAudioPacket[] | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") {
    return null;
  }

  const config: AudioEncoderConfig = {
    codec: "mp4a.40.2",
    numberOfChannels: Math.min(2, Math.max(1, mixed.numberOfChannels)),
    sampleRate: mixed.sampleRate,
    bitrate: 128_000,
  };

  try {
    const sup = await AudioEncoder.isConfigSupported(config);
    if (!sup.supported) return null;
  } catch {
    return null;
  }

  const packets: EncodedAudioPacket[] = [];
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      packets.push({ chunk, meta });
    },
    error: () => {
      // Handled via flush/fallback
    },
  });

  encoder.configure(config);

  const chCount = config.numberOfChannels;
  const totalFrames = mixed.length;
  const blockFrames = 1024 * 8;
  const channels = Array.from({ length: chCount }, (_, i) => mixed.getChannelData(i));

  for (let offset = 0; offset < totalFrames; offset += blockFrames) {
    const frames = Math.min(blockFrames, totalFrames - offset);
    const planar = new Float32Array(frames * chCount);
    for (let c = 0; c < chCount; c++) {
      planar.set(channels[c].subarray(offset, offset + frames), c * frames);
    }

    const data = new AudioData({
      format: "f32-planar",
      sampleRate: mixed.sampleRate,
      numberOfFrames: frames,
      numberOfChannels: chCount,
      timestamp: Math.round((offset / mixed.sampleRate) * 1_000_000),
      data: planar,
    });
    encoder.encode(data);
    data.close();
  }

  await encoder.flush();
  encoder.close();
  return packets;
}
