/**
 * VeloxCut AI — Local & Cloud Space Storage Manager Modal (Module 1)
 */
import React, { useEffect, useState } from "react";
import { HardDrive, Trash2, X } from "lucide-react";
import type { EditorBlueprint } from "../../types/editor";
import {
  clearSafeAppCache,
  estimateCacheBytes,
  estimateProjectSizeMb,
  formatBytesMb,
} from "../../lib/studioStorage";

interface SpaceStorageModalProps {
  open: boolean;
  projects: EditorBlueprint[];
  onClose: () => void;
}

export const SpaceStorageModal: React.FC<SpaceStorageModalProps> = ({
  open,
  projects,
  onClose,
}) => {
  const [cacheBytes, setCacheBytes] = useState(0);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCleared(false);
    void estimateCacheBytes().then(setCacheBytes);
  }, [open]);

  if (!open) return null;

  const totalProjectMb = projects.reduce((acc, bp) => acc + estimateProjectSizeMb(bp), 0);
  const quotaMb = 2048;
  const pct = Math.min(100, Math.round((totalProjectMb / quotaMb) * 100));

  return (
    <div
      data-testid="space-storage-modal"
      className="fixed inset-0 z-[90] bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-amber-300/35 bg-[#0c090a] p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-amber-300" />
            <h2 className="text-sm font-black text-white">Studio Space</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close space manager"
            className="w-8 h-8 rounded-lg border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-2xl border border-stone-800 bg-[#050406] p-4 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-bold text-stone-300">Estimated Projects &amp; Media</span>
            <span className="text-sm font-mono font-black text-amber-200">
              {totalProjectMb} MB / 2 GB
            </span>
          </div>
          <div className="h-2 rounded-full bg-stone-800 overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(4, pct)}%`,
                background: "linear-gradient(90deg, #e6be7a 0%, #ff7a36 60%, #ff2814 100%)",
              }}
            />
          </div>
          <p className="text-[11px] text-stone-400">
            Browser cache usage: <strong className="text-stone-200">{formatBytesMb(cacheBytes)}</strong> · {projects.length} saved timelines.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            clearSafeAppCache();
            setCleared(true);
            void estimateCacheBytes().then(setCacheBytes);
          }}
          className="w-full py-2.5 rounded-xl border border-rose-500/45 bg-rose-500/12 text-xs font-bold text-rose-200 flex items-center justify-center gap-2 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {cleared ? "Temporary Cache Cleared" : "Clear Temporary Cache"}
        </button>
      </div>
    </div>
  );
};
