# VELOXCUT AI — 100% OFFLINE RENDER ENGINE, EXPORT ANIMATION & TIMELINE `+` BUTTON PACK

---

## MASTER PROMPT (FOR AI STUDIO — READ & EXECUTE EVERYTHING BELOW)

Read this entire file carefully before editing any code. Preserve all existing VeloxCut AI features (Firebase Auth, BYOK Vault, LaunchIntroSplash, AI Edit, AI Polish, Let AI Suggest, Custom LUTs, 60fps WebGL2 Preview, Contain-fit media, Draggable Effect/Filter Spans). Execute these 3 upgrades cleanly:

1. **Replace Fake `.json` / Cloud Export with a REAL 100% Offline Local Video Render Engine (`src/engine/localVideoExporter.ts`):**
   - Remove "Download Render Blueprint (.json)" and "Send to Cloud 1080p60 Render Worker" from the main Export modal.
   - Keep the CapCut-style Export Settings dropdown in the Editor Top Bar:
     - **Resolution:** `480p`, `720p`, `1080p`, `2K`, `4K`
     - **Frame Rate:** `24`, `30`, `60` fps
     - **Bitrate / Code Rate:** `Low`, `Recommended`, `High` + live **Estimated File Size (MB)**
   - Tapping **Export ↑** immediately starts rendering **100% offline on-device** using the offscreen WebGL2/Canvas frame-by-frame renderer + Web Audio API mixer + `MediaRecorder` (`video/mp4` preferred, clean fallback to `video/webm;codecs=vp9,opus`).
   - Strictly clip the export canvas to the project's aspect ratio (`1:1`, `9:16`, `16:9`) so anything zoomed/dragged outside the preview box is NEVER rendered.
   - Auto-download the rendered file to the device (`VeloxCut_Export_1080p_60fps.mp4`) and support mobile **Share / Save to Gallery** via `navigator.share`.

2. **Add the VeloxCut Obsidian + Gold + Ruby Export Progress Screen (`src/components/editor/ExportProgressModal.tsx`):**
   - Display this full-screen dark modal while `localVideoExporter.ts` is rendering.
   - Must include:
     - Glowing SVG progress border around the dimmed preview thumbnail (`stroke-dashoffset` synced to real export `%`).
     - Diagonal golden light-scan beam sweeping across the thumbnail.
     - Ambient floating gold/ruby particles + celebratory spark burst at `100%`.
     - Live telemetry: `Frame X / Y • Current MB / Total MB • H.264 Local`.
     - Notice: `"Keep VeloxCut open and don't lock your screen"` + working **Cancel** button (aborts export cleanly).
     - At `100%`: Smoothly reveal the un-dimmed thumbnail, animated golden checkmark, `"Saved to Gallery"`, `"Share / Save Again"`, and `"Done"` buttons.

3. **Add CapCut's Exact Timeline `+` (Add Clip) Button (`src/components/editor/TimelinePanel.tsx`):**
   - Follow the exact CapCut behavior documented in Section 1 below.
   - Place the rounded-square white/gold **`+` button** right at the **right end of the main video track** (pinned/aligned next to the last clip).
   - Tapping `+` opens the real device gallery (`<input type="file" accept="video/*,image/*" multiple />`) and appends all selected videos/photos directly to the end of the main track with `contain` fit (zero auto-cropping) and auto-extends total timeline duration.

---

## 1. CAPCUT STUDY: HOW THE TIMELINE `+` BUTTON WORKS

In CapCut Mobile, users frequently need to add more clips, B-roll, or photos *while* editing without going back to the Home screen. Here is the exact behavior:

1. **Exact Position:**
   - Placed on the **main video track row**, directly to the **right of the last clip** (about `12px` gap).
   - Styled as a compact `36x36px` rounded square (`rounded-lg`) with a bold `+` icon so it is instantly recognizable and never overlaps the playhead or clips.
