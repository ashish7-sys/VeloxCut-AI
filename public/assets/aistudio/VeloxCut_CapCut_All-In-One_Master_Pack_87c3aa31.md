# VELOXCUT AI — 100% CAPCUT MOBILE ALL-IN-ONE MASTER PACK

---

## MASTER PROMPT (FOR AI STUDIO — READ & EXECUTE EVERYTHING BELOW)

Read this entire file carefully before editing any code. Do NOT blindly overwrite existing VeloxCut AI features. Instead, merge and upgrade the app to 100% CapCut Mobile parity (100% Free, Zero Pro Locks, Offline-First, 60fps WebGL2) using the exact paths and code provided below:

1. **Fix Home UI (`src/components/HomeScreen.tsx`) to Exact CapCut Mobile Layout:**
   - **REMOVE** the giant full-width vertical project cards and the extra `Edit` / `Open in Editor` / download / delete buttons below each card.
   - **REPLACE** them with CapCut's **compact horizontal list rows**:
     - Left: `64x64px` rounded square thumbnail (with a clean fallback gradient/icon if thumbnail fails to load — zero broken image icons or overlapping resolution text).
     - Middle: Project title (`14px` bold), updated date (`12px` muted), and duration + size + aspect ratio (`11px` muted).
     - Right: Single 3-dot (`⋯`) menu button for Rename / Duplicate / Export / Delete.
     - Tapping the row itself opens the project directly in the editor.
   - Keep the giant `+ New project` button (`h-24` to `h-28`) and the 3-column numbered Media Picker (`1`, `2`, `3` badges).
   - Keep the top header (`VELOX CUT AI`, BYOK key status, Settings) and single-row Quick Utility bar (`AI Edit`, `Color Grade`, `Beat Sync`, `Chroma Key`, `AI Polish`).

2. **Strict CapCut Grid vs Single-Row Layout Rules:**
   - **Multi-Row Vertical Grids:** Media Picker (`3-column`), Video Effects (`4-column` with **Live Animated Canvas Preview Thumbnails** — NO static text-only cards), Transitions (`4-column`).
   - **Single Horizontal Rows:** Main Bottom Toolbar (context-aware: switches between No Clip Selected vs Clip Selected), Adjust / Color Grading (with floating intensity slider so 70% of video preview stays visible), Filters, Quick Utility Row.

3. **Hybrid C++ + WebGL2/TypeScript Architecture (Zero Vite Build Errors):**
   - Keep real-time 60fps rendering in **WebGL2 GLSL Shaders** (`src/engine/capcutWebGLRenderer.ts`) and **TypeScript Keyframe Engine** (`src/engine/capcutKeyframeEngine.ts`) so AI Studio live preview runs with zero errors.
   - Keep `cpp-engine/` scaffolding ready for WASM / Android NDK builds, and **NEVER** directly import `.cpp` files into `.tsx`/`.ts` files.
   - Cache downloaded effects locally in **IndexedDB** (`src/engine/offlineEffectStore.ts`) so they apply with 0ms latency completely offline.

4. **Preserve ALL Existing VeloxCut AI Custom Features in Their Exact Slots:**
   - **Launch Intro Splash (`LaunchIntroSplash.tsx`):** Cold app start only (skip on Google Auth redirect return).
   - **Firebase Auth (`AuthScreen.tsx`, `AuthContext.tsx`):** Gate before Home or Profile icon top-left.
   - **BYOK Vault (`ByokVaultModal.tsx`):** Settings Modal + Key icon in Home top-right header.
   - **AI Edit (`AiEditScreen.tsx`):** First pill (`AI Edit`) in Home Quick Utility Row.
   - **AI Polish & Let AI Suggest (`AiPolishModal.tsx`):** Editor Top Bar button + first pinned card in the 4-column Effects Grid.
   - **Pro Color Grading & Custom LUTs:** Under Editor Bottom Toolbar → `Adjust` (single horizontal row + floating slider + `Custom LUTs` tab).
   - **Auto Beat Sync & SFX:** Under Editor Bottom Toolbar → `Audio` → `Beats` (yellow beat dots on timeline).
   - **Export MP4 / Preflight (`PreflightModal.tsx`):** Triggered by Top-Right `Export ↑` button after picking Resolution (`720p–4K`) & FPS (`30/60`) from the CapCut dropdown.

---

## Path - `src/types/capcutEditor.ts`

```ts
export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type EasingType = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'montage' | 'hero' | 'bullet';

export interface Keyframe {
  id: string;
  timeMs: number; // relative to clip start
  x: number;      // -1 to 1 normalized offset
  y: number;      // -1 to 1 normalized offset
  scale: number;  // 1.0 = 100%
  rotation: number; // degrees
  opacity: number;  // 0 to 1
  easing: EasingType;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  keyColor: [number, number, number]; // Normalized RGB [0..1] e.g. [0, 1, 0] for green
  intensity: number; // 0 to 1
  shadow: number;    // 0 to 1 (edge softness / spill suppression)
}

export interface BlurConfig {
  type: 'none' | 'gaussian' | 'zoom' | 'motion';
  strength: number; // 0 to 1
  angle: number;    // degrees (for motion blur)
}

export interface ColorGradingConfig {
  brightness: number; // -1 to 1
  contrast: number;   // -1 to 1
  saturation: number; // -1 to 1
  exposure: number;   // -1 to 1
  sharpen: number;    // 0 to 1
  vignette: number;   // 0 to 1
  grain: number;      // 0 to 1
  temperature: number;// -1 to 1
  lutId?: string;     // Custom VeloxCut LUT
}

export interface EffectParams {
  intensity: number;
  speed: number;
  zoomBlur: number;
  shakeFreq: number;
  rgbSplit: number;
  flashPunch: number;
}

export interface EffectItem {
  id: string;
  name: string;
  category: 'Trending' | 'Velocity' | 'Glitch' | 'Phonk' | 'Cinema' | 'Blur';
  shaderId: number;
  defaultParams: EffectParams;
  isDownloaded: boolean; // True when cached in IndexedDB for offline use
  sizeKb: number;
}

export interface TransitionItem {
  id: string;
  name: string;
  category: 'Basic' | 'Camera' | 'Glitch' | 'Light';
  durationMs: number;
  shaderId: number;
  isDownloaded: boolean;
}

export interface TimelineClip {
  id: string;
  name: string;
  type: 'video' | 'image';
  src: string;
  thumbnailUrl?: string;
  startMs: number;
  durationMs: number;
  trimStartMs: number;
  trimEndMs: number;
  muted: boolean;
  volume: number; // 0 to 2
  speed: number;  // 0.1 to 10
  keyframes: Keyframe[];
  activeEffectId: string | null;
  effectParams: EffectParams;
  transitionOutId: string | null;
  chromaKey: ChromaKeyConfig;
  blur: BlurConfig;
  colorGrading: ColorGradingConfig;
}

export interface AudioTrack {
  id: string;
  name: string;
  src: string;
  startMs: number;
  durationMs: number;
  volume: number;
  beatMarkersMs: number[]; // Yellow CapCut beat dots
}

export type ActiveSheetType =
  | 'none'
  | 'effects'
  | 'transitions'
  | 'filters'
  | 'adjust'
  | 'chromaKey'
  | 'blur'
  | 'speed'
  | 'ratio'
  | 'audio';

export interface ProjectSummary {
  id: string;
  name: string;
  thumbnailUrl: string;
  durationMs: number;
  sizeMb: number;
  updatedAt: string;
  aspectRatio: AspectRatio;
}
```

