/**
 * VeloxCut AI — Voiceover Mic Recorder Modal (Module 4 & 5)
 * Uses MediaRecorder to capture live voiceover, persists blob in IndexedDB,
 * and adds directly to the timeline audio track.
 */
import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { generateMediaId, registerLiveObjectUrl, saveMediaBlob } from "../../engine/mediaBlobStore";

interface VoiceoverModalProps {
  open: boolean;
  onClose: () => void;
  onSaveVoiceover: (payload: {
    mediaId: string;
    previewUrl: string;
    label: string;
    durationSec: number;
  }) => void;
}

export const VoiceoverModal: React.FC<VoiceoverModalProps> = ({
  open,
  onClose,
  onSaveVoiceover,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(12);
  const [err, setErr] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const levelTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (levelTimerRef.current) window.clearInterval(levelTimerRef.current);
    timerRef.current = null;
    levelTimerRef.current = null;
  };

  useEffect(() => {
    if (!open) {
      stopTracks();
      setRecording(false);
      setElapsedSec(0);
      setErr(null);
    }
    return () => stopTracks();
  }, [open]);

  if (!open) return null;

  const startRec = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        const dur = Math.max(1, Number(((Date.now() - startedAtRef.current) / 1000).toFixed(2)));
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const mediaId = generateMediaId("vo");
        const url = URL.createObjectURL(blob);
        registerLiveObjectUrl(mediaId, url);
        await saveMediaBlob(blob, {
          mediaId,
          filename: `voiceover_${Date.now()}.webm`,
          mimeType: blob.type || "audio/webm",
        });
        onSaveVoiceover({
          mediaId,
          previewUrl: url,
          label: `Voiceover ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
          durationSec: dur,
        });
        stopTracks();
        onClose();
      };
      startedAtRef.current = Date.now();
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
      levelTimerRef.current = window.setInterval(
        () => setLevel(18 + Math.round(Math.random() * 72)),
        120,
      );
    } catch {
      setErr("Microphone access was denied or unavailable on this device.");
    }
  };

  const stopRec = () => {
    setRecording(false);
    recorderRef.current?.stop();
  };

  return (
    <div
      data-testid="voiceover-modal"
      className="fixed inset-0 z-[95] bg-black/80 flex items-end justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-amber-300/45 bg-[#0c090a] p-5 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-white">Record Voiceover</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voiceover recorder"
            className="w-8 h-8 rounded-lg border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Waveform Level Bars */}
        <div className="h-16 rounded-2xl border border-stone-800 bg-[#050406] flex items-center justify-center gap-1 px-4">
          {Array.from({ length: 18 }).map((_, i) => {
            const h = recording ? Math.max(10, (level * ((i % 4) + 2)) / 5) : 12;
            return (
              <span
                key={i}
                className="w-1.5 rounded-full transition-all duration-100"
                style={{
                  height: `${Math.min(100, h)}%`,
                  background: recording
                    ? "linear-gradient(180deg, #e6be7a, #ff2814)"
                    : "rgba(120,113,108,0.4)",
                }}
              />
            );
          })}
        </div>

        <p className="text-center font-mono text-lg font-black text-amber-200">
          00:{String(elapsedSec).padStart(2, "0")}
        </p>

        {err && <p className="text-xs text-rose-300 text-center font-semibold">{err}</p>}

        <div className="flex justify-center">
          {recording ? (
            <button
              type="button"
              onClick={stopRec}
              className="w-16 h-16 rounded-full bg-rose-500 border-4 border-white flex items-center justify-center shadow-[0_0_24px_rgba(244,63,94,0.45)] cursor-pointer"
              aria-label="Stop voiceover recording"
            >
              <Square className="w-6 h-6 text-white fill-white" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startRec()}
              className="w-16 h-16 rounded-full bg-[#ff2814] border-4 border-amber-200 flex items-center justify-center shadow-[0_0_24px_rgba(255,40,20,0.45)] cursor-pointer"
              aria-label="Start voiceover recording"
            >
              <Mic className="w-7 h-7 text-white" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
