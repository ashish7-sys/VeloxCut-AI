import React from "react";
import { AlertCircle, CheckCircle2, Clock, Loader2, Play, ShieldCheck, Users } from "lucide-react";
import type { JobStage, RenderJobRecord } from "../types/blueprint";
import { formatDurationCompact } from "../lib/timeBudgets";

const STAGES: Array<{ id: JobStage; label: string; detail: string }> = [
  { id: "STAGE_1_PREFLIGHT", label: "Pre-Flight Check", detail: "Upfront asset inspection" },
  { id: "STAGE_2_AGENCY_LEADERS", label: "2 Agency Leaders", detail: "Creative + VFX/Audio blueprint" },
  { id: "STAGE_3_QA_PRE_RENDER", label: "QA Pass 1 · Pre-Render", detail: "Beat, LUT & bounds audit" },
  { id: "STAGE_4_PROXY_480P_GATE", label: "QA Pass 2 · 480p Proxy", detail: "Fast real-frame review gate" },
  { id: "STAGE_5_NATIVE_1080P60_RENDER", label: "1080p60 MP4 Encode", detail: "CRF 17 · 320k AAC · -14 LUFS" },
  { id: "STAGE_6_QA_POST_RENDER", label: "QA Pass 3 · Vision QA", detail: "Dual strict approval & early exit" },
  { id: "STAGE_7_COMPLETE", label: "Saved to Private B2", detail: "48h raw-clip cleanup scheduled" },
];

interface JobProgressStepperProps {
  jobs: RenderJobRecord[];
  onResumeJob: (jobId: string) => void;
}

export function JobProgressStepper({ jobs, onResumeJob }: JobProgressStepperProps) {
  if (jobs.length === 0) {
    return (
      <div className="rounded-2xl bg-[#12161D] border border-white/8 p-10 text-center space-y-2">
        <Users className="h-6 w-6 text-stone-300 mx-auto" />
        <p className="text-sm font-medium text-white">No agency jobs yet</p>
        <p className="text-xs text-stone-300">
          Launch an edit from Studio to watch both Leaders and both Strict Reviewers live.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {jobs.map((job) => {
        const lastCp = job.checkpoints[job.checkpoints.length - 1];
        const completedSet = new Set(lastCp?.completedStages ?? []);
        const consumedSec = lastCp?.budgetConsumedSec ?? 0;

        return (
          <div
            key={job.id}
            className="rounded-2xl bg-[#12161D] border border-white/10 p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-white">{job.projectTitle}</h3>
                  <span className="text-xs font-mono text-stone-300">v{job.irVersionNumber}</span>
                  <span
                    className={`text-xs font-semibold ${
                      job.status === "completed"
                        ? "text-emerald-400"
                        : job.status === "failed"
                          ? "text-rose-400"
                          : "text-[#e6be7a]"
                    }`}
                  >
                    · {job.status === "completed" ? "Approved & Ready" : job.status}
                  </span>
                </div>
                <p className="text-xs text-stone-300">{job.directorEngine}</p>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-stone-300 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[#e6be7a]" />
                  {formatDurationCompact(consumedSec)} / {formatDurationCompact(job.timeBudgetSec)} cap
                </span>
                {job.qaScore != null && (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {job.qaScore}/100
                  </span>
                )}
              </div>
            </div>

            {/* Progress bar */}
            <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  job.status === "completed" ? "bg-emerald-500" : "bg-[#e6be7a]"
                }`}
                style={{ width: `${job.progressPct}%` }}
              />
            </div>

            {/* 7-stage grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {STAGES.map((stage) => {
                const done = completedSet.has(stage.id);
                const active = job.currentStage === stage.id && job.status === "running";
                return (
                  <div
                    key={stage.id}
                    className={`rounded-xl border p-3 ${
                      done
                        ? "bg-emerald-500/8 border-emerald-500/25"
                        : active
                          ? "bg-[#e6be7a]/10 border-[#e6be7a]/40"
                          : "bg-[#050406]/60 border-white/8"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 text-[#e6be7a] animate-spin shrink-0" />
                      ) : (
                        <div className="h-3.5 w-3.5 rounded-full border border-white/20 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-white truncate">{stage.label}</span>
                    </div>
                    <p className="text-[11px] text-stone-300 mt-1 leading-snug">{stage.detail}</p>
                  </div>
                );
              })}
            </div>

            {/* 2 Leaders + 2 Strict Reviewers Live QA Log */}
            {job.agencyLogs && job.agencyLogs.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-white/8">
                <div className="text-xs font-semibold text-stone-300 flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 text-[#e6be7a]" />
                  Human Editing Agency Log (2 Leaders + 2 Strict Reviewers)
                </div>
                <div className="space-y-2">
                  {job.agencyLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl bg-[#050406] border border-white/8 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-white">{log.agentLabel}</span>
                          <span className="text-[10px] font-mono text-stone-300">
                            {log.modelUsed}
                          </span>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wider ${
                              log.verdict === "approved"
                                ? "text-emerald-400"
                                : log.verdict === "ticket"
                                  ? "text-amber-400"
                                  : "text-amber-400"
                            }`}
                          >
                            {log.verdict === "ticket"
                              ? "Fix Ticket Issued"
                              : log.verdict === "approved"
                                ? "Approved"
                                : "Blueprint Plan"}
                          </span>
                        </div>
                        <p className="text-xs text-stone-300 leading-relaxed">{log.summary}</p>
                        {log.fixTickets.length > 0 && (
                          <ul className="space-y-0.5 pt-1">
                            {log.fixTickets.map((ticket, i) => (
                              <li key={i} className="text-[11px] text-amber-300 flex gap-1.5">
                                <AlertCircle className="h-3 w-3 shrink-0 mt-0.5" />
                                <span>{ticket}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <span className="text-xs font-mono text-stone-300 shrink-0 tabular-nums">
                        {log.score}/100
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {job.status === "paused_budget" && (
              <button
                type="button"
                onClick={() => onResumeJob(job.id)}
                className="min-h-[40px] px-4 rounded-xl bg-[#e6be7a] text-[#050406] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Resume from Checkpoint
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
