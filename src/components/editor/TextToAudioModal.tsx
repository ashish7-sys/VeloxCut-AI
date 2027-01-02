/**
 * VeloxCut AI — Text to Audio & AI Script Writer Modal (Module 5)
 * Multi-line script box (line breaks split captions, n/3000 counter),
 * AI Writer button (offline + optional prompt input), Scripts switcher (1/2, regen, Add),
 * Voice selector (language tabs, preset grid, speech preview), real WAV generation + paired captions.
 */
import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Mic, Play, RefreshCw, Sparkles, Wand2, X } from "lucide-react";
import {
  buildScriptDraftsOffline,
  previewVoiceWithSpeechApi,
  stopSpeechPreview,
  synthesizeSpeechCadenceWav,
  VOICE_LANGUAGES,
  VOICE_PRESETS,
  type VoicePreset,
} from "../../engine/audioVoiceEngine";
import { generateMediaId, registerLiveObjectUrl, saveMediaBlob } from "../../engine/mediaBlobStore";
import {
  buildCaptionOverlaysFromLines,
  FREE_CAPTION_PRESETS,
  splitScriptIntoCaptionLines,
} from "../../engine/captionHelper";
import type { TextOverlay } from "../../types/editor";

interface TextToAudioModalProps {
  open: boolean;
  startSec: number;
  onClose: () => void;
  onOpenVoiceover: () => void;
  onCommitGenerated: (payload: {
    audio: { mediaId: string; previewUrl: string; label: string; durationSec: number };
    captions: TextOverlay[];
  }) => void;
}

