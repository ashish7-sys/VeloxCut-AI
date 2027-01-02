=== START FILE 1 ===
# FILE 1: `FILE_1_EDITING_ENGINE_AND_COMPILER_SPEC.md`
## Master Video & 3D Editing Engine, Universal Blueprint IR & Deterministic Compiler Specification

**Purpose:** Grounding specification for the AI Director, Deterministic Compilers, and Headless Rendering Backend.
**Core Architectural Rule:** LLMs **never** emit raw Alight Motion `.xml`, CapCut `draft_content.json`, or raw FFmpeg CLI strings directly. LLMs output **only** the validated `UniversalEditBlueprint` JSON (Section 1). Deterministic Python/TypeScript compilers (Sections 2–3) translate that JSON into 100% valid `.xml`, CapCut `.json`, `.jsx`, and headless `.mp4` renders.

---

## 1. UNIVERSAL EDIT BLUEPRINT SCHEMA (`UniversalEditBlueprint` JSON)

This is the single canonical schema output by the AI Director and stored in the database (`ir_versions.blueprint_json`) for every project and iterative re-edit.

```ts
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type CubicBezier = [number, number, number, number]; // [x1, y1, x2, y2], x1,x2 in [0,1]

export interface UniversalEditBlueprint {
  schemaVersion: "2.1.0";
  projectId: string; // Uppercase UUID-4 (^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$)
  versionNumber: number; // Increments on every iterative Re-Edit (1, 2, 3...)
  title: string;
  editStyle: "velocity_phonk" | "cinematic_3d" | "anime_amv" | "product_promo" | "auto_pro";
  canvas: {
    width: number; // e.g. 1080
    height: number; // e.g. 1920
    fps: 30 | 60;
    durationMs: number; // Exact integer ms
    bgColorHexARGB: string; // "#AARRGGBB", e.g. "#ff000000"
  };
  audioBeatGrid: {
    bpm: number;
    beats: Array<{
      frame: number;
      timeMs: number;
      timeUs: number; // round(frame * (1_000_000 / fps))
      isDownbeat: boolean;
      rmsEnergy: number; // 0.0 - 1.0
      isDropPeak: boolean; // True when rmsEnergy >= 75th percentile & local peak
    }>;
  };
  mediaRegistry: Array<{
    assetId: string;
    type: "video" | "image" | "audio" | "sfx" | "matte_video" | "overlay_3d_rgba" | "model_3d_glb" | "broll_stock";
    uri: string; // Object storage URL or "am:<hash>.<ext>"
    localPath?: string; // Populated by worker during render
    filename: string;
    durationMs: number; // Compilers multiply by 1000 for AM <media> & CapCut us
    width?: number;
    height?: number;
    fps?: number;
    subjectBBox?: { x: number; y: number; w: number; h: number; confidence: number }; // Normalized 0..1
  }>;
  brollAnd3DTriggers: Array<{
    triggerId: string;
    timeStartMs: number;
    timeEndMs: number;
    kind: "stock_broll" | "blender_3d_text" | "blender_3d_character_glb" | "blender_camera_flythrough";
    prompt: string;
    sourceAssetId?: string; // Filled after Pexels/Hunyuan3D/TRELLIS worker resolves asset
    cameraPreset?: "dolly_zoom" | "orbit_360" | "whip_pan_left" | "drop_punch_z";
  }>;
  camera3DRig: {
    enabled: boolean;
    lensMm: number; // e.g. 50
    sensorWidthMm: number; // e.g. 36
    sensorFit: "HORIZONTAL" | "VERTICAL";
    shutterAngleDeg: number; // 0..720 (default 180 -> Blender 0.5)
    shutterPhaseDeg: number; // -360..360 (default -90 centered)
    nullRigKeyframes: {
      masterPosition?: BlueprintKeyframe<Vec3>[]; // Null_Master world pos
      tiltXDeg?: BlueprintKeyframe<number>[]; // Null_X
      panYDeg?: BlueprintKeyframe<number>[]; // Null_Y
      dollyZ?: BlueprintKeyframe<number>[]; // Null_Z
      rollZDeg?: BlueprintKeyframe<number>[]; // Null_Z
    };
  };
  tracks: Array<BlueprintTrack>;
}

export interface BlueprintTrack {
  trackId: string;
  type: "video" | "text" | "overlay_3d" | "audio" | "sfx" | "adjustment";
  zIndex: number; // 0 = bottom background; higher = rendered on top
  clips: Array<BlueprintClip>;
}

export interface BlueprintKeyframe<T> {
  timeMs: number; // Absolute timeline ms; compiler converts to AM norm t or CapCut relative us
  value: T;
  interpolation: "linear" | "bezier" | "hold";
  bezier?: CubicBezier; // Required if interpolation === "bezier"
}

export interface BlueprintSpeedRamp {
  mode: "constant" | "curve";
  constantSpeed?: number; // e.g. 0.5 (slow-mo) or 2.0 (fast)
  opticalFlow: boolean; // True -> FFmpeg minterpolate MCI/AOBMC
  curvePoints?: Array<{
    sourceProgress: number; // 0.0..1.0
    speedMultiplier: number; // > 0.0 (e.g. 0.25..4.0)
  }>;
}

export interface BlueprintEffect {
  type:
    | "motion_blur"
    | "exposure_flash"
    | "gaussian_blur"
    | "directional_blur"
    | "oscillate_shake"
    | "swing_pendulum"
    | "tiles_mirror"
    | "hue_shift"
    | "bright_contrast"
    | "long_shadow"
    | "dark_glow"
    | "pixelate"
    | "wipe_transition"
    | "color_grade_lut";
  params: Record<string, number | string | boolean | Vec2 | BlueprintKeyframe<number>[]>;
}

export interface BlueprintClip {
  clipId: string;
  label: string;
  assetId?: string; // Omitted for pure text / adjustment layers
  parentClipId?: string; // Null/Layer parenting reference
  timelineStartMs: number;
  timelineEndMs: number;
  sourceInMs?: number;
  sourceOutMs?: number;
  speedRamp?: BlueprintSpeedRamp;
  depthMasking?: {
    enabled: boolean;
    mode: "alpha_matte" | "luma_matte" | "chroma_key" | "shape_include" | "shape_exclude";
    matteAssetId?: string; // Generated by Rembg/SAM2/RVM worker
    featherPx?: number;
    chromaColorHex?: string;
    textBehindSubjectGroupId?: string; // Links BG (z=0), Text (z=1), FG Cutout (z=2)
  };
  text?: {
    content: string;
    fontName: string;
    fontSize: number;
    colorHexARGB: string;
    align: "left" | "center" | "right";
    wrapWidth: number;
    strokeColorHexARGB?: string;
    strokeSizePx?: number;
    shadowColorHexARGB?: string;
    shadowSizePx?: number;
  };
  audio?: {
    volumeKeyframes: BlueprintKeyframe<number>[]; // 0.0..2.0
    fadeInMs?: number;
    fadeOutMs?: number;
    duckUnderTrackIds?: string[]; // Triggers FFmpeg sidechaincompress
  };
  transform?: {
    location: Vec3 | BlueprintKeyframe<Vec3>[]; // Top-left origin px (or parent-local delta if parentClipId set)
    pivot?: Vec2;
    scale: Vec2 | BlueprintKeyframe<Vec2>[];
    rotationDeg: number | BlueprintKeyframe<number>[];
    opacity: number | BlueprintKeyframe<number>[]; // 0.0..1.0
  };
  effects?: BlueprintEffect[];
}
```

