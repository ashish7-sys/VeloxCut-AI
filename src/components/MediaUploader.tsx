import React, { useRef, useState } from "react";
import { FileVideo, FolderOpen, Grid2x2, Image as ImageIcon, Music, Sparkles, X } from "lucide-react";
import { QuickMediaPickerModal } from "./studio/QuickMediaPickerModal";

export interface SelectedMediaFile {
  id: string;
  file?: File;
  filename: string;
  type: "video" | "image" | "audio" | "sfx";
  durationMs: number;
  width?: number;
  height?: number;
  sizeBytes?: number;
  previewUrl?: string;
  s3Key?: string;
}

interface MediaUploaderProps {
  items: SelectedMediaFile[];
  referenceFile: SelectedMediaFile | null;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveItem: (id: string) => void;
  onSetReference: (file: File | null) => void;
  maxFiles?: number;
}

function formatSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MediaUploader({
  items,
  referenceFile,
  onAddFiles,
  onRemoveItem,
  onSetReference,
  maxFiles = 20,
}: MediaUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files?.length) onAddFiles(e.dataTransfer.files);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Source Media (Original Quality)</h3>
          <p className="text-xs text-stone-300">
            Videos, photos, audio/music — zero lossy browser compression
          </p>
        </div>
        <span className="text-xs font-mono text-stone-300 tabular-nums shrink-0">
          {items.length}/{maxFiles} files
        </span>
      </div>

      {/* Dual Gallery + Media Picker Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="rounded-xl border border-dashed border-white/18 bg-[#050406]/70 p-4 text-center space-y-3"
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="video/*,image/*,audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) onAddFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="py-2.5 px-3 rounded-xl border border-amber-300/60 bg-amber-400/15 text-xs font-extrabold text-amber-100 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 text-amber-300" />
            Gallery
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="py-2.5 px-3 rounded-xl border border-white/15 bg-white/5 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Grid2x2 className="w-4 h-4 text-orange-300" />
            Media Picker
          </button>
        </div>
        <p className="text-[11px] text-stone-300">
          Pick up to {maxFiles} clips, photos, or tracks in original quality
        </p>
      </div>

      <QuickMediaPickerModal
        open={pickerOpen}
        title="Media Picker"
        acceptTypes={["video", "image", "audio"]}
        onClose={() => setPickerOpen(false)}
        onOpenGallery={() => inputRef.current?.click()}
        onSelectItems={(picked) => {
          void (async () => {
            const files: File[] = [];
            for (const p of picked) {
              if (!p.previewUrl) continue;
              try {
                const res = await fetch(p.previewUrl);
                const blob = await res.blob();
                files.push(new File([blob], p.filename, { type: blob.type || "image/jpeg" }));
              } catch {
                // ignore
              }
            }
            if (files.length > 0) onAddFiles(files);
          })();
        }}
      />

      {/* Selected thumbnails grid */}
      {items.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="group relative rounded-xl bg-[#050406] border border-white/10 overflow-hidden"
            >
              <div className="aspect-[16/10] bg-[#181D26] flex items-center justify-center overflow-hidden">
                {item.previewUrl && item.type === "image" ? (
                  <img
                    src={item.previewUrl}
                    alt={item.filename}
                    className="h-full w-full object-cover"
                  />
                ) : item.previewUrl && item.type === "video" ? (
                  <video
                    src={item.previewUrl}
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : item.type === "audio" || item.type === "sfx" ? (
                  <Music className="h-6 w-6 text-amber-400/80" />
                ) : item.type === "image" ? (
                  <ImageIcon className="h-6 w-6 text-amber-400/80" />
                ) : (
                  <FileVideo className="h-6 w-6 text-stone-300" />
                )}
              </div>
              <button
                type="button"
                onClick={() => onRemoveItem(item.id)}
                aria-label={`Remove ${item.filename}`}
                className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-black/75 text-white flex items-center justify-center opacity-85 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <div className="p-2 space-y-0.5">
                <p className="text-[11px] font-medium text-white truncate">{item.filename}</p>
                <div className="flex items-center justify-between text-[10px] font-mono text-stone-300">
                  <span className="uppercase">{item.type}</span>
                  <span>
                    {item.width && item.height
                      ? `${item.width}×${item.height}`
                      : formatSize(item.sizeBytes) || `${(item.durationMs / 1000).toFixed(1)}s`}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Optional Reference Video Slot */}
      <div className="rounded-xl bg-[#050406]/80 border border-white/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Sparkles className="h-4 w-4 text-[#e6be7a] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">
              Optional Reference Video (Vibe Matching)
            </p>
            <p className="text-[11px] text-stone-300 truncate">
              {referenceFile
                ? `Attached: ${referenceFile.filename} (${(referenceFile.durationMs / 1000).toFixed(1)}s)`
                : "Leader 1 extracts pacing rhythm, color mood, and transition energy without cloning clips."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={refInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onSetReference(f);
              e.target.value = "";
            }}
          />
          {referenceFile ? (
            <button
              type="button"
              onClick={() => onSetReference(null)}
              className="min-h-[36px] px-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer"
            >
              Remove
            </button>
          ) : (
            <button
              type="button"
              onClick={() => refInputRef.current?.click()}
              className="min-h-[36px] px-3 rounded-lg bg-white/8 border border-white/12 text-stone-300 hover:bg-white/15 text-xs font-medium cursor-pointer"
            >
              Add Reference
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
