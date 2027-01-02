/**
 * VeloxCut AI — Client-side Studio Preferences, Profile, Favorites, History & Storage Helper
 * 100% local & privacy-safe. Zero paywalls or locked tiers.
 */
import type { EditorBlueprint } from "../types/editor";

export type UploadSizeLimit = "10MB" | "100MB" | "500MB" | "1GB" | "No limit";
export type ProjectSortKey = "newest" | "name" | "duration" | "size";
export type GenderOption = "Male" | "Female" | "Don't display";

export interface UserStudioProfile {
  nickname: string;
  userId: string;
  gender: GenderOption;
  bio: string;
  avatarDataUrl?: string;
  socialLinks: {
    youtube?: string;
    instagram?: string;
    x?: string;
  };
  contentTypes: string[];
  role: string;
}

export interface StudioPreferences {
  appLanguage: string;
  addDefaultEnding: boolean;
  autoUpload: boolean;
  uploadSizeLimit: UploadSizeLimit;
  privacyAnalytics: boolean;
  widgetsEnabled: boolean;
}

export interface HistoryEntry {
  id: string;
  title: string;
  kind: "project" | "photo" | "tool" | "audio";
  openedAtIso: string;
}

export interface CustomFontEntry {
  id: string;
  name: string;
  family: string;
  dataUrl: string;
  isBrand?: boolean;
  language?: "English" | "Hindi" | "Mono" | "All";
  addedAtIso?: string;
}

export const KEY_ONBOARDING_DONE = "veloxcut_onboarding_done_v1";
export const KEY_PROFILE = "veloxcut_profile_v1";
export const KEY_PREFS = "veloxcut_prefs_v1";
export const KEY_FAVORITE_SOUNDS = "veloxcut_fav_sounds_v1";
export const KEY_FAVORITE_PROJECTS = "veloxcut_fav_projects_v1";
export const KEY_LIKED_ITEMS = "veloxcut_liked_items_v1";
export const KEY_VIEW_HISTORY = "veloxcut_view_history_v1";
export const KEY_CUSTOM_FONTS = "veloxcut_custom_fonts_v1";
export const KEY_BLOCKED_ACCOUNTS = "veloxcut_blocked_accounts_v1";
export const KEY_FEEDBACK_LOG = "veloxcut_feedback_log_v1";

export const DEFAULT_PROFILE: UserStudioProfile = {
  nickname: "Velox Creator",
  userId: "vx_creator_01",
  gender: "Don't display",
  bio: "Editing fast cinematic cuts on Velox Cut AI.",
  socialLinks: {},
  contentTypes: [],
  role: "Personal user",
};

export const DEFAULT_PREFS: StudioPreferences = {
  appLanguage: "English",
  addDefaultEnding: false,
  autoUpload: true,
  uploadSizeLimit: "100MB",
  privacyAnalytics: false,
  widgetsEnabled: true,
};

export const UPLOAD_SIZE_LIMITS: UploadSizeLimit[] = [
  "10MB",
  "100MB",
  "500MB",
  "1GB",
  "No limit",
];

function safeGetJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSetJson(key: string, value: unknown): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function loadStudioProfile(): UserStudioProfile {
  const stored = safeGetJson<Partial<UserStudioProfile>>(KEY_PROFILE, {});
  return {
    ...DEFAULT_PROFILE,
    ...stored,
    socialLinks: {
      ...DEFAULT_PROFILE.socialLinks,
      ...(stored.socialLinks || {}),
    },
    contentTypes: Array.isArray(stored.contentTypes) ? stored.contentTypes : [],
  };
}

export function saveStudioProfile(profile: UserStudioProfile): void {
  safeSetJson(KEY_PROFILE, profile);
}

export function loadStudioPrefs(): StudioPreferences {
  const stored = safeGetJson<Partial<StudioPreferences>>(KEY_PREFS, {});
  return { ...DEFAULT_PREFS, ...stored };
}

export function saveStudioPrefs(prefs: StudioPreferences): void {
  safeSetJson(KEY_PREFS, prefs);
}

export function isOnboardingDone(): boolean {
  if (typeof localStorage === "undefined") return true;
  return localStorage.getItem(KEY_ONBOARDING_DONE) === "1";
}

export function markOnboardingDone(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(KEY_ONBOARDING_DONE, "1");
  } catch {
    // ignore
  }
}

export function loadStringList(key: string): string[] {
  const val = safeGetJson<unknown>(key, []);
  return Array.isArray(val) ? val.filter((x): x is string => typeof x === "string") : [];
}

export function toggleStringInList(key: string, item: string): string[] {
  const list = loadStringList(key);
  const next = list.includes(item) ? list.filter((x) => x !== item) : [item, ...list];
  safeSetJson(key, next.slice(0, 200));
  return next;
}

export function loadViewHistory(): HistoryEntry[] {
  const val = safeGetJson<unknown>(KEY_VIEW_HISTORY, []);
  return Array.isArray(val) ? (val as HistoryEntry[]) : [];
}

export function pushViewHistory(entry: Omit<HistoryEntry, "openedAtIso">): void {
  const list = loadViewHistory().filter((item) => item.id !== entry.id);
  const next: HistoryEntry[] = [
    { ...entry, openedAtIso: new Date().toISOString() },
    ...list,
  ].slice(0, 40);
  safeSetJson(KEY_VIEW_HISTORY, next);
}