---

## 2. DETERMINISTIC XML & JSON COMPILER RULES

### 2.1 Unit Conversion & Coordinate Mapping Math

Every compiler function must obey these exact conversions without floating-point drift:

1. **Time Units:**
   - **Canonical Blueprint:** integer milliseconds (`ms`).
   - **Alight Motion XML:**
     - `<scene totalTime>`, `<bookmark t>`, layer `startTime`, `endTime`, `inTime`, `outTime`: **milliseconds (`ms`)**.
     - `<media duration>`: **microseconds (`μs`)** $\rightarrow$ `durationMs * 1000`.
     - `<kf t="...">`: **layer-normalized float** $\rightarrow$ `t = (kf.timeMs - clip.timelineStartMs) / (clip.timelineEndMs - clip.timelineStartMs)`.
   - **CapCut `draft_content.json`:**
     - Everything is **integer microseconds (`μs`)**, frame-snapped to prevent ±1 μs drift:
       $$\text{us}(t_{\text{ms}}, \text{fps}) = \text{round}\!\left(\text{round}\!\left(\frac{t_{\text{ms}}}{1000} \cdot \text{fps}\right) \cdot \frac{1{,}000{,}000}{\text{fps}}\right)$$
     - Segment `duration` is **always** computed as `us(timelineEndMs) - us(timelineStartMs)` (never sum rounded durations).
     - `common_keyframes[].keyframe_list[].time_offset` is relative to segment start: `us(kf.timeMs) - us(clip.timelineStartMs)`.
