import React from "react";
import { Clock, Zap } from "lucide-react";
import { TIME_BUDGET_TIERS } from "../lib/timeBudgets";

interface TimeBudgetSliderProps {
  valueSec: number;
  onChange: (sec: number) => void;
}

export function TimeBudgetSlider({ valueSec, onChange }: TimeBudgetSliderProps) {
  const currentIdx = Math.max(
    0,
    TIME_BUDGET_TIERS.findIndex((t) => t.sec === valueSec),
  );
  const tier = TIME_BUDGET_TIERS[currentIdx] ?? TIME_BUDGET_TIERS[1];

  return (
    <div className="rounded-xl bg-[#050406]/80 border border-white/10 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Clock className="h-3.5 w-3.5 text-[#e6be7a]" />
            Max Time Limit (Finishes Faster Whenever Ready)
          </div>
          <p className="text-[11px] text-stone-300 mt-0.5">
            Strictly an upper safety cap — exits early as soon as both Reviewers approve.
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-mono font-bold text-[#e6be7a] tabular-nums">
            Up to {tier.label}
          </div>
          <div className="text-[10px] text-stone-300">{tier.tierName} Cap</div>
        </div>
      </div>

      <input
        type="range"
        min={0}
        max={TIME_BUDGET_TIERS.length - 1}
        step={1}
        value={currentIdx}
        onChange={(e) => onChange(TIME_BUDGET_TIERS[Number(e.target.value)].sec)}
        aria-label="Max time limit"
        className="w-full studio-slider"
      />

      <div className="flex justify-between text-[10px] font-mono text-stone-300">
        {TIME_BUDGET_TIERS.map((t) => (
          <button
            key={t.sec}
            type="button"
            onClick={() => onChange(t.sec)}
            className={`cursor-pointer transition-colors ${
              t.sec === valueSec ? "text-[#e6be7a] font-semibold" : "hover:text-stone-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-300 pt-1 border-t border-white/6">
        <span className="inline-flex items-center gap-1 text-emerald-300">
          <Zap className="h-3 w-3" />
          Early exit enabled
        </span>
        <span>Max QA passes: {tier.maxQaPasses}</span>
        <span>480p proxy gate before 1080p60 encode</span>
      </div>
    </div>
  );
}
