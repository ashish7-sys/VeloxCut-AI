# VeloxCut AI v3 — Complete Master Build & Upgrade Prompt for Google AI Studio
*(100% CapCut Mobile Mechanics • Neon-Edge Gradient UI • Separate AI Edit + "Add it to Timeline" • Firebase + Backblaze B2 + Supabase)*

> **Instructions for Google AI Studio:** Upgrade the existing **VeloxCut AI** repository (`ashish7-sys/VeloxCut-AI`) using the accompanying **`VELOXCUT_AI_V2_CODE_PACK.zip`** reference modules. Keep existing Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and GitHub Actions (`GITHUB_DISPATCH_REPO`, `GITHUB_DISPATCH_TOKEN`, `GITHUB_DISPATCH_WORKFLOW`) integrations intact, and use the newly configured **Backblaze B2 Private S3 Bucket** (`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`). **Do NOT leave placeholders, stubs, or dead buttons — every single button, slider, bottom sheet, and toolbar action must be genuinely wired to live editor state.**

---

## 1. Visual Design System — Dark Obsidian + Neon-Edge Gradient Buttons

Build an ultra-clean, lag-free, mobile-first dark UI (optimized for 32-bit Android browsers — no heavy blur loops or unnecessary DOM bloat):
- **Surfaces:** Canvas background `#06080D`, primary panel `#0C101A`, elevated sheet `#111726`, hairline divider `rgba(148,163,184,0.14)`.
- **Mandatory Neon-Edge + Subtle Gradient Buttons:** EVERY interactive button, pill, card, and toolbar action MUST have:
  1. A crisp **1px glowing neon-light edge border** (semantic color: Cyan `#22D3EE` for primary/edit, Indigo/Violet `#818CF8`→`#C084FC` for AI features, Emerald `#34D399` for Audio/Verified, Amber `#FBBF24` for Keyframes/Graphs, Rose `#FB7185` for Delete/Reset).
  2. A **subtle vertical/diagonal dark-to-tinted gradient fill** inside the button (`linear-gradient(145deg, rgba(color,0.20), rgba(15,23,42,0.92))`).
  3. Smooth active press feedback (`transform: scale(0.96)`) and subtle outer glow (`box-shadow: 0 0 12px rgba(color,0.28)`).
  *(Use the exact CSS classes from `engine/neonTheme.css` in the attached code pack.)*

---

## 2. Cleanup Legacy Third-Party Export Compilers

1. **COMPLETELY REMOVE** all Alight Motion (`.xml`), CapCut Desktop (`draft_content.json`, `draft_meta_info.json`, `.zip`), and Adobe After Effects (`.jsx`) compilers, export cards, and "Output Targets" checkboxes from frontend and backend.
2. **Single Native Output:** Render final **1080p 60fps Pro `.mp4`** (`9:16`, `16:9`, `1:1`, `4:5`) via our Native VeloxCut Pro Engine (Remotion v4 + Custom GLSL Shaders + `gl-transitions` + FFmpeg + Blender 4.4/5.x `bpy`).

---

## 3. Home Screen (NO Templates Button!)

Design a clean, uncongested Home Screen with:
- **Top Bar:** VeloxCut AI brand logo, BYOK Verified Key badge (neon green dot), and User Profile / Auth avatar.
- **Primary Action Grid (ONLY these 2 main cards + Recent Projects):**
  1. **`+ New Project`** (Cyan neon edge + gradient): Opens media picker (up to 20 mixed files) and enters the **100% CapCut-Style Manual Pro Editor**.
  2. **`✨ AI Edit`** (Indigo/Violet neon edge + gradient): Opens the dedicated, separate **Autonomous AI Editing Agency** screen.
- **STRICTLY DO NOT include any `Templates` button or tab anywhere on the Home Screen.**
- **Recent Projects List:** Cards showing thumbnail, aspect ratio badge, duration, resolution, `Open in Editor`, `Download MP4`, and `Delete`.

---

## 4. Separate `AI Edit` Feature + `"Add it to Timeline"` Handoff