---

## Path - `src/engine/offlineEffectStore.ts`

```ts
import { EffectItem } from '../types/capcutEditor';

const DB_NAME = 'VeloxCutOfflineEffectsDB';
const STORE_NAME = 'effects_cache';
const DB_VERSION = 1;

export const BUILTIN_EFFECTS_CATALOG: EffectItem[] = [
  {
    id: 'fx_velocity_impact',
    name: 'Velocity Impact',
    category: 'Velocity',
    shaderId: 1,
    defaultParams: { intensity: 0.75, speed: 0.8, zoomBlur: 0.72, shakeFreq: 0.65, rgbSplit: 0.4, flashPunch: 0.46 },
    isDownloaded: true,
    sizeKb: 18,
  },
  {
    id: 'fx_cyber_glitch',
    name: 'Cyber Glitch',
    category: 'Glitch',
    shaderId: 2,
    defaultParams: { intensity: 0.8, speed: 0.9, zoomBlur: 0.1, shakeFreq: 0.5, rgbSplit: 0.85, flashPunch: 0.2 },
    isDownloaded: true,
    sizeKb: 22,
  },
  {
    id: 'fx_bass_shockwave',
    name: 'Bass Shockwave',
    category: 'Phonk',
    shaderId: 3,
    defaultParams: { intensity: 0.85, speed: 0.7, zoomBlur: 0.6, shakeFreq: 0.8, rgbSplit: 0.55, flashPunch: 0.6 },
    isDownloaded: true,
    sizeKb: 24,
  },
  {
    id: 'fx_35mm_halation',
    name: '35mm Halation',
    category: 'Cinema',
    shaderId: 4,
    defaultParams: { intensity: 0.65, speed: 0.3, zoomBlur: 0.15, shakeFreq: 0.05, rgbSplit: 0.25, flashPunch: 0.1 },
    isDownloaded: false,
    sizeKb: 31,
  },
  {
    id: 'fx_camera_shake',
    name: 'Handheld Shake',
    category: 'Trending',
    shaderId: 5,
    defaultParams: { intensity: 0.6, speed: 0.75, zoomBlur: 0.2, shakeFreq: 0.9, rgbSplit: 0.1, flashPunch: 0.0 },
    isDownloaded: true,
    sizeKb: 14,
  },
  {
    id: 'fx_zoom_blur',
    name: 'Halo Zoom Blur',
    category: 'Blur',
    shaderId: 6,
    defaultParams: { intensity: 0.8, speed: 0.5, zoomBlur: 0.92, shakeFreq: 0.1, rgbSplit: 0.2, flashPunch: 0.15 },
    isDownloaded: false,
    sizeKb: 19,
  },
  {
    id: 'fx_chromatic_pulse',
    name: 'Chromatic Pulse',
    category: 'Phonk',
    shaderId: 7,
    defaultParams: { intensity: 0.78, speed: 0.85, zoomBlur: 0.3, shakeFreq: 0.4, rgbSplit: 0.95, flashPunch: 0.35 },
    isDownloaded: false,
    sizeKb: 20,
  },
  {
    id: 'fx_flash_strobe',
    name: 'Beat Flash',
    category: 'Trending',
    shaderId: 8,
    defaultParams: { intensity: 0.7, speed: 1.0, zoomBlur: 0.25, shakeFreq: 0.3, rgbSplit: 0.15, flashPunch: 0.9 },
    isDownloaded: true,
    sizeKb: 12,
  },
];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function seedDefaultOfflineEffects(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  for (const fx of BUILTIN_EFFECTS_CATALOG) {
    if (fx.isDownloaded) {
      store.put(fx);
    }
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function downloadEffectForOffline(effect: EffectItem): Promise<EffectItem> {
  const db = await openDB();
  const cached: EffectItem = { ...effect, isDownloaded: true };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(cached);
    tx.oncomplete = () => resolve(cached);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineEffectIds(): Promise<Set<string>> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAllKeys();
    req.onsuccess = () => resolve(new Set(req.result as string[]));
    req.onerror = () => reject(req.error);
  });
}
```

---

## Path - `src/engine/capcutKeyframeEngine.ts`

