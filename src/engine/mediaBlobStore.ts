/**
 * VeloxCut AI — IndexedDB Persistent Media Blob Store
 * Database: VeloxCutMediaBlobDB
 *
 * Raw gallery File/Blob payloads are persisted under a permanent `mediaId`
 * so reopening saved Normal or AI Projects recreates fresh `blob:` URLs
 * instead of showing expired black previews or broken offline exports.
 */
import type { EditorBlueprint } from "../types/editor";

export const MEDIA_BLOB_DB_NAME = "VeloxCutMediaBlobDB";
export const MEDIA_BLOB_DB_VERSION = 1;
export const MEDIA_BLOB_STORE_NAME = "blobs";

export interface StoredMediaBlobRecord {
  mediaId: string;
  blob: Blob;
  mimeType: string;
  filename: string;
  updatedAt: number;
}

const memoryFallbackStore = new Map<string, StoredMediaBlobRecord>();
const activeObjectUrlCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

export function generateMediaId(prefix = "media"): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isBlobUrl(url?: string): boolean {
  return Boolean(url && url.startsWith("blob:"));
}

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openMediaBlobDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(MEDIA_BLOB_DB_NAME, MEDIA_BLOB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_BLOB_STORE_NAME)) {
          db.createObjectStore(MEDIA_BLOB_STORE_NAME, { keyPath: "mediaId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function saveMediaBlob(
  blob: Blob,
  options?: { mediaId?: string; filename?: string; mimeType?: string },
): Promise<string> {
  const mediaId = options?.mediaId || generateMediaId();
  const mimeType =
    options?.mimeType ||
    blob.type ||
    "application/octet-stream";
  const filename = options?.filename || mediaId;

  const record: StoredMediaBlobRecord = {
    mediaId,
    blob,
    mimeType,
    filename,
    updatedAt: Date.now(),
  };

  // Always keep a copy in memory fallback for same-session instant lookup & Node tests
  memoryFallbackStore.set(mediaId, record);

  const db = await openMediaBlobDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(MEDIA_BLOB_STORE_NAME, "readwrite");
        const store = tx.objectStore(MEDIA_BLOB_STORE_NAME);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return mediaId;
}

export async function getMediaBlobRecord(
  mediaId: string,
): Promise<StoredMediaBlobRecord | null> {
  if (!mediaId) return null;

  const db = await openMediaBlobDb();
  if (db) {
    const found = await new Promise<StoredMediaBlobRecord | null>((resolve) => {
      try {
        const tx = db.transaction(MEDIA_BLOB_STORE_NAME, "readonly");
        const store = tx.objectStore(MEDIA_BLOB_STORE_NAME);
        const req = store.get(mediaId);
        req.onsuccess = () => {
          const val = req.result as StoredMediaBlobRecord | undefined;
          resolve(val && val.blob ? val : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (found) {
      memoryFallbackStore.set(mediaId, found);
      return found;
    }
  }

  return memoryFallbackStore.get(mediaId) ?? null;
}

export async function getMediaBlob(mediaId: string): Promise<Blob | null> {
  const rec = await getMediaBlobRecord(mediaId);
  return rec?.blob ?? null;
}

const AUDIO_RECORD_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|flac|opus|3gp|amr|wma)$/i;

export async function listAllMediaBlobRecords(): Promise<StoredMediaBlobRecord[]> {
  const merged = new Map<string, StoredMediaBlobRecord>();
  for (const rec of memoryFallbackStore.values()) {
    merged.set(rec.mediaId, rec);
  }

  const db = await openMediaBlobDb();
  if (db) {
    const dbRows = await new Promise<StoredMediaBlobRecord[]>((resolve) => {
      try {
        const tx = db.transaction(MEDIA_BLOB_STORE_NAME, "readonly");
        const req = tx.objectStore(MEDIA_BLOB_STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as StoredMediaBlobRecord[]) || []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    for (const row of dbRows) {
      if (row?.mediaId && row?.blob) {
        memoryFallbackStore.set(row.mediaId, row);
        merged.set(row.mediaId, row);
      }
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function listDeviceAudioFromDb(): Promise<StoredMediaBlobRecord[]> {
  const all = await listAllMediaBlobRecords();
  return all.filter(
    (r) =>
      r.mimeType?.toLowerCase().startsWith("audio/") ||
      AUDIO_RECORD_EXT_RE.test(r.filename || ""),
  );
}

export async function deleteMediaBlob(mediaId: string): Promise<void> {
  memoryFallbackStore.delete(mediaId);
  const existingUrl = activeObjectUrlCache.get(mediaId);
  if (existingUrl && typeof URL !== "undefined" && URL.revokeObjectURL) {
    try {
      URL.revokeObjectURL(existingUrl);
    } catch {
      // Ignore revoke errors
    }
  }
  activeObjectUrlCache.delete(mediaId);

  const db = await openMediaBlobDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_BLOB_STORE_NAME, "readwrite");
      tx.objectStore(MEDIA_BLOB_STORE_NAME).delete(mediaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function registerLiveObjectUrl(mediaId: string, objectUrl: string): void {
  if (!mediaId || !objectUrl) return;
  activeObjectUrlCache.set(mediaId, objectUrl);
}

/**
 * Returns a fresh live `blob:` URL for the given `mediaId`.
 * Reuses an already-minted live URL within the same page session to avoid
 * tearing down playing `<video>` elements or leaking memory.
 */
export async function getOrCreateMediaObjectUrl(
  mediaId: string,
  opts?: { forceRefresh?: boolean },
): Promise<string | null> {
  if (!mediaId || typeof URL === "undefined" || !URL.createObjectURL) return null;

  if (!opts?.forceRefresh) {
    const cached = activeObjectUrlCache.get(mediaId);
    if (cached) return cached;
  }

  const blob = await getMediaBlob(mediaId);
  if (!blob) return null;

  const freshUrl = URL.createObjectURL(blob);
  activeObjectUrlCache.set(mediaId, freshUrl);
  return freshUrl;
}

export function clearMemoryMediaStoreForTests(): void {
  memoryFallbackStore.clear();
  activeObjectUrlCache.clear();
}

export interface RehydrateBlueprintResult {
  blueprint: EditorBlueprint;
  restoredCount: number;
  missingCount: number;
}

/**
 * Walks every video, overlay, and audio clip in a saved EditorBlueprint and
 * replaces stale/expired `blob:` URLs with fresh live Object URLs loaded from
 * IndexedDB (`VeloxCutMediaBlobDB`) via each clip's permanent `mediaId`.
 */
export async function rehydrateBlueprintMediaUrls(
  blueprint: EditorBlueprint,
  options?: { forceRefresh?: boolean },
): Promise<RehydrateBlueprintResult> {
  let restoredCount = 0;
  let missingCount = 0;

  const rehydrateClip = async <
    T extends {
      mediaId?: string;
      previewUrl?: string;
      thumbnailUrl?: string;
      thumbnails?: string[];
      mediaType?: "video" | "image";
    },
  >(
    clip: T,
  ): Promise<T> => {
    if (!clip.mediaId) return clip;
    const freshUrl = await getOrCreateMediaObjectUrl(clip.mediaId, options);
    if (!freshUrl) {
      missingCount += 1;
      return clip;
    }

    const urlChanged = clip.previewUrl !== freshUrl;
    const needsThumbRefresh =
      clip.mediaType !== "video" && (!clip.thumbnailUrl || isBlobUrl(clip.thumbnailUrl));
    const needsThumbsArrayRefresh =
      clip.mediaType !== "video" &&
      Array.isArray(clip.thumbnails) &&
      clip.thumbnails.some((t) => isBlobUrl(t));

    if (urlChanged) restoredCount += 1;

    return {
      ...clip,
      previewUrl: freshUrl,
      ...(needsThumbRefresh ? { thumbnailUrl: freshUrl } : {}),
      ...(needsThumbsArrayRefresh
        ? {
            thumbnails: clip.thumbnails?.map((t) => (isBlobUrl(t) ? freshUrl : t)),
          }
        : {}),
    };
  };

  const [videoTrack, overlayTrack, audioTrack] = await Promise.all([
    Promise.all(blueprint.videoTrack.map((c) => rehydrateClip(c))),
    Promise.all(blueprint.overlayTrack.map((c) => rehydrateClip(c))),
    Promise.all(
      blueprint.audioTrack.map(async (a) => {
        if (!a.mediaId) return a;
        const freshUrl = await getOrCreateMediaObjectUrl(a.mediaId, options);
        if (!freshUrl) {
          missingCount += 1;
          return a;
        }
        if (a.previewUrl !== freshUrl) restoredCount += 1;
        return { ...a, previewUrl: freshUrl };
      }),
    ),
  ]);

  let nextPosterUrl = blueprint.posterUrl;
  const firstVisual = videoTrack[0];
  if (firstVisual) {
    const safeCandidate =
      firstVisual.thumbnailUrl && !isBlobUrl(firstVisual.thumbnailUrl)
        ? firstVisual.thumbnailUrl
        : firstVisual.mediaType === "image"
          ? firstVisual.previewUrl
          : firstVisual.thumbnailUrl;
    if (!nextPosterUrl || isBlobUrl(nextPosterUrl)) {
      if (safeCandidate) nextPosterUrl = safeCandidate;
    }
  }

  return {
    blueprint: {
      ...blueprint,
      videoTrack,
      overlayTrack,
      audioTrack,
      posterUrl: nextPosterUrl,
    },
    restoredCount,
    missingCount,
  };
}
