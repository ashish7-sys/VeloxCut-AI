# VeloxCut AI — C++ Engine Architecture & Custom Feature Placement Guide (For AI Studio)

> **Important Note for AI Studio:**
> VeloxCut AI runs inside a **Web/Vite (React + TypeScript + WebGL2)** preview environment. Browsers cannot execute raw `.cpp` files directly.
> Therefore, follow the **Hybrid C++ + WebGL2/TS Architecture** below:
> 1. Keep the **C++ Core Engine** inside `cpp-engine/` (ready for **WebAssembly / Emscripten** or **Android NDK / Codemagic** builds).
> 2. Keep the **WebGL2 + TypeScript runtime** active inside `src/engine/` so the AI Studio live preview stays 100% functional at 60fps with zero build errors.
> 3. **NEVER delete or break** VeloxCut AI's existing custom features while upgrading the UI to CapCut parity. Place every custom feature in its exact slot defined in Section 2.

---

## 1. C++ Core Engine Strategy (`cpp-engine/`)

When asked to add or maintain C++ logic for VeloxCut AI, structure it cleanly without breaking Vite:

```text
cpp-engine/
├── CMakeLists.txt           # Build config for Emscripten (WASM) & Android NDK
├── include/
│   ├── keyframe_math.hpp    # Cubic-Bezier & Speed Curve (Montage, Hero, Bullet) evaluator
│   ├── color_pipeline.hpp   # 3D LUT + Brightness/Contrast/Saturation/HSL math
│   └── chroma_key.hpp       # YCbCr Chroma Key + green spill suppression
└── src/
    └── velox_wasm_bridge.cpp # Embind / C-API exports callable from TypeScript
```

### Rules for AI Studio regarding C++:
- **Do NOT** import `.cpp` files directly into `.tsx` or `.ts` files (Vite will fail to compile).
- **Bridge Pattern:** Write a clean TypeScript wrapper (`src/engine/wasmBridge.ts`) that loads `velox_engine.wasm` if present in `public/wasm/`, and **automatically falls back** to `src/engine/capcutWebGLRenderer.ts` and `src/engine/capcutKeyframeEngine.ts` when running in AI Studio Preview.
- **GPU Performance:** Keep real-time video effects (Zoom Blur, Shake, Glitch, Shockwave, Chroma Key, Color Grading) in **WebGL2 GLSL Shaders** — GLSL runs directly on the GPU at native C++-level 60fps speed.

---

## 2. Exact Placement Map: VeloxCut AI Custom Features inside CapCut UI

Every custom feature already built in VeloxCut AI MUST be preserved and placed in the exact CapCut-style slot below:

