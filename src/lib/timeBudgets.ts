export interface TimeBudgetTier {
  sec: number;
  label: string;
  tierName: string;
  spacingSec: number;
  directorModel: string;
  depthAnd3D: string;
  maxQaPasses: number;
  reserveSec: number;
}

export const TIME_BUDGET_TIERS: TimeBudgetTier[] = [
  {
    sec: 600,
    label: "10m",
    tierName: "Express",
    spacingSec: 2,
    directorModel: "Gemini Flash",
    depthAnd3D: "Fast Rembg matte + zoompan motion blur",
    maxQaPasses: 1,
    reserveSec: 120,
  },
  {
    sec: 1200,
    label: "20m",
    tierName: "Balanced",
    spacingSec: 4,
    directorModel: "Gemini Flash",
    depthAnd3D: "RVM matte + Blender EEVEE 3D text + drop optical flow",
    maxQaPasses: 2,
    reserveSec: 180,
  },
  {
    sec: 3600,
    label: "1h",
    tierName: "Pro Studio",
    spacingSec: 8,
    directorModel: "Gemini Pro + Code Writers",
    depthAnd3D: "Full SAM2 matte + GLB 3D assets + Remotion",
    maxQaPasses: 3,
    reserveSec: 300,
  },
  {
    sec: 10800,
    label: "3h",
    tierName: "Cinema",
    spacingSec: 15,
    directorModel: "Gemini Pro + DeepSeek R1",
    depthAnd3D: "Multi-pass 3D animation + full optical flow",
    maxQaPasses: 5,
    reserveSec: 600,
  },
  {
    sec: 21600,
    label: "6h",
    tierName: "Max Deep",
    spacingSec: 25,
    directorModel: "Multi-model ensemble",
    depthAnd3D: "Multi-scene 3D + per-beat QA verification",
    maxQaPasses: 8,
    reserveSec: 900,
  },
];

export function formatDurationCompact(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return s > 0 ? `${m}m ${s}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
}

export function formatTimecodeMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}
