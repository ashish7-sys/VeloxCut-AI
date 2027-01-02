/**
 * VeloxCut AI — Home Primary Action Cards, Expandable Quick Tools Grid,
 * Photo Tools Sheet & All Tools Drawer (Module 1).
 * 100% Free & Unlocked — strictly zero Templates / Pro / Standard banners.
 */
import React, { useState } from "react";
import {
  ArrowUpDown,
  AudioWaveform,
  Camera,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Crop,
  Eraser,
  FileText,
  FolderKanban,
  Gauge,
  Grid3X3,
  HardDrive,
  Image,
  ImagePlus,
  Languages,
  Layers,
  Mic,
  Palette,
  Plus,
  Scissors,
  Sparkles,
  Subtitles,
  SunMedium,
  Type,
  Video,
  Wand2,
  X,
} from "lucide-react";
import type { QuickToolId } from "./QuickToolModal";

export interface HomeToolAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}

interface HomeQuickToolsSectionProps {
  onNewVideo: () => void;
  onOpenAiEdit: () => void;
  onOpenAiPolish: () => void;
  onOpenPhotoEditor: (mode?: "edit" | "collage" | "smart-lighting" | "ai-expand" | "retouch") => void;
  onOpenProductPhoto: () => void;
  onOpenAiImageGen: () => void;
  onOpenAutoCut: () => void;
  onOpenCamera: (teleprompter?: boolean) => void;
  onOpenSpace: () => void;
  onOpenQuickTool: (id: QuickToolId) => void;
  onOpenEditorTool: (sheet: "speed" | "audio" | "text" | "effects") => void;
}

