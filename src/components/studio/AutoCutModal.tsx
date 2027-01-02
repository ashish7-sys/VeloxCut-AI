/**
 * VeloxCut AI — AutoCut Smart Pick & Beat-Synced Generator (Module 8)
 */
import React, { useRef, useState } from "react";
import { Check, FolderOpen, Grid2x2, Loader2, Music, Sparkles, X } from "lucide-react";
import type { RecentMediaDraftItem } from "../HomeScreen";
import { probeMediaFile } from "../../engine/mediaProbe";
import { QuickMediaPickerModal } from "./QuickMediaPickerModal";

interface AutoCutModalProps {
  open: boolean;
  onClose: () => void;
  onGenerateProject: (title: string, media: RecentMediaDraftItem[]) => void;
}

const DEMO_POOL: Array<RecentMediaDraftItem & { id: string }> = [
  {
    id: "ac_drift",
    filename: "night_tunnel_drift.mp4",
    type: "video",
    durationMs: 3200,
    previewUrl: "/src/assets/images/clip_drift_night_1798542004652.jpg",
  },
  {
    id: "ac_watch",
    filename: "calibre_09_macro.mp4",
    type: "video",
    durationMs: 2800,
    previewUrl: "/src/assets/images/clip_product_watch_1798542007154.jpg",
  },
  {
    id: "ac_skyline",
    filename: "rooftop_skyline.jpg",
    type: "image",
    durationMs: 2500,
    previewUrl: "/src/assets/images/clip_rooftop_skyline_1798542005455.jpg",
  },
  {
    id: "ac_runner",
    filename: "street_runner_cut.mp4",
    type: "video",
    durationMs: 3000,
    previewUrl: "/src/assets/images/clip_street_runner_1798542005605.jpg",
  },
];

export const AutoCutModal: React.FC<AutoCutModalProps> = ({
  open,
  onClose,
  onGenerateProject,
}) => {
  const [pool, setPool] = useState(DEMO_POOL);
  const [selectedIds, setSelectedIds] = useState<string[]>(["ac_drift", "ac_watch", "ac_runner"]);
  const [phase, setPhase] = useState<"pick" | "processing">("pick");
  const [musicLabel, setMusicLabel] = useState("Midnight Drift Phonk (138 BPM)");
  const [pickerOpen, setPickerOpen] = useState(false);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files) return;
    const added: Array<RecentMediaDraftItem & { id: string }> = [];
    for (const f of Array.from(files).slice(0, 8)) {
      const probed = await probeMediaFile(f, { frameCount: 2, defaultImageDurationSec: 2.5 });
      added.push({
        id: `ac_up_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        mediaId: probed.mediaId,
        filename: probed.filename,
        type: probed.type,
        durationMs: Math.min(3500, probed.durationMs),
        previewUrl: probed.previewUrl,
        thumbnailUrl: probed.thumbnailUrl,
        thumbnails: probed.thumbnails,
      });
    }
    setPool((prev) => [...added, ...prev]);
    setSelectedIds((prev) => [...prev, ...added.map((a) => a.id)]);
  };

  const runAutoCut = () => {
    const items = selectedIds
      .map((id) => pool.find((p) => p.id === id))
      .filter((x): x is RecentMediaDraftItem & { id: string } => Boolean(x));
    if (items.length === 0) return;
    setPhase("processing");
    window.setTimeout(() => {
      onGenerateProject("AutoCut Beat Reel", items);
      setPhase("pick");
      onClose();
    }, 1150);
  };

  return (
    <div
      data-testid="autocut-modal"
      className="fixed inset-0 z-[90] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="AutoCut Smart Edit"
    >
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AutoCut"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-sm font-black text-white">AutoCut</h2>
        <span className="text-xs font-mono text-amber-200">{selectedIds.length} picked</span>
      </div>

      {phase === "processing" ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="w-20 h-20 rounded-full border-2 border-amber-300/60 bg-gradient-to-br from-[#ff2e63]/25 to-amber-400/20 flex items-center justify-center">
            <Loader2 className="w-9 h-9 text-amber-300 animate-spin" />
          </div>
          <p className="text-base font-black text-white">Tuning into the right melody...</p>
          <p className="text-xs text-stone-400 max-w-xs">
            Matching cuts, beat markers, and transitions to {musicLabel}.
          </p>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <input
              ref={galleryRef}
              type="file"
              accept="video/*,image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleUpload(e.target.files)}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => galleryRef.current?.click()}
                className="py-3 px-3 rounded-2xl border border-dashed border-amber-300/65 bg-amber-400/10 flex items-center justify-center gap-2 text-xs font-extrabold text-amber-100 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-amber-300" />
                Gallery
              </button>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="py-3 px-3 rounded-2xl border border-stone-700 bg-[#0c090a] flex items-center justify-center gap-2 text-xs font-extrabold text-stone-200 cursor-pointer hover:border-amber-300/50"
              >
                <Grid2x2 className="w-4 h-4 text-orange-300" />
                Media Picker
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {pool.map((item) => {
                const picked = selectedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggle(item.id)}
                    className={`relative aspect-square rounded-2xl overflow-hidden border-2 cursor-pointer ${
                      picked ? "border-amber-300" : "border-stone-800"
                    }`}
                  >
                    <img
                      src={item.thumbnailUrl || item.previewUrl}
                      alt={item.filename}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${
                        picked ? "bg-amber-300 text-[#050406]" : "bg-black/60 text-white border border-stone-500"
                      }`}
                    >
                      {picked ? <Check className="w-3.5 h-3.5" /> : ""}
                    </span>
                    <span className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-left text-[10px] font-bold text-white truncate">
                      {item.filename}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border border-stone-800 bg-[#0c090a] p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Music className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-xs font-bold text-white truncate">{musicLabel}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMusicLabel((prev) =>
                    prev.includes("Phonk")
                      ? "Velocity Trap Bounce (128 BPM)"
                      : prev.includes("Trap")
                        ? "Amber Trailer Tension (100 BPM)"
                        : "Midnight Drift Phonk (138 BPM)",
                  )
                }
                className="text-[11px] font-bold text-amber-200 shrink-0 cursor-pointer"
              >
                Replace
              </button>
            </div>
          </div>

          <div className="p-4 border-t border-stone-800 bg-[#0c090a] shrink-0">
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={runAutoCut}
              className="w-full py-3.5 rounded-2xl text-sm font-black text-[#050406] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
              style={{ background: "linear-gradient(135deg,#fff4cf,#e6be7a,#ff7a36)" }}
            >
              <Sparkles className="w-4 h-4" />
              AutoCut ({selectedIds.length} items picked)
            </button>
          </div>
        </>
      )}

      <QuickMediaPickerModal
        open={pickerOpen}
        title="Media Picker — AutoCut"
        acceptTypes={["video", "image"]}
        onClose={() => setPickerOpen(false)}
        onOpenGallery={() => galleryRef.current?.click()}
        onSelectItems={(picked) => {
          const added = picked.map((p, idx) => ({
            ...p,
            id: `ac_pk_${Date.now()}_${idx}`,
          }));
          setPool((prev) => [...added, ...prev]);
          setSelectedIds((prev) => [...prev, ...added.map((a) => a.id)]);
        }}
      />
    </div>
  );
};
