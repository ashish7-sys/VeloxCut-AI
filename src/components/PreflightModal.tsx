import React, { useState } from "react";
import { Check, Copy, Loader2, MessageSquare, Plus, Sparkles, X } from "lucide-react";
import type { AskAiEntry, EditStyle, PreflightMissingItem } from "../types/blueprint";
import { apiClient } from "../lib/apiClient";

interface PreflightModalProps {
  open: boolean;
  summary: string;
  editStyle: EditStyle;
  items: PreflightMissingItem[];
  onUpdateItems: (next: PreflightMissingItem[]) => void;
  onAttachFile: (item: PreflightMissingItem, file: File) => void;
  onContinue: (askAiLog: AskAiEntry[]) => void;
  onClose: () => void;
}

export function PreflightModal({
  open,
  summary,
  editStyle,
  items,
  onUpdateItems,
  onAttachFile,
  onContinue,
  onClose,
}: PreflightModalProps) {
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [askLog, setAskLog] = useState<AskAiEntry[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  if (!open) return null;

  const toggleSkip = (id: string) => {
    onUpdateItems(
      items.map((item) =>
        item.id === id
          ? { ...item, status: item.status === "builtin_or_skip" ? "missing" : "builtin_or_skip" }
          : item,
      ),
    );
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    try {
      const entry = await apiClient.askPreflightAi({
        question: question.trim(),
        editStyle,
        missingItems: items,
      });
      setAskLog((prev) => [entry, ...prev]);
      setQuestion("");
    } catch {
      setAskLog((prev) => [
        {
          question: question.trim(),
          guidance: "Search YouTube Audio Library or Pixabay for royalty-free clips matching your BPM.",
          externalSearchPrompt: `Find royalty-free ${editStyle.replace("_", " ")} sound/clip for: ${question.trim()}`,
          note: "VeloxCut skips live web search during editing to stay fast and free — paste this prompt into Gemini or YouTube to grab the exact clip/audio.",
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    } finally {
      setAsking(false);
    }
  };

  const copyPrompt = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // ignore
    }
  };

  const unresolvedCount = items.filter((i) => i.status === "missing").length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#12161D] border border-white/12 p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-widest text-[#e6be7a]">
              Pre-Flight Asset Check
            </div>
            <h2 className="text-lg font-bold text-white mt-0.5">Optional Missing Assets</h2>
            <p className="text-xs text-stone-300 mt-1">{summary}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pre-flight modal"
            className="p-1.5 rounded-lg border-stone-700 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center gap-3 ${
                item.status === "uploaded"
                  ? "border-emerald-500/35 bg-emerald-500/8"
                  : item.status === "builtin_or_skip"
                    ? "border-white/10 bg-[#050406]/50 opacity-80"
                    : "border-white/12 bg-[#050406]"
              }`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">{item.name}</span>
                  <span className="text-[10px] uppercase tracking-wider text-stone-300">
                    {item.category}
                  </span>
                </div>
                <p className="text-xs text-stone-300 mt-0.5 leading-snug">{item.whyNeeded}</p>
                {item.uploadedFilename && (
                  <p className="text-[11px] text-emerald-400 mt-1 font-mono truncate">
                    Attached: {item.uploadedFilename}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="min-h-[38px] px-3 rounded-lg bg-[#e6be7a] hover:bg-[#e6be7a] text-[#050406] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Plus className="h-3.5 w-3.5" />
                  Upload
                  <input
                    type="file"
                    className="hidden"
                    accept={
                      item.category === "bgm" || item.category === "sfx" || item.category === "voiceover"
                        ? "audio/*"
                        : item.category === "logo"
                          ? "image/*"
                          : "video/*,image/*"
                    }
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onAttachFile(item, file);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => toggleSkip(item.id)}
                  className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    item.status === "builtin_or_skip"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-white/5 border-white/12 text-stone-300 hover:bg-white/10"
                  }`}
                >
                  {item.status === "builtin_or_skip" ? "Using Built-in" : "Use Built-in / Skip"}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Built-in Ask AI Helper */}
        <div className="rounded-xl border border-white/10 bg-[#050406]/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setAskOpen((o) => !o)}
            className="w-full min-h-[44px] px-4 flex items-center justify-between text-xs font-semibold text-amber-300 hover:bg-white/5 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquare className="h-3.5 w-3.5" />
              Ask AI — Where do I grab this audio or clip?
            </span>
            <Sparkles className="h-3.5 w-3.5" />
          </button>

          {askOpen && (
            <div className="p-4 border-t border-white/8 space-y-3">
              <form onSubmit={handleAsk} className="flex gap-2">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g. best phonk bass drop SFX or slow-mo b-roll?"
                  className="flex-1 min-h-[40px] rounded-lg bg-[#12161D] border border-white/12 px-3 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#e6be7a]"
                />
                <button
                  type="submit"
                  disabled={asking}
                  className="min-h-[40px] px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {asking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Ask AI
                </button>
              </form>

              {askLog.map((entry, idx) => (
                <div key={entry.createdAt + idx} className="rounded-lg bg-[#12161D] border border-white/8 p-3 space-y-2 text-xs">
                  <div className="text-stone-300 leading-relaxed">{entry.guidance}</div>
                  <div className="rounded-lg bg-[#050406] border border-white/10 p-2.5 flex items-start gap-2">
                    <p className="font-mono text-[11px] text-amber-200 flex-1 leading-relaxed">
                      {entry.externalSearchPrompt}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyPrompt(entry.externalSearchPrompt, idx)}
                      className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copiedIdx === idx ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="text-[11px] text-stone-300 leading-snug">{entry.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onContinue(askLog)}
            className="flex-1 min-h-[46px] rounded-xl bg-[#e6be7a] hover:bg-[#e6be7a] text-[#050406] font-semibold text-sm cursor-pointer transition-colors"
          >
            {unresolvedCount > 0
              ? `Launch Edit (Auto Built-in for ${unresolvedCount} remaining)`
              : "Launch Native 1080p60 Edit"}
          </button>
        </div>
      </div>
    </div>
  );
}
