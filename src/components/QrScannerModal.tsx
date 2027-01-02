/**
 * VeloxCut AI — Universal Project QR Scanner Modal
 * Supports live camera QR scanning (BarcodeDetector), QR image upload from Gallery,
 * and pasting any VeloxCut QR code or URL (`?project_qr=` / `veloxcut://project?qr=` / raw JSON).
 * Opens the decoded project directly inside the live Editor with all effects & cuts intact.
 */
import React, { useEffect, useRef, useState } from "react";
import { Camera, Check, FolderOpen, QrCode, Upload, X } from "lucide-react";
import type { EditorBlueprint } from "../types/editor";
import {
  decodeQrStringToBlueprint,
  detectQrCodeFromImageSource,
} from "../engine/qrProjectCodec";
import { rehydrateBlueprintMediaUrls } from "../engine/mediaBlobStore";

interface QrScannerModalProps {
  open: boolean;
  ownerUid?: string;
  onClose: () => void;
  onProjectDecoded: (bp: EditorBlueprint) => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  ownerUid = "local_guest",
  onClose,
  onProjectDecoded,
}) => {
  const [cameraActive, setCameraActive] = useState(false);
  const [pastedCode, setPastedCode] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    setCameraActive(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setErrorMsg(null);
      setStatus(null);
    }
    return () => stopCamera();
  }, [open]);

  const decodeAndOpen = async (raw: string) => {
    setErrorMsg(null);
    setStatus("Decoding project blueprint & effects...");
    try {
      const bp = await decodeQrStringToBlueprint(raw, ownerUid);
      const { blueprint: hydrated } = await rehydrateBlueprintMediaUrls(bp);
      stopCamera();
      onProjectDecoded(hydrated);
      onClose();
    } catch (err) {
      setStatus(null);
      setErrorMsg(err instanceof Error ? err.message : "Invalid VeloxCut Project QR");
    }
  };

  // Live rear-camera scan loop using BarcodeDetector when enabled
  useEffect(() => {
    if (!open || !cameraActive) return;
    let cancelled = false;
    let rafId = 0;

    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const scanTick = async () => {
          if (cancelled || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            const found = await detectQrCodeFromImageSource(videoRef.current);
            if (found) {
              await decodeAndOpen(found);
              return;
            }
          }
          if (!cancelled) {
            rafId = window.setTimeout(() => void scanTick(), 320);
          }
        };
        void scanTick();
      } catch {
        if (!cancelled) {
          setCameraActive(false);
          setErrorMsg("Camera unavailable — choose a QR photo from Gallery or paste the link below.");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (rafId) window.clearTimeout(rafId);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cameraActive]);

  const handleQrImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorMsg(null);
    setStatus("Reading QR image...");
    try {
      const bitmap = await createImageBitmap(file);
      const raw = await detectQrCodeFromImageSource(bitmap);
      bitmap.close();
      if (!raw) {
        setStatus(null);
        setErrorMsg("No QR detected in this photo. Make sure the QR card is clear or paste its link below.");
        return;
      }
      await decodeAndOpen(raw);
    } catch {
      setStatus(null);
      setErrorMsg("Could not inspect QR image on this browser — paste the share QR link below.");
    }
  };

  if (!open) return null;

  return (
    <div
      data-testid="qr-scanner-modal"
      className="fixed inset-0 z-[95] bg-black/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan Project QR"
      onClick={onClose}
    >
      <div
        className="neon-card max-w-md w-full border-amber-300/50 bg-[#0c090a] p-4 space-y-3.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleQrImagePick(e)}
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-black text-white">Scan Project QR</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera viewfinder or launcher */}
        {cameraActive ? (
          <div className="relative rounded-2xl overflow-hidden border border-amber-300/60 bg-black aspect-video">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-36 h-36 rounded-2xl border-2 border-amber-300 shadow-[0_0_24px_rgba(230,190,122,0.5)]" />
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="absolute bottom-2 right-2 px-3 py-1 rounded-lg bg-black/80 border border-stone-700 text-[11px] font-bold text-white cursor-pointer"
            >
              Stop Camera
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="qr-scan-camera-btn"
              onClick={() => setCameraActive(true)}
              className="py-3 rounded-xl border border-amber-300/50 bg-amber-400/15 text-xs font-extrabold text-amber-100 flex flex-col items-center gap-1.5 cursor-pointer hover:bg-amber-400/20"
            >
              <Camera className="w-5 h-5 text-amber-300" />
              Scan Camera QR
            </button>
            <button
              type="button"
              data-testid="qr-scan-gallery-btn"
              onClick={() => fileRef.current?.click()}
              className="py-3 rounded-xl border border-stone-700 bg-[#140e0d] text-xs font-extrabold text-stone-200 flex flex-col items-center gap-1.5 cursor-pointer hover:border-amber-300/50"
            >
              <FolderOpen className="w-5 h-5 text-orange-300" />
              QR Photo (Gallery)
            </button>
          </div>
        )}

        {/* Paste share link / vc1z token */}
        <div className="space-y-2 pt-1 border-t border-stone-800/80">
          <label className="block text-[11px] font-bold text-stone-300">
            Or Paste Project QR Link / Code
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              data-testid="qr-scan-input"
              value={pastedCode}
              onChange={(e) => setPastedCode(e.target.value)}
              placeholder="veloxcut://project?qr=... or ?project_qr=..."
              className="flex-1 rounded-xl border border-stone-700 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300"
            />
            <button
              type="button"
              data-testid="qr-scan-open-btn"
              disabled={!pastedCode.trim()}
              onClick={() => void decodeAndOpen(pastedCode)}
              className="px-3.5 py-2 rounded-xl bg-amber-300 text-[#050406] text-xs font-black flex items-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Check className="w-3.5 h-3.5" /> Open
            </button>
          </div>
        </div>

        {status && <p className="text-[11px] text-amber-200 font-semibold">{status}</p>}
        {errorMsg && (
          <p className="text-[11px] text-rose-300 font-semibold flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 shrink-0" />
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
};
