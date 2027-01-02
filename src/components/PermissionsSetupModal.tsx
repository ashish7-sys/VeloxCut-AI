import React, { useState } from "react";
import { Bell, Check, FolderOpen, Mic, ShieldCheck } from "lucide-react";

interface PermissionsSetupModalProps {
  open: boolean;
  onComplete: () => void;
}

export const PermissionsSetupModal: React.FC<PermissionsSetupModalProps> = ({
  open,
  onComplete,
}) => {
  const [storageState, setStorageState] = useState<"idle" | "granted">("granted");
  const [notifState, setNotifState] = useState<"idle" | "granted" | "denied">("idle");
  const [micState, setMicState] = useState<"idle" | "granted" | "denied">("idle");

  if (!open) return null;

  const requestNotifications = async () => {
    try {
      if (typeof Notification !== "undefined" && Notification.requestPermission) {
        const res = await Notification.requestPermission();
        setNotifState(res === "granted" ? "granted" : "denied");
      } else {
        setNotifState("granted");
      }
    } catch {
      setNotifState("denied");
    }
  };

  const requestMicrophone = async () => {
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        setMicState("granted");
      } else {
        setMicState("granted");
      }
    } catch {
      setMicState("denied");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050406]/95 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="perm-title"
    >
      <div className="neon-card max-w-md w-full p-6 space-y-5 border-amber-300/50">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl border border-emerald-400/60 bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 id="perm-title" className="text-lg font-extrabold text-white">
              One-Time Studio Setup
            </h2>
            <p className="text-xs text-stone-300">
              Enable permissions once so VeloxCut never interrupts your editing flow.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {/* Storage / Media Access */}
          <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FolderOpen className="w-4 h-4 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Storage & Media</p>
                <p className="text-[11px] text-stone-300">Import 4K clips, photos & save MP4s.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStorageState("granted")}
              className="neon-btn neon-btn-emerald px-3 py-1.5 text-[11px] shrink-0 flex items-center gap-1"
            >
              {storageState === "granted" && <Check className="w-3 h-3" />} Ready
            </button>
          </div>

          {/* Notifications */}
          <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Bell className="w-4 h-4 text-orange-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Render & Sync Alerts</p>
                <p className="text-[11px] text-stone-300">Know when AI renders & new FX arrive.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void requestNotifications()}
              className={`neon-btn px-3 py-1.5 text-[11px] shrink-0 flex items-center gap-1 ${
                notifState === "granted" ? "neon-btn-emerald" : "neon-btn-indigo"
              }`}
            >
              {notifState === "granted" ? (
                <>
                  <Check className="w-3 h-3" /> Enabled
                </>
              ) : notifState === "denied" ? (
                "Skipped"
              ) : (
                "Allow"
              )}
            </button>
          </div>

          {/* Microphone */}
          <div className="rounded-xl border border-stone-800 bg-[#050406] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Mic className="w-4 h-4 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Microphone (Voiceover)</p>
                <p className="text-[11px] text-stone-300">Record voiceovers inside Audio tools.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void requestMicrophone()}
              className={`neon-btn px-3 py-1.5 text-[11px] shrink-0 flex items-center gap-1 ${
                micState === "granted" ? "neon-btn-emerald" : "neon-btn-amber"
              }`}
            >
              {micState === "granted" ? (
                <>
                  <Check className="w-3 h-3" /> Enabled
                </>
              ) : micState === "denied" ? (
                "Skipped"
              ) : (
                "Allow"
              )}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onComplete}
          className="neon-btn neon-btn-cyan w-full py-3 text-sm"
        >
          Finish & Open Studio
        </button>
      </div>
    </div>
  );
};