2. **Coordinate Systems:**
   - **Alight Motion XML:** Top-left `(0, 0)` origin, $+X$ right, $+Y$ down, $-Z$ toward camera. Unparented centered layer sits at `(W/2, H/2, 0)`. Parented layer `<location>` is a **local delta** from its parent's origin. `<shape s=".rect">` `<property name="size" type="vec2">` stores **half-extents** `(W/2, H/2)`.
   - **CapCut JSON:** Center `(0, 0)` normalized canvas units for `clip.transform` (`x`, `y`) and `KFTypePositionX`/`Y`. Conversion from top-left pixel `(px, py)` to CapCut normalized `(nx, ny)`:
     $$n_x = \frac{p_x - W/2}{W/2}, \qquad n_y = -\frac{p_y - H/2}{H/2}$$
   - **CapCut Bezier Handles (`FreeCurveInOut`):** `left_control` / `right_control` are **relative offsets**, NOT `[0, 1]`:
     - `x` = relative microseconds (`right_control.x = +x1 * Δt_us`, `left_control.x = -(1 - x2) * Δt_us`).
     - `y` = relative property units (`right_control.y = +y1 * Δv`, `left_control.y = -(1 - y2) * Δv`).
     - Verified CapCut 8.2.0 `Cubic Out` ratios: `x1=0.32, y1=0.94, x2=0.60, y2=1.0` (`right_control = {+0.32*Δt, +0.94*Δv}`, `left_control = {-0.40*Δt, 0}`).
     - Link `curr.graphID` to root `keyframe_graph_list[].id` (`resource_id: "7034098919583781377"` for `"Cubic Out"`, `"7034098790596350465"` for `"Cubic In"`).

### 2.2 Alight Motion / Gold Motion `.xml` Compiler Specification

- **Tag Mapping Rules:**
  - Video/Image clips $\rightarrow$ `<shape fillType="media" fillVideo="..." | fillImage="..." mediaFillMode="fill" s=".rect">` (NEVER `<video>` or `<image>`).
  - Solid/Mask shapes $\rightarrow$ `<shape fillType="color" blending="normal|mask|exclude" s=".rect">` with `<fillColor value="#AARRGGBB" />` or `<gradient type="linear|radial|sweep" start="x,y" end="x,y" />` and `<path-stroke direction="centered" cap="round" join="round"><color .../><size .../></path-stroke>` (NEVER `<stroke>`).
  - Text clips $\rightarrow$ `<text font="imported?name=Font.ttf" size="..." wrapWidth="..." align="center">` with `<transform>`, `<fillColor>`, `<effect>`, `<path-stroke>`, `<shadow>`, `<content>`.
  - Audio clips $\rightarrow$ `<audio src="..." inTime="..." outTime="..."><gain><kf .../></gain></audio>`.
  - Nulls & Cameras $\rightarrow$ `<nullobj id="..." type="perspective">` and `<camera parent="..." type="perspective"><fov value="..." /></camera>`.
  - Groups/Precomps $\rightarrow$ `<embedScene id="..." startTime="..." endTime="..." speed="..." fillType="intrinsic"><scene retime="off" retimeAdaptFPS="false">...</scene></embedScene>`.
