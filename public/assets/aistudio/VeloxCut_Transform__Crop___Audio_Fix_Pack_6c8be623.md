# VELOXCUT AI — TRANSFORM/SCALE FIX, CROP TOOL, KEYFRAME SNAP & FULL-SCREEN CAPCUT AUDIO PICKER

---

## MASTER PROMPT (FOR AI STUDIO — READ & EXECUTE EVERYTHING BELOW)

Read this entire file carefully before editing any code. Preserve all existing VeloxCut AI features (Firebase Auth, BYOK Vault, LaunchIntroSplash, AI Edit, AI Projects, Offline Export Engine, Export Animation, Custom LUTs, 60fps WebGL2 Preview, Contain-fit media). Fix these 5 exact issues cleanly:

1. **FIX `TRANSFORM` (`Scale`, `Rotate`, `Flip X`, `Flip Y`, `Reset`) & AUDIT NON-WORKING BUTTONS:**
   - **Bug:** Moving the `Scale` slider inside `TRANSFORM` currently does nothing to the video/image on `PreviewStage`.
   - **Fix:** Bind `Scale` (`0.1` to `5.0`), `Rotate` (`-180°` to `+180°`), `Flip X` (`scaleX: -1`), `Flip Y` (`scaleY: -1`), and `Reset` directly to the active clip's live transform state AND WebGL2 shader uniforms (`u_scale`, `u_rotation`, `u_flipX`, `u_flipY`).
   - If the active clip has keyframes, changing `Scale` / `Rotate` / `Flip` MUST immediately update the keyframe at `playheadMs` (or auto-insert one) so the preview reflects the change at 60fps.
   - **Button Audit:** Verify that every button in the clip toolbar (`Split`, `Speed`, `Animation`, `Delete`, `Volume`, `Opacity`, `Mask`, `Blend`, `Chroma Key`, `Transform`, `Crop`, `Duplicate`, `Freeze`, `Reverse`) is wired to a real working handler—no dead/no-op buttons.

2. **ADD CAPCUT-STYLE `CROP` TOOL (`src/components/editor/CropModal.tsx`):**
   - Add a **`Crop`** button inside the clip toolbar (next to `Transform`).
   - Tapping `Crop` opens a clean full-screen dark CapCut Crop view over the active clip:
     - Draggable 4-corner white crop frame with rule-of-thirds grid lines.
     - Quick Aspect Ratio presets at the bottom: `Free`, `9:16`, `1:1`, `16:9`, `4:5`, `3:4` + `Rotate 90°` and `Reset`.
     - Saving stores normalized crop bounds (`crop: { x, y, width, height }` in `0..1`) on the clip and applies them in BOTH `PreviewStage` (WebGL2 UV crop) and `localVideoExporter.ts`.

3. **FIX KEYFRAME MAGNETIC SNAP & `-` DELETE TOLERANCE:**
   - **Bug:** The keyframe button (`◇+`) only turns into `◆-` on the exact millisecond of a keyframe; moving even 1 pixel beside it switches it back to `◇+`, making it hard to delete or edit an existing keyframe.
   - **Fix:**
     - Increase the keyframe hit-tolerance from `40ms` to **`150ms` (or `±12px` based on current timeline zoom scale)**.
     - Whenever the user stops scrubbing within `±150ms` of an existing keyframe, **magnetically snap** `playheadMs` onto `keyframe.timeMs` and highlight the button as **`◆-`** (Delete Keyframe) in bright gold/cyan.
     - Also allow tapping directly on any yellow/gold diamond (`◆`) on the timeline clip to jump `playheadMs` straight to that keyframe.

4. **UPGRADE `AUDIO & SFX` TO FULL-SCREEN CAPCUT SOUNDS & DEVICE MP3 PICKER (`src/components/editor/FullScreenAudioPicker.tsx`):**
   - Replace the small bottom-sheet `AUDIO & SFX` panel with a **Full-Screen CapCut-style Sounds Overlay** (`fixed inset-0 z-50 bg-[#0D0D10]`).
   - **Top Tabs:**
     1. **`App Music & SFX`** — Built-in royalty-free tracks & SFX (Phonk, Cinematic, Beats, Risers, Impacts) organized by category pills.
     2. **`From Device`** — Prominent `"Select Music from Device (.mp3 / .wav / .m4a)"` button (`<input type="file" accept="audio/*" multiple />`) that persists picked audio files into IndexedDB (`mediaBlobStore`) and displays them in a clean scrollable list with track name & duration.
     3. **`Beat Auto-Detect`** — Existing beat detection tool.
   - **Exact CapCut Tap-to-Preview + `+` Add Behavior:**
     - Tapping any music/MP3 row immediately **plays/pauses a live audio preview** right inside the picker (with an animated equalizer/playing indicator).
     - Right beside the currently active/selected row, show a bright **`+`** (Add to Timeline) button. Tapping **`+`** adds that audio track onto the Audio Track at the current `playheadMs`, closes the picker, and returns to the editor.

---

## Path - `src/engine/keyframeSnapHelper.ts`