export function clearViewHistory(): void {
  safeSetJson(KEY_VIEW_HISTORY, []);
}

const FONT_DB_NAME = "VeloxCutFontDB";
const FONT_STORE_NAME = "custom_fonts";

function openFontDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(FONT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FONT_STORE_NAME)) {
          db.createObjectStore(FONT_STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function loadCustomFonts(): CustomFontEntry[] {
  const val = safeGetJson<unknown>(KEY_CUSTOM_FONTS, []);
  return Array.isArray(val) ? (val as CustomFontEntry[]) : [];
}

export function saveCustomFonts(fonts: CustomFontEntry[]): void {
  safeSetJson(KEY_CUSTOM_FONTS, fonts.slice(0, 30));
}

export async function saveCustomFontToDb(entry: CustomFontEntry): Promise<CustomFontEntry[]> {
  const current = loadCustomFonts();
  const merged = [entry, ...current.filter((f) => f.id !== entry.id && f.family !== entry.family)].slice(0, 40);
  saveCustomFonts(merged);
  const db = await openFontDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(FONT_STORE_NAME, "readwrite");
        tx.objectStore(FONT_STORE_NAME).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return merged;
}

export async function loadCustomFontsFromDb(): Promise<CustomFontEntry[]> {
  const lsFonts = loadCustomFonts();
  const db = await openFontDb();
  if (!db) return lsFonts;
  const dbFonts = await new Promise<CustomFontEntry[]>((resolve) => {
    try {
      const tx = db.transaction(FONT_STORE_NAME, "readonly");
      const req = tx.objectStore(FONT_STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as CustomFontEntry[]) : [];
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  const byId = new Map<string, CustomFontEntry>();
  for (const item of [...dbFonts, ...lsFonts]) {
    if (item && item.id && item.family) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

export async function toggleBrandFontFlag(fontId: string): Promise<CustomFontEntry[]> {
  const list = await loadCustomFontsFromDb();
  const updated = list.map((f) => (f.id === fontId ? { ...f, isBrand: !f.isBrand } : f));
  saveCustomFonts(updated);
  const db = await openFontDb();
  if (db) {
    const target = updated.find((f) => f.id === fontId);
    if (target) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(FONT_STORE_NAME, "readwrite");
          tx.objectStore(FONT_STORE_NAME).put(target);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }
  return updated;
}

export async function registerCustomFontFace(entry: CustomFontEntry): Promise<boolean> {
  if (typeof FontFace === "undefined" || typeof document === "undefined") return false;
  try {
    const face = new FontFace(entry.family, `url(${entry.dataUrl})`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    return true;
  } catch {
    return false;
  }
}

export async function hydrateAndRegisterCustomFonts(): Promise<CustomFontEntry[]> {
  const list = await loadCustomFontsFromDb();
  await Promise.allSettled(list.map((entry) => registerCustomFontFace(entry)));
  return list;
}

export function loadBlockedAccounts(): string[] {
  return loadStringList(KEY_BLOCKED_ACCOUNTS);
}

export function saveBlockedAccounts(accounts: string[]): void {
  safeSetJson(KEY_BLOCKED_ACCOUNTS, accounts);
}

export function submitLocalFeedback(message: string, category: string): void {
  const existing = safeGetJson<Array<{ category: string; message: string; atIso: string }>>(
    KEY_FEEDBACK_LOG,
    [],
  );
  safeSetJson(
    KEY_FEEDBACK_LOG,
    [{ category, message: message.trim(), atIso: new Date().toISOString() }, ...existing].slice(
      0,
      30,
    ),
  );
}

export function estimateLocalStorageBytes(): number {
  if (typeof localStorage === "undefined") return 0;
  let total = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k) continue;
    const v = localStorage.getItem(k) || "";
    total += (k.length + v.length) * 2;
  }
  return total;
}

export function formatBytesMb(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  if (mb < 0.1 && bytes > 0) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

export async function estimateCacheBytes(): Promise<number> {
  const lsBytes = estimateLocalStorageBytes();
  try {
    if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === "number" && est.usage > lsBytes) {
        return est.usage;
      }
    }
  } catch {
    // ignore
  }
  return lsBytes;
}

export function clearSafeAppCache(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(KEY_VIEW_HISTORY);
    localStorage.removeItem("veloxcut_asset_cache_v1");
  } catch {
    // ignore
  }
}

export function estimateProjectSizeMb(bp: EditorBlueprint): number {
  const factor = bp.resolution === "4k" ? 4.2 : bp.resolution === "2k" ? 2.6 : 1.6;
  return Math.max(2, Math.round(Math.max(1, bp.totalDurationSec) * factor));
}

export interface SortableProjectMeta {
  title: string;
  updatedAtIso?: string;
  durationSec: number;
  sizeMb: number;
}

export function sortProjects<T extends SortableProjectMeta>(
  items: T[],
  sortBy: ProjectSortKey,
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sortBy === "name") {
      return a.title.localeCompare(b.title);
    }
    if (sortBy === "duration") {
      return b.durationSec - a.durationSec;
    }
    if (sortBy === "size") {
      return b.sizeMb - a.sizeMb;
    }
    const ta = a.updatedAtIso ? Date.parse(a.updatedAtIso) || 0 : 0;
    const tb = b.updatedAtIso ? Date.parse(b.updatedAtIso) || 0 : 0;
    return tb - ta;
  });
  return copy;
}
