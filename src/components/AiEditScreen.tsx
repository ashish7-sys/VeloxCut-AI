import React, { useRef, useState } from "react";
import {
  ArrowLeft,
  AudioWaveform,
  Film,
  FolderOpen,
  Grid2x2,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type {
  EditorAspectRatio,
  EditorBlueprint,
  FrameRate,
} from "../types/editor";
import {
  formatDurationLabel,
  getSafeImageThumb,
  probeMediaFile,
  type ProbedMediaResult,
} from "../engine/mediaProbe";
import { QuickMediaPickerModal } from "./studio/QuickMediaPickerModal";

export interface AiEditStartPayload {
  title: string;
  prompt: string;
  aspectRatio: EditorAspectRatio;
  resolution: EditorBlueprint["resolution"];
  fps: FrameRate;
  autoExport: boolean;
  mediaFiles: Array<{
    mediaId?: string;
    filename: string;
    type: "video" | "image" | "audio";
    durationMs: number;
    previewUrl: string;
    thumbnailUrl?: string;
    thumbnails?: string[];
  }>;
}

interface AttachedMediaItem extends ProbedMediaResult {
  id: string;
}

interface AiEditScreenProps {
  onStartAiEditJob: (payload: AiEditStartPayload) => void;
  onBackHome: () => void;
}

const STYLE_CHIPS = ["Beat Sync", "Phonk", "Cinematic", "Fast Cuts"] as const;
const ASPECT_OPTIONS: EditorAspectRatio[] = ["9:16", "16:9", "1:1", "4:5"];
const RESOLUTION_OPTIONS: Array<{ id: EditorBlueprint["resolution"]; label: string }> = [
  { id: "720p", label: "720p" },
  { id: "1080p", label: "1080p" },
  { id: "2k", label: "2K" },
  { id: "4k", label: "4K" },
];
const FPS_OPTIONS: FrameRate[] = [30, 60];

export const AiEditScreen: React.FC<AiEditScreenProps> = ({
  onStartAiEditJob,
  onBackHome,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaItems, setMediaItems] = useState<AttachedMediaItem[]>([]);
  const [probing, setProbing] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<EditorAspectRatio>("9:16");
  const [resolution, setResolution] = useState<EditorBlueprint["resolution"]>("1080p");
  const [fps, setFps] = useState<FrameRate>(60);
  const [autoExport, setAutoExport] = useState(false);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);

  const handleFilesAdded = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setProbing(true);
    try {
      const remaining = Math.max(0, 20 - mediaItems.length);
      const batch = files.slice(0, remaining);
      const probedList: AttachedMediaItem[] = [];
      for (let i = 0; i < batch.length; i++) {
        const res = await probeMediaFile(batch[i], {
          frameCount: 4,
          defaultImageDurationSec: 4.0,
        });
        probedList.push({
          ...res,
          id: `ai_m_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        });
      }
      setMediaItems((prev) => [...prev, ...probedList]);
    } finally {
      setProbing(false);
    }
  };

  const handleRemoveMedia = (id: string) => {
    setMediaItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleApplyChip = (chip: string) => {
    setPrompt((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${trimmed}, ${chip}`;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim() || "Beat Sync";
    const firstClipName = mediaItems.find((m) => m.type !== "audio")?.filename;
    const derivedTitle = firstClipName
      ? `${firstClipName.replace(/\.[^.]+$/, "").slice(0, 20)} AI`
      : `${cleanPrompt.slice(0, 24)} Edit`;

    onStartAiEditJob({
      title: derivedTitle,
      prompt: cleanPrompt,
      aspectRatio,
      resolution,
      fps,
      autoExport,
      mediaFiles: mediaItems.map((m) => ({
        mediaId: m.mediaId,
        filename: m.filename,
        type: m.type,
        durationMs: m.durationMs,
        previewUrl: m.previewUrl,
        thumbnailUrl: m.thumbnailUrl,
        thumbnails: m.thumbnails,
      })),
    });
  };

  return (
    <div className="min-h-[100dvh] bg-[#050406] text-stone-200 flex flex-col">
      {/* Subtle Ambient Gold/Crimson Glow */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(circle at 18% 10%, rgba(230,190,122,0.08), transparent 42%), radial-gradient(circle at 82% 88%, rgba(255,40,20,0.08), transparent 44%)",
        }}
      />

      {/* Minimal Top Header */}
      <header className="sticky top-0 z-20 border-b border-stone-800/80 bg-[#050406]/95 shrink-0">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            aria-label="Back to Home"
            className="neon-btn neon-btn-slate w-9 h-9 rounded-xl flex items-center justify-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <h1 className="font-display text-sm font-black tracking-wide text-white">
              AI Edit
            </h1>
          </div>
          <div className="w-9" aria-hidden="true" />
        </div>
      </header>

      {/* Clean & Focused Form */}
      <form
        onSubmit={handleSubmit}
        className="relative flex-1 w-full max-w-lg mx-auto px-4 py-5 flex flex-col gap-5"
      >
        {/* 1. Attach Media */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold uppercase tracking-wider text-amber-200/90">
              Media
            </label>
            <span className="text-[11px] font-mono text-stone-400">
              {mediaItems.length}/20
            </span>
          </div>

          <input
            ref={fileInputRef}
            data-testid="ai-edit-file-input"
            type="file"
            accept="video/*,image/*,audio/*"
            multiple
            className="hidden"
            onChange={(e) => void handleFilesAdded(e)}
          />

          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              data-testid="ai-edit-add-media-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={probing || mediaItems.length >= 20}
              className="shrink-0 w-20 h-18 rounded-xl border border-dashed border-amber-300/60 bg-[#110d0f] hover:bg-amber-400/10 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 transition disabled:opacity-50"
            >
              {probing ? (
                <Loader2 className="w-5 h-5 text-amber-300 animate-spin" />
              ) : (
                <FolderOpen className="w-5 h-5 text-amber-300" />
              )}
              <span className="text-[10px] font-bold text-amber-100">
                {probing ? "Reading" : "Gallery"}
              </span>
            </button>

            <button
              type="button"
              data-testid="ai-edit-media-picker-btn"
              onClick={() => setPickerModalOpen(true)}
              disabled={probing || mediaItems.length >= 20}
              className="shrink-0 w-20 h-18 rounded-xl border border-stone-700 bg-[#110d0f] hover:border-amber-300/50 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 transition disabled:opacity-50"
            >
              <Grid2x2 className="w-5 h-5 text-orange-300" />
              <span className="text-[10px] font-bold text-stone-200">Media Picker</span>
            </button>

            {mediaItems.map((item) => {
              const safeThumb = getSafeImageThumb({
                thumbnailUrl: item.thumbnailUrl,
                thumbnails: item.thumbnails,
                previewUrl: item.previewUrl,
                mediaType: item.type,
              });
              return (
                <div
                  key={item.id}
                  data-testid="ai-edit-media-thumb"
                  className="relative shrink-0 w-18 h-18 rounded-xl overflow-hidden bg-[#140e0d] border border-stone-700/80"
                >
                  {safeThumb ? (
                    <img
                      src={safeThumb}
                      alt={item.filename}
                      className="w-full h-full object-cover"
                    />
                  ) : item.type === "audio" ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-emerald-950/35 px-1">
                      <AudioWaveform className="w-5 h-5 text-emerald-300" />
                      <span className="text-[8px] text-emerald-200 truncate max-w-full">
                        {item.filename}
                      </span>
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1 px-1">
                      <Film className="w-5 h-5 text-amber-300/80" />
                      <span className="text-[8px] text-stone-300 truncate max-w-full">
                        {item.filename}
                      </span>
                    </div>
                  )}

                  <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 py-0.5 text-[8px] font-mono text-white leading-none">
                    {formatDurationLabel(item.durationMs, item.type)}
                  </span>

                  <button
                    type="button"
                    onClick={() => handleRemoveMedia(item.id)}
                    aria-label={`Remove ${item.filename}`}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 border border-white/25 text-white flex items-center justify-center cursor-pointer hover:bg-rose-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Edit Prompt / Style */}
        <section className="space-y-2.5">
          <label
            htmlFor="ai-edit-prompt"
            className="block text-xs font-extrabold uppercase tracking-wider text-amber-200/90"
          >
            Edit Prompt / Style
          </label>
          <input
            id="ai-edit-prompt"
            data-testid="ai-edit-prompt-input"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Beat Sync, Phonk, Cinematic, Fast Cuts..."
            className="w-full rounded-xl border border-stone-800 bg-[#0c090a] px-3.5 py-3 text-sm text-white placeholder:text-stone-500 outline-none focus:border-amber-300 transition"
          />
          <div className="flex flex-wrap gap-2">
            {STYLE_CHIPS.map((chip) => {
              const active = prompt.toLowerCase().includes(chip.toLowerCase());
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleApplyChip(chip)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    active
                      ? "border-amber-300 bg-amber-400/20 text-amber-100"
                      : "border-stone-800 bg-[#110d0f] text-stone-300 hover:border-stone-700"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Aspect Ratio / Size */}
        <section className="space-y-2">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-amber-200/90">
            Aspect Ratio
          </label>
          <div className="grid grid-cols-4 gap-2">
            {ASPECT_OPTIONS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                data-testid={`ai-aspect-${ratio}`}
                onClick={() => setAspectRatio(ratio)}
                className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                  aspectRatio === ratio
                    ? "border-amber-300 bg-gradient-to-br from-amber-400/25 to-orange-500/18 text-white shadow-[0_0_12px_rgba(230,190,122,0.2)]"
                    : "border-stone-800 bg-[#0c090a] text-stone-400 hover:text-stone-200"
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
        </section>

        {/* 4. Resolution & FPS */}
        <section className="space-y-2.5">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-amber-200/90">
            Resolution &amp; FPS
          </label>
          <div className="grid grid-cols-4 gap-2">
            {RESOLUTION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`ai-res-${opt.id}`}
                onClick={() => setResolution(opt.id)}
                className={`py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                  resolution === opt.id
                    ? "border-amber-300 bg-amber-400/20 text-white"
                    : "border-stone-800 bg-[#0c090a] text-stone-400 hover:text-stone-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {FPS_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                data-testid={`ai-fps-${rate}`}
                onClick={() => setFps(rate)}
                className={`py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                  fps === rate
                    ? "border-amber-300 bg-amber-400/20 text-white"
                    : "border-stone-800 bg-[#0c090a] text-stone-400 hover:text-stone-200"
                }`}
              >
                {rate} fps
              </button>
            ))}
          </div>
        </section>

        {/* 5. Automatically Export to Gallery Toggle */}
        <section className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-[#0c090a] px-4 py-3.5">
          <span className="text-xs font-bold text-white">
            Automatically export to Gallery
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={autoExport}
            aria-label="Automatically export to Gallery"
            data-testid="ai-auto-export-toggle"
            onClick={() => setAutoExport((v) => !v)}
            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
              autoExport ? "bg-emerald-500" : "bg-stone-700"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                autoExport ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </section>

        {/* 6. Primary CTA */}
        <button
          type="submit"
          data-testid="start-ai-edit-btn"
          className="mt-auto w-full py-3.5 rounded-2xl text-sm font-black tracking-wide text-[#050406] flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(230,190,122,0.35)] active:scale-[0.99] transition cursor-pointer pb-safe"
          style={{
            background: "linear-gradient(135deg, #fff4cf 0%, #e6be7a 45%, #ff7a36 100%)",
          }}
        >
          <Sparkles className="w-4 h-4" />
          Start AI Edit
        </button>
      </form>

      <QuickMediaPickerModal
        open={pickerModalOpen}
        title="Media Picker — AI Edit"
        acceptTypes={["video", "image", "audio"]}
        onClose={() => setPickerModalOpen(false)}
        onOpenGallery={() => fileInputRef.current?.click()}
        onSelectItems={(picked) => {
          const converted: AttachedMediaItem[] = picked.map((p, idx) => ({
            id: `ai_pk_${Date.now()}_${idx}`,
            mediaId: p.mediaId || `pk_${idx}`,
            filename: p.filename,
            type: p.type === "sfx" ? "audio" : p.type,
            durationMs: p.durationMs,
            durationSec: p.durationMs / 1000,
            previewUrl: p.previewUrl || "",
            thumbnailUrl: p.thumbnailUrl,
            thumbnails: p.thumbnails || [],
          }));
          setMediaItems((prev) => [...prev, ...converted].slice(0, 20));
        }}
      />
    </div>
  );
};