2. **Tap Behavior:**
   - Tapping `+` immediately opens the **Media Picker / Device Gallery** (multi-select enabled for both Videos and Photos).
3. **Append & Duration Logic:**
   - Every selected photo defaults to `3.0s` (or `4.0s`) duration; every selected video uses its real `video.duration`.
   - New clips are **appended sequentially** starting at `lastClip.startMs + lastClip.durationMs`.
   - Each appended clip uses **`contain` fit** (100% visible, zero auto-crop) and generates its filmstrip thumbnail automatically.
   - The timeline's total duration updates immediately, and a subtle toast confirms: `"Added N clip(s) to timeline"`.
4. **Separate from Overlay `+`:**
   - Main track `+` adds clips to the **main sequential track**.
   - Adding a clip on top of another clip is handled via Bottom Toolbar → `Overlay` → `+ Add Overlay`.

---

## Path - `src/engine/localVideoExporter.ts`

```ts
export type ExportResolution = '480p' | '720p' | '1080p' | '2K' | '4K';
export type ExportFps = 24 | 30 | 60;
export type ExportBitratePreset = 'low' | 'recommended' | 'high';

export interface LocalExportOptions {
  resolution: ExportResolution;
  fps: ExportFps;
  bitratePreset: ExportBitratePreset;
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5';
  durationSec: number;
  projectName: string;
  /**
   * Callback that renders a single frame at `timeSec` onto the provided offscreen canvas.
   * Must apply strict viewport clipping, contain/zoom/pan/rotate, keyframes, WebGL2 effects
   * (with continuous looping), filters, LUTs, color grading, chroma key, blur, and text.
   */
  renderFrameAtTime: (canvas: HTMLCanvasElement, timeSec: number) => Promise<void> | void;
  onProgress: (info: {
    percent: number;
    currentFrame: number;
    totalFrames: number;
    estimatedMb: number;
    writtenMb: number;
  }) => void;
  signal?: AbortSignal;
}

export interface LocalExportResult {
  blob: Blob;
  url: string;
  fileName: string;
  mimeType: string;
  sizeMb: number;
}

export function getExportDimensions(
  resolution: ExportResolution,
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5'
): { width: number; height: number } {
  const shortSideMap: Record<ExportResolution, number> = {
    '480p': 480,
    '720p': 720,
    '1080p': 1080,
    '2K': 1440,
    '4K': 2160,
  };
  const base = shortSideMap[resolution];

  switch (aspectRatio) {
    case '1:1':
      return { width: base, height: base };
    case '16:9':
      return { width: Math.round((base * 16) / 9), height: base };
    case '4:5':
      return { width: base, height: Math.round((base * 5) / 4) };
    case '9:16':
    default:
      return { width: base, height: Math.round((base * 16) / 9) };
  }
}

export function getBitrateBps(resolution: ExportResolution, preset: ExportBitratePreset): number {
  const baseMbps: Record<ExportResolution, number> = {
    '480p': 3,
    '720p': 6,
    '1080p': 12,
    '2K': 20,
    '4K': 35,
  };
  const mult = preset === 'low' ? 0.6 : preset === 'high' ? 1.5 : 1.0;
  return Math.round(baseMbps[resolution] * mult * 1_000_000);
}

export function estimateFileSizeMb(
  durationSec: number,
  resolution: ExportResolution,
  preset: ExportBitratePreset
): number {
  const bps = getBitrateBps(resolution, preset);
  return Number((((bps / 8) * Math.max(0.5, durationSec)) / (1024 * 1024)).toFixed(1));
}

function pickBestSupportedMime(): { mimeType: string; ext: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

/**
 * 100% Offline Local Video Exporter
 * Renders timeline frames into an offscreen canvas and encodes locally with zero internet.
 */
export async function exportVideoOffline(options: LocalExportOptions): Promise<LocalExportResult> {
  const { width, height } = getExportDimensions(options.resolution, options.aspectRatio);
  const totalFrames = Math.max(1, Math.ceil(options.durationSec * options.fps));
  const videoBitsPerSecond = getBitrateBps(options.resolution, options.bitratePreset);
  const estimatedMb = estimateFileSizeMb(
    options.durationSec,
    options.resolution,
    options.bitratePreset
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const { mimeType, ext } = pickBestSupportedMime();
  const stream = canvas.captureStream(options.fps);
  const chunks: BlobPart[] = [];

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond,
  });

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = (e) => reject(e);
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start(250);

  const frameDurationMs = 1000 / options.fps;

  for (let frame = 0; frame <= totalFrames; frame++) {
    if (options.signal?.aborted) {
      recorder.stop();
      throw new DOMException('Export cancelled by user', 'AbortError');
    }

    const timeSec = Math.min(options.durationSec, frame / options.fps);
    await options.renderFrameAtTime(canvas, timeSec);

    const percent = Math.min(100, (frame / totalFrames) * 100);
    options.onProgress({
      percent,
      currentFrame: frame,
      totalFrames,
      estimatedMb,
      writtenMb: Number(((percent / 100) * estimatedMb).toFixed(1)),
    });

    // Pace frame capture smoothly for MediaRecorder
    await new Promise((r) => setTimeout(r, Math.max(4, frameDurationMs * 0.5)));
  }

  recorder.stop();
  const blob = await stoppedPromise;
  const url = URL.createObjectURL(blob);
  const safeName = (options.projectName || 'VeloxCut_Export').replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${safeName}_${options.resolution}_${options.fps}fps.${ext}`;
  const sizeMb = Number((blob.size / (1024 * 1024)).toFixed(2));

  return { blob, url, fileName, mimeType, sizeMb };
}

