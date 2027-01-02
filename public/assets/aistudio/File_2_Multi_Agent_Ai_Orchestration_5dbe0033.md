=== START FILE 2 ===
# FILE 2: `FILE_2_MULTI_AGENT_AI_ORCHESTRATION.md`
## Multi-Agent AI Orchestration, Free-Tier BYOK Routing & Time-Budgeted Async Execution Spec

**Purpose:** Defines the complete multi-agent team, exact BYOK model routing, parallel execution graph, Vision QA self-correction loop, rate-limit pacing, and checkpoint-resumable async execution (`10m` to `6h`) for the Pro AI Video & 3D Editing App.

---

## 1. MULTI-AGENT TEAM & MODEL ASSIGNMENT (FREE-TIER + BYOK OPTIMIZED)

Every API key comes strictly from the user's encrypted local BYOK vault (passed per-job via HTTPS headers/ephemeral worker env, never stored in the server database).

| Agent Role | Primary Model & Provider (BYOK) | Fallback Model | Input Payload | Exact Output Artifact |
| :--- | :--- | :--- | :--- | :--- |
| **1. Audio & Beat Engineer** | Local Python (`librosa` + `scipy` / zero-ML `ffmpeg + numpy`) + **Gemini 2.5 Flash-Lite** (Gemini API) | Zero-ML `ffmpeg + numpy` only (0 API calls) | Raw audio file (`.mp3`/`.wav`) + optional video audio track | `beats.json` (BPM, frame-snapped `timeMs`/`timeUs`, `isDownbeat`, `rmsEnergy`, `isDropPeak`, vocal/bass zone labels) |
| **2. Director & Reference Analyzer** | **Gemini 2.5 Flash** (or **Gemini 2.5 Pro** on `1h+` budgets) via **Gemini File API** (`ai.files.upload`) | Gemini 2.5 Flash via keyframe contact sheets | Uploaded videos, optional reference edit video / public URL, `beats.json`, user prompt (or Auto Pro Edit rules), File 1 IR schema | `UniversalEditBlueprint` (`v1`) JSON validated against Zod/Pydantic schema |
| **3. Parallel Code & Scene Writers** | **DeepSeek R1** / **Qwen 2.5 Coder 32B** / **Llama 3.3 70B** via **OpenRouter** or **Groq** (`OpenAI-compatible REST`) | Gemini 2.5 Flash | Specific slices of `UniversalEditBlueprint` (Remotion TSX animation modules, Blender `bpy` 3D scene scripts, FFmpeg filtergraphs) | Verified `.tsx` / `.py` modules + compiled `.xml` / CapCut `.json` / `.jsx` exports |
| **4. 3D Asset & B-Roll Fetcher** | **Hunyuan3D-2** / **TRELLIS** via Hugging Face Space **Gradio Client** (`gradio_client`) + **Pexels API** (BYOK) | Procedural Blender 3D text/geometry (zero external dependency) | `brollAnd3DTriggers[]` from Blueprint | `.glb` 3D meshes (imported via `bpy.ops.import_scene.gltf`) + HD stock `.mp4` B-roll |
| **5. Vision QA & Self-Correction Agent** | **Gemini 2.5 Flash Vision** (multimodal image inspection) | Deterministic OpenCV/FFmpeg black-frame & bbox check | 6–12 rendered draft frames stitched into a labeled contact sheet + `UniversalEditBlueprint` | `VisionQAReport` JSON (`pass: boolean`, defects list with `clipId`, `issueType`, and exact `jsonPatch[]` fixes) |

### 1.1 Agent System Prompt Contracts (Zero-Hallucination Guardrails)

1. **Director Agent System Contract:**
   - Must output **strict JSON matching `UniversalEditBlueprint` v2.1.0** (`responseMimeType: "application/json"`).
   - Must snap **every** cut, zoom, shake, and exposure flash to an exact `timeMs` present in `audioBeatGrid.beats[]`.
   - Must **never** invent `assetId` values outside `mediaRegistry[]`.
   - Must enforce our **Pro-Level Edit Standard**: fast beat-synced cuts on drops, optical-flow velocity ramps (`opticalFlow: true`), smooth cubic-bezier keyframes (`[0, 0, 0.2, 1]` for impact punch-out; `[0.42, 0, 1, 1]` for build-up), `shutterAngleDeg: 180` motion blur, depth-masked text behind subject (`depthMasking.enabled = true`) on hero drops, and `sidechaincompress` audio ducking when speech/SFX overlap music.