Keep `AI Edit` as a **dedicated separate workflow** (accessible from the Home Screen `AI Edit` button):
1. **Upload up to 20 Files** (videos, photos, audio/music) + **1 optional Reference Video** slot. Preserve original bitrate/resolution.
2. **Max Time Budget Slider (`10m` – `6h`):** Clearly labeled **"Max Cap (Finishes Faster Whenever Ready)"** — never wait artificially.
3. **Upfront Pre-Flight Asset Inspector Popup** (runs *before* render dispatch, never mid-render):
   - Audits all uploaded clips, audio, prompt, and Reference Video.
   - Lists any missing assets as neon-edged cards with per-item **`+ Upload`** button and **`Use Built-in / Skip`** toggle.
   - Includes **`Ask AI`** button inside the popup to explain where to get a missing clip/sound or generate a 1-tap copyable Gemini/YouTube prompt (*clearly noting VeloxCut skips live web search during editing to stay fast and free*).
4. **Human Editing Agency Pipeline (2 Leaders + 2 Strict "Gaon Ki Aunty" Reviewers):**
   - **Strict Rule:** NO AI video generation; minimal/zero web search; all active free-tier BYOK models run in parallel.
   - **Leader 1 (Creative Director):** Narrative pacing, 3s hook, beat structure, and **Reference Video Vibe Matching** (captures rhythm/energy/color mood WITHOUT cloning reference clips 1:1).
   - **Leader 2 (Technical VFX & Audio Lead):** Builds the canonical `UniversalEditBlueprint` timeline with cuts, `gl-transitions`, GLSL shaders, velocity curves, keyframes, graphs, Blender 3D titles, `.cube` LUTs, and sidechain audio ducking.
   - **Reviewer 1 & Reviewer 2 (Strict QA):** Inspect at **3 live checkpoints** — (1) Pre-Render Blueprint, (2) Mid-Render **480p Proxy Preview Gate**, (3) Post-Render Final Vision QA. Never rubber-stamp mediocre edits as "1st class"; catch every real defect and send concrete fix tickets. Once genuinely sharp, approve immediately without fake nitpicks.
5. **Completed AI Edit Output Screen:**
   - Displays the rendered **1080p 60fps MP4** player.
   - **Action Buttons Side-by-Side:**
     - **`Download HD MP4`**
     - **`➕ Add it to Timeline`** *(MANDATORY)*: Clicking this creates/opens a real editable project in the **CapCut-Style Manual Editor** with **EVERY SINGLE clip, cut, speed ramp, transition diamond, GLSL shader effect, multi-parameter value, keyframe, cubic-bezier graph, LUT/color adjust, 2D/3D text, and SFX audio bar** placed accurately on the live editable timeline — so the user can manually tweak anything!
   - **Post-Edit User Review Card** below the video (1–5 stars, feedback chips, comment) → distills lessons into Firestore `ai_learning_memory/{uid}/lessons` and injects them into future agency runs.

---

## 5. True 100% CapCut Mobile Editor Mechanics (Manual Mode)

Implement the **exact ergonomic behavior** of CapCut Mobile (zero shortcuts — follow `components/EditorShell.tsx` in the attached code pack):

### A. Fixed Center Playhead (`50%`) + Touch-Scrollable Multi-Track Timeline
- The white vertical **Playhead line stays permanently locked at horizontal center (`left: 50%`)**.
- The user **scrolls/drags the entire timeline strip left & right** beneath the center playhead (using pointer/touch drag with smooth inertia and pinch/zoom scale buttons).
- Current timecode always equals the exact scroll offset (`time = scrollLeft / pixelsPerSecond`).
- **Multi-Scene Playback:** As the timeline scrolls or plays across clip boundaries, the preview stage MUST switch cleanly between each clip's real media/frame and smoothly render live GLSL transitions at every cut boundary.

### B. Clip Selection with Trim Handles `[ | ]` & Transition Diamonds `◆`
- Tapping any clip on the timeline highlights it with a glowing neon border and **draggable left/right `[ | ]` trim handles**.
- Between every two adjacent video clips sits a tappable **Transition Diamond (`◆`)** icon. Tapping it opens the Transitions slide-up bottom sheet directly for that exact cut.
- Long-press or drag to reorder clips.
- Below the video track sit aligned, scrollable, selectable/resizable tracks for:
  - **Overlay / PIP Track** (blend modes, masks, chroma key)
  - **Audio & Beat Track** (waveform + beat dots + SFX bars)
  - **Text / 3D Track** (draggable caption/title bars)
  - **Effects & Adjustment Layer Track** (draggable, trimmable FX spans showing exact duration)

### C. Contextual Bottom Toolbar with `‹` Back Arrow (NO Random Modal Swaps!)
- **Root Toolbar (scrollable neon-edged gradient icons):**
  `Edit` • `Audio` • `Text` • `Overlay` • `Effects` • `Transitions` • `Filters / LUT` • `Adjust` • `Ratio` • `Canvas` • `Freeze / Reverse`
