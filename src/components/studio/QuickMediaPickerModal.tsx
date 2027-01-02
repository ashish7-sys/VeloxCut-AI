/**
 * VeloxCut AI — Unified In-App Media Picker Modal (Recents / Saved Blobs / Stock)
 * Always paired alongside direct native Gallery selection so users have both choices everywhere.
 */
import React, { useEffect, useState } from "react";
import { AudioWaveform, Check, Film, FolderOpen, Image as ImageIcon, X } from "lucide-react";
import type { RecentMediaDraftItem } from "../HomeScreen";
import {
  getOrCreateMediaObjectUrl,
  listAllMediaBlobRecords,
} from "../../engine/mediaBlobStore";
import {
  formatDurationLabel,
  getSafeImageThumb,
  isAudioFile,
  isVideoFile,
} from "../../engine/mediaProbe";

interface PickerTile extends RecentMediaDraftItem {
  id: string;
  durationLabel: string;
}

const STARTER_STOCK: PickerTile[] = [
  {
    id: "stock_drift",
    filename: "night_tunnel_drift.mp4",
    type: "video",
    durationMs: 6000,
    durationLabel: "00:06",
    previewUrl: "/src/assets/images/clip_drift_night_1798542004652.jpg",
  },
  {
    id: "stock_watch",
    filename: "calibre_09_macro.mp4",
    type: "video",
    durationMs: 5000,
    durationLabel: "00:05",
    previewUrl: "/src/assets/images/clip_product_watch_1798542007154.jpg",
  },
  {
    id: "stock_skyline",
    filename: "rooftop_skyline.jpg",
    type: "image",
    durationMs: 4000,
    durationLabel: "Photo",
    previewUrl: "/src/assets/images/clip_rooftop_skyline_1798542005455.jpg",
  },
  {
    id: "stock_runner",
    filename: "street_runner_cut.mp4",
    type: "video",
    durationMs: 5000,
    durationLabel: "00:05",
    previewUrl: "/src/assets/images/clip_street_runner_1798542005605.jpg",
  },
];

interface QuickMediaPickerModalProps {
  open: boolean;
  title?: string;
  allowMultiple?: boolean;
  acceptTypes?: Array<"video" | "image" | "audio">;
  onClose: () => void;
  onSelectItems: (items: RecentMediaDraftItem[]) => void;
  onOpenGallery?: () => void;
}

