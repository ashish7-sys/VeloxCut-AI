/**
 * VeloxCut AI — Pro Audio Multi-Bus Mixer, 5-Band EQ, Dynamics, Stem Splitter,
 * Loudness Normalization (-14 LUFS) & 16-bit WAV Encoder
 */
import type { AudioDspConfig, AudioTrackItem } from "../../types/editor";

export const EQ_BAND_FREQS_HZ = [60, 230, 910, 3600, 12000] as const;

export function calculateTapTempoBpm(tapTimestampsMs: number[]): number {
  if (tapTimestampsMs.length < 2) return 120;
  const recent = tapTimestampsMs.slice(-8);
  const intervals: number[] = [];
  for (let i = 1; i < recent.length; i++) {
    const dt = recent[i] - recent[i - 1];
    if (dt >= 180 && dt <= 2200) intervals.push(dt);
  }
  if (intervals.length === 0) return 120;
  const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  return Math.max(40, Math.min(240, Math.round(60000 / avgMs)));
}

/** Computes -14 LUFS normalization gain multiplier from RMS peak energy */
export function computeLufsNormalizeGain(samples: Float32Array, targetLufs = -14): number {
  if (samples.length === 0) return 1;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  if (rms < 1e-5) return 1;
  const currentDb = 20 * Math.log10(rms);
  const deltaDb = targetLufs - currentDb;
  const gain = Math.pow(10, Math.max(-18, Math.min(18, deltaDb)) / 20);
  return Number(Math.max(0.1, Math.min(4.0, gain)).toFixed(4));
}

/** Computes Sidechain Auto-Ducking attenuation factor when voiceover/dialogue is active */
export function computeDuckingGainAtTime(
  timeSec: number,
  voiceTracks: Array<{ timelineStartSec: number; durationSec: number }>,
  duckAmount = 0.35,
): number {
  const isVoiceActive = voiceTracks.some(
    (v) => timeSec >= v.timelineStartSec - 0.08 && timeSec <= v.timelineStartSec + v.durationSec + 0.12,
  );
  return isVoiceActive ? Math.max(0.12, duckAmount) : 1.0;
}

/** Applies full DSP chain inside any AudioContext / OfflineAudioContext */
export function buildTrackDspChain(
  ctx: BaseAudioContext,
  sourceNode: AudioNode,
  destinationNode: AudioNode,
  dsp?: AudioDspConfig,
  volume = 1,
): { input: AudioNode; gainNode: GainNode } {
  const gainNode = ctx.createGain();
  gainNode.gain.value = dsp?.muted ? 0 : Math.max(0, Math.min(2.5, volume));

  let head: AudioNode = sourceNode;

  // Stem isolation bandpass / crossover filters
  if (dsp?.stemFilter && dsp.stemFilter !== "full") {
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    if (dsp.stemFilter === "vocals") {
      f1.type = "highpass";
      f1.frequency.value = 260;
      f2.type = "lowpass";
      f2.frequency.value = 4800;
      head.connect(f1);
      f1.connect(f2);
      head = f2;
    } else if (dsp.stemFilter === "bass") {
      f1.type = "lowpass";
      f1.frequency.value = 220;
      head.connect(f1);
      head = f1;
    } else if (dsp.stemFilter === "drums") {
      f1.type = "peaking";
      f1.frequency.value = 110;
      f1.gain.value = 5.5;
      f2.type = "highshelf";
      f2.frequency.value = 6000;
      f2.gain.value = 4.5;
      head.connect(f1);
      f1.connect(f2);
      head = f2;
    } else if (dsp.stemFilter === "instrumental") {
      f1.type = "notch";
      f1.frequency.value = 1200;
      f1.Q.value = 0.7;
      head.connect(f1);
      head = f1;
    }
  }

  // 5-band Parametric EQ
  const eq = dsp?.eqBandsDb ?? [0, 0, 0, 0, 0];
  EQ_BAND_FREQS_HZ.forEach((freq, idx) => {
    const db = eq[idx] ?? 0;
    if (Math.abs(db) > 0.1) {
      const band = ctx.createBiquadFilter();
      band.type = idx === 0 ? "lowshelf" : idx === 4 ? "highshelf" : "peaking";
      band.frequency.value = freq;
      band.gain.value = db;
      head.connect(band);
      head = band;
    }
  });

  // Bass boost
  if ((dsp?.bassBoostDb ?? 0) > 0.1) {
    const bass = ctx.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 95;
    bass.gain.value = dsp?.bassBoostDb ?? 0;
    head.connect(bass);
    head = bass;
  }

  // De-Esser & Muffled reverb preset
  if (dsp?.deEsser) {
    const deEss = ctx.createBiquadFilter();
    deEss.type = "peaking";
    deEss.frequency.value = 6800;
    deEss.Q.value = 3.0;
    deEss.gain.value = -5.5;
    head.connect(deEss);
    head = deEss;
  }
  if (dsp?.reverbPreset === "muffled") {
    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.value = 540;
    head.connect(lpf);
    head = lpf;
  }

  // Dynamic Compressor
  if (dsp?.compressor) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = dsp.compThresholdDb ?? -18;
    comp.ratio.value = dsp.compRatio ?? 4;
    comp.attack.value = 0.008;
    comp.release.value = 0.18;
    head.connect(comp);
    head = comp;
  }

  // Stereo Panner
  if (typeof ctx.createStereoPanner === "function" && Math.abs(dsp?.pan ?? 0) > 0.01) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, dsp?.pan ?? 0));
    head.connect(panner);
    head = panner;
  }

  head.connect(gainNode);
  gainNode.connect(destinationNode);
  return { input: head, gainNode };
}