export const HomeQuickToolsSection: React.FC<HomeQuickToolsSectionProps> = ({
  onNewVideo,
  onOpenAiEdit,
  onOpenAiPolish,
  onOpenPhotoEditor,
  onOpenProductPhoto,
  onOpenAiImageGen,
  onOpenAutoCut,
  onOpenCamera,
  onOpenSpace,
  onOpenQuickTool,
  onOpenEditorTool,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [photoToolsOpen, setPhotoToolsOpen] = useState(false);
  const [allToolsOpen, setAllToolsOpen] = useState(false);

  const tools: HomeToolAction[] = [
    { id: "autocut", label: "AutoCut", icon: <Scissors className="w-4 h-4 text-amber-300" />, onClick: onOpenAutoCut },
    { id: "retouch", label: "Retouch", icon: <Sparkles className="w-4 h-4 text-rose-300" />, onClick: () => onOpenPhotoEditor("retouch") },
    { id: "ai-gen", label: "AI generator", icon: <Wand2 className="w-4 h-4 text-orange-300" />, onClick: onOpenAiImageGen },
    { id: "auto-captions", label: "Auto captions", icon: <Subtitles className="w-4 h-4 text-amber-200" />, onClick: () => onOpenEditorTool("text") },
    { id: "photo-tools", label: "Photo tools", icon: <Image className="w-4 h-4 text-amber-300" />, onClick: () => setPhotoToolsOpen(true) },
    { id: "cover-maker", label: "Cover maker", icon: <Crop className="w-4 h-4 text-orange-300" />, onClick: () => onOpenPhotoEditor("edit") },
    { id: "camera", label: "Shoot & record", icon: <Camera className="w-4 h-4 text-rose-300" />, onClick: () => onOpenCamera(false) },
    { id: "ai-polish", label: "Auto enhance", icon: <SunMedium className="w-4 h-4 text-amber-200" />, onClick: onOpenAiPolish },
    { id: "ai-clipper", label: "AI clipper", icon: <Clapperboard className="w-4 h-4 text-orange-300" />, onClick: () => onOpenQuickTool("ai-clipper") },
    { id: "remove-bg", label: "Remove BG", icon: <Eraser className="w-4 h-4 text-rose-300" />, onClick: () => onOpenQuickTool("remove-bg") },
    { id: "space", label: "Space", icon: <HardDrive className="w-4 h-4 text-amber-300" />, onClick: onOpenSpace },
    { id: "speed", label: "Adjust speed", icon: <Gauge className="w-4 h-4 text-orange-300" />, onClick: () => onOpenEditorTool("speed") },
    { id: "audio", label: "Audio tools", icon: <AudioWaveform className="w-4 h-4 text-emerald-300" />, onClick: () => onOpenEditorTool("audio") },
    { id: "script-video", label: "Script to video", icon: <FileText className="w-4 h-4 text-amber-200" />, onClick: () => onOpenQuickTool("script-to-video") },
    { id: "transcript", label: "Transcript edit", icon: <Type className="w-4 h-4 text-orange-300" />, onClick: () => onOpenQuickTool("transcript-editor") },
    { id: "translator", label: "Video translator", icon: <Languages className="w-4 h-4 text-amber-300" />, onClick: () => onOpenQuickTool("video-translator") },
    { id: "teleprompter", label: "Teleprompter", icon: <Mic className="w-4 h-4 text-rose-300" />, onClick: () => onOpenCamera(true) },
    { id: "ai-poster", label: "AI poster", icon: <Layers className="w-4 h-4 text-amber-200" />, onClick: () => onOpenQuickTool("ai-poster") },
    { id: "ai-model", label: "AI model", icon: <Palette className="w-4 h-4 text-orange-300" />, onClick: () => onOpenQuickTool("ai-model") },
    { id: "ai-effects", label: "AI effects", icon: <Sparkles className="w-4 h-4 text-amber-300" />, onClick: () => onOpenEditorTool("effects") },
    { id: "img-enhance", label: "Image enhance", icon: <ImagePlus className="w-4 h-4 text-emerald-300" />, onClick: () => onOpenQuickTool("image-enhance") },
    { id: "ai-edit", label: "AI Edit Studio", icon: <Video className="w-4 h-4 text-rose-300" />, onClick: onOpenAiEdit },
    { id: "product-photos", label: "Product photos", icon: <FolderKanban className="w-4 h-4 text-amber-300" />, onClick: onOpenProductPhoto },
    { id: "all-tools", label: "All tools", icon: <Grid3X3 className="w-4 h-4 text-amber-200" />, onClick: () => setAllToolsOpen(true) },
  ];

  const visibleTools = expanded ? tools : tools.slice(0, 8);

  return (
    <div className="space-y-3.5">
      {/* Row 1: CapCut Dual Hero Cards — New video + Edit photo (Ref: Screenshot 01) */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          data-testid="home-card-new-video"
          onClick={onNewVideo}
          className="rounded-2xl border border-amber-300/60 px-3.5 py-3 flex items-center gap-3 text-left transition active:scale-[0.98] cursor-pointer shadow-[0_6px_22px_rgba(207,149,76,0.16)]"
          style={{
            background: "linear-gradient(135deg, #2b1510 0%, #5e2718 58%, #cf954c 100%)",
          }}
        >
          <span className="w-9 h-9 rounded-xl bg-[#fff8de] text-[#050406] flex items-center justify-center shadow shrink-0">
            <Plus className="w-5 h-5 stroke-[2.7]" />
          </span>
          <div className="min-w-0">
            <span className="block text-[13px] font-black text-white leading-tight">New video</span>
            <span className="block text-[10px] text-amber-100/80 truncate">Multi-track editor</span>
          </div>
        </button>

        <button
          type="button"
          data-testid="home-card-edit-photo"
          onClick={() => onOpenPhotoEditor("edit")}
          className="rounded-2xl border border-stone-800 bg-[#120d0f] hover:border-amber-300/45 px-3.5 py-3 flex items-center gap-3 text-left transition active:scale-[0.98] cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-300/35 text-amber-200 flex items-center justify-center shrink-0">
            <Image className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0">
            <span className="block text-[13px] font-black text-white leading-tight">Edit photo</span>
            <span className="block text-[10px] text-stone-400 truncate">Retouch &amp; collage</span>
          </div>
        </button>
      </div>

      {/* Row 2: Product photos + Text to image + Full-width + New project CTA (Ref: Screenshots 01-02) */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="home-card-product-photos"
          onClick={onOpenProductPhoto}
          className="rounded-xl border border-stone-800 bg-[#0e0a0c] hover:border-amber-300/45 px-3 py-2 flex items-center gap-2.5 text-left transition active:scale-[0.98] cursor-pointer"
        >
          <span className="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-400/35 text-orange-200 flex items-center justify-center shrink-0">
            <Layers className="w-3.5 h-3.5" />
          </span>
          <span className="text-[11px] font-extrabold text-stone-200 truncate">Product photos</span>
        </button>

        <button
          type="button"
          data-testid="home-card-text-to-image"
          onClick={onOpenAiImageGen}
          className="rounded-xl border border-stone-800 bg-[#0e0a0c] hover:border-amber-300/45 px-3 py-2 flex items-center gap-2.5 text-left transition active:scale-[0.98] cursor-pointer"
        >
          <span className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-400/35 text-rose-200 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <span className="text-[11px] font-extrabold text-stone-200 truncate">Text to image</span>
        </button>
      </div>

      <button
        type="button"
        data-testid="home-new-project-pill"
        onClick={onNewVideo}
        className="w-full h-11 rounded-2xl border border-amber-300/55 flex items-center justify-center gap-2 font-black text-sm text-[#050406] shadow-[0_6px_24px_rgba(230,190,122,0.22)] hover:brightness-105 active:scale-[0.99] transition cursor-pointer"
        style={{
          background: "linear-gradient(90deg, #fff4cf 0%, #e6be7a 52%, #ff7a36 100%)",
        }}
      >
        <span className="w-5 h-5 rounded-md bg-[#050406] text-[#fff4cf] flex items-center justify-center">
          <Plus className="w-3.5 h-3.5 stroke-[3]" />
        </span>
        New project
      </button>

      {/* Expandable / Collapsible Quick Tools Grid */}
      <div className="rounded-2xl border border-stone-800/80 bg-[#0c090a]/90 p-3 space-y-2.5">
        <div className="grid grid-cols-4 gap-2">
          {visibleTools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={t.onClick}
              className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-xl hover:bg-white/5 active:scale-95 transition cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl border border-stone-800 bg-[#161012] flex items-center justify-center">
                {t.icon}
              </span>
              <span className="text-[10px] font-semibold text-stone-300 text-center leading-tight line-clamp-2">
                {t.label}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-stone-800/70">
          <button
            type="button"
            data-testid="toggle-quick-tools-btn"
            onClick={() => setExpanded((v) => !v)}
            className="text-[11px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            {expanded ? (
              <>
                Collapse tools <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Expand all tools ({tools.length}) <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setAllToolsOpen(true)}
            className="text-[11px] font-bold text-stone-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <Grid3X3 className="w-3 h-3" /> All tools
          </button>
        </div>
      </div>

      {/* Photo Tools Sheet */}
      {photoToolsOpen && (
        <div
          className="fixed inset-0 z-[88] bg-black/75 flex items-end justify-center p-3"
          onClick={() => setPhotoToolsOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-amber-300/35 bg-[#0c090a] p-4 space-y-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <h3 className="text-sm font-black text-white">Photo Tools</h3>
              <button
                type="button"
                onClick={() => setPhotoToolsOpen(false)}
                aria-label="Close photo tools"
                className="w-8 h-8 rounded-lg border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {[
              { label: "Collage", sub: "Frame & layout your snapshots", fn: () => onOpenPhotoEditor("collage") },
              { label: "Smart lighting", sub: "Fix dark photos with one tap", fn: () => onOpenPhotoEditor("smart-lighting") },
              { label: "AI photo editor", sub: "Edit photos with quick AI chips", fn: () => onOpenPhotoEditor("retouch") },
              { label: "AI expand", sub: "Expand canvas backgrounds", fn: () => onOpenPhotoEditor("ai-expand") },
              { label: "Frame capture", sub: "Save stills directly from videos", fn: () => onOpenQuickTool("frame-capture") },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setPhotoToolsOpen(false);
                  item.fn();
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl border border-stone-800 bg-[#050406] hover:border-amber-300/40 text-left cursor-pointer"
              >
                <div>
                  <p className="text-xs font-extrabold text-white">{item.label}</p>
                  <p className="text-[11px] text-stone-400">{item.sub}</p>
                </div>
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-300 rotate-90" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* All Tools Drawer */}
      {allToolsOpen && (
        <div
          className="fixed inset-0 z-[88] bg-black/80 flex items-end justify-center p-3"
          onClick={() => setAllToolsOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-amber-300/35 bg-[#0c090a] p-4 max-h-[78dvh] flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <h3 className="text-sm font-black text-white">All Studio Tools (100% Free)</h3>
              <button
                type="button"
                onClick={() => setAllToolsOpen(false)}
                aria-label="Close all tools"
                className="w-8 h-8 rounded-lg border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto grid grid-cols-4 gap-2">
              {tools
                .filter((t) => t.id !== "all-tools")
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setAllToolsOpen(false);
                      t.onClick();
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl border border-stone-800/70 bg-[#050406] hover:border-amber-300/40 cursor-pointer"
                  >
                    {t.icon}
                    <span className="text-[10px] font-bold text-stone-200 text-center leading-tight">
                      {t.label}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
