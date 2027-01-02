import React, { Suspense, lazy, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  AudioWaveform,
  Check,
  Copy,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Heart,
  KeyRound,
  Loader2,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  Scissors,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wand2,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import type {
  AiEditJobRecord,
  EditorAspectRatio,
  EditorBlueprint,
} from "../types/editor";
import type { ProjectSummary } from "../types/blueprint";
import type { EditorSheetType } from "./editor/BottomSheets";
import { apiClient } from "../lib/apiClient";
import {
  formatDurationLabel,
  getSafeImageThumb,
  probeMediaFile,
} from "../engine/mediaProbe";
import {
  KEY_FAVORITE_PROJECTS,
  loadStringList,
  type ProjectSortKey,
  pushViewHistory,
  sortProjects,
  toggleStringInList,
} from "../lib/studioStorage";
import { HomeQuickToolsSection } from "./studio/HomeQuickToolsSection";
import type { QuickToolId } from "./studio/QuickToolModal";
import { MeTabView } from "./profile/MeTabView";
import { SpaceStorageModal } from "./profile/SpaceStorageModal";
import { OnboardingQuizModal } from "./profile/OnboardingQuizModal";
import { importExternalProjectText } from "../engine/pro/interopAndParsers";

const PhotoEditorModal = lazy(() =>
  import("./studio/PhotoEditorModal").then((m) => ({ default: m.PhotoEditorModal })),
);
const ProductPhotoStudioModal = lazy(() =>
  import("./studio/ProductPhotoStudioModal").then((m) => ({ default: m.ProductPhotoStudioModal })),
);
const AutoCutModal = lazy(() =>
  import("./studio/AutoCutModal").then((m) => ({ default: m.AutoCutModal })),
);
const AiImageGeneratorModal = lazy(() =>
  import("./studio/AiImageGeneratorModal").then((m) => ({ default: m.AiImageGeneratorModal })),
);
const CameraTeleprompterModal = lazy(() =>
  import("./studio/CameraTeleprompterModal").then((m) => ({ default: m.CameraTeleprompterModal })),
);
const QuickToolModal = lazy(() =>
  import("./studio/QuickToolModal").then((m) => ({ default: m.QuickToolModal })),
);

type HomeBottomTab = "edit" | "ai-lab" | "projects" | "me";

export type HomeProjectsTab = "normal" | "ai";

export interface RecentMediaDraftItem {
  mediaId?: string;
  filename: string;
  type: "video" | "image" | "audio" | "sfx";
  durationMs: number;
  previewUrl?: string;
  thumbnailUrl?: string;
  thumbnails?: string[];
}

interface MediaLibraryTile extends RecentMediaDraftItem {
  id: string;
  durationLabel: string;
}

const STARTER_MEDIA_TILES: MediaLibraryTile[] = [
  {
    id: "starter_drift",
    filename: "night_tunnel_drift.mp4",
    type: "video",
    durationMs: 6000,
    durationLabel: "00:06",
    previewUrl: "/src/assets/images/clip_drift_night_1798542004652.jpg",
  },
  {
    id: "starter_watch",
    filename: "calibre_09_macro.mp4",
    type: "video",
    durationMs: 5000,
    durationLabel: "00:05",
    previewUrl: "/src/assets/images/clip_product_watch_1798542007154.jpg",
  },
  {
    id: "starter_skyline",
    filename: "rooftop_skyline.jpg",
    type: "image",
    durationMs: 4000,
    durationLabel: "Photo",
    previewUrl: "/src/assets/images/clip_rooftop_skyline_1798542005455.jpg",
  },
  {
    id: "starter_runner",
    filename: "street_runner_cut.mp4",
    type: "video",
    durationMs: 5000,
    durationLabel: "00:05",
    previewUrl: "/src/assets/images/clip_street_runner_1798542005605.jpg",
  },
];

interface HomeScreenProps {
  manualProjects: EditorBlueprint[];
  aiProjects: ProjectSummary[];
  aiSavedBlueprints?: EditorBlueprint[];
  aiEditJobs?: AiEditJobRecord[];
  activeTab?: HomeProjectsTab;
  onTabChange?: (tab: HomeProjectsTab) => void;
  onStartManualProject: (opts: {
    title: string;
    aspectRatio: EditorAspectRatio;
    mediaFiles: RecentMediaDraftItem[];
    initialSheet?: EditorSheetType;
    initialOpenAiPolish?: boolean;
  }) => void;
  onOpenAiEdit: () => void;
  onOpenManualBlueprint: (
    bp: EditorBlueprint,
    opts?: { initialSheet?: EditorSheetType; initialOpenAiPolish?: boolean },
  ) => void;
  onOpenAiBlueprint?: (bp: EditorBlueprint) => void;
  onOpenAiProjectInTimeline: (project: ProjectSummary) => void;
  onDeleteManualProject: (projectId: string) => void;
  onRenameManualProject?: (projectId: string, newTitle: string) => void;
  onDuplicateManualProject?: (projectId: string) => void;
  onDeleteAiBlueprint?: (projectId: string) => void;
  onRenameAiBlueprint?: (projectId: string, newTitle: string) => void;
  onDuplicateAiBlueprint?: (projectId: string) => void;
  onRenameAiProject?: (projectId: string, newTitle: string) => void;
  onDuplicateAiProject?: (project: ProjectSummary) => void;
  onDeleteAiProject: (projectId: string) => void;
  onDismissAiJob?: (jobId: string) => void;
  onOpenVault: () => void;
  onOpenSettings: () => void;
  onLogoSecretTap?: () => void;
  onImportBlueprint?: (bp: EditorBlueprint) => void;
  syncManifestVersion: number;
  syncedCount: number;
}

type MediaFilterTab = "all" | "video" | "image";

interface CompactProjectRow {
  key: string;
  kind: "manual" | "ai-blueprint" | "ai";
  id: string;
  title: string;
  thumbnailUrl?: string;
  updatedLabel: string;
  updatedAtIso?: string;
  durationSec: number;
  sizeMb: number;
  aspectRatio: string;
  manualBp?: EditorBlueprint;
  aiProj?: ProjectSummary;
}

function formatUpdatedDate(iso?: string): string {
  if (!iso) return "Updated recently";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Updated recently";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  manualProjects,
  aiProjects,
  aiSavedBlueprints = [],
  aiEditJobs = [],
  activeTab,
  onTabChange,
  onStartManualProject,
  onOpenAiEdit,
  onOpenManualBlueprint,
  onOpenAiBlueprint,
  onOpenAiProjectInTimeline,
  onDeleteManualProject,
  onRenameManualProject,
  onDuplicateManualProject,
  onDeleteAiBlueprint,
  onRenameAiBlueprint,
  onDuplicateAiBlueprint,
  onRenameAiProject,
  onDuplicateAiProject,
  onDeleteAiProject,
  onDismissAiJob,
  onOpenVault,
  onOpenSettings,
  onLogoSecretTap,
  onImportBlueprint,
  syncManifestVersion,
  syncedCount,
}) => {
  const { user, logout, byokKeys } = useAuth();
  const [internalTab, setInternalTab] = useState<HomeProjectsTab>("normal");
  const currentTab = activeTab ?? internalTab;
  const setTab = (next: HomeProjectsTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  const [pickerOpen, setPickerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState<HomeBottomTab>("edit");
  const [sortBy, setSortBy] = useState<ProjectSortKey>("newest");
  const [favProjectIds, setFavProjectIds] = useState<string[]>(() =>
    loadStringList(KEY_FAVORITE_PROJECTS),
  );
  const [photoEditorMode, setPhotoEditorMode] = useState<
    null | "edit" | "collage" | "smart-lighting" | "ai-expand" | "retouch"
  >(null);
  const [productPhotoOpen, setProductPhotoOpen] = useState(false);
  const [autoCutOpen, setAutoCutOpen] = useState(false);
  const [aiImageGenOpen, setAiImageGenOpen] = useState(false);
  const [cameraState, setCameraState] = useState<{ open: boolean; teleprompter: boolean }>({
    open: false,
    teleprompter: false,
  });
  const [quickToolId, setQuickToolId] = useState<QuickToolId | null>(null);
  const [spaceOpen, setSpaceOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const [mediaTab, setMediaTab] = useState<MediaFilterTab>("all");
  const [draftTitle, setDraftTitle] = useState("Untitled Cut");
  const [draftRatio, setDraftRatio] = useState<EditorAspectRatio>("9:16");
  const [deviceTiles, setDeviceTiles] = useState<MediaLibraryTile[]>([]);
  const [selectedTileIds, setSelectedTileIds] = useState<string[]>([]);
  const [downloadNote, setDownloadNote] = useState<string | null>(null);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<CompactProjectRow | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);
  const directGalleryRef = useRef<HTMLInputElement | null>(null);
  const projectImportRef = useRef<HTMLInputElement | null>(null);

  const allMediaTiles = useMemo(
    () => [...deviceTiles, ...STARTER_MEDIA_TILES],
    [deviceTiles],
  );

  const filteredTiles = useMemo(
    () =>
      allMediaTiles.filter((t) => {
        if (mediaTab === "all") return true;
        return t.type === mediaTab;
      }),
    [allMediaTiles, mediaTab],
  );

  const toggleTileSelection = (id: string) => {
    setSelectedTileIds((prev) => {
      const exists = prev.includes(id);
      if (exists) return prev.filter((item) => item !== id);
      if (prev.length >= 20) return prev;
      return [...prev, id];
    });
  };

  const buildDraftItemsFromFiles = async (list: FileList | null): Promise<MediaLibraryTile[]> => {
    if (!list) return [];
    const files = Array.from(list).slice(0, 20);
    const out: MediaLibraryTile[] = [];
    for (let idx = 0; idx < files.length; idx++) {
      const probed = await probeMediaFile(files[idx], {
        frameCount: 4,
        defaultImageDurationSec: 4.0,
      });
      out.push({
        id: `dev_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        mediaId: probed.mediaId,
        filename: probed.filename,
        type: probed.type,
        durationMs: probed.durationMs,
        durationLabel: formatDurationLabel(probed.durationMs, probed.type),
        previewUrl: probed.type === "audio" ? undefined : probed.previewUrl,
        thumbnailUrl: probed.thumbnailUrl,
        thumbnails: probed.thumbnails,
      });
    }
    return out;
  };

  const handleFilesSelected = async (list: FileList | null) => {
    const added = await buildDraftItemsFromFiles(list);
    if (added.length === 0) return;
    setDeviceTiles((prev) => [...added, ...prev].slice(0, 30));
    setSelectedTileIds((prev) => [...prev, ...added.map((t) => t.id)].slice(0, 20));
  };

  const handleDirectGalleryPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    const files = fileList ? Array.from(fileList) : [];
    e.target.value = "";
    if (files.length === 0) return;

    const probedTiles: MediaLibraryTile[] = [];
    for (let idx = 0; idx < Math.min(20, files.length); idx++) {
      const probed = await probeMediaFile(files[idx], {
        frameCount: 4,
        defaultImageDurationSec: 4.0,
      });
      probedTiles.push({
        id: `dev_${Date.now()}_${idx}`,
        mediaId: probed.mediaId,
        filename: probed.filename,
        type: probed.type,
        durationMs: probed.durationMs,
        durationLabel: formatDurationLabel(probed.durationMs, probed.type),
        previewUrl: probed.type === "audio" ? undefined : probed.previewUrl,
        thumbnailUrl: probed.thumbnailUrl,
        thumbnails: probed.thumbnails,
      });
    }

    const firstTitle =
      probedTiles[0].filename.replace(/\.[^.]+$/, "").slice(0, 32) || "Untitled Cut";
    onStartManualProject({
      title: firstTitle,
      aspectRatio: "9:16",
      mediaFiles: probedTiles.map(
        ({ mediaId, filename, type, durationMs, previewUrl, thumbnailUrl, thumbnails }) => ({
          mediaId,
          filename,
          type,
          durationMs,
          previewUrl,
          thumbnailUrl,
          thumbnails,
        }),
      ),
    });
  };

  const launchWithTool = (opts: {
    initialSheet?: EditorSheetType;
    initialOpenAiPolish?: boolean;
  }) => {
    if (manualProjects.length > 0) {
      onOpenManualBlueprint(manualProjects[0], opts);
      return;
    }
    onStartManualProject({
      title: "Quick Studio Cut",
      aspectRatio: "9:16",
      mediaFiles: [],
      ...opts,
    });
  };

  const handleConfirmNewProject = () => {
    const selectedFiles: RecentMediaDraftItem[] = selectedTileIds
      .map((id) => allMediaTiles.find((t) => t.id === id))
      .filter((t): t is MediaLibraryTile => Boolean(t))
      .map(({ mediaId, filename, type, durationMs, previewUrl, thumbnailUrl, thumbnails }) => ({
        mediaId,
        filename,
        type,
        durationMs,
        previewUrl,
        thumbnailUrl,
        thumbnails,
      }));

    onStartManualProject({
      title: draftTitle.trim() || "Untitled Cut",
      aspectRatio: draftRatio,
      mediaFiles: selectedFiles,
    });
    setPickerOpen(false);
    setSelectedTileIds([]);
  };

  const handleDownloadAiMp4 = async (p: ProjectSummary) => {
    setDownloadNote(null);
    try {
      if (p.finalMp4S3Key) {
        const res = await apiClient.presignDownload(
          p.finalMp4S3Key,
          `${p.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_1080p60.mp4`,
        );
        if (res.configured && res.signedUrl) {
          const a = document.createElement("a");
          a.href = res.signedUrl;
          a.download = `${p.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_1080p60.mp4`;
          a.click();
          return;
        }
      }
      const a = document.createElement("a");
      a.href = `/api/projects/${p.id}/export/blueprint`;
      a.download = `${p.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_blueprint.json`;
      a.click();
      setDownloadNote(`Downloaded render blueprint for "${p.title}" (queued for MP4 worker).`);
    } catch {
      setDownloadNote("Could not generate download link right now.");
    }
  };

  const handleDownloadManualBlueprint = (bp: EditorBlueprint) => {
    const blob = new Blob([JSON.stringify(bp, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bp.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_v3_blueprint.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasVerifiedKey = Boolean(byokKeys?.geminiKey);
  const avatarInitial = (user?.displayName || user?.email || "V").slice(0, 1).toUpperCase();

  const normalRows = useMemo<CompactProjectRow[]>(
    () =>
      manualProjects.map((bp) => {
        const estSizeMb = Math.max(
          2,
          Math.round(bp.totalDurationSec * (bp.resolution === "4k" ? 4.2 : 1.6)),
        );
        const safeThumb = getSafeImageThumb({
          thumbnailUrl: bp.posterUrl,
          thumbnails: bp.videoTrack[0]?.thumbnails,
          previewUrl: bp.videoTrack[0]?.previewUrl,
          mediaType: bp.videoTrack[0]?.mediaType,
        });
        return {
          key: `manual_${bp.projectId}`,
          kind: "manual",
          id: bp.projectId,
          title: bp.title,
          thumbnailUrl: safeThumb,
          updatedLabel: formatUpdatedDate(bp.updatedAtIso),
          updatedAtIso: bp.updatedAtIso,
          durationSec: Math.max(1, Math.round(bp.totalDurationSec)),
          sizeMb: estSizeMb,
          aspectRatio: bp.aspectRatio,
          manualBp: bp,
        };
      }),
    [manualProjects],
  );

  const aiRows = useMemo<CompactProjectRow[]>(() => {
    const savedBpRows: CompactProjectRow[] = aiSavedBlueprints.map((bp) => {
      const estSizeMb = Math.max(
        2,
        Math.round(bp.totalDurationSec * (bp.resolution === "4k" ? 4.2 : 1.6)),
      );
      const safeThumb = getSafeImageThumb({
        thumbnailUrl: bp.posterUrl,
        thumbnails: bp.videoTrack[0]?.thumbnails,
        previewUrl: bp.videoTrack[0]?.previewUrl,
        mediaType: bp.videoTrack[0]?.mediaType,
      });
      return {
        key: `aibp_${bp.projectId}`,
        kind: "ai-blueprint",
        id: bp.projectId,
        title: bp.title,
        thumbnailUrl: safeThumb,
        updatedLabel: formatUpdatedDate(bp.updatedAtIso),
        updatedAtIso: bp.updatedAtIso,
        durationSec: Math.max(1, Math.round(bp.totalDurationSec)),
        sizeMb: estSizeMb,
        aspectRatio: bp.aspectRatio,
        manualBp: bp,
      };
    });

    const serverAiRows: CompactProjectRow[] = aiProjects.map((p) => {
      const durSec = Math.max(1, Math.round(p.durationMs / 1000));
      return {
        key: `ai_${p.id}`,
        kind: "ai",
        id: p.id,
        title: p.title,
        thumbnailUrl: getSafeImageThumb({ thumbnailUrl: p.posterUrl }),
        updatedLabel: formatUpdatedDate(p.updatedAt || p.createdAt),
        updatedAtIso: p.updatedAt || p.createdAt,
        durationSec: durSec,
        sizeMb: Math.max(3, Math.round(durSec * 1.8)),
        aspectRatio: p.aspectRatio,
        aiProj: p,
      };
    });

    return [...savedBpRows, ...serverAiRows];
  }, [aiSavedBlueprints, aiProjects]);

  const runningAiJobsCount = aiEditJobs.filter((j) => j.status === "running").length;
  const visibleRows = useMemo(
    () => sortProjects(currentTab === "normal" ? normalRows : aiRows, sortBy),
    [currentTab, normalRows, aiRows, sortBy],
  );
  const totalProjects = normalRows.length + aiRows.length + runningAiJobsCount;
  const totalStorageMb = useMemo(
    () => [...normalRows, ...aiRows].reduce((acc, r) => acc + r.sizeMb, 0),
    [normalRows, aiRows],
  );

  const cycleSort = () => {
    const order: ProjectSortKey[] = ["newest", "name", "duration", "size"];
    const next = order[(order.indexOf(sortBy) + 1) % order.length];
    setSortBy(next);
  };

  const handleOpenRow = (row: CompactProjectRow) => {
    setOpenMenuKey(null);
    pushViewHistory({ id: row.id, title: row.title, kind: "project" });
    if (row.kind === "manual" && row.manualBp) {
      onOpenManualBlueprint(row.manualBp);
    } else if (row.kind === "ai-blueprint" && row.manualBp) {
      if (onOpenAiBlueprint) {
        onOpenAiBlueprint(row.manualBp);
      } else {
        onOpenManualBlueprint(row.manualBp);
      }
    } else if (row.kind === "ai" && row.aiProj) {
      onOpenAiProjectInTimeline(row.aiProj);
    }
  };

  const handleCommitRename = () => {
    if (!renameTarget) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    if (renameTarget.kind === "manual") {
      onRenameManualProject?.(renameTarget.id, trimmed);
    } else if (renameTarget.kind === "ai-blueprint") {
      onRenameAiBlueprint?.(renameTarget.id, trimmed);
    } else {
      onRenameAiProject?.(renameTarget.id, trimmed);
    }
    setRenameTarget(null);
    setRenameDraft("");
  };

  const quickUtilities: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    accent: string;
    onClick: () => void;
  }> = [
    {
      id: "ai-edit",
      label: "AI Edit",
      icon: <Sparkles className="w-4 h-4 text-[#fff8de]" />,
      accent: "from-[#ff2814]/45 to-[#cf954c]/35 border-orange-400/70",
      onClick: onOpenAiEdit,
    },
    {
      id: "ai-polish",
      label: "AI Polish",
      icon: <Wand2 className="w-4 h-4 text-amber-100" />,
      accent: "from-amber-400/32 to-rose-500/24 border-amber-300/55",
      onClick: () => launchWithTool({ initialOpenAiPolish: true }),
    },
    {
      id: "media-picker",
      label: "Media Picker",
      icon: <Film className="w-4 h-4 text-amber-300" />,
      accent: "from-amber-500/25 to-stone-900 border-amber-300/50",
      onClick: () => setPickerOpen(true),
    },
    {
      id: "gallery-direct",
      label: "Gallery",
      icon: <FolderOpen className="w-4 h-4 text-orange-300" />,
      accent: "from-orange-500/25 to-stone-900 border-orange-400/50",
      onClick: () => directGalleryRef.current?.click(),
    },
  ];

  return (
    <div className="min-h-screen bg-[#050406] text-stone-300 pb-24">
      {openMenuKey && (
        <div
          className="fixed inset-0 z-30"
          onClick={() => setOpenMenuKey(null)}
          aria-hidden="true"
        />
      )}
      {/* Subtle Ambient Background Gradient */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(circle at 12% 8%, rgba(230,190,122,0.09), transparent 40%), radial-gradient(circle at 88% 12%, rgba(255,40,20,0.08), transparent 42%)",
        }}
      />

      {/* CapCut-Style Top Header: Profile + Logo on Left | Key + Settings on Right */}
      <header className="sticky top-0 z-30 border-b border-stone-800/80 bg-[#050406]/95">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          {/* Top-Left: Profile Icon + Brand Logo */}
          <div className="relative flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              title={user?.email || "Account"}
              aria-label="Open account menu"
              className="w-8 h-8 rounded-full border border-amber-300/60 bg-gradient-to-br from-orange-500/35 to-amber-400/25 flex items-center justify-center text-xs font-extrabold text-white cursor-pointer shrink-0"
            >
              {avatarInitial}
            </button>
            <button
              type="button"
              data-testid="app-logo-trigger"
              onClick={() => onLogoSecretTap?.()}
              aria-label="VELOX CUT AI"
              className="shrink-0 rounded-lg focus:outline-none active:scale-95 transition-transform cursor-pointer"
            >
              <img
                src="/app-logo.png"
                alt="VELOX CUT AI"
                className="w-7 h-7 rounded-lg shadow-[0_0_12px_rgba(230,190,122,0.3)] block"
              />
            </button>
            <span className="font-display text-sm sm:text-base font-black tracking-wider vx-gold-text truncate">
              VELOX CUT AI
            </span>

            {profileOpen && (
              <div className="absolute left-0 top-11 z-40 w-60 rounded-xl border border-stone-800 bg-[#0c090a] shadow-2xl p-3 space-y-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-white truncate">
                    {user?.displayName || "Creator"}
                  </p>
                  <p className="text-[11px] text-stone-400 truncate">
                    {user?.email || "Signed in"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenVault();
                  }}
                  className="w-full neon-btn neon-btn-slate py-2 text-[11px] flex items-center justify-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                  Manage Gemini Key
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    void logout();
                  }}
                  className="w-full neon-btn neon-btn-rose py-2 text-[11px] flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            )}
          </div>

          {/* Top-Right: Quick Key Icon (BYOK Vault) + Settings Gear */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              title={`Live Sync Manifest v${syncManifestVersion} (${syncedCount} assets)`}
              className="neon-btn neon-btn-slate px-2.5 py-1.5 rounded-xl hidden sm:flex items-center gap-1.5 text-[11px]"
            >
              <span className="w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_8px_#e6be7a]" />
              <span className="font-mono text-amber-200">v{syncManifestVersion}</span>
            </button>

            <button
              type="button"
              onClick={onOpenVault}
              aria-label="Open BYOK Gemini API Key Vault"
              title={hasVerifiedKey ? "Gemini Key Verified (tap to manage)" : "Add Gemini API Key"}
              className={`neon-btn px-2.5 h-9 rounded-xl flex items-center gap-1.5 text-xs ${
                hasVerifiedKey ? "neon-btn-emerald" : "neon-btn-amber"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  hasVerifiedKey
                    ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                    : "bg-amber-400 shadow-[0_0_8px_#e6be7a]"
                }`}
              />
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {hasVerifiedKey ? "Key Ready" : "Add Key"}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="neon-btn neon-btn-slate w-9 h-9 rounded-xl flex items-center justify-center"
              title="Settings (Secrets, Updates, Live Sync)"
              aria-label="Open Settings"
            >
              <Settings className="w-4 h-4 text-amber-200" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content switched by 4-tab Bottom Nav: Edit | AI Lab | Projects | Me (NO Templates / NO Pro) */}
      <main className="relative max-w-5xl mx-auto px-4 sm:px-6 pt-4 space-y-5">
        <input
          ref={directGalleryRef}
          type="file"
          accept="video/*,image/*"
          multiple
          aria-label="Pick photos or videos from device"
          className="hidden"
          onChange={(e) => void handleDirectGalleryPicked(e)}
        />

        {bottomTab === "me" && (
          <MeTabView
            manualProjects={manualProjects}
            onOpenSettings={onOpenSettings}
            onOpenOnboarding={() => setOnboardingOpen(true)}
            onOpenBlueprint={(bp) => onOpenManualBlueprint(bp)}
            onImportBlueprint={onImportBlueprint}
          />
        )}

        {bottomTab === "ai-lab" && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h1 className="text-lg font-black text-white">AI Lab &amp; Creative Studio</h1>
              <p className="text-xs text-stone-400">
                100% free &amp; unlocked video, photo, audio, and script tools.
              </p>
            </div>
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {quickUtilities.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={tool.onClick}
                  className={`shrink-0 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border bg-gradient-to-br ${tool.accent} text-white font-semibold text-xs transition active:scale-95 hover:brightness-110 cursor-pointer whitespace-nowrap`}
                >
                  {tool.icon}
                  <span>{tool.label}</span>
                </button>
              ))}
            </div>
            <HomeQuickToolsSection
              onNewVideo={() => directGalleryRef.current?.click()}
              onOpenAiEdit={onOpenAiEdit}
              onOpenAiPolish={() => launchWithTool({ initialOpenAiPolish: true })}
              onOpenPhotoEditor={(mode) => setPhotoEditorMode(mode || "edit")}
              onOpenProductPhoto={() => setProductPhotoOpen(true)}
              onOpenAiImageGen={() => setAiImageGenOpen(true)}
              onOpenAutoCut={() => setAutoCutOpen(true)}
              onOpenCamera={(tp) => setCameraState({ open: true, teleprompter: Boolean(tp) })}
              onOpenSpace={() => setSpaceOpen(true)}
              onOpenQuickTool={(id) => setQuickToolId(id)}
              onOpenEditorTool={(sheet) => launchWithTool({ initialSheet: sheet })}
            />
          </div>
        )}

        {(bottomTab === "edit" || bottomTab === "projects") && (
          <>
            {bottomTab === "edit" && (
              <>
                {/* 1. Primary Action Cards + Expandable Quick Tools Grid */}
                <HomeQuickToolsSection
                  onNewVideo={() => directGalleryRef.current?.click()}
                  onOpenAiEdit={onOpenAiEdit}
                  onOpenAiPolish={() => launchWithTool({ initialOpenAiPolish: true })}
                  onOpenPhotoEditor={(mode) => setPhotoEditorMode(mode || "edit")}
                  onOpenProductPhoto={() => setProductPhotoOpen(true)}
                  onOpenAiImageGen={() => setAiImageGenOpen(true)}
                  onOpenAutoCut={() => setAutoCutOpen(true)}
                  onOpenCamera={(tp) => setCameraState({ open: true, teleprompter: Boolean(tp) })}
                  onOpenSpace={() => setSpaceOpen(true)}
                  onOpenQuickTool={(id) => setQuickToolId(id)}
                  onOpenEditorTool={(sheet) => launchWithTool({ initialSheet: sheet })}
                />

                {/* 2. Quick Utility Row (AI Edit + AI Polish preserved) */}
                <section aria-label="AI quick tools">
                  <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
                    {quickUtilities.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={tool.onClick}
                        className={`shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-xl border bg-gradient-to-br ${tool.accent} text-white font-semibold text-xs transition active:scale-95 hover:brightness-110 cursor-pointer whitespace-nowrap`}
                      >
                        {tool.icon}
                        <span>{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* 3. Projects Header: Space indicator + Sort button + Normal/AI Tabs */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white">Projects</h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="home-space-btn"
                    onClick={() => setSpaceOpen(true)}
                    className="px-2.5 py-1 rounded-lg border border-stone-800 bg-[#0c090a] text-[10px] font-mono font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
                  >
                    <HardDrive className="w-3 h-3" />
                    {totalStorageMb}MB
                  </button>
                  <button
                    type="button"
                    data-testid="home-sort-btn"
                    onClick={cycleSort}
                    className="px-2.5 py-1 rounded-lg border border-stone-800 bg-[#0c090a] text-[10px] font-bold text-stone-300 flex items-center gap-1 cursor-pointer capitalize"
                  >
                    <ArrowUpDown className="w-3 h-3 text-amber-300" />
                    {sortBy}
                  </button>
                </div>
              </div>

              {/* Toggle Tabs: Normal Projects | AI Projects */}
              <div
                role="tablist"
                aria-label="Project categories"
                className="grid grid-cols-2 gap-2"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={currentTab === "normal"}
                  data-testid="tab-normal-projects"
                  onClick={() => setTab("normal")}
                  className={`h-10 rounded-xl px-3 text-xs font-extrabold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    currentTab === "normal"
                      ? "border-amber-300 bg-amber-400/20 text-white shadow-[0_0_14px_rgba(230,190,122,0.18)]"
                      : "border-stone-800 bg-[#0c090a] text-stone-400 hover:text-stone-200"
                  }`}
                >
                  <span>Normal Projects</span>
                  <span className="font-mono text-[10px] opacity-75">
                    ({normalRows.length})
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={currentTab === "ai"}
                  data-testid="tab-ai-projects"
                  onClick={() => setTab("ai")}
                  className={`h-10 rounded-xl px-3 text-xs font-extrabold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    currentTab === "ai"
                      ? "border-amber-300 bg-gradient-to-r from-[#ff2e63]/28 to-amber-400/22 text-white shadow-[0_0_16px_rgba(255,46,99,0.22)]"
                      : "border-stone-800 bg-[#0c090a] text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {runningAiJobsCount > 0 && (
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ff5e3a] opacity-80" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-[#ff2e63]" />
                    </span>
                  )}
                  <span>AI Projects</span>
                  <span className="font-mono text-[10px] opacity-75">
                    ({aiRows.length + runningAiJobsCount})
                  </span>
                </button>
              </div>

              {totalProjects > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid="import-external-project-btn"
                    onClick={() => projectImportRef.current?.click()}
                    className="text-[11px] font-bold text-stone-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3 text-amber-300" />
                    Import (.json/.edl/.xml)
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="home-gallery-btn"
                      onClick={() => directGalleryRef.current?.click()}
                      className="px-2 py-1 rounded-lg border border-stone-700 bg-[#0c090a] text-[10px] font-bold text-stone-200 hover:border-amber-300/60 flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3 text-orange-300" />
                      Gallery
                    </button>
                    <button
                      type="button"
                      data-testid="home-media-picker-btn"
                      onClick={() => setPickerOpen(true)}
                      className="px-2 py-1 rounded-lg border border-amber-300/50 bg-amber-400/10 text-[10px] font-bold text-amber-100 hover:bg-amber-400/20 flex items-center gap-1 cursor-pointer"
                    >
                      <Film className="w-3 h-3 text-amber-300" />
                      Media Picker
                    </button>
                  </div>
                </div>
              )}
              <input
                ref={projectImportRef}
                type="file"
                accept=".json,.edl,.fcpxml,.xml"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const text = await file.text();
                  const parsed = importExternalProjectText(text, user?.uid || "local");
                  if (parsed) {
                    onImportBlueprint?.(parsed);
                    setDownloadNote(`Imported "${parsed.title}" (${parsed.videoTrack.length} clips)`);
                  } else {
                    setDownloadNote("Unsupported project file format.");
                  }
                }}
              />
            </section>

            {downloadNote && (
              <div className="rounded-xl border border-amber-300/40 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-100">
                {downloadNote}
              </div>
            )}

            {/* 4. Compact Horizontal Project Rows */}
            <section className="space-y-3" aria-label="Projects list">
          {/* Active / Running AI Jobs Live Chat-Style Progress Rows */}
          {currentTab === "ai" && aiEditJobs.length > 0 && (
            <div className="space-y-2" data-testid="ai-running-jobs-list">
              {aiEditJobs.map((job) => {
                const safeJobThumb = getSafeImageThumb({ thumbnailUrl: job.thumbnailUrl });
                return (
                  <div
                    key={job.id}
                    data-testid="ai-running-job-row"
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-[#140d10] border border-[#ff5e3a]/55 shadow-[0_0_20px_rgba(255,46,99,0.14)]"
                  >
                    <div className="relative w-16 h-16 rounded-lg bg-gradient-to-br from-[#2a1216] to-[#0c090a] overflow-hidden shrink-0 flex items-center justify-center border border-[#ff5e3a]/40">
                      {safeJobThumb ? (
                        <img
                          src={safeJobThumb}
                          alt={job.title}
                          className="w-full h-full object-cover opacity-75"
                        />
                      ) : (
                        <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
                      )}
                      {job.status === "running" && (
                        <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                          <Loader2 className="w-5 h-5 text-[#ffb347] animate-spin" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-bold text-white truncate">
                          {job.title}
                        </h3>
                        <span className="text-[10px] font-mono text-amber-200 shrink-0 tabular-nums">
                          {job.progressPct}%
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {job.status === "running" ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#ff5e3a] animate-pulse shrink-0" />
                        ) : null}
                        <p
                          data-testid="ai-job-status-text"
                          className={`text-[11px] font-semibold truncate ${
                            job.status === "error" ? "text-rose-300" : "text-amber-200"
                          }`}
                        >
                          {job.statusText}
                        </p>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-stone-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(4, Math.min(100, job.progressPct))}%`,
                            background:
                              job.status === "error"
                                ? "#f43f5e"
                                : "linear-gradient(90deg, #ff2e63 0%, #ff5e3a 55%, #ffb347 100%)",
                          }}
                        />
                      </div>
                    </div>

                    {job.status === "error" && onDismissAiJob && (
                      <button
                        type="button"
                        onClick={() => onDismissAiJob(job.id)}
                        aria-label="Dismiss failed job"
                        className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {visibleRows.length === 0 && (currentTab === "normal" || aiEditJobs.length === 0) ? (
            <div className="neon-card p-8 text-center space-y-3">
              {currentTab === "ai" ? (
                <>
                  <Sparkles className="w-7 h-7 text-amber-300/70 mx-auto" />
                  <p className="text-sm font-semibold text-stone-300">No AI projects yet</p>
                  <p className="text-xs text-stone-400">
                    Start an AI Edit and your completed editable timeline will appear here.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenAiEdit}
                    className="neon-btn neon-btn-indigo px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                    Start AI Edit
                  </button>
                </>
              ) : (
                <>
                  <Film className="w-7 h-7 text-stone-600 mx-auto" />
                  <p className="text-sm font-semibold text-stone-300">No projects yet</p>
                  <p className="text-xs text-stone-400">
                    Choose Media Picker or open your device Gallery to start editing.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      data-testid="home-empty-picker-btn"
                      onClick={() => setPickerOpen(true)}
                      className="neon-btn neon-btn-cyan px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Film className="w-3.5 h-3.5" />
                      Media Picker
                    </button>
                    <button
                      type="button"
                      data-testid="home-empty-gallery-btn"
                      onClick={() => directGalleryRef.current?.click()}
                      className="neon-btn neon-btn-slate px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-300" />
                      Gallery
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleRows.map((row) => {
                const isMenuOpen = openMenuKey === row.key;
                const showThumb = Boolean(row.thumbnailUrl) && !failedThumbs[row.key];
                return (
                  <div
                    key={row.key}
                    className="relative flex items-center gap-3 p-2 rounded-xl bg-[#110d0f] border border-stone-800/80 hover:border-amber-300/40 active:bg-[#191214] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenRow(row)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      {/* 64x64px Clean Rounded Square Thumbnail (zero overlapping text) */}
                      <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-[#211510] to-[#0c090a] overflow-hidden shrink-0 flex items-center justify-center border border-stone-800/70">
                        {showThumb ? (
                          <img
                            src={row.thumbnailUrl}
                            alt={row.title}
                            onError={() =>
                              setFailedThumbs((prev) => ({ ...prev, [row.key]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-amber-300/80" />
                        )}
                      </div>

                      {/* Middle: Title (14px bold) + Updated Date (12px) + Duration/Size/Ratio (11px) */}
                      <div className="flex-1 min-w-0">
                        <h3 className="text-[14px] font-bold text-white leading-snug truncate">
                          {row.title}
                        </h3>
                        <p className="text-[12px] text-stone-400 mt-0.5 truncate">
                          {row.updatedLabel}
                        </p>
                        <p className="text-[11px] font-mono text-stone-500 mt-0.5 truncate">
                          {row.durationSec}s • {row.sizeMb}MB • {row.aspectRatio}
                        </p>
                      </div>
                    </button>

                    {/* Right: Single 3-dot Menu Button (Rename / Duplicate / Export / Delete) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuKey((prev) => (prev === row.key ? null : row.key));
                      }}
                      aria-label={`More options for ${row.title}`}
                      aria-expanded={isMenuOpen}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-stone-300 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                    >
                      <MoreHorizontal className="w-5 h-5" />
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        className="absolute right-2 top-16 z-40 w-44 rounded-xl border border-stone-700 bg-[#0c090a] shadow-2xl py-1.5 overflow-hidden"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey(null);
                            setRenameTarget(row);
                            setRenameDraft(row.title);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-200 hover:bg-amber-400/15 hover:text-amber-100 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-amber-300" />
                          Rename
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey(null);
                            if (row.kind === "manual") {
                              onDuplicateManualProject?.(row.id);
                            } else if (row.kind === "ai-blueprint") {
                              onDuplicateAiBlueprint?.(row.id);
                            } else if (row.aiProj) {
                              onDuplicateAiProject?.(row.aiProj);
                            }
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-200 hover:bg-amber-400/15 hover:text-amber-100 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 text-amber-200" />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey(null);
                            if ((row.kind === "manual" || row.kind === "ai-blueprint") && row.manualBp) {
                              handleDownloadManualBlueprint(row.manualBp);
                            } else if (row.kind === "ai" && row.aiProj) {
                              void handleDownloadAiMp4(row.aiProj);
                            }
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-200 hover:bg-amber-400/15 hover:text-amber-100 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-300" />
                          Export
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey(null);
                            if (row.kind === "manual" || row.kind === "ai-blueprint") {
                              setFavProjectIds(toggleStringInList(KEY_FAVORITE_PROJECTS, row.id));
                            }
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-stone-200 hover:bg-amber-400/15 hover:text-amber-100 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              favProjectIds.includes(row.id)
                                ? "text-rose-400 fill-rose-400"
                                : "text-rose-300"
                            }`}
                          />
                          {favProjectIds.includes(row.id) ? "Unfavorite" : "Favorite"}
                        </button>
                        <div className="my-1 border-t border-stone-800" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey(null);
                            if (row.kind === "manual") {
                              onDeleteManualProject(row.id);
                            } else if (row.kind === "ai-blueprint") {
                              onDeleteAiBlueprint?.(row.id);
                            } else {
                              onDeleteAiProject(row.id);
                            }
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
          </>
        )}
      </main>

      {/* Module 1 Bottom Navigation Bar: Edit | AI Lab | Projects | Me (STRICTLY NO Templates / NO Pro) */}
      <nav
        aria-label="Primary navigation"
        data-testid="home-bottom-nav"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-stone-800/90 bg-[#080608]/95 backdrop-blur-md pb-safe"
      >
        <div className="max-w-5xl mx-auto grid grid-cols-4 h-16 px-2">
          {(
            [
              { id: "edit", label: "Edit", icon: <Scissors className="w-5 h-5" /> },
              { id: "ai-lab", label: "AI Lab", icon: <Sparkles className="w-5 h-5" /> },
              { id: "projects", label: "Projects", icon: <FolderOpen className="w-5 h-5" /> },
              { id: "me", label: "Me", icon: <User className="w-5 h-5" /> },
            ] as const
          ).map((item) => {
            const active = bottomTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-tab-${item.id}`}
                onClick={() => setBottomTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl transition cursor-pointer ${
                  active ? "text-amber-300" : "text-stone-500 hover:text-stone-300"
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-extrabold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* In-App Rename Project Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rename project"
        >
          <div className="w-full max-w-sm rounded-2xl border border-stone-800 bg-[#0c090a] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-extrabold text-white">Rename project</h3>
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCommitRename();
                if (e.key === "Escape") setRenameTarget(null);
              }}
              autoFocus
              aria-label="New project name"
              className="w-full rounded-xl border border-stone-700 bg-[#050406] px-3 py-2 text-sm text-white outline-none focus:border-amber-300"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="neon-btn neon-btn-slate px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitRename}
                className="neon-btn neon-btn-cyan px-4 py-2 text-xs font-extrabold"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CapCut-Style 3-Column Numbered Media Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#050406]/96 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Select media for new project"
        >
          {/* Picker Top Bar */}
          <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800/80 bg-[#0c090a] shrink-0">
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Close media picker"
              className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="text-sm font-extrabold text-white">Media Picker</h2>
            <button
              type="button"
              data-testid="picker-gallery-btn"
              onClick={() => fileRef.current?.click()}
              className="neon-btn neon-btn-amber px-2.5 h-8 rounded-lg text-[11px] flex items-center gap-1"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Gallery
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="video/*,image/*,audio/*"
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
          </div>

          {/* Title + Aspect Ratio + Media Tabs */}
          <div className="px-4 py-3 border-b border-stone-800/70 bg-[#050406] space-y-2.5 shrink-0">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Project name"
                className="flex-1 min-h-[38px] rounded-xl border border-stone-800 bg-[#0c090a] px-3 text-xs text-white outline-none focus:border-amber-300"
              />
              <div className="flex items-center gap-1">
                {(["9:16", "16:9", "1:1"] as EditorAspectRatio[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setDraftRatio(r)}
                    className={`px-2 py-2 rounded-lg text-[10px] font-bold border cursor-pointer ${
                      draftRatio === r
                        ? "border-amber-300 bg-amber-400/20 text-amber-100"
                        : "border-stone-800 bg-[#0c090a] text-stone-400"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {(["all", "video", "image"] as MediaFilterTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMediaTab(tab)}
                  className={`px-3.5 py-1 rounded-lg text-xs font-bold capitalize border cursor-pointer ${
                    mediaTab === tab
                      ? "border-amber-300 bg-amber-400/20 text-white"
                      : "border-transparent text-stone-400 hover:text-white"
                  }`}
                >
                  {tab === "all" ? "All" : tab === "video" ? "Videos" : "Photos"}
                </button>
              ))}
            </div>
          </div>

          {/* 3-Column Vertical Scroll Grid with Numbered Selection Badges (1, 2, 3...) */}
          <div className="flex-1 overflow-y-auto p-1.5">
            <div className="grid grid-cols-3 gap-1.5 max-w-3xl mx-auto">
              {/* Upload Tile */}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="aspect-square rounded-lg border border-dashed border-amber-300/50 bg-[#0c090a] hover:bg-amber-400/10 flex flex-col items-center justify-center gap-1.5 text-center p-2 cursor-pointer"
              >
                <Upload className="w-5 h-5 text-amber-300" />
                <span className="text-[10px] font-bold text-amber-100">Add files</span>
              </button>

              {filteredTiles.map((tile) => {
                const orderIndex = selectedTileIds.indexOf(tile.id);
                const isSelected = orderIndex >= 0;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => toggleTileSelection(tile.id)}
                    className={`relative aspect-square rounded-lg overflow-hidden bg-[#140e0d] border-2 cursor-pointer transition active:scale-[0.97] ${
                      isSelected ? "border-amber-300" : "border-transparent"
                    }`}
                  >
                    {(() => {
                      const tileSafeThumb = getSafeImageThumb({
                        thumbnailUrl: tile.thumbnailUrl,
                        thumbnails: tile.thumbnails,
                        previewUrl: tile.previewUrl,
                        mediaType: tile.type,
                      });
                      if (tileSafeThumb) {
                        return (
                          <img
                            src={tileSafeThumb}
                            alt={tile.filename}
                            className={`w-full h-full object-cover ${isSelected ? "opacity-80" : "opacity-100"}`}
                          />
                        );
                      }
                      if (tile.type === "video") {
                        return (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2 bg-gradient-to-br from-[#211510] to-[#0c090a]">
                            <Film className="w-5 h-5 text-amber-300/80" />
                            <span className="text-[9px] text-stone-300 truncate max-w-full">
                              {tile.filename}
                            </span>
                          </div>
                        );
                      }
                      return (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-2">
                          <AudioWaveform className="w-5 h-5 text-emerald-300" />
                          <span className="text-[9px] text-stone-300 truncate max-w-full">
                            {tile.filename}
                          </span>
                        </div>
                      );
                    })()}

                    {/* Numbered Selection Badge (CapCut parity: 1, 2, 3...) */}
                    <span
                      className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black border ${
                        isSelected
                          ? "bg-[#e6be7a] text-[#050406] border-[#fff8de] shadow-md"
                          : "bg-black/45 text-transparent border-white/75"
                      }`}
                    >
                      {isSelected ? orderIndex + 1 : ""}
                    </span>

                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-mono text-white">
                      {tile.durationLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Add Bar */}
          <div className="px-4 py-3 border-t border-stone-800/80 bg-[#0c090a] flex items-center justify-between gap-3 shrink-0 pb-safe">
            <div className="flex items-center gap-2 text-xs text-stone-300">
              <Check className="w-4 h-4 text-amber-300" />
              <span>
                {selectedTileIds.length > 0
                  ? `${selectedTileIds.length} selected`
                  : "Starter clips ready if none picked"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleConfirmNewProject}
              className="neon-btn neon-btn-cyan px-6 py-2.5 text-xs font-extrabold"
            >
              {selectedTileIds.length > 0 ? `Add (${selectedTileIds.length})` : "Start Project"}
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {photoEditorMode !== null && (
          <PhotoEditorModal
            open={photoEditorMode !== null}
            initialMode={photoEditorMode || "edit"}
            onClose={() => setPhotoEditorMode(null)}
            onOpenAutoCut={() => setAutoCutOpen(true)}
            onSendToVideo={(dataUrl, title) =>
              onStartManualProject({
                title,
                aspectRatio: "9:16",
                mediaFiles: [
                  {
                    filename: `${title}.png`,
                    type: "image",
                    durationMs: 4000,
                    previewUrl: dataUrl,
                    thumbnailUrl: dataUrl,
                  },
                ],
              })
            }
          />
        )}

        {productPhotoOpen && (
          <ProductPhotoStudioModal
            open={productPhotoOpen}
            onClose={() => setProductPhotoOpen(false)}
          />
        )}

        {autoCutOpen && (
          <AutoCutModal
            open={autoCutOpen}
            onClose={() => setAutoCutOpen(false)}
            onGenerateProject={(title, media) =>
              onStartManualProject({ title, aspectRatio: "9:16", mediaFiles: media })
            }
          />
        )}

        {aiImageGenOpen && (
          <AiImageGeneratorModal
            open={aiImageGenOpen}
            onClose={() => setAiImageGenOpen(false)}
          />
        )}

        {cameraState.open && (
          <CameraTeleprompterModal
            open={cameraState.open}
            initialTeleprompter={cameraState.teleprompter}
            onClose={() => setCameraState((prev) => ({ ...prev, open: false }))}
            onRecordedClip={(clip) =>
              onStartManualProject({
                title: clip.filename.replace(/\.[^.]+$/, ""),
                aspectRatio: "9:16",
                mediaFiles: [clip],
              })
            }
          />
        )}

        {quickToolId !== null && (
          <QuickToolModal
            toolId={quickToolId}
            onClose={() => setQuickToolId(null)}
            onCreateProjectWithPrompt={(title) =>
              onStartManualProject({
                title,
                aspectRatio: "9:16",
                mediaFiles: [],
                initialSheet: "text",
              })
            }
          />
        )}
      </Suspense>

      <SpaceStorageModal
        open={spaceOpen}
        projects={[...manualProjects, ...aiSavedBlueprints]}
        onClose={() => setSpaceOpen(false)}
      />

      <OnboardingQuizModal
        open={onboardingOpen}
        onComplete={() => setOnboardingOpen(false)}
      />
    </div>
  );
};
