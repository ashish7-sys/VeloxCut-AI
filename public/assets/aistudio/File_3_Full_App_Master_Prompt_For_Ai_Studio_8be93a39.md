=== START FILE 3 ===
# FILE 3: `FILE_3_FULL_APP_MASTER_PROMPT_FOR_AI_STUDIO.md`
## Master Build Prompt for Google AI Studio (Full-Stack AI Video & 3D Editing App)

> **Instructions for Use:** Upload `FILE_1_EDITING_ENGINE_AND_COMPILER_SPEC.md` and `FILE_2_MULTI_AGENT_AI_ORCHESTRATION.md` into Google AI Studio, then paste the entire prompt below to generate the complete frontend, backend, database schema, deterministic compilers, and headless worker runner.

---

### COPY-PASTE MASTER PROMPT START

Act as a Principal Full-Stack Engineer, Video Pipeline Architect, and UI/UX Designer. Build a complete, production-ready, mobile-first **Pro AI Video & 3D Editing Web Application** ("**VeloxCut AI**") strictly adhering to the two attached engineering specifications:
- `FILE_1_EDITING_ENGINE_AND_COMPILER_SPEC.md` (Universal Edit Blueprint IR v2.1.0, Deterministic AM `.xml` / CapCut `.json` / AE `.jsx` compilers, FFmpeg/Remotion/Blender headless pipeline, and Auto Pro Edit rules).
- `FILE_2_MULTI_AGENT_AI_ORCHESTRATION.md` (Multi-agent BYOK routing, Vision QA self-correction loop, 10m–6h time-budgeted rate-limiting, and checkpoint-resumable async workers).

Do NOT write stub functions, placeholder comments (`// TODO`), or mock-only renderers. Implement every file cleanly with strict TypeScript types (frontend + API server) and Python 3.11+ (headless render worker).

---

#### 1. ARCHITECTURE & TECH STACK
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS + Lucide icons + IndexedDB (`idb`) for local offline caching & encrypted BYOK storage. Must run smoothly on low-RAM 32-bit Android mobile browsers as well as desktop.
- **Backend API Server:** Node.js + TypeScript + Express (or Fastify) + Zod schema validation (deployable on Render / Railway / Fly.io free tier).
- **Database & Persistent Object Storage:** Supabase (PostgreSQL for projects, jobs, checkpoints, IR versions) + S3-compatible bucket (Supabase Storage or Cloudflare R2) so finished `.mp4` videos, raw uploads, `UniversalEditBlueprint` JSON versions, and exported `.xml`/`.json`/`.jsx` files are permanently saved and never lost.
- **Headless Render Worker:** Standalone Python 3.11+ & Node.js worker (`worker/`) compatible with **GitHub Actions (`workflow_dispatch`, up to 6h free compute)**, **Google Colab / Kaggle**, or a **Dockerized Render/VPS worker**, running FFmpeg, Remotion v4.x, Blender 4.4/5.x (`bpy`), `librosa` (with zero-ML `ffmpeg+numpy` fallback), and `rembg`/RVM matting.

---

#### 2. FRONTEND FEATURES & MOBILE-FIRST UI SPECIFICATION
Build a dark, studio-grade, thumb-friendly mobile-first interface with 4 core views:

1. **Create / Upload Studio View:**
   - **Multi-File Drag-and-Drop / Mobile Picker:** Accepts multiple video clips/full videos (`.mp4`, `.mov`, `.webm`), images (`.png`, `.jpg`), audio/music tracks (`.mp3`, `.wav`), and an optional **Reference Edit Video** OR **Public / Google Drive URL** field. Displays thumbnail previews, duration, and resolution immediately.
   - **Prompt + 1-Click "Auto Pro-Level Edit" Mode:** Optional natural-language editing prompt box plus a prominent **"Auto Pro-Level Edit (Zero Prompt)"** toggle that activates File 1 Section 4 autonomous beat-sync, drop-detection, text-behind-subject, and velocity ramping.
   - **Time-Budget Selector Slider:** Discrete selector for `10m`, `20m`, `1h`, `3h`, `6h` showing exact estimated Vision QA passes, 3D complexity, and rate-limit safety tier (from File 2 Section 3.1).
   - **Output Target Checkboxes:** Final Headless `.mp4` (always enabled), plus optional 1-click deterministic exports: Alight Motion / Gold Motion `.xml`, CapCut Desktop Draft `.zip` (`draft_content.json` + `draft_meta_info.json`), and After Effects `.jsx`.