- **Verified Effect ID Mapping Table:**
  - `motion_blur` $\rightarrow$ `com.alightcreative.effects.motionblur4` (`tune` float, `usePos` bool, `useScale` bool, `useAngle` bool)
  - `exposure_flash` $\rightarrow$ `com.alightcreative.effects.exposure` (`exposure` float, `gamma` float, `offset` float)
  - `gaussian_blur` $\rightarrow$ `com.alightcreative.effects.gaussianblur` (`strength` float)
  - `directional_blur` $\rightarrow$ `com.alightcreative.effects.dblur` (`strength` float, `angle` float)
  - `oscillate_shake` $\rightarrow$ `com.alightcreative.effects.oscillate3` (`direction` int, `angle` float, `freq` float, `mag` float, `type` int)
  - `swing_pendulum` $\rightarrow$ `com.alightcreative.effects.swing2` (`freq` float, `a1` float, `a2` float, `phase` float, `type` int)
  - `tiles_mirror` $\rightarrow$ `com.alightcreative.effects.tile` (`scale` float, `offset` vec2, `phase` float)
  - `hue_shift` $\rightarrow$ `com.alightcreative.effects.hueshift` (`hue` float)
  - `bright_contrast` $\rightarrow$ `com.alightcreative.effects.brightcont2` (`brightness` float, `contrast` float)
  - `long_shadow` $\rightarrow$ `com.alightcreative.effects.longshadow2` (`size`, `angle`, `color`, `alpha`, `solidity`, `fill`, `fade`, `fadeType`)
  - `dark_glow` $\rightarrow$ `com.alightcreative.effects.darkglow` (`strength`, `threshold`, `color`, `blend`, `alpha`)
  - `pixelate` $\rightarrow$ `com.alightcreative.effects.pixelate2` (`size`, `stretch`, `angle`, `vignette`, `screenSpace` **type="bool"**, `threshold`, `saturation`)
  - `wipe_transition` $\rightarrow$ `com.alightcreative.effects.wipe2` (`start`, `end`, `angle`, `feather`)
  - `chroma_key` $\rightarrow$ `com.alightcreative.effects.chromakey` (sub-keys `[VERIFY AGAINST LIVE EXPORT]`; headless uses FFmpeg `alphamerge`/`chromakey`)
- **Pre-Emit XML Validator Rules:**
  1. Parse emitted XML with `lxml.etree.fromstring` / `fast-xml-parser` to guarantee 100% balanced tags.
  2. Assert all color attributes match `^#[0-9a-fA-F]{8}$` (`#AARRGGBB`).
  3. Assert boolean `<property>` uses `type="bool"` (never `boolean`).
  4. Assert `<media duration>` == `asset.durationMs * 1000`.
  5. Reject any `<image>`, `<video>`, or `<stroke>` tags.
  6. For `hold` keyframes, emit a helper `<kf>` 1 frame prior (`t_prev = t - (1000/fps)/(endMs - startMs)`).

### 2.3 CapCut `draft_content.json` + `draft_meta_info.json` Compiler Specification

- **Mandatory Shell-Cloning Rule (CapCut 8.7–10.x):** Never build a CapCut project from a bare `{}` dict. Clone an app-authored empty draft shell from the target CapCut version, inject `materials`, `tracks`, `keyframe_graph_list`, and `duration`, and atomically synchronize `draft_content.json`, `draft_meta_info.json`, and any `Timelines/<main_id>/draft_info.json` mirror while CapCut is closed.
- **Exact Structural Rules:**
  1. All IDs (`id`, `material_id`, `extra_material_refs[]`, `draft_id`) must be **uppercase hyphenated UUID-4** with zero duplicates and zero dangling references.
  2. Register every imported media file in `draft_meta_info.json` $\rightarrow$ `draft_materials[0].value[]` using exact keys **`file_Path`** (capital P) and **`metetype`** (`"video" | "photo" | "music"`), and set a non-blank `local_material_id` on `materials.videos[]`.
  3. Text segments use **JSON-in-JSON** `materials.texts[].content` with `styles[].range` computed in **UTF-16 code units** (`len(text.encode('utf-16-le')) // 2`).
  4. Audio segments **must** have `"clip": null`; text segments **must** have `"source_timerange": null`.
  5. Masks go into `materials.common_mask[]` (or `common_masks[]` on JianYing 9.6+) using camelCase **`config.roundCorner`**.
  6. Speed ramps: constant speed uses `materials.speeds[]` (`mode: 0`, `speed: s`, `curve_speed: null`, `target_dur = source_dur / s`). Curve ramps (`mode: 1`) have unverified inner `curve_speed` keys (`[VERIFY AGAINST LIVE EXPORT]`), so for guaranteed playback the compiler pre-renders optical-flow velocity clips via FFmpeg and links them as `mode: 0` segments.

---

## 3. HEADLESS PRO RENDERING PIPELINE (FFMPEG + REMOTION + BLENDER)

### 3.1 Exact Mathematical Engine

1. **Cubic-Bezier Solver (Newton-Raphson + Bisection Fallback):**
   $$B_x(u) = 3(1-u)^2 u x_1 + 3(1-u)u^2 x_2 + u^3, \qquad B_y(u) = 3(1-u)^2 u y_1 + 3(1-u)u^2 y_2 + u^3$$
   Solve $B_x(u) = t$ for $u \in [0, 1]$ (8 Newton-Raphson iterations using $dB_x/du$, falling back to 16-step bisection if $|dB_x/du| < 10^{-6}$), then return $B_y(u)$.
