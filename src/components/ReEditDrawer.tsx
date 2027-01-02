import React, { useState } from "react";
import { X } from "lucide-react";
import type { ProjectSummary } from "../types/blueprint";

interface ReEditDrawerProps {
  project: ProjectSummary | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (instruction: string) => Promise<void>;
}

const SUGGESTIONS = [
  "Change drop text color to cyan and boost shake impact",
  "Rename hero title to \"APEX\" with white typography",
  "Amplify 3D drop zoom and make shake subtle",
  "Switch hero text accent to amber gold",
];

export const ReEditDrawer: React.FC<ReEditDrawerProps> = ({
  project,
  isSubmitting,
  onClose,
  onSubmit,
}) => {
  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!project) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = instruction.trim();
    if (trimmed.length < 3) {
      setError("Describe the change you want to apply (at least 3 characters).");
      return;
    }
    setError(null);
    try {
      await onSubmit(trimmed);
      setInstruction("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to patch blueprint.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="re-edit-title"
    >
      <div className="w-full md:max-w-md bg-[#12161D] border-t md:border-t-0 md:border-l border-white/[0.12] rounded-t-3xl md:rounded-none flex flex-col max-h-[88vh] md:max-h-full">
        {/* Mobile grab handle */}
        <div className="md:hidden w-10 h-1 bg-white/20 rounded-full mx-auto mt-3" />

        <div className="p-5 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div>
            <h2 id="re-edit-title" className="text-lg font-semibold text-[#F8FAFC]">
              Re-edit {project.title}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Patches v{project.latestVersion} into v{project.latestVersion + 1} reusing stored media assets
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close re-edit drawer"
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex-1 overflow-y-auto space-y-4">
          <div className="space-y-2">
            <label htmlFor="re-edit-input" className="block text-xs font-medium text-[#CBD5E1]">
              Modification instruction
            </label>
            <textarea
              id="re-edit-input"
              rows={4}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder='Example: change drop text color to cyan, increase camera shake on drop, rename title to "OVERDRIVE"'
              className="w-full rounded-xl bg-[#050406] border border-white/[0.12] px-3.5 py-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#e6be7a] resize-none"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[#94A3B8]">Quick presets</p>
            <div className="flex flex-col gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setInstruction(s)}
                  className="text-left text-xs text-[#CBD5E1] hover:text-[#F8FAFC] px-3 py-2.5 rounded-lg bg-[#181D26] border border-white/[0.07] hover:border-white/[0.16] transition-colors cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <p className="text-xs text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg px-3 py-2">
              {error}
            </p>
          ) : null}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-lg border border-white/[0.12] text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] px-5 rounded-lg bg-[#e6be7a] text-[#050406] text-xs font-semibold hover:bg-[#e6be7a] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isSubmitting ? "Patching blueprint..." : `Apply as v${project.latestVersion + 1}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
