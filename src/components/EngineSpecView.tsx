import React, { useEffect, useState } from "react";
import { Box, Code2, Palette, Play, Sparkles, Volume2, Wand2 } from "lucide-react";
import { apiClient } from "../lib/apiClient";
import { playSynthSfx } from "../lib/sfxPreview";
import type { EffectsCatalogEntry } from "../types/blueprint";

type CatalogFilter =
  | "all"
  | "combo_preset"
  | "gl_transition"
  | "custom_glsl"
  | "fx_module"
  | "lut_cube"
  | "blender_3d"
  | "sfx_synth";

const ARTIFACTS = [
  { key: "firestore_rules", label: "Firestore Rules" },
  { key: "sql_v2", label: "Supabase SQL v2" },
  { key: "workflow", label: "GitHub Actions" },
  { key: "orchestrator", label: "Agency Orchestrator" },
  { key: "sfx_synth", label: "SFX Synth (.py)" },
  { key: "lut_generator", label: "LUT Generator (.py)" },
  { key: "ffmpeg_assembler", label: "FFmpeg 1080p60" },
];

export function EngineSpecView() {
  const [entries, setEntries] = useState<EffectsCatalogEntry[]>([]);
  const [pkgCount, setPkgCount] = useState(0);
  const [filter, setFilter] = useState<CatalogFilter>("all");
  const [activeArtifact, setActiveArtifact] = useState<string>("firestore_rules");
  const [artifactCode, setArtifactCode] = useState<string>("");

  useEffect(() => {
    void apiClient.getEffectsCatalog().then((res) => {
      setEntries(res.entries);
      setPkgCount(res.glTransitionsAvailableInPkg);
    });
  }, []);

  useEffect(() => {
    void apiClient
      .getArtifact(activeArtifact)
      .then((res) => setArtifactCode(res.content))
      .catch(() => setArtifactCode("// Artifact unavailable."));
  }, [activeArtifact]);

  const filtered = filter === "all" ? entries : entries.filter((e) => e.kind === filter);

  const kindIcon = (kind: EffectsCatalogEntry["kind"]) => {
    switch (kind) {
      case "lut_cube":
        return <Palette className="h-3.5 w-3.5 text-amber-400" />;
      case "blender_3d":
        return <Box className="h-3.5 w-3.5 text-amber-400" />;
      case "sfx_synth":
        return <Volume2 className="h-3.5 w-3.5 text-emerald-400" />;
      case "combo_preset":
        return <Sparkles className="h-3.5 w-3.5 text-amber-300" />;
      default:
        return <Wand2 className="h-3.5 w-3.5 text-stone-300" />;
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Native VeloxCut Pro Effects Engine</h2>
          <p className="text-xs text-stone-300 mt-1">
            Zero-copyright code-native library · {pkgCount} gl-transitions installed (Top 50 curated)
            + 7 custom GLSL + 16 .cube LUTs + 4 Blender 3D + 6 synthesized SFX
          </p>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", `All (${entries.length})`],
            ["combo_preset", "Combo Presets"],
            ["gl_transition", "Top 50 gl-transitions"],
            ["custom_glsl", "Custom GLSL"],
            ["fx_module", "Visual FX"],
            ["lut_cube", "16 .cube LUTs"],
            ["blender_3d", "Blender 3D"],
            ["sfx_synth", "SFX Pack (Playable)"],
          ] as Array<[CatalogFilter, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
              filter === id
                ? "bg-[#e6be7a] text-[#050406] border-[#e6be7a]"
                : "bg-[#12161D] text-stone-300 border-white/10 hover:bg-white/8"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Effects Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((entry) => (
          <div
            key={entry.effectId}
            className="rounded-xl bg-[#12161D] border border-white/10 p-4 flex flex-col justify-between gap-2.5"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                  {kindIcon(entry.kind)}
                  {entry.name}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-stone-300 shrink-0">
                  {entry.category}
                </span>
              </div>
              <p className="text-xs text-stone-300 leading-relaxed">{entry.description}</p>
            </div>
            {entry.kind === "sfx_synth" && (
              <button
                type="button"
                onClick={() => playSynthSfx(entry.effectId)}
                className="self-start min-h-[32px] px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="h-3 w-3" />
                Preview Audio
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Cloud Worker & Database Artifacts Inspector */}
      <div className="rounded-2xl bg-[#12161D] border border-white/10 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Code2 className="h-4 w-4 text-[#e6be7a]" />
          Infrastructure & Worker Code (Supabase + Firebase + B2 + GitHub Actions)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ARTIFACTS.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => setActiveArtifact(a.key)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-mono cursor-pointer border ${
                activeArtifact === a.key
                  ? "bg-white/12 border-[#e6be7a]/60 text-white"
                  : "bg-[#050406] border-white/8 border-stone-700 hover:text-white"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
        <pre className="max-h-72 overflow-auto rounded-xl bg-[#050406] border border-white/8 p-4 text-[11px] font-mono text-stone-300 leading-relaxed">
          {artifactCode}
        </pre>
      </div>
    </div>
  );
}
