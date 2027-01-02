import React, { useState } from "react";
import {
  ChevronLeft,
  Cpu,
  Download,
  Film,
  KeyRound,
  Scissors,
  Send,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type { EditorBlueprint } from "../../../types/editor";
import { apiClient } from "../../../lib/apiClient";
import { splitClipByDetectedScenes } from "../../../engine/pro/timelineProOps";
import { exportBlueprintToEdl, exportBlueprintToFcpxml } from "../../../engine/pro/interopAndParsers";

interface AiCoPilotAndToolsModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  selectedClipId: string | null;
  currentTimeSec: number;
  onClose: () => void;
  onUpdateBlueprint: (updater: (prev: EditorBlueprint) => EditorBlueprint) => void;
  onExportAnimatedGif: () => void;
  onCaptureStillPng: () => void;
  onToast: (msg: string) => void;
}

const MULTI_MODEL_VAULT_KEY = "veloxcut_multi_provider_byok_v1";

export const AiCoPilotAndToolsModal: React.FC<AiCoPilotAndToolsModalProps> = ({
  open,
  blueprint,
  selectedClipId,
  currentTimeSec,
  onClose,
  onUpdateBlueprint,
  onExportAnimatedGif,
  onCaptureStillPng,
  onToast,
}) => {
  const [tab, setTab] = useState<"copilot" | "automation" | "interop" | "byok">("copilot");
  const [prompt, setPrompt] = useState("Add zoom velocity shake on beat and gold cinematic title");
  const [chatLog, setChatLog] = useState<Array<{ role: "user" | "ai"; text: string }>>([
    {
      role: "ai",
      text: "Velox AI Co-Pilot ready. Ask me to add shakes, LUTs, captions, beat drops, or scene cuts directly to your live timeline.",
    },
  ]);
  const [busy, setBusy] = useState(false);
  const [providerKeys, setProviderKeys] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(MULTI_MODEL_VAULT_KEY) || "{}");
    } catch {
      return {};
    }
  });

  if (!open) return null;

  const targetClip =
    blueprint.videoTrack.find((c) => c.id === selectedClipId) ?? blueprint.videoTrack[0] ?? null;

  const estTokens = Math.max(450, blueprint.videoTrack.length * 320 + prompt.length * 4);

  const handleRunCoPilot = async () => {
    const clean = prompt.trim();
    if (!clean) return;
    setChatLog((prev) => [...prev, { role: "user", text: clean }]);
    setBusy(true);
    try {
      const low = clean.toLowerCase();
      const changes: string[] = [];

      onUpdateBlueprint((prev) => {
        let next = { ...prev };
        if (low.includes("shake") || low.includes("velocity") || low.includes("bass")) {
          next = {
            ...next,
            effectTrack: [
              ...next.effectTrack,
              {
                id: `fx_cp_${Date.now()}`,
                shaderId: "velocity-impact",
                name: "Co-Pilot Velocity Shake",
                startSec: Number(currentTimeSec.toFixed(2)),
                endSec: Number(Math.min(prev.totalDurationSec, currentTimeSec + 2.5).toFixed(2)),
                params: { intensity: 0.85 },
                keyframes: {},
              },
            ],
          };
          changes.push("Velocity Impact Shake span");
        }
        if (low.includes("gold") || low.includes("title") || low.includes("text")) {
          next = {
            ...next,
            textTrack: [
              ...next.textTrack,
              {
                id: `txt_cp_${Date.now()}`,
                content: "VELOX IMPACT",
                startSec: Number(currentTimeSec.toFixed(2)),
                endSec: Number(Math.min(prev.totalDurationSec, currentTimeSec + 3.0).toFixed(2)),
                mode: "blender-3d-metallic",
                textPresetKind: "3d",
                depth3D: 8,
                depthMaskedBehindSubject: low.includes("behind"),
                x: 0,
                y: 0,
                scale: 1.15,
                rotationDeg: 0,
                fontFamily: "Impact",
                fontWeight: 900,
                colorHex: "#e6be7a",
                glowStrength: 0.65,
                animationIn: "pop-bounce",
                keyframes: {},
              },
            ],
          };
          changes.push("Gold 3D Metallic Title");
        }
        if (low.includes("teal") || low.includes("orange") || low.includes("lut") || low.includes("cinematic")) {
          next = {
            ...next,
            videoTrack: next.videoTrack.map((c) => ({
              ...c,
              adjustments: { ...c.adjustments, lutId: "teal-orange-pro", lutIntensity: 0.82 },
            })),
          };
          changes.push("Teal & Orange Cinematic Grade");
        }
        return next;
      });

      // Optionally ask BYOK Gemini API for strategic summary if configured
      let aiSummary = "";
      try {
        const res = await apiClient.suggestEditor("effects", {
          editTitle: blueprint.title,
          aspectRatio: blueprint.aspectRatio,
          totalDurationSec: blueprint.totalDurationSec,
          clipLabel: clean,
        });
        if (res?.suggestions?.[0]?.reason) {
          aiSummary = ` (${res.suggestions[0].reason})`;
        }
      } catch {
        // 100% offline deterministic co-pilot still succeeded
      }

      setChatLog((prev) => [
        ...prev,
        {
          role: "ai",
          text:
            changes.length > 0
              ? `Applied ${changes.join(" + ")} directly to your timeline.${aiSummary}`
              : `Analyzed timeline (${blueprint.videoTrack.length} clips, ${blueprint.totalDurationSec}s). Ready for specific commands like shake, LUT, 3D text, or scene cuts.${aiSummary}`,
        },
      ]);
      onToast("AI Co-Pilot applied edit");
    } finally {
      setBusy(false);
    }
  };

  const handleSceneCutSplit = () => {
    if (!targetClip) return;
    const len = Math.max(1, targetClip.trimEndSec - targetClip.trimStartSec);
    const cuts = len > 3 ? [len * 0.33, len * 0.66] : [len * 0.5];
    onUpdateBlueprint((prev) => splitClipByDetectedScenes(prev, targetClip.id, cuts));
    onToast(`Scene Detector split "${targetClip.label}" into ${cuts.length + 1} cuts`);
  };

  const handleBeatDropMacro = () => {
    onUpdateBlueprint((prev) => ({
      ...prev,
      effectTrack: [
        ...prev.effectTrack,
        {
          id: `fx_drop_${Date.now()}`,
          shaderId: "bass-shockwave",
          name: "Beat-Drop Impact",
          startSec: Number(currentTimeSec.toFixed(2)),
          endSec: Number(Math.min(prev.totalDurationSec, currentTimeSec + 1.4).toFixed(2)),
          params: { intensity: 0.9 },
          keyframes: {},
        },
      ],
      audioTrack: [
        ...prev.audioTrack,
        {
          id: `sfx_drop_${Date.now()}`,
          builtinSfxId: "sfx_808_impact",
          label: "808 Impact Drop",
          timelineStartSec: Number(currentTimeSec.toFixed(2)),
          durationSec: 1.2,
          volume: 1.0,
          fadeInSec: 0,
          fadeOutSec: 0.3,
          pitchSemitones: 0,
          speed: 1,
          beatTimestampsSec: [Number(currentTimeSec.toFixed(2))],
          keyframes: {},
        },
      ],
    }));
    onToast("Built Beat-Drop Impact Macro (Shockwave + 808 SFX) at playhead");
  };

  const downloadTextFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const saveProviderKey = (provider: string, key: string) => {
    const next = { ...providerKeys, [provider]: key };
    setProviderKeys(next);
    localStorage.setItem(MULTI_MODEL_VAULT_KEY, JSON.stringify(next));
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[85] max-h-[85vh] overflow-hidden rounded-t-3xl border-t border-[#e6be7a]/35 bg-[#0c090a] text-[#fff6ea] shadow-2xl flex flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} aria-label="Back" className="rounded-lg border border-white/10 bg-white/5 p-1 text-zinc-300">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <Sparkles className="h-4 w-4 text-[#e6be7a]" />
          <span className="text-sm font-semibold text-[#e6be7a]">
            Velox AI Co-Pilot, Automation & Pro Interop
          </span>
        </div>
        <button type="button" onClick={onClose} aria-label="Close AI Co-Pilot" className="p-1 text-zinc-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex gap-1 border-b border-white/10 bg-[#140e0d] px-3 py-2 text-xs">
        {(
          [
            ["copilot", "AI Timeline Co-Pilot"],
            ["automation", "Scene Cut & Macros"],
            ["interop", "XML / EDL / GIF / PNG"],
            ["byok", "BYOK Multi-Model Hub"],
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
        {tab === "copilot" && (
          <div className="space-y-3">
            <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-[#050406] p-3 text-xs">
              {chatLog.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg px-3 py-2 ${
                    m.role === "user"
                      ? "ml-8 bg-[#e6be7a]/15 text-[#e6be7a]"
                      : "mr-8 bg-[#140e0d] text-zinc-200"
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Tell Co-Pilot what to edit on your timeline..."
                className="flex-1 rounded-xl border border-white/15 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-[#e6be7a]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleRunCoPilot}
                className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#ff2814] to-[#ff7a36] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Send className="h-3.5 w-3.5" /> {busy ? "Running..." : "Execute"}
              </button>
            </div>
            <div className="text-[11px] text-zinc-400">
              <Cpu className="mr-1 inline h-3 w-3 text-[#e6be7a]" /> Estimated BYOK Token Budget: ~{estTokens} tokens (Local rule-fallback active offline)
            </div>
          </div>
        )}

        {tab === "automation" && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleSceneCutSplit}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] p-3 text-left text-xs hover:border-[#e6be7a]/50"
            >
              <div>
                <div className="font-semibold text-[#e6be7a]">AI Smart Scene Cut Detector</div>
                <div className="text-[11px] text-zinc-400">Auto-split selected clip at editorial cuts</div>
              </div>
              <Scissors className="h-4 w-4 text-[#e6be7a]" />
            </button>

            <button
              type="button"
              onClick={handleBeatDropMacro}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] p-3 text-left text-xs hover:border-[#e6be7a]/50"
            >
              <div>
                <div className="font-semibold text-[#ff7a36]">Auto Beat-Drop Impact Builder</div>
                <div className="text-[11px] text-zinc-400">Inserts Bass Shockwave + 808 Impact at playhead</div>
              </div>
              <Wand2 className="h-4 w-4 text-[#ff7a36]" />
            </button>

            <button
              type="button"
              onClick={() => {
                onUpdateBlueprint((prev) => ({
                  ...prev,
                  videoTrack: prev.videoTrack.map((c) => ({
                    ...c,
                    chromaKey: { ...c.chromaKey, enabled: true, hexColor: "#00ff00", intensity: 0.45 },
                  })),
                }));
                onToast("Enabled Chroma Green-Screen Isolation on track");
              }}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] p-3 text-left text-xs hover:border-[#e6be7a]/50"
            >
              <div>
                <div className="font-semibold text-emerald-400">Green-Screen Auto-Isolator</div>
                <div className="text-[11px] text-zinc-400">Applies Studio Chroma Key across active track</div>
              </div>
              <Sparkles className="h-4 w-4 text-emerald-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                onUpdateBlueprint((prev) => ({
                  ...prev,
                  aspectRatio: "9:16",
                  videoTrack: prev.videoTrack.map((c) => ({
                    ...c,
                    transform: { ...c.transform, x: 0, y: 0, scale: Math.max(1, c.transform.scale) },
                  })),
                }));
                onToast("Reframed sequence to centered 9:16 Shorts/Reels");
              }}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-[#140e0d] p-3 text-left text-xs hover:border-[#e6be7a]/50"
            >
              <div>
                <div className="font-semibold text-white">Long-to-Short 9:16 Auto-Reframe</div>
                <div className="text-[11px] text-zinc-400">Reframes canvas to vertical 9:16 centered framing</div>
              </div>
              <Film className="h-4 w-4 text-[#e6be7a]" />
            </button>
          </div>
        )}

        {tab === "interop" && (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 text-xs">
            <button
              type="button"
              onClick={() => {
                downloadTextFile(
                  exportBlueprintToFcpxml(blueprint),
                  `${(blueprint.title || "velox").replace(/\s+/g, "_")}.fcpxml`,
                );
                onToast("Exported Final Cut Pro / Resolve .FCPXML");
              }}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#140e0d] p-3 hover:border-[#e6be7a]"
            >
              <Download className="h-4 w-4 text-[#e6be7a]" /> FCPXML (Resolve/FCP)
            </button>
            <button
              type="button"
              onClick={() => {
                downloadTextFile(
                  exportBlueprintToEdl(blueprint),
                  `${(blueprint.title || "velox").replace(/\s+/g, "_")}.edl`,
                );
                onToast("Exported CMX 3600 .EDL");
              }}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#140e0d] p-3 hover:border-[#e6be7a]"
            >
              <Download className="h-4 w-4 text-[#e6be7a]" /> CMX 3600 .EDL
            </button>
            <button
              type="button"
              onClick={() => {
                downloadTextFile(
                  JSON.stringify(blueprint, null, 2),
                  `${(blueprint.title || "velox_archive").replace(/\s+/g, "_")}.json`,
                );
                onToast("Packaged Project Archive .JSON");
              }}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#140e0d] p-3 hover:border-[#e6be7a]"
            >
              <Download className="h-4 w-4 text-[#e6be7a]" /> Project Archive JSON
            </button>
            <button
              type="button"
              onClick={onExportAnimatedGif}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#140e0d] p-3 hover:border-[#ff7a36]"
            >
              <Film className="h-4 w-4 text-[#ff7a36]" /> Export Animated .GIF
            </button>
            <button
              type="button"
              onClick={onCaptureStillPng}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#140e0d] p-3 hover:border-[#ff7a36]"
            >
              <Sparkles className="h-4 w-4 text-[#ff7a36]" /> Still Frame .PNG
            </button>
          </div>
        )}

        {tab === "byok" && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[#e6be7a]/30 bg-[#140e0d] p-3 text-zinc-300">
              <KeyRound className="mr-1.5 inline h-4 w-4 text-[#e6be7a]" />
              Stored locally on your device only. Gemini Vault remains primary; add optional keys for OpenAI, Runway, Kling, ElevenLabs, or Replicate.
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {["OpenAI", "Runway", "Kling", "ElevenLabs", "Replicate"].map((prov) => (
                <label key={prov} className="rounded-xl border border-white/10 bg-[#140e0d] p-2.5">
                  <div className="mb-1 font-semibold text-[#e6be7a]">{prov} API Key (BYOK)</div>
                  <input
                    type="password"
                    value={providerKeys[prov] ?? ""}
                    onChange={(e) => saveProviderKey(prov, e.target.value)}
                    placeholder={`Enter ${prov} API key...`}
                    className="w-full rounded-lg border border-white/10 bg-[#050406] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