2. **BYOK (Bring Your Own Key) Encrypted Vault Modal:**
   - Users enter and test their own API keys for: **Gemini API** (required), **Groq** (optional fast code writer), **OpenRouter** (optional DeepSeek R1/Qwen), and **Pexels** (optional stock B-roll).
   - **Security Rule:** Encrypt keys client-side using **Web Crypto API (`AES-GCM` 256-bit + `PBKDF2` derived key)** before storing in `IndexedDB`/`localStorage`. Send keys to the backend **only per-request** in HTTPS headers (`X-Gemini-Key`, `X-Groq-Key`, `X-OpenRouter-Key`, `X-Pexels-Key`). The backend must NEVER write user API keys to PostgreSQL, disk logs, or error traces.

3. **Live Async Job Monitor View:**
   - Polls (or subscribes via Supabase Realtime / SSE) to `render_jobs` + `job_checkpoints`.
   - Displays a 7-stage visual stepper (`Beat Analysis` $\rightarrow$ `AI Director` $\rightarrow$ `IR Validation` $\rightarrow$ `3D & Matte Prep` $\rightarrow$ `Vision QA Loop` $\rightarrow$ `Final Encode & Export` $\rightarrow$ `Saved`), live Vision QA score badge, elapsed time vs. budget countdown, and a **"Resume from Last Checkpoint"** button if a free compute worker timed out.

4. **Persistent Project Library & Iterative Re-Editing View:**
   - Lists all saved projects with video preview player, version selector (`v1`, `v2`, `v3`...), download buttons for `.mp4`, `.xml`, CapCut `.zip`, `.jsx`, and raw `UniversalEditBlueprint` JSON inspector.
   - **Iterative "Re-Edit / Modify" Drawer:** Users open any completed video and type natural-language modifications (e.g., *"change drop text color to neon cyan, increase camera shake at 0:12, add 3D zoom on clip 3"*) **without re-uploading raw media**. The backend loads the latest `UniversalEditBlueprint` + `beats.json` + existing `media_assets` URLs, asks the AI Director to emit a patched `v(N+1)` blueprint, and re-renders only modified segments before assembling the updated `.mp4` and project exports.

---

#### 3. COMPLETE REPOSITORY FOLDER STRUCTURE
Generate the complete project organized cleanly as:

```text
veloxcut-ai/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── MediaUploader.tsx
│   │   │   ├── TimeBudgetSlider.tsx
│   │   │   ├── ByokVaultModal.tsx
│   │   │   ├── JobProgressStepper.tsx
│   │   │   ├── ProjectLibrary.tsx
│   │   │   └── ReEditDrawer.tsx
│   │   ├── lib/
│   │   │   ├── cryptoVault.ts          # Web Crypto AES-GCM BYOK encryption
│   │   │   ├── apiClient.ts            # Passes decrypted BYOK headers per call
│   │   │   └── localCache.ts           # IndexedDB project/blueprint cache
│   │   ├── types/blueprint.ts          # Exact UniversalEditBlueprint v2.1.0 TS types
│   │   └── App.tsx
│   ├── package.json
│   └── vite.config.ts
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   │   ├── projects.ts             # CRUD + signed upload URLs + re-edit endpoint
│   │   │   └── jobs.ts                 # Job enqueue, checkpoint status, dispatch trigger
│   │   ├── compilers/
│   │   │   ├── blueprintValidator.ts   # Strict Zod + Part 4.2 mathematical validator
│   │   │   ├── alightMotionXml.ts      # Deterministic IR -> AM/Gold Motion .xml compiler
│   │   │   ├── capcutJson.ts           # Deterministic IR -> draft_content + meta_info compiler
│   │   │   └── afterEffectsJsx.ts      # Deterministic IR -> ExtendScript .jsx compiler
│   │   ├── services/
│   │   │   ├── runnerDispatcher.ts     # Triggers GitHub Actions / Render / Local worker
│   │   │   └── storage.ts              # S3 / R2 / Supabase Storage signed URLs
│   │   └── server.ts
│   └── package.json
├── worker/
│   ├── orchestrator.py                 # 7-stage checkpoint-resumable async runner
│   ├── rate_limiter.py                 # BudgetedRateLimiter (10m-6h spacing + backoff)
│   ├── beat_analyzer.py                # librosa + zero-ML ffmpeg/numpy spectral flux
│   ├── ai_agents.py                    # Gemini File API Director, OpenRouter/Groq writers, Vision QA
│   ├── matte_worker.py                 # Rembg / RVM alpha matte generator
│   ├── blender_3d_worker.py            # Blender 4.4/5.x safe RGBA overlay + GLB importer
│   ├── ffmpeg_assembler.py             # zoompan, minterpolate, alphamerge, sidechaincompress
│   └── requirements.txt
├── remotion-studio/
│   ├── src/
│   │   ├── BlueprintComposition.tsx    # Dynamic Remotion v4.x renderer driven by blueprint.json
│   │   └── Root.tsx
│   └── package.json
├── supabase/
│   └── migrations/001_initial_schema.sql
└── .github/
    └── workflows/render-worker.yml     # Free-tier 6h GitHub Actions headless render runner
```