```ts
import { EasingType, Keyframe } from '../types/capcutEditor';

export interface EvaluatedTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  hasKeyframeAtCurrentTime: boolean;
}

const DEFAULT_TRANSFORM: EvaluatedTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  hasKeyframeAtCurrentTime: false,
};

export function applyEasing(t: number, easing: EasingType): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'easeIn':
      return clamped * clamped * clamped;
    case 'easeOut':
      return 1 - Math.pow(1 - clamped, 3);
    case 'easeInOut':
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
    case 'montage':
      return 1 - Math.pow(1 - clamped, 4);
    case 'hero':
      return clamped < 0.5
        ? 8 * Math.pow(clamped, 4)
        : 1 - Math.pow(-2 * clamped + 2, 4) / 2;
    case 'bullet':
      return Math.sqrt(1 - Math.pow(clamped - 1, 2));
    case 'linear':
    default:
      return clamped;
  }
}

export function evaluateClipTransform(
  keyframes: Keyframe[],
  clipLocalTimeMs: number,
  toleranceMs = 40
): EvaluatedTransform {
  if (!keyframes || keyframes.length === 0) {
    return DEFAULT_TRANSFORM;
  }

  const sorted = [...keyframes].sort((a, b) => a.timeMs - b.timeMs);
  const exact = sorted.find((kf) => Math.abs(kf.timeMs - clipLocalTimeMs) <= toleranceMs);

  if (sorted.length === 1 || clipLocalTimeMs <= sorted[0].timeMs) {
    const first = sorted[0];
    return {
      x: first.x,
      y: first.y,
      scale: first.scale,
      rotation: first.rotation,
      opacity: first.opacity,
      hasKeyframeAtCurrentTime: Boolean(exact),
    };
  }

  const last = sorted[sorted.length - 1];
  if (clipLocalTimeMs >= last.timeMs) {
    return {
      x: last.x,
      y: last.y,
      scale: last.scale,
      rotation: last.rotation,
      opacity: last.opacity,
      hasKeyframeAtCurrentTime: Boolean(exact),
    };
  }

  let prev = sorted[0];
  let next = sorted[1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (clipLocalTimeMs >= sorted[i].timeMs && clipLocalTimeMs <= sorted[i + 1].timeMs) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(1, next.timeMs - prev.timeMs);
  const rawT = (clipLocalTimeMs - prev.timeMs) / span;
  const t = applyEasing(rawT, next.easing);
  const lerp = (a: number, b: number) => a + (b - a) * t;

  return {
    x: lerp(prev.x, next.x),
    y: lerp(prev.y, next.y),
    scale: lerp(prev.scale, next.scale),
    rotation: lerp(prev.rotation, next.rotation),
    opacity: lerp(prev.opacity, next.opacity),
    hasKeyframeAtCurrentTime: Boolean(exact),
  };
}

export function toggleKeyframeAtTime(
  keyframes: Keyframe[],
  clipLocalTimeMs: number,
  currentTransform?: Partial<EvaluatedTransform>
): Keyframe[] {
  const toleranceMs = 40;
  const existingIdx = keyframes.findIndex(
    (kf) => Math.abs(kf.timeMs - clipLocalTimeMs) <= toleranceMs
  );

  if (existingIdx !== -1) {
    return keyframes.filter((_, i) => i !== existingIdx);
  }

  const evaluated = evaluateClipTransform(keyframes, clipLocalTimeMs);
  const newKf: Keyframe = {
    id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timeMs: Math.round(clipLocalTimeMs),
    x: currentTransform?.x ?? evaluated.x,
    y: currentTransform?.y ?? evaluated.y,
    scale: currentTransform?.scale ?? evaluated.scale,
    rotation: currentTransform?.rotation ?? evaluated.rotation,
    opacity: currentTransform?.opacity ?? evaluated.opacity,
    easing: 'easeInOut',
  };

  return [...keyframes, newKf].sort((a, b) => a.timeMs - b.timeMs);
}
```

---

## Path - `src/engine/capcutWebGLRenderer.ts`

```ts
import { BlurConfig, ChromaKeyConfig, ColorGradingConfig, EffectParams } from '../types/capcutEditor';
import { EvaluatedTransform } from './capcutKeyframeEngine';

export const CAPCUT_VERTEX_SHADER = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_uv = a_texCoord;
}
`;

export const CAPCUT_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_texture;
uniform float u_time;

uniform vec2 u_offset;
uniform float u_scale;
uniform float u_rotation;
uniform float u_opacity;

uniform int u_effectId;
uniform float u_intensity;
uniform float u_zoomBlur;
uniform float u_shakeFreq;
uniform float u_rgbSplit;
uniform float u_flashPunch;

uniform int u_chromaEnabled;
uniform vec3 u_chromaColor;
uniform float u_chromaIntensity;
uniform float u_chromaShadow;

uniform int u_blurType;
uniform float u_blurStrength;

uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_vignette;

vec2 rotateUV(vec2 uv, float angleRad) {
  vec2 centered = uv - 0.5;
  float c = cos(angleRad);
  float s = sin(angleRad);
  return vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c) + 0.5;
}

vec3 rgb2ycbcr(vec3 c) {
  float y  =  0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr =  0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return vec3(y, cb, cr);
}

