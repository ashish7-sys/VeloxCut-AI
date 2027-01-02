import React, { useState } from "react";
import { Film, FolderKanban, KeyRound, LogOut, Sparkles, Activity, User as UserIcon } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export type StudioTab = "studio" | "jobs" | "library" | "effects";

interface TopNavProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onOpenVault: () => void;
  activeJobCount: number;
}

const NAV_ITEMS: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "studio", label: "Studio", icon: Sparkles },
  { id: "jobs", label: "Agency QA", icon: Activity },
  { id: "library", label: "Library", icon: FolderKanban },
  { id: "effects", label: "Effects", icon: Film },
];

export function TopNav({ activeTab, onSelectTab, onOpenVault, activeJobCount }: TopNavProps) {
  const { user, byokKeys, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 h-14 bg-[#050406]/95 backdrop-blur-md border-b border-white/8">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Zone 1: Brand */}
          <button
            type="button"
            onClick={() => onSelectTab("studio")}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <div className="h-8 w-8 rounded-lg bg-[#e6be7a] text-[#050406] flex items-center justify-center">
              <Film className="h-4 w-4" />
            </div>
            <span className="font-bold text-sm sm:text-base tracking-tight text-white whitespace-nowrap">
              VeloxCut AI
            </span>
          </button>

          {/* Zone 2: Desktop Primary Nav */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-white/10 text-white"
                      : "border-stone-700 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${isActive ? "text-[#e6be7a]" : ""}`} />
                  {item.label}
                  {item.id === "jobs" && activeJobCount > 0 && (
                    <span className="ml-0.5 text-[10px] font-mono text-[#e6be7a]">
                      ({activeJobCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: BYOK Key Status + Profile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenVault}
              className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                byokKeys?.geminiKey
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/20"
              }`}
              title="Manage your BYOK API keys"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {byokKeys?.geminiKey ? "BYOK Verified" : "Add Key"}
              </span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Account menu"
                className="h-9 w-9 rounded-lg border border-white/12 bg-[#12161D] flex items-center justify-center overflow-hidden hover:border-white/25 cursor-pointer"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "User avatar"}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <UserIcon className="h-4 w-4 text-stone-300" />
                )}
              </button>

              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-2 w-56 z-50 rounded-xl bg-[#12161D] border border-white/12 p-2 shadow-2xl space-y-1">
                    <div className="px-3 py-2 border-b border-white/8">
                      <p className="text-xs font-semibold text-white truncate">
                        {user?.displayName || "Studio Creator"}
                      </p>
                      <p className="text-[11px] text-stone-300 truncate">{user?.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenVault();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs text-stone-300 hover:bg-white/8 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#e6be7a]" />
                      API Key Vault
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void logout();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile bottom tab bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#050406]/95 backdrop-blur-md border-t border-white/10 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-4 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold cursor-pointer ${
                  isActive ? "text-[#e6be7a]" : "text-stone-300"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
