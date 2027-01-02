/**
 * VeloxCut AI — Batch Edit Captions Modal (Module 6)
 * Select all, count, Done, timestamped editable rows, Delete selected.
 */
import React, { useState } from "react";
import { Check, Trash2, X } from "lucide-react";
import type { TextOverlay } from "../../types/editor";
import {
  batchDeleteTextOverlays,
  formatCaptionTimestamp,
} from "../../engine/captionHelper";

interface BatchCaptionsModalProps {
  open: boolean;
  textTrack: TextOverlay[];
  onClose: () => void;
  onReplaceTextTrack: (next: TextOverlay[]) => void;
}

export const BatchCaptionsModal: React.FC<BatchCaptionsModalProps> = ({
  open,
  textTrack,
  onClose,
  onReplaceTextTrack,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  if (!open) return null;

  const allSelected = textTrack.length > 0 && selectedIds.length === textTrack.length;

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : textTrack.map((t) => t.id));
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleEditText = (id: string, val: string) => {
    onReplaceTextTrack(textTrack.map((t) => (t.id === id ? { ...t, content: val } : t)));
  };

  const handleDeleteSelected = () => {
    onReplaceTextTrack(batchDeleteTextOverlays(textTrack, new Set(selectedIds)));
    setSelectedIds([]);
  };

  return (
    <div
      data-testid="batch-captions-modal"
      className="fixed inset-0 z-[95] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Batch edit captions"
    >
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={toggleAll}
          className="text-xs font-bold text-amber-200 cursor-pointer"
        >
          {allSelected ? "Unselect all" : "Select all"}
        </button>
        <span className="text-xs font-black text-white">{textTrack.length} captions</span>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-xl bg-amber-300 text-[#050406] text-xs font-black flex items-center gap-1 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" /> Done
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2 max-w-lg w-full mx-auto">
        {textTrack.length === 0 ? (
          <div className="py-12 text-center text-xs text-stone-400">
            No captions or text overlays yet. Run Auto Captions or add text first.
          </div>
        ) : (
          textTrack.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`flex items-start gap-2.5 p-3 rounded-2xl border ${
                  checked
                    ? "border-amber-300/70 bg-amber-400/10"
                    : "border-stone-800 bg-[#0c090a]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleOne(item.id)}
                  className="mt-1 accent-amber-400 w-4 h-4 cursor-pointer"
                  aria-label={`Select caption ${item.content}`}
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <span className="text-[10px] font-mono text-amber-200">
                    {formatCaptionTimestamp(item.startSec)} – {formatCaptionTimestamp(item.endSec)}
                  </span>
                  <input
                    type="text"
                    value={item.content}
                    onChange={(e) => handleEditText(item.id, e.target.value)}
                    className="w-full bg-transparent text-xs font-bold text-white outline-none border-b border-stone-800 focus:border-amber-300 pb-1"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onReplaceTextTrack(textTrack.filter((t) => t.id !== item.id))}
                  aria-label="Delete caption"
                  className="p-1 text-stone-500 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {selectedIds.length > 0 && (
        <div className="p-4 border-t border-stone-800 bg-[#0c090a] shrink-0">
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="w-full py-3 rounded-xl border border-rose-500/60 bg-rose-500/20 text-xs font-black text-rose-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Delete {selectedIds.length} clips
          </button>
        </div>
      )}
    </div>
  );
};