- **Sub-Toolbar Navigation (Exact CapCut Behavior):**
  When a clip is selected or the user taps `Edit`, `Audio`, `Text`, or `Overlay`, **the bottom toolbar slides horizontally into its Contextual Sub-Toolbar** with a pinned **`‹` Back Arrow on the far left** to return:
  - **Inside `Edit`:** `Split` • `Speed (Normal + Curve)` • `Animation (In/Out/Combo)` • `Delete` • `Volume` • `Opacity` • `Mask` • `Blend` • `Chroma Key` • `Transform (Crop/Rotate/Flip)` • `Duplicate` • `Freeze` • `Reverse` • `Extract Audio` • `Replace`
  - **Inside `Audio`:** `Sounds` • `Built-in SFX Pack` • `Beat Auto-Detect` • `Fade In/Out` • `Voiceover` • `Audio Speed/Pitch`
  - **Inside `Text`:** `Add Text` • `Auto Captions` • `Blender 3D Title` • `Style/Font/Glow` • `Animation` • `Depth Mask`

### D. Slide-Up Bottom Sheets (`✕` Cancel / `✓` Apply)
- Tapping `Effects`, `Transitions`, `Filters / LUT`, `Adjust`, `Speed Curve`, `Mask`, `Chroma Key`, or `Graphs` opens a **clean slide-up Bottom Sheet** occupying only the lower ~38% of the screen so the **live video preview stays 100% visible above**.
- Every sheet has a header with **`✕` (discard changes)** on the left, sheet title/category tabs in the middle, and **`✓` (commit to timeline)** on the right.
- Category tabs sit across the top (e.g., `Popular`, `Phonk`, `Velocity`, `Glitch`, `Cinema`, `Neon`, `Retro`).
- **Per-Effect Multi-Parameter Sliders:** Selecting any effect opens its real custom controls (NOT just speed/intensity — e.g., Shake has `Frequency`, `Amp X`, `Amp Y`, `Rotation`, `Blur`; Halation has `Threshold`, `Glow Radius`, `Warmth`, `Flare`, `Grain`; Glitch has `RGB Split`, `Slice Density`, `Tear Offset`, `Scanlines`).

### E. Full Offline Keyframe (`◇+`) + Graph Engine (Zero AI Needed)
- Beside Undo/Redo in the transport bar sits the **`◇+` Keyframe button**.
- Supports keyframing **every animatable property** (`Scale`, `Position X/Y`, `Rotation`, `Opacity`, `Volume`, `Mask feather/pos`, `Exposure/Contrast`, and **every Effect slider**).
- When the center playhead sits **between two keyframes (`◇` ... `◇`)**, the **`Graphs`** button illuminates in neon amber. Tapping it opens the **Visual Cubic-Bezier Graph Sheet** with live draggable handles + presets (`Linear`, `Ease In`, `Ease Out`, `Ease In-Out`, `Out-Expo`, `Beat Bounce`, `Spring`, `Hero Snap`).

### F. Pinned First Rectangular Card: `✨ Let AI Suggest`
- Inside **Effects**, **Transitions**, **Keyframe Graphs**, **Filters/LUT**, and **Color Adjust** bottom sheets, the **very first pinned rectangular card** in the horizontal strip is **`✨ Let AI Suggest`** (with glowing cyan/indigo neon edge + `PIN` badge).
- Tapping it sends the current timeline context (beat markers, clip count, brightness/mood, existing FX) to the user's BYOK AI model and displays a **priority-ranked list (`#1 Best Fit`, `#2`, `#3`)** with 1-line reasons.
- **STRICT RULE:** `Let AI Suggest` NEVER auto-applies changes silently — the user taps whichever suggestion they like!

### G. Floating Circular `✨ AI` Orb + `Undo AI Edit` / `Redo AI Edit`
- Inside the Manual Editor preview stage sits a glowing **circular floating `✨ AI` button**.
- Tapping it opens an **AI Timeline Enhancer Popup**:
  1. Sends a snapshot of the user's current timeline to the AI.
  2. AI upgrades pacing, beat-synced effects, transitions, graphs, color grade, and SFX.
  3. User toggles **`Your Edit`** vs **`AI Pro Upgrade`** live in the preview.
  4. User taps **`Set in Timeline ✓`** to commit ALL AI changes to the real editable timeline in one step (or `Cancel` to discard).
