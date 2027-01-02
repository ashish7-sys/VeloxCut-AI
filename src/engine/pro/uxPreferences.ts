/**
 * VeloxCut AI — Haptic Engine & Pro UX Preferences (Persistence via localStorage)
 */

export interface VeloxUxPrefs {
  hapticsEnabled: boolean;
  leftHandedLayout: boolean;
  showPerfHud: boolean;
  colorblindScopes: boolean;
  highContrastUi: boolean;
  privacyLocalOnly: boolean;
  customShortcuts: Record<string, string>;
}

const UX_PREFS_KEY = "veloxcut_pro_ux_prefs_v1";

export const DEFAULT_UX_PREFS: VeloxUxPrefs = {
  hapticsEnabled: true,
  leftHandedLayout: false,
  showPerfHud: false,
  colorblindScopes: false,
  highContrastUi: false,
  privacyLocalOnly: false,
  customShortcuts: {
    playPause: "Space",
    splitClip: "KeyS",
    undo: "Ctrl+Z",
    redo: "Ctrl+Shift+Z",
    commandPalette: "Ctrl+K",
    addMarker: "KeyM",
    deleteClip: "Delete",
  },
};

export function loadUxPrefs(): VeloxUxPrefs {
  try {
    const raw = localStorage.getItem(UX_PREFS_KEY);
    if (!raw) return DEFAULT_UX_PREFS;
    return { ...DEFAULT_UX_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_UX_PREFS;
  }
}

export function saveUxPrefs(prefs: VeloxUxPrefs): void {
  try {
    localStorage.setItem(UX_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota
  }
}

export function triggerHapticTick(kind: "light" | "snap" | "cut" = "light"): void {
  try {
    const prefs = loadUxPrefs();
    if (!prefs.hapticsEnabled) return;
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "cut" ? [14, 24, 18] : kind === "snap" ? 10 : 6);
    }
  } catch {
    // ignore in desktop browsers
  }
}
