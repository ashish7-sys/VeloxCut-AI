import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  Code2,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import type { EditorBlueprint, ProClipEffectNode, VideoClip } from "../../../types/editor";
import {
  PRO_VFX_SHADERS_CATALOG,
  STARTER_CUSTOM_GLSL_SHADER,
  validateCustomGlslShader,
} from "../../../engine/pro/proShadersCatalog";
import {
  evaluatePropertyExpression,
  type MacroActionStep,
  replayMacroOnClip,
} from "../../../engine/pro/expressionAndNodeEngine";

interface ProVfxNodesLabModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  selectedClip: VideoClip | null;
  onClose: () => void;
  onUpdateClip: (clipId: string, updater: (c: VideoClip) => VideoClip) => void;
  onUpdateBlueprint: (updater: (prev: EditorBlueprint) => EditorBlueprint) => void;
  onToast: (msg: string) => void;
}

export const ProVfxNodesLabModal: React.FC<ProVfxNodesLabModalProps> = ({
  open,
  blueprint,
  selectedClip,
  onClose,
  onUpdateClip,
  onUpdateBlueprint,
  onToast,
}) => {
  const [tab, setTab] = useState<"stack" | "nodes" | "glsl" | "expressions">("stack");
  const [catFilter, setCatFilter] = useState<string>("All");
  const [glslCode, setGlslCode] = useState(STARTER_CUSTOM_GLSL_SHADER);
  const [glslStatus, setGlslStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [shaderPrompt, setShaderPrompt] = useState("cyberpunk crt heatwave");
  const [exprProp, setExprProp] = useState<"x" | "y" | "scale" | "rotationDeg">("scale");
  const [exprFormula, setExprFormula] = useState("value + abs(sin(t * 4)) * 0.14");
  const [macros, setMacros] = useState<MacroActionStep[]>([
    {
      id: "macro_drop_impact",
      label: "Velocity Shake + Teal/Orange Look",
      actionType: "enable-shake",
      payload: { expr: "value + wiggle(6, 0.05)" },
    },
  ]);

  const targetClip = selectedClip ?? blueprint.videoTrack[0] ?? null;
  if (!open || !targetClip) return null;

  const effectStack = targetClip.effectStack ?? [];
  const categories = ["All", "Light & Glow", "Lens & Distort", "Glitch & Retro", "Blur & Stylize", "Generators"];
  const visibleShaders =
    catFilter === "All"
      ? PRO_VFX_SHADERS_CATALOG
      : PRO_VFX_SHADERS_CATALOG.filter((s) => s.category === catFilter);

  const addEffectNode = (presetId: string) => {
    const def = PRO_VFX_SHADERS_CATALOG.find((s) => s.id === presetId);
    if (!def) return;
    const node: ProClipEffectNode = {
      id: `fxnode_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      presetId: def.id,
      name: def.name,
      category: def.category,
      enabled: true,
      intensity: def.defaultIntensity,
      params: {},
    };
    onUpdateClip(targetClip.id, (c) => ({
      ...c,
      effectStack: [...(c.effectStack ?? []), node],
    }));
    onToast(`Added ${def.name} to Effect Stack`);
  };

  const updateStack = (updater: (list: ProClipEffectNode[]) => ProClipEffectNode[]) => {
    onUpdateClip(targetClip.id, (c) => ({
      ...c,
      effectStack: updater(c.effectStack ?? []),
    }));
  };

  const moveNode = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= effectStack.length) return;
    updateStack((list) => {
      const copy = [...list];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  };

  const handleCompileGlsl = () => {
    const res = validateCustomGlslShader(glslCode);
    setGlslStatus({
      ok: res.ok,
      msg: res.ok ? "GLSL Shader verified & attached to clip!" : res.error || "Invalid GLSL",
    });
    if (res.ok) {
      const customNode: ProClipEffectNode = {
        id: `glsl_${Date.now()}`,
        presetId: "chromatic-split",
        name: "Custom GLSL Shader Node",
        category: "Glitch & Retro",
        enabled: true,
        intensity: 0.75,
        params: {},
        customGlsl: glslCode,
      };
      updateStack((list) => [...list, customNode]);
      onToast("Compiled & stacked Custom GLSL Node");
    }
  };

  const handleGeneratePromptShader = () => {
    const low = shaderPrompt.toLowerCase();
    const waveMul = low.includes("heat") || low.includes("wave") ? "0.015" : "0.004";
    const tint = low.includes("cyber") || low.includes("neon") ? "vec3(1.15, 0.92, 1.28)" : "vec3(1.1, 1.05, 0.95)";
    setGlslCode(`precision mediump float;
uniform sampler2D u_tex;
uniform float u_time;
uniform float u_intensity;
varying vec2 v_uv;

void main() {
  vec2 uv = v_uv;
  uv.x += sin(uv.y * 22.0 + u_time * 5.5) * ${waveMul} * u_intensity;
  vec3 col = texture2D(u_tex, uv).rgb * ${tint};
  gl_FragColor = vec4(col, 1.0);
}`);
    setGlslStatus({ ok: true, msg: `Generated shader for "${shaderPrompt}"` });
  };

  const handleApplyExpression = () => {
    const testVal = evaluatePropertyExpression(exprFormula, {
      t: 0.5,
      fps: blueprint.fps,
      duration: 3,
      baseValue: 1,
    });
    onUpdateClip(targetClip.id, (c) => ({
      ...c,
      expressions: { ...(c.expressions ?? {}), [exprProp]: exprFormula },
    }));
    onToast(`Bound ${exprProp} expression (t=0.5s -> ${testVal.toFixed(3)})`);
  };

  const handleExportVeloxPack = () => {
    const pack = {
      format: "veloxpack-v1",
      title: `${targetClip.label} Preset Pack`,
      effectStack,
      adjustments: targetClip.adjustments,
      expressions: targetClip.expressions ?? {},
    };
    const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(targetClip.label || "preset").replace(/\s+/g, "_")}.veloxpack.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    onToast("Exported .veloxpack preset bundle");
  };

  const handleImportVeloxPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as {
        effectStack?: ProClipEffectNode[];
        expressions?: Record<string, string>;
      };
      onUpdateClip(targetClip.id, (c) => ({
        ...c,
        effectStack: parsed.effectStack ?? c.effectStack,
        expressions: parsed.expressions ?? c.expressions,
      }));
      onToast("Imported .veloxpack presets onto clip");
    } catch {
      onToast("Invalid .veloxpack file");
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[85] max-h-[85vh] overflow-hidden rounded-t-3xl border-t border-[#e6be7a]/35 bg-[#0c090a] text-[#fff6ea] shadow-2xl flex flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} aria-label="Back to editor" className="rounded-lg border border-white/10 bg-white/5 p-1 text-zinc-300">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <Sparkles className="h-4 w-4 text-[#e6be7a]" />
          <span className="text-sm font-semibold text-[#e6be7a]">
            VFX Stack, Nodes, GLSL & Expressions — {targetClip.label}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportVeloxPack}
            className="flex items-center gap-1 rounded-lg border border-[#e6be7a]/40 bg-[#e6be7a]/15 px-2.5 py-1 text-[11px] text-[#e6be7a]"
          >
            <Download className="h-3 w-3" /> .veloxpack
          </button>
          <label className="cursor-pointer flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200">
            <Upload className="h-3 w-3" /> Import
            <input type="file" accept=".json,.veloxpack" onChange={handleImportVeloxPack} className="hidden" />
          </label>
          <button type="button" onClick={onClose} aria-label="Close VFX Lab" className="p-1 text-zinc-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-1 border-b border-white/10 bg-[#140e0d] px-3 py-2 text-xs">
        {(
          [
            ["stack", `FX Stack (${effectStack.length})`],
            ["nodes", "Visual Node Graph"],
            ["glsl", "Custom GLSL Lab"],
            ["expressions", "Expressions & Macros"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-2.5 py-1 font-medium ${
              tab === id
                ? "bg-gradient-to-r from-[#ff2814]/80 to-[#e6be7a]/30 text-white border border-[#e6be7a]/40"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === "stack" && (
          <div className="space-y-4">
            {/* Active Stack */}
            {effectStack.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#e6be7a]">Ordered Clip Effect Stack</div>
                {effectStack.map((node, idx) => (
                  <div
                    key={node.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e6be7a]/25 bg-[#140e0d] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateStack((l) =>
                            l.map((n) => (n.id === node.id ? { ...n, enabled: !n.enabled } : n)),
                          )
                        }
                        className="text-[#e6be7a]"
                        aria-label={`Toggle ${node.name}`}
                      >
                        {node.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-zinc-500" />}
                      </button>
                      <span className={node.enabled ? "font-medium text-white" : "text-zinc-500 line-through"}>
                        {node.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={node.intensity}
                        onChange={(e) =>
                          updateStack((l) =>
                            l.map((n) => (n.id === node.id ? { ...n, intensity: Number(e.target.value) } : n)),
                          )
                        }
                        className="w-20 accent-[#ff7a36]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateStack((l) =>
                            l.map((n) => (n.id === node.id ? { ...n, solo: !n.solo } : n)),
                          )
                        }
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          node.solo ? "bg-[#e6be7a] text-black" : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        S
                      </button>
                      <button type="button" onClick={() => moveNode(idx, -1)} className="rounded bg-white/5 p-1 text-zinc-300">
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button type="button" onClick={() => moveNode(idx, 1)} className="rounded bg-white/5 p-1 text-zinc-300">
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStack((l) => l.filter((n) => n.id !== node.id))}
                        className="rounded bg-red-500/20 p-1 text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Shader Library */}
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] ${
                    catFilter === cat ? "bg-[#e6be7a] text-black font-semibold" : "bg-white/5 text-zinc-300"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {visibleShaders.map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => addEffectNode(sh.id)}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] px-3 py-2 text-left text-xs hover:border-[#e6be7a]/50"
                >
                  <div>
                    <div className="font-medium text-white">{sh.name}</div>
                    <div className="text-[10px] text-zinc-400">{sh.category}</div>
                  </div>
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[#e6be7a]" />
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "nodes" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <span>
                <GitBranch className="mr-1 inline h-4 w-4 text-[#e6be7a]" />
                Live DaVinci/Fusion-Style Signal Pipeline ({targetClip.label})
              </span>
              <button
                type="button"
                onClick={() => addEffectNode("optical-glow")}
                className="rounded-lg bg-[#e6be7a] px-2.5 py-1 text-[11px] font-semibold text-black"
              >
                + Insert Shader Node
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 overflow-x-auto rounded-2xl border border-white/10 bg-[#050406] p-4">
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/30 px-3 py-2 text-xs">
                <div className="font-bold text-emerald-300">MediaIn1</div>
                <div className="text-[10px] text-zinc-400">{targetClip.mediaType.toUpperCase()} Source</div>
              </div>
              <span className="text-[#e6be7a]">→</span>
              <div className="rounded-xl border border-sky-400/40 bg-sky-950/30 px-3 py-2 text-xs">
                <div className="font-bold text-sky-300">ColorCorrect1</div>
                <div className="text-[10px] text-zinc-400">
                  {targetClip.adjustments.lutId || "Rec.709"} • C {targetClip.adjustments.contrast.toFixed(1)}
                </div>
              </div>
              {effectStack.map((n) => (
                <React.Fragment key={n.id}>
                  <span className="text-[#e6be7a]">→</span>
                  <div className="rounded-xl border border-[#e6be7a]/40 bg-[#1a110e] px-3 py-2 text-xs">
                    <div className="font-bold text-[#e6be7a]">{n.name}</div>
                    <div className="text-[10px] text-zinc-400">
                      {n.enabled ? `${Math.round(n.intensity * 100)}% Mix` : "Bypassed"}
                    </div>
                  </div>
                </React.Fragment>
              ))}
              <span className="text-[#e6be7a]">→</span>
              <div className="rounded-xl border border-[#ff7a36]/50 bg-[#2a120a] px-3 py-2 text-xs">
                <div className="font-bold text-[#ff7a36]">MediaOut1</div>
                <div className="text-[10px] text-zinc-400">WebGL2 Stage</div>
              </div>
            </div>
          </div>
        )}

        {tab === "glsl" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                value={shaderPrompt}
                onChange={(e) => setShaderPrompt(e.target.value)}
                placeholder="Prompt-to-Shader (e.g. cyberpunk crt heatwave)..."
                className="flex-1 rounded-xl border border-white/15 bg-[#050406] px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleGeneratePromptShader}
                className="flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-[#e6be7a]"
              >
                <Wand2 className="h-3.5 w-3.5" /> Generate GLSL
              </button>
              <button
                type="button"
                onClick={handleCompileGlsl}
                className="flex items-center gap-1 rounded-xl bg-[#ff2814] px-3 py-2 text-xs font-semibold text-white"
              >
                <Code2 className="h-3.5 w-3.5" /> Compile & Attach
              </button>
            </div>
            <textarea
              value={glslCode}
              onChange={(e) => setGlslCode(e.target.value)}
              rows={8}
              spellCheck={false}
              className="w-full rounded-xl border border-white/10 bg-[#050406] p-3 font-mono text-[11px] text-emerald-300 outline-none"
            />
            {glslStatus && (
              <div className={`rounded-lg px-3 py-1.5 text-xs ${glslStatus.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
                {glslStatus.msg}
              </div>
            )}
          </div>
        )}

        {tab === "expressions" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-2.5">
              <div className="text-xs font-semibold text-[#e6be7a]">
                Safe Math Expression Binding (wiggle, pendulum, bounce, sin, cos, clamp)
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={exprProp}
                  onChange={(e) => setExprProp(e.target.value as typeof exprProp)}
                  className="rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-[#e6be7a]"
                >
                  <option value="scale">Scale</option>
                  <option value="rotationDeg">Rotation Deg</option>
                  <option value="x">Position X</option>
                  <option value="y">Position Y</option>
                </select>
                <input
                  value={exprFormula}
                  onChange={(e) => setExprFormula(e.target.value)}
                  className="flex-1 rounded-lg border border-white/15 bg-black/60 px-3 py-1.5 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleApplyExpression}
                  className="rounded-lg bg-[#e6be7a] px-3 py-1.5 text-xs font-semibold text-black"
                >
                  Bind Expression
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  ["Camera Shake", "value + wiggle(7, 0.05)"],
                  ["Beat Zoom Pump", "value + bounce(2.5, 0.12)"],
                  ["Pendulum Swing", "pendulum(1.5, 14)"],
                ].map(([label, expr]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setExprFormula(expr)}
                    className="rounded-md bg-white/5 px-2 py-1 text-zinc-300 hover:text-white"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#140e0d] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#e6be7a]">Action Macros (Record & Replay)</span>
                <button
                  type="button"
                  onClick={() =>
                    setMacros((prev) => [
                      ...prev,
                      {
                        id: `m_${Date.now()}`,
                        label: `Macro: 1.25x + Teal/Orange (${prev.length + 1})`,
                        actionType: "set-speed",
                        payload: { speed: 1.25 },
                      },
                    ])
                  }
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-white"
                >
                  + Record Current Step
                </button>
              </div>
              <div className="space-y-1.5">
                {macros.map((m) => (
                  <div key={m.id} className="flex items-center justify-between rounded-lg bg-black/40 px-3 py-2 text-xs">
                    <span>{m.label}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateBlueprint((bp) => replayMacroOnClip(bp, targetClip.id, [m]));
                        onToast(`Replayed "${m.label}"`);
                      }}
                      className="flex items-center gap-1 rounded bg-[#ff7a36] px-2.5 py-1 text-[11px] font-semibold text-black"
                    >
                      <Play className="h-3 w-3" /> Replay
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
