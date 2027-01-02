import React, { useEffect, useRef, useState } from "react";

interface LaunchIntroSplashProps {
  appReady: boolean;
  onComplete: () => void;
}

const DURATION = 4.0;

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeOutBack = (t: number, s = 1.9) =>
  1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);

interface DustMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  isCrimson: boolean;
  phase: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  isHot: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  color: string;
}

interface BoltSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface LightningBolt {
  segs: BoltSeg[];
  life: number;
  decay: number;
  isCrimson: boolean;
}

interface EqBarItem {
  el: SVGRectElement;
  baseY: number;
  maxH: number;
  phase: number;
  freq: number;
}

export const LaunchIntroSplash: React.FC<LaunchIntroSplashProps> = ({
  appReady,
  onComplete,
}) => {
  const [fadingOut, setFadingOut] = useState(false);

  const appReadyRef = useRef(appReady);
  appReadyRef.current = appReady;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const cameraRigRef = useRef<HTMLDivElement | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const planeBackRef = useRef<HTMLDivElement | null>(null);
  const planeMidRef = useRef<HTMLDivElement | null>(null);
  const planeCoreRef = useRef<HTMLDivElement | null>(null);
  const planeFrontRef = useRef<HTMLDivElement | null>(null);

  const intactVRef = useRef<SVGGElement | null>(null);
  const fracturedVRef = useRef<SVGGElement | null>(null);
  const shardTLRef = useRef<SVGGElement | null>(null);
  const shardTRRef = useRef<SVGGElement | null>(null);
  const shardBotRef = useRef<SVGGElement | null>(null);
  const permSlashLineRef = useRef<SVGLineElement | null>(null);
  const vSheenRectRef = useRef<SVGRectElement | null>(null);
  const playCrystalRef = useRef<SVGGElement | null>(null);

  const filmBackRef = useRef<SVGGElement | null>(null);
  const filmFrontRef = useRef<SVGGElement | null>(null);
  const eqGroupRef = useRef<SVGGElement | null>(null);
  const miniPlayheadRef = useRef<SVGGElement | null>(null);
  const camRigIconRef = useRef<SVGGElement | null>(null);
  const camRecLedRef = useRef<SVGCircleElement | null>(null);
  const poly1Ref = useRef<SVGGElement | null>(null);
  const poly2Ref = useRef<SVGGElement | null>(null);
  const poly3Ref = useRef<SVGGElement | null>(null);
  const poly4Ref = useRef<SVGGElement | null>(null);

  const brandBlockRef = useRef<HTMLDivElement | null>(null);
  const brandTitleRef = useRef<HTMLDivElement | null>(null);
  const brandSubtitleRef = useRef<HTMLDivElement | null>(null);
  const hudBlockRef = useRef<HTMLDivElement | null>(null);
  const hudBarShellRef = useRef<HTMLDivElement | null>(null);
  const hudBarFillRef = useRef<HTMLDivElement | null>(null);
  const hudEnergyOrbRef = useRef<HTMLDivElement | null>(null);
  const hudPercentRef = useRef<HTMLDivElement | null>(null);
  const hudStatusRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const cameraRig = cameraRigRef.current;
    const flashOverlay = flashOverlayRef.current;
    const bgCanvas = bgCanvasRef.current;
    const fgCanvas = fgCanvasRef.current;
    const eqGroup = eqGroupRef.current;
    if (!root || !cameraRig || !flashOverlay || !bgCanvas || !fgCanvas || !eqGroup) {
      return;
    }

    const bgCtx = bgCanvas.getContext("2d");
    const fgCtx = fgCanvas.getContext("2d");
    if (!bgCtx || !fgCtx) return;

    const pcbLines = Array.from(root.querySelectorAll<SVGPathElement>(".vx-pcb-line"));
    const pcbNodes = Array.from(root.querySelectorAll<SVGCircleElement>(".vx-pcb-node"));
    const polys = [poly1Ref.current, poly2Ref.current, poly3Ref.current, poly4Ref.current];

    // Build Audio Equalizer bars inside SVG once
    while (eqGroup.firstChild) eqGroup.removeChild(eqGroup.firstChild);
    const eqBars: EqBarItem[] = [];
    const NS = "http://www.w3.org/2000/svg";
    const eqCount = 32;
    for (let i = 0; i < eqCount; i++) {
      const isLeft = i < eqCount / 2;
      const local = isLeft ? i : i - eqCount / 2;
      const u = local / (eqCount / 2 - 1);
      const x = isLeft ? lerp(98, 212, u) : lerp(288, 402, u);
      const arch = Math.sin(u * Math.PI);
      const baseY = 342 - arch * 18;
      const maxH = 14 + arch * 36 + (i % 3) * 5;
      const rect = document.createElementNS(NS, "rect");
      rect.setAttribute("x", x.toFixed(1));
      rect.setAttribute("y", baseY.toFixed(1));
      rect.setAttribute("width", "3.6");
      rect.setAttribute("height", "2");
      rect.setAttribute("rx", "1.8");
      rect.setAttribute("fill", "url(#vxEqBarGrad)");
      eqGroup.appendChild(rect);
      eqBars.push({ el: rect, baseY, maxH, phase: i * 0.55, freq: 4.4 + (i % 5) * 1.25 });
    }

    // Optional clean AudioContext handle (stays dormant unless resumed by user gesture, torn down safely)
    let audioCtx: AudioContext | null = null;
    const playTone = (freqStart: number, freqEnd: number, dur: number, vol: number, type: OscillatorType) => {
      if (!audioCtx || audioCtx.state !== "running") return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    };

    let cw = window.innerWidth;
    let ch = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const handleResize = () => {
      const rect = root.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      cw = rect.width;
      ch = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      [bgCanvas, fgCanvas].forEach((c) => {
        c.width = Math.round(cw * dpr);
        c.height = Math.round(ch * dpr);
        const ctx = c.getContext("2d");
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      });
    };

    handleResize();

    const targetTilt = { x: 0, y: 0 };
    const currentTilt = { x: 0, y: 0 };

    const handlePointerMove = (e: MouseEvent | TouchEvent) => {
      const rect = root.getBoundingClientRect();
      const pt = "touches" in e ? e.touches[0] : e;
      if (!pt || !rect.width || !rect.height) return;
      targetTilt.x = clamp((pt.clientX - rect.left) / rect.width, 0, 1) * 2 - 1;
      targetTilt.y = -(clamp((pt.clientY - rect.top) / rect.height, 0, 1) * 2 - 1);
    };

    const resetTilt = () => {
      targetTilt.x = 0;
      targetTilt.y = 0;
    };

    root.addEventListener("mousemove", handlePointerMove);
    root.addEventListener("mouseleave", resetTilt);
    root.addEventListener("touchmove", handlePointerMove, { passive: true });
    root.addEventListener("touchend", resetTilt);
    window.addEventListener("resize", handleResize);

    const dustMotes: DustMote[] = Array.from({ length: 64 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.7 + Math.random() * 2.0,
      vx: 0.008 + Math.random() * 0.016,
      vy: -0.012 - Math.random() * 0.022,
      alpha: 0.16 + Math.random() * 0.58,
      isCrimson: Math.random() < 0.24,
      phase: Math.random() * Math.PI * 2,
    }));

    const sparks: Spark[] = [];
    const shockwaves: Shockwave[] = [];
    const lightningBolts: LightningBolt[] = [];
    let nextBoltTime = 0;

    const spawnSparks = (x: number, y: number, count: number, speedScale = 1, upwardBias = 0) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = (70 + Math.random() * 260) * speedScale;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - upwardBias,
          life: 0.35 + Math.random() * 0.55,
          size: 1.1 + Math.random() * 2.3,
          isHot: Math.random() < 0.5,
        });
      }
    };

    const spawnCutLineSparks = (x1: number, y1: number, x2: number, y2: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const u = Math.random();
        const px = lerp(x1, x2, u);
        const py = lerp(y1, y2, u);
        const angle = Math.atan2(y2 - y1, x2 - x1) + (Math.random() - 0.5) * 1.4;
        const spd = 90 + Math.random() * 280;
        sparks.push({
          x: px,
          y: py,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 30,
          life: 0.35 + Math.random() * 0.5,
          size: 1.2 + Math.random() * 2.4,
          isHot: Math.random() < 0.55,
        });
      }
    };

    const spawnShockwave = (x: number, y: number, maxR: number, color: string) => {
      shockwaves.push({ x, y, r: 8, maxR, life: 1.0, color });
    };

    const generateBoltSegments = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      displace: number,
      depth: number,
    ): BoltSeg[] => {
      if (depth === 0) return [{ x1, y1, x2, y2 }];
      const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displace;
      const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displace;
      const segs = [
        ...generateBoltSegments(x1, y1, mx, my, displace * 0.55, depth - 1),
        ...generateBoltSegments(mx, my, x2, y2, displace * 0.55, depth - 1),
      ];
      if (depth >= 2 && Math.random() < 0.4) {
        const bx = mx + (Math.random() - 0.5) * displace * 1.4;
        const by = my + (Math.random() - 0.5) * displace * 1.4;
        segs.push(...generateBoltSegments(mx, my, bx, by, displace * 0.4, depth - 2));
      }
      return segs;
    };

    const spawnLightningArc = (x1: number, y1: number, x2: number, y2: number, isCrimson = false) => {
      lightningBolts.push({
        segs: generateBoltSegments(x1, y1, x2, y2, Math.hypot(x2 - x1, y2 - y1) * 0.28, 3),
        life: 1.0,
        decay: 5.0 + Math.random() * 2.5,
        isCrimson,
      });
    };

    const drawPlasmaBlade = (cx: number, cy: number, angleRad: number, len: number, fade: number) => {
      fgCtx.save();
      fgCtx.translate(cx, cy);
      fgCtx.rotate(angleRad);
      const g = fgCtx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
      g.addColorStop(0, "rgba(255,30,15,0)");
      g.addColorStop(0.5, `rgba(255,95,35,${(fade * 0.98).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,30,15,0)");
      fgCtx.fillStyle = g;
      fgCtx.fillRect(-len * 0.5, -16 * fade, len, 32 * fade);
      fgCtx.fillStyle = `rgba(255, 253, 232, ${(fade * 0.98).toFixed(3)})`;
      fgCtx.fillRect(-len * 0.48, -2.6, len * 0.96, 5.2);
      fgCtx.restore();
    };

    const beats = {
      vSlam: false,
      slash1: false,
      slash2: false,
      coreIgnite: false,
      titleSlam: false,
      lockIn100: false,
    };

    let elapsed = 0;
    let lastTime = performance.now();
    let rafId = 0;
    let exitStarted = false;
    let exitTimeoutId: number | null = null;

    const triggerFadeOut = () => {
      if (exitStarted) return;
      exitStarted = true;
      setFadingOut(true);
      exitTimeoutId = window.setTimeout(() => {
        onCompleteRef.current();
      }, 420);
    };

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;
      const t = elapsed;

      // Center of the emblem scaled nicely for both mobile and widescreen desktop
      const cx = cw * 0.5;
      const cy = ch * 0.34;
      const unitScale = Math.min(cw, ch * 0.65);

      // --- Beats ---
      if (t >= 0.14 && !beats.vSlam) {
        beats.vSlam = true;
        playTone(160, 32, 0.42, 0.38, "sine");
        spawnShockwave(cx, cy, unitScale * 0.58, "rgba(255, 215, 125, 0.92)");
        spawnSparks(cx, cy, 34, 1.25, 25);
      }
      if (t >= 0.56 && !beats.slash1) {
        beats.slash1 = true;
        playTone(1450, 520, 0.22, 0.1, "sawtooth");
        spawnCutLineSparks(
          cx - unitScale * 0.32,
          cy + unitScale * 0.22,
          cx + unitScale * 0.28,
          cy - unitScale * 0.24,
          40,
        );
        spawnLightningArc(
          cx - unitScale * 0.28,
          cy + unitScale * 0.18,
          cx + unitScale * 0.24,
          cy - unitScale * 0.2,
          true,
        );
      }
      if (t >= 1.16 && !beats.slash2) {
        beats.slash2 = true;
        playTone(1760, 620, 0.22, 0.1, "sawtooth");
        spawnCutLineSparks(
          cx - unitScale * 0.12,
          cy - unitScale * 0.08,
          cx + unitScale * 0.34,
          cy + unitScale * 0.18,
          40,
        );
        spawnLightningArc(
          cx - unitScale * 0.1,
          cy - unitScale * 0.04,
          cx + unitScale * 0.3,
          cy + unitScale * 0.14,
          false,
        );
        spawnShockwave(cx, cy, unitScale * 0.62, "rgba(255, 95, 35, 0.9)");
      }
      if (t >= 1.76 && !beats.coreIgnite) {
        beats.coreIgnite = true;
        playTone(95, 420, 0.28, 0.22, "triangle");
        spawnShockwave(cx, cy, unitScale * 0.72, "rgba(255, 65, 25, 0.95)");
        spawnSparks(cx, cy, 42, 1.35, 40);
      }
      if (t >= 2.42 && !beats.titleSlam) {
        beats.titleSlam = true;
        playTone(140, 32, 0.36, 0.28, "sine");
      }
      if (t >= 3.85 && !beats.lockIn100) {
        beats.lockIn100 = true;
        spawnShockwave(cx, cy, unitScale * 0.78, "rgba(255, 228, 150, 0.95)");
        spawnSparks(cx, cy, 30, 1.0, 35);
      }

      // --- Camera Rig ---
      let camScale = 1.0;
      let shakeX = 0;
      let shakeY = 0;
      let flashOp = 0;
      let glitchMode: "none" | "soft" | "hard" = "none";

      if (t >= 0.12 && t <= 0.36) {
        const p = 1 - (t - 0.12) / 0.24;
        shakeX = (Math.random() - 0.5) * 14 * p;
        shakeY = (Math.random() - 0.5) * 14 * p;
        flashOp = Math.max(0, (1 - (t - 0.12) / 0.14) * 0.65);
        camScale = 1 + p * 0.05;
      } else if (t >= 0.55 && t <= 0.85) {
        const p = 1 - (t - 0.55) / 0.3;
        shakeX = (Math.random() - 0.5) * 18 * p;
        shakeY = (Math.random() - 0.5) * 12 * p;
        flashOp = Math.max(0, (1 - (t - 0.55) / 0.12) * 0.82);
        camScale = 1 + Math.sin(clamp((t - 0.55) / 0.22) * Math.PI) * 0.09;
        glitchMode = t <= 0.72 ? "hard" : "soft";
      } else if (t >= 1.15 && t <= 1.48) {
        const p = 1 - (t - 1.15) / 0.33;
        shakeX = (Math.random() - 0.5) * 16 * p;
        shakeY = (Math.random() - 0.5) * 16 * p;
        flashOp = Math.max(0, (1 - (t - 1.15) / 0.12) * 0.75);
        camScale = 1 + Math.sin(clamp((t - 1.15) / 0.24) * Math.PI) * 0.11;
        glitchMode = t <= 1.32 ? "hard" : "soft";
      } else if (t >= 1.76 && t <= 2.04) {
        const p = 1 - (t - 1.76) / 0.28;
        shakeX = (Math.random() - 0.5) * 10 * p;
        shakeY = (Math.random() - 0.5) * 10 * p;
        flashOp = Math.max(0, (1 - (t - 1.76) / 0.14) * 0.5);
        camScale = 1 + p * 0.06;
      } else if (t >= 2.4 && t <= 2.58) {
        glitchMode = "soft";
        shakeY = (Math.random() - 0.5) * 6;
      } else if (t >= 3.84 && t <= 4.1) {
        flashOp = Math.max(0, (1 - (t - 3.84) / 0.22) * 0.55);
        camScale = 1 + Math.sin(clamp((t - 3.84) / 0.26) * Math.PI) * 0.03;
      }

      flashOverlay.style.opacity = flashOp.toFixed(3);
      cameraRig.classList.toggle("vx-rgb-glitch-hard", glitchMode === "hard");
      cameraRig.classList.toggle("vx-rgb-glitch-soft", glitchMode === "soft");
      cameraRig.style.transform = `translate3d(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px, 0) scale(${camScale.toFixed(3)})`;

      // --- 2.5D Parallax Planes ---
      currentTilt.x = lerp(currentTilt.x, targetTilt.x, 0.09);
      currentTilt.y = lerp(currentTilt.y, targetTilt.y, 0.09);
      const idleFloatY = t > 2.6 ? Math.sin((t - 2.6) * 1.4) * 4.0 : 0;
      const rx = currentTilt.y * 13;
      const ry = currentTilt.x * 15;

      if (planeBackRef.current) {
        planeBackRef.current.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${(-currentTilt.x * 12).toFixed(1)}px, ${(idleFloatY * 0.5 - currentTilt.y * 12).toFixed(1)}px, -48px)`;
      }
      if (planeMidRef.current) {
        planeMidRef.current.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(0px, ${idleFloatY.toFixed(1)}px, 0px)`;
      }
      if (planeCoreRef.current) {
        planeCoreRef.current.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${(currentTilt.x * 7).toFixed(1)}px, ${(idleFloatY * 1.1 + currentTilt.y * 7).toFixed(1)}px, 28px)`;
      }
      if (planeFrontRef.current) {
        planeFrontRef.current.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${(currentTilt.x * 15).toFixed(1)}px, ${(idleFloatY * 1.25 + currentTilt.y * 15).toFixed(1)}px, 54px)`;
      }

      // --- Emblem Transformation ---
      if (t < 0.61) {
        if (intactVRef.current) {
          intactVRef.current.style.opacity = "1";
          const slamP = easeOutExpo(clamp(t / 0.22));
          intactVRef.current.style.transformOrigin = "250px 250px";
          intactVRef.current.style.transform = `scale(${lerp(2.6, 1.0, slamP).toFixed(3)})`;
        }
        if (fracturedVRef.current) fracturedVRef.current.style.opacity = "0";
      } else {
        if (intactVRef.current) intactVRef.current.style.opacity = "0";
        if (fracturedVRef.current) fracturedVRef.current.style.opacity = "1";

        const cut1P = easeOutBack(clamp((t - 0.61) / 0.34), 1.65);
        if (shardTLRef.current) {
          shardTLRef.current.style.transformOrigin = "165px 190px";
          shardTLRef.current.style.transform = `translate(${lerp(24, 0, cut1P).toFixed(1)}px, ${lerp(18, 0, cut1P).toFixed(1)}px) rotate(${lerp(8, 0, cut1P).toFixed(2)}deg)`;
        }
        const cut2P = t < 1.2 ? 0 : easeOutBack(clamp((t - 1.2) / 0.34), 1.75);
        if (shardTRRef.current) {
          shardTRRef.current.style.transformOrigin = "340px 190px";
          shardTRRef.current.style.transform = `translate(${lerp(-22, 0, cut2P).toFixed(1)}px, ${lerp(14, 0, cut2P).toFixed(1)}px) rotate(${lerp(-6, 0, cut2P).toFixed(2)}deg)`;
        }
        if (shardBotRef.current) {
          shardBotRef.current.style.transformOrigin = "250px 330px";
          shardBotRef.current.style.transform = `translate(0px, ${lerp(-26, 0, cut2P).toFixed(1)}px) scale(${lerp(0.95, 1, cut2P).toFixed(3)})`;
        }
        permSlashLineRef.current?.setAttribute(
          "opacity",
          clamp((t - 0.62) / 0.25, 0, 0.85).toFixed(3),
        );
        const sheenW = t < 3.2 ? clamp((t - 2.15) / 0.65) : ((t - 3.2) % 3.8) / 0.75;
        if (vSheenRectRef.current) {
          if (sheenW > 0 && sheenW < 1) {
            vSheenRectRef.current.setAttribute("x", lerp(-220, 560, sheenW).toFixed(1));
            vSheenRectRef.current.setAttribute("opacity", Math.sin(sheenW * Math.PI).toFixed(3));
          } else {
            vSheenRectRef.current.setAttribute("opacity", "0");
          }
        }
      }

      // Ruby Play Crystal Core
      const coreP = easeOutBack(clamp((t - 1.75) / 0.36), 2.1);
      const corePulse = t > 2.3 ? 1 + Math.sin((t - 2.3) * 3.8) * 0.032 : 1;
      if (playCrystalRef.current) {
        playCrystalRef.current.style.transformOrigin = "252px 242px";
        playCrystalRef.current.style.opacity = clamp((t - 1.74) / 0.12).toFixed(3);
        playCrystalRef.current.style.transform = `scale(${(Math.max(0.01, coreP) * corePulse).toFixed(3)})`;
      }

      // Back PCB & Filmstrip
      const pcbP = easeOutExpo(clamp((t - 1.8) / 0.48));
      if (planeBackRef.current) {
        planeBackRef.current.style.opacity = clamp((t - 1.76) / 0.2).toFixed(3);
      }
      pcbLines.forEach((line) => line.setAttribute("stroke-dashoffset", lerp(140, 0, pcbP).toFixed(1)));
      pcbNodes.forEach((node) => node.setAttribute("opacity", clamp((pcbP - 0.6) * 2.5).toFixed(3)));

      const filmP = easeOutExpo(clamp((t - 1.84) / 0.48));
      if (filmBackRef.current) {
        filmBackRef.current.style.opacity = filmP.toFixed(3);
        filmBackRef.current.style.transformOrigin = "250px 250px";
        filmBackRef.current.style.transform = `scale(${lerp(0.68, 1, filmP).toFixed(3)}) rotate(${lerp(-22, 0, filmP).toFixed(2)}deg)`;
      }
      if (filmFrontRef.current) {
        filmFrontRef.current.style.opacity = filmP.toFixed(3);
        filmFrontRef.current.style.transformOrigin = "250px 340px";
        filmFrontRef.current.style.transform = `scale(${lerp(0.68, 1, filmP).toFixed(3)}) rotate(${lerp(20, 0, filmP).toFixed(2)}deg)`;
      }

      // Audio EQ & mini playhead
      const eqIn = easeOutExpo(clamp((t - 1.96) / 0.35));
      eqGroup.style.opacity = eqIn.toFixed(3);
      miniPlayheadRef.current?.setAttribute("opacity", eqIn.toFixed(3));
      for (let i = 0; i < eqBars.length; i++) {
        const b = eqBars[i];
        const wave =
          (Math.sin(t * b.freq + b.phase) * 0.5 + 0.5) * 0.72 +
          (Math.cos(t * 7.8 - b.phase) * 0.5 + 0.5) * 0.28;
        const h = Math.max(2, b.maxH * wave * eqIn);
        b.el.setAttribute("height", h.toFixed(1));
        b.el.setAttribute("y", (b.baseY - h).toFixed(1));
      }

      // Floating Wireframe Polyhedra & Camera Rig (preserve base coordinates!)
      const polyCoords: Array<[number, number]> = [
        [86, 196],
        [134, 388],
        [382, 384],
        [418, 178],
      ];
      polys.forEach((p, idx) => {
        if (!p) return;
        const [bx, by] = polyCoords[idx];
        const pop = easeOutBack(clamp((t - 2.02 - idx * 0.06) / 0.28), 1.6);
        p.style.opacity = clamp((t - 2.02 - idx * 0.06) / 0.14).toFixed(3);
        const bob = t > 2.4 ? Math.sin(t * 1.6 + idx * 1.5) * 5.0 : 0;
        p.style.transform = `translate(${bx}px, ${(by + lerp(18, 0, pop) + bob).toFixed(1)}px)`;
      });
      if (camRigIconRef.current) {
        camRigIconRef.current.style.opacity = clamp((t - 2.08) / 0.2).toFixed(3);
      }
      camRecLedRef.current?.setAttribute("opacity", Math.sin(t * 7.0) > 0 ? "1" : "0.2");

      // Brand Kinetic Typography
      const titleP = easeOutExpo(clamp((t - 2.4) / 0.38));
      if (brandBlockRef.current) brandBlockRef.current.style.opacity = titleP.toFixed(3);
      if (brandTitleRef.current) {
        brandTitleRef.current.style.transform = `translateY(${lerp(34, 0, titleP).toFixed(1)}px) scale(${lerp(1.14, 1, titleP).toFixed(3)})`;
        brandTitleRef.current.style.letterSpacing = `${lerp(0.22, 0.085, titleP).toFixed(3)}em`;
        const titleSheen = t < 3.4 ? clamp((t - 2.68) / 0.65) : ((t - 3.4) % 3.6) / 0.85;
        brandTitleRef.current.style.setProperty(
          "--sheen-pos",
          `${(titleSheen <= 1 ? lerp(160, -80, titleSheen) : 160).toFixed(1)}%`,
        );
      }
      const subP = easeOutExpo(clamp((t - 2.62) / 0.36));
      if (brandSubtitleRef.current) {
        brandSubtitleRef.current.style.opacity = subP.toFixed(3);
        brandSubtitleRef.current.style.transform = `translateY(${lerp(10, 0, subP).toFixed(1)}px)`;
        brandSubtitleRef.current.style.letterSpacing = `${lerp(0.32, 0.2, subP).toFixed(3)}em`;
      }

      // Precision HUD Bar
      const hudIn = easeOutExpo(clamp((t - 0.14) / 0.22));
      if (hudBlockRef.current) {
        hudBlockRef.current.style.opacity = hudIn.toFixed(3);
        hudBlockRef.current.style.transform = `translateY(${lerp(16, 0, hudIn).toFixed(1)}px)`;
      }

      let pctVal = 0;
      if (t < 0.55) pctVal = lerp(0, 18, easeOutExpo(clamp((t - 0.14) / 0.38)));
      else if (t < 1.15) pctVal = lerp(18, 42, easeOutExpo(clamp((t - 0.55) / 0.42)));
      else if (t < 1.75) pctVal = lerp(42, 65, easeOutExpo(clamp((t - 1.15) / 0.42)));
      else if (t < 2.4) pctVal = lerp(65, 88, easeOutExpo(clamp((t - 1.75) / 0.52)));
      else pctVal = lerp(88, 100, easeOutExpo(clamp((t - 2.4) / 1.45)));

      const pct = Math.round(pctVal);
      if (hudBarFillRef.current) hudBarFillRef.current.style.width = `${pctVal.toFixed(2)}%`;
      if (hudPercentRef.current) hudPercentRef.current.textContent = `${pct}%`;

      const orbActive = pctVal > 2 && pctVal < 99.6;
      if (hudEnergyOrbRef.current) {
        hudEnergyOrbRef.current.style.opacity = orbActive ? "1" : pctVal >= 99.6 ? "0.5" : "0";
      }
      if (orbActive && Math.random() < 0.55 && hudBarShellRef.current) {
        const fRect = root.getBoundingClientRect();
        const bRect = hudBarShellRef.current.getBoundingClientRect();
        const orbX = bRect.left - fRect.left + bRect.width * (pctVal / 100);
        const orbY = bRect.top - fRect.top + bRect.height * 0.5;
        spawnSparks(orbX, orbY, 2, 0.32, 32);
      }
      if (hudStatusRef.current) {
        hudStatusRef.current.textContent = pct >= 100 ? "AI ENGINE READY" : "LOADING AI ENGINE...";
      }

      // --- Background Canvas: God Rays + Embers ---
      bgCtx.clearRect(0, 0, cw, ch);
      const rayAlpha = easeOutExpo(clamp(t / 0.45));
      if (rayAlpha > 0.01) {
        bgCtx.save();
        bgCtx.globalCompositeOperation = "lighter";
        const rays = [
          { angle: 0.56, width: cw * 0.44, len: Math.max(cw, ch) * 0.95, op: 0.16 },
          { angle: 0.72, width: cw * 0.3, len: Math.max(cw, ch) * 0.85, op: 0.12 },
          { angle: 0.42, width: cw * 0.26, len: Math.max(cw, ch) * 0.8, op: 0.1 },
        ];
        rays.forEach((r, i) => {
          const breathe = 0.85 + Math.sin(t * 1.2 + i * 1.7) * 0.15;
          bgCtx.save();
          bgCtx.translate(-cw * 0.04, -ch * 0.06);
          bgCtx.rotate(r.angle + Math.sin(t * 0.35 + i) * 0.025);
          const g = bgCtx.createLinearGradient(0, 0, 0, r.len);
          g.addColorStop(0, `rgba(255, 226, 162, ${(r.op * rayAlpha * breathe).toFixed(3)})`);
          g.addColorStop(0.45, `rgba(230, 155, 72, ${(r.op * 0.45 * rayAlpha * breathe).toFixed(3)})`);
          g.addColorStop(1, "rgba(0, 0, 0, 0)");
          bgCtx.fillStyle = g;
          bgCtx.beginPath();
          bgCtx.moveTo(-r.width * 0.15, 0);
          bgCtx.lineTo(r.width * 0.15, 0);
          bgCtx.lineTo(r.width * 0.65, r.len);
          bgCtx.lineTo(-r.width * 0.65, r.len);
          bgCtx.closePath();
          bgCtx.fill();
          bgCtx.restore();
        });
        bgCtx.restore();
      }

      bgCtx.save();
      bgCtx.globalCompositeOperation = "lighter";
      for (let i = 0; i < dustMotes.length; i++) {
        const m = dustMotes[i];
        m.x = (m.x + m.vx * dt + 1) % 1;
        m.y = (m.y + m.vy * dt + 1) % 1;
        const twinkle = 0.55 + Math.sin(t * 2.5 + m.phase) * 0.45;
        const a = m.alpha * twinkle * rayAlpha;
        if (a <= 0.01) continue;
        bgCtx.fillStyle = m.isCrimson
          ? `rgba(255, 78, 36, ${a.toFixed(3)})`
          : `rgba(255, 226, 160, ${a.toFixed(3)})`;
        bgCtx.beginPath();
        bgCtx.arc(m.x * cw, m.y * ch, m.r, 0, Math.PI * 2);
        bgCtx.fill();
      }
      bgCtx.restore();

      // --- Foreground Canvas: Blades, Flare, Lightning, Shockwaves, Sparks ---
      fgCtx.clearRect(0, 0, cw, ch);
      fgCtx.save();
      fgCtx.globalCompositeOperation = "lighter";

      if (t >= 0.55 && t <= 0.84) {
        const p = clamp((t - 0.55) / 0.29);
        drawPlasmaBlade(
          cx - unitScale * 0.04,
          cy - unitScale * 0.01,
          -0.92,
          easeOutExpo(clamp(p * 2.4)) * unitScale * 1.15,
          Math.sin(p * Math.PI),
        );
      }
      if (t >= 1.15 && t <= 1.44) {
        const p = clamp((t - 1.15) / 0.29);
        drawPlasmaBlade(
          cx + unitScale * 0.06,
          cy + unitScale * 0.03,
          0.52,
          easeOutExpo(clamp(p * 2.4)) * unitScale * 1.05,
          Math.sin(p * Math.PI),
        );
      }

      let flareAlpha = 0;
      if (t >= 1.76 && t <= 2.28) flareAlpha = Math.sin(clamp((t - 1.76) / 0.52) * Math.PI) * 0.9;
      else if (t >= 3.82 && t <= 4.35) flareAlpha = Math.sin(clamp((t - 3.82) / 0.53) * Math.PI) * 0.95;

      if (flareAlpha > 0.01) {
        const fw = Math.min(cw * 0.98, unitScale * 1.7);
        const fg = fgCtx.createLinearGradient(cx - fw * 0.5, cy, cx + fw * 0.5, cy);
        fg.addColorStop(0, "rgba(255,180,80,0)");
        fg.addColorStop(0.35, `rgba(255,120,40,${(flareAlpha * 0.4).toFixed(3)})`);
        fg.addColorStop(0.5, `rgba(255,250,225,${flareAlpha.toFixed(3)})`);
        fg.addColorStop(0.65, `rgba(255,120,40,${(flareAlpha * 0.4).toFixed(3)})`);
        fg.addColorStop(1, "rgba(255,180,80,0)");
        fgCtx.fillStyle = fg;
        fgCtx.fillRect(cx - fw * 0.5, cy - 3.5, fw, 7);
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r = lerp(sw.r, sw.maxR, dt * 8.0);
        sw.life -= dt * 2.3;
        if (sw.life <= 0) {
          shockwaves.splice(i, 1);
          continue;
        }
        fgCtx.strokeStyle = sw.color;
        fgCtx.globalAlpha = clamp(sw.life);
        fgCtx.lineWidth = 2.8 * sw.life;
        fgCtx.beginPath();
        fgCtx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        fgCtx.stroke();
      }
      fgCtx.globalAlpha = 1;

      if (t > 1.78 && t >= nextBoltTime) {
        if (Math.random() < 0.55) {
          spawnLightningArc(
            cx + unitScale * 0.16,
            cy - unitScale * 0.18,
            cx - unitScale * 0.2,
            cy + unitScale * 0.15,
            Math.random() < 0.45,
          );
        } else {
          const side = Math.random() < 0.5 ? -1 : 1;
          spawnLightningArc(
            cx + side * unitScale * 0.36,
            cy + unitScale * 0.03,
            cx + side * unitScale * 0.14,
            cy + unitScale * 0.2,
            Math.random() < 0.5,
          );
        }
        nextBoltTime = t + (t < 3.6 ? 0.11 + Math.random() * 0.13 : 0.42 + Math.random() * 0.65);
      }

      for (let i = lightningBolts.length - 1; i >= 0; i--) {
        const b = lightningBolts[i];
        b.life -= dt * b.decay;
        if (b.life <= 0) {
          lightningBolts.splice(i, 1);
          continue;
        }
        const a = clamp(b.life);
        fgCtx.lineCap = "round";
        fgCtx.strokeStyle = b.isCrimson
          ? `rgba(255, 48, 20, ${(a * 0.78).toFixed(3)})`
          : `rgba(255, 202, 95, ${(a * 0.78).toFixed(3)})`;
        fgCtx.lineWidth = 4.2;
        fgCtx.beginPath();
        b.segs.forEach((s) => {
          fgCtx.moveTo(s.x1, s.y1);
          fgCtx.lineTo(s.x2, s.y2);
        });
        fgCtx.stroke();
        fgCtx.strokeStyle = `rgba(255, 254, 240, ${(a * 0.96).toFixed(3)})`;
        fgCtx.lineWidth = 1.4;
        fgCtx.stroke();
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.vx *= 1 - dt * 2.4;
        sp.vy = sp.vy * (1 - dt * 1.9) + 230 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        const a = clamp(sp.life / 0.48);
        fgCtx.fillStyle = sp.isHot
          ? `rgba(255, 246, 200, ${a.toFixed(3)})`
          : `rgba(255, 114, 34, ${a.toFixed(3)})`;
        fgCtx.beginPath();
        fgCtx.arc(sp.x, sp.y, sp.size * a, 0, Math.PI * 2);
        fgCtx.fill();
      }

      fgCtx.restore();

      // Auto-transition once 4.0s intro reaches 100% AND initial app data is ready
      if (t >= DURATION + 0.25 && appReadyRef.current) {
        triggerFadeOut();
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      if (exitTimeoutId !== null) window.clearTimeout(exitTimeoutId);
      root.removeEventListener("mousemove", handlePointerMove);
      root.removeEventListener("mouseleave", resetTilt);
      root.removeEventListener("touchmove", handlePointerMove);
      root.removeEventListener("touchend", resetTilt);
      window.removeEventListener("resize", handleResize);
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    };
  }, []);

  const ticks = Array.from({ length: 14 }, (_, i) => i);

  return (
    <div
      ref={rootRef}
      className={`vx-intro-root ${fadingOut ? "vx-intro-fadeout" : ""}`}
      role="presentation"
      aria-label="VELOX CUT AI launching"
    >
      <div ref={cameraRigRef} className="vx-intro-camera-rig">
        <canvas ref={bgCanvasRef} className="vx-intro-bg-canvas" />
        <div className="vx-intro-vignette" />

        {/* Multi-Plane 2.5D Parallax Emblem Stage */}
        <div className="vx-intro-emblem-stage">
          {/* PLANE A: BACK */}
          <div ref={planeBackRef} className="vx-intro-plane" style={{ opacity: 0 }}>
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <radialGradient id="vxAuraGlow" cx="50%" cy="48%" r="48%">
                  <stop offset="0%" stopColor="#ff5a1f" stopOpacity="0.45" />
                  <stop offset="45%" stopColor="#c96f24" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#050406" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="vxFilmBackGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#5e3218" stopOpacity="0.88" />
                  <stop offset="50%" stopColor="#b87638" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#4d2412" stopOpacity="0.88" />
                </linearGradient>
                <linearGradient id="vxPcbGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffd584" />
                  <stop offset="50%" stopColor="#ff5e24" />
                  <stop offset="100%" stopColor="#8c2612" />
                </linearGradient>
              </defs>
              <circle cx="250" cy="245" r="218" fill="url(#vxAuraGlow)" />
              <g stroke="#e6be7a" strokeWidth="0.7" opacity="0.34" fill="#ffe8b3">
                <polyline points="82,112 118,86 154,104 128,136 82,112" fill="none" />
                <circle cx="82" cy="112" r="1.8" />
                <circle cx="118" cy="86" r="1.5" />
                <circle cx="154" cy="104" r="2" />
                <circle cx="128" cy="136" r="1.5" />
                <polyline points="358,92 396,74 422,110 382,126 358,92" fill="none" />
                <circle cx="358" cy="92" r="1.6" />
                <circle cx="396" cy="74" r="2" />
                <circle cx="422" cy="110" r="1.5" />
                <circle cx="382" cy="126" r="1.6" />
              </g>
              <g stroke="url(#vxPcbGrad)" strokeWidth="1.5" fill="none" strokeLinecap="round">
                <path className="vx-pcb-line" d="M210,235 L168,235 L146,213 L122,213" strokeDasharray="140" strokeDashoffset="140" />
                <circle className="vx-pcb-node" cx="122" cy="213" r="2.8" fill="#ffe49e" stroke="none" opacity="0" />
                <path className="vx-pcb-line" d="M212,262 L175,262 L152,285 L130,285" strokeDasharray="140" strokeDashoffset="140" />
                <circle className="vx-pcb-node" cx="130" cy="285" r="2.6" fill="#ff7c38" stroke="none" opacity="0" />
                <path className="vx-pcb-line" d="M288,225 L328,225 L348,205 L376,205" strokeDasharray="140" strokeDashoffset="140" />
                <circle className="vx-pcb-node" cx="376" cy="205" r="2.8" fill="#ffe49e" stroke="none" opacity="0" />
                <path className="vx-pcb-line" d="M282,272 L322,272 L344,294 L368,294" strokeDasharray="140" strokeDashoffset="140" />
                <circle className="vx-pcb-node" cx="368" cy="294" r="2.5" fill="#ff5524" stroke="none" opacity="0" />
                <path className="vx-pcb-line" d="M250,196 L250,152 L272,130" strokeDasharray="120" strokeDashoffset="120" />
                <circle className="vx-pcb-node" cx="272" cy="130" r="2.6" fill="#ffe49e" stroke="none" opacity="0" />
                <path className="vx-pcb-line" d="M238,292 L238,334 L218,354" strokeDasharray="120" strokeDashoffset="120" />
                <circle className="vx-pcb-node" cx="218" cy="354" r="2.4" fill="#ff7c38" stroke="none" opacity="0" />
              </g>
              <g ref={filmBackRef} opacity="0">
                <path
                  d="M52,272 C48,185 155,148 258,158 C362,168 455,205 446,268 L428,312 C425,258 345,216 254,208 C162,200 78,236 74,308 Z"
                  fill="#180d09"
                  stroke="url(#vxFilmBackGrad)"
                  strokeWidth="2.2"
                />
                <path
                  d="M62,268 C62,196 158,162 256,170 C354,178 440,212 436,268"
                  fill="none"
                  stroke="#e6be7a"
                  strokeWidth="4.5"
                  strokeDasharray="6 9"
                  opacity="0.58"
                />
                <path
                  d="M72,296 C75,232 162,196 254,204 C346,212 422,248 424,298"
                  fill="none"
                  stroke="#e6be7a"
                  strokeWidth="4.5"
                  strokeDasharray="6 9"
                  opacity="0.48"
                />
              </g>
            </svg>
          </div>

          {/* PLANE B: MID — Intact V -> 3-Shard Fractured V */}
          <div ref={planeMidRef} className="vx-intro-plane">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="vxGoldFaceA" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff8de" />
                  <stop offset="22%" stopColor="#f0ca82" />
                  <stop offset="52%" stopColor="#b57a3c" />
                  <stop offset="78%" stopColor="#593317" />
                  <stop offset="100%" stopColor="#d9a45b" />
                </linearGradient>
                <linearGradient id="vxGoldFaceB" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ffeab8" />
                  <stop offset="28%" stopColor="#d69e54" />
                  <stop offset="60%" stopColor="#693e1d" />
                  <stop offset="85%" stopColor="#361c0c" />
                  <stop offset="100%" stopColor="#c9914b" />
                </linearGradient>
                <linearGradient id="vxDarkBronzeRecess" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#3b2212" />
                  <stop offset="50%" stopColor="#1a0e08" />
                  <stop offset="100%" stopColor="#543119" />
                </linearGradient>
                <linearGradient id="vxRimHighlight" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
                  <stop offset="45%" stopColor="#ffe29e" stopOpacity="0.88" />
                  <stop offset="100%" stopColor="#ff6a2b" stopOpacity="0.82" />
                </linearGradient>
                <linearGradient id="vxMoltenCutEdge" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff8cc" />
                  <stop offset="35%" stopColor="#ff8c24" />
                  <stop offset="70%" stopColor="#ff2010" />
                  <stop offset="100%" stopColor="#ffd27d" />
                </linearGradient>
                <linearGradient id="vxMetalSweep" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                  <stop offset="42%" stopColor="#fff8de" stopOpacity="0" />
                  <stop offset="50%" stopColor="#ffffff" stopOpacity="0.92" />
                  <stop offset="58%" stopColor="#ffd580" stopOpacity="0" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </linearGradient>
                <filter id="vxShardShadow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000000" floodOpacity="0.9" />
                </filter>
                <clipPath id="vxVClipAll">
                  <path d="M90,126 L218,126 L242,174 L178,174 L208,230 L172,282 Z M284,126 L414,126 L334,264 L292,238 L334,174 L268,174 Z M250,418 L178,292 L214,270 L250,334 L306,242 L344,262 Z" />
                </clipPath>
              </defs>

              <g ref={intactVRef} filter="url(#vxShardShadow)">
                <path d="M112,130 L216,130 L250,206 L284,130 L388,130 L250,412 Z" fill="url(#vxGoldFaceA)" stroke="url(#vxRimHighlight)" strokeWidth="2.4" strokeLinejoin="miter" />
                <polygon points="112,130 216,130 202,152 146,152" fill="#fff6d6" opacity="0.65" />
                <polygon points="284,130 388,130 354,152 298,152" fill="#fff6d6" opacity="0.65" />
                <polygon points="112,130 146,152 250,362 250,412" fill="#4f2c14" opacity="0.72" />
                <polygon points="388,130 354,152 250,362 250,412" fill="#ffe7ab" opacity="0.28" />
                <path d="M150,152 L202,152 L250,260 L298,152 L350,152 L250,356 Z" fill="url(#vxDarkBronzeRecess)" stroke="#f0c878" strokeWidth="1.5" />
                <polyline points="176,152 250,308 324,152" fill="none" stroke="#ff9d42" strokeWidth="1.8" opacity="0.55" />
              </g>

              <g ref={fracturedVRef} style={{ opacity: 0 }}>
                <g ref={shardTLRef} filter="url(#vxShardShadow)">
                  <path d="M90,126 L218,126 L242,174 L178,174 L208,230 L172,282 Z" fill="url(#vxGoldFaceA)" stroke="url(#vxRimHighlight)" strokeWidth="2" strokeLinejoin="miter" />
                  <polygon points="90,126 218,126 198,144 122,144" fill="#fff4cf" opacity="0.58" />
                  <polygon points="90,126 122,144 176,242 172,282" fill="#4f2c14" opacity="0.72" />
                  <polygon points="132,148 196,148 168,208" fill="#090607" stroke="#f7d288" strokeWidth="1.6" />
                  <polyline points="242,174 178,174 208,230 172,282" fill="none" stroke="url(#vxMoltenCutEdge)" strokeWidth="3.2" strokeLinecap="round" />
                </g>
                <g ref={shardTRRef} filter="url(#vxShardShadow)">
                  <path d="M284,126 L414,126 L334,264 L292,238 L334,174 L268,174 Z" fill="url(#vxGoldFaceB)" stroke="url(#vxRimHighlight)" strokeWidth="2" strokeLinejoin="miter" />
                  <polygon points="284,126 414,126 390,144 298,144" fill="#fff4cf" opacity="0.62" />
                  <path d="M296,144 L388,144 L328,244 L308,232 L352,164 L286,164 Z" fill="url(#vxDarkBronzeRecess)" stroke="#e6be7a" strokeWidth="1.4" />
                  <line x1="414" y1="126" x2="334" y2="264" stroke="#ffe7a8" strokeWidth="2.2" opacity="0.88" />
                  <polyline points="334,264 292,238 334,174" fill="none" stroke="url(#vxMoltenCutEdge)" strokeWidth="3" strokeLinecap="round" />
                </g>
                <g ref={shardBotRef} filter="url(#vxShardShadow)">
                  <path d="M250,418 L178,292 L214,270 L250,334 L306,242 L344,262 Z" fill="url(#vxGoldFaceA)" stroke="url(#vxRimHighlight)" strokeWidth="2" strokeLinejoin="miter" />
                  <polygon points="250,418 178,292 214,270 250,368" fill="#522e15" opacity="0.72" />
                  <polygon points="250,418 250,368 306,242 344,262" fill="#ffe5a3" opacity="0.34" />
                  <polyline points="200,288 250,376 322,258" fill="none" stroke="#140a07" strokeWidth="6" strokeLinejoin="miter" />
                  <polyline points="200,288 250,376 322,258" fill="none" stroke="url(#vxMoltenCutEdge)" strokeWidth="2.4" strokeLinejoin="miter" />
                </g>
                <line ref={permSlashLineRef} x1="125" y1="322" x2="268" y2="122" stroke="url(#vxMoltenCutEdge)" strokeWidth="2.6" strokeLinecap="round" opacity="0" />
                <g clipPath="url(#vxVClipAll)">
                  <rect ref={vSheenRectRef} x="-220" y="60" width="180" height="420" fill="url(#vxMetalSweep)" transform="skewX(-24)" opacity="0" />
                </g>
              </g>
            </svg>
          </div>

          {/* PLANE C: CENTER CORE — Ruby Play Crystal */}
          <div ref={planeCoreRef} className="vx-intro-plane">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="vxRubyBody" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ff6a38" />
                  <stop offset="35%" stopColor="#e61c0e" />
                  <stop offset="72%" stopColor="#8a0905" />
                  <stop offset="100%" stopColor="#ff4d1a" />
                </linearGradient>
                <linearGradient id="vxAmberInner" x1="0%" y1="0%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor="#fff4c2" />
                  <stop offset="45%" stopColor="#ffae38" />
                  <stop offset="100%" stopColor="#ff3814" />
                </linearGradient>
                <filter id="vxRubyGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="8" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <g ref={playCrystalRef} filter="url(#vxRubyGlow)" style={{ opacity: 0 }}>
                <path d="M214,192 Q214,182 224,187 L308,236 Q317,242 308,248 L224,297 Q214,302 214,292 Z" fill="url(#vxRubyBody)" stroke="#ffc470" strokeWidth="2.2" />
                <polygon points="218,194 302,242 246,242" fill="#ff9e5e" opacity="0.48" />
                <polygon points="218,290 302,242 246,242" fill="#5e0502" opacity="0.68" />
                <polygon points="232,216 282,242 232,268" fill="url(#vxAmberInner)" stroke="#fff6d6" strokeWidth="1.4" />
                <line x1="222" y1="194" x2="262" y2="216" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" opacity="0.95" />
                <circle cx="222" cy="194" r="3" fill="#ffffff" />
              </g>
            </svg>
          </div>

          {/* PLANE D: FRONT — Filmstrip, Audio EQ, Polyhedra, Camera Rig */}
          <div ref={planeFrontRef} className="vx-intro-plane">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="vxFilmFrontBorder" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#8c5424" />
                  <stop offset="28%" stopColor="#ffe5a3" />
                  <stop offset="55%" stopColor="#c98842" />
                  <stop offset="82%" stopColor="#fff4cc" />
                  <stop offset="100%" stopColor="#7a4218" />
                </linearGradient>
                <linearGradient id="vxSunsetFrameA" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#290a14" />
                  <stop offset="42%" stopColor="#b82914" />
                  <stop offset="78%" stopColor="#f79636" />
                  <stop offset="100%" stopColor="#ffe89e" />
                </linearGradient>
                <linearGradient id="vxSunsetFrameB" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffcf75" />
                  <stop offset="45%" stopColor="#d94218" />
                  <stop offset="100%" stopColor="#1e0810" />
                </linearGradient>
                <linearGradient id="vxEqBarGrad" x1="0%" y1="100%" x2="0%" y2="0%">
                  <stop offset="0%" stopColor="#a81408" />
                  <stop offset="50%" stopColor="#ff481a" />
                  <stop offset="85%" stopColor="#ffb845" />
                  <stop offset="100%" stopColor="#fff8d6" />
                </linearGradient>
                <linearGradient id="vxGunmetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#6b635e" />
                  <stop offset="45%" stopColor="#2a2422" />
                  <stop offset="100%" stopColor="#120f0f" />
                </linearGradient>
              </defs>
              <g ref={filmFrontRef} opacity="0">
                <path
                  d="M52,272 C58,342 152,374 252,368 C355,362 442,326 446,268 L442,312 C432,372 348,408 250,414 C148,420 62,386 56,316 Z"
                  fill="#1b0e0a"
                  stroke="url(#vxFilmFrontBorder)"
                  strokeWidth="2.4"
                />
                <g opacity="0.94">
                  <path d="M84,316 Q114,334 146,342 L144,370 Q112,362 82,344 Z" fill="url(#vxSunsetFrameA)" stroke="#f5cb7d" strokeWidth="0.9" />
                  <path d="M158,345 Q194,353 230,355 L228,384 Q192,382 156,373 Z" fill="url(#vxSunsetFrameB)" stroke="#f5cb7d" strokeWidth="0.9" />
                  <path d="M272,354 Q308,351 344,342 L346,370 Q310,379 274,383 Z" fill="url(#vxSunsetFrameA)" stroke="#f5cb7d" strokeWidth="0.9" />
                  <path d="M356,338 Q388,327 416,310 L418,338 Q390,355 358,366 Z" fill="url(#vxSunsetFrameB)" stroke="#f5cb7d" strokeWidth="0.9" />
                </g>
                <path d="M62,292 C72,352 156,382 252,376 C348,370 428,338 438,286" fill="none" stroke="#ffe5a3" strokeWidth="4.2" strokeDasharray="5.5 8.5" opacity="0.85" />
                <path d="M64,332 C76,388 158,414 252,408 C346,402 424,372 436,322" fill="none" stroke="#ffe5a3" strokeWidth="4.2" strokeDasharray="5.5 8.5" opacity="0.75" />
              </g>
              <g ref={eqGroupRef} opacity="0" />
              <g ref={miniPlayheadRef} opacity="0">
                <line x1="342" y1="316" x2="342" y2="380" stroke="#ff5524" strokeWidth="2" />
                <polygon points="337,312 347,312 342,320" fill="#ffe5a3" />
              </g>
              <g ref={poly1Ref} transform="translate(86, 196)" stroke="#f7d288" strokeWidth="1.25" fill="none" opacity="0">
                <polygon points="0,-22 19,-11 19,11 0,22 -19,11 -19,-11" fill="rgba(255,100,30,0.09)" />
                <polyline points="0,-22 0,22" opacity="0.65" />
                <polyline points="-19,-11 19,11" opacity="0.65" />
                <polyline points="19,-11 -19,11" opacity="0.65" />
                <circle cx="0" cy="0" r="3.5" fill="#ff7a2e" stroke="none" />
              </g>
              <g ref={poly2Ref} transform="translate(134, 388)" stroke="#f7d288" strokeWidth="1.25" fill="none" opacity="0">
                <polygon points="0,-18 16,-9 16,9 0,18 -16,9 -16,-9" fill="rgba(255,180,70,0.09)" />
                <polygon points="0,-18 16,9 -16,9" opacity="0.75" />
                <circle cx="0" cy="0" r="2.8" fill="#ffe096" stroke="none" />
              </g>
              <g ref={poly3Ref} transform="translate(382, 384)" stroke="#f7d288" strokeWidth="1.2" fill="none" opacity="0">
                <rect x="-12" y="-12" width="24" height="24" transform="rotate(24)" fill="rgba(255,60,20,0.09)" />
                <rect x="-7" y="-7" width="14" height="14" transform="rotate(-18)" opacity="0.72" />
                <circle cx="0" cy="0" r="2.5" fill="#ff5524" stroke="none" />
              </g>
              <g ref={poly4Ref} transform="translate(418, 178)" stroke="#f7d288" strokeWidth="1.15" fill="none" opacity="0">
                <polygon points="0,-14 12,-7 12,7 0,14 -12,7 -12,-7" fill="rgba(255,210,120,0.09)" />
                <line x1="0" y1="-14" x2="0" y2="14" opacity="0.62" />
                <circle cx="0" cy="0" r="2.2" fill="#ffe49e" stroke="none" />
              </g>
              <g ref={camRigIconRef} transform="translate(324, 92)" opacity="0">
                <path d="M-28,44 L-28,18 L-6,2" fill="none" stroke="url(#vxGunmetalGrad)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M-28,44 L-28,18 L-6,2" fill="none" stroke="#e6be7a" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity="0.78" />
                <circle cx="-28" cy="18" r="4.5" fill="#e6be7a" stroke="#1a1210" strokeWidth="1.5" />
                <g transform="rotate(-18)">
                  <rect x="-8" y="-12" width="32" height="22" rx="4" fill="url(#vxGunmetalGrad)" stroke="#e6be7a" strokeWidth="1.4" />
                  <polygon points="24,-8 36,-13 36,11 24,6" fill="url(#vxGunmetalGrad)" stroke="#e6be7a" strokeWidth="1.3" />
                  <ellipse cx="36" cy="-1" rx="3.2" ry="11.5" fill="#1a0b08" stroke="#ffe5a3" strokeWidth="1.3" />
                  <ellipse cx="36" cy="-1" rx="1.6" ry="6.5" fill="#ff6a24" opacity="0.88" />
                  <circle ref={camRecLedRef} cx="2" cy="-5" r="2.2" fill="#ff2814" />
                </g>
              </g>
            </svg>
          </div>
        </div>

        {/* Kinetic Typography & Precision HUD */}
        <div className="vx-intro-ui">
          <div ref={brandBlockRef} className="vx-intro-brand-block" style={{ opacity: 0 }}>
            <div className="vx-intro-title-mask">
              <div ref={brandTitleRef} className="vx-intro-brand-title">
                VELOX CUT AI
              </div>
            </div>
            <div ref={brandSubtitleRef} className="vx-intro-brand-subtitle" style={{ opacity: 0 }}>
              PROFESSIONAL AI VIDEO &amp; 3D VFX EDITOR
            </div>
          </div>

          <div ref={hudBlockRef} className="vx-intro-hud-block" style={{ opacity: 0 }}>
            <div className="vx-intro-hud-top-ruler">
              <div className="vx-intro-bracket left" />
              <div className="vx-intro-bracket right" />
            </div>
            <div ref={hudBarShellRef} className="vx-intro-hud-shell">
              <div ref={hudBarFillRef} className="vx-intro-hud-fill">
                <div ref={hudEnergyOrbRef} className="vx-intro-hud-orb" />
              </div>
            </div>
            <div className="vx-intro-hud-bottom-ruler">
              <div className="vx-intro-hud-ticks">
                {ticks.map((i) => (
                  <div key={`l-${i}`} className={`vx-intro-tick ${i % 5 === 0 ? "tall" : ""}`} />
                ))}
              </div>
              <div ref={hudPercentRef} className="vx-intro-hud-percent">
                0%
              </div>
              <div className="vx-intro-hud-ticks">
                {ticks.map((i) => (
                  <div key={`r-${i}`} className={`vx-intro-tick ${i % 5 === 0 ? "tall" : ""}`} />
                ))}
              </div>
            </div>
            <div ref={hudStatusRef} className="vx-intro-hud-status">
              LOADING AI ENGINE...
            </div>
          </div>
        </div>

        <canvas ref={fgCanvasRef} className="vx-intro-fg-canvas" />
        <div ref={flashOverlayRef} className="vx-intro-flash" />
        <div className="vx-intro-grain" />
      </div>
    </div>
  );
};
