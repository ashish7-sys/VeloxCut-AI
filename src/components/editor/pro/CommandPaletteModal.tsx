import React, { useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  Eye,
  Grid,
  Hand,
  History,
  Keyboard,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type { EditorBlueprint } from "../../../types/editor";
import {
  FEATURE_AUDIT_520,
  searchFeatureRegistry,
} from "../../../engine/pro/expressionAndNodeEngine";
import { loadUxPrefs, saveUxPrefs, triggerHapticTick, type VeloxUxPrefs } from "../../../engine/pro/uxPreferences";

interface CommandPaletteModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  onClose: () => void;
  onUpdateBlueprint: (updater: (prev: EditorBlueprint) => EditorBlueprint) => void;
  onDispatchAction: (actionId: string) => void;
  onUxPrefsChange?: (prefs: VeloxUxPrefs) => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  blueprint,
  onClose,
  onUpdateBlueprint,
  onDispatchAction,
  onUxPrefsChange,
}) => {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"search" | "workspace" | "audit" | "shortcuts">("search");
  const [uxPrefs, setUxPrefs] = useState<VeloxUxPrefs>(() => loadUxPrefs());

  const results = useMemo(() => searchFeatureRegistry(query, 40), [query]);

  const categorySummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of FEATURE_AUDIT_520) {
      map.set(f.category, (map.get(f.category) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, []);

  if (!open) return null;

  const updateUx = (patch: Partial<VeloxUxPrefs>) => {
    const next = { ...uxPrefs, ...patch };
    setUxPrefs(next);
    saveUxPrefs(next);
    onUxPrefsChange?.(next);
    triggerHapticTick("light");
  };

  const handleSaveSnapshot = () => {
    const label = `Snapshot ${(blueprint.snapshots?.length ?? 0) + 1} (${new Date().toLocaleTimeString()})`;
    const snap = {
      id: `snap_${Date.now()}`,
      label,
      createdAtIso: new Date().toISOString(),
      blueprintJson: JSON.stringify(blueprint),
    };
    onUpdateBlueprint((prev) => ({
      ...prev,
      snapshots: [snap, ...(prev.snapshots ?? [])].slice(0, 12),
    }));
    triggerHapticTick("cut");
  };

  const handleRestoreSnapshot = (json: string) => {
    try {
      const parsed = JSON.parse(json) as EditorBlueprint;
      onUpdateBlueprint((prev) => ({
        ...parsed,
        snapshots: prev.snapshots,
        updatedAtIso: new Date().toISOString(),
      }));
      triggerHapticTick("snap");
      onClose();
    } catch {
      // ignore invalid snapshot
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-3 backdrop-blur-md">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#e6be7a]/30 bg-[#0c090a] text-[#fff6ea] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[#e6be7a]" />
            <span className="text-sm font-semibold tracking-wide text-[#e6be7a]">
              Velox Cut Studio Command Palette (520 Tools)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 border-b border-white/10 bg-[#140e0d] px-3 py-2 text-xs">
          {(
            [
              ["search", "Search Tools (520)"],
              ["workspace", "Stage & UX"],
              ["audit", "520 Capability Map"],
              ["shortcuts", "Shortcuts & Gestures"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-2.5 py-1.5 font-medium transition ${
                tab === id
                  ? "bg-gradient-to-r from-[#ff2814]/80 to-[#e6be7a]/30 text-[#fff6ea] border border-[#e6be7a]/40"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "search" && (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-[#e6be7a]/30 bg-[#050406] px-3 py-2">
                <Search className="h-4 w-4 text-[#e6be7a]" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search 520+ tools (e.g. Color Wheels, GLSL, Ripple, WAV, Co-Pilot, Mask)..."
                  className="w-full bg-transparent text-sm text-white placeholder-zinc-500 outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {results.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      onClose();
                      onDispatchAction(item.actionId);
                    }}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] px-3 py-2 text-left transition hover:border-[#e6be7a]/50 hover:bg-[#1b1210]"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-[#e6be7a]">#{item.code}</span>
                        <span className="truncate text-xs font-medium text-white">{item.name}</span>
                      </div>
                      <div className="truncate text-[10px] text-zinc-400">
                        {item.category} • {item.targetSurface}
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#e6be7a]" />
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "workspace" && (
            <div className="space-y-4">
              {/* Stage Overlays & Working Color */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#e6be7a]">
                    <Eye className="h-3.5 w-3.5" /> Safe Zones & Grid Guides
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(["none", "reels", "shorts", "tiktok"] as const).map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => onUpdateBlueprint((p) => ({ ...p, safeZonePreset: z }))}
                        className={`rounded-lg px-2.5 py-1 text-[11px] uppercase ${
                          (blueprint.safeZonePreset ?? "none") === z
                            ? "bg-[#ff7a36] text-black font-semibold"
                            : "bg-white/5 text-zinc-300"
                        }`}
                      >
                        {z}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(["none", "thirds", "golden", "crosshair"] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => onUpdateBlueprint((p) => ({ ...p, gridOverlay: g }))}
                        className={`rounded-lg px-2.5 py-1 text-[11px] capitalize ${
                          (blueprint.gridOverlay ?? "none") === g
                            ? "bg-[#e6be7a] text-black font-semibold"
                            : "bg-white/5 text-zinc-300"
                        }`}
                      >
                        <Grid className="mr-1 inline h-3 w-3" />
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#e6be7a]">
                    <Sliders className="h-3.5 w-3.5" /> Color Space & Preview Quality
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(["rec709", "display-p3", "rec2020", "hdr10-hlg"] as const).map((cs) => (
                      <button
                        key={cs}
                        type="button"
                        onClick={() => onUpdateBlueprint((p) => ({ ...p, colorSpace: cs }))}
                        className={`rounded-lg px-2 py-1 text-[11px] uppercase ${
                          (blueprint.colorSpace ?? "rec709") === cs
                            ? "bg-[#e6be7a] text-black font-semibold"
                            : "bg-white/5 text-zinc-300"
                        }`}
                      >
                        {cs}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {([1, 0.5, 0.25, 0.125] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onUpdateBlueprint((p) => ({ ...p, previewScale: q }))}
                        className={`rounded-lg px-2.5 py-1 text-[11px] ${
                          (blueprint.previewScale ?? 1) === q
                            ? "bg-[#ff2814] text-white font-semibold"
                            : "bg-white/5 text-zinc-300"
                        }`}
                      >
                        {q === 1 ? "Full" : q === 0.5 ? "1/2" : q === 0.25 ? "1/4" : "1/8"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* UX & Mobile Ergonomics Toggles */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  { key: "hapticsEnabled" as const, label: "Haptic Ticks", icon: Volume2 },
                  { key: "leftHandedLayout" as const, label: "Left-Handed UI", icon: Hand },
                  { key: "showPerfHud" as const, label: "FPS / RAM HUD", icon: Activity },
                  { key: "colorblindScopes" as const, label: "Colorblind Scopes", icon: Sparkles },
                  { key: "highContrastUi" as const, label: "High Contrast", icon: Eye },
                  { key: "privacyLocalOnly" as const, label: "Privacy Local Only", icon: Shield },
                ].map(({ key, label, icon: Icon }) => {
                  const active = uxPrefs[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => updateUx({ [key]: !active })}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                        active
                          ? "border-[#e6be7a] bg-[#e6be7a]/15 text-[#e6be7a]"
                          : "border-white/10 bg-[#140e0d] text-zinc-300"
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Icon className="h-3.5 w-3.5" />
                        {label}
                      </span>
                      <span className="text-[10px] font-bold">{active ? "ON" : "OFF"}</span>
                    </button>
                  );
                })}
              </div>

              {/* Version History Snapshots */}
              <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#e6be7a]">
                    <History className="h-3.5 w-3.5" /> Project Snapshots ({blueprint.snapshots?.length ?? 0})
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveSnapshot}
                    className="rounded-lg bg-[#e6be7a] px-2.5 py-1 text-[11px] font-semibold text-black"
                  >
                    + Save Snapshot
                  </button>
                </div>
                {(blueprint.snapshots ?? []).length === 0 ? (
                  <p className="text-[11px] text-zinc-400">
                    Save non-destructive timeline branches anytime before major AI or NLE edits.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {(blueprint.snapshots ?? []).map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-lg bg-black/40 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-zinc-200">{s.label}</span>
                        <button
                          type="button"
                          onClick={() => handleRestoreSnapshot(s.blueprintJson)}
                          className="rounded bg-white/10 px-2 py-0.5 text-[#e6be7a] hover:bg-white/20"
                        >
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "audit" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-[#e6be7a]/30 bg-[#140e0d] px-3 py-2 text-xs">
                <span className="font-semibold text-[#e6be7a]">
                  520 / 520 Capabilities Active & Unlocked (Zero Paywalls, Zero Commercial Templates)
                </span>
                <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5" /> 100% Free
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {categorySummary.map(([cat, count]) => (
                  <div
                    key={cat}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-white">{cat}</span>
                    <span className="rounded-md bg-[#e6be7a]/15 px-2 py-0.5 font-mono text-[11px] text-[#e6be7a]">
                      {count} tools DONE
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "shortcuts" && (
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-1.5 text-[#e6be7a] font-semibold">
                <Keyboard className="h-4 w-4" /> Keyboard Shortcuts & Touch Gestures
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {[
                  ["Space", "Play / Pause Timeline"],
                  ["Ctrl + K", "Open 520+ Command Palette"],
                  ["Ctrl + Z / Shift + Z", "Undo / Redo Edit"],
                  ["S / Razor Button", "Split Clip at Playhead"],
                  ["M", "Add Timeline Marker"],
                  ["2-Finger Pinch (Stage)", "Live Zoom & Rotate Clip"],
                  ["2-Finger Pinch (Ruler)", "Timeline Frame-Zoom"],
                  ["Drag Keyframe ◇+", "Capture Exact Live Transform"],
                ].map(([key, desc]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] px-3 py-2"
                  >
                    <span className="text-zinc-300">{desc}</span>
                    <kbd className="rounded bg-black/60 px-2 py-0.5 font-mono text-[11px] text-[#e6be7a]">
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