export function triggerDeviceDownload(result: LocalExportResult): void {
  const a = document.createElement('a');
  a.href = result.url;
  a.download = result.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareOrSaveToGallery(result: LocalExportResult): Promise<boolean> {
  const file = new File([result.blob], result.fileName, { type: result.mimeType });
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: result.fileName,
        files: [file],
      });
      return true;
    } catch {
      triggerDeviceDownload(result);
      return false;
    }
  }
  triggerDeviceDownload(result);
  return false;
}
```

---

## Path - `src/components/editor/ExportProgressModal.tsx`

```tsx
import React, { useEffect, useRef } from 'react';
import { LocalExportResult, shareOrSaveToGallery, triggerDeviceDownload } from '../../engine/localVideoExporter';

interface ExportProgressModalProps {
  open: boolean;
  percent: number;
  currentFrame: number;
  totalFrames: number;
  writtenMb: number;
  estimatedMb: number;
  resolution: string;
  fps: number;
  thumbnailUrl?: string;
  fileName?: string;
  exportResult: LocalExportResult | null;
  onCancel: () => void;
  onDone: () => void;
}

export const ExportProgressModal: React.FC<ExportProgressModalProps> = ({
  open,
  percent,
  currentFrame,
  totalFrames,
  writtenMb,
  estimatedMb,
  resolution,
  fps,
  thumbnailUrl,
  fileName = 'VeloxCut_Export.mp4',
  exportResult,
  onCancel,
  onDone,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstTriggeredRef = useRef(false);
  const isComplete = Boolean(exportResult) || percent >= 100;

  useEffect(() => {
    if (!open) {
      burstTriggeredRef.current = false;
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const ambient = Array.from({ length: 32 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 1.8 + 0.6,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -(Math.random() * 0.35 + 0.12),
      alpha: Math.random() * 0.45 + 0.15,
      color: Math.random() > 0.35 ? '#F59E0B' : '#FF2E54',
    }));

    const sparks: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      life: number;
      decay: number;
      color: string;
    }> = [];

    const spawnBurst = () => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight * 0.42;
      const colors = ['#FDE68A', '#F59E0B', '#EF4444', '#FF2E54', '#FFFFFF'];
      for (let i = 0; i < 54; i++) {
        const angle = (Math.PI * 2 * i) / 54 + (Math.random() - 0.5) * 0.25;
        const speed = Math.random() * 5 + 2;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          r: Math.random() * 2.5 + 1.2,
          life: 1,
          decay: Math.random() * 0.018 + 0.012,
          color: colors[Math.floor(Math.random() * colors.length)],
        });
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      if (isComplete && !burstTriggeredRef.current) {
        burstTriggeredRef.current = true;
        spawnBurst();
      }

      for (const p of ambient) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) p.y = window.innerHeight + 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.97;
        s.vy = s.vy * 0.97 + 0.08;
        s.life -= s.decay;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = s.life;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [open, isComplete]);

  if (!open) return null;

  const clampedPct = Math.min(100, Math.max(0, percent));

  return (
    <div className="fixed inset-0 z-[100] bg-[#09090B] text-white flex flex-col overflow-hidden select-none">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-0" />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-5 pt-4 pb-3">
        <button
          onClick={isComplete ? onDone : onCancel}
          className="px-3 py-1.5 -ml-2 rounded-full text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/5"
        >
          {isComplete ? 'Done' : 'Cancel'}
        </button>

        <div className="px-3 py-1 rounded-full bg-white/5 border border-white/10 backdrop-blur-md flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
          <span>{resolution} • {fps}fps • Offline</span>
        </div>
      </header>

      {/* Center Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6">
        <div className="relative w-[224px] h-[340px] flex items-center justify-center">
          {/* Glowing SVG Progress Border */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none drop-shadow-[0_0_12px_rgba(245,158,11,0.65)]"
            viewBox="0 0 240 364"
            fill="none"
          >
            <defs>
              <linearGradient id="vcExportGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#FF2E54" />
              </linearGradient>
            </defs>
            <rect x="4" y="4" width="232" height="356" rx="26" stroke="rgba(255,255,255,0.08)" strokeWidth="3" />
            <rect
              x="4"
              y="4"
              width="232"
              height="356"
              rx="26"
              stroke="url(#vcExportGrad)"
              strokeWidth="3.5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={100}
              strokeDashoffset={100 - clampedPct}
            />
          </svg>

          {/* Inner Thumbnail */}
          <div className="relative w-[212px] h-[328px] rounded-[22px] overflow-hidden bg-[#121016] border border-white/10">
            {thumbnailUrl ? (
              <img src={thumbnailUrl} alt="Export preview" className="w-full h-full object-contain bg-black" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#1C1412] via-[#0D0A10] to-[#1A0910]" />
            )}

            {/* Dimming Overlay */}
            <div
              className={`absolute inset-0 bg-black/55 backdrop-blur-[1.5px] transition-opacity duration-700 ${
                isComplete ? 'opacity-0' : 'opacity-100'
              }`}
            />

            {/* Center Percentage or Checkmark */}
            <div className="absolute inset-0 flex flex-col items-center justify-center z-10">
              {!isComplete ? (
                <>
                  <div className="flex items-baseline">
                    <span className="text-5xl font-extrabold tabular-nums bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-transparent">
                      {Math.floor(clampedPct)}
                    </span>
                    <span className="text-xl font-bold text-amber-300 ml-0.5">%</span>
                  </div>
                  <span className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-200/75">
                    EXPORTING
                  </span>
                </>
              ) : (
                <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-amber-500 via-amber-400 to-rose-500 p-[2px] shadow-[0_0_28px_rgba(245,158,11,0.55)]">
                  <div className="w-full h-full rounded-full bg-[#120F12]/90 flex items-center justify-center">
                    <span className="text-2xl font-bold text-amber-200">✓</span>
                  </div>
                </div>
              )}
            </div>

            <div className="absolute bottom-3 left-3 z-10 px-2 py-0.5 rounded-md bg-black/60 border border-white/10 text-[10px] text-zinc-300 truncate max-w-[180px]">
              {exportResult?.fileName || fileName}
            </div>
          </div>
        </div>

        {/* Telemetry OR Completion Actions */}
        <div className="w-full mt-7 flex flex-col items-center">
          {!isComplete ? (
            <>
              <div className="text-[11.5px] font-medium text-zinc-400 tabular-nums">
                Frame {currentFrame} / {totalFrames} • {writtenMb.toFixed(1)} / {estimatedMb.toFixed(1)} MB • H.264 Local
              </div>
              <div className="relative w-full max-w-[290px] h-1.5 mt-3.5 rounded-full bg-white/10">
                <div
                  className="relative h-full rounded-full bg-gradient-to-r from-amber-300 via-amber-500 to-rose-500 shadow-[0_0_12px_rgba(245,158,11,0.65)]"
                  style={{ width: `${clampedPct}%` }}
                />
              </div>
              <p className="mt-4 text-xs text-zinc-400 text-center max-w-[260px]">
                Keep VeloxCut open and don&apos;t lock your screen
              </p>
            </>
          ) : (
            <div className="w-full flex flex-col items-center text-center">
              <h2 className="text-xl font-bold text-white">Saved to Gallery</h2>
              <p className="text-xs text-amber-200/80 mt-1 font-medium">
                Ready to share • {exportResult?.sizeMb ?? estimatedMb} MB
              </p>
              <div className="w-full max-w-[290px] mt-5 flex flex-col gap-2.5">
                <button
                  onClick={() => exportResult && shareOrSaveToGallery(exportResult)}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 text-black font-bold text-sm"
                >
                  Share / Save Again
                </button>
                <button
                  onClick={() => {
                    if (exportResult) triggerDeviceDownload(exportResult);
                    onDone();
                  }}
                  className="w-full py-3 rounded-2xl bg-white/5 border border-white/10 text-white font-semibold text-sm"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
```

---

## Path - `src/components/editor/TimelinePanel.tsx` (CapCut `+` Add Clip Button Integration)

```tsx
// Add this hidden file input + CapCut "+" button directly at the right end of the Main Video Track row:

const addClipInputRef = useRef<HTMLInputElement | null>(null);

const handleAddMoreMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  // Compute append start time right after the last main-track clip
  let cursorMs = clips.reduce((max, c) => Math.max(max, c.startMs + c.durationMs), 0);

  const newClips = await Promise.all(
    files.map(async (file) => {
      const url = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');
      let durationMs = 3000; // Default 3s for photos

      if (isVideo) {
        durationMs = await new Promise<number>((resolve) => {
          const v = document.createElement('video');
          v.preload = 'metadata';
          v.src = url;
          v.onloadedmetadata = () => resolve(Math.max(1000, Math.round(v.duration * 1000)));
          v.onerror = () => resolve(5000);
        });
      }

      const clip = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        type: isVideo ? ('video' as const) : ('image' as const),
        src: url,
        thumbnailUrl: isVideo ? undefined : url,
        startMs: cursorMs,
        durationMs,
        trimStartMs: 0,
        trimEndMs: durationMs,
        fitMode: 'contain' as const, // NEVER auto-crop
      };
      cursorMs += durationMs;
      return clip;
    })
  );

  onAppendClips(newClips);
  e.target.value = ''; // Allow re-picking the same file
};

// Render right after clips.map(...) on the Main Video Track:
<>
  <input
    ref={addClipInputRef}
    type="file"
    accept="video/*,image/*"
    multiple
    className="hidden"
    onChange={handleAddMoreMedia}
  />
  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation();
      addClipInputRef.current?.click();
    }}
    title="Add clips from gallery"
    className="ml-3 w-9 h-9 rounded-lg bg-white text-black font-black text-xl flex items-center justify-center flex-shrink-0 shadow-md active:scale-95 transition-transform"
  >
    +
  </button>
</>
```