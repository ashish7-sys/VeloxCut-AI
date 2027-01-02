import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { isReturningFromAuthRedirect, useAuth } from "./context/AuthContext";
import { apiClient, type HealthResponse } from "./lib/apiClient";
import type { ProjectSummary, RenderJobRecord } from "./types/blueprint";
import type {
  AiEditJobRecord,
  EditorAspectRatio,
  EditorBlueprint,
} from "./types/editor";
import {
  buildAiEditedBlueprint,
  convertAiProjectToEditorBlueprint,
  createStarterManualBlueprint,
} from "./engine/handoffConverter";
import {
  createMediaDecodeCache,
  exportVideoOffline,
  normalizeExportResolution,
  renderBlueprintFrameToCanvas,
  triggerDeviceDownload,
} from "./engine/localVideoExporter";
import { rehydrateBlueprintMediaUrls } from "./engine/mediaBlobStore";
import { consumePendingSharedFiles } from "./engine/shareTargetStore";
import {
  decodeQrStringToBlueprint,
  extractQrTokenFromInput,
} from "./engine/qrProjectCodec";
import { probeMediaFile } from "./engine/mediaProbe";
import {
  getCachedManifest,
  runLiveAssetDeltaSync,
} from "./sync/liveAssetSync";
import { AuthScreen } from "./components/AuthScreen";
import { ByokVaultModal } from "./components/ByokVaultModal";
import { PermissionsSetupModal } from "./components/PermissionsSetupModal";
import { SettingsModal } from "./components/SettingsModal";
import { DevAssetVaultModal } from "./components/DevAssetVaultModal";
import { LaunchIntroSplash } from "./components/LaunchIntroSplash";
import {
  HomeScreen,
  type HomeProjectsTab,
  type RecentMediaDraftItem,
} from "./components/HomeScreen";
import {
  AiEditScreen,
  type AiEditStartPayload,
} from "./components/AiEditScreen";
import { ManualEditor } from "./components/editor/ManualEditor";
import type { EditorSheetType } from "./components/editor/BottomSheets";

type AppRoute = "home" | "manual-editor" | "ai-edit";

const STORAGE_KEY_MANUAL = "veloxcut_v3_manual_projects";
const STORAGE_KEY_AI_BLUEPRINTS = "veloxcut_v3_ai_blueprints";