export const TextToAudioModal: React.FC<TextToAudioModalProps> = ({
  open,
  startSec,
  onClose,
  onOpenVoiceover,
  onCommitGenerated,
}) => {
  const [scriptText, setScriptText] = useState(
    "Hey creators! Welcome to this fast cinematic cut.\nWatch how the speed ramp lands right on the beat.\nSave this edit style for your next reel.",
  );
  const [aiPrompt, setAiPrompt] = useState("");
  const [drafts, setDrafts] = useState<string[]>([]);
  const [draftIdx, setDraftIdx] = useState(0);
  const [voiceLang, setVoiceLang] = useState<(typeof VOICE_LANGUAGES)[number]>("Trending");
  const [selectedVoice, setSelectedVoice] = useState<VoicePreset>(VOICE_PRESETS[0]);
  const [generating, setGenerating] = useState(false);

  if (!open) return null;

  const visibleVoices =
    voiceLang === "Trending"
      ? VOICE_PRESETS.slice(0, 6)
      : VOICE_PRESETS.filter((v) => v.language === voiceLang);

  const handleAiWrite = () => {
    const nextDrafts = buildScriptDraftsOffline(aiPrompt || "a viral travel reel");
    setDrafts(nextDrafts);
    setDraftIdx(0);
  };

  const handleGenerate = async () => {
    const clean = scriptText.trim();
    if (!clean) return;
    setGenerating(true);
    try {
      stopSpeechPreview();
      const { blob, durationSec } = synthesizeSpeechCadenceWav(clean, selectedVoice);
      const mediaId = generateMediaId("tts");
      const url = URL.createObjectURL(blob);
      registerLiveObjectUrl(mediaId, url);
      await saveMediaBlob(blob, {
        mediaId,
        filename: `${selectedVoice.id}_${Date.now()}.wav`,
        mimeType: "audio/wav",
      });

      const lines = splitScriptIntoCaptionLines(clean);
      const captions = buildCaptionOverlaysFromLines({
        lines,
        startSec,
        totalDurationSec: durationSec,
        preset: FREE_CAPTION_PRESETS[0],
      });

      onCommitGenerated({
        audio: {
          mediaId,
          previewUrl: url,
          label: `TTS · ${selectedVoice.name}`,
          durationSec,
        },
        captions,
      });
      onClose();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      data-testid="text-to-audio-modal"
      className="fixed inset-0 z-[95] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Text to audio and AI script writer"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={() => {
            stopSpeechPreview();
            onClose();
          }}
          aria-label="Close text to audio"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-sm font-black text-white">Text to audio</h2>
        <button
          type="button"
          onClick={() => {
            stopSpeechPreview();
            onClose();
            onOpenVoiceover();
          }}
          className="px-2.5 py-1.5 rounded-xl border border-stone-700 bg-stone-900 text-[11px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
        >
          <Mic className="w-3.5 h-3.5" /> Voiceover
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 max-w-lg w-full mx-auto space-y-4">
        {/* Multi-line Script Input */}
        <div className="rounded-2xl border border-stone-800 bg-[#0c090a] p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-amber-200">
              Line breaks split into separate captions
            </span>
            <span className="font-mono text-stone-400">{scriptText.length}/3000</span>
          </div>
          <textarea
            rows={5}
            maxLength={3000}
            value={scriptText}
            onChange={(e) => setScriptText(e.target.value)}
            placeholder="Paste your text here, insert line breaks to split into separate captions..."
            className="w-full bg-transparent text-xs text-white leading-relaxed outline-none resize-none"
          />
        </div>

        {/* AI Script Writer */}
        <div className="rounded-2xl border border-amber-300/35 bg-[#120c0c] p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
            <Wand2 className="w-3.5 h-3.5" /> AI Script Writer
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Enter requirements, theme & style..."
              className="flex-1 rounded-xl border border-stone-700 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300"
            />
            <button
              type="button"
              onClick={handleAiWrite}
              className="px-3.5 py-2 rounded-xl bg-amber-300 text-[#050406] text-xs font-black cursor-pointer"
            >
              Write
            </button>
          </div>

          {drafts.length > 0 && (
            <div className="rounded-xl border border-stone-800 bg-[#050406] p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-stone-300">
                  Scripts for you ({draftIdx + 1}/{drafts.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDraftIdx((i) => (i === 0 ? drafts.length - 1 : i - 1))}
                    aria-label="Previous script"
                    className="p-1 rounded bg-stone-900 text-stone-300 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftIdx((i) => (i + 1) % drafts.length)}
                    aria-label="Next script"
                    className="p-1 rounded bg-stone-900 text-stone-300 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleAiWrite}
                    aria-label="Regenerate scripts"
                    className="p-1 rounded bg-stone-900 text-amber-300 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-stone-300 whitespace-pre-line">{drafts[draftIdx]}</p>
              <button
                type="button"
                onClick={() => setScriptText(drafts[draftIdx])}
                className="w-full py-1.5 rounded-lg border border-amber-300/50 bg-amber-400/15 text-[11px] font-bold text-amber-100 cursor-pointer"
              >
                Use This Script
              </button>
            </div>
          )}
        </div>

        {/* Voice Selector */}
        <div className="space-y-2.5">
          <p className="text-xs font-extrabold text-white">Select Voice</p>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {VOICE_LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setVoiceLang(lang)}
                className={`shrink-0 px-3 py-1.5 rounded-full border text-[11px] font-bold cursor-pointer ${
                  voiceLang === lang
                    ? "border-amber-300 bg-amber-400/20 text-white"
                    : "border-stone-800 bg-[#0c090a] text-stone-400"
                }`}
              >
                {lang}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {visibleVoices.map((v) => {
              const active = selectedVoice.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedVoice(v);
                    previewVoiceWithSpeechApi(scriptText.split("\n")[0] || "Welcome to Velox Cut", v);
                  }}
                  className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                    active
                      ? "border-amber-300 bg-amber-400/18 text-white"
                      : "border-stone-800 bg-[#0c090a] text-stone-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold truncate">{v.name}</span>
                    <Play className="w-3 h-3 text-amber-300 shrink-0" />
                  </div>
                  <p className="text-[10px] text-stone-400 mt-0.5">{v.styleTag}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="p-4 border-t border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          disabled={generating || !scriptText.trim()}
          onClick={() => void handleGenerate()}
          className="w-full py-3.5 rounded-2xl text-sm font-black text-[#050406] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
          style={{ background: "linear-gradient(135deg,#fff4cf,#e6be7a,#ff7a36)" }}
        >
          <Sparkles className="w-4 h-4" />
          {generating ? "Generating Audio & Captions..." : "Generate Audio + Captions"}
        </button>
      </div>
    </div>
  );
};