export const QuickMediaPickerModal: React.FC<QuickMediaPickerModalProps> = ({
  open,
  title = "Media Picker",
  allowMultiple = true,
  acceptTypes = ["video", "image"],
  onClose,
  onSelectItems,
  onOpenGallery,
}) => {
  const [tiles, setTiles] = useState<PickerTile[]>(STARTER_STOCK);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<"all" | "video" | "image" | "audio">("all");

  useEffect(() => {
    if (!open) return;
    setSelectedIds([]);
    let cancelled = false;

    void (async () => {
      try {
        const records = await listAllMediaBlobRecords();
        const dbTiles: PickerTile[] = [];
        for (const rec of records.slice(0, 36)) {
          const mime = (rec.mimeType || "").toLowerCase();
          const name = rec.filename || rec.mediaId;
          const kind: "video" | "image" | "audio" =
            mime.startsWith("audio/") || isAudioFile({ name, type: mime })
              ? "audio"
              : mime.startsWith("video/") || isVideoFile(name)
                ? "video"
                : "image";
          if (!acceptTypes.includes(kind)) continue;
          const url = await getOrCreateMediaObjectUrl(rec.mediaId);
          if (!url) continue;
          dbTiles.push({
            id: `db_${rec.mediaId}`,
            mediaId: rec.mediaId,
            filename: name,
            type: kind,
            durationMs: kind === "image" ? 4000 : 6000,
            durationLabel: kind === "image" ? "Photo" : kind === "audio" ? "Audio" : "Saved",
            previewUrl: url,
            thumbnailUrl: kind === "image" ? url : undefined,
          });
        }
        if (!cancelled) {
          const filteredStock = STARTER_STOCK.filter((s) =>
            acceptTypes.includes(s.type as "video" | "image" | "audio"),
          );
          setTiles([...dbTiles, ...filteredStock]);
        }
      } catch {
        // Keep starter stock fallback
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, acceptTypes]);

  if (!open) return null;

  const visible = tiles.filter((t) => filter === "all" || t.type === filter);

  const toggle = (id: string) => {
    if (!allowMultiple) {
      setSelectedIds([id]);
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 20),
    );
  };

  const handleConfirm = () => {
    const picked = selectedIds
      .map((id) => tiles.find((t) => t.id === id))
      .filter((t): t is PickerTile => Boolean(t))
      .map(({ mediaId, filename, type, durationMs, previewUrl, thumbnailUrl, thumbnails }) => ({
        mediaId,
        filename,
        type,
        durationMs: durationMs || 4000,
        previewUrl,
        thumbnailUrl,
        thumbnails,
      }));
    if (picked.length > 0) {
      onSelectItems(picked);
    }
    onClose();
  };

  return (
    <div
      data-testid="quick-media-picker-modal"
      className="fixed inset-0 z-[95] bg-[#050406]/96 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800/80 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close media picker"
          className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-sm font-extrabold text-white">{title}</h2>
        {onOpenGallery ? (
          <button
            type="button"
            data-testid="quick-picker-open-gallery-btn"
            onClick={() => {
              onClose();
              onOpenGallery();
            }}
            className="neon-btn neon-btn-amber px-2.5 h-8 rounded-lg text-[11px] font-bold flex items-center gap-1"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Gallery
          </button>
        ) : (
          <div className="w-8" />
        )}
      </div>

      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-stone-800/70 bg-[#080608] shrink-0">
        {(["all", ...acceptTypes] as Array<"all" | "video" | "image" | "audio">).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1 rounded-lg text-xs font-bold capitalize border cursor-pointer ${
              filter === tab
                ? "border-amber-300 bg-amber-400/20 text-white"
                : "border-transparent text-stone-400 hover:text-white"
            }`}
          >
            {tab === "all" ? "All" : tab === "video" ? "Videos" : tab === "image" ? "Photos" : "Audio"}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <div className="grid grid-cols-3 gap-1.5 max-w-3xl mx-auto">
          {visible.map((tile) => {
            const orderIdx = selectedIds.indexOf(tile.id);
            const isPicked = orderIdx >= 0;
            const thumb = getSafeImageThumb({
              thumbnailUrl: tile.thumbnailUrl,
              thumbnails: tile.thumbnails,
              previewUrl: tile.previewUrl,
              mediaType: tile.type,
            });
            return (
              <button
                key={tile.id}
                type="button"
                data-testid={`quick-picker-tile-${tile.id}`}
                onClick={() => toggle(tile.id)}
                className={`relative aspect-square rounded-lg overflow-hidden bg-[#140e0d] border-2 cursor-pointer transition ${
                  isPicked ? "border-amber-300" : "border-transparent"
                }`}
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt={tile.filename}
                    className={`w-full h-full object-cover ${isPicked ? "opacity-80" : ""}`}
                  />
                ) : tile.type === "audio" ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 bg-emerald-950/35">
                    <AudioWaveform className="w-5 h-5 text-emerald-300" />
                    <span className="text-[9px] text-emerald-100 truncate max-w-full">
                      {tile.filename}
                    </span>
                  </div>
                ) : tile.type === "video" ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 bg-[#16100e]">
                    <Film className="w-5 h-5 text-amber-300/80" />
                    <span className="text-[9px] text-stone-300 truncate max-w-full">
                      {tile.filename}
                    </span>
                  </div>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2">
                    <ImageIcon className="w-5 h-5 text-amber-300/80" />
                    <span className="text-[9px] text-stone-300 truncate max-w-full">
                      {tile.filename}
                    </span>
                  </div>
                )}

                <span
                  className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black border ${
                    isPicked
                      ? "bg-[#e6be7a] text-[#050406] border-[#fff8de]"
                      : "bg-black/45 text-transparent border-white/75"
                  }`}
                >
                  {isPicked ? orderIdx + 1 : ""}
                </span>

                <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-mono text-white">
                  {tile.durationLabel || formatDurationLabel(tile.durationMs, tile.type)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 py-3 border-t border-stone-800/80 bg-[#0c090a] flex items-center justify-between gap-3 shrink-0 pb-safe">
        <div className="flex items-center gap-2 text-xs text-stone-300">
          <Check className="w-4 h-4 text-amber-300" />
          <span>{selectedIds.length} selected</span>
        </div>
        <button
          type="button"
          data-testid="quick-picker-confirm-btn"
          disabled={selectedIds.length === 0}
          onClick={handleConfirm}
          className="neon-btn neon-btn-cyan px-6 py-2.5 text-xs font-extrabold disabled:opacity-45"
        >
          Add ({selectedIds.length})
        </button>
      </div>
    </div>
  );
};
