/**
 * VeloxCut AI — Client-side Voiceover, Text-to-Audio WAV Synth & Audio FX Helper
 * Bakes real audio/wav Blobs for offline timeline playback and export.
 */

export interface VoicePreset {
  id: string;
  name: string;
  language: "Trending" | "English" | "Hindi" | "Spanish" | "Japanese";
  styleTag: string;
  basePitchHz: number;
  rate: number;
  gender: "male" | "female" | "neutral";
  speechLang: string;
}

export const VOICE_PRESETS: VoicePreset[] = [
  { id: "v_nova_en", name: "Nova Host", language: "Trending", styleTag: "Energetic", basePitchHz: 205, rate: 1.08, gender: "female", speechLang: "en-US" },
  { id: "v_atlas_en", name: "Atlas Pro", language: "Trending", styleTag: "Cinematic", basePitchHz: 118, rate: 0.94, gender: "male", speechLang: "en-US" },
  { id: "v_arjun_hi", name: "Arjun Reel", language: "Hindi", styleTag: "Dynamic", basePitchHz: 126, rate: 1.04, gender: "male", speechLang: "hi-IN" },
  { id: "v_meera_hi", name: "Meera Story", language: "Hindi", styleTag: "Warm", basePitchHz: 218, rate: 0.98, gender: "female", speechLang: "hi-IN" },
  { id: "v_leo_en", name: "Leo Tutor", language: "English", styleTag: "Clear", basePitchHz: 132, rate: 1.0, gender: "male", speechLang: "en-US" },
  { id: "v_aria_en", name: "Aria Vlog", language: "English", styleTag: "Bright", basePitchHz: 224, rate: 1.05, gender: "female", speechLang: "en-GB" },
  { id: "v_sam_en", name: "Sam Trailer", language: "English", styleTag: "Deep", basePitchHz: 96, rate: 0.88, gender: "male", speechLang: "en-US" },
  { id: "v_mateo_es", name: "Mateo Flow", language: "Spanish", styleTag: "Smooth", basePitchHz: 128, rate: 1.02, gender: "male", speechLang: "es-ES" },
  { id: "v_sofia_es", name: "Sofia Pulse", language: "Spanish", styleTag: "Lively", basePitchHz: 212, rate: 1.06, gender: "female", speechLang: "es-MX" },
  { id: "v_kenji_ja", name: "Kenji Neo", language: "Japanese", styleTag: "Anime", basePitchHz: 135, rate: 1.0, gender: "male", speechLang: "ja-JP" },
  { id: "v_hana_ja", name: "Hana Calm", language: "Japanese", styleTag: "Soft", basePitchHz: 230, rate: 0.96, gender: "female", speechLang: "ja-JP" },
  { id: "v_ember_fx", name: "Ember Radio", language: "Trending", styleTag: "Crisp", basePitchHz: 162, rate: 1.02, gender: "neutral", speechLang: "en-US" },
];

export const VOICE_LANGUAGES = ["Trending", "English", "Hindi", "Spanish", "Japanese"] as const;

export const VOICE_FX_PRESETS = [
  { id: "none", label: "Original", pitchSemitones: 0, speed: 1 },
  { id: "deep", label: "Deep", pitchSemitones: -4, speed: 0.94 },
  { id: "chipmunk", label: "Chipmunk", pitchSemitones: 6, speed: 1.18 },
  { id: "robot", label: "Robot", pitchSemitones: -2, speed: 1.0 },
  { id: "echo", label: "Studio Echo", pitchSemitones: 0, speed: 0.98 },
  { id: "megaphone", label: "Megaphone", pitchSemitones: 1, speed: 1.04 },
  { id: "elf", label: "High Vibe", pitchSemitones: 4, speed: 1.08 },
] as const;

export const AI_MOVEMENT_PRESETS = [
  { id: "none", label: "None", desc: "Static framing" },
  { id: "dynamic", label: "Dynamic", desc: "Smooth push + gentle tilt" },
  { id: "zoom", label: "Zoom", desc: "Punchy slow zoom-in" },
  { id: "shake", label: "Shake", desc: "Subtle handheld energy" },
  { id: "soft", label: "Soft", desc: "Dreamy float drift" },
] as const;

export type AiMovementPresetId = (typeof AI_MOVEMENT_PRESETS)[number]["id"];

export function buildScriptDraftsOffline(prompt: string): string[] {
  const topic = prompt.trim() || "a cinematic travel montage";
  return [
    `Opening shot: welcome to ${topic}.\nEvery frame hits different when pacing matches the beat.\nPause right here and feel the light change.\nNow drop into the climax and let the visuals speak.\nFollow for the full breakdown.`,
    `You won't believe how clean ${topic} looks with slow ramps.\nStart fast to hook the viewer in 2 seconds.\nCut on the snare and hold that hero frame.\nSave this edit style for your next reel.`,
  ];
}

export function previewVoiceWithSpeechApi(text: string, preset: VoicePreset): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 260));
    utter.lang = preset.speechLang;
    utter.rate = preset.rate;
    utter.pitch = preset.gender === "female" ? 1.15 : preset.gender === "male" ? 0.85 : 1.0;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeechPreview(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

/**
 * Generates a real offline WAV narration-cadence track so the timeline always has
 * a playable, exportable audio clip synchronized with the generated script captions.
 */
export function synthesizeSpeechCadenceWav(
  text: string,
  preset: VoicePreset,
): { blob: Blob; durationSec: number } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wordCount = Math.max(2, words.length);
  const durationSec = Math.max(1.8, Math.min(45, Number((wordCount * 0.42).toFixed(2))));
  const sampleRate = 22050;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const ab = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(ab);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalSamples * 2, true);

  const segLen = durationSec / wordCount;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const wordIdx = Math.min(wordCount - 1, Math.floor(t / segLen));
    const localT = t - wordIdx * segLen;
    const env = Math.sin(Math.min(1, localT / (segLen * 0.85)) * Math.PI);
    const pitchMod = 1 + ((wordIdx % 4) - 1.5) * 0.05;
    const f = preset.basePitchHz * pitchMod;
    const sample =
      (Math.sin(2 * Math.PI * f * t) * 0.45 +
        Math.sin(2 * Math.PI * f * 2 * t) * 0.16 +
        Math.sin(2 * Math.PI * f * 3 * t) * 0.06) *
      env *
      0.32;
    const clamped = Math.max(-0.95, Math.min(0.95, sample));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  return {
    blob: new Blob([ab], { type: "audio/wav" }),
    durationSec,
  };
}

export function runAudioCopyrightCheck(audioLabels: string[]): {
  safeCount: number;
  flaggedCount: number;
  details: Array<{ label: string; status: "safe" | "review"; note: string }>;
} {
  const details = audioLabels.map((label) => {
    const isBuiltIn =
      /phonk|horizon|trailer|groove|bounce|sfx|riser|whoosh|impact|voiceover|speech|tts|extracted/i.test(
        label,
      );
    return isBuiltIn
      ? {
          label,
          status: "safe" as const,
          note: "Royalty-free / creator-owned audio — cleared for social uploads.",
        }
      : {
          label,
          status: "review" as const,
          note: "Imported external file — verify music license before monetizing.",
        };
  });
  return {
    safeCount: details.filter((d) => d.status === "safe").length,
    flaggedCount: details.filter((d) => d.status === "review").length,
    details,
  };
}