- **Dynamic `Undo AI Edit` / `Redo AI Edit`:** The moment `Set in Timeline ✓` is tapped, a dedicated glowing indigo button appears **right beside Undo/Redo** labeled **`↶ Undo AI Edit`**. Tapping it restores the exact pre-AI timeline snapshot and flips the button label to **`↷ Redo AI Edit`**!

---

## 6. Native WebGL Shader, Audio & Math Engine (`engine/`)

Use the complete production modules in the attached code pack:
- `types/blueprint.ts` — Canonical `UniversalEditBlueprint` v3.0
- `engine/keyframeEngine.ts` — Pure math Cubic-Bezier + speed curve + property evaluator (100% offline, frame-rate independent using seconds `u_time = frame / fps`, aspect-ratio safe via `u_res`)
- `engine/shaders.ts` — Real-time WebGL GLSL shaders: Velocity Impact, Cyber RGB Glitch Tear, Bass Shockwave Ripple, 35mm Halation & Anamorphic Flare, Neon Liquid Warp Prism, Chroma Key, Split/Circle/Rect/Star Masking, and 10-point Color Adjust
- `gl-transitions` npm package (curated Top 50 Pro transitions) + custom GLSL transitions
- 15+ procedural `.cube` LUT files + Python `numpy`/`scipy` synthesized SFX Starter Pack (808 drops, bass impacts, risers, reverse swells, whooshes, glitch ticks)
- Export settings: H.264 `CRF 16–18`, `yuv420p`, `+faststart`, `320kbps AAC`, `-14 LUFS`.

---

## 7. Firebase Auth/Firestore + Backblaze B2 Private S3 + Strict BYOK

1. **Firebase (Free Spark Plan — provision & wire automatically):**
   - Auth: **Google Sign-In** (`signInWithPopup` + mobile `signInWithRedirect` fallback + `auth/unauthorized-domain` helper card showing exact `window.location.hostname` with 1-tap Copy) + **Email/Password Sign-Up/In** + **Forgot Password**.
   - Firestore: Use user-scoped collections & rules from `firebase/firestore.rules` (`users`, `projects`, `preflight_checks`, `qa_logs`, `user_reviews`, `ai_learning_memory`, `effects_catalog`).
2. **Backblaze B2 Private S3 Storage (`engine/s3Storage.ts`):**
   - Read `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
   - Extract region dynamically from `S3_ENDPOINT` (`us-east-005`), use `forcePathStyle: true`.
   - Because `veloxcut-media` is **Private**, generate short-lived **Presigned URLs** for every upload (`PUT`) and playback/download (`GET`). Never expose raw unsigned URLs.
   - Auto-cleanup raw uploaded clips 48 hours after final render completion.
3. **Strict 100% BYOK + StudyQuiz AI-Style Animated Key Verification:**
   - **ZERO developer key fallback** — never use `process.env.GEMINI_API_KEY` for user requests.
   - Mandatory setup modal if no verified user key is saved.
   - Multi-stage animated verification: (1) Format scan ring → (2) Live Gemini API handshake → (3) Emerald checkmark pulse on success / crimson shake with clear error on failure.
   - Route across all available free-tier models in parallel (zero idle models).

---

## Verification Checklist
- [ ] Every button has a glowing neon edge border + subtle gradient fill.
- [ ] Home screen has NO `Templates` button — only `+ New Project` and `✨ AI Edit` + Recent Projects.
- [ ] Separate `AI Edit` screen outputs HD MP4 **AND** has a working **`➕ Add it to Timeline`** button that loads every AI-placed clip/FX/transition/keyframe/SFX into the live editable Manual Editor.
- [ ] Manual Editor has fixed center (`50%`) playhead + touch-scrolling multi-track timeline + `[ | ]` trim handles + `◆` transition diamonds + `‹` contextual sub-toolbars + `✕`/`✓` slide-up bottom sheets.
- [ ] Per-effect multi-parameter sliders, offline Keyframe (`◇+`) + Cubic-Bezier Graphs, Masks, Blend Modes, Chroma Key, Speed Curves, Freeze, Reverse, Adjustment Layers all work.
- [ ] Pinned `✨ Let AI Suggest` card sits first in Effects, Transitions, Graphs, Filters & Adjust (never auto-applies).
- [ ] Floating circular `✨ AI` orb opens live Before/After popup → `Set in Timeline ✓` → toggles `Undo AI Edit` / `Redo AI Edit`.
- [ ] Firebase Auth + Firestore rules + Backblaze B2 Private S3 presigned URLs + strict animated BYOK all wired cleanly.