2. **Speed Ramp Area-Under-Curve Integral:**
   For piecewise-linear speed curve points $(x_i, y_i)$ over source duration $S$:
   $$T_{\text{target}} = \sum_i \Delta T_i, \qquad \Delta T_i = \begin{cases} S \cdot \dfrac{\Delta x}{y_i} & y_i = y_{i+1} \\[8pt] S \cdot \dfrac{\Delta x}{\Delta y} \ln\!\left(\dfrac{y_{i+1}}{y_i}\right) & y_i \neq y_{i+1} \end{cases}$$
3. **3D Camera Pinhole Projection & Null Parenting:**
   $$M_{\text{local}} = T(\mathbf{p}) \cdot R_z(\theta_z) R_y(\theta_y) R_x(\theta_x) \cdot S(\mathbf{s}) \cdot T(-\mathbf{a}), \qquad M_{\text{world}} = M_{\text{parent\_world}} \cdot M_{\text{local}}$$
   $$d_{\text{css\_px}} = W \cdot \frac{\text{lens\_mm}}{\text{sensor\_width\_mm}} \quad (\text{horizontal fit})$$
4. **Motion Blur Exposure:**
   $$t_{\text{exposure}} = \frac{\text{shutterAngle}}{360^\circ} \cdot \frac{1}{\text{fps}} \implies \text{Blender } \texttt{motion\_blur\_shutter} = \frac{\text{shutterAngle}}{360}$$

### 3.2 Stage-by-Stage Headless Render Execution

1. **Stage A — Depth Segmentation / Alpha Matte Worker (Text Behind Subject):**
   - For any clip with `depthMasking.enabled === true`:
     - Extract clip frames or stream via Python (`rembg` BiRefNet / Robust Video Matting `RVM` / `SAM2` video predictor) to generate a synchronized grayscale alpha matte video (`matte_clipId.mp4`, same FPS & resolution).
     - Store `matteAssetId` in `mediaRegistry` so FFmpeg/Remotion composites: **BG Plate (`z=0`) $\rightarrow$ Text/3D Layer (`z=1`) $\rightarrow$ FG Subject + Matte (`z=2`)**.
2. **Stage B — Blender 4.4 / 5.x 3D Overlay Worker (`bpy`):**
   - Triggered for `overlay_3d` tracks, `model_3d_glb` (from Hunyuan3D/TRELLIS), or 3D camera flythroughs.
   - CLI: `blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python render_scene.py -- blueprint.json`.
   - Mandatory version-safe `bpy` settings:
     - `scene.render.engine = 'BLENDER_EEVEE' if bpy.app.version >= (5, 0, 0) else 'BLENDER_EEVEE_NEXT'`
     - `scene.render.film_transparent = True`, `scene.view_settings.view_transform = 'Standard'` (prevents `AgX` highlight washout on 2D overlays).
     - `img.media_type = 'IMAGE'` (guarded via `hasattr(img, "media_type")` for 5.0+), `img.file_format = 'PNG'`, `img.color_mode = 'RGBA'`.
     - F-Curve handles via `bpy_extras.anim_utils.action_get_channelbag_for_slot(action, slot)` (5.0+ Slotted Actions) with `action.fcurves` fallback for `<4.4`.
     - Encode PNG RGBA sequence to WebM VP9 Alpha: `ffmpeg -framerate 60 -i frame_%04d.png -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 24 overlay_3d.webm`.
3. **Stage C — Remotion v4.x Motion Graphics & Typography Renderer:**
   - Consumes `UniversalEditBlueprint` directly via `--props=blueprint.json`.
   - Renders `<OffthreadVideo>` clips, `Easing.bezier(...)` & `spring(...)` animations, CSS 3D `perspective: ${d_css_px}px` + `transformStyle: 'preserve-3d'`, `<HtmlInCanvasMotionBlur shutterAngle={180} samples={8}>`, and transparent WebM foreground cutouts.