function loadSavedBlueprints(key: string): EditorBlueprint[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EditorBlueprint[]) : [];
  } catch {
    return [];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function App() {
  const {
    user,
    optimisticSession,
    effectiveUid,
    authLoading,
    byokKeys,
    byokLoaded,
    permissionsDone,
    completePermissionsSetup,
  } = useAuth();

  const [showIntro, setShowIntro] = useState(
    () =>
      !isReturningFromAuthRedirect() &&
      !(typeof window !== "undefined" && new URLSearchParams(window.location.search).get("autostart") === "1"),
  );
  const [route, setRoute] = useState<AppRoute>("home");
  const routeRef = React.useRef<AppRoute>(route);
  routeRef.current = route;
  const [vaultOpen, setVaultOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [devVaultOpen, setDevVaultOpen] = useState(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [aiProjects, setAiProjects] = useState<ProjectSummary[]>([]);
  const [jobs, setJobs] = useState<RenderJobRecord[]>([]);
  const [manualProjects, setManualProjects] = useState<EditorBlueprint[]>(() =>
    loadSavedBlueprints(STORAGE_KEY_MANUAL),
  );
  const [aiSavedBlueprints, setAiSavedBlueprints] = useState<EditorBlueprint[]>(() =>
    loadSavedBlueprints(STORAGE_KEY_AI_BLUEPRINTS),
  );
  const [aiEditJobs, setAiEditJobs] = useState<AiEditJobRecord[]>([]);
  const [homeTab, setHomeTab] = useState<HomeProjectsTab>("normal");
  const [aiReadyBanner, setAiReadyBanner] = useState<{
    title: string;
    blueprint: EditorBlueprint;
  } | null>(null);

  const [activeBlueprint, setActiveBlueprint] = useState<EditorBlueprint | null>(null);
  const [editorLaunchOpts, setEditorLaunchOpts] = useState<{
    initialSheet?: EditorSheetType;
    initialOpenAiPolish?: boolean;
  }>({});

  // Max-Priority Live Asset Delta Sync state
  const [syncManifestVersion, setSyncManifestVersion] = useState<number>(
    () => getCachedManifest()?.manifestVersion ?? 0,
  );
  const [syncedAssetCount, setSyncedAssetCount] = useState<number>(
    () => getCachedManifest()?.assets.length ?? 0,
  );
  const [syncToast, setSyncToast] = useState<string | null>(null);

  const triggerDeltaSync = useCallback(async () => {
    try {
      const progress = await runLiveAssetDeltaSync();
      setSyncManifestVersion(progress.manifestVersion);
      setSyncedAssetCount(progress.totalAssets);
      if (progress.syncedCount > 0) {
        setSyncToast(`+${progress.syncedCount} New Effects Synced!`);
        setTimeout(() => setSyncToast(null), 3500);
      }
    } catch {
      // Non-blocking background sync
    }
  }, []);

  useEffect(() => {
    void apiClient.getHealth().then(setHealth).catch(() => {});
    void apiClient
      .listProjects()
      .then((res) => setAiProjects(res.projects))
      .catch(() => {});
    void apiClient
      .listJobs()
      .then((res) => setJobs(res.jobs))
      .catch(() => {});

    // Rehydrate persisted IndexedDB media URLs for saved Normal & AI projects
    void (async () => {
      const savedManual = loadSavedBlueprints(STORAGE_KEY_MANUAL);
      if (savedManual.length > 0) {
        const hydrated = await Promise.all(
          savedManual.map(async (bp) => (await rehydrateBlueprintMediaUrls(bp)).blueprint),
        );
        setManualProjects(hydrated);
      }
      const savedAi = loadSavedBlueprints(STORAGE_KEY_AI_BLUEPRINTS);
      if (savedAi.length > 0) {
        const hydrated = await Promise.all(
          savedAi.map(async (bp) => (await rehydrateBlueprintMediaUrls(bp)).blueprint),
        );
        setAiSavedBlueprints(hydrated);
      }
    })();

    // Run delta sync on launch & foreground resume
    void triggerDeltaSync();
    const onFocus = () => void triggerDeltaSync();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [triggerDeltaSync]);

  // OS Share Target intake (Android/PWA multi-file share directly onto timeline)
  useEffect(() => {
    let busy = false;
    const drainShares = async () => {
      if (busy) return;
      busy = true;
      try {
        const files = await consumePendingSharedFiles();
        if (files.length === 0) return;

        const items: RecentMediaDraftItem[] = [];
        for (const f of files) {
          const probed = await probeMediaFile(f, {
            frameCount: 4,
            defaultImageDurationSec: 4.0,
          });
          items.push({
            mediaId: probed.mediaId,
            filename: f.name || "Shared Media",
            type: probed.type,
            previewUrl: probed.previewUrl,
            thumbnailUrl: probed.thumbnailUrl,
            thumbnails: probed.thumbnails,
            durationMs: probed.durationMs,
          });
        }

        try {
          const u = new URL(window.location.href);
          if (u.searchParams.has("shared")) {
            u.searchParams.delete("shared");
            window.history.replaceState({}, "", `${u.pathname}${u.search}${u.hash}`);
          }
        } catch {
          // Ignore URL cleanup errors
        }

        if (routeRef.current === "manual-editor") {
          window.dispatchEvent(
            new CustomEvent("veloxcut:append-shared-media", { detail: { items } }),
          );
          return;
        }

        const bp = createStarterManualBlueprint({
          ownerUid: effectiveUid || "local",
          title:
            items.length === 1
              ? items[0].filename.replace(/\.[^.]+$/, "")
              : `Shared Cut (${items.length} clips)`,
          aspectRatio: "9:16",
          mediaFiles: items,
        });
        setManualProjects((prev) => [bp, ...prev]);
        setEditorLaunchOpts({});
        setActiveBlueprint(bp);
        setRoute("manual-editor");
      } finally {
        busy = false;
      }
    };

    void drainShares();
    const onFocusShare = () => void drainShares();
    const onSwShare = () => void drainShares();
    window.addEventListener("focus", onFocusShare);
    window.addEventListener("veloxcut:share-received", onSwShare);
    return () => {
      window.removeEventListener("focus", onFocusShare);
      window.removeEventListener("veloxcut:share-received", onSwShare);
    };
  }, [effectiveUid]);

  // Universal Project QR deep-link intake (?project_qr=..., ?qr=..., #project_qr=...)
  useEffect(() => {
    const checkDeepLinkQr = async () => {
      try {
        const u = new URL(window.location.href);
        const paramToken =
          u.searchParams.get("project_qr") ||
          u.searchParams.get("qr") ||
          (u.hash.includes("project_qr=") || u.hash.includes("qr=") ? u.hash : "");
        if (!paramToken) return;
        const extracted = extractQrTokenFromInput(paramToken);
        if (!extracted || (!extracted.startsWith("vc1z_") && !extracted.startsWith("vc1r_") && !extracted.startsWith("{"))) {
          return;
        }
        const bp = await decodeQrStringToBlueprint(extracted, effectiveUid || "local");
        const { blueprint: hydrated } = await rehydrateBlueprintMediaUrls(bp);
        u.searchParams.delete("project_qr");
        u.searchParams.delete("qr");
        const cleanHash =
          u.hash.includes("project_qr=") || u.hash.includes("qr=") ? "" : u.hash;
        window.history.replaceState({}, "", `${u.pathname}${u.search}${cleanHash}`);
        setManualProjects((prev) => [
          hydrated,
          ...prev.filter((x) => x.projectId !== hydrated.projectId),
        ]);
        setEditorLaunchOpts({});
        setActiveBlueprint(hydrated);
        setRoute("manual-editor");
      } catch {
        // Ignore malformed deep-link QR parameters
      }
    };

    void checkDeepLinkQr();
    const onHash = () => void checkDeepLinkQr();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [effectiveUid]);

  // Poll jobs only while running
  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === "running" || j.status === "queued");
    if (!hasRunning) return;
    const id = setInterval(() => {
      void apiClient
        .listJobs()
        .then((res) => setJobs(res.jobs))
        .catch(() => {});
    }, 1200);
    return () => clearInterval(id);
  }, [jobs]);

  // Persist manual and completed AI timelines to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MANUAL, JSON.stringify(manualProjects.slice(0, 15)));
    } catch {
      // Ignore quota exceeded
    }
  }, [manualProjects]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY_AI_BLUEPRINTS,
        JSON.stringify(aiSavedBlueprints.slice(0, 20)),
      );
    } catch {
      // Ignore quota exceeded
    }
  }, [aiSavedBlueprints]);

  const handleSaveBlueprint = useCallback((updated: EditorBlueprint) => {
    if (updated.sourceOrigin === "ai-edit-handoff") {
      setAiSavedBlueprints((prev) => {
        const idx = prev.findIndex((p) => p.projectId === updated.projectId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = updated;
          return next;
        }
        return [updated, ...prev];
      });
      return;
    }
    setManualProjects((prev) => {
      const idx = prev.findIndex((p) => p.projectId === updated.projectId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = updated;
        return next;
      }
      return [updated, ...prev];
    });
  }, []);

  const updateAiJob = useCallback((jobId: string, patch: Partial<AiEditJobRecord>) => {
    setAiEditJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, ...patch } : j)));
  }, []);

  // Persistent app-level background AI Edit job runner (survives leaving AiEditScreen!)
  const handleStartAiEditJob = useCallback(
    (payload: AiEditStartPayload) => {
      if (typeof Notification !== "undefined" && Notification.permission === "default") {
        void Notification.requestPermission().catch(() => {});
      }

      const jobId = `aijob_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const firstVisual = payload.mediaFiles.find((m) => m.type !== "audio");
      const thumb = firstVisual?.thumbnailUrl || (firstVisual?.type === "image" ? firstVisual.previewUrl : undefined);

      const newJob: AiEditJobRecord = {
        id: jobId,
        title: payload.title,
        prompt: payload.prompt,
        aspectRatio: payload.aspectRatio,
        resolution: payload.resolution,
        fps: payload.fps,
        autoExport: payload.autoExport,
        status: "running",
        stepIndex: 0,
        statusText: "Reading your media...",
        progressPct: 14,
        thumbnailUrl: thumb,
        createdAtIso: new Date().toISOString(),
      };

      setAiEditJobs((prev) => [newJob, ...prev]);
      setHomeTab("ai");
      setRoute("home");

      void (async () => {
        try {
          await sleep(650);
          updateAiJob(jobId, {
            stepIndex: 1,
            statusText: "Analyzing beats & pacing...",
            progressPct: 38,
          });

          await sleep(750);
          updateAiJob(jobId, {
            stepIndex: 2,
            statusText: "Applying effects, transitions & color...",
            progressPct: 62,
          });

          await sleep(750);
          updateAiJob(jobId, {
            stepIndex: 3,
            statusText: "Building editable timeline...",
            progressPct: 82,
          });

          const bp = buildAiEditedBlueprint({
            ownerUid: effectiveUid || "local",
            title: payload.title,
            prompt: payload.prompt,
            aspectRatio: payload.aspectRatio,
            resolution: payload.resolution,
            fps: payload.fps,
            mediaFiles: payload.mediaFiles,
          });

          if (payload.autoExport) {
            updateAiJob(jobId, {
              stepIndex: 4,
              statusText: "Exporting to Gallery (0%)...",
              progressPct: 85,
              exportPercent: 0,
            });
            try {
              const { blueprint: hydratedBp } = await rehydrateBlueprintMediaUrls(bp);
              const cache = createMediaDecodeCache(18);
              const exportFps = payload.fps === 60 ? 60 : 30;
              const exported = await exportVideoOffline({
                resolution: normalizeExportResolution(payload.resolution),
                fps: exportFps,
                bitratePreset: "recommended",
                aspectRatio: payload.aspectRatio,
                durationSec: hydratedBp.totalDurationSec,
                projectName: hydratedBp.title,
                audioTrack: hydratedBp.audioTrack,
                renderFrameAtTime: (canvas, timeSec) =>
                  renderBlueprintFrameToCanvas(canvas, hydratedBp, timeSec, cache),
                onProgress: (info) => {
                  const pct = Math.max(0, Math.min(100, Math.round(info.percent)));
                  updateAiJob(jobId, {
                    statusText: `Exporting to Gallery (${pct}%)...`,
                    progressPct: 85 + Math.round((pct / 100) * 14),
                    exportPercent: pct,
                  });
                },
              });
              triggerDeviceDownload(exported);
              cache.clear();
            } catch {
              // Keep editable blueprint even if offline auto-export fails on unsupported codec
            }
          } else {
            await sleep(450);
          }

          setAiSavedBlueprints((prev) => [
            bp,
            ...prev.filter((item) => item.projectId !== bp.projectId),
          ]);

          setAiEditJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    status: "done",
                    stepIndex: 5,
                    statusText: "Ready to edit",
                    progressPct: 100,
                    blueprintId: bp.projectId,
                    thumbnailUrl: bp.posterUrl || j.thumbnailUrl,
                    completedAtIso: new Date().toISOString(),
                  }
                : j,
            ),
          );

          // Automatically drop finished job rows from the active banner list once saved
          window.setTimeout(() => {
            setAiEditJobs((prev) => prev.filter((j) => j.id !== jobId));
          }, 900);

          setAiReadyBanner({ title: bp.title, blueprint: bp });
          window.setTimeout(() => {
            setAiReadyBanner((curr) => (curr?.blueprint.projectId === bp.projectId ? null : curr));
          }, 7000);

          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            try {
              new Notification("AI Edit Ready", {
                body: `"${bp.title}" is saved in AI Projects and ready to edit.`,
              });
            } catch {
              // Ignore notification runtime restriction
            }
          }
        } catch (err) {
          updateAiJob(jobId, {
            status: "error",
            statusText: "Could not complete AI edit",
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      })();
    },
    [effectiveUid, updateAiJob],
  );

  const handleStartManualProject = (opts: {
    title: string;
    aspectRatio: EditorAspectRatio;
    mediaFiles: RecentMediaDraftItem[];
    initialSheet?: EditorSheetType;
    initialOpenAiPolish?: boolean;
  }) => {
    const bp = createStarterManualBlueprint({
      ownerUid: effectiveUid || "local",
      title: opts.title,
      aspectRatio: opts.aspectRatio,
      mediaFiles: opts.mediaFiles,
    });
    setManualProjects((prev) => [bp, ...prev]);
    setActiveBlueprint(bp);
    setEditorLaunchOpts({
      initialSheet: opts.initialSheet,
      initialOpenAiPolish: opts.initialOpenAiPolish,
    });
    setRoute("manual-editor");
  };

  const handleAddAiProjectToTimeline = (project: ProjectSummary) => {
    const bp = convertAiProjectToEditorBlueprint(project, effectiveUid || "local");
    setManualProjects((prev) => [
      bp,
      ...prev.filter((item) => item.projectId !== bp.projectId),
    ]);
    setActiveBlueprint(bp);
    setEditorLaunchOpts({});
    setRoute("manual-editor");
  };

  const handleDeleteManualProject = (projectId: string) => {
    setManualProjects((prev) => prev.filter((p) => p.projectId !== projectId));
  };

  const handleRenameManualProject = (projectId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setManualProjects((prev) =>
      prev.map((p) =>
        p.projectId === projectId
          ? { ...p, title: trimmed, updatedAtIso: new Date().toISOString() }
          : p,
      ),
    );
  };

  const handleDuplicateManualProject = (projectId: string) => {
    setManualProjects((prev) => {
      const target = prev.find((p) => p.projectId === projectId);
      if (!target) return prev;
      const nowIso = new Date().toISOString();
      const copy: EditorBlueprint = {
        ...target,
        projectId: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: `${target.title} Copy`,
        updatedAtIso: nowIso,
      };
      return [copy, ...prev];
    });
  };

  const handleRenameAiProject = (projectId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setAiProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? { ...p, title: trimmed, updatedAt: new Date().toISOString() }
          : p,
      ),
    );
  };

  const handleDuplicateAiProject = (project: ProjectSummary) => {
    const copy = convertAiProjectToEditorBlueprint(project, effectiveUid || "local");
    copy.projectId = `dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    copy.title = `${project.title} Copy`;
    copy.updatedAtIso = new Date().toISOString();
    setManualProjects((prev) => [copy, ...prev]);
  };

  const handleDeleteAiProject = async (projectId: string) => {
    try {
      await apiClient.deleteProject(projectId);
    } catch {
      // ignore
    }
    setAiProjects((prev) => prev.filter((p) => p.id !== projectId));
    setJobs((prev) => prev.filter((j) => j.projectId !== projectId));
  };

  const handleDeleteAiBlueprint = (projectId: string) => {
    setAiSavedBlueprints((prev) => prev.filter((p) => p.projectId !== projectId));
  };

  const handleRenameAiBlueprint = (projectId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setAiSavedBlueprints((prev) =>
      prev.map((p) =>
        p.projectId === projectId
          ? { ...p, title: trimmed, updatedAtIso: new Date().toISOString() }
          : p,
      ),
    );
  };

  const handleDuplicateAiBlueprint = (projectId: string) => {
    setAiSavedBlueprints((prev) => {
      const target = prev.find((p) => p.projectId === projectId);
      if (!target) return prev;
      const copy: EditorBlueprint = {
        ...target,
        projectId: `ai_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: `${target.title} Copy`,
        updatedAtIso: new Date().toISOString(),
      };
      return [copy, ...prev];
    });
  };

  // --- STRICT 3-STEP FIRST-LAUNCH GATE ---
  // Step 1: Mandatory Login (optimisticSession skips spinner/login flash on repeat launches!)
  const isAuthenticated = Boolean(user || optimisticSession);
  const appReady = !authLoading || Boolean(optimisticSession);

  if (showIntro) {
    return (
      <LaunchIntroSplash
        appReady={appReady}
        onComplete={() => setShowIntro(false)}
      />
    );
  }

  if (authLoading && !optimisticSession) {
    return (
      <div className="min-h-screen bg-[#050406] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-amber-300" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  // Step 2: Mandatory No-Skip BYOK Popup (AQ. / AIza live verification, zero close/skip button)
  const mustSetupByok = byokLoaded && !byokKeys?.geminiKey;
  // Step 3: One-Time Permissions Setup immediately after verified BYOK key
  const mustSetupPermissions = byokLoaded && Boolean(byokKeys?.geminiKey) && !permissionsDone;

  return (
    <>
      {route === "home" && (
        <HomeScreen
          manualProjects={manualProjects}
          aiProjects={aiProjects}
          aiSavedBlueprints={aiSavedBlueprints}
          aiEditJobs={aiEditJobs}
          activeTab={homeTab}
          onTabChange={setHomeTab}
          onStartManualProject={handleStartManualProject}
          onOpenAiEdit={() => setRoute("ai-edit")}
          onOpenManualBlueprint={(bp, opts) => {
            setEditorLaunchOpts(opts ?? {});
            setActiveBlueprint(bp);
            setRoute("manual-editor");
            void rehydrateBlueprintMediaUrls(bp).then(({ blueprint: hydrated }) => {
              setActiveBlueprint((curr) =>
                curr?.projectId === hydrated.projectId ? hydrated : curr,
              );
            });
          }}
          onOpenAiBlueprint={(bp) => {
            setEditorLaunchOpts({});
            setActiveBlueprint(bp);
            setRoute("manual-editor");
            void rehydrateBlueprintMediaUrls(bp).then(({ blueprint: hydrated }) => {
              setActiveBlueprint((curr) =>
                curr?.projectId === hydrated.projectId ? hydrated : curr,
              );
            });
          }}
          onOpenAiProjectInTimeline={handleAddAiProjectToTimeline}
          onDeleteManualProject={handleDeleteManualProject}
          onRenameManualProject={handleRenameManualProject}
          onDuplicateManualProject={handleDuplicateManualProject}
          onDeleteAiBlueprint={handleDeleteAiBlueprint}
          onRenameAiBlueprint={handleRenameAiBlueprint}
          onDuplicateAiBlueprint={handleDuplicateAiBlueprint}
          onRenameAiProject={handleRenameAiProject}
          onDuplicateAiProject={handleDuplicateAiProject}
          onDeleteAiProject={(id) => void handleDeleteAiProject(id)}
          onDismissAiJob={(id) => setAiEditJobs((prev) => prev.filter((j) => j.id !== id))}
          onOpenVault={() => setVaultOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onLogoSecretTap={() => setDevVaultOpen(true)}
          onImportBlueprint={(bp) => {
            setManualProjects((prev) => [bp, ...prev]);
            setEditorLaunchOpts({});
            setActiveBlueprint(bp);
            setRoute("manual-editor");
          }}
          syncManifestVersion={syncManifestVersion}
          syncedCount={syncedAssetCount}
        />
      )}

      {route === "ai-edit" && (
        <AiEditScreen
          onStartAiEditJob={handleStartAiEditJob}
          onBackHome={() => setRoute("home")}
        />
      )}

      {route === "manual-editor" && activeBlueprint && (
        <ManualEditor
          initialBlueprint={activeBlueprint}
          initialSheet={editorLaunchOpts.initialSheet}
          initialOpenAiPolish={editorLaunchOpts.initialOpenAiPolish}
          onSaveBlueprint={handleSaveBlueprint}
          onExitHome={() => {
            setEditorLaunchOpts({});
            setRoute("home");
          }}
        />
      )}

      {/* Blocking No-Skip BYOK Modal */}
      <ByokVaultModal
        open={mustSetupByok || vaultOpen}
        mandatory={mustSetupByok}
        onClose={() => setVaultOpen(false)}
      />

      {/* One-Time Permissions Setup Modal */}
      <PermissionsSetupModal
        open={mustSetupPermissions && !vaultOpen}
        onComplete={completePermissionsSetup}
      />

      {/* Studio Settings: SECRETS (60s eye-reveal), Latest update (APK + OTA), Live Sync, Project QR */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenReplaceKey={() => setVaultOpen(true)}
        onSyncCompleted={(progress) => {
          setSyncManifestVersion(progress.manifestVersion);
          setSyncedAssetCount(progress.totalAssets);
        }}
        onImportScannedBlueprint={(bp) => {
          setManualProjects((prev) => [
            bp,
            ...prev.filter((item) => item.projectId !== bp.projectId),
          ]);
          setEditorLaunchOpts({});
          setActiveBlueprint(bp);
          setRoute("manual-editor");
        }}
      />

      {/* Secret Developer Live Asset Vault (opened only via app logo + password) */}
      <DevAssetVaultModal
        open={devVaultOpen}
        onClose={() => setDevVaultOpen(false)}
        onSyncUpdated={() => void triggerDeltaSync()}
      />

      {/* Live Effect Sync Toast */}
      {syncToast && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-emerald-400/70 bg-[#0c090a]/95 px-4 py-2 text-xs font-extrabold text-emerald-200 shadow-[0_0_18px_rgba(52,211,153,0.35)] flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
          {syncToast}
        </div>
      )}

      {/* AI Edit Ready In-App Notification Banner */}
      {aiReadyBanner && (
        <div
          role="status"
          data-testid="ai-ready-toast"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,400px)] rounded-2xl border border-amber-300/75 bg-[#0c090a]/95 px-3.5 py-2.5 shadow-[0_0_26px_rgba(230,190,122,0.35)] flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#ff2e63] via-[#ff5e3a] to-[#ffb347] flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-white" />
            </span>
            <p className="text-xs font-extrabold text-white truncate">
              AI Edit Ready: {aiReadyBanner.title}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const target = aiReadyBanner.blueprint;
              setAiReadyBanner(null);
              setEditorLaunchOpts({});
              setActiveBlueprint(target);
              setRoute("manual-editor");
              void rehydrateBlueprintMediaUrls(target).then(({ blueprint: hydrated }) => {
                setActiveBlueprint((curr) =>
                  curr?.projectId === hydrated.projectId ? hydrated : curr,
                );
              });
            }}
            className="shrink-0 rounded-lg bg-amber-300 text-[#050406] px-2.5 py-1 text-[11px] font-black cursor-pointer active:scale-95"
          >
            Open
          </button>
        </div>
      )}
    </>
  );
}
