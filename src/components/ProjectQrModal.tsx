/**
 * VeloxCut AI — Project QR Generator & Share Card Modal
 * Generates an Obsidian + Gold QR Card with the full project (cuts, LUTs, keyframes,
 * transitions, text, and custom effects), with Save to Gallery & Share buttons.
 */
import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, QrCode, Share2, X } from "lucide-react";
import type { EditorBlueprint } from "../types/editor";
import {
  encodeBlueprintToQrString,
  renderQrCardToCanvas,
} from "../engine/qrProjectCodec";

interface ProjectQrModalProps {
  open: boolean;
  blueprint: EditorBlueprint;
  onClose: () => void;
}

export const ProjectQrModal: React.FC<ProjectQrModalProps> = ({
  open,
  blueprint,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrUri, setQrUri] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [trimmedNote, setTrimmedNote] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErrorMsg(null);
    setStatusMsg(null);
    setQrUri("");

    void (async () => {
      try {
        const originUrl =
          typeof window !== "undefined" && window.location.origin.startsWith("http")
            ? window.location.origin
            : undefined;
        const encoded = await encodeBlueprintToQrString(blueprint, originUrl);
        if (cancelled) return;
        setQrUri(encoded.qrUri);
        setTrimmedNote(encoded.trimmedFields);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : "Could not generate project QR");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, blueprint]);

  useEffect(() => {
    if (!open || !qrUri || !canvasRef.current) return;
    try {
      renderQrCardToCanvas(canvasRef.current, qrUri, {
        title: blueprint.title,
        subtitle: `${blueprint.videoTrack.length} clips · ${blueprint.totalDurationSec.toFixed(1)}s · ${blueprint.aspectRatio}`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not render QR card");
    }
  }, [open, qrUri, blueprint.title, blueprint.videoTrack.length, blueprint.totalDurationSec, blueprint.aspectRatio]);

  if (!open) return null;

  const safeFileBase = (blueprint.title || "VeloxCut_Project").replace(/[^a-zA-Z0-9_-]/g, "_");

  const handleSaveToGallery = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `veloxcut_qr_${safeFileBase}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMsg("Saved QR Card PNG to Gallery / Downloads!");
    }, "image/png");
  };

  const handleShareQr = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (blob && typeof navigator !== "undefined" && navigator.share) {
        const file = new File([blob], `veloxcut_qr_${safeFileBase}.png`, {
          type: "image/png",
        });
        const shareData: ShareData = {
          title: `${blueprint.title} — VeloxCut AI Project QR`,
          text: `Open my VeloxCut AI project "${blueprint.title}" with all effects & cuts intact.`,
          url: qrUri.startsWith("http") ? qrUri : undefined,
        };
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ ...shareData, files: [file] });
          setStatusMsg("Shared Project QR Card!");
          return;
        }
        await navigator.share(shareData);
        setStatusMsg("Shared Project QR Link!");
        return;
      }
    } catch {
      // Fallback to copying URI
    }
    if (qrUri && navigator.clipboard) {
      await navigator.clipboard.writeText(qrUri).catch(() => {});
      setStatusMsg("Copied shareable QR link to clipboard!");
    }
  };

  const handleCopyCode = async () => {
    if (!qrUri || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(qrUri);
      setCopied(true);
      setStatusMsg("Copied Project QR link!");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      data-testid="project-qr-modal"
      className="fixed inset-0 z-[92] bg-black/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Project QR Code"
      onClick={onClose}
    >
      <div
        className="neon-card max-w-sm w-full border-amber-300/55 bg-[#0c090a] p-4 space-y-3.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-black text-white">Built Project QR</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Project QR"
            className="neon-btn neon-btn-slate w-8 h-8 rounded-lg flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <canvas
              ref={canvasRef}
              data-testid="project-qr-canvas"
              className="w-full max-w-[270px] rounded-2xl border border-amber-300/40 shadow-[0_0_24px_rgba(230,190,122,0.2)]"
            />
            {trimmedNote && (
              <p className="text-[10px] text-amber-200/80 mt-1.5 text-center">
                Compact mode enabled for large timeline so QR remains crisp &amp; scannable.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="qr-save-gallery-btn"
            onClick={handleSaveToGallery}
            disabled={Boolean(errorMsg)}
            className="py-2.5 rounded-xl text-xs font-black text-[#050406] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={{
              background: "linear-gradient(135deg, #fff4cf 0%, #e6be7a 55%, #ff7a36 100%)",
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Save to Gallery
          </button>
          <button
            type="button"
            data-testid="qr-share-btn"
            onClick={() => void handleShareQr()}
            disabled={Boolean(errorMsg)}
            className="neon-btn neon-btn-indigo py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
        </div>

        <button
          type="button"
          data-testid="qr-copy-link-btn"
          onClick={() => void handleCopyCode()}
          disabled={!qrUri}
          className="w-full neon-btn neon-btn-slate py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5 text-amber-300" />}
          {copied ? "Copied QR Link!" : "Copy Share QR Link"}
        </button>

        {statusMsg && (
          <p className="text-[11px] text-emerald-300 font-semibold text-center">{statusMsg}</p>
        )}
      </div>
    </div>
  );
};