4. **Stage D — FFmpeg Final Assembly, Optical-Flow Speed Ramps & Audio Ducking:**
   - **Optical-Flow Velocity Clip:** `ffmpeg -i in.mp4 -vf "minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,setpts=<expr>" -an vel_clip.mp4`
   - **Beat Zoom + Motion Blur (2× upscale eliminates `zoompan` jitter):** `scale=2160:3840,zoompan=z='...':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=60,tmix=frames=5:weights='1 2 3 4 5'`
   - **Text-Behind-Subject Matte Composite:**
     `[0:v][1:v]overlay=0:0[bg_txt];[2:v]format=rgba[fg];[3:v]format=gray[m];[fg][m]alphamerge[cut];[bg_txt][cut]overlay=0:0:shortest=1[vout]`
   - **Multi-Track Audio Mixing & Sidechain Ducking:**
     `[1:a]adelay=500:all=1,afade=t=in:st=0:d=0.05[vo];[2:a]adelay=1500:all=1[sfx];[vo][sfx]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,asplit=2[sc][bus];[0:a]afade=t=in:st=0:d=0.5[bgm];[bgm][sc]sidechaincompress=threshold=0.03:ratio=6:attack=15:release=300:makeup=1:knee=2.83[duck];[duck][bus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`
   - **Final Deliverable Encode:** `-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart final_edit.mp4`.

---

## 4. AUTONOMOUS "PRO EDIT" INTELLIGENCE RULES (ZERO-PROMPT AUTO MODE)

When a user uploads raw media and either leaves the prompt blank or clicks **"Auto Pro-Level Edit"**, the backend executes this deterministic + AI intelligence pipeline without asking for manual trim points:

1. **Automated Audio Energy & Beat Segmentation (Python):**
   - Run `librosa.beat.beat_track` (`float(np.atleast_1d(tempo)[0])`) + `librosa.feature.rms` (or zero-ML `ffmpeg -f f32le pipe:1` + NumPy spectral flux fallback).
   - Classify timeline into 3 structural zones: **Intro/Build-up** (pre-first drop peak, RMS < 75th percentile), **Main Drop / Velocity Section** (highest RMS density), and **Outro** (final 1.5s fade).
2. **Automated Visual Shot & Subject Analysis:**
   - Run FFmpeg scene-change detection (`select='gt(scene,0.35)',showinfo`) to split long uploaded videos into clean candidate shots.
   - Sample 1 midpoint frame per shot; run lightweight subject/face detector (MediaPipe / YOLO / Gemini Flash Vision) to extract `subjectBBox` and motion score. Discard blurry, black, or duplicate shots.
3. **Pro-Edit Pacing & Effect Ruleset (Injected into AI Director System Prompt):**
   - **Build-up Zone:** Cut every 4 beats (1 bar); gentle slow push-in zoom (`1.0 -> 1.12`, `bezier [0.42, 0, 0.58, 1]`), subtle exposure darken + vignette.
   - **Drop Impact Frame (Highest RMS Peak):** Trigger hard beat-cut + **Text-Behind-Subject** hero title (`depthMasking.enabled = true`, 3-layer BG/Text/FG stack) + **Exposure Flash** (`0.95 -> 0.0` over 300 ms, `bezier [0, 0, 0.2, 1]`) + **Beat-Punch Zoom** (`1.35 -> 1.0`) + **Motion Blur (`shutterAngle=180`)** + whoosh/bass-drop SFX (`adelay` synced to drop ms).
   - **Velocity Zone:** Cut every 2 beats (or every 1 beat on high-energy phonk drops); alternate optical-flow velocity speed ramps (`2.5x -> 0.4x -> 1.0x`) with subtle `oscillate_shake` (`freq: 3.0, mag: 12`) and `3D camera dolly/tilt` null keyframes.
   - **Subject-Safe Framing:** Never center text directly over `subjectBBox` unless `depthMasking.enabled === true`; otherwise place typography in the highest-contrast open quadrant with `long_shadow` or `dark_glow`.
   - **Audio Polish:** Automatically apply `afade` out on the final 1.0s and `sidechaincompress` ducking if voiceover/dialogue audio is detected.

## VERIFIED PRIMARY REFERENCES (BARE URLS)
- https://github.com/cutefishaep/OpenFishTools/blob/main/changelog.md
- https://raw.githubusercontent.com/Bli-AIk/amproj/main/src/schema/types/layers.rs
- https://github.com/Bli-AIk/bevy_alight_motion/issues/16
- https://github.com/renezander030/capcut-cli/blob/master/docs/version-support.md
- https://github.com/Davidb-2107/capcut-cli-david/blob/master/test-fixtures/fixtures/effects-draft.json
- https://github.com/GuanYixuan/pyCapCut
- https://ae-scripting.docsforadobe.dev/
- https://www.remotion.dev/docs/remotion
- https://docs.blender.org/api/current/bpy.types.RenderSettings.html
- https://ffmpeg.org/ffmpeg-filters.html
- https://librosa.org/doc/latest/api/generated/librosa.beat.beat_track.html
=== END FILE 1 ===