/** Encodes raw stereo/mono PCM float buffers into an industry-standard 16-bit PCM .WAV Blob */
export function encodePcmChannelsToWavBytes(
  channels: Float32Array[],
  sampleRate = 48000,
): Uint8Array {
  const numChannels = Math.max(1, Math.min(2, channels.length));
  const length = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch]?.[i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buf);
}

/** Synthesizes clean procedural mixed audio offline from blueprint cues when no decoded clip buffers exist */
export function renderProceduralAudioMixBytes(
  audioTracks: AudioTrackItem[],
  durationSec: number,
  sampleRate = 44100,
): Uint8Array {
  const safeDur = Math.max(0.5, Math.min(120, durationSec));
  const totalSamples = Math.round(safeDur * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  for (const track of audioTracks) {
    if (track.dsp?.muted || track.volume <= 0) continue;
    const startIdx = Math.max(0, Math.floor(track.timelineStartSec * sampleRate));
    const endIdx = Math.min(totalSamples, Math.floor((track.timelineStartSec + track.durationSec) * sampleRate));
    const pan = track.dsp?.pan ?? 0;
    const gainL = track.volume * 0.25 * (1 - Math.max(0, pan));
    const gainR = track.volume * 0.25 * (1 + Math.min(0, pan));
    const beats = track.beatTimestampsSec.length > 0 ? track.beatTimestampsSec : [track.timelineStartSec];

    for (const beat of beats) {
      const bIdx = Math.floor(beat * sampleRate);
      if (bIdx < startIdx || bIdx >= endIdx) continue;
      const pulseLen = Math.min(endIdx - bIdx, Math.floor(sampleRate * 0.14));
      for (let k = 0; k < pulseLen; k++) {
        const env = Math.exp(-k / (sampleRate * 0.04));
        const val = Math.sin((2 * Math.PI * 68 * k) / sampleRate) * env;
        left[bIdx + k] = Math.max(-1, Math.min(1, left[bIdx + k] + val * gainL));
        right[bIdx + k] = Math.max(-1, Math.min(1, right[bIdx + k] + val * gainR));
      }
    }
  }
  return encodePcmChannelsToWavBytes([left, right], sampleRate);
}

/** Heuristic copyright pre-publish scanner checking external commercial track risk vs local safe stems */
export function scanAudioCopyrightRisk(audioTracks: AudioTrackItem[]): Array<{
  trackId: string;
  label: string;
  risk: "safe" | "review";
  reason: string;
}> {
  return audioTracks.map((t) => {
    const low = t.label.toLowerCase();
    const isSafe = Boolean(t.builtinSfxId) || low.includes("voice") || low.includes("sfx") || low.includes("royalty");
    return {
      trackId: t.id,
      label: t.label,
      risk: isSafe ? "safe" : "review",
      reason: isSafe
        ? "Built-in synthesizer SFX / local voiceover (Cleared)"
        : "External user audio file — verify commercial sync license before monetization",
    };
  });
}
