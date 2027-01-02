/**
 * VeloxCut AI v3.1 — Max-Priority Live Asset Delta Sync + In-App APK & OTA Update Checker
 * - Checks lightweight `GET /api/sync-manifest?since=<version>` on boot & window focus
 * - Pulls ONLY changed/new assets (`POST /api/sync-pull`) via Backblaze B2 Presigned GET URLs
 * - Checks GitHub Releases (Codemagic signed APK) + `/api/ota-manifest` for Settings -> Latest update
 */

export type SyncableAssetKind =
  | "effect"
  | "transition"
  | "filter"
  | "text-style"
  | "text-animation"
  | "clip-animation"
  | "lut"
  | "sfx"
  | "speed-curve"
  | "overlay";

export interface CatalogAssetEntry {
  id: string;
  kind: SyncableAssetKind;
  name: string;
  category: string;
  version: number;
  s3Key: string;
  sha256: string;
  updatedAtIso: string;
}

export interface LiveAssetSyncManifest {
  manifestVersion: number;
  updatedAtIso: string;
  assets: CatalogAssetEntry[];
}

export interface LiveSyncProgress {
  syncedCount: number;
  skippedCount: number;
  manifestVersion: number;
  newAssetNames: string[];
  totalAssets: number;
}

export interface AppUpdateStatus {
  currentVersion: string;
  latestApkVersion: string;
  apkUpdateAvailable: boolean;
  apkDownloadUrl?: string;
  otaBundleVersion?: string;
  otaUpdateAvailable: boolean;
  otaBundleUrl?: string;
  releaseNotes?: string;
  checkedAtIso: string;
}

const MANIFEST_CACHE_KEY = "veloxcut_live_asset_manifest_v1";
const ASSET_PAYLOAD_PREFIX = "veloxcut_asset_payload_";
export const CURRENT_APP_VERSION = "3.1.0";
export const CURRENT_OTA_VERSION = "3.1.0";

export function getCachedManifest(): LiveAssetSyncManifest | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(MANIFEST_CACHE_KEY);
    return raw ? (JSON.parse(raw) as LiveAssetSyncManifest) : null;
  } catch {
    return null;
  }
}

export function getCachedAssetPayload<T = unknown>(assetId: string): T | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${ASSET_PAYLOAD_PREFIX}${assetId}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function getSyncedAssetsByKind(kind: SyncableAssetKind): CatalogAssetEntry[] {
  const m = getCachedManifest();
  if (!m) return [];
  return m.assets.filter((a) => a.kind === kind);
}

import { fetchJsonWithRecovery } from "../engine/safeJsonRecovery";

/**
 * Max-Priority Delta Sync: runs immediately on app launch (non-blocking) & foreground resume.
 */