void main() {
  vec2 uv = (v_uv - 0.5) / max(0.05, u_scale) + 0.5 - u_offset;
  uv = rotateUV(uv, radians(u_rotation));

  if (u_effectId == 1 || u_effectId == 5) {
    float shakeAmp = 0.018 * u_intensity * u_shakeFreq;
    uv.x += sin(u_time * 42.0) * shakeAmp;
    uv.y += cos(u_time * 37.0) * shakeAmp;
  } else if (u_effectId == 2) {
    float slice = floor(uv.y * 24.0);
    float glitchShift = step(0.82, fract(sin(slice * 91.3 + floor(u_time * 18.0)) * 43758.5453));
    uv.x += (glitchShift - 0.5) * 0.08 * u_intensity;
  } else if (u_effectId == 3) {
    vec2 dir = uv - 0.5;
    float dist = length(dir);
    float wave = sin(dist * 24.0 - u_time * 12.0) * 0.02 * u_intensity;
    uv += normalize(dir + 0.0001) * wave;
  }

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec4 color = vec4(0.0);
  float totalZoomBlur = max(u_zoomBlur * 0.04 * u_intensity, (u_blurType == 2 ? u_blurStrength * 0.05 : 0.0));

  if (totalZoomBlur > 0.002) {
    vec2 dir = (uv - 0.5) * totalZoomBlur;
    for (int i = 0; i < 8; i++) {
      float f = float(i) / 7.0;
      color += texture(u_texture, uv - dir * f);
    }
    color /= 8.0;
  } else if (u_blurType == 1 && u_blurStrength > 0.01) {
    float r = u_blurStrength * 0.015;
    color += texture(u_texture, uv + vec2(-r, -r));
    color += texture(u_texture, uv + vec2( r, -r));
    color += texture(u_texture, uv + vec2(-r,  r));
    color += texture(u_texture, uv + vec2( r,  r));
    color += texture(u_texture, uv) * 2.0;
    color /= 6.0;
  } else {
    color = texture(u_texture, uv);
  }

  if (u_rgbSplit > 0.01 && u_effectId > 0) {
    float split = u_rgbSplit * 0.015 * u_intensity;
    color.r = texture(u_texture, clamp(uv + vec2(split, 0.0), 0.0, 1.0)).r;
    color.b = texture(u_texture, clamp(uv - vec2(split, 0.0), 0.0, 1.0)).b;
  }

  if (u_flashPunch > 0.01 && (u_effectId == 1 || u_effectId == 3 || u_effectId == 8)) {
    float pulse = pow(max(0.0, sin(u_time * 10.0)), 6.0);
    color.rgb += vec3(pulse * u_flashPunch * 0.65);
  }

  float alpha = color.a * u_opacity;
  if (u_chromaEnabled == 1) {
    vec3 yccPixel = rgb2ycbcr(color.rgb);
    vec3 yccKey = rgb2ycbcr(u_chromaColor);
    float dist = distance(yccPixel.yz, yccKey.yz);
    float mask = smoothstep(u_chromaIntensity * 0.45, u_chromaIntensity * 0.45 + max(0.02, u_chromaShadow * 0.25), dist);
    alpha *= mask;
  }

  color.rgb += u_brightness * 0.35;
  color.rgb = (color.rgb - 0.5) * (1.0 + u_contrast * 0.8) + 0.5;
  float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  color.rgb = mix(vec3(luma), color.rgb, 1.0 + u_saturation);

  if (u_vignette > 0.01) {
    float vDist = distance(v_uv, vec2(0.5));
    color.rgb *= smoothstep(0.85, 0.25, vDist * (0.6 + u_vignette * 0.8));
  }

  outColor = vec4(clamp(color.rgb, 0.0, 1.0), alpha);
}
`;

export interface RenderFrameState {
  timeSec: number;
  transform: EvaluatedTransform;
  effectId: number;
  effectParams: EffectParams;
  chromaKey: ChromaKeyConfig;
  blur: BlurConfig;
  colorGrading: ColorGradingConfig;
}
```

---

## Path - `src/components/capcut/CapCutHomeScreen.tsx`

