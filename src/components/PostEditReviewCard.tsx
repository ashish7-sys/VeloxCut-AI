import React, { useState } from "react";
import { Brain, Check, Loader2, Star } from "lucide-react";
import { apiClient } from "../lib/apiClient";
import { submitReviewAndLessonsToFirestore } from "../lib/firestoreService";
import { useAuth } from "../context/AuthContext";
import type { LearningLesson } from "../types/blueprint";

const FEEDBACK_CHIPS = [
  "Beat Sync",
  "Transitions",
  "Color Grade",
  "Pacing",
  "Audio Mix",
  "Text/3D",
];

interface PostEditReviewCardProps {
  projectId: string;
  projectTitle: string;
}

export function PostEditReviewCard({ projectId, projectTitle }: PostEditReviewCardProps) {
  const { user, setLessons } = useAuth();
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedLessons, setSavedLessons] = useState<LearningLesson[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const distilled = await apiClient.distillReview({
        projectId,
        projectTitle,
        rating,
        tags: selectedTags,
        comment,
      });

      let persisted: LearningLesson[] = distilled.lessons.map((l, i) => ({
        id: `local_${Date.now()}_${i}`,
        category: l.category,
        rule: l.rule,
        priority: l.priority,
        active: true,
        sourceProjectId: projectId,
        createdAt: new Date().toISOString(),
      }));

      if (user) {
        try {
          persisted = await submitReviewAndLessonsToFirestore({
            ownerId: user.uid,
            projectId,
            rating,
            tags: selectedTags,
            comment,
            lessons: distilled.lessons,
          });
        } catch {
          // Keep synthesized lessons in active memory state even if offline
        }
      }

      setSavedLessons(persisted);
      setLessons((prev) => [...persisted, ...prev].slice(0, 20));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save review.");
    } finally {
      setBusy(false);
    }
  };

  if (savedLessons) {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
          <Check className="h-4 w-4" />
          Learned {savedLessons.length} rule{savedLessons.length > 1 ? "s" : ""} for your future edits
        </div>
        <ul className="space-y-1.5">
          {savedLessons.map((l) => (
            <li key={l.id} className="text-xs text-stone-300 flex gap-2">
              <Brain className="h-3.5 w-3.5 text-[#e6be7a] shrink-0 mt-0.5" />
              <span>
                <span className="font-semibold text-white">{l.category}:</span> {l.rule}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-white/10 bg-[#050406]/80 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
          <Brain className="h-3.5 w-3.5 text-[#e6be7a]" />
          Rate & Train AI Memory
        </div>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              aria-label={`Rate ${star} star${star > 1 ? "s" : ""}`}
              className="p-0.5 cursor-pointer"
            >
              <Star
                className={`h-4 w-4 transition-colors ${
                  star <= rating ? "fill-[#e6be7a] text-[#e6be7a]" : "text-stone-300"
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FEEDBACK_CHIPS.map((tag) => {
          const active = selectedTags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => toggleTag(tag)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                active
                  ? "bg-[#e6be7a]/15 border-[#e6be7a]/50 text-[#e6be7a]"
                  : "bg-white/4 border-white/10 text-stone-300 hover:text-white"
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Optional note (e.g. Shakes were slightly too strong on slow parts)"
          className="flex-1 min-h-[38px] rounded-lg bg-[#12161D] border border-white/10 px-3 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-[#e6be7a]"
        />
        <button
          type="submit"
          disabled={busy}
          className="neon-btn neon-btn-cyan min-h-[38px] px-4 text-xs inline-flex items-center gap-1.5 shrink-0"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save
        </button>
      </div>
      {error && <p className="text-[11px] text-rose-400">{error}</p>}
    </form>
  );
}
