/**
 * VeloxCut AI — Camera Recorder & Teleprompter Modal (Module 1 Quick Tools)
 */
import React, { useEffect, useRef, useState } from "react";
import { Circle, Square, Type, Video, X } from "lucide-react";
import { generateMediaId, registerLiveObjectUrl, saveMediaBlob } from "../../engine/mediaBlobStore";
import type { RecentMediaDraftItem } from "../HomeScreen";

interface CameraTeleprompterModalProps {
  open: boolean;
  initialTeleprompter?: boolean;
  onClose: () => void;
  onRecordedClip: (clip: RecentMediaDraftItem) => void;
}

export const CameraTeleprompterModal: React.FC<CameraTeleprompterModalProps> = ({
  open,
  initialTeleprompter = false,
  onClose,
  onRecordedClip,
}) => {
  const [showScript, setShowScript] = useState(initialTeleprompter);
  const [scriptText, setScriptText] = useState(
    "Hey creators! Welcome back to Velox Cut AI.\nToday we're crafting a beat-synced cinematic reel in under 60 seconds.\nDrop a follow and let's dive right in!",
  );
  const [scrollSpeed, setScrollSpeed] = useState(2);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [camError, setCamError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const scriptBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setShowScript(initialTeleprompter);
  }, [initialTeleprompter, open]);

  useEffect(() => {
    if (!open) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (timerRef.current) window.clearInterval(timerRef.current);
      setRecording(false);
      setElapsedSec(0);
      return;
    }

    setCamError(null);
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "user" }, audio: true })
      .then((stream) => {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        setCamError("Camera permission not available. Enable camera/mic to record.");
      });

    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [open]);

  useEffect(() => {
    if (!recording || !showScript) return;
    const id = window.setInterval(() => {
      if (scriptBoxRef.current) scriptBoxRef.current.scrollTop += scrollSpeed;
    }, 50);
    return () => window.clearInterval(id);
  }, [recording, showScript, scrollSpeed]);

  if (!open) return null;

  const startRecording = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined") {
      setCamError("No active camera stream to record.");
      return;
    }
    chunksRef.current = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: "video/webm" });
      const mediaId = generateMediaId("cam");
      const url = URL.createObjectURL(blob);
      registerLiveObjectUrl(mediaId, url);
      await saveMediaBlob(blob, {
        mediaId,
        filename: `recording_${Date.now()}.webm`,
        mimeType: blob.type || "video/webm",
      });
      onRecordedClip({
        mediaId,
        filename: `Camera_${new Date().toLocaleTimeString().replace(/[: ]/g, "-")}.webm`,
        type: "video",
        durationMs: Math.max(1500, elapsedSec * 1000),
        previewUrl: url,
      });
      onClose();
    };
    rec.start();
    recorderRef.current = rec;
    setRecording(true);
    setElapsedSec(0);
    timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    recorderRef.current?.stop();
  };

  return (
    <div
      data-testid="camera-teleprompter-modal"
      className="fixed inset-0 z-[90] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Camera and Teleprompter"
    >
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close camera"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 text-xs font-black">
          <Video className="w-4 h-4 text-amber-300" />
          {recording ? <span className="text-rose-400 font-mono">REC 00:{String(elapsedSec).padStart(2, "0")}</span> : "Shoot & Record"}
        </div>
        <button
          type="button"
          onClick={() => setShowScript((v) => !v)}
          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
            showScript ? "border-amber-300 bg-amber-400/20 text-white" : "border-stone-700 text-stone-300"
          }`}
        >
          <Type className="w-3.5 h-3.5" /> Script
        </button>
      </div>

      <div className="flex-1 min-h-0 relative bg-black flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-full h-full object-cover"
        />
        {camError && (
          <div className="absolute inset-0 bg-[#0c090a]/95 flex flex-col items-center justify-center p-6 text-center gap-3">
            <Video className="w-10 h-10 text-amber-300/60" />
            <p className="text-sm font-bold text-white">{camError}</p>
          </div>
        )}
        {showScript && (
          <div
            ref={scriptBoxRef}
            className="absolute top-4 inset-x-4 max-h-48 overflow-y-auto rounded-2xl bg-black/65 border border-amber-300/40 p-3 space-y-2 backdrop-blur-sm"
          >
            <textarea
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              rows={4}
              className="w-full bg-transparent text-base font-bold text-amber-100 leading-relaxed outline-none resize-none text-center"
            />
            <div className="flex items-center gap-2 text-[10px] text-stone-300">
              <span>Scroll speed</span>
              <input
                type="range"
                min={1}
                max={6}
                value={scrollSpeed}
                onChange={(e) => setScrollSpeed(Number(e.target.value))}
                className="flex-1 accent-amber-400"
              />
            </div>
          </div>
        )}
      </div>

      <div className="p-5 bg-[#0c090a] border-t border-stone-800 flex items-center justify-center shrink-0">
        {recording ? (
          <button
            type="button"
            onClick={stopRecording}
            aria-label="Stop recording"
            className="w-16 h-16 rounded-full border-4 border-white bg-rose-500 flex items-center justify-center shadow-[0_0_24px_rgba(244,63,94,0.5)] cursor-pointer active:scale-95"
          >
            <Square className="w-6 h-6 text-white fill-white" />
          </button>
        ) : (
          <button
            type="button"
            onClick={startRecording}
            aria-label="Start recording"
            className="w-16 h-16 rounded-full border-4 border-white bg-[#ff2814] flex items-center justify-center shadow-[0_0_24px_rgba(255,40,20,0.5)] cursor-pointer active:scale-95"
          >
            <Circle className="w-7 h-7 text-white fill-white" />
          </button>
        )}
      </div>
    </div>
  );
};
