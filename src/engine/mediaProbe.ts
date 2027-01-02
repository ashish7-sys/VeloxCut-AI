/**
 * VeloxCut AI v3 — Media Probe, Real Video Filmstrip Thumbnails & Safe Type Detection
 * Prevents video blob: URLs from ever being rendered inside <img> tags and persists
 * raw picked File/Blob payloads into IndexedDB (`VeloxCutMediaBlobDB`).
 */
import {
  generateMediaId,
  registerLiveObjectUrl,
  saveMediaBlob,
} from "./mediaBlobStore";

export const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv|3gp|avi)$/i;
export const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|flac|opus|3gp|amr|wma)$/i;
export const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

export function isVideoFile(fileOrName: { type?: string; name?: string } | string): boolean {
  if (typeof fileOrName === "string") {
    return VIDEO_EXT_RE.test(fileOrName.split("?")[0] || "");
  }
  if (fileOrName.type && fileOrName.type.toLowerCase().startsWith("video/")) {
    return true;
  }
  return VIDEO_EXT_RE.test(fileOrName.name || "");
}

export function isAudioFile(fileOrName: { type?: string; name?: string } | string): boolean {
  if (typeof fileOrName === "string") {
    return AUDIO_EXT_RE.test(fileOrName.split("?")[0] || "");
  }
  if (fileOrName.type && fileOrName.type.toLowerCase().startsWith("audio/")) {
    return true;
  }
  return AUDIO_EXT_RE.test(fileOrName.name || "");
}

export function isImageFile(fileOrName: { type?: string; name?: string } | string): boolean {
  if (typeof fileOrName === "string") {
    return IMAGE_EXT_RE.test(fileOrName.split("?")[0] || "");
  }
  if (fileOrName.type && fileOrName.type.toLowerCase().startsWith("image/")) {
    return true;
  }
  return IMAGE_EXT_RE.test(fileOrName.name || "");
}

export function detectMediaType(
  fileOrName: { type?: string; name?: string } | string,
): "video" | "image" | "audio" {
  if (isVideoFile(fileOrName)) return "video";
  if (isAudioFile(fileOrName)) return "audio";
  return "image";
}