```tsx
import React, { useState } from 'react';
import { ProjectSummary } from '../../types/capcutEditor';

interface MediaAsset {
  id: string;
  type: 'video' | 'photo';
  src: string;
  durationSec?: number;
}

interface CapCutHomeScreenProps {
  projects: ProjectSummary[];
  onOpenProject: (projectId: string) => void;
  onCreateProject: (selectedMedia: MediaAsset[]) => void;
  onOpenSettings: () => void;
}

export const CapCutHomeScreen: React.FC<CapCutHomeScreenProps> = ({
  projects,
  onOpenProject,
  onCreateProject,
  onOpenSettings,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState<'video' | 'photo'>('video');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const sampleGallery: MediaAsset[] = [
    { id: 'm1', type: 'video', src: '/assets/clip1.jpg', durationSec: 12 },
    { id: 'm2', type: 'video', src: '/assets/clip2.jpg', durationSec: 8 },
    { id: 'm3', type: 'photo', src: '/assets/photo1.jpg' },
    { id: 'm4', type: 'video', src: '/assets/clip3.jpg', durationSec: 15 },
    { id: 'm5', type: 'photo', src: '/assets/photo2.jpg' },
    { id: 'm6', type: 'video', src: '/assets/clip4.jpg', durationSec: 6 },
  ];

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmAdd = () => {
    const chosen = selectedIds
      .map((id) => sampleGallery.find((m) => m.id === id))
      .filter(Boolean) as MediaAsset[];
    setPickerOpen(false);
    setSelectedIds([]);
    onCreateProject(chosen);
  };

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-white flex flex-col select-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-white/5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-amber-500 to-red-500 flex items-center justify-center font-black text-xs">
            V
          </div>
          <span className="font-bold tracking-tight text-base">VELOX CUT AI</span>
        </div>
        <button
          onClick={onOpenSettings}
          className="px-3 py-1.5 rounded-full bg-white/10 text-xs font-medium hover:bg-white/15"
        >
          Settings
        </button>
      </header>

      {/* Single Horizontal Quick Utility Row */}
      <div className="flex gap-3 overflow-x-auto px-4 py-3 no-scrollbar">
        {['AI Edit', 'Color Grade', 'Beat Sync', 'Chroma Key', 'AI Polish'].map((tool) => (
          <button
            key={tool}
            onClick={() => setPickerOpen(true)}
            className="flex-shrink-0 flex flex-col items-center gap-1.5 w-16"
          >
            <div className="w-11 h-11 rounded-2xl bg-[#1C1C22] border border-white/10 flex items-center justify-center text-amber-400 text-xs font-bold">
              {tool.slice(0, 2).toUpperCase()}
            </div>
            <span className="text-[11px] text-zinc-300 truncate w-full text-center">{tool}</span>
          </button>
        ))}
      </div>

      {/* CapCut Signature "+ New project" Button */}
      <div className="px-4 py-2">
        <button
          onClick={() => setPickerOpen(true)}
          className="w-full h-24 rounded-2xl bg-gradient-to-r from-[#00C2FF] via-[#3B82F6] to-[#2563EB] flex flex-col items-center justify-center gap-1.5 shadow-lg active:scale-[0.98] transition-transform"
        >
          <div className="w-9 h-9 rounded-xl bg-black/25 flex items-center justify-center text-2xl font-bold">
            +
          </div>
          <span className="font-bold text-sm tracking-wide">New project</span>
        </button>
      </div>

      {/* Compact Horizontal CapCut Project Rows (NO Giant Cards) */}
      <div className="flex-1 px-4 pt-4 pb-8">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-white">Projects ({projects.length})</h2>
          <span className="text-xs text-zinc-400">100% Free • Offline Ready</span>
        </div>

        <div className="space-y-2.5">
          {projects.map((proj) => (
            <div
              key={proj.id}
              onClick={() => onOpenProject(proj.id)}
              className="flex items-center gap-3 p-2 rounded-xl bg-[#16161A] border border-white/5 active:bg-[#1E1E24] cursor-pointer"
            >
              <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-zinc-800 to-zinc-900 overflow-hidden flex-shrink-0 flex items-center justify-center">
                {proj.thumbnailUrl && !failedThumbs[proj.id] ? (
                  <img
                    src={proj.thumbnailUrl}
                    alt={proj.name}
                    onError={() => setFailedThumbs((p) => ({ ...p, [proj.id]: true }))}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-bold text-amber-400">VC</span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold truncate">{proj.name}</div>
                <div className="text-xs text-zinc-400 mt-0.5">{proj.updatedAt}</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {Math.round(proj.durationMs / 1000)}s • {proj.sizeMb}MB • {proj.aspectRatio}
                </div>
              </div>
              <button
                onClick={(e) => e.stopPropagation()}
                className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:bg-white/10"
              >
                ⋯
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 3-Column Multi-Row Media Picker with Numbered Badges */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 bg-[#0D0D0F] flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <button onClick={() => setPickerOpen(false)} className="text-xl text-zinc-300">
              ×
            </button>
            <div className="flex gap-6 text-sm font-semibold">
              <button
                onClick={() => setMediaTab('video')}
                className={mediaTab === 'video' ? 'text-white border-b-2 border-white pb-1' : 'text-zinc-500'}
              >
                Videos
              </button>
              <button
                onClick={() => setMediaTab('photo')}
                className={mediaTab === 'photo' ? 'text-white border-b-2 border-white pb-1' : 'text-zinc-500'}
              >
                Photos
              </button>
            </div>
            <div className="w-5" />
          </div>

          <div className="flex-1 overflow-y-auto p-1 grid grid-cols-3 gap-1 content-start">
            {sampleGallery
              .filter((m) => m.type === mediaTab)
              .map((asset) => {
                const orderIndex = selectedIds.indexOf(asset.id);
                const isSelected = orderIndex !== -1;
                return (
                  <div
                    key={asset.id}
                    onClick={() => toggleSelect(asset.id)}
                    className={`relative aspect-square bg-zinc-900 overflow-hidden cursor-pointer ${
                      isSelected ? 'ring-2 ring-[#00C2FF]' : ''
                    }`}
                  >
                    <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-900 flex items-center justify-center text-xs text-zinc-500">
                      {asset.id.toUpperCase()}
                    </div>
                    <div
                      className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border ${
                        isSelected
                          ? 'bg-[#00C2FF] border-[#00C2FF] text-black'
                          : 'bg-black/40 border-white/60 text-white'
                      }`}
                    >
                      {isSelected ? orderIndex + 1 : ''}
                    </div>
                    {asset.durationSec && (
                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/60 text-[10px]">
                        00:{String(asset.durationSec).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                );
              })}
          </div>

          <div className="p-3 bg-[#141418] border-t border-white/10 flex items-center justify-between gap-3">
            <div className="text-xs text-zinc-400">
              {selectedIds.length === 0
                ? 'Select clips in order'
                : `${selectedIds.length} clip(s) selected`}
            </div>
            <button
              disabled={selectedIds.length === 0}
              onClick={handleConfirmAdd}
              className="px-5 py-2.5 rounded-full bg-[#00C2FF] text-black font-bold text-sm disabled:opacity-30"
            >
              Add ({selectedIds.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
```

---

## Path - `src/components/capcut/CapCutBottomSheets.tsx`

```tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  ActiveSheetType,
  BlurConfig,
  ChromaKeyConfig,
  ColorGradingConfig,
  EffectItem,
  EffectParams,
} from '../../types/capcutEditor';

const LiveEffectThumbnail: React.FC<{ shaderId: number; active: boolean }> = ({
  shaderId,
  active,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#1e1b4b');
      grad.addColorStop(1, '#7c2d12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2, h / 2);

      if (shaderId === 1 || shaderId === 5) {
        const dx = Math.sin(t * 24) * 4;
        const dy = Math.cos(t * 20) * 4;
        const s = 1 + Math.abs(Math.sin(t * 4)) * 0.25;
        ctx.translate(dx, dy);
        ctx.scale(s, s);
      } else if (shaderId === 2 || shaderId === 7) {
        ctx.fillStyle = 'rgba(0, 255, 255, 0.45)';
        ctx.fillRect(-16 + Math.sin(t * 30) * 6, -12, 32, 24);
        ctx.fillStyle = 'rgba(255, 0, 80, 0.45)';
        ctx.fillRect(-16 - Math.sin(t * 30) * 6, -12, 32, 24);
      } else if (shaderId === 3) {
        const r = ((t * 35) % 28) + 6;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (shaderId === 8) {
        const flash = Math.pow(Math.max(0, Math.sin(t * 8)), 4);
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.65})`;
        ctx.fillRect(-w / 2, -h / 2, w, h);
      }

      ctx.strokeStyle = active ? '#00C2FF' : '#F59E0B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-12, -10);
      ctx.lineTo(0, 12);
      ctx.lineTo(12, -10);
      ctx.stroke();

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [shaderId, active]);

  return <canvas ref={canvasRef} width={72} height={72} className="w-full h-full object-cover" />;
};

interface CapCutBottomSheetsProps {
  activeSheet: ActiveSheetType;
  onClose: () => void;
  effectsCatalog: EffectItem[];
  activeEffectId: string | null;
  effectParams: EffectParams;
  onSelectEffect: (fx: EffectItem) => void;
  onUpdateEffectParams: (params: Partial<EffectParams>) => void;
  chromaKey: ChromaKeyConfig;
  onUpdateChromaKey: (cfg: Partial<ChromaKeyConfig>) => void;
  blur: BlurConfig;
  onUpdateBlur: (cfg: Partial<BlurConfig>) => void;
  colorGrading: ColorGradingConfig;
  onUpdateColorGrading: (cfg: Partial<ColorGradingConfig>) => void;
}

export const CapCutBottomSheets: React.FC<CapCutBottomSheetsProps> = ({
  activeSheet,
  onClose,
  effectsCatalog,
  activeEffectId,
  effectParams,
  onSelectEffect,
  onUpdateEffectParams,
  chromaKey,
  onUpdateChromaKey,
  blur,
  onUpdateBlur,
  colorGrading,
  onUpdateColorGrading,
}) => {
  const [effectCategory, setEffectCategory] = useState<string>('All');
  const [showEffectSliders, setShowEffectSliders] = useState(false);
  const [activeAdjustKey, setActiveAdjustKey] = useState<keyof ColorGradingConfig>('brightness');

  if (activeSheet === 'none') return null;

  const categories = ['All', 'Trending', 'Velocity', 'Glitch', 'Phonk', 'Cinema', 'Blur'];
  const filteredEffects =
    effectCategory === 'All'
      ? effectsCatalog
      : effectsCatalog.filter((e) => e.category === effectCategory);

  return (
    <div className="bg-[#121216] border-t border-white/10 text-white rounded-t-2xl flex flex-col max-h-[44vh]">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5">
        <button onClick={onClose} className="text-zinc-400 text-lg px-1">
          ×
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
          {activeSheet === 'effects' && 'Video Effects'}
          {activeSheet === 'adjust' && 'Adjust (Color Grading)'}
          {activeSheet === 'chromaKey' && 'Chroma Key'}
          {activeSheet === 'blur' && 'Blur'}
        </span>
        <button onClick={onClose} className="text-[#00C2FF] text-lg font-bold px-1">
          ✓
        </button>
      </div>

      {/* 4-COLUMN MULTI-ROW EFFECTS GRID WITH LIVE ANIMATED PREVIEWS */}
      {activeSheet === 'effects' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex gap-4 overflow-x-auto px-4 py-2 border-b border-white/5 no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setEffectCategory(cat)}
                className={`text-xs font-semibold whitespace-nowrap pb-1 ${
                  effectCategory === cat
                    ? 'text-white border-b-2 border-[#00C2FF]'
                    : 'text-zinc-500'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {!showEffectSliders ? (
            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-4 gap-2.5 content-start">
              {filteredEffects.map((fx) => {
                const isSelected = activeEffectId === fx.id;
                return (
                  <button
                    key={fx.id}
                    onClick={() => {
                      if (isSelected) {
                        setShowEffectSliders(true);
                      } else {
                        onSelectEffect(fx);
                      }
                    }}
                    className="flex flex-col items-center gap-1"
                  >
                    <div
                      className={`relative w-full aspect-square rounded-xl overflow-hidden border-2 ${
                        isSelected ? 'border-[#00C2FF]' : 'border-transparent'
                      }`}
                    >
                      <LiveEffectThumbnail shaderId={fx.shaderId} active={isSelected} />
                      {!fx.isDownloaded && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/70 text-[10px] flex items-center justify-center text-white">
                          ↓
                        </span>
                      )}
                      {isSelected && (
                        <span className="absolute inset-0 bg-black/45 flex items-center justify-center text-[10px] font-bold text-[#00C2FF]">
                          Adjust
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-zinc-300 truncate w-full text-center">
                      {fx.name}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-4 space-y-3 overflow-y-auto">
              <button
                onClick={() => setShowEffectSliders(false)}
                className="text-xs text-[#00C2FF] font-semibold mb-1"
              >
                ← Back to Effects Grid
              </button>
              {(['intensity', 'zoomBlur', 'shakeFreq', 'rgbSplit', 'flashPunch'] as const).map(
                (key) => (
                  <div key={key} className="flex items-center gap-3">
                    <span className="w-24 text-xs text-zinc-300 capitalize">{key}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={effectParams[key]}
                      onChange={(e) =>
                        onUpdateEffectParams({ [key]: parseFloat(e.target.value) })
                      }
                      className="flex-1 accent-[#00C2FF]"
                    />
                    <span className="w-9 text-right text-[11px] text-zinc-400">
                      {Math.round(effectParams[key] * 100)}
                    </span>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* SINGLE HORIZONTAL ROW ADJUST / COLOR GRADING */}
      {activeSheet === 'adjust' && (
        <div className="p-4 space-y-4">
          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-300 capitalize w-20">{activeAdjustKey}</span>
            <input
              type="range"
              min={-1}
              max={1}
              step={0.02}
              value={(colorGrading[activeAdjustKey] as number) ?? 0}
              onChange={(e) =>
                onUpdateColorGrading({ [activeAdjustKey]: parseFloat(e.target.value) })
              }
              className="flex-1 accent-[#00C2FF]"
            />
            <span className="w-10 text-right text-xs text-zinc-300">
              {Math.round(((colorGrading[activeAdjustKey] as number) ?? 0) * 100)}
            </span>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            {(
              [
                'brightness',
                'contrast',
                'saturation',
                'exposure',
                'sharpen',
                'vignette',
                'grain',
                'temperature',
              ] as const
            ).map((tool) => (
              <button
                key={tool}
                onClick={() => setActiveAdjustKey(tool)}
                className={`flex-shrink-0 px-3 py-2 rounded-xl text-xs font-medium capitalize border ${
                  activeAdjustKey === tool
                    ? 'bg-[#00C2FF]/15 border-[#00C2FF] text-[#00C2FF]'
                    : 'bg-white/5 border-white/5 text-zinc-300'
                }`}
              >
                {tool}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CHROMA KEY */}
      {activeSheet === 'chromaKey' && (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">Enable Chroma Key</span>
            <input
              type="checkbox"
              checked={chromaKey.enabled}
              onChange={(e) => onUpdateChromaKey({ enabled: e.target.checked })}
              className="accent-[#00C2FF] w-4 h-4"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-xs text-zinc-300">Intensity</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={chromaKey.intensity}
              onChange={(e) => onUpdateChromaKey({ intensity: parseFloat(e.target.value) })}
              className="flex-1 accent-[#00C2FF]"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-xs text-zinc-300">Shadow</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={chromaKey.shadow}
              onChange={(e) => onUpdateChromaKey({ shadow: parseFloat(e.target.value) })}
              className="flex-1 accent-[#00C2FF]"
            />
          </div>
        </div>
      )}

      {/* BLUR */}
      {activeSheet === 'blur' && (
        <div className="p-4 space-y-4">
          <div className="flex gap-2">
            {(['none', 'gaussian', 'zoom', 'motion'] as const).map((type) => (
              <button
                key={type}
                onClick={() => onUpdateBlur({ type })}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold capitalize ${
                  blur.type === type ? 'bg-[#00C2FF] text-black' : 'bg-white/10 text-zinc-300'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-xs text-zinc-300">Strength</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={blur.strength}
              onChange={(e) => onUpdateBlur({ strength: parseFloat(e.target.value) })}
              className="flex-1 accent-[#00C2FF]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
```

---

## Path - `src/components/capcut/CapCutEditorShell.tsx`

```tsx
import React, { useState } from 'react';
import { ActiveSheetType, EffectItem, TimelineClip } from '../../types/capcutEditor';
import { evaluateClipTransform, toggleKeyframeAtTime } from '../../engine/capcutKeyframeEngine';
import { BUILTIN_EFFECTS_CATALOG, downloadEffectForOffline } from '../../engine/offlineEffectStore';
import { CapCutBottomSheets } from './CapCutBottomSheets';

interface CapCutEditorShellProps {
  onBackHome: () => void;
  onExportMp4: (resolution: string, fps: number) => void;
}

export const CapCutEditorShell: React.FC<CapCutEditorShellProps> = ({
  onBackHome,
  onExportMp4,
}) => {
  const [resolution, setResolution] = useState<'720p' | '1080p' | '2K' | '4K'>('1080p');
  const [fps, setFps] = useState<30 | 60>(60);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadMs] = useState(1200);
  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip_1');
  const [activeSheet, setActiveSheet] = useState<ActiveSheetType>('none');
  const [effectsCatalog, setEffectsCatalog] = useState<EffectItem[]>(BUILTIN_EFFECTS_CATALOG);

  const [clips, setClips] = useState<TimelineClip[]>([
    {
      id: 'clip_1',
      name: 'Main_Clip_01',
      type: 'video',
      src: '',
      startMs: 0,
      durationMs: 6000,
      trimStartMs: 0,
      trimEndMs: 6000,
      muted: false,
      volume: 1,
      speed: 1,
      keyframes: [],
      activeEffectId: null,
      effectParams: {
        intensity: 0.75,
        speed: 0.8,
        zoomBlur: 0.5,
        shakeFreq: 0.5,
        rgbSplit: 0.3,
        flashPunch: 0.2,
      },
      transitionOutId: null,
      chromaKey: { enabled: false, keyColor: [0, 1, 0], intensity: 0.35, shadow: 0.2 },
      blur: { type: 'none', strength: 0, angle: 0 },
      colorGrading: {
        brightness: 0,
        contrast: 0,
        saturation: 0,
        exposure: 0,
        sharpen: 0,
        vignette: 0,
        grain: 0,
        temperature: 0,
      },
    },
  ]);

  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? null;
  const clipLocalTimeMs = selectedClip ? Math.max(0, playheadMs - selectedClip.startMs) : 0;
  const evaluated = selectedClip
    ? evaluateClipTransform(selectedClip.keyframes, clipLocalTimeMs)
    : null;

  const updateSelectedClip = (updater: (c: TimelineClip) => TimelineClip) => {
    if (!selectedClipId) return;
    setClips((prev) => prev.map((c) => (c.id === selectedClipId ? updater(c) : c)));
  };

  const handleSelectEffect = async (fx: EffectItem) => {
    let readyFx = fx;
    if (!fx.isDownloaded) {
      readyFx = await downloadEffectForOffline(fx);
      setEffectsCatalog((prev) => prev.map((item) => (item.id === fx.id ? readyFx : item)));
    }
    updateSelectedClip((c) => ({
      ...c,
      activeEffectId: readyFx.id,
      effectParams: { ...readyFx.defaultParams },
    }));
  };

  const handleToggleKeyframe = () => {
    if (!selectedClip) return;
    updateSelectedClip((c) => ({
      ...c,
      keyframes: toggleKeyframeAtTime(c.keyframes, clipLocalTimeMs),
    }));
  };

  const toolbarItems: { label: string; sheet?: ActiveSheetType; action?: () => void }[] =
    selectedClip
      ? [
          { label: 'Split', action: () => {} },
          { label: 'Speed', sheet: 'speed' },
          { label: 'Effects', sheet: 'effects' },
          { label: 'Adjust', sheet: 'adjust' },
          { label: 'Chroma Key', sheet: 'chromaKey' },
          { label: 'Blur', sheet: 'blur' },
          { label: 'Delete', action: () => setSelectedClipId(null) },
        ]
      : [
          { label: 'Edit', action: () => setSelectedClipId(clips[0]?.id ?? null) },
          { label: 'Audio', sheet: 'audio' },
          { label: 'Effects', sheet: 'effects' },
          { label: 'Adjust', sheet: 'adjust' },
          { label: 'Ratio', sheet: 'ratio' },
        ];

  return (
    <div className="h-screen bg-[#0B0B0D] text-white flex flex-col overflow-hidden select-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-3 py-2.5 bg-[#0B0B0D]">
        <button onClick={onBackHome} className="text-xl text-zinc-300 px-2">
          ×
        </button>

        <div className="flex items-center gap-2 relative">
          <button
            onClick={() => setExportMenuOpen((v) => !v)}
            className="px-2.5 py-1 rounded-md bg-white/10 text-xs font-semibold flex items-center gap-1"
          >
            {resolution} • {fps}fps ▾
          </button>

          <button
            onClick={() => onExportMp4(resolution, fps)}
            className="px-3.5 py-1.5 rounded-lg bg-[#00C2FF] text-black text-xs font-bold"
          >
            Export ↑
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 top-10 w-56 p-3 rounded-xl bg-[#1A1A20] border border-white/10 shadow-2xl z-40 space-y-3">
              <div>
                <div className="text-[11px] text-zinc-400 mb-1">Resolution</div>
                <div className="grid grid-cols-4 gap-1">
                  {(['720p', '1080p', '2K', '4K'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setResolution(r)}
                      className={`py-1 rounded text-[11px] font-bold ${
                        resolution === r ? 'bg-[#00C2FF] text-black' : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400 mb-1">Frame Rate</div>
                <div className="grid grid-cols-2 gap-1">
                  {([30, 60] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFps(f)}
                      className={`py-1 rounded text-[11px] font-bold ${
                        fps === f ? 'bg-[#00C2FF] text-black' : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {f} FPS
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Preview Stage */}
      <main
        onClick={() => setSelectedClipId(null)}
        className="flex-1 flex items-center justify-center bg-black relative overflow-hidden"
      >
        <div className="aspect-[9/16] h-[92%] bg-zinc-900 rounded-lg border border-white/10 flex items-center justify-center text-xs text-zinc-500">
          WebGL2 Preview Canvas ({resolution} @ {fps}fps)
        </div>
      </main>

      {/* Playbar + Diamond Keyframe Toggle */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#0B0B0D] border-t border-white/5">
        <span className="text-[11px] font-mono text-zinc-400">
          {(playheadMs / 1000).toFixed(1)}s / 06.0s
        </span>

        <button
          onClick={() => setIsPlaying((p) => !p)}
          className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center text-xs font-bold"
        >
          {isPlaying ? '❚❚' : '▶'}
        </button>

        <div className="flex items-center gap-3">
          {selectedClip && (
            <button
              onClick={handleToggleKeyframe}
              title="Toggle Keyframe"
              className={`text-lg leading-none ${
                evaluated?.hasKeyframeAtCurrentTime ? 'text-[#00C2FF]' : 'text-zinc-300'
              }`}
            >
              {evaluated?.hasKeyframeAtCurrentTime ? '◆' : '◇'}
            </button>
          )}
          <button className="text-zinc-400 text-sm">↶</button>
          <button className="text-zinc-400 text-sm">↷</button>
        </div>
      </div>

      {/* Fixed-Center White Playhead Timeline */}
      <section className="h-36 bg-[#0F0F13] relative border-t border-white/5 overflow-x-auto flex items-center">
        <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-[2px] bg-white z-20" />
        <div className="pl-[50%] pr-[50%] flex items-center gap-1">
          {clips.map((clip) => {
            const isSel = clip.id === selectedClipId;
            return (
              <div
                key={clip.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedClipId(clip.id);
                }}
                style={{ width: `${Math.max(120, clip.durationMs / 25)}px` }}
                className={`h-14 rounded-lg bg-gradient-to-r from-amber-900/60 to-red-900/60 relative flex items-center px-3 cursor-pointer ${
                  isSel ? 'ring-2 ring-white' : 'border border-white/15'
                }`}
              >
                <span className="text-[11px] font-semibold truncate">{clip.name}</span>
                {clip.keyframes.map((kf) => (
                  <span
                    key={kf.id}
                    style={{ left: `${(kf.timeMs / clip.durationMs) * 100}%` }}
                    className="absolute bottom-1 -translate-x-1/2 text-[10px] text-[#00C2FF]"
                  >
                    ◆
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Sheets */}
      {selectedClip && (
        <CapCutBottomSheets
          activeSheet={activeSheet}
          onClose={() => setActiveSheet('none')}
          effectsCatalog={effectsCatalog}
          activeEffectId={selectedClip.activeEffectId}
          effectParams={selectedClip.effectParams}
          onSelectEffect={handleSelectEffect}
          onUpdateEffectParams={(p) =>
            updateSelectedClip((c) => ({ ...c, effectParams: { ...c.effectParams, ...p } }))
          }
          chromaKey={selectedClip.chromaKey}
          onUpdateChromaKey={(cfg) =>
            updateSelectedClip((c) => ({ ...c, chromaKey: { ...c.chromaKey, ...cfg } }))
          }
          blur={selectedClip.blur}
          onUpdateBlur={(cfg) =>
            updateSelectedClip((c) => ({ ...c, blur: { ...c.blur, ...cfg } }))
          }
          colorGrading={selectedClip.colorGrading}
          onUpdateColorGrading={(cfg) =>
            updateSelectedClip((c) => ({ ...c, colorGrading: { ...c.colorGrading, ...cfg } }))
          }
        />
      )}

      {/* Context-Aware Single-Row Bottom Toolbar */}
      {activeSheet === 'none' && (
        <nav className="h-14 bg-[#0B0B0D] border-t border-white/10 flex items-center gap-5 overflow-x-auto px-4 no-scrollbar">
          {toolbarItems.map((item) => (
            <button
              key={item.label}
              onClick={() => {
                if (item.sheet) setActiveSheet(item.sheet);
                else if (item.action) item.action();
              }}
              className="flex-shrink-0 flex flex-col items-center justify-center gap-0.5 text-zinc-300 hover:text-white"
            >
              <span className="text-xs font-semibold">{item.label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
};
```