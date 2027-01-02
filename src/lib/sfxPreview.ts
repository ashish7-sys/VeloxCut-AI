/**
 * Interactive WebAudio royalty-free SFX synthesizer preview matching worker/sfx_synth.py.
 * Runs 100% locally in the browser with zero external audio downloads.
 */

export interface BuiltinSfxItem {
  id:
    | "sfx_sub_drop"
    | "sfx_808_impact"
    | "sfx_cinematic_riser"
    | "sfx_reverse_swell"
    | "sfx_fast_whoosh"
    | "sfx_glitch_tick";
  name: string;
  durationMs: number;
}

export const BUILTIN_SFX_PACK: BuiltinSfxItem[] = [
  { id: "sfx_sub_drop", name: "Sub Bass Drop", durationMs: 1400 },
  { id: "sfx_808_impact", name: "808 Impact Hit", durationMs: 900 },
  { id: "sfx_cinematic_riser", name: "Cinematic Riser", durationMs: 1800 },
  { id: "sfx_reverse_swell", name: "Reverse Swell", durationMs: 1150 },
  { id: "sfx_fast_whoosh", name: "Fast Whip Whoosh", durationMs: 420 },
  { id: "sfx_glitch_tick", name: "Glitch Stutter Tick", durationMs: 220 },
];

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!sharedCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

export function playSynthSfx(sfxId: string): void {
  const ctx = getCtx();
  const now = ctx.currentTime;

  if (sfxId === "sfx_sub_drop") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 1.2);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.65, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.4);
    return;
  }

  if (sfxId === "sfx_808_impact") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.22);
    gain.gain.setValueAtTime(0.75, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.9);
    return;
  }

  if (sfxId === "sfx_cinematic_riser") {
    const bufferSize = Math.floor(ctx.sampleRate * 1.8);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + 1.75);
    filter.Q.value = 3;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.exponentialRampToValueAtTime(0.45, now + 1.65);
    gain.gain.linearRampToValueAtTime(0.001, now + 1.8);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    return;
  }

  if (sfxId === "sfx_reverse_swell") {
    [220, 330, 440].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 1.05);
      gain.gain.linearRampToValueAtTime(0.001, now + 1.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.15);
    });
    return;
  }

  if (sfxId === "sfx_fast_whoosh") {
    const bufferSize = Math.floor(ctx.sampleRate * 0.42);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(2100, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.4);
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    return;
  }

  // Glitch tick
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(2400, now);
  osc.frequency.setValueAtTime(1100, now + 0.05);
  osc.frequency.setValueAtTime(3200, now + 0.1);
  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.2);
}
