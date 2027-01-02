/**
 * VeloxCut AI — Full-Screen CapCut-Style Audio & Sounds Picker
 * Tabs:
 *   1. App Music & SFX (built-in procedural Phonk, Cinematic, Beats, Risers, Impacts — zero dead links!)
 *   2. From Device (real MP3/WAV/M4A picker persisted in IndexedDB VeloxCutMediaBlobDB)
 *   3. Beat Auto-Detect (auto places 128 BPM beat markers onto the audio track)
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bookmark,
  FileAudio,
  FolderOpen,
  FolderSearch,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  X,
} from "lucide-react";
import type { BuiltinSfxId } from "../../types/editor";
import {
  BUILTIN_SFX_PACK,
  playSynthSfx,
} from "../../lib/sfxPreview";
import {
  KEY_FAVORITE_SOUNDS,
  loadStringList,
  toggleStringInList,
} from "../../lib/studioStorage";
import { runAudioCopyrightCheck } from "../../engine/audioVoiceEngine";
import { isAudioFile } from "../../engine/mediaProbe";
import {
  deleteMediaBlob,
  generateMediaId,
  getOrCreateMediaObjectUrl,
  listDeviceAudioFromDb,
  registerLiveObjectUrl,
  saveMediaBlob,
} from "../../engine/mediaBlobStore";

export interface AppAudioCatalogItem {
  id: string;
  title: string;
  subtitle: string;
  category: "Phonk" | "Cinematic" | "Beats" | "Risers" | "Impacts";
  durationSec: number;
  bpm?: number;
  sfxId?: BuiltinSfxId;
  synthLoopKind?: "phonk" | "cinematic" | "beats";
}

export interface DeviceAudioLibraryItem {
  mediaId: string;
  name: string;
  durationSec: number;
  sizeBytes: number;
  addedAt: number;
}

const DEVICE_AUDIO_STORAGE_KEY = "veloxcut_device_audio_lib_v1";

const APP_AUDIO_CATALOG: AppAudioCatalogItem[] = [
  {
    id: "trk_phonk_drift",
    title: "Midnight Drift Phonk",
    subtitle: "Cowbell · Heavy 808 · 138 BPM",
    category: "Phonk",
    durationSec: 12,
    bpm: 138,
    synthLoopKind: "phonk",
  },
  {
    id: "trk_phonk_turbo",
    title: "Turbo Overdrive",
    subtitle: "Distorted Bass · Fast Hats · 146 BPM",
    category: "Phonk",
    durationSec: 10,
    bpm: 146,
    synthLoopKind: "phonk",
  },
  {
    id: "trk_cine_horizon",
    title: "Obsidian Horizon",
    subtitle: "Wide Brass Pad · Deep Pulse",
    category: "Cinematic",
    durationSec: 14,
    bpm: 92,
    synthLoopKind: "cinematic",
  },
  {
    id: "trk_cine_trailer",
    title: "Amber Trailer Tension",
    subtitle: "Rising Drone · Sub Heartbeat",
    category: "Cinematic",
    durationSec: 12,
    bpm: 100,
    synthLoopKind: "cinematic",
  },
  {
    id: "trk_beat_bounce",
    title: "Velocity Trap Bounce",
    subtitle: "Crisp Snare · Rolling Hats · 128 BPM",
    category: "Beats",
    durationSec: 10,
    bpm: 128,
    synthLoopKind: "beats",
  },
  {
    id: "trk_beat_reels",
    title: "Clean Edit Groove",
    subtitle: "Punchy Kick · Warm Sub · 120 BPM",
    category: "Beats",
    durationSec: 10,
    bpm: 120,
    synthLoopKind: "beats",
  },
  // Map existing built-in SFX items cleanly into Risers & Impacts
  ...BUILTIN_SFX_PACK.map((sfx): AppAudioCatalogItem => {
    const isRiser =
      sfx.id === "sfx_cinematic_riser" ||
      sfx.id === "sfx_reverse_swell" ||
      sfx.id === "sfx_fast_whoosh";
    return {
      id: sfx.id,
      title: sfx.name,
      subtitle: isRiser ? "Transition SFX · Built-in" : "Impact SFX · Built-in",
      category: isRiser ? "Risers" : "Impacts",
      durationSec: Math.max(0.6, Number((sfx.durationMs / 1000).toFixed(2))),
      sfxId: sfx.id,
    };
  }),
];

const CATEGORIES = ["All", "Phonk", "Cinematic", "Beats", "Risers", "Impacts"] as const;
type CategoryFilter = (typeof CATEGORIES)[number];

interface FullScreenAudioPickerProps {
  open: boolean;
  onClose: () => void;
  onAddSfx: (sfxId: BuiltinSfxId, label: string, durationSec: number) => void;
  onAddDeviceAudio: (payload: {
    mediaId: string;
    previewUrl: string;
    label: string;
    durationSec: number;
    bpm?: number;
  }) => void;
  onAutoDetectBeats: () => void;
  onOpenVoiceover?: () => void;
  onOpenTextToAudio?: () => void;
  onExtractFromVideo?: () => void;
  existingAudioLabels?: string[];
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function loadDeviceAudioLib(): DeviceAudioLibraryItem[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(DEVICE_AUDIO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveDeviceAudioLib(items: DeviceAudioLibraryItem[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(DEVICE_AUDIO_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

function probeAudioDurationSec(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    const done = (val: number) => {
      audio.src = "";
      resolve(val);
    };
    const timer = window.setTimeout(() => done(8), 2500);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 8;
      done(Number(d.toFixed(2)));
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(8);
    };
    audio.src = url;
  });
}

function encodeWavBlobFromAudioBuffer(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const len = buffer.length;
  const blockAlign = numCh * 2;
  const dataSize = len * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

function synthesizeMusicLoopBuffer(
  ctx: AudioContext,
  kind: "phonk" | "cinematic" | "beats",
  bpm: number,
  durationSec: number,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(sr, Math.floor(sr * Math.min(12, durationSec)));
  const buf = ctx.createBuffer(1, length, sr);
  const data = buf.getChannelData(0);
  const beatLen = 60 / Math.max(60, bpm);

  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const beatPos = t % beatLen;
    const beatIdx = Math.floor(t / beatLen);
    let sample = 0;

    if (kind === "phonk") {
      // Heavy 808 kick + cowbell riff + hat groove
      const kickEnv = Math.exp(-beatPos * 10);
      const kickFreq = 50 + 110 * Math.exp(-beatPos * 32);
      sample += Math.sin(2 * Math.PI * kickFreq * beatPos) * kickEnv * 0.55;
      const melodyNotes = [523.25, 622.25, 523.25, 466.16];
      const f = melodyNotes[beatIdx % melodyNotes.length];
      const cowPos = t % (beatLen * 0.5);
      const cowEnv = Math.exp(-cowPos * 14);
      sample += (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.498 * t)) * cowEnv * 0.14;
      const hatPos = t % (beatLen * 0.25);
      sample += (Math.random() * 2 - 1) * Math.exp(-hatPos * 55) * 0.08;
    } else if (kind === "cinematic") {
      // Warm wide sub drone + soft pulse
      const drone =
        Math.sin(2 * Math.PI * 55 * t) * 0.25 +
        Math.sin(2 * Math.PI * 82.4 * t) * 0.18 +
        Math.sin(2 * Math.PI * 110 * t) * 0.12;
      const swell = 0.55 + 0.45 * Math.sin(2 * Math.PI * (t / 6));
      const pulse = Math.exp(-(beatPos * 3.5)) * Math.sin(2 * Math.PI * 44 * beatPos) * 0.22;
      sample = drone * swell + pulse;
    } else {
      // Punchy trap beat
      const kick = Math.sin(2 * Math.PI * (54 + 90 * Math.exp(-beatPos * 35)) * beatPos) * Math.exp(-beatPos * 9) * 0.52;
      const snareHit = beatIdx % 2 === 1 ? (Math.random() * 2 - 1) * Math.exp(-beatPos * 20) * 0.28 : 0;
      const hatPos = t % (beatLen * 0.5);
      const hat = (Math.random() * 2 - 1) * Math.exp(-hatPos * 48) * 0.09;
      sample = kick + snareHit + hat;
    }

    // Gentle fade in/out to avoid click
    const fade = Math.min(1, t * 18, (length / sr - t) * 10);
    data[i] = Math.max(-0.95, Math.min(0.95, sample * fade));
  }
  return buf;
}

export const FullScreenAudioPicker: React.FC<FullScreenAudioPickerProps> = ({
  open,
  onClose,
  onAddSfx,
  onAddDeviceAudio,
  onAutoDetectBeats,
  onOpenVoiceover,
  onOpenTextToAudio,
  onExtractFromVideo,
  existingAudioLabels = [],
}) => {
  const [activeTab, setActiveTab] = useState<"app" | "device" | "favorites" | "beats">("app");
  const [category, setCategory] = useState<CategoryFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [favIds, setFavIds] = useState<string[]>(() => loadStringList(KEY_FAVORITE_SOUNDS));
  const [copyrightOpen, setCopyrightOpen] = useState(false);
  const [deviceLib, setDeviceLib] = useState<DeviceAudioLibraryItem[]>(() => loadDeviceAudioLib());
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const anyFileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const synthCtxRef = useRef<AudioContext | null>(null);
  const synthSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  const syncDeviceAudioFromDb = React.useCallback(async () => {
    const saved = loadDeviceAudioLib();
    try {
      const dbRecords = await listDeviceAudioFromDb();
      const known = new Set(saved.map((item) => item.mediaId));
      const extras: DeviceAudioLibraryItem[] = [];
      for (const rec of dbRecords) {
        if (known.has(rec.mediaId)) continue;
        extras.push({
          mediaId: rec.mediaId,
          name: (rec.filename || rec.mediaId).replace(/\.[^.]+$/, ""),
          durationSec: Math.max(4, Math.round(rec.blob.size / 16000)),
          sizeBytes: rec.blob.size,
          addedAt: rec.updatedAt || Date.now(),
        });
      }
      if (extras.length > 0) {
        const merged = [...extras, ...saved];
        saveDeviceAudioLib(merged);
        setDeviceLib(merged);
      } else {
        setDeviceLib(saved);
      }
    } catch {
      setDeviceLib(saved);
    }
  }, []);

  const stopPreview = () => {
    if (stopTimerRef.current) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (synthSourceRef.current) {
      try {
        synthSourceRef.current.stop();
      } catch {
        // ignore
      }
      synthSourceRef.current = null;
    }
    if (htmlAudioRef.current) {
      try {
        htmlAudioRef.current.pause();
        htmlAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
    }
    setPlayingId(null);
  };

  useEffect(() => {
    if (!open) {
      stopPreview();
      return () => stopPreview();
    }
    void syncDeviceAudioFromDb();
    const onFocus = () => void syncDeviceAudioFromDb();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      stopPreview();
    };
  }, [open, syncDeviceAudioFromDb]);

  if (!open) return null;

  const ensureCtx = (): AudioContext => {
    if (!synthCtxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      synthCtxRef.current = new AC();
    }
    if (synthCtxRef.current.state === "suspended") {
      void synthCtxRef.current.resume();
    }
    return synthCtxRef.current;
  };

  const handlePreviewAppItem = (item: AppAudioCatalogItem) => {
    if (playingId === item.id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingId(item.id);

    if (item.sfxId) {
      playSynthSfx(item.sfxId);
      stopTimerRef.current = window.setTimeout(() => setPlayingId(null), item.durationSec * 1000 + 120);
      return;
    }

    try {
      const ctx = ensureCtx();
      const buf = synthesizeMusicLoopBuffer(
        ctx,
        item.synthLoopKind || "beats",
        item.bpm || 128,
        Math.min(6, item.durationSec),
      );
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => setPlayingId((prev) => (prev === item.id ? null : prev));
      src.start();
      synthSourceRef.current = src;
    } catch {
      setPlayingId(null);
    }
  };

  const handleAddAppItem = async (item: AppAudioCatalogItem) => {
    stopPreview();
    if (item.sfxId) {
      onAddSfx(item.sfxId, item.title, item.durationSec);
      onClose();
      return;
    }

    // Bake procedural royalty-free music loop into IndexedDB so preview AND export work offline!
    try {
      const ctx = ensureCtx();
      const buf = synthesizeMusicLoopBuffer(
        ctx,
        item.synthLoopKind || "beats",
        item.bpm || 128,
        item.durationSec,
      );
      const wavBlob = encodeWavBlobFromAudioBuffer(buf);
      const mediaId = generateMediaId("synth");
      const url = URL.createObjectURL(wavBlob);
      registerLiveObjectUrl(mediaId, url);
      await saveMediaBlob(wavBlob, {
        mediaId,
        filename: `${item.id}.wav`,
        mimeType: "audio/wav",
      });
      onAddDeviceAudio({
        mediaId,
        previewUrl: url,
        label: item.title,
        durationSec: item.durationSec,
        bpm: item.bpm,
      });
    } catch {
      onAddSfx("sfx_808_impact", item.title, item.durationSec);
    }
    onClose();
  };

  const importAudioFileList = async (files: File[], allowAnyMime = false) => {
    if (files.length === 0) return;
    setImporting(true);
    setScanNote(null);
    try {
      const candidates = allowAnyMime
        ? files.filter((f) => isAudioFile(f) || !f.type || f.type === "application/octet-stream" || f.name.toLowerCase().endsWith(".mp3"))
        : files;
      const toImport = candidates.length > 0 ? candidates : files;
      const added: DeviceAudioLibraryItem[] = [];
      for (const file of toImport) {
        const mediaId = generateMediaId("aud");
        const url = URL.createObjectURL(file);
        registerLiveObjectUrl(mediaId, url);
        await saveMediaBlob(file, {
          mediaId,
          filename: file.name,
          mimeType: file.type || "audio/mpeg",
        });
        const durationSec = await probeAudioDurationSec(url);
        added.push({
          mediaId,
          name: file.name.replace(/\.[^.]+$/, ""),
          durationSec,
          sizeBytes: file.size,
          addedAt: Date.now(),
        });
      }
      setDeviceLib((prev) => {
        const next = [...added, ...prev];
        saveDeviceAudioLib(next);
        return next;
      });
      setScanNote(`Added ${added.length} track${added.length === 1 ? "" : "s"} to Your audio.`);
    } finally {
      setImporting(false);
    }
  };

  const handlePickDeviceFiles = async (e: React.ChangeEvent<HTMLInputElement>, allowAnyMime = false) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    await importAudioFileList(files, allowAnyMime);
  };

  const handleScanDeviceFolder = async () => {
    const picker = (
      window as unknown as {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      setScanNote("Folder scan unsupported on this browser — use Select Music or Browse All Files (*/*).");
      anyFileInputRef.current?.click();
      return;
    }
    try {
      const root = await picker();
      setImporting(true);
      setScanNote("Scanning folder for MP3 & audio files...");
      const found: File[] = [];
      const walk = async (dir: FileSystemDirectoryHandle, depth = 0) => {
        if (depth > 4 || found.length >= 120) return;
        const iter = (dir as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
        for await (const entry of iter) {
          if (found.length >= 120) break;
          if (entry.kind === "file") {
            const fh = entry as FileSystemFileHandle;
            const file = await fh.getFile();
            if (isAudioFile(file)) found.push(file);
          } else if (entry.kind === "directory") {
            await walk(entry as FileSystemDirectoryHandle, depth + 1);
          }
        }
      };
      await walk(root, 0);
      if (found.length === 0) {
        setScanNote("No MP3/audio files found in selected folder.");
        setImporting(false);
        return;
      }
      await importAudioFileList(found, true);
    } catch {
      setImporting(false);
    }
  };

  const handlePreviewDeviceItem = async (item: DeviceAudioLibraryItem) => {
    if (playingId === item.mediaId) {
      stopPreview();
      return;
    }
    stopPreview();
    const url = await getOrCreateMediaObjectUrl(item.mediaId);
    if (!url) return;
    if (!htmlAudioRef.current) {
      htmlAudioRef.current = new Audio();
    }
    const audio = htmlAudioRef.current;
    audio.src = url;
    audio.onended = () => setPlayingId((prev) => (prev === item.mediaId ? null : prev));
    try {
      await audio.play();
      setPlayingId(item.mediaId);
    } catch {
      setPlayingId(null);
    }
  };

  const handleAddDeviceItem = async (item: DeviceAudioLibraryItem) => {
    stopPreview();
    const url = (await getOrCreateMediaObjectUrl(item.mediaId)) || "";
    onAddDeviceAudio({
      mediaId: item.mediaId,
      previewUrl: url,
      label: item.name,
      durationSec: Math.max(0.5, item.durationSec || 8),
    });
    onClose();
  };

  const handleRemoveDeviceItem = async (mediaId: string) => {
    if (playingId === mediaId) stopPreview();
    await deleteMediaBlob(mediaId);
    setDeviceLib((prev) => {
      const next = prev.filter((item) => item.mediaId !== mediaId);
      saveDeviceAudioLib(next);
      return next;
    });
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredCatalog = APP_AUDIO_CATALOG.filter((item) => {
    const matchCat = category === "All" || item.category === category;
    const matchQ =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  const favCatalog = APP_AUDIO_CATALOG.filter((item) => favIds.includes(item.id));
  const copyrightReport = runAudioCopyrightCheck(existingAudioLabels);

  const GENRE_CARDS = [
    { label: "Vlog", cat: "Beats" as CategoryFilter, bg: "from-amber-500/35 to-stone-900" },
    { label: "Summer", cat: "Beats" as CategoryFilter, bg: "from-orange-500/35 to-stone-900" },
    { label: "Travel", cat: "Cinematic" as CategoryFilter, bg: "from-emerald-500/30 to-stone-900" },
    { label: "Dance", cat: "Phonk" as CategoryFilter, bg: "from-rose-500/35 to-stone-900" },
    { label: "Love", cat: "Cinematic" as CategoryFilter, bg: "from-pink-500/30 to-stone-900" },
    { label: "Phonk", cat: "Phonk" as CategoryFilter, bg: "from-red-600/35 to-stone-900" },
  ];

  return (
    <div
      data-testid="fullscreen-audio-picker"
      className="fixed inset-0 z-[90] bg-[#0B0B0E] text-stone-100 flex flex-col"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.3gp,.amr,.wma"
        multiple
        className="hidden"
        onChange={(e) => void handlePickDeviceFiles(e, false)}
      />
      <input
        ref={anyFileInputRef}
        data-testid="audio-any-file-input"
        type="file"
        multiple
        className="hidden"
        onChange={(e) => void handlePickDeviceFiles(e, true)}
      />

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800/80 bg-[#101015] shrink-0">
        <div className="flex items-center gap-2">
          <Music className="w-4 h-4 text-emerald-400" />
          <h2 className="text-sm font-extrabold tracking-wide text-white">Sounds</h2>
        </div>
        <button
          type="button"
          data-testid="audio-picker-close-btn"
          onClick={() => {
            stopPreview();
            onClose();
          }}
          aria-label="Close sounds picker"
          className="w-8 h-8 rounded-xl border border-stone-700 bg-stone-900 flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Audio Sub-Toolbar (Sounds, Extract, Voiceover, Sound FX, Text to audio, Copyright) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 py-2 border-b border-stone-800/70 bg-[#0d0d12] shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab("app")}
          className="shrink-0 px-2.5 py-1.5 rounded-lg border border-stone-700 bg-[#14141a] text-[10px] font-bold text-stone-200 flex items-center gap-1 cursor-pointer"
        >
          <Music className="w-3 h-3 text-emerald-300" /> Sounds
        </button>
        {onExtractFromVideo && (
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onExtractFromVideo();
              onClose();
            }}
            className="shrink-0 px-2.5 py-1.5 rounded-lg border border-stone-700 bg-[#14141a] text-[10px] font-bold text-stone-200 cursor-pointer"
          >
            Extract
          </button>
        )}
        {onOpenVoiceover && (
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
              onOpenVoiceover();
            }}
            className="shrink-0 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 text-[10px] font-bold text-rose-200 flex items-center gap-1 cursor-pointer"
          >
            <Mic className="w-3 h-3" /> Voiceover
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setActiveTab("app");
            setCategory("Impacts");
          }}
          className="shrink-0 px-2.5 py-1.5 rounded-lg border border-stone-700 bg-[#14141a] text-[10px] font-bold text-stone-200 cursor-pointer"
        >
          Sound FX
        </button>
        {onOpenTextToAudio && (
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
              onOpenTextToAudio();
            }}
            className="shrink-0 px-2.5 py-1.5 rounded-lg border border-amber-300/40 bg-amber-400/12 text-[10px] font-bold text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            <Type className="w-3 h-3" /> Text to audio
          </button>
        )}
        <button
          type="button"
          onClick={() => setCopyrightOpen((v) => !v)}
          className="shrink-0 px-2.5 py-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-[10px] font-bold text-emerald-200 flex items-center gap-1 cursor-pointer"
        >
          <ShieldCheck className="w-3 h-3" /> Copyright
        </button>
      </div>

      {copyrightOpen && (
        <div className="px-4 py-2.5 bg-[#0f1714] border-b border-emerald-500/30 text-[11px] space-y-1 shrink-0">
          <p className="font-bold text-emerald-200">
            Audio Check: {copyrightReport.safeCount} cleared · {copyrightReport.flaggedCount} review
          </p>
          {copyrightReport.details.length === 0 ? (
            <p className="text-stone-400">No audio clips on timeline yet.</p>
          ) : (
            copyrightReport.details.slice(0, 4).map((d, i) => (
              <p key={i} className="text-stone-300">
                • <strong>{d.label}</strong>: {d.status === "safe" ? "Cleared" : "Verify license"}
              </p>
            ))
          )}
        </div>
      )}

      {/* Search Bar */}
      <div className="px-4 pt-2.5 pb-1 bg-[#0B0B0E] shrink-0">
        <div className="flex items-center gap-2 rounded-xl border border-stone-800 bg-[#14141a] px-3 py-2">
          <Search className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search songs, phonk, cinematic, SFX..."
            className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-stone-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-stone-400 hover:text-white cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Top Tabs: Recommended | Your audio | Favorites | Beats */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-stone-800/70 bg-[#0d0d12] shrink-0">
        <button
          type="button"
          data-testid="audio-tab-app"
          onClick={() => {
            stopPreview();
            setActiveTab("app");
          }}
          className={`flex-1 py-2 px-1.5 rounded-xl text-[10px] font-bold border transition cursor-pointer ${
            activeTab === "app"
              ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
              : "border-stone-800 bg-[#14141a] text-stone-400"
          }`}
        >
          Recommended
        </button>
        <button
          type="button"
          data-testid="audio-tab-device"
          onClick={() => {
            stopPreview();
            setActiveTab("device");
            void syncDeviceAudioFromDb();
          }}
          className={`flex-1 py-2 px-1.5 rounded-xl text-[10px] font-bold border transition cursor-pointer ${
            activeTab === "device"
              ? "border-amber-300 bg-amber-400/20 text-amber-100"
              : "border-stone-800 bg-[#14141a] text-stone-400"
          }`}
        >
          Your audio ({deviceLib.length})
        </button>
        <button
          type="button"
          data-testid="audio-tab-favorites"
          onClick={() => {
            stopPreview();
            setActiveTab("favorites");
          }}
          className={`flex-1 py-2 px-1.5 rounded-xl text-[10px] font-bold border transition cursor-pointer ${
            activeTab === "favorites"
              ? "border-rose-400 bg-rose-500/20 text-rose-100"
              : "border-stone-800 bg-[#14141a] text-stone-400"
          }`}
        >
          Favorites ({favIds.length})
        </button>
        <button
          type="button"
          data-testid="audio-tab-beats"
          onClick={() => {
            stopPreview();
            setActiveTab("beats");
          }}
          className={`flex-1 py-2 px-1.5 rounded-xl text-[10px] font-bold border transition cursor-pointer ${
            activeTab === "beats"
              ? "border-orange-400 bg-orange-500/20 text-orange-100"
              : "border-stone-800 bg-[#14141a] text-stone-400"
          }`}
        >
          Beats
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3 pb-safe">
        {activeTab === "app" && (
          <>
            {/* Genre Cards */}
            {!searchQuery && (
              <div className="grid grid-cols-3 gap-2">
                {GENRE_CARDS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() => setCategory(g.cat)}
                    className={`rounded-xl border border-stone-800 bg-gradient-to-br ${g.bg} py-2.5 px-2 text-left cursor-pointer hover:border-amber-300/50`}
                  >
                    <span className="text-[11px] font-black text-white uppercase tracking-wide">
                      {g.label}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-full border text-[11px] font-bold shrink-0 cursor-pointer transition ${
                    category === cat
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                      : "border-stone-800 bg-[#14141a] text-stone-300"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Track & SFX List */}
            <div className="space-y-2">
              {filteredCatalog.map((item) => {
                const isActive = playingId === item.id;
                const isFav = favIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => handlePreviewAppItem(item)}
                    className={`flex items-center gap-3 p-2.5 rounded-2xl border cursor-pointer transition ${
                      isActive
                        ? "border-emerald-400/80 bg-emerald-500/10"
                        : "border-stone-800/90 bg-[#14141a] hover:border-stone-700"
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                        isActive
                          ? "border-emerald-300 bg-emerald-400/20 text-emerald-200"
                          : "border-stone-700/80 bg-stone-900 text-stone-200"
                      }`}
                    >
                      {isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-bold text-white truncate">{item.title}</p>
                        {isActive && (
                          <span className="flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                            <span className="w-[2px] h-2 bg-emerald-300 animate-pulse rounded-full" />
                            <span className="w-[2px] h-3 bg-emerald-300 animate-bounce rounded-full" />
                            <span className="w-[2px] h-1.5 bg-emerald-300 animate-pulse rounded-full" />
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-stone-400 truncate">
                        {item.subtitle} · {formatDuration(item.durationSec)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFavIds(toggleStringInList(KEY_FAVORITE_SOUNDS, item.id));
                      }}
                      aria-label={isFav ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
                      className="w-8 h-8 rounded-lg border border-stone-800 bg-stone-900 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${isFav ? "text-rose-400 fill-rose-400" : "text-stone-400"}`}
                      />
                    </button>

                    <button
                      type="button"
                      data-testid={`add-audio-${item.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleAddAppItem(item);
                      }}
                      aria-label={`Add ${item.title}`}
                      className="w-9 h-9 rounded-xl bg-emerald-400 text-[#05110c] flex items-center justify-center font-bold shadow shrink-0 cursor-pointer active:scale-95"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === "favorites" && (
          <div className="space-y-2">
            {favCatalog.length === 0 ? (
              <div className="py-12 text-center border border-stone-800/80 rounded-2xl bg-[#121217]">
                <Bookmark className="w-8 h-8 text-stone-600 mx-auto mb-2" />
                <p className="text-xs font-semibold text-stone-300">No favorite sounds yet</p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Tap the bookmark icon on any track to save it here.
                </p>
              </div>
            ) : (
              favCatalog.map((item) => {
                const isActive = playingId === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => handlePreviewAppItem(item)}
                    className="flex items-center gap-3 p-2.5 rounded-2xl border border-stone-800 bg-[#14141a] cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-xl border border-stone-700 bg-stone-900 flex items-center justify-center text-rose-200 shrink-0">
                      {isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-stone-400 truncate">{item.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleAddAppItem(item);
                      }}
                      className="w-9 h-9 rounded-xl bg-emerald-400 text-[#05110c] flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label={`Add ${item.title}`}
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "device" && (
          <div className="space-y-3">
            <button
              type="button"
              data-testid="select-device-audio-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="w-full py-3.5 px-4 rounded-2xl border border-dashed border-amber-300/70 bg-amber-400/10 flex items-center justify-center gap-2.5 text-sm font-extrabold text-amber-100 cursor-pointer active:scale-[0.99]"
            >
              <FolderOpen className="w-5 h-5 text-amber-300" />
              {importing ? "Importing audio..." : "Select Music / MP3 from Device"}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="browse-all-audio-files-btn"
                onClick={() => anyFileInputRef.current?.click()}
                disabled={importing}
                className="py-2.5 px-3 rounded-xl border border-stone-700 bg-[#14141a] text-[11px] font-bold text-stone-200 flex items-center justify-center gap-1.5 cursor-pointer hover:border-amber-300/50"
              >
                <FileAudio className="w-3.5 h-3.5 text-amber-300" />
                Browse All Files (*/*)
              </button>
              <button
                type="button"
                data-testid="scan-device-folder-btn"
                onClick={() => void handleScanDeviceFolder()}
                disabled={importing}
                className="py-2.5 px-3 rounded-xl border border-stone-700 bg-[#14141a] text-[11px] font-bold text-stone-200 flex items-center justify-center gap-1.5 cursor-pointer hover:border-emerald-400/50"
              >
                <FolderSearch className="w-3.5 h-3.5 text-emerald-300" />
                Scan Folder
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400 px-1">
              <span>MP3, WAV, M4A, AAC, OGG, FLAC, OPUS · Auto-synced offline</span>
              <button
                type="button"
                onClick={() => void syncDeviceAudioFromDb()}
                className="text-amber-200 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            </div>
            {scanNote && (
              <p className="text-[11px] text-emerald-300 font-semibold px-1">{scanNote}</p>
            )}

            {deviceLib.length === 0 ? (
              <div className="py-10 text-center border border-stone-800/80 rounded-2xl bg-[#121217]">
                <Music className="w-8 h-8 text-stone-600 mx-auto mb-2" />
                <p className="text-xs font-semibold text-stone-300">No device tracks yet</p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Tap above to import your own music or voiceovers.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {deviceLib.map((item) => {
                  const isActive = playingId === item.mediaId;
                  return (
                    <div
                      key={item.mediaId}
                      onClick={() => void handlePreviewDeviceItem(item)}
                      className={`flex items-center gap-3 p-2.5 rounded-2xl border cursor-pointer transition ${
                        isActive
                          ? "border-amber-300 bg-amber-400/10"
                          : "border-stone-800 bg-[#14141a]"
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl border border-stone-700 bg-stone-900 flex items-center justify-center text-amber-200 shrink-0">
                        {isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-white truncate">{item.name}</p>
                        <p className="text-[10px] text-stone-400 font-mono">
                          {formatDuration(item.durationSec)} · {(item.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveDeviceItem(item.mediaId);
                        }}
                        aria-label={`Remove ${item.name}`}
                        className="w-8 h-8 rounded-lg border border-stone-800 bg-stone-900/80 flex items-center justify-center text-stone-400 hover:text-rose-400 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAddDeviceItem(item);
                        }}
                        aria-label={`Add ${item.name} to timeline`}
                        className="w-9 h-9 rounded-xl bg-amber-400 text-[#0c0805] flex items-center justify-center font-bold shrink-0 cursor-pointer active:scale-95"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "beats" && (
          <div className="rounded-2xl border border-orange-400/40 bg-orange-500/10 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-500/20 border border-orange-400/50 flex items-center justify-center shrink-0">
                <Activity className="w-5 h-5 text-orange-300" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-white">Beat Auto-Detect</p>
                <p className="text-xs text-stone-300 mt-1">
                  Automatically generate 128 BPM beat-grid markers across your audio track so cuts,
                  keyframes, and velocity effects snap on beat.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="run-beat-detect-btn"
              onClick={() => {
                onAutoDetectBeats();
                onClose();
              }}
              className="w-full py-3 rounded-xl bg-orange-400 text-[#120804] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
            >
              <Sparkles className="w-4 h-4" />
              Generate Beat Markers
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