export function formatDurationLabel(durationMs: number, type: "video" | "image" | "audio" | "sfx"): string {
  if (type === "image") return "Photo";
  if (type === "audio" || type === "sfx") {
    const sec = Math.max(1, Math.round(durationMs / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  const totalSec = Math.max(1, Math.round(durationMs / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface ProbedMediaResult {
  /** Permanent IndexedDB key in VeloxCutMediaBlobDB for reload-safe playback & export */
  mediaId: string;
  filename: string;
  type: "video" | "image" | "audio";
  previewUrl: string;
  durationMs: number;
  durationSec: number;
  width?: number;
  height?: number;
  /** Safe for <img> tags ONLY (JPEG data URL for video/image, undefined for audio/failed probe) */
  thumbnailUrl?: string;
  /** Up to 4 evenly-spaced JPEG frame data URLs for timeline filmstrip display */
  thumbnails: string[];
}

function captureVideoFrameToDataUrl(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): string | undefined {
  try {
    const vw = video.videoWidth || 320;
    const vh = video.videoHeight || 180;
    const targetH = 96;
    const targetW = Math.max(48, Math.min(220, Math.round((vw / vh) * targetH)));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const url = canvas.toDataURL("image/jpeg", 0.62);
    return url && url.startsWith("data:image/") ? url : undefined;
  } catch {
    return undefined;
  }
}

async function waitForEvent(
  el: HTMLElement,
  eventName: string,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      el.removeEventListener(eventName, onOk);
      el.removeEventListener("error", onErr);
      resolve(ok);
    };
    const onOk = () => done(true);
    const onErr = () => done(false);
    const timer = window.setTimeout(() => done(false), timeoutMs);
    el.addEventListener(eventName, onOk, { once: true });
    el.addEventListener("error", onErr, { once: true });
  });
}

async function probeVideoBlob(
  url: string,
  frameCount: number,
  fallbackDurationSec: number,
): Promise<{
  durationSec: number;
  width?: number;
  height?: number;
  thumbnails: string[];
}> {
  if (typeof document === "undefined") {
    return { durationSec: fallbackDurationSec, thumbnails: [] };
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.crossOrigin = "anonymous";
  video.src = url;

  const metaOk = await waitForEvent(video, "loadedmetadata", 3500);
  const rawDur = Number(video.duration);
  const durationSec =
    metaOk && Number.isFinite(rawDur) && rawDur > 0.2
      ? Number(rawDur.toFixed(2))
      : fallbackDurationSec;
  const width = metaOk && video.videoWidth > 0 ? video.videoWidth : undefined;
  const height = metaOk && video.videoHeight > 0 ? video.videoHeight : undefined;

  const thumbnails: string[] = [];
  if (metaOk && width && height) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const count = Math.max(1, Math.min(4, frameCount));
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0.1 : Math.min(0.92, (i + 0.15) / count);
        const targetTime = Math.max(0.02, Math.min(Math.max(0.05, durationSec - 0.05), durationSec * frac));
        try {
          video.currentTime = targetTime;
          const seeked = await waitForEvent(video, "seeked", 1500);
          if (seeked || video.readyState >= 2) {
            const shot = captureVideoFrameToDataUrl(video, canvas, ctx);
            if (shot) thumbnails.push(shot);
          }
        } catch {
          break;
        }
      }
    }
  }

  video.removeAttribute("src");
  video.load();
  return { durationSec, width, height, thumbnails };
}

function captureImageThumbToDataUrl(img: HTMLImageElement): string | undefined {
  try {
    const iw = img.naturalWidth || 320;
    const ih = img.naturalHeight || 320;
    const targetH = 112;
    const targetW = Math.max(48, Math.min(220, Math.round((iw / ih) * targetH)));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    return dataUrl.startsWith("data:image/") ? dataUrl : undefined;
  } catch {
    return undefined;
  }
}

export async function probeMediaFile(
  file: File,
  options?: { frameCount?: number; defaultImageDurationSec?: number },
): Promise<ProbedMediaResult> {
  const type = detectMediaType(file);
  const mediaId = generateMediaId(type);
  await saveMediaBlob(file, {
    mediaId,
    filename: file.name,
    mimeType: file.type,
  });
  const previewUrl = URL.createObjectURL(file);
  registerLiveObjectUrl(mediaId, previewUrl);

  const frameCount = options?.frameCount ?? 4;
  const defaultImageSec = options?.defaultImageDurationSec ?? 4.0;

  if (type === "video") {
    const probed = await probeVideoBlob(previewUrl, frameCount, 6.0);
    return {
      mediaId,
      filename: file.name,
      type: "video",
      previewUrl,
      durationSec: probed.durationSec,
      durationMs: Math.round(probed.durationSec * 1000),
      width: probed.width,
      height: probed.height,
      thumbnailUrl: probed.thumbnails[0],
      thumbnails: probed.thumbnails,
    };
  }

  if (type === "audio") {
    let durationSec = 15;
    if (typeof document !== "undefined") {
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      audio.src = previewUrl;
      const ok = await waitForEvent(audio, "loadedmetadata", 2500);
      if (ok && Number.isFinite(audio.duration) && audio.duration > 0.2) {
        durationSec = Number(audio.duration.toFixed(2));
      }
      audio.removeAttribute("src");
    }
    return {
      mediaId,
      filename: file.name,
      type: "audio",
      previewUrl,
      durationSec,
      durationMs: Math.round(durationSec * 1000),
      thumbnails: [],
    };
  }

  // Image
  let width: number | undefined;
  let height: number | undefined;
  let thumbDataUrl: string | undefined;
  if (typeof Image !== "undefined") {
    await new Promise<void>((resolve) => {
      const img = new Image();
      const timer = window.setTimeout(resolve, 1500);
      img.onload = () => {
        clearTimeout(timer);
        width = img.naturalWidth || undefined;
        height = img.naturalHeight || undefined;
        thumbDataUrl = captureImageThumbToDataUrl(img);
        resolve();
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve();
      };
      img.src = previewUrl;
    });
  }

  const safeThumb = thumbDataUrl || previewUrl;
  return {
    mediaId,
    filename: file.name,
    type: "image",
    previewUrl,
    durationSec: defaultImageSec,
    durationMs: Math.round(defaultImageSec * 1000),
    width,
    height,
    thumbnailUrl: safeThumb,
    thumbnails: [safeThumb],
  };
}

/**
 * Returns a safe <img> src for a clip/project thumbnail.
 * Never returns a raw video blob: URL or video file extension URL for an <img> tag.
 */
export function getSafeImageThumb(params: {
  thumbnailUrl?: string;
  thumbnails?: string[];
  previewUrl?: string;
  mediaType?: "video" | "image" | "audio" | "sfx";
}): string | undefined {
  if (params.thumbnailUrl && !isVideoFile(params.thumbnailUrl)) {
    return params.thumbnailUrl;
  }
  if (params.thumbnails && params.thumbnails.length > 0 && !isVideoFile(params.thumbnails[0])) {
    return params.thumbnails[0];
  }
  if (params.mediaType === "video" || params.mediaType === "audio" || params.mediaType === "sfx") {
    return undefined;
  }
  if (params.previewUrl && !isVideoFile(params.previewUrl)) {
    return params.previewUrl;
  }
  return undefined;
}