---

#### 4. DATABASE SCHEMA (`supabase/migrations/001_initial_schema.sql`)
Implement these exact PostgreSQL tables with indexes and foreign keys:

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  edit_style TEXT NOT NULL DEFAULT 'auto_pro',
  canvas_width INT NOT NULL DEFAULT 1080,
  canvas_height INT NOT NULL DEFAULT 1920,
  fps INT NOT NULL DEFAULT 60,
  latest_version INT NOT NULL DEFAULT 1,
  latest_mp4_url TEXT,
  latest_am_xml_url TEXT,
  latest_capcut_zip_url TEXT,
  latest_ae_jsx_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE media_assets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_key TEXT NOT NULL,
  asset_type TEXT NOT NULL, -- video | image | audio | sfx | matte_video | overlay_3d_rgba | model_3d_glb | reference
  storage_url TEXT NOT NULL,
  filename TEXT NOT NULL,
  duration_ms INT,
  width INT,
  height INT,
  fps REAL,
  subject_bbox_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ir_versions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  parent_version_number INT,
  user_prompt TEXT,
  beats_json JSONB NOT NULL,
  blueprint_json JSONB NOT NULL,
  qa_score INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, version_number)
);

CREATE TABLE render_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ir_version_number INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', -- queued | running | completed | failed | paused_budget
  time_budget_sec INT NOT NULL DEFAULT 1200,
  current_stage TEXT NOT NULL DEFAULT 'STAGE_1_ANALYZE',
  progress_pct INT NOT NULL DEFAULT 0,
  runner_type TEXT NOT NULL DEFAULT 'github_actions', -- github_actions | colab | kaggle | local
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE job_checkpoints (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_id UUID NOT NULL REFERENCES render_jobs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  qa_pass_number INT NOT NULL DEFAULT 0,
  completed_stages JSONB NOT NULL DEFAULT '[]'::jsonb,
  artifact_urls JSONB NOT NULL DEFAULT '{}'::jsonb,
  budget_consumed_sec INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_jobs_project_status ON render_jobs(project_id, status);
CREATE INDEX idx_checkpoints_job_created ON job_checkpoints(job_id, created_at DESC);
```

---

#### 5. FREE-TIER COMPUTE RUNNER WORKFLOW (`.github/workflows/render-worker.yml`)
Include a ready-to-use GitHub Actions `workflow_dispatch` runner with `timeout-minutes: 355` (under GitHub's 6h cap) that installs FFmpeg, Node.js 20 (Remotion), Python 3.11 (`librosa`, `scipy`, `rembg`, `gradio_client`, `google-genai`), and Blender 4.5/5.2 headless tarball, pulls the job + latest checkpoint from Supabase, passes ephemeral BYOK keys strictly in memory via runtime dispatch secrets/payload without printing them to logs, executes `python3 worker/orchestrator.py --job-id "$JOB_ID"`, and uploads final `.mp4` + `.xml` + CapCut `.zip` + `.jsx` back to persistent storage.

---

#### 6. STRICT IMPLEMENTATION VERIFICATION CHECKLIST
Before finishing code generation, verify:
1. **Zero LLM Raw XML/JSON Generation:** All `.xml`, CapCut `.json`, and `.jsx` files are emitted strictly by `backend/src/compilers/*` from validated `UniversalEditBlueprint` JSON.
2. **Unit Safety:** AM `<media duration>` is `durationMs * 1000` (`μs`), AM layer times are `ms`, AM `.rect` `size` is half-extents `(W/2, H/2)`, AM `<kf t>` is normalized `(t - start)/(end - start)`, CapCut times are frame-snapped `μs` with `dur = us(end) - us(start)`, CapCut text `styles[].range` uses UTF-16 code units, and CapCut audio segments set `clip: null`.
3. **Headless Safety:** Blender checks `hasattr(img, "media_type")` and `bpy.app.version >= (5, 0, 0)`; FFmpeg uses `adelay=<ms>:all=1`, `amix=...:normalize=0:dropout_transition=0`, `eval=frame`, and 2× upscale before `zoompan`; `librosa` unwraps `float(np.atleast_1d(tempo)[0])`.
4. **BYOK Privacy:** User API keys exist ONLY in encrypted browser storage and ephemeral HTTPS request headers—never in PostgreSQL tables or log files.
5. **Re-Edit Persistence:** Re-editing any saved project creates `ir_versions` row `v(N+1)` and reuses stored `media_assets` URLs with zero re-uploads.

### COPY-PASTE MASTER PROMPT END
=== END FILE 3 ===