| VeloxCut AI Custom Feature | Existing Files to Preserve | Exact Placement in CapCut UI |
| :--- | :--- | :--- |
| **1. Launch Intro Splash (V-Slice 100% Animation)** | `src/components/LaunchIntroSplash.tsx` | Runs **once on cold app start** (before Auth/Home). Skip on Google Auth redirect return. |
| **2. Firebase Auth (Email + Google Login)** | `src/components/AuthScreen.tsx`, `src/context/AuthContext.tsx`, `src/lib/firebase.ts` | Gate before Home Screen (or accessible via Profile icon on Top-Left of `HomeScreen`). |
| **3. BYOK Vault (Gemini API Key Manager)** | `src/components/ByokVaultModal.tsx`, `src/auth/byokVerification.ts` | Inside **Settings Modal** + a quick **Key icon** in the Top-Right header of `HomeScreen`. |
| **4. AI Edit / Multi-Agent Auto-Editor** | `src/components/AiEditScreen.tsx`, `server/agencyOrchestrator.ts` | In `HomeScreen` **Quick Utility Row** (first pill: `AI Edit / AutoCut`) — opens full AI Edit flow. |
| **5. AI Polish & "Let AI Suggest" Effects** | `src/components/editor/AiPolishModal.tsx` | 1) Quick button in Editor Top Bar (next to Resolution dropdown).<br>2) First pinned card (`Let AI Suggest`) inside the **4-Column Effects Grid** (`CapCutBottomSheets.tsx`). |
| **6. Pro Color Grading & Custom LUTs** | `worker/lut_generator.py`, `src/engine/shaders.ts`, `CapCutBottomSheets.tsx` | Under Editor Bottom Toolbar → **`Adjust`** (Single Horizontal Row with floating slider + a `Custom LUTs` tab inside `Adjust`). |
| **7. Auto Beat Sync & SFX Synth** | `worker/beat_analyzer.py`, `src/lib/sfxPreview.ts` | Under Editor Bottom Toolbar → **`Audio`** → `Beats` (renders yellow beat dots on the audio track in `TimelinePanel`). |
| **8. Export MP4 / Cloud Render / Preflight** | `src/components/PreflightModal.tsx`, `src/components/PostEditReviewCard.tsx`, `server.ts` | Triggered by the **Top-Right `Export ↑` button** in `CapCutEditorShell.tsx` (after user picks Resolution `720p–4K` & `30/60fps` from the CapCut dropdown). |
| **9. Settings, Permissions & Live Asset Sync** | `src/components/SettingsModal.tsx`, `src/components/PermissionsSetupModal.tsx`, `src/sync/liveAssetSync.ts` | Top-Right **Gear / Settings** button on `HomeScreen`. |

---

## 3. UI Layout Checklist (Do Not Violate)

1. **Multi-Row Grids (Vertical Scroll):**
   - `Media Picker` (New Project): **3-column grid** with numbered selection badges (`1, 2, 3`).
   - `Video Effects` & `Transitions`: **4-column grid** with **Live Animated Canvas Previews** (NO static text-only cards) + offline `↓` download badge.
2. **Single Horizontal Rows:**
   - `HomeScreen` Quick Utility Row (`AI Edit`, `Color Grade`, `Beat Sync`, `Chroma Key`, `AI Polish`).
   - `Editor` Context-Aware Bottom Toolbar (switches automatically between *No Clip Selected* and *Clip Selected*).
   - `Adjust / Color Grading` & `Filters` (single horizontal row + floating slider so 70% of the video preview stays visible).
3. **100% Free & Offline-First:**
   - Zero "Pro" badges, zero paywalls.
   - Cache downloaded effects in IndexedDB (`src/engine/offlineEffectStore.ts`) so they apply with 0ms latency offline.

---

## 4. Prompt to Paste Directly into AI Studio

```text
Read AI_STUDIO_MASTER_SETUP_AND_WHY.md and AI_STUDIO_CPP_AND_FEATURE_PLACEMENT_GUIDE.md completely before editing any file.

Your goal:
1. Upgrade the UI of VeloxCut AI to 100% CapCut Mobile parity (HomeScreen with giant "+ New project" button & 3-column numbered Media Picker, Fixed-center white playhead Timeline, Context-aware Bottom Toolbar, 4-column Effects/Transitions Grid with Live Animated Canvas Previews, and Single-row Adjust/Color Grading with floating slider).
2. Create the `cpp-engine/` folder with the C++ core math/shader-bridge files ready for WASM/Android NDK, while keeping `src/engine/capcutWebGLRenderer.ts` and `src/engine/capcutKeyframeEngine.ts` active as the live 60fps browser runtime so AI Studio preview works without any build errors.
3. Preserve ALL existing VeloxCut AI custom features (LaunchIntroSplash, Firebase Auth, BYOK Vault, AI Edit, AI Polish, Custom LUTs/Color Grading, Beat Sync/SFX, Preflight & Export MP4) and place each one in its exact UI slot listed in Section 2 of AI_STUDIO_CPP_AND_FEATURE_PLACEMENT_GUIDE.md.
4. Keep everything 100% free (no Pro locks) and offline-capable via IndexedDB.
```
