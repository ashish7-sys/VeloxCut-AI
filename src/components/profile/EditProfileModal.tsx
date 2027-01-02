/**
 * VeloxCut AI — Edit Profile Modal (Module 9)
 * Avatar circular cropper preview, Nickname, User ID, Gender sheet, Bio, Social Links.
 */
import React, { useRef, useState } from "react";
import { Camera, Check, ChevronRight, Link2, User, X } from "lucide-react";
import {
  type GenderOption,
  loadStudioProfile,
  saveStudioProfile,
  type UserStudioProfile,
} from "../../lib/studioStorage";

interface EditProfileModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (profile: UserStudioProfile) => void;
}

const GENDERS: GenderOption[] = ["Male", "Female", "Don't display"];

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  open,
  onClose,
  onSaved,
}) => {
  const [draft, setDraft] = useState<UserStudioProfile>(() => loadStudioProfile());
  const [genderSheet, setGenderSheet] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleAvatarFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Center-crop into a crisp 256×256 circular-ready square avatar
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 256, 256);
        setDraft((prev) => ({
          ...prev,
          avatarDataUrl: canvas.toDataURL("image/jpeg", 0.86),
        }));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    const cleaned: UserStudioProfile = {
      ...draft,
      nickname: draft.nickname.trim() || "Velox Creator",
      userId: draft.userId.trim().replace(/[^a-zA-Z0-9_.-]/g, "") || "vx_creator",
      bio: draft.bio.trim().slice(0, 160),
    };
    saveStudioProfile(cleaned);
    onSaved(cleaned);
    onClose();
  };

  return (
    <div
      data-testid="edit-profile-modal"
      className="fixed inset-0 z-[90] bg-[#050406] text-stone-100 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Profile"
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleAvatarFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-stone-800/80 bg-[#0c090a] shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close edit profile"
          className="w-9 h-9 rounded-xl border border-stone-800 bg-[#140e0d] flex items-center justify-center text-stone-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-sm font-black tracking-wide text-white">Edit profile</h2>
        <button
          type="button"
          data-testid="save-profile-btn"
          onClick={handleSave}
          className="px-3.5 py-1.5 rounded-xl text-xs font-black text-[#050406] cursor-pointer"
          style={{
            background: "linear-gradient(135deg, #fff4cf 0%, #e6be7a 55%, #ff7a36 100%)",
          }}
        >
          Save
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6 max-w-lg w-full mx-auto space-y-5">
        {/* Circular Avatar Cropper */}
        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative w-24 h-24 rounded-full border-2 border-amber-300/70 bg-gradient-to-br from-[#2a1510] to-[#0c090a] overflow-hidden flex items-center justify-center cursor-pointer shadow-[0_0_24px_rgba(230,190,122,0.22)]"
          >
            {draft.avatarDataUrl ? (
              <img src={draft.avatarDataUrl} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              <User className="w-10 h-10 text-amber-200" />
            )}
            <span className="absolute inset-x-0 bottom-0 h-7 bg-black/65 flex items-center justify-center">
              <Camera className="w-3.5 h-3.5 text-amber-200" />
            </span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="text-xs font-bold text-amber-200 cursor-pointer"
          >
            Change photo (auto circular crop)
          </button>
        </div>

        {/* Fields */}
        <div className="rounded-2xl border border-stone-800 bg-[#0c090a] divide-y divide-stone-800/80 overflow-hidden">
          <label className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-xs font-bold text-stone-400 shrink-0">Nickname</span>
            <input
              type="text"
              data-testid="profile-nickname-input"
              value={draft.nickname}
              onChange={(e) => setDraft((p) => ({ ...p, nickname: e.target.value }))}
              className="flex-1 text-right bg-transparent text-xs font-bold text-white outline-none"
            />
          </label>

          <label className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-xs font-bold text-stone-400 shrink-0">User ID</span>
            <input
              type="text"
              value={draft.userId}
              onChange={(e) => setDraft((p) => ({ ...p, userId: e.target.value }))}
              className="flex-1 text-right bg-transparent text-xs font-mono text-amber-200 outline-none"
            />
          </label>

          <button
            type="button"
            onClick={() => setGenderSheet(true)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer hover:bg-white/5"
          >
            <span className="text-xs font-bold text-stone-400">Gender</span>
            <span className="flex items-center gap-1 text-xs font-bold text-white">
              {draft.gender}
              <ChevronRight className="w-3.5 h-3.5 text-stone-500" />
            </span>
          </button>

          <div className="px-4 py-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-400">Bio</span>
              <span className="text-[10px] font-mono text-stone-500">
                {draft.bio.length}/160
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={160}
              value={draft.bio}
              onChange={(e) => setDraft((p) => ({ ...p, bio: e.target.value }))}
              placeholder="Write a short creator bio..."
              className="w-full rounded-xl border border-stone-800 bg-[#050406] px-3 py-2 text-xs text-white outline-none focus:border-amber-300 resize-none"
            />
          </div>
        </div>

        {/* Social Links */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200 px-1">
            <Link2 className="w-3.5 h-3.5" />
            Social Links
          </div>
          <div className="rounded-2xl border border-stone-800 bg-[#0c090a] divide-y divide-stone-800/80">
            <label className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-bold text-stone-400">YouTube</span>
              <input
                type="text"
                value={draft.socialLinks.youtube || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    socialLinks: { ...p.socialLinks, youtube: e.target.value },
                  }))
                }
                placeholder="@channel"
                className="flex-1 text-right bg-transparent text-xs text-white outline-none placeholder:text-stone-600"
              />
            </label>
            <label className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-bold text-stone-400">Instagram</span>
              <input
                type="text"
                value={draft.socialLinks.instagram || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    socialLinks: { ...p.socialLinks, instagram: e.target.value },
                  }))
                }
                placeholder="@handle"
                className="flex-1 text-right bg-transparent text-xs text-white outline-none placeholder:text-stone-600"
              />
            </label>
            <label className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-xs font-bold text-stone-400">X / Twitter</span>
              <input
                type="text"
                value={draft.socialLinks.x || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    socialLinks: { ...p.socialLinks, x: e.target.value },
                  }))
                }
                placeholder="@handle"
                className="flex-1 text-right bg-transparent text-xs text-white outline-none placeholder:text-stone-600"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Gender Action Sheet */}
      {genderSheet && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 flex items-end justify-center p-4"
          onClick={() => setGenderSheet(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-stone-700 bg-[#0c090a] overflow-hidden divide-y divide-stone-800"
            onClick={(e) => e.stopPropagation()}
          >
            {GENDERS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setDraft((p) => ({ ...p, gender: g }));
                  setGenderSheet(false);
                }}
                className="w-full px-4 py-3.5 text-sm font-bold text-white hover:bg-amber-400/10 flex items-center justify-between cursor-pointer"
              >
                <span>{g}</span>
                {draft.gender === g && <Check className="w-4 h-4 text-amber-300" />}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setGenderSheet(false)}
              className="w-full px-4 py-3 text-sm font-bold text-stone-400 hover:bg-white/5 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
