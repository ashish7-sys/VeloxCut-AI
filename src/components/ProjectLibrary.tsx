import React, { useState } from "react";
import { Download, Film, RefreshCw, ShieldCheck, Trash2, Wand2 } from "lucide-react";
import type { ProjectSummary } from "../types/blueprint";
import { apiClient } from "../lib/apiClient";
import { PostEditReviewCard } from "./PostEditReviewCard";

interface ProjectLibraryProps {
  projects: ProjectSummary[];
  onReEdit: (project: ProjectSummary) => void;
  onDelete: (projectId: string) => void;
}

export function ProjectLibrary({ projects, onReEdit, onDelete }: ProjectLibraryProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [reviewOpenId, setReviewOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDownloadMp4 = async (project: ProjectSummary) => {
    setDownloadingId(project.id);
    setNotice(null);
    try {
      if (project.finalMp4S3Key) {
        const signed = await apiClient.presignDownload(
          project.finalMp4S3Key,
          `${project.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_v${project.latestVersion}_1080p60.mp4`,
        );
        if (signed.configured && signed.signedUrl) {
          const a = document.createElement("a");
          a.href = signed.signedUrl;
          a.download = `${project.title}.mp4`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          return;
        }
      }
      // Fallback: download the native v3.0.0 MP4 render blueprint JSON if B2 credentials aren't configured yet
      const a = document.createElement("a");
      a.href = `/api/projects/${project.id}/export/blueprint?v=${project.latestVersion}`;
      a.download = `${project.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_blueprint.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setNotice("Backblaze B2 credentials aren't set yet — downloaded the native 1080p60 render blueprint JSON instead.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not generate signed download link.");
    } finally {
      setDownloadingId(null);
    }
  };

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl bg-[#12161D] border border-white/8 p-10 text-center space-y-2">
        <Film className="h-6 w-6 text-stone-300 mx-auto" />
        <p className="text-sm font-medium text-white">Your library is empty</p>
        <p className="text-xs text-stone-300">Completed native 1080p60 MP4 edits appear here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {projects.map((project) => (
          <div
            key={project.id}
            className="rounded-2xl bg-[#12161D] border border-white/10 overflow-hidden flex flex-col"
          >
            <div className="relative aspect-[16/9] bg-[#050406] overflow-hidden">
              <img
                src={project.posterUrl}
                alt={project.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#12161D] via-transparent to-black/20" />
              <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white truncate">{project.title}</h3>
                  <p className="text-[11px] font-mono text-stone-300">
                    {project.aspectRatio} · {project.canvasWidth}×{project.canvasHeight} · {project.fps}fps MP4
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-emerald-300 shrink-0">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {project.qaScore}
                </span>
              </div>
            </div>

            <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-300">
                <span className="capitalize">{project.editStyle.replace(/_/g, " ")}</span>
                <span className="font-mono tabular-nums">
                  v{project.latestVersion} · {(project.durationMs / 1000).toFixed(1)}s · {project.bpm} BPM
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadMp4(project)}
                  disabled={downloadingId === project.id}
                  className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[#e6be7a] hover:bg-[#e6be7a] text-[#050406] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloadingId === project.id ? "Signing URL…" : "Download HD MP4"}
                </button>
                <button
                  type="button"
                  onClick={() => onReEdit(project)}
                  className="min-h-[40px] px-3 rounded-xl bg-white/8 border border-white/12 text-stone-300 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Re-Edit
                </button>
                <button
                  type="button"
                  onClick={() => setReviewOpenId((id) => (id === project.id ? null : project.id))}
                  className="min-h-[40px] px-3 rounded-xl bg-white/8 border border-white/12 text-amber-300 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Review
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(project.id)}
                  aria-label={`Delete ${project.title}`}
                  className="min-h-[40px] px-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {reviewOpenId === project.id && (
                <PostEditReviewCard projectId={project.id} projectTitle={project.title} />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
