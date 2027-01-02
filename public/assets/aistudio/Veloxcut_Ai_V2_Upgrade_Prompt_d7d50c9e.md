# VeloxCut AI v2 — Master Upgrade Prompt for Google AI Studio

> **Instructions for Google AI Studio:** Upgrade the existing **VeloxCut AI** codebase in-place (`ashish7-sys/VeloxCut-AI`). Keep all existing Supabase (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and GitHub Actions (`GITHUB_DISPATCH_REPO`, `GITHUB_DISPATCH_TOKEN`, `GITHUB_DISPATCH_WORKFLOW`) integrations intact, and update the S3 storage layer for our newly configured **Backblaze B2 Private S3 Bucket** (`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`).

---

## 1. Architecture Cleanup (Remove Legacy Third-Party Compilers — Zero Lag)

To make VeloxCut AI ultra-fast and lag-free on mobile browsers (including 32-bit Android devices) and remove third-party format constraints:

1. **COMPLETELY REMOVE** all Alight Motion (`.xml`), CapCut Desktop (`draft_content.json`, `draft_meta_info.json`, `.zip`), and Adobe After Effects (`.jsx`) compilers, schema converters, export cards, and "Output Targets" checkboxes from both frontend and backend.
2. **Single Native Deliverable:** Output a crisp, ready-to-post **Native 1080p 60fps Pro `.mp4`** video (with user-selectable aspect ratios: `9:16 Reels/Shorts`, `16:9 YouTube`, `1:1 Square`) rendered via our **Native VeloxCut Pro Engine** (Remotion v4 + Custom GLSL Shaders + `gl-transitions` + FFmpeg + Blender 4.4/5.x `bpy`).
3. **Private Backblaze B2 S3 Storage Layer (10 GB Free):**
   - Configure the AWS SDK v3 S3 client using `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`, automatically extracting the region from `S3_ENDPOINT` (e.g., `us-east-005` from `https://s3.us-east-005.backblazeb2.com`) with `forcePathStyle: true`.
   - Because the Backblaze B2 bucket (`veloxcut-media`) is **Private**, NEVER construct unauthenticated public object URLs. Always generate short-lived **S3 Presigned URLs** (`getSignedUrl`) for direct browser `PUT` uploads and `GET` video playback/downloads.
   - Implement a **48-Hour Auto-Cleanup** job/lifecycle hook that automatically deletes raw uploaded source clips 48 hours after final render completion while keeping the final `.mp4` and built-in SFX pack safe.

---

## 2. Provision & Connect Firebase Backend + Full Login / Sign-Up

Provision and connect a **Firebase project (Free Spark Plan — Authentication + Cloud Firestore)** directly inside this app so Firebase handles all user accounts and real-time app state while Supabase + Backblaze B2 handle render worker orchestration and media storage.

### A. Full Authentication Flow
Build a sleek, mobile-first **Auth Screen & Account Modal** supporting:
1. **Continue with Google** (`GoogleAuthProvider`): Use `signInWithPopup` on desktop with automatic fallback to `signInWithRedirect` if popups are blocked on mobile browsers.
2. **Email & Password Sign-Up / Sign-In** + **Forgot Password** reset email flow so users can always log in even before configuring Google Sign-In domains.
3. **Persistent Auth Session**, user avatar/profile menu in the header, and **Sign Out**.
4. **Smart `auth/unauthorized-domain` Helper:** If Google Sign-In throws `auth/unauthorized-domain`, display a helpful inline card showing the exact current `window.location.hostname` with a 1-tap Copy button and instructions to add it in Firebase Console → Authentication → Settings → Authorized domains.

### B. Cloud Firestore Data Model & Security Rules
Create clean Firestore collections (with user-scoped security rules `request.auth != null && request.auth.uid == userId`):
- `users/{uid}` — profile, encrypted BYOK vault metadata, preferred aspect ratio, plan/settings.
- `projects/{projectId}` — owner `uid`, title, aspect ratio, max time budget, media file keys, status, final rendered `.mp4` S3 key, timestamps.
- `preflight_checks/{projectId}` — missing asset items, upload status, "Ask AI" Q&A log.
- `qa_logs/{projectId}/passes/{passId}` — live logs from the 2 Leaders and 2 Strict Reviewers across Pre-Render, Mid-Render Proxy, and Post-Render QA.
- `user_reviews/{reviewId}` — star rating (1–5), feedback tags, user comment.
- `ai_learning_memory/{uid}/lessons/{lessonId}` — distilled editing rules & mistake-prevention lessons learned from past user reviews.
- `effects_catalog/{effectId}` — JSON metadata catalog of all built-in VeloxCut Pro transitions, shaders, combo presets, LUTs, 3D presets, and SFX.

---

## 3. Strict BYOK Enforcement + StudyQuiz AI-Style Animated Key Verification

**ZERO Developer Key Fallback:** Every AI feature in the app MUST run strictly on the **user's own API key(s)**. Never fall back to the developer's `GEMINI_API_KEY` environment variable for user requests.

1. **Mandatory BYOK Setup Popup:** If a signed-in user has no verified API key saved, immediately present a clean, unskippable **API Key Setup Modal** (also accessible anytime from the top header key badge).
2. **StudyQuiz AI-Style Animated Key Verification:**
   - When the user enters a key and taps **Verify & Save**, run a smooth multi-stage animated verification sequence:
     1. *Format Check* (animated scanning ring validating prefix/length, e.g., `AIza...`)
     2. *Live Handshake* (real lightweight test call against the Gemini API to confirm the key is active and valid)
     3. *Result State* — smooth **emerald animated checkmark + glow pulse** on success (saves encrypted to user secret storage / Firestore vault), or **crimson shake animation + exact human-readable error** on invalid/expired key.
3. **All Free-Tier Models Active in Parallel (Zero Idle Models):**
   - Allow users to configure and verify their Gemini Free-Tier key (automatically routing across available free-tier models such as Gemini Flash, Gemini Flash-Lite, and Gemini Pro where quota permits) plus optional secondary free-tier provider keys (e.g., Groq / OpenRouter) so the multi-agent editing agency runs tasks concurrently with rate-limit-aware spacing.

---

## 4. Redesigned Clean Studio Home UI & 20-File Upload System

Redesign the Home screen into a clean, modern, dark **Mobile-First Pro Video Studio**:
- **Clean Top Bar:** VeloxCut AI brand badge, BYOK Key status pill (green verified dot), and User Profile / Auth menu.
- **Studio Workspace Card:**
  - Project Title + Aspect Ratio selector (`9:16 Reels`, `16:9 YouTube`, `1:1 Square`) + `60fps` quality badge.
  - **Multi-Media Uploader (Up to 20 Files):** Support uploading up to **20 mixed files** (videos, photos, audio/music tracks, plus 1 optional **Reference Video** slot). Display compact thumbnail cards with auto-detected duration, resolution, and file type badges. Preserve original source quality/bitrate (no lossy browser downscaling).
  - **Direction Mode:** Quick style chips (`Auto Pro`, `Velocity Phonk`, `Cinematic 3D`, `Anime AMV`, `Vlog / Tech`) + optional creative prompt box.
  - **Max Time Budget Slider (`10m` – `6h`):** Clearly labeled **"Max Time Limit (Finishes Faster Whenever Ready)"** so users understand 6h is strictly an upper safety cap, NEVER a fixed wait time.
- **Recent Edits & Library Tab:** Grid of completed projects with instant Signed-URL video player, 1-tap HD MP4 download, and Re-Edit / Review buttons.

---

## 5. Pre-Flight Asset Inspector Popup (Upfront Check + "Ask AI" Helper)

**Never pause mid-render to ask the user for missing files.** Instead, act like a seasoned human editing studio that audits all raw footage upfront:

1. When the user clicks **Start Edit**, run a fast **Pre-Flight Asset Inspection** across all uploaded clips, audio, prompt, and optional Reference Video *before* dispatching the render job.
2. If the AI detects missing elements that would noticeably elevate the edit (e.g., beat-drop SFX, background music, missing B-roll transition clip, voiceover, or logo), open the **Pre-Flight Missing Assets Popup**:
   - List each missing item as a clean card with:
     - **Item Name & Why It's Needed** (1–2 crisp lines)
     - Dedicated **`+` Upload** button to attach that exact file immediately
     - **"Use Built-in / Skip"** toggle (lets the engine use its synthesized SFX pack or proceed cleanly without it)
3. **Built-in "Ask AI" Helper Inside the Popup:**
   - Include an **"Ask AI"** button on the popup so if the user doesn't know how or where to get a requested clip, voiceover, or sound effect, they can ask right there.
   - If it's a known audio/clip type (e.g., a YouTube sound or phonk vocal), AI gives clear step-by-step guidance or generates a ready-to-use **External Search Prompt** with a **1-Tap Copy** button, clearly stating: *"VeloxCut skips live web search during editing to stay fast and free — paste this prompt into Gemini or YouTube to grab the exact clip/audio."*

---

## 6. Human Editing Agency Pipeline (2 Leaders + 2 Strict "Gaon Ki Aunty" Reviewers)

Model the backend orchestration as a coordinated **Human Editing Agency** with strict quality control:

- **Hard Constraints:**
  - **Minimum-Time Completion:** Always finish as fast as possible. The user's time budget (`10m–6h`) is strictly a maximum cap — exit the QA loop immediately once both Reviewers sign off.
  - **NO AI Video Generation:** Strictly disabled. Never attempt to generate synthetic video clips; edit strictly using the user's real uploaded media + programmatic shaders, transitions, typography, and Blender 3D overlays.
  - **Minimal/Zero Web Search** during editing.
- **Agency Roster (Running Free-Tier Models in Parallel):**
  1. **Leader 1 — Creative Director Lead:** Plans narrative pacing, 3-second hook, beat structure, and **Reference Video Vibe Matching** (extracts rhythm, pacing, color mood, and transition energy from the Reference Video WITHOUT trying to clone reference clips 1:1).
  2. **Leader 2 — Technical VFX & Audio Lead:** Builds the canonical edit blueprint, assigns `gl-transitions`, custom GLSL shaders, velocity curves, Blender 3D overlays, `.cube` color LUTs, and audio ducking/beat-syncing.
  3. **Reviewer 1 & Reviewer 2 — Dual Strict QA Reviewers ("Gaon Ki Aunty" Standard):**
     - Inspect live at **3 checkpoints**:
       - **Checkpoint 1 (Pre-Render):** Blueprint timing, beat alignment, asset coverage, and text legibility.
       - **Checkpoint 2 (Mid-Render Fast 480p Proxy Preview Gate):** Render a fast low-res 480p proxy/contact sheet first so Reviewers inspect real frames before spending compute on 1080p 60fps.
       - **Checkpoint 3 (Post-Render Final Vision QA):** Inspect rendered frames against the user's prompt AND the Reference Video vibe.
     - **Strictness Rule:** Reviewers must NEVER lazily rubber-stamp a mediocre edit as "1st class". They must catch every real defect (off-beat cuts, harsh transitions, dull grading, clipped audio, awkward caption overlap, motion jitter) and issue concrete fix tickets to the Leaders. **However**, once all real flaws are fixed and the edit is genuinely sharp, they MUST approve immediately without inventing fake nitpicks.

---

## 7. Native VeloxCut Pro Effects, Shaders, LUTs, 3D & SFX Engine

Build a complete, zero-copyright, code-native **VeloxCut Pro Effects Library** directly inside the repository and render worker:

1. **Curated Transitions (`gl-transitions` + Custom GLSL):**
   - Install `gl-transitions` via npm and expose a curated **Top 50 Pro Transitions** catalog (filtering out dated/cheesy presets) alongside custom GLSL transitions: *Pull-In/Pull-Out Zoom Blur, Directional Whip Pan, Spin Blur, Glitch Tear, Flash Cut, Light Burn, Shake Cut*.
2. **Pro Visual FX & Combo Recipes (Remotion + GLSL + FFmpeg):**
   - Custom FX modules: *RGB Split (Chromatic Aberration), Neon Bloom/Glow, Halation, Cubic-Bezier Velocity Ramps, Camera Shake (X/Y/Rotation), Film Grain, Vignette, VHS/CRT Scanlines, Exposure Flash, Kinetic Beat-Synced Captions*.
   - **Pro Combo Presets** that stack multiple effects automatically: *Velocity Impact*, *Phonk Dark Edit*, *Anime AMV Pulse*, and *Cinematic 3D Hook*.
3. **Procedural Color Grading LUTs (`.cube`):**
   - Include 15+ built-in mathematical `.cube` LUT presets (*Phonk Dark Teal, Moody Cinema, Anime Vibrant, Vintage 35mm, High-Contrast B&W, Warm Golden Hour*) applied via FFmpeg `lut3d`.
4. **Blender 4.4/5.x 3D Presets (`bpy`):**
   - Transparent RGBA 3D overlays: *Metallic Extruded 3D Title*, *Neon Glow 3D Text*, *Glassmorphic Info Card*, and *Subject Depth Masking* (3D text behind foreground subject).
5. **Built-in Synthesized Royalty-Free SFX Starter Pack:**
   - Include a lightweight programmatic audio synthesizer (Python `numpy`/`scipy` in the worker + WebAudio preview in UI) that generates clean, copyright-free *Sub Bass Drops, 808 Impacts, Cinematic Risers, Reverse Swells, Fast Whooshes, and Glitch Ticks* on demand.
6. **High-Bitrate Quality Preservation:**
   - Render final output at **1080p 60fps**, H.264 `CRF 16–18` (`-pix_fmt yuv420p`, `-movflags +faststart`), `320kbps AAC` stereo audio with sidechain ducking and loudness normalization (`-14 LUFS`).

---

## 8. Post-Edit User Review & Self-Learning AI Memory

1. Immediately after every completed video render, display a compact **Post-Edit Review Card** below the video player:
   - 1–5 Star Rating
   - Quick feedback chips (*Beat Sync*, *Transitions*, *Color Grade*, *Pacing*, *Audio Mix*, *Text/3D*)
   - Optional short text note (e.g., *"Shakes were slightly too strong on slow parts"*).
2. **Self-Learning Playbook Loop:**
   - When the user submits a review, synthesize 1–3 concise, actionable editing rules and save them to Firestore `ai_learning_memory/{uid}/lessons`.
   - On every future project, automatically inject the user's top saved lessons into both Leaders and both Strict Reviewers so VeloxCut AI learns from every mistake and gets noticeably better with every edit.

---

## Implementation Checklist for Google AI Studio
- [ ] Remove all Alight Motion `.xml`, CapCut `.zip`/`.json`, and After Effects `.jsx` compilers and UI cards.
- [ ] Provision & wire Firebase Auth (Google Sign-In + Email/Password) + Cloud Firestore + security rules.
- [ ] Update S3 storage client to Backblaze B2 Private Bucket with Presigned URLs + 48h auto-cleanup.
- [ ] Enforce 100% strict BYOK with StudyQuiz AI-style animated verification modal (zero developer key fallback).
- [ ] Build redesigned Mobile-First Studio Home UI with 20-file upload support.
- [ ] Implement Pre-Flight Asset Inspector popup with per-item `+` uploads and "Ask AI" copy-prompt helper.
- [ ] Wire 2 Leaders + 2 Strict Reviewers agency loop with 480p Proxy Preview Gate and minimum-time early exit.
- [ ] Install `gl-transitions` and build the Native Pro Effects, Shaders, LUTs, Blender 3D, and Synthesized SFX Engine.
- [ ] Add Post-Edit User Review card wired to Firestore `ai_learning_memory` for continuous self-improvement.