```ts
import { Keyframe } from '../types/capcutEditor';

/**
 * Finds the nearest keyframe within a zoom-aware tolerance (default 150ms or ±12px).
 * Ensures the ◇+ button reliably switches to ◆- when near a keyframe.
 */
export function findNearestKeyframe(
  keyframes: Keyframe[],
  clipLocalTimeMs: number,
  pixelsPerSecond = 64
): Keyframe | null {
  if (!keyframes || keyframes.length === 0) return null;

  // At least 150ms tolerance, or ±12px worth of time at current zoom
  const pxToleranceMs = (12 / Math.max(16, pixelsPerSecond)) * 1000;
  const toleranceMs = Math.max(150, pxToleranceMs);

  let closest: Keyframe | null = null;
  let minDiff = Infinity;

  for (const kf of keyframes) {
    const diff = Math.abs(kf.timeMs - clipLocalTimeMs);
    if (diff <= toleranceMs && diff < minDiff) {
      minDiff = diff;
      closest = kf;
    }
  }
  return closest;
}
```

---

## Path - `src/components/editor/FullScreenAudioPicker.tsx`

```tsx
import React, { useEffect, useRef, useState } from 'react';

export interface AudioLibraryTrack {
  id: string;
  name: string;
  artist: string;
  durationSec: number;
  src: string;
  source: 'app' | 'device';
}

interface FullScreenAudioPickerProps {
  open: boolean;
  appTracks: AudioLibraryTrack[];
  deviceTracks: AudioLibraryTrack[];
  onImportDeviceAudio: (files: File[]) => Promise<AudioLibraryTrack[]>;
  onAddTrackToTimeline: (track: AudioLibraryTrack) => void;
  onClose: () => void;
}

export const FullScreenAudioPicker: React.FC<FullScreenAudioPickerProps> = ({
  open,
  appTracks,
  deviceTracks,
  onImportDeviceAudio,
  onAddTrackToTimeline,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'app' | 'device'>('app');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
    }
  }, [open]);

  if (!open) return null;

  const list = activeTab === 'app' ? appTracks : deviceTracks;

  const handleTogglePreview = (track: AudioLibraryTrack) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    const player = audioRef.current;

    if (playingId === track.id) {
      player.pause();
      setPlayingId(null);
      return;
    }

    player.src = track.src;
    player.currentTime = 0;
    player.play().catch(() => {});
    setPlayingId(track.id);
    player.onended = () => setPlayingId(null);
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      await onImportDeviceAudio(files);
      setActiveTab('device');
    }
    e.target.value = '';
  };

  const formatDur = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-[90] bg-[#0B0B0E] text-white flex flex-col select-none">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
        <button onClick={onClose} className="text-zinc-300 text-lg px-2">
          ←
        </button>
        <h2 className="text-sm font-bold tracking-wide">Sounds</h2>
        <div className="w-8" />
      </header>

      {/* CapCut-Style Top Source Tabs */}
      <div className="grid grid-cols-2 gap-2 px-4 pt-3 pb-2">
        <button
          onClick={() => setActiveTab('app')}
          className={`py-2.5 rounded-xl text-xs font-bold border transition ${
            activeTab === 'app'
              ? 'bg-amber-500/15 border-amber-400 text-amber-200'
              : 'bg-white/5 border-white/5 text-zinc-400'
          }`}
        >
          App Music & SFX
        </button>
        <button
          onClick={() => setActiveTab('device')}
          className={`py-2.5 rounded-xl text-xs font-bold border transition ${
            activeTab === 'device'
              ? 'bg-amber-500/15 border-amber-400 text-amber-200'
              : 'bg-white/5 border-white/5 text-zinc-400'
          }`}
        >
          From Device (MP3)
        </button>
      </div>

      {/* Prominent Select From Device Button */}
      <div className="px-4 py-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a"
          multiple
          className="hidden"
          onChange={handlePickFiles}
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-dashed border-amber-400/40 text-xs font-semibold text-amber-200 flex items-center justify-center gap-2"
        >
          <span>📂</span>
          <span>Select Music / MP3 from Device</span>
        </button>
      </div>

      {/* Scrollable Track List (Tap to Preview, + to Add to Timeline) */}
      <div className="flex-1 overflow-y-auto px-4 py-2 space-y-2">
        {list.length === 0 ? (
          <div className="text-center text-xs text-zinc-500 py-14">
            No device audio imported yet. Tap &quot;Select Music / MP3 from Device&quot; above.
          </div>
        ) : (
          list.map((track) => {
            const isPlaying = playingId === track.id;
            return (
              <div
                key={track.id}
                onClick={() => handleTogglePreview(track)}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                  isPlaying
                    ? 'bg-amber-500/10 border-amber-400/50'
                    : 'bg-[#141419] border-white/5 hover:bg-[#1B1B22]'
                }`}
              >
                {/* Play / Pause Badge */}
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                    isPlaying
                      ? 'bg-gradient-to-tr from-amber-500 to-rose-500 text-black'
                      : 'bg-white/10 text-white'
                  }`}
                >
                  {isPlaying ? '❚❚' : '▶'}
                </div>

                {/* Track Info */}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{track.name}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {track.artist} • {formatDur(track.durationSec)}
                  </div>
                </div>

                {/* CapCut "+" Add to Timeline Button */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (audioRef.current) audioRef.current.pause();
                    setPlayingId(null);
                    onAddTrackToTimeline(track);
                    onClose();
                  }}
                  title="Add to Timeline"
                  className="w-9 h-9 rounded-full bg-gradient-to-tr from-amber-400 to-rose-500 text-black font-black text-lg flex items-center justify-center flex-shrink-0 active:scale-95 transition"
                >
                  +
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
```