2. **Parallel Code Writer Contract (OpenRouter / Groq):**
   - Receives **only** its assigned slice (e.g., 1 Blender 3D scene trigger or 1 Remotion custom overlay component) to keep token context small and free-tier-friendly.
   - Must follow Blender 4.4/5.x safe guards (`hasattr(img, "media_type")`, `action_get_channelbag_for_slot`, `'BLENDER_EEVEE'` vs `'BLENDER_EEVEE_NEXT'`, `film_transparent = True`, `view_transform = 'Standard'`).
   - Output is syntax-checked (`py_compile` / `tsc --noEmit`) before execution; syntax failure triggers an isolated 1-step retry with the exact stderr trace.
3. **Vision QA Agent Contract (`VisionQAReport` JSON):**
   ```ts
   export interface VisionQAReport {
     pass: boolean; // True only if severity === "critical" count === 0
     overallScore: number; // 0 - 100
     defects: Array<{
       frameNumber: number;
       timeMs: number;
       clipId: string;
       severity: "critical" | "warning";
       issueType:
         | "text_clipped_offscreen"
         | "text_covers_subject_face"
         | "matte_halo_or_misaligned"
         | "black_or_frozen_frame"
         | "aspect_ratio_stretch"
         | "exposure_overblown";
       description: string;
       recommendedPatch: {
         targetPath: string; // JSON Pointer, e.g. "/tracks/1/clips/0/transform/scale"
         newValue: unknown;
       };
     }>;
   }
   ```

---

## 2. EXECUTION DAG & PARALLELISM GRAPH

```text
[Stage 1: Ingest & Analyze (Parallel)]
   ├── Audio & Beat Engineer (Python librosa/ffmpeg) -----> beats.json
   ├── Shot & Subject Analyzer (ffprobe + scene + bbox) --> shots.json
   └── Reference Video Analyzer (Gemini File API, opt.) --> style_profile.json
                  │
                  ▼
[Stage 2: AI Director Planning]
   └── Gemini Flash/Pro generates UniversalEditBlueprint v1
                  │
                  ▼
[Stage 3: Deterministic Schema Validator]
   └── Validates IDs, ms bounds, bezier handles, track z-order (auto-fix or 1 retry)
                  │
                  ▼
[Stage 4: Parallel Asset & Heavy Prep Workers]
   ├── Depth Matte Worker (Rembg/RVM/SAM2) --------> matte_*.mp4
   ├── 3D Asset Worker (Hunyuan3D/TRELLIS Gradio) -> asset_*.glb
   ├── B-Roll Worker (Pexels BYOK) ----------------> broll_*.mp4
   └── Parallel Code Writers (Groq/OpenRouter) ----> blender_*.py + remotion_*.tsx
                  │
                  ▼
[Stage 5: Draft Render & Vision QA Self-Correction Loop (1..N passes by Time Budget)]
   ├── Render Draft (720p fast preset or 1080p)
   ├── Extract 9-frame Contact Sheet at Beat Drops & Text Peaks (FFmpeg)
   ├── Gemini Vision QA Audit -> VisionQAReport
   └── If !pass && budgetRemaining > reserve: Apply JSON Patch -> Re-render affected clips only
                  │
                  ▼
[Stage 6: Final Master Encode + Cross-Format Deterministic Compilers (Parallel)]
   ├── Final 1080p 60fps MP4 (FFmpeg libx264 CRF 18 + AAC 192k + sidechain ducking)
   ├── Alight Motion / Gold Motion .xml Compiler (lxml validated)
   ├── CapCut draft_content.json + draft_meta_info.json Compiler (UUID/UTF-16 validated)
   └── After Effects ExtendScript .jsx Compiler
                  │
                  ▼
[Stage 7: Persist to Storage & Mark Job Complete]
```

---

## 3. TIME-BUDGETED ASYNC EXECUTION (`10m` TO `6h`)

Users select a maximum time budget on the frontend slider (`10m`, `20m`, `1h`, `3h`, `6h`). Because free-tier LLM APIs enforce strict RPM/RPD limits and free compute runners have strict wall-clock caps (e.g., GitHub Actions 6-hour max job limit), the orchestrator dynamically scales **rate-limit spacing, render quality, 3D complexity, and Vision QA passes** to fit the chosen budget cleanly.

### 3.1 Time-Budget Policy Matrix

| Budget Tier | Max Wall Clock | API Rate-Limit Spacing (`sleep`) | Director Model | Optical-Flow & 3D Depth | Max Vision QA Self-Correction Passes | Final Reserve Window |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`10m` (Express)** | 600 s | 2 s between calls (burst-safe) | Gemini 2.5 Flash | Rembg fast matte; FFmpeg `zoompan` + `tmix` (no heavy `minterpolate` on >15s) | 1 pass (draft contact sheet check) | 120 s reserved for final MP4 encode |
| **`20m` (Balanced)** | 1,200 s | 4 s spacing | Gemini 2.5 Flash | RVM/Rembg matte + Blender EEVEE 3D text + optical flow on drop clips | 2 passes (auto-patch & re-render) | 180 s reserved |
| **`1h` (Pro Studio)** | 3,600 s | 8 s spacing (zero 429s on free tier) | Gemini 2.5 Pro + DeepSeek R1/Qwen | Full SAM2/RVM matte + Hunyuan3D/TRELLIS `.glb` + Blender EEVEE + Remotion | 3 passes (per-clip re-render on defects) | 300 s reserved |
| **`3h` (Cinema / Long)** | 10,800 s | 15 s spacing (strict free-tier RPM safety) | Gemini 2.5 Pro + DeepSeek R1 | Full 3D character animation + Cycles/EEVEE multi-pass + full optical flow | 5 passes (iterative pacing + color QA) | 600 s reserved |
| **`6h` (Max Deep)** | 21,600 s | 25 s spacing (fits GitHub Actions 6h cap with 15m safety margin) | Gemini 2.5 Pro + Multi-model ensemble | Full multi-scene 3D + custom shaders + per-beat QA verification | Up to 8 passes until `overallScore >= 92` | 900 s reserved |

### 3.2 Smart Rate-Limit Spacing & Exponential Backoff Algorithm

```python
import time, random

class BudgetedRateLimiter:
    def __init__(self, job_start_ts: float, max_budget_sec: int, reserve_sec: int, base_spacing_sec: float):
        self.deadline = job_start_ts + max_budget_sec - reserve_sec
        self.base_spacing = base_spacing_sec
        self.last_call_ts = 0.0

    def remaining_sec(self) -> float:
        return max(0.0, self.deadline - time.time())

    def call_with_backoff(self, fn, max_retries: int = 5):
        elapsed = time.time() - self.last_call_ts
        if elapsed < self.base_spacing:
            time.sleep(min(self.base_spacing - elapsed, self.remaining_sec()))

        for attempt in range(max_retries):
            if self.remaining_sec() <= 0:
                raise TimeoutError("Time budget reserve reached; advancing to final encode.")
            try:
                self.last_call_ts = time.time()
                return fn()
            except Exception as exc:
                status = getattr(exc, "status_code", None)
                if status in (429, 500, 502, 503, 504) and attempt < max_retries - 1:
                    wait = min((2 ** attempt) * self.base_spacing + random.uniform(0.5, 2.0), self.remaining_sec())
                    if wait <= 0:
                        raise TimeoutError("Budget exhausted during backoff.")
                    time.sleep(wait)
                else:
                    raise
```

### 3.3 Fault-Tolerant Checkpoint & Resume Protocol

Every stage writes an immutable checkpoint row to `job_checkpoints` (PostgreSQL/Supabase) and uploads intermediate artifacts (`beats.json`, `blueprint_v1.json`, `matte_*.mp4`, `overlay_3d.webm`, `qa_pass_1.json`) to S3-compatible object storage before advancing:

```json
{
  "jobId": "7C9E6679-7425-40DE-944B-E07FC1F90AE7",
  "stage": "STAGE_5_VISION_QA",
  "qaPassNumber": 2,
  "completedStages": ["STAGE_1_ANALYZE", "STAGE_2_DIRECTOR", "STAGE_3_VALIDATE", "STAGE_4_ASSETS"],
  "artifactUrls": {
    "beatsJson": "s3://edits/proj_01/beats.json",
    "blueprintJson": "s3://edits/proj_01/blueprint_v2.json",
    "mattes": { "1002": "s3://edits/proj_01/matte_1002.mp4" },
    "overlays3D": { "trig_01": "s3://edits/proj_01/overlay_3d_01.webm" }
  },
  "budgetConsumedSec": 412,
  "updatedAt": "2026-12-29T09:45:00Z"
}
```

- **Crash / Worker Restart Recovery:** If a free runner (Render, Kaggle, Colab, GitHub Actions) restarts or times out, the next worker queries the latest `job_checkpoints` row, downloads already-computed `artifactUrls`, and resumes strictly at `stage`—**zero duplicated LLM calls and zero lost renders**.
- **Budget Cutoff Safety:** If `remaining_sec() <= 0` during Stage 5 Vision QA, the orchestrator catches `TimeoutError`, locks the highest-scoring `blueprint` checkpoint, and immediately executes Stages 6–7 using the reserved final window so the user **always** receives a completed `.mp4` + `.xml` + `.json`.

## VERIFIED PROVIDER & API REFERENCES (BARE URLS)
- https://ai.google.dev/gemini-api/docs/files
- https://openrouter.ai/docs/quickstart
- https://console.groq.com/docs/openai
- https://www.gradio.app/docs/python-client/introduction
- https://www.pexels.com/api/documentation/
=== END FILE 2 ===
