/**
 * VeloxCut AI — Me Tab View (Module 9)
 * View profile, Events, Likes & Favorites, View history, Help Center, Scan.
 * STRICTLY ZERO Standard / Pro / Claim offer banners or paywalls.
 */
import React, { useState } from "react";
import {
  Calendar,
  ChevronRight,
  Clock,
  Heart,
  HelpCircle,
  QrCode,
  Settings,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import type { EditorBlueprint } from "../../types/editor";
import {
  clearViewHistory,
  KEY_FAVORITE_PROJECTS,
  KEY_FAVORITE_SOUNDS,
  loadStringList,
  loadStudioProfile,
  loadViewHistory,
  type UserStudioProfile,
} from "../../lib/studioStorage";
import { EditProfileModal } from "./EditProfileModal";
import { QrScannerModal } from "../QrScannerModal";
import { decodeQrStringToBlueprint } from "../../engine/qrProjectCodec";
import { rehydrateBlueprintMediaUrls } from "../../engine/mediaBlobStore";

interface MeTabViewProps {
  manualProjects: EditorBlueprint[];
  onOpenSettings: () => void;
  onOpenOnboarding: () => void;
  onOpenBlueprint: (bp: EditorBlueprint) => void;
  onImportBlueprint?: (bp: EditorBlueprint) => void;
}

type MeDrawerType = null | "events" | "favorites" | "history" | "help" | "scan";

export const MeTabView: React.FC<MeTabViewProps> = ({
  manualProjects,
  onOpenSettings,
  onOpenOnboarding,
  onOpenBlueprint,
  onImportBlueprint,
}) => {
  const [profile, setProfile] = useState<UserStudioProfile>(() => loadStudioProfile());
  const [editOpen, setEditOpen] = useState(false);
  const [drawer, setDrawer] = useState<MeDrawerType>(null);
  const [historyItems, setHistoryItems] = useState(() => loadViewHistory());
  const [scanCode, setScanCode] = useState("");
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);

  const favSounds = loadStringList(KEY_FAVORITE_SOUNDS);
  const favProjectIds = loadStringList(KEY_FAVORITE_PROJECTS);
  const favProjects = manualProjects.filter((p) => favProjectIds.includes(p.projectId));

  const menuRows: Array<{
    id: Exclude<MeDrawerType, null>;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "events",
      label: "Events",
      subtitle: "Creator challenges & updates",
      icon: <Calendar className="w-4 h-4 text-amber-300" />,
    },
    {
      id: "favorites",
      label: "Likes & Favorites",
      subtitle: `${favProjects.length} projects · ${favSounds.length} sounds`,
      icon: <Heart className="w-4 h-4 text-rose-400" />,
    },
    {
      id: "history",
      label: "View history",
      subtitle: `${historyItems.length} recent items`,
      icon: <Clock className="w-4 h-4 text-orange-300" />,
    },
    {
      id: "help",
      label: "Help Center",
      subtitle: "Shortcuts, export & AI tips",
      icon: <HelpCircle className="w-4 h-4 text-emerald-300" />,
    },
    {
      id: "scan",
      label: "Scan",
      subtitle: "Import project code or QR link",
      icon: <QrCode className="w-4 h-4 text-amber-200" />,
    },
  ];

  return (
    <div data-testid="me-tab-view" className="space-y-4">
      {/* Profile Card (NO Pro / Standard / Claim offer!) */}
      <div className="rounded-2xl border border-amber-300/35 bg-gradient-to-br from-[#171010] via-[#0c090a] to-[#1a100c] p-4 flex items-center gap-3.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
        <button
          type="button"
          onClick={() => setEditOpen(true)}
          className="w-16 h-16 rounded-full border-2 border-amber-300/70 bg-[#1a1210] overflow-hidden flex items-center justify-center shrink-0 cursor-pointer"
        >
          {profile.avatarDataUrl ? (
            <img src={profile.avatarDataUrl} alt={profile.nickname} className="w-full h-full object-cover" />
          ) : (
            <User className="w-7 h-7 text-amber-200" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 data-testid="me-profile-nickname" className="text-base font-black text-white truncate">
            {profile.nickname}
          </h2>
          <p className="text-[11px] font-mono text-amber-200/80 flex flex-wrap items-center gap-x-1.5 leading-snug">
            <span className="truncate">@{profile.userId}</span>
            <span className="text-stone-500">·</span>
            <span className="whitespace-nowrap">{profile.role}</span>
          </p>
          <p className="text-[11px] text-stone-400 line-clamp-2">{profile.bio}</p>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings from Me tab"
          className="w-9 h-9 rounded-xl border border-stone-700 bg-stone-900 flex items-center justify-center text-amber-200 shrink-0 cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Profile Actions */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          data-testid="me-edit-profile-btn"
          onClick={() => setEditOpen(true)}
          className="py-2.5 px-3 rounded-xl border border-amber-300/45 bg-amber-400/12 text-xs font-extrabold text-amber-100 cursor-pointer active:scale-95"
        >
          View / Edit profile
        </button>
        <button
          type="button"
          onClick={onOpenOnboarding}
          className="py-2.5 px-3 rounded-xl border border-stone-800 bg-[#0c090a] text-xs font-extrabold text-stone-200 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
        >
          <Sparkles className="w-3.5 h-3.5 text-orange-300" />
          Personalize Quiz
        </button>
      </div>

      {/* Menu List */}
      <div className="rounded-2xl border border-stone-800 bg-[#0c090a] divide-y divide-stone-800/80 overflow-hidden">
        {menuRows.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => {
              if (row.id === "history") setHistoryItems(loadViewHistory());
              setDrawer(row.id);
            }}
            className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-white/5 transition cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center shrink-0">
                {row.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-white">{row.label}</p>
                <p className="text-[11px] text-stone-400 truncate">{row.subtitle}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
          </button>
        ))}
      </div>

      {/* Edit Profile Modal */}
      <EditProfileModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={(next) => setProfile(next)}
      />

      {/* Drawer Sheet for Me Menu Items */}
      {drawer && (
        <div
          className="fixed inset-0 z-[85] bg-black/75 flex items-end justify-center p-3"
          onClick={() => setDrawer(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-stone-700 bg-[#0c090a] p-4 max-h-[75dvh] flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-stone-800">
              <h3 className="text-sm font-black text-white capitalize">
                {drawer === "favorites" ? "Likes & Favorites" : drawer === "history" ? "View History" : drawer}
              </h3>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                aria-label="Close drawer"
                className="w-8 h-8 rounded-lg border border-stone-700 bg-stone-900 flex items-center justify-center text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2">
              {drawer === "events" && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-amber-300/35 bg-amber-400/10 p-3.5">
                    <p className="text-xs font-extrabold text-amber-200">Velocity Ramp Challenge</p>
                    <p className="text-[11px] text-stone-300 mt-1">
                      Build a 15-second beat-synced reel using Speed Curve + Auto Captions.
                    </p>
                  </div>
                  <div className="rounded-xl border border-orange-400/30 bg-orange-500/10 p-3.5">
                    <p className="text-xs font-extrabold text-orange-200">AI Photo Studio Jam</p>
                    <p className="text-[11px] text-stone-300 mt-1">
                      Turn any phone snapshot into a clean studio product card using AI Background presets.
                    </p>
                  </div>
                </div>
              )}

              {drawer === "favorites" && (
                <div className="space-y-2">
                  {favProjects.length === 0 && favSounds.length === 0 ? (
                    <p className="text-xs text-stone-400 text-center py-6">
                      Bookmark sounds or projects and they will appear here.
                    </p>
                  ) : (
                    <>
                      {favProjects.map((bp) => (
                        <button
                          key={bp.projectId}
                          type="button"
                          onClick={() => {
                            setDrawer(null);
                            onOpenBlueprint(bp);
                          }}
                          className="w-full p-3 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-between text-left cursor-pointer"
                        >
                          <span className="text-xs font-bold text-white truncate">{bp.title}</span>
                          <span className="text-[10px] font-mono text-amber-200">{bp.aspectRatio}</span>
                        </button>
                      ))}
                      {favSounds.map((id) => (
                        <div
                          key={id}
                          className="p-3 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-between"
                        >
                          <span className="text-xs font-semibold text-stone-200">Saved Sound: {id}</span>
                          <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}

              {drawer === "history" && (
                <div className="space-y-2">
                  {historyItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearViewHistory();
                        setHistoryItems([]);
                      }}
                      className="text-[11px] font-bold text-rose-300 flex items-center gap-1 ml-auto cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Clear history
                    </button>
                  )}
                  {historyItems.length === 0 ? (
                    <p className="text-xs text-stone-400 text-center py-6">No recent activity yet.</p>
                  ) : (
                    historyItems.map((item) => (
                      <div
                        key={`${item.id}-${item.openedAtIso}`}
                        className="p-3 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{item.title}</p>
                          <p className="text-[10px] text-stone-500 capitalize">{item.kind}</p>
                        </div>
                        <span className="text-[10px] font-mono text-stone-400 shrink-0">
                          {new Date(item.openedAtIso).toLocaleDateString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {drawer === "help" && (
                <div className="space-y-2 text-xs text-stone-300 leading-relaxed">
                  <div className="p-3 rounded-xl border border-stone-800 bg-[#140e0d]">
                    <p className="font-bold text-amber-200">Keyframing &amp; Magnetic Snap</p>
                    <p className="text-[11px] text-stone-400 mt-1">
                      Zoom or drag on the preview, then tap ◇+ to lock the exact transform. Yellow diamonds snap your playhead automatically.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-stone-800 bg-[#140e0d]">
                    <p className="font-bold text-amber-200">Offline 4K Export</p>
                    <p className="text-[11px] text-stone-400 mt-1">
                      Tap the resolution pill in the editor top bar to switch between 480p, 720p, 1080p, 2K, 4K, and FPS.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl border border-stone-800 bg-[#140e0d]">
                    <p className="font-bold text-amber-200">100% Free Studio Tools</p>
                    <p className="text-[11px] text-stone-400 mt-1">
                      All captions, speed curves, AI movement presets, photo tools, and transitions are unlocked with zero paywalls.
                    </p>
                  </div>
                </div>
              )}

              {drawer === "scan" && (
                <div className="space-y-3">
                  <p className="text-xs text-stone-300">
                    Scan any VeloxCut Project QR with your camera/gallery or paste a QR share link to open it directly in your editor.
                  </p>
                  <button
                    type="button"
                    data-testid="me-scan-camera-btn"
                    onClick={() => setQrScannerOpen(true)}
                    className="w-full py-2.5 rounded-xl bg-amber-300 text-[#050406] text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                    Scan Camera / Gallery QR
                  </button>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={scanCode}
                      onChange={(e) => setScanCode(e.target.value)}
                      placeholder="veloxcut://project?qr=... or ?project_qr=..."
                      className="flex-1 rounded-xl border border-stone-700 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const raw = scanCode.trim();
                        if (!raw) {
                          setScanMsg("Please paste a Project QR link or code first.");
                          return;
                        }
                        setScanMsg("Decoding project...");
                        void (async () => {
                          try {
                            const bp = await decodeQrStringToBlueprint(raw, profile.userId || "local");
                            const { blueprint: hydrated } = await rehydrateBlueprintMediaUrls(bp);
                            setScanMsg(null);
                            setDrawer(null);
                            if (onImportBlueprint) {
                              onImportBlueprint(hydrated);
                            } else {
                              onOpenBlueprint(hydrated);
                            }
                          } catch (err) {
                            setScanMsg(err instanceof Error ? err.message : "Could not decode Project QR.");
                          }
                        })();
                      }}
                      className="px-4 py-2 rounded-xl border border-amber-300/60 bg-amber-400/20 text-amber-100 text-xs font-black cursor-pointer"
                    >
                      Verify &amp; Open
                    </button>
                  </div>
                  {scanMsg && (
                    <p className="text-[11px] text-amber-200 font-semibold">{scanMsg}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <QrScannerModal
        open={qrScannerOpen}
        ownerUid={profile.userId || "local"}
        onClose={() => setQrScannerOpen(false)}
        onProjectDecoded={(bp) => {
          setQrScannerOpen(false);
          setDrawer(null);
          if (onImportBlueprint) {
            onImportBlueprint(bp);
          } else {
            onOpenBlueprint(bp);
          }
        }}
      />
    </div>
  );
};