export async function runLiveAssetDeltaSync(apiBaseUrl = ""): Promise<LiveSyncProgress> {
  const localManifest = getCachedManifest();
  const localVersion = localManifest?.manifestVersion ?? 0;

  const manifestFetch = await fetchJsonWithRecovery<LiveAssetSyncManifest>(
    `${apiBaseUrl}/api/sync-manifest?since=${localVersion}`,
    undefined,
    { retries: 1, context: { sourceName: "SyncManifest" } },
  );
  if (!manifestFetch.ok || !manifestFetch.parsed.data) {
    return {
      syncedCount: 0,
      skippedCount: localManifest?.assets?.length ?? 0,
      manifestVersion: localVersion,
      newAssetNames: [],
      totalAssets: localManifest?.assets?.length ?? 0,
    };
  }
  const remoteManifest = manifestFetch.parsed.data;

  if (localManifest && remoteManifest.manifestVersion <= localVersion) {
    return {
      syncedCount: 0,
      skippedCount: remoteManifest.assets.length,
      manifestVersion: localVersion,
      newAssetNames: [],
      totalAssets: remoteManifest.assets.length,
    };
  }

  const localShaMap = new Map<string, string>(
    (localManifest?.assets ?? []).map((a) => [a.id, a.sha256]),
  );
  const deltaAssets: CatalogAssetEntry[] = (remoteManifest.assets ?? []).filter(
    (entry) => localShaMap.get(entry.id) !== entry.sha256,
  );

  let syncedCount = 0;
  const newAssetNames: string[] = [];

  if (deltaAssets.length > 0) {
    const pullFetch = await fetchJsonWithRecovery<{
      presignedUrls?: Record<string, string>;
      inlinePayloads?: Record<string, string>;
    }>(
      `${apiBaseUrl}/api/sync-pull`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetIds: deltaAssets.map((a) => a.id) }),
      },
      { retries: 1, context: { sourceName: "SyncPull" } },
    );

    if (pullFetch.ok && pullFetch.parsed.data) {
      const data = pullFetch.parsed.data;
      await Promise.allSettled(
        deltaAssets.map(async (asset) => {
          const url = data.presignedUrls?.[asset.id];
          const inline = data.inlinePayloads?.[asset.id];
          let text: string | null = inline || null;

          if (!text && url) {
            try {
              const payloadRes = await fetch(url);
              if (payloadRes.ok) text = await payloadRes.text();
            } catch {
              // Non-blocking network fallback
            }
          }
          if (text) {
            localStorage.setItem(`${ASSET_PAYLOAD_PREFIX}${asset.id}`, text);
            syncedCount += 1;
            newAssetNames.push(asset.name);
          }
        }),
      );
    }
  }

  localStorage.setItem(MANIFEST_CACHE_KEY, JSON.stringify(remoteManifest));
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("veloxcut:live-sync-updated", {
        detail: { manifestVersion: remoteManifest.manifestVersion, syncedCount },
      }),
    );
  }
  return {
    syncedCount,
    skippedCount: Math.max(0, (remoteManifest.assets?.length ?? 0) - syncedCount),
    manifestVersion: remoteManifest.manifestVersion,
    newAssetNames,
    totalAssets: remoteManifest.assets?.length ?? 0,
  };
}

/**
 * Checks GitHub Releases (Codemagic signed APK) + `/api/ota-manifest` for Settings -> Latest update.
 */
export async function checkInAppAndOtaUpdates(
  currentAppVersion = CURRENT_APP_VERSION,
  currentOtaVersion = CURRENT_OTA_VERSION,
  githubRepo = "ashish7-sys/VeloxCut-AI",
  apiBaseUrl = "",
): Promise<AppUpdateStatus> {
  const result: AppUpdateStatus = {
    currentVersion: currentAppVersion,
    latestApkVersion: currentAppVersion,
    apkUpdateAvailable: false,
    otaBundleVersion: currentOtaVersion,
    otaUpdateAvailable: false,
    checkedAtIso: new Date().toISOString(),
  };

  try {
    const ghFetch = await fetchJsonWithRecovery<{
      tag_name?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    }>(
      `https://api.github.com/repos/${githubRepo}/releases/latest`,
      { headers: { Accept: "application/vnd.github+json" } },
      { retries: 1, context: { sourceName: "GitHubReleases" } },
    );
    if (ghFetch.ok && ghFetch.parsed.data) {
      const rel = ghFetch.parsed.data;
      const latestTag = String(rel.tag_name || "").replace(/^v/, "");
      const apkAsset = (rel.assets || []).find((a) =>
        String(a.name || "").toLowerCase().endsWith(".apk"),
      );
      result.latestApkVersion = latestTag || currentAppVersion;
      result.releaseNotes = rel.body || "";
      if (latestTag && latestTag !== currentAppVersion && apkAsset?.browser_download_url) {
        result.apkUpdateAvailable = true;
        result.apkDownloadUrl = apkAsset.browser_download_url;
      }
    }
  } catch {
    // Non-blocking
  }

  try {
    const otaFetch = await fetchJsonWithRecovery<{
      version?: string;
      bundleUrl?: string;
      releaseNotes?: string;
    }>(`${apiBaseUrl}/api/ota-manifest`, undefined, {
      retries: 1,
      context: { sourceName: "OtaManifest" },
    });
    if (otaFetch.ok && otaFetch.parsed.data) {
      const ota = otaFetch.parsed.data;
      if (ota?.version) {
        result.otaBundleVersion = ota.version;
        if (!result.releaseNotes && ota.releaseNotes) result.releaseNotes = ota.releaseNotes;
        if (ota.version !== currentOtaVersion && ota.bundleUrl) {
          result.otaUpdateAvailable = true;
          result.otaBundleUrl = ota.bundleUrl;
        }
      }
    }
  } catch {
    // Non-blocking
  }

  return result;
}
