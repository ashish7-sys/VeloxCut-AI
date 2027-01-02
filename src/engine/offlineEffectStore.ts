/**
 * VeloxCut AI — Offline-First Effect, Transition & LUT Cache (IndexedDB)
 * Caches downloaded shader/transition/LUT payloads locally so they apply with 0ms latency offline.
 * Includes safe in-memory fallback for unit tests and restricted browser contexts.
 */

import type { EffectItem } from "../types/capcutEditor";

export type OfflineAssetKind = "effect" | "transition" | "lut";

export const BUILTIN_EFFECTS_CATALOG: EffectItem[] = [
  {
    id: "fx_velocity_impact",
    name: "Velocity Impact",
    category: "Velocity",
    shaderId: 1,
    defaultParams: { intensity: 0.75, speed: 0.8, zoomBlur: 0.72, shakeFreq: 0.65, rgbSplit: 0.4, flashPunch: 0.46 },
    isDownloaded: true,
    sizeKb: 18,
  },
  {
    id: "fx_cyber_glitch",
    name: "Cyber Glitch",
    category: "Glitch",
    shaderId: 2,
    defaultParams: { intensity: 0.8, speed: 0.9, zoomBlur: 0.1, shakeFreq: 0.5, rgbSplit: 0.85, flashPunch: 0.2 },
    isDownloaded: true,
    sizeKb: 22,
  },
  {
    id: "fx_bass_shockwave",
    name: "Bass Shockwave",
    category: "Phonk",
    shaderId: 3,
    defaultParams: { intensity: 0.85, speed: 0.7, zoomBlur: 0.6, shakeFreq: 0.8, rgbSplit: 0.55, flashPunch: 0.6 },
    isDownloaded: true,
    sizeKb: 24,
  },
  {
    id: "fx_35mm_halation",
    name: "35mm Halation",
    category: "Cinema",
    shaderId: 4,
    defaultParams: { intensity: 0.65, speed: 0.3, zoomBlur: 0.15, shakeFreq: 0.05, rgbSplit: 0.25, flashPunch: 0.1 },
    isDownloaded: false,
    sizeKb: 31,
  },
  {
    id: "fx_camera_shake",
    name: "Handheld Shake",
    category: "Trending",
    shaderId: 5,
    defaultParams: { intensity: 0.6, speed: 0.75, zoomBlur: 0.2, shakeFreq: 0.9, rgbSplit: 0.1, flashPunch: 0.0 },
    isDownloaded: true,
    sizeKb: 14,
  },
  {
    id: "fx_zoom_blur",
    name: "Halo Zoom Blur",
    category: "Blur",
    shaderId: 6,
    defaultParams: { intensity: 0.8, speed: 0.5, zoomBlur: 0.92, shakeFreq: 0.1, rgbSplit: 0.2, flashPunch: 0.15 },
    isDownloaded: false,
    sizeKb: 19,
  },
  {
    id: "fx_chromatic_pulse",
    name: "Chromatic Pulse",
    category: "Phonk",
    shaderId: 7,
    defaultParams: { intensity: 0.78, speed: 0.85, zoomBlur: 0.3, shakeFreq: 0.4, rgbSplit: 0.95, flashPunch: 0.35 },
    isDownloaded: false,
    sizeKb: 20,
  },
  {
    id: "fx_flash_strobe",
    name: "Beat Flash",
    category: "Trending",
    shaderId: 8,
    defaultParams: { intensity: 0.7, speed: 1.0, zoomBlur: 0.25, shakeFreq: 0.3, rgbSplit: 0.15, flashPunch: 0.9 },
    isDownloaded: true,
    sizeKb: 12,
  },
];

export interface OfflineCachedAsset {
  id: string;
  kind: OfflineAssetKind;
  name: string;
  payloadJson: string;
  downloadedAtIso: string;
}

const DB_NAME = "veloxcut_offline_fx_v1";
const STORE_NAME = "assets";
const DB_VERSION = 1;

const memoryFallback = new Map<string, OfflineCachedAsset>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheOfflineAsset(
  id: string,
  kind: OfflineAssetKind,
  name: string,
  payload: unknown = {},
): Promise<OfflineCachedAsset> {
  const record: OfflineCachedAsset = {
    id,
    kind,
    name,
    payloadJson: JSON.stringify(payload),
    downloadedAtIso: new Date().toISOString(),
  };
  memoryFallback.set(id, record);

  if (!hasIndexedDb()) return record;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Keep memoryFallback record if IndexedDB quota/privacy mode blocks write
  }
  return record;
}

export async function listOfflineAssetIds(): Promise<Set<string>> {
  const ids = new Set<string>(memoryFallback.keys());
  if (!hasIndexedDb()) return ids;
  try {
    const db = await openDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    keys.forEach((k) => ids.add(String(k)));
  } catch {
    // Return memoryFallback ids
  }
  return ids;
}

export async function getOfflineAsset(id: string): Promise<OfflineCachedAsset | null> {
  if (memoryFallback.has(id)) return memoryFallback.get(id) ?? null;
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const rec = await new Promise<OfflineCachedAsset | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as OfflineCachedAsset | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (rec) memoryFallback.set(id, rec);
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function isAssetCachedOffline(id: string): Promise<boolean> {
  return (await getOfflineAsset(id)) !== null;
}

export async function clearOfflineAssets(): Promise<void> {
  memoryFallback.clear();
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function seedDefaultOfflineEffects(): Promise<void> {
  for (const fx of BUILTIN_EFFECTS_CATALOG) {
    if (fx.isDownloaded) {
      await cacheOfflineAsset(fx.id, "effect", fx.name, fx);
    }
  }
}

export async function downloadEffectForOffline(effect: EffectItem): Promise<EffectItem> {
  const cached: EffectItem = { ...effect, isDownloaded: true };
  await cacheOfflineAsset(cached.id, "effect", cached.name, cached);
  return cached;
}

export async function getOfflineEffectIds(): Promise<Set<string>> {
  return listOfflineAssetIds();
}
