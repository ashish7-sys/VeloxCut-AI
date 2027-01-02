# VELOX CUT AI — App Logo & Smart-Edit Intro Setup (Prompt + Code)

---

## PART 1: MASTER SETUP PROMPT (Copy & Paste into Your AI IDE / Coding Assistant)

```text
You are a Senior Mobile App & UI/UX Developer. Set up the branding, app icon, and launch intro animation for my app **"VELOX CUT AI"** (Professional AI Video & 3D VFX Editor) using the two attached reference assets and the intro animation code provided below.

### 1. APP LOGO / LAUNCHER ICON SETUP (Image 1)
- Use the **1st image** (the rounded-square obsidian & gold-crimson bordered 3D 'V' logo) as the official **App Launcher Icon**.
- Generate and configure all required adaptive icon sizes and splash/favicon assets for the project:
  - **Android / Capacitor / React Native / Flutter**: Configure foreground, background (`#050406`), and adaptive mipmap icons (`mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi`).
  - **iOS**: Configure `AppIcon.appiconset` (1024x1024 and all required sizes).
  - **Web / PWA**: Configure `favicon.ico`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, and `manifest.json` (`theme_color: "#050406"`, `background_color: "#050406"`).
- Ensure no white edges or cropping artifacts appear around the golden rounded border.

### 2. APP OPEN INTRO / SPLASH SCREEN SETUP (Image 2 + Code Below)
- Use the **2nd image** as the visual reference and integrate the **HTML5/CSS3/JS Smart-Edit 2.5D Intro Animation** provided in **PART 2** below as the app's launch/splash screen.
- **Behavior & Lifecycle**:
  1. Display the intro screen immediately on app launch in full-screen edge-to-edge mode (`#050406` background, light status bar icons).
  2. Play the 4.0-second hyper-edited velocity-ramp sequence:
     - Intact 3D Metallic 'V' slams into center -> Slash 1 (Diagonal Plasma Cut + Hit-Stop + RGB Glitch) -> Slash 2 (3-Piece Fracture) -> Ruby Play Crystal Ignition + Filmstrip & Audio EQ Whip -> 100% Exact Reference UI Lock-In.
  3. **Production Clean-Up**: Hide or remove the `.director-bar` preview controls and `.phone-notch` / `.phone-frame` border in production so the intro fills 100% of the mobile viewport (`100vw x 100vh`).
  4. **Auto-Transition**: Once the HUD progress bar reaches `100%` (`AI ENGINE READY`) at ~4.0s (or once initial app data finishes loading, whichever is later), smoothly fade out (`opacity: 0`, `400ms ease-out`) and navigate to the **Home / Editor Dashboard** screen.
  5. Keep the animation running at a locked 60fps with zero layout shift.

### 3. DELIVERABLES
- Confirm all icon paths and config files updated.
- Integrate the intro screen cleanly into the app's entry point (`App.tsx` / `index.html` / `SplashActivity` / `SplashScreen`).
- Ensure clean teardown of `requestAnimationFrame` and `AudioContext` once the intro unmounts.
```

---

## PART 2: VELOX CUT AI — SMART-EDIT 2.5D INTRO ANIMATION CODE

> **Note for Production:** To run full-screen inside your app without the preview phone frame or control bar, add the class `fullscreen-mode` to `<div id="stage">` and set `.director-bar { display: none; }`.

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VELOX CUT AI — Hyper-Edited 2.5D Smart-Edit Intro</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700&family=Montserrat:wght@600;700;800;900&display=swap" rel="stylesheet" />

  <style>
    :root {
      --obsidian: #050406;
      --gold-bright: #fff8de;
      --gold-mid: #e6be7a;
      --gold-deep: #7a4b21;
      --crimson: #ff2814;
      --amber: #ff9d2e;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }

    body {
      background: radial-gradient(circle at 50% 35%, #120c0d 0%, #050406 68%, #010102 100%);
      color: #f5e8d3;
      font-family: 'Inter', sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    /* =====================================================================
       STUDIO STAGE & 9:16 MOBILE VIEWPORT FRAME
    ===================================================================== */
    .stage-wrapper {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100vh;
      padding: 12px 12px 74px 12px;
      transition: padding 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .stage-wrapper.fullscreen-mode {
      padding: 0;
    }

    .phone-frame {
      position: relative;
      aspect-ratio: 390 / 844;
      height: min(85vh, 800px);
      max-width: 94vw;
      background: var(--obsidian);
      border-radius: 40px;
      border: 1.5px solid rgba(230, 190, 122, 0.3);
      box-shadow:
        0 0 0 6px #0b090a,
        0 0 0 8px rgba(255, 255, 255, 0.04),
        0 34px 95px rgba(0, 0, 0, 0.96),
        0 0 85px rgba(230, 184, 106, 0.12);
      overflow: hidden;
      perspective: 1100px;
      transition: all 0.4s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .stage-wrapper.fullscreen-mode .phone-frame {
      width: 100vw;
      height: 100vh;
      max-width: 100vw;
      aspect-ratio: auto;
      border-radius: 0;
      border: none;
      box-shadow: none;
    }

    .phone-notch {
      position: absolute;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      width: 88px;
      height: 22px;
      background: #000;
      border-radius: 14px;
      z-index: 60;
      border: 1px solid rgba(255, 255, 255, 0.06);
      pointer-events: none;
      transition: opacity 0.3s ease;
    }

    .stage-wrapper.fullscreen-mode .phone-notch {
      opacity: 0;
    }

    /* Master Camera Rig (Punch-Zoom + Directional Shake + RGB Glitch) */
    .camera-rig {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform-style: preserve-3d;
      will-change: transform, filter;
    }

    .rgb-glitch-hard {
      filter:
        drop-shadow(-5px 0 0 rgba(255, 20, 55, 0.95))
        drop-shadow(5px 0 0 rgba(0, 235, 255, 0.9))
        contrast(1.18) brightness(1.12);
    }

    .rgb-glitch-soft {
      filter:
        drop-shadow(-2.5px 0 0 rgba(255, 35, 65, 0.7))
        drop-shadow(2.5px 0 0 rgba(0, 225, 255, 0.65));
    }

    /* Impact Flash Frame Overlay */
    #flash-overlay {
      position: absolute;
      inset: 0;
      z-index: 42;
      pointer-events: none;
      background: radial-gradient(circle at 50% 36%, #fffdf2 0%, rgba(255, 195, 95, 0.78) 45%, rgba(255, 45, 20, 0.35) 100%);
      opacity: 0;
      mix-blend-mode: screen;
      will-change: opacity;
    }

    .vignette-layer {
      position: absolute;
      inset: 0;
      z-index: 4;
      pointer-events: none;
      background: radial-gradient(circle at 50% 40%, transparent 30%, rgba(5, 4, 6, 0.64) 74%, rgba(2, 1, 3, 0.96) 100%);
    }

    .grain-layer {
      position: absolute;
      inset: -20%;
      z-index: 46;
      pointer-events: none;
      opacity: 0.05;
      background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      mix-blend-mode: overlay;
    }

    /* Dual-Layer 60fps Canvas VFX */
    #bg-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 2;
      pointer-events: none;
    }

    #fg-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 36;
      pointer-events: none;
    }

    /* =====================================================================
       2.5D PARALLAX EMBLEM STAGE
    ===================================================================== */
    .emblem-stage {
      position: absolute;
      top: 9%;
      left: 50%;
      width: 96%;
      max-width: 420px;
      aspect-ratio: 1 / 1;
      transform: translateX(-50%);
      z-index: 15;
      transform-style: preserve-3d;
      pointer-events: none;
    }

    .parallax-plane {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transform-style: preserve-3d;
      will-change: transform, opacity;
    }

    .parallax-plane svg {
      width: 100%;
      height: 100%;
      overflow: visible;
      display: block;
    }

    /* =====================================================================
       KINETIC TYPOGRAPHY & PRECISION HUD OVERLAY
    ===================================================================== */
    .ui-overlay {
      position: absolute;
      inset: 0;
      z-index: 28;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      padding: 0 6% 8.5% 6%;
      pointer-events: none;
      transform-style: preserve-3d;
    }

    .brand-block {
      text-align: center;
      width: 100%;
      margin-bottom: 13%;
      will-change: transform, opacity;
    }

    .brand-title-mask {
      overflow: hidden;
      padding: 4px 0;
    }

    .brand-title {
      font-family: 'Montserrat', sans-serif;
      font-weight: 900;
      font-size: clamp(1.52rem, 6.4vw, 2.38rem);
      line-height: 1.05;
      letter-spacing: 0.085em;
      text-transform: uppercase;
      position: relative;
      display: inline-block;
      background: linear-gradient(
        180deg,
        #fffbe6 0%,
        #f7d692 24%,
        #cf954c 52%,
        #7d4a1d 78%,
        #f0c67c 100%
      );
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      filter:
        drop-shadow(0 2px 0px #3a1f09)
        drop-shadow(0 6px 18px rgba(235, 160, 68, 0.36))
        drop-shadow(0 10px 20px rgba(0, 0, 0, 0.96));
      will-change: transform, letter-spacing, opacity;
    }

    .brand-title::after {
      content: 'VELOX CUT AI';
      position: absolute;
      inset: 0;
      background: linear-gradient(
        112deg,
        transparent 18%,
        rgba(255, 254, 240, 0.96) 48%,
        rgba(255, 214, 128, 0.52) 55%,
        transparent 76%
      );
      background-size: 260% 100%;
      background-position: var(--sheen-pos, 160%) 0;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      pointer-events: none;
    }

    .brand-subtitle {
      font-family: 'Montserrat', sans-serif;
      font-weight: 600;
      font-size: clamp(0.52rem, 2.02vw, 0.7rem);
      letter-spacing: 0.2em;
      color: #e4cfa9;
      margin-top: 8px;
      text-transform: uppercase;
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
      will-change: transform, opacity, letter-spacing;
    }

    /* Precision Technical HUD Progress Bar */
    .hud-block {
      width: 88%;
      max-width: 320px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      will-change: transform, opacity;
    }

    .hud-top-ruler {
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding: 0 4px;
      height: 7px;
    }

    .hud-bracket-cap {
      width: 26%;
      height: 1px;
      background: linear-gradient(90deg, rgba(230, 190, 122, 0.7), rgba(230, 190, 122, 0.1));
      position: relative;
    }
    .hud-bracket-cap.right {
      background: linear-gradient(270deg, rgba(230, 190, 122, 0.7), rgba(230, 190, 122, 0.1));
    }
    .hud-bracket-cap::before {
      content: '';
      position: absolute;
      top: -3px;
      width: 1px;
      height: 5px;
      background: rgba(230, 190, 122, 0.75);
    }
    .hud-bracket-cap.left::before { left: 0; }
    .hud-bracket-cap.right::before { right: 0; }

    .hud-bar-shell {
      position: relative;
      width: 100%;
      height: 11px;
      border-radius: 999px;
      border: 1px solid rgba(230, 190, 122, 0.65);
      background: rgba(11, 8, 9, 0.92);
      box-shadow:
        inset 0 1px 4px rgba(0, 0, 0, 0.95),
        0 0 18px rgba(255, 110, 35, 0.18);
      padding: 2px;
      overflow: visible;
    }

    .hud-bar-shell::before,
    .hud-bar-shell::after {
      content: '';
      position: absolute;
      top: 50%;
      width: 10px;
      height: 1px;
      background: rgba(230, 190, 122, 0.58);
    }
    .hud-bar-shell::before { left: -15px; }
    .hud-bar-shell::after { right: -15px; }

    .hud-bar-fill {
      position: relative;
      height: 100%;
      width: 0%;
      border-radius: 999px;
      background: linear-gradient(90deg, #99180b 0%, #e64817 44%, #f7b645 84%, #fff8d6 100%);
      box-shadow: 0 0 14px rgba(255, 152, 48, 0.8);
      will-change: width;
    }

    .hud-energy-orb {
      position: absolute;
      right: -5px;
      top: 50%;
      transform: translateY(-50%);
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: #fffdf0;
      box-shadow:
        0 0 8px 2px #fff2b2,
        0 0 18px 4px #ff8c26,
        0 0 28px 6px rgba(255, 40, 20, 0.85);
      opacity: 0;
    }

    .hud-bottom-ruler {
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding: 0 2px;
      height: 14px;
    }

    .hud-ticks {
      display: flex;
      gap: 4px;
      align-items: flex-start;
    }

    .tick {
      width: 1px;
      height: 4px;
      background: rgba(230, 190, 122, 0.35);
    }

    .tick.tall {
      height: 7px;
      background: rgba(230, 190, 122, 0.78);
    }

    .hud-percent {
      font-family: 'Montserrat', sans-serif;
      font-size: 0.74rem;
      font-weight: 700;
      color: #f8dca3;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
      text-shadow: 0 0 10px rgba(248, 220, 163, 0.5);
    }

    .hud-status {
      font-family: 'Montserrat', sans-serif;
      font-size: 0.61rem;
      font-weight: 600;
      letter-spacing: 0.17em;
      color: rgba(232, 214, 182, 0.9);
      text-transform: uppercase;
      min-height: 14px;
      text-align: center;
    }

    /* =====================================================================
       MINIMAL FLOATING GLASSMORPHIC DIRECTOR CONTROLS
    ===================================================================== */
    .director-bar {
      position: fixed;
      bottom: 14px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 80;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 999px;
      background: rgba(14, 12, 14, 0.86);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border: 1px solid rgba(230, 190, 122, 0.26);
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.85);
      max-width: 96vw;
    }

    .ctrl-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(255, 255, 255, 0.04);
      color: #f3e5cf;
      font-family: 'Inter', sans-serif;
      font-size: 0.72rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s ease;
      white-space: nowrap;
    }

    .ctrl-btn:hover {
      background: rgba(230, 190, 122, 0.16);
      border-color: rgba(230, 190, 122, 0.45);
      color: #fff8e3;
    }

    .ctrl-btn:active {
      transform: scale(0.95);
    }

    .ctrl-btn.active {
      background: linear-gradient(135deg, rgba(230, 190, 122, 0.28), rgba(255, 40, 20, 0.25));
      border-color: rgba(230, 190, 122, 0.65);
      color: #fff4c8;
    }

    .timeline-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 4px;
    }

    .timeline-track {
      width: 56px;
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.12);
      overflow: hidden;
      cursor: pointer;
    }

    .timeline-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #ff2814, #f5c26b);
    }

    .timeline-time {
      font-size: 0.67rem;
      font-variant-numeric: tabular-nums;
      color: rgba(243, 229, 207, 0.8);
      min-width: 28px;
    }

    @media (max-width: 520px) {
      .director-bar {
        gap: 4px;
        padding: 6px 8px;
      }
      .ctrl-btn {
        padding: 5px 8px;
        font-size: 0.66rem;
      }
      .timeline-track {
        width: 34px;
      }
    }
  </style>
</head>
<body>

  <div id="stage" class="stage-wrapper">
    <div id="phone-frame" class="phone-frame">
      <div class="phone-notch"></div>

      <!-- Master Camera Rig (Punch-Zoom + Directional Shake + RGB Glitch) -->
      <div id="camera-rig" class="camera-rig">
        <!-- Background Canvas: Volumetric God-Rays + Drifting Embers -->
        <canvas id="bg-canvas"></canvas>
        <div class="vignette-layer"></div>

        <!-- Multi-Plane 2.5D Parallax Emblem Stage -->
        <div id="emblem-stage" class="emblem-stage">

          <!-- PLANE A: BACK LAYER (Z = -48px) — Aura, PCB Circuits, Back Filmstrip, Constellations -->
          <div id="plane-back" class="parallax-plane" style="opacity: 0;">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <radialGradient id="auraGlow" cx="50%" cy="48%" r="48%">
                  <stop offset="0%" stop-color="#ff5a1f" stop-opacity="0.45" />
                  <stop offset="45%" stop-color="#c96f24" stop-opacity="0.18" />
                  <stop offset="100%" stop-color="#050406" stop-opacity="0" />
                </radialGradient>
                <linearGradient id="filmBackGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#5e3218" stop-opacity="0.88" />
                  <stop offset="50%" stop-color="#b87638" stop-opacity="0.95" />
                  <stop offset="100%" stop-color="#4d2412" stop-opacity="0.88" />
                </linearGradient>
                <linearGradient id="pcbGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#ffd584" />
                  <stop offset="50%" stop-color="#ff5e24" />
                  <stop offset="100%" stop-color="#8c2612" />
                </linearGradient>
              </defs>

              <circle cx="250" cy="245" r="218" fill="url(#auraGlow)" />

              <!-- Wireframe Constellations -->
              <g id="constellations" stroke="#e6be7a" stroke-width="0.7" opacity="0.34" fill="#ffe8b3">
                <polyline points="82,112 118,86 154,104 128,136 82,112" fill="none" />
                <circle cx="82" cy="112" r="1.8" /><circle cx="118" cy="86" r="1.5" />
                <circle cx="154" cy="104" r="2" /><circle cx="128" cy="136" r="1.5" />

                <polyline points="358,92 396,74 422,110 382,126 358,92" fill="none" />
                <circle cx="358" cy="92" r="1.6" /><circle cx="396" cy="74" r="2" />
                <circle cx="422" cy="110" r="1.5" /><circle cx="382" cy="126" r="1.6" />
              </g>

              <!-- Glowing PCB Circuit Traces (Animated stroke-dashoffset surge) -->
              <g id="pcb-traces" stroke="url(#pcbGrad)" stroke-width="1.5" fill="none" stroke-linecap="round">
                <path class="pcb-line" d="M210,235 L168,235 L146,213 L122,213" stroke-dasharray="140" stroke-dashoffset="140" />
                <circle class="pcb-node" cx="122" cy="213" r="2.8" fill="#ffe49e" stroke="none" opacity="0" />
                <path class="pcb-line" d="M212,262 L175,262 L152,285 L130,285" stroke-dasharray="140" stroke-dashoffset="140" />
                <circle class="pcb-node" cx="130" cy="285" r="2.6" fill="#ff7c38" stroke="none" opacity="0" />
                <path class="pcb-line" d="M288,225 L328,225 L348,205 L376,205" stroke-dasharray="140" stroke-dashoffset="140" />
                <circle class="pcb-node" cx="376" cy="205" r="2.8" fill="#ffe49e" stroke="none" opacity="0" />
                <path class="pcb-line" d="M282,272 L322,272 L344,294 L368,294" stroke-dasharray="140" stroke-dashoffset="140" />
                <circle class="pcb-node" cx="368" cy="294" r="2.5" fill="#ff5524" stroke="none" opacity="0" />
                <path class="pcb-line" d="M250,196 L250,152 L272,130" stroke-dasharray="120" stroke-dashoffset="120" />
                <circle class="pcb-node" cx="272" cy="130" r="2.6" fill="#ffe49e" stroke="none" opacity="0" />
                <path class="pcb-line" d="M238,292 L238,334 L218,354" stroke-dasharray="120" stroke-dashoffset="120" />
                <circle class="pcb-node" cx="218" cy="354" r="2.4" fill="#ff7c38" stroke="none" opacity="0" />
              </g>

              <!-- Back-Half of Curved 3D Cinema Filmstrip -->
              <g id="filmstrip-back" opacity="0">
                <path d="M52,272 C48,185 155,148 258,158 C362,168 455,205 446,268 L428,312 C425,258 345,216 254,208 C162,200 78,236 74,308 Z"
                      fill="#180d09" stroke="url(#filmBackGrad)" stroke-width="2.2" />
                <path d="M62,268 C62,196 158,162 256,170 C354,178 440,212 436,268"
                      fill="none" stroke="#e6be7a" stroke-width="4.5" stroke-dasharray="6 9" opacity="0.58" />
                <path d="M72,296 C75,232 162,196 254,204 C346,212 422,248 424,298"
                      fill="none" stroke="#e6be7a" stroke-width="4.5" stroke-dasharray="6 9" opacity="0.48" />
              </g>
            </svg>
          </div>

          <!-- PLANE B: MID LAYER (Z = 0px) — Seamless Intact 'V' -> 3-Shard Fractured 'V' -->
          <div id="plane-mid" class="parallax-plane">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="goldFaceA" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#fff8de" />
                  <stop offset="22%" stop-color="#f0ca82" />
                  <stop offset="52%" stop-color="#b57a3c" />
                  <stop offset="78%" stop-color="#593317" />
                  <stop offset="100%" stop-color="#d9a45b" />
                </linearGradient>

                <linearGradient id="goldFaceB" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stop-color="#ffeab8" />
                  <stop offset="28%" stop-color="#d69e54" />
                  <stop offset="60%" stop-color="#693e1d" />
                  <stop offset="85%" stop-color="#361c0c" />
                  <stop offset="100%" stop-color="#c9914b" />
                </linearGradient>

                <linearGradient id="darkBronzeRecess" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stop-color="#3b2212" />
                  <stop offset="50%" stop-color="#1a0e08" />
                  <stop offset="100%" stop-color="#543119" />
                </linearGradient>

                <linearGradient id="rimHighlight" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#ffffff" stop-opacity="0.96" />
                  <stop offset="45%" stop-color="#ffe29e" stop-opacity="0.88" />
                  <stop offset="100%" stop-color="#ff6a2b" stop-opacity="0.82" />
                </linearGradient>

                <linearGradient id="moltenCutEdge" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#fff8cc" />
                  <stop offset="35%" stop-color="#ff8c24" />
                  <stop offset="70%" stop-color="#ff2010" />
                  <stop offset="100%" stop-color="#ffd27d" />
                </linearGradient>

                <linearGradient id="metalSweep" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
                  <stop offset="42%" stop-color="#fff8de" stop-opacity="0" />
                  <stop offset="50%" stop-color="#ffffff" stop-opacity="0.92" />
                  <stop offset="58%" stop-color="#ffd580" stop-opacity="0" />
                  <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
                </linearGradient>

                <filter id="shardShadow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#000000" flood-opacity="0.9" />
                </filter>

                <clipPath id="vClipAll">
                  <path d="M90,126 L218,126 L242,174 L178,174 L208,230 L172,282 Z
                           M284,126 L414,126 L334,264 L292,238 L334,174 L268,174 Z
                           M250,418 L178,292 L214,270 L250,334 L306,242 L344,262 Z" />
                </clipPath>
              </defs>

              <!-- PHASE 1: INTACT, UN-SLICED 3D METALLIC 'V' (0.00s - 0.60s) -->
              <g id="intact-v" filter="url(#shardShadow)">
                <path d="M112,130 L216,130 L250,206 L284,130 L388,130 L250,412 Z"
                      fill="url(#goldFaceA)" stroke="url(#rimHighlight)" stroke-width="2.4" stroke-linejoin="miter" />
                <polygon points="112,130 216,130 202,152 146,152" fill="#fff6d6" opacity="0.65" />
                <polygon points="284,130 388,130 354,152 298,152" fill="#fff6d6" opacity="0.65" />
                <polygon points="112,130 146,152 250,362 250,412" fill="#4f2c14" opacity="0.72" />
                <polygon points="388,130 354,152 250,362 250,412" fill="#ffe7ab" opacity="0.28" />
                <path d="M150,152 L202,152 L250,260 L298,152 L350,152 L250,356 Z"
                      fill="url(#darkBronzeRecess)" stroke="#f0c878" stroke-width="1.5" />
                <polyline points="176,152 250,308 324,152" fill="none" stroke="#ff9d42" stroke-width="1.8" opacity="0.55" />
              </g>

              <!-- PHASE 2+: 3-PIECE FRACTURED METALLIC 'V' SHARDS (0.60s+) -->
              <g id="fractured-v" style="opacity: 0;">
                <g id="shard-tl" filter="url(#shardShadow)">
                  <path d="M90,126 L218,126 L242,174 L178,174 L208,230 L172,282 Z"
                        fill="url(#goldFaceA)" stroke="url(#rimHighlight)" stroke-width="2" stroke-linejoin="miter" />
                  <polygon points="90,126 218,126 198,144 122,144" fill="#fff4cf" opacity="0.58" />
                  <polygon points="90,126 122,144 176,242 172,282" fill="#4f2c14" opacity="0.72" />
                  <polygon points="132,148 196,148 168,208" fill="#090607" stroke="#f7d288" stroke-width="1.6" />
                  <polyline id="cut-glow-tl" points="242,174 178,174 208,230 172,282" fill="none" stroke="url(#moltenCutEdge)" stroke-width="3.2" stroke-linecap="round" />
                </g>

                <g id="shard-tr" filter="url(#shardShadow)">
                  <path d="M284,126 L414,126 L334,264 L292,238 L334,174 L268,174 Z"
                        fill="url(#goldFaceB)" stroke="url(#rimHighlight)" stroke-width="2" stroke-linejoin="miter" />
                  <polygon points="284,126 414,126 390,144 298,144" fill="#fff4cf" opacity="0.62" />
                  <path d="M296,144 L388,144 L328,244 L308,232 L352,164 L286,164 Z"
                        fill="url(#darkBronzeRecess)" stroke="#e6be7a" stroke-width="1.4" />
                  <line x1="414" y1="126" x2="334" y2="264" stroke="#ffe7a8" stroke-width="2.2" opacity="0.88" />
                  <polyline id="cut-glow-tr" points="334,264 292,238 334,174" fill="none" stroke="url(#moltenCutEdge)" stroke-width="3" stroke-linecap="round" />
                </g>

                <g id="shard-bot" filter="url(#shardShadow)">
                  <path d="M250,418 L178,292 L214,270 L250,334 L306,242 L344,262 Z"
                        fill="url(#goldFaceA)" stroke="url(#rimHighlight)" stroke-width="2" stroke-linejoin="miter" />
                  <polygon points="250,418 178,292 214,270 250,368" fill="#522e15" opacity="0.72" />
                  <polygon points="250,418 250,368 306,242 344,262" fill="#ffe5a3" opacity="0.34" />
                  <polyline points="200,288 250,376 322,258" fill="none" stroke="#140a07" stroke-width="6" stroke-linejoin="miter" />
                  <polyline points="200,288 250,376 322,258" fill="none" stroke="url(#moltenCutEdge)" stroke-width="2.4" stroke-linejoin="miter" />
                </g>

                <line id="permanent-slash-line" x1="125" y1="322" x2="268" y2="122" stroke="url(#moltenCutEdge)" stroke-width="2.6" stroke-linecap="round" opacity="0" />

                <g clip-path="url(#vClipAll)">
                  <rect id="v-sheen-rect" x="-220" y="60" width="180" height="420" fill="url(#metalSweep)" transform="skewX(-24)" opacity="0" />
                </g>
              </g>
            </svg>
          </div>

          <!-- PLANE C: CENTER CORE (Z = +28px) — Fiery Ruby-Crimson 3D Play Crystal -->
          <div id="plane-core" class="parallax-plane">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="rubyBody" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#ff6a38" />
                  <stop offset="35%" stop-color="#e61c0e" />
                  <stop offset="72%" stop-color="#8a0905" />
                  <stop offset="100%" stop-color="#ff4d1a" />
                </linearGradient>
                <linearGradient id="amberInner" x1="0%" y1="0%" x2="100%" y2="50%">
                  <stop offset="0%" stop-color="#fff4c2" />
                  <stop offset="45%" stop-color="#ffae38" />
                  <stop offset="100%" stop-color="#ff3814" />
                </linearGradient>
                <filter id="rubyGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="8" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <g id="play-crystal" filter="url(#rubyGlow)" style="opacity: 0;">
                <path d="M214,192 Q214,182 224,187 L308,236 Q317,242 308,248 L224,297 Q214,302 214,292 Z"
                      fill="url(#rubyBody)" stroke="#ffc470" stroke-width="2.2" />
                <polygon points="218,194 302,242 246,242" fill="#ff9e5e" opacity="0.48" />
                <polygon points="218,290 302,242 246,242" fill="#5e0502" opacity="0.68" />
                <polygon points="232,216 282,242 232,268" fill="url(#amberInner)" stroke="#fff6d6" stroke-width="1.4" />
                <line x1="222" y1="194" x2="262" y2="216" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity="0.95" />
                <circle cx="222" cy="194" r="3" fill="#ffffff" />
              </g>
            </svg>
          </div>

          <!-- PLANE D: FRONT LAYER (Z = +54px) — Front Filmstrip, Audio EQ + Timeline Scrubber, Polyhedra, Camera Rig -->
          <div id="plane-front" class="parallax-plane">
            <svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="filmFrontBorder" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#8c5424" />
                  <stop offset="28%" stop-color="#ffe5a3" />
                  <stop offset="55%" stop-color="#c98842" />
                  <stop offset="82%" stop-color="#fff4cc" />
                  <stop offset="100%" stop-color="#7a4218" />
                </linearGradient>
                <linearGradient id="sunsetFrameA" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#290a14" />
                  <stop offset="42%" stop-color="#b82914" />
                  <stop offset="78%" stop-color="#f79636" />
                  <stop offset="100%" stop-color="#ffe89e" />
                </linearGradient>
                <linearGradient id="sunsetFrameB" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#ffcf75" />
                  <stop offset="45%" stop-color="#d94218" />
                  <stop offset="100%" stop-color="#1e0810" />
                </linearGradient>
                <linearGradient id="eqBarGrad" x1="0%" y1="100%" x2="0%" y2="0%">
                  <stop offset="0%" stop-color="#a81408" />
                  <stop offset="50%" stop-color="#ff481a" />
                  <stop offset="85%" stop-color="#ffb845" />
                  <stop offset="100%" stop-color="#fff8d6" />
                </linearGradient>
                <linearGradient id="gunmetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#6b635e" />
                  <stop offset="45%" stop-color="#2a2422" />
                  <stop offset="100%" stop-color="#120f0f" />
                </linearGradient>
              </defs>

              <g id="filmstrip-front" opacity="0">
                <path d="M52,272 C58,342 152,374 252,368 C355,362 442,326 446,268 L442,312 C432,372 348,408 250,414 C148,420 62,386 56,316 Z"
                      fill="#1b0e0a" stroke="url(#filmFrontBorder)" stroke-width="2.4" />
                <g opacity="0.94">
                  <path d="M84,316 Q114,334 146,342 L144,370 Q112,362 82,344 Z" fill="url(#sunsetFrameA)" stroke="#f5cb7d" stroke-width="0.9" />
                  <path d="M158,345 Q194,353 230,355 L228,384 Q192,382 156,373 Z" fill="url(#sunsetFrameB)" stroke="#f5cb7d" stroke-width="0.9" />
                  <path d="M272,354 Q308,351 344,342 L346,370 Q310,379 274,383 Z" fill="url(#sunsetFrameA)" stroke="#f5cb7d" stroke-width="0.9" />
                  <path d="M356,338 Q388,327 416,310 L418,338 Q390,355 358,366 Z" fill="url(#sunsetFrameB)" stroke="#f5cb7d" stroke-width="0.9" />
                </g>
                <path d="M62,292 C72,352 156,382 252,376 C348,370 428,338 438,286"
                      fill="none" stroke="#ffe5a3" stroke-width="4.2" stroke-dasharray="5.5 8.5" opacity="0.85" />
                <path d="M64,332 C76,388 158,414 252,408 C346,402 424,372 436,322"
                      fill="none" stroke="#ffe5a3" stroke-width="4.2" stroke-dasharray="5.5 8.5" opacity="0.75" />
              </g>

              <g id="audio-eq-group" opacity="0"></g>
              <g id="mini-playhead" opacity="0">
                <line x1="342" y1="316" x2="342" y2="380" stroke="#ff5524" stroke-width="2" />
                <polygon points="337,312 347,312 342,320" fill="#ffe5a3" />
              </g>

              <g id="poly-1" transform="translate(86, 196)" stroke="#f7d288" stroke-width="1.25" fill="none" opacity="0">
                <polygon points="0,-22 19,-11 19,11 0,22 -19,11 -19,-11" fill="rgba(255,100,30,0.09)" />
                <polyline points="0,-22 0,22" opacity="0.65" />
                <polyline points="-19,-11 19,11" opacity="0.65" />
                <polyline points="19,-11 -19,11" opacity="0.65" />
                <circle cx="0" cy="0" r="3.5" fill="#ff7a2e" stroke="none" />
              </g>

              <g id="poly-2" transform="translate(134, 388)" stroke="#f7d288" stroke-width="1.25" fill="none" opacity="0">
                <polygon points="0,-18 16,-9 16,9 0,18 -16,9 -16,-9" fill="rgba(255,180,70,0.09)" />
                <polygon points="0,-18 16,9 -16,9" opacity="0.75" />
                <circle cx="0" cy="0" r="2.8" fill="#ffe096" stroke="none" />
              </g>

              <g id="poly-3" transform="translate(382, 384)" stroke="#f7d288" stroke-width="1.2" fill="none" opacity="0">
                <rect x="-12" y="-12" width="24" height="24" transform="rotate(24)" fill="rgba(255,60,20,0.09)" />
                <rect x="-7" y="-7" width="14" height="14" transform="rotate(-18)" opacity="0.72" />
                <circle cx="0" cy="0" r="2.5" fill="#ff5524" stroke="none" />
              </g>

              <g id="poly-4" transform="translate(418, 178)" stroke="#f7d288" stroke-width="1.15" fill="none" opacity="0">
                <polygon points="0,-14 12,-7 12,7 0,14 -12,7 -12,-7" fill="rgba(255,210,120,0.09)" />
                <line x1="0" y1="-14" x2="0" y2="14" opacity="0.62" />
                <circle cx="0" cy="0" r="2.2" fill="#ffe49e" stroke="none" />
              </g>

              <g id="camera-rig-icon" transform="translate(324, 92)" opacity="0">
                <path d="M-28,44 L-28,18 L-6,2" fill="none" stroke="url(#gunmetalGrad)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M-28,44 L-28,18 L-6,2" fill="none" stroke="#e6be7a" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" opacity="0.78" />
                <circle cx="-28" cy="18" r="4.5" fill="#e6be7a" stroke="#1a1210" stroke-width="1.5" />
                <g transform="rotate(-18)">
                  <rect x="-8" y="-12" width="32" height="22" rx="4" fill="url(#gunmetalGrad)" stroke="#e6be7a" stroke-width="1.4" />
                  <polygon points="24,-8 36,-13 36,11 24,6" fill="url(#gunmetalGrad)" stroke="#e6be7a" stroke-width="1.3" />
                  <ellipse cx="36" cy="-1" rx="3.2" ry="11.5" fill="#1a0b08" stroke="#ffe5a3" stroke-width="1.3" />
                  <ellipse cx="36" cy="-1" rx="1.6" ry="6.5" fill="#ff6a24" opacity="0.88" />
                  <circle id="cam-rec-led" cx="2" cy="-5" r="2.2" fill="#ff2814" />
                </g>
              </g>
            </svg>
          </div>
        </div>

        <!-- Layer 3: Kinetic Typography & Precision Technical HUD -->
        <div id="ui-overlay" class="ui-overlay">
          <div id="brand-block" class="brand-block" style="opacity: 0;">
            <div class="brand-title-mask">
              <div id="brand-title" class="brand-title">VELOX CUT AI</div>
            </div>
            <div id="brand-subtitle" class="brand-subtitle" style="opacity: 0;">
              PROFESSIONAL AI VIDEO &amp; 3D VFX EDITOR
            </div>
          </div>

          <div id="hud-block" class="hud-block" style="opacity: 0;">
            <div class="hud-top-ruler">
              <div class="hud-bracket-cap left"></div>
              <div class="hud-bracket-cap right"></div>
            </div>

            <div class="hud-bar-shell" id="hud-bar-shell">
              <div id="hud-bar-fill" class="hud-bar-fill">
                <div id="hud-energy-orb" class="hud-energy-orb"></div>
              </div>
            </div>

            <div class="hud-bottom-ruler">
              <div class="hud-ticks" id="ticks-left"></div>
              <div id="hud-percent" class="hud-percent">0%</div>
              <div class="hud-ticks" id="ticks-right"></div>
            </div>

            <div id="hud-status" class="hud-status">LOADING AI ENGINE...</div>
          </div>
        </div>

        <!-- Layer 4: Foreground VFX Canvas -->
        <canvas id="fg-canvas"></canvas>

        <!-- Layer 5: Impact Flash Frame & Subtle Film Grain -->
        <div id="flash-overlay"></div>
        <div class="grain-layer"></div>
      </div>
    </div>
  </div>

  <!-- Minimal Floating Glassmorphic Director Control Bar (Hide in Production) -->
  <div class="director-bar" role="toolbar" aria-label="Smart-Edit Director Controls">
    <button id="btn-replay" class="ctrl-btn" title="Replay Intro">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
      </svg>
      <span>Replay</span>
    </button>

    <button id="btn-playpause" class="ctrl-btn" title="Play / Pause">
      <span id="icon-playpause">❚❚</span>
      <span id="label-playpause">Pause</span>
    </button>

    <button id="btn-speed" class="ctrl-btn" title="Toggle 0.5x Slow-Mo">
      <span>1x</span>
    </button>

    <button id="btn-sfx" class="ctrl-btn" title="Toggle Procedural Web Audio SFX">
      <span id="icon-sfx">🔇</span>
      <span>SFX</span>
    </button>

    <div class="timeline-pill">
      <div id="timeline-track" class="timeline-track" title="Scrub Timeline">
        <div id="timeline-fill" class="timeline-fill"></div>
      </div>
      <span id="timeline-time" class="timeline-time">0.0s</span>
    </div>

    <button id="btn-view" class="ctrl-btn" title="Toggle Fullscreen / 9:16 Frame">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" />
        <line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
      </svg>
      <span id="label-view">Full</span>
    </button>
  </div>

  <script>
    (function () {
      const DURATION = 4.0;

      const stage = document.getElementById('stage');
      const phoneFrame = document.getElementById('phone-frame');
      const cameraRig = document.getElementById('camera-rig');
      const flashOverlay = document.getElementById('flash-overlay');
      const bgCanvas = document.getElementById('bg-canvas');
      const fgCanvas = document.getElementById('fg-canvas');
      const bgCtx = bgCanvas.getContext('2d');
      const fgCtx = fgCanvas.getContext('2d');

      const planeBack = document.getElementById('plane-back');
      const planeMid = document.getElementById('plane-mid');
      const planeCore = document.getElementById('plane-core');
      const planeFront = document.getElementById('plane-front');

      const intactV = document.getElementById('intact-v');
      const fracturedV = document.getElementById('fractured-v');
      const shardTL = document.getElementById('shard-tl');
      const shardTR = document.getElementById('shard-tr');
      const shardBot = document.getElementById('shard-bot');
      const permSlashLine = document.getElementById('permanent-slash-line');
      const vSheenRect = document.getElementById('v-sheen-rect');
      const playCrystal = document.getElementById('play-crystal');

      const filmBack = document.getElementById('filmstrip-back');
      const filmFront = document.getElementById('filmstrip-front');
      const eqGroup = document.getElementById('audio-eq-group');
      const miniPlayhead = document.getElementById('mini-playhead');
      const camRigIcon = document.getElementById('camera-rig-icon');
      const camRecLed = document.getElementById('cam-rec-led');
      const pcbLines = Array.from(document.querySelectorAll('.pcb-line'));
      const pcbNodes = Array.from(document.querySelectorAll('.pcb-node'));
      const polys = [
        document.getElementById('poly-1'),
        document.getElementById('poly-2'),
        document.getElementById('poly-3'),
        document.getElementById('poly-4')
      ];

      const brandBlock = document.getElementById('brand-block');
      const brandTitle = document.getElementById('brand-title');
      const brandSubtitle = document.getElementById('brand-subtitle');
      const hudBlock = document.getElementById('hud-block');
      const hudBarShell = document.getElementById('hud-bar-shell');
      const hudBarFill = document.getElementById('hud-bar-fill');
      const hudEnergyOrb = document.getElementById('hud-energy-orb');
      const hudPercent = document.getElementById('hud-percent');
      const hudStatus = document.getElementById('hud-status');

      const btnReplay = document.getElementById('btn-replay');
      const btnPlayPause = document.getElementById('btn-playpause');
      const iconPlayPause = document.getElementById('icon-playpause');
      const labelPlayPause = document.getElementById('label-playpause');
      const btnSpeed = document.getElementById('btn-speed');
      const btnSfx = document.getElementById('btn-sfx');
      const iconSfx = document.getElementById('icon-sfx');
      const btnView = document.getElementById('btn-view');
      const labelView = document.getElementById('label-view');
      const timelineTrack = document.getElementById('timeline-track');
      const timelineFill = document.getElementById('timeline-fill');
      const timelineTime = document.getElementById('timeline-time');

      let isPlaying = true;
      let speed = 1.0;
      let elapsed = 0;
      let lastTime = performance.now();
      let cw = 390, ch = 844, dpr = 1;

      let targetTilt = { x: 0, y: 0 };
      let currentTilt = { x: 0, y: 0 };

      let beats = {
        vSlam: false,
        slash1: false,
        slash2: false,
        coreIgnite: false,
        titleSlam: false,
        lockIn100: false
      };

      const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
      const lerp = (a, b, t) => a + (b - a) * t;
      const easeOutExpo = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
      const easeOutBack = (t, s = 1.9) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);

      // 1. Procedural Web Audio API SFX Engine
      let audioCtx = null;
      let sfxEnabled = false;

      function initAudio() {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) audioCtx = new AC();
        }
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      }

      function playSubSlamSFX() {
        if (!sfxEnabled || !audioCtx) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(32, now + 0.42);
        gain.gain.setValueAtTime(0.55, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.5);
      }

      function playKatanaSlashSFX(pitchMult = 1.0) {
        if (!sfxEnabled || !audioCtx) return;
        const now = audioCtx.currentTime;
        const bufSize = Math.floor(audioCtx.sampleRate * 0.28);
        const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
        const noise = audioCtx.createBufferSource();
        noise.buffer = buf;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(4200 * pitchMult, now);
        filter.frequency.exponentialRampToValueAtTime(320 * pitchMult, now + 0.24);
        filter.Q.value = 3.8;

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.42, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

        noise.connect(filter).connect(gain).connect(audioCtx.destination);
        noise.start(now);

        const ring = audioCtx.createOscillator();
        const rGain = audioCtx.createGain();
        ring.type = 'sawtooth';
        ring.frequency.setValueAtTime(1450 * pitchMult, now);
        ring.frequency.exponentialRampToValueAtTime(520 * pitchMult, now + 0.22);
        rGain.gain.setValueAtTime(0.11, now);
        rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        ring.connect(rGain).connect(audioCtx.destination);
        ring.start(now);
        ring.stop(now + 0.26);
      }

      function playCoreIgniteSFX() {
        if (!sfxEnabled || !audioCtx) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(95, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.22);
        gain.gain.setValueAtTime(0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
      }

      function playLockInChimeSFX() {
        if (!sfxEnabled || !audioCtx) return;
        const now = audioCtx.currentTime;
        [523.25, 783.99, 1046.5].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.045);
          gain.gain.setValueAtTime(0.001, now + i * 0.045);
          gain.gain.linearRampToValueAtTime(0.12, now + i * 0.045 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.65);
          osc.connect(gain).connect(audioCtx.destination);
          osc.start(now + i * 0.045);
          osc.stop(now + i * 0.045 + 0.7);
        });
      }

      // 2. Build Audio Equalizer & HUD Ruler Ticks
      const eqBars = [];
      function buildAudioEqualizer() {
        const NS = 'http://www.w3.org/2000/svg';
        const count = 32;
        for (let i = 0; i < count; i++) {
          const isLeft = i < count / 2;
          const local = isLeft ? i : i - count / 2;
          const t = local / (count / 2 - 1);

          const x = isLeft ? lerp(98, 212, t) : lerp(288, 402, t);
          const arch = Math.sin(t * Math.PI);
          const baseY = 342 - arch * 18;
          const maxH = 14 + arch * 36 + (i % 3) * 5;

          const rect = document.createElementNS(NS, 'rect');
          rect.setAttribute('x', x.toFixed(1));
          rect.setAttribute('y', baseY.toFixed(1));
          rect.setAttribute('width', '3.6');
          rect.setAttribute('height', '2');
          rect.setAttribute('rx', '1.8');
          rect.setAttribute('fill', 'url(#eqBarGrad)');
          eqGroup.appendChild(rect);

          eqBars.push({ el: rect, baseY, maxH, phase: i * 0.55, freq: 4.4 + (i % 5) * 1.25 });
        }
      }

      function buildHUDTicks() {
        const left = document.getElementById('ticks-left');
        const right = document.getElementById('ticks-right');
        for (let i = 0; i < 14; i++) {
          const t1 = document.createElement('div');
          t1.className = 'tick' + (i % 5 === 0 ? ' tall' : '');
          left.appendChild(t1);
          const t2 = document.createElement('div');
          t2.className = 'tick' + (i % 5 === 0 ? ' tall' : '');
          right.appendChild(t2);
        }
      }

      // 3. Dual-Layer 60fps Canvas VFX Engine
      const dustMotes = [];
      const sparks = [];
      const shockwaves = [];
      const lightningBolts = [];
      let nextBoltTime = 0;

      function initDustMotes() {
        dustMotes.length = 0;
        for (let i = 0; i < 64; i++) {
          dustMotes.push({
            x: Math.random(),
            y: Math.random(),
            r: 0.7 + Math.random() * 2.0,
            vx: 0.008 + Math.random() * 0.016,
            vy: -0.012 - Math.random() * 0.022,
            alpha: 0.16 + Math.random() * 0.58,
            isCrimson: Math.random() < 0.24,
            phase: Math.random() * Math.PI * 2
          });
        }
      }

      function spawnSparks(x, y, count, speedScale = 1, upwardBias = 0) {
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const spd = (70 + Math.random() * 260) * speedScale;
          sparks.push({
            x, y,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd - upwardBias,
            life: 0.35 + Math.random() * 0.55,
            size: 1.1 + Math.random() * 2.3,
            isHot: Math.random() < 0.5
          });
        }
      }

      function spawnCutLineSparks(x1, y1, x2, y2, count) {
        for (let i = 0; i < count; i++) {
          const u = Math.random();
          const px = lerp(x1, x2, u);
          const py = lerp(y1, y2, u);
          const angle = Math.atan2(y2 - y1, x2 - x1) + (Math.random() - 0.5) * 1.4;
          const spd = 90 + Math.random() * 280;
          sparks.push({
            x: px, y: py,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd - 30,
            life: 0.35 + Math.random() * 0.5,
            size: 1.2 + Math.random() * 2.4,
            isHot: Math.random() < 0.55
          });
        }
      }

      function spawnShockwave(x, y, maxR, color = 'rgba(255, 200, 110, 0.9)') {
        shockwaves.push({ x, y, r: 8, maxR, life: 1.0, color });
      }

      function generateBoltSegments(x1, y1, x2, y2, displace, depth) {
        if (depth === 0) return [{ x1, y1, x2, y2 }];
        const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displace;
        const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displace;
        const segs = [
          ...generateBoltSegments(x1, y1, mx, my, displace * 0.55, depth - 1),
          ...generateBoltSegments(mx, my, x2, y2, displace * 0.55, depth - 1)
        ];
        if (depth >= 2 && Math.random() < 0.4) {
          const bx = mx + (Math.random() - 0.5) * displace * 1.4;
          const by = my + (Math.random() - 0.5) * displace * 1.4;
          segs.push(...generateBoltSegments(mx, my, bx, by, displace * 0.4, depth - 2));
        }
        return segs;
      }

      function spawnLightningArc(x1, y1, x2, y2, isCrimson = false) {
        lightningBolts.push({
          segs: generateBoltSegments(x1, y1, x2, y2, Math.hypot(x2 - x1, y2 - y1) * 0.28, 3),
          life: 1.0,
          decay: 5.0 + Math.random() * 2.5,
          isCrimson
        });
      }

      function renderBackgroundCanvas(t, dt) {
        bgCtx.clearRect(0, 0, cw, ch);
        const rayAlpha = easeOutExpo(clamp(t / 0.45));
        if (rayAlpha > 0.01) {
          bgCtx.save();
          bgCtx.globalCompositeOperation = 'lighter';
          const rays = [
            { angle: 0.56, width: cw * 0.56, len: ch * 0.88, op: 0.17 },
            { angle: 0.72, width: cw * 0.38, len: ch * 0.78, op: 0.13 },
            { angle: 0.42, width: cw * 0.32, len: ch * 0.72, op: 0.11 }
          ];
          rays.forEach((r, i) => {
            const breathe = 0.85 + Math.sin(t * 1.2 + i * 1.7) * 0.15;
            bgCtx.save();
            bgCtx.translate(-cw * 0.08, -ch * 0.06);
            bgCtx.rotate(r.angle + Math.sin(t * 0.35 + i) * 0.025);
            const g = bgCtx.createLinearGradient(0, 0, 0, r.len);
            g.addColorStop(0, `rgba(255, 226, 162, ${(r.op * rayAlpha * breathe).toFixed(3)})`);
            g.addColorStop(0.45, `rgba(230, 155, 72, ${(r.op * 0.45 * rayAlpha * breathe).toFixed(3)})`);
            g.addColorStop(1, 'rgba(0, 0, 0, 0)');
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
        bgCtx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < dustMotes.length; i++) {
          const m = dustMotes[i];
          if (isPlaying) {
            m.x = (m.x + m.vx * dt + 1) % 1;
            m.y = (m.y + m.vy * dt + 1) % 1;
          }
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
      }

      function drawPlasmaBlade(cx, cy, angleRad, len, fade) {
        fgCtx.save();
        fgCtx.translate(cx, cy);
        fgCtx.rotate(angleRad);
        const g = fgCtx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
        g.addColorStop(0, 'rgba(255,30,15,0)');
        g.addColorStop(0.5, `rgba(255,95,35,${(fade * 0.98).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,30,15,0)');
        fgCtx.fillStyle = g;
        fgCtx.fillRect(-len * 0.5, -16 * fade, len, 32 * fade);

        fgCtx.fillStyle = `rgba(255, 253, 232, ${(fade * 0.98).toFixed(3)})`;
        fgCtx.fillRect(-len * 0.48, -2.6, len * 0.96, 5.2);
        fgCtx.restore();
      }

      function renderForegroundVFX(t, dt) {
        fgCtx.clearRect(0, 0, cw, ch);
        fgCtx.save();
        fgCtx.globalCompositeOperation = 'lighter';

        const cx = cw * 0.5;
        const cy = ch * 0.33;

        if (t >= 0.55 && t <= 0.84) {
          const p = clamp((t - 0.55) / 0.29);
          const fade = Math.sin(p * Math.PI);
          const len = easeOutExpo(clamp(p * 2.4)) * cw * 1.15;
          drawPlasmaBlade(cx - cw * 0.04, cy - ch * 0.01, -0.92, len, fade);
        }

        if (t >= 1.15 && t <= 1.44) {
          const p = clamp((t - 1.15) / 0.29);
          const fade = Math.sin(p * Math.PI);
          const len = easeOutExpo(clamp(p * 2.4)) * cw * 1.05;
          drawPlasmaBlade(cx + cw * 0.06, cy + ch * 0.03, 0.52, len, fade);
        }

        let flareAlpha = 0;
        if (t >= 1.76 && t <= 2.28) flareAlpha = Math.sin(clamp((t - 1.76) / 0.52) * Math.PI) * 0.9;
        else if (t >= 3.82 && t <= 4.35) flareAlpha = Math.sin(clamp((t - 3.82) / 0.53) * Math.PI) * 0.95;

        if (flareAlpha > 0.01) {
          const fw = cw * 1.18;
          const fg = fgCtx.createLinearGradient(cx - fw * 0.5, cy, cx + fw * 0.5, cy);
          fg.addColorStop(0, 'rgba(255,180,80,0)');
          fg.addColorStop(0.35, `rgba(255,120,40,${(flareAlpha * 0.4).toFixed(3)})`);
          fg.addColorStop(0.5, `rgba(255,250,225,${flareAlpha.toFixed(3)})`);
          fg.addColorStop(0.65, `rgba(255,120,40,${(flareAlpha * 0.4).toFixed(3)})`);
          fg.addColorStop(1, 'rgba(255,180,80,0)');
          fgCtx.fillStyle = fg;
          fgCtx.fillRect(cx - fw * 0.5, cy - 3.5, fw, 7);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          if (isPlaying) {
            sw.r = lerp(sw.r, sw.maxR, dt * 8.0);
            sw.life -= dt * 2.3;
          }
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

        if (t > 1.78 && isPlaying && t >= nextBoltTime) {
          if (Math.random() < 0.55) {
            spawnLightningArc(cx + cw * 0.14, cy - ch * 0.12, cx - cw * 0.18, cy + ch * 0.1, Math.random() < 0.45);
          } else {
            const side = Math.random() < 0.5 ? -1 : 1;
            spawnLightningArc(cx + side * cw * 0.34, cy + ch * 0.02, cx + side * cw * 0.12, cy + ch * 0.14, Math.random() < 0.5);
          }
          nextBoltTime = t + (t < 3.6 ? 0.11 + Math.random() * 0.13 : 0.42 + Math.random() * 0.65);
        }

        for (let i = lightningBolts.length - 1; i >= 0; i--) {
          const b = lightningBolts[i];
          if (isPlaying) b.life -= dt * b.decay;
          if (b.life <= 0) {
            lightningBolts.splice(i, 1);
            continue;
          }
          const a = clamp(b.life);
          fgCtx.lineCap = 'round';
          fgCtx.strokeStyle = b.isCrimson ? `rgba(255, 48, 20, ${(a * 0.78).toFixed(3)})` : `rgba(255, 202, 95, ${(a * 0.78).toFixed(3)})`;
          fgCtx.lineWidth = 4.2;
          fgCtx.beginPath();
          b.segs.forEach((s) => { fgCtx.moveTo(s.x1, s.y1); fgCtx.lineTo(s.x2, s.y2); });
          fgCtx.stroke();
          fgCtx.strokeStyle = `rgba(255, 254, 240, ${(a * 0.96).toFixed(3)})`;
          fgCtx.lineWidth = 1.4;
          fgCtx.stroke();
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          if (isPlaying) {
            sp.vx *= (1 - dt * 2.4);
            sp.vy = sp.vy * (1 - dt * 1.9) + 230 * dt;
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            sp.life -= dt;
          }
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
      }

      // 4. Master 4.0s Smart-Edit Velocity-Ramp Choreography
      function updateChoreography(t, dt) {
        const cx = cw * 0.5;
        const cy = ch * 0.33;

        if (t >= 0.14 && !beats.vSlam) {
          beats.vSlam = true;
          playSubSlamSFX();
          spawnShockwave(cx, cy, cw * 0.58, 'rgba(255, 215, 125, 0.92)');
          spawnSparks(cx, cy, 34, 1.25, 25);
        }
        if (t >= 0.56 && !beats.slash1) {
          beats.slash1 = true;
          playKatanaSlashSFX(1.0);
          spawnCutLineSparks(cx - cw * 0.28, cy + ch * 0.12, cx + cw * 0.24, cy - ch * 0.14, 40);
          spawnLightningArc(cx - cw * 0.25, cy + ch * 0.1, cx + cw * 0.22, cy - ch * 0.12, true);
        }
        if (t >= 1.16 && !beats.slash2) {
          beats.slash2 = true;
          playKatanaSlashSFX(1.22);
          spawnCutLineSparks(cx - cw * 0.1, cy - ch * 0.04, cx + cw * 0.3, cy + ch * 0.1, 40);
          spawnLightningArc(cx - cw * 0.08, cy - ch * 0.02, cx + cw * 0.28, cy + ch * 0.08, false);
          spawnShockwave(cx, cy, cw * 0.62, 'rgba(255, 95, 35, 0.9)');
        }
        if (t >= 1.76 && !beats.coreIgnite) {
          beats.coreIgnite = true;
          playCoreIgniteSFX();
          spawnShockwave(cx, cy, cw * 0.72, 'rgba(255, 65, 25, 0.95)');
          spawnSparks(cx, cy, 42, 1.35, 40);
        }
        if (t >= 2.42 && !beats.titleSlam) {
          beats.titleSlam = true;
          playSubSlamSFX();
        }
        if (t >= 3.85 && !beats.lockIn100) {
          beats.lockIn100 = true;
          playLockInChimeSFX();
          spawnShockwave(cx, cy, cw * 0.78, 'rgba(255, 228, 150, 0.95)');
          spawnSparks(cx, cy, 30, 1.0, 35);
        }

        let camScale = 1.0;
        let shakeX = 0, shakeY = 0;
        let flashOp = 0;
        let glitchMode = 'none';

        if (t >= 0.12 && t <= 0.36) {
          const p = 1 - (t - 0.12) / 0.24;
          shakeX = (Math.random() - 0.5) * 14 * p;
          shakeY = (Math.random() - 0.5) * 14 * p;
          flashOp = Math.max(0, (1 - (t - 0.12) / 0.14) * 0.65);
          camScale = 1 + p * 0.05;
        } else if (t >= 0.55 && t <= 0.85) {
          const p = 1 - (t - 0.55) / 0.30;
          shakeX = (Math.random() - 0.5) * 18 * p;
          shakeY = (Math.random() - 0.5) * 12 * p;
          flashOp = Math.max(0, (1 - (t - 0.55) / 0.12) * 0.82);
          camScale = 1 + Math.sin(clamp((t - 0.55) / 0.22) * Math.PI) * 0.09;
          glitchMode = t <= 0.72 ? 'hard' : 'soft';
        } else if (t >= 1.15 && t <= 1.48) {
          const p = 1 - (t - 1.15) / 0.33;
          shakeX = (Math.random() - 0.5) * 16 * p;
          shakeY = (Math.random() - 0.5) * 16 * p;
          flashOp = Math.max(0, (1 - (t - 1.15) / 0.12) * 0.75);
          camScale = 1 + Math.sin(clamp((t - 1.15) / 0.24) * Math.PI) * 0.11;
          glitchMode = t <= 1.32 ? 'hard' : 'soft';
        } else if (t >= 1.76 && t <= 2.04) {
          const p = 1 - (t - 1.76) / 0.28;
          shakeX = (Math.random() - 0.5) * 10 * p;
          shakeY = (Math.random() - 0.5) * 10 * p;
          flashOp = Math.max(0, (1 - (t - 1.76) / 0.14) * 0.5);
          camScale = 1 + p * 0.06;
        } else if (t >= 2.40 && t <= 2.58) {
          glitchMode = 'soft';
          shakeY = (Math.random() - 0.5) * 6;
        } else if (t >= 3.84 && t <= 4.10) {
          flashOp = Math.max(0, (1 - (t - 3.84) / 0.22) * 0.55);
          camScale = 1 + Math.sin(clamp((t - 3.84) / 0.26) * Math.PI) * 0.03;
        }

        flashOverlay.style.opacity = flashOp.toFixed(3);
        cameraRig.classList.toggle('rgb-glitch-hard', glitchMode === 'hard');
        cameraRig.classList.toggle('rgb-glitch-soft', glitchMode === 'soft');
        cameraRig.style.transform = `translate3d(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px, 0) scale(${camScale.toFixed(3)})`;

        currentTilt.x = lerp(currentTilt.x, targetTilt.x, 0.09);
        currentTilt.y = lerp(currentTilt.y, targetTilt.y, 0.09);
        const idleFloatY = t > 2.6 ? Math.sin((t - 2.6) * 1.4) * 4.0 : 0;
        const rx = currentTilt.y * 13;
        const ry = currentTilt.x * 15;

        planeBack.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${(-currentTilt.x * 12).toFixed(1)}px, ${(idleFloatY * 0.5 - currentTilt.y * 12).toFixed(1)}px, -48px)`;
        planeMid.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(0px, ${idleFloatY.toFixed(1)}px, 0px)`;
        planeCore.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${(currentTilt.x * 7).toFixed(1)}px, ${(idleFloatY * 1.1 + currentTilt.y * 7).toFixed(1)}px, 28px)`;
        planeFront.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${(currentTilt.x * 15).toFixed(1)}px, ${(idleFloatY * 1.25 + currentTilt.y * 15).toFixed(1)}px, 54px)`;

        if (t < 0.61) {
          intactV.style.opacity = '1';
          fracturedV.style.opacity = '0';
          const slamP = easeOutExpo(clamp(t / 0.22));
          const s = lerp(2.6, 1.0, slamP);
          intactV.style.transformOrigin = '250px 250px';
          intactV.style.transform = `scale(${s.toFixed(3)})`;
        } else {
          intactV.style.opacity = '0';
          fracturedV.style.opacity = '1';

          const cut1P = easeOutBack(clamp((t - 0.61) / 0.34), 1.65);
          shardTL.style.transformOrigin = '165px 190px';
          shardTL.style.transform = `translate(${lerp(24, 0, cut1P).toFixed(1)}px, ${lerp(18, 0, cut1P).toFixed(1)}px) rotate(${lerp(8, 0, cut1P).toFixed(2)}deg)`;

          const cut2P = t < 1.20 ? 0 : easeOutBack(clamp((t - 1.20) / 0.34), 1.75);
          shardTR.style.transformOrigin = '340px 190px';
          shardTR.style.transform = `translate(${lerp(-22, 0, cut2P).toFixed(1)}px, ${lerp(14, 0, cut2P).toFixed(1)}px) rotate(${lerp(-6, 0, cut2P).toFixed(2)}deg)`;

          shardBot.style.transformOrigin = '250px 330px';
          shardBot.style.transform = `translate(0px, ${lerp(-26, 0, cut2P).toFixed(1)}px) scale(${lerp(0.95, 1, cut2P).toFixed(3)})`;

          permSlashLine.setAttribute('opacity', clamp((t - 0.62) / 0.25, 0, 0.85).toFixed(3));

          const sheenW = t < 3.2 ? clamp((t - 2.15) / 0.65) : ((t - 3.2) % 3.8) / 0.75;
          if (sheenW > 0 && sheenW < 1) {
            vSheenRect.setAttribute('x', lerp(-220, 560, sheenW).toFixed(1));
            vSheenRect.setAttribute('opacity', Math.sin(sheenW * Math.PI).toFixed(3));
          } else {
            vSheenRect.setAttribute('opacity', '0');
          }
        }

        const coreP = easeOutBack(clamp((t - 1.75) / 0.36), 2.1);
        const corePulse = t > 2.3 ? 1 + Math.sin((t - 2.3) * 3.8) * 0.032 : 1;
        playCrystal.style.transformOrigin = '252px 242px';
        playCrystal.style.opacity = clamp((t - 1.74) / 0.12).toFixed(3);
        playCrystal.style.transform = `scale(${(Math.max(0.01, coreP) * corePulse).toFixed(3)})`;

        const pcbP = easeOutExpo(clamp((t - 1.80) / 0.48));
        planeBack.style.opacity = clamp((t - 1.76) / 0.2).toFixed(3);
        pcbLines.forEach((line) => line.setAttribute('stroke-dashoffset', lerp(140, 0, pcbP).toFixed(1)));
        pcbNodes.forEach((node) => node.setAttribute('opacity', clamp((pcbP - 0.6) * 2.5).toFixed(3)));

        const filmP = easeOutExpo(clamp((t - 1.84) / 0.48));
        filmBack.style.opacity = filmP.toFixed(3);
        filmBack.style.transformOrigin = '250px 250px';
        filmBack.style.transform = `scale(${lerp(0.68, 1, filmP).toFixed(3)}) rotate(${lerp(-22, 0, filmP).toFixed(2)}deg)`;
        filmFront.style.opacity = filmP.toFixed(3);
        filmFront.style.transformOrigin = '250px 340px';
        filmFront.style.transform = `scale(${lerp(0.68, 1, filmP).toFixed(3)}) rotate(${lerp(20, 0, filmP).toFixed(2)}deg)`;

        const eqIn = easeOutExpo(clamp((t - 1.96) / 0.35));
        eqGroup.style.opacity = eqIn.toFixed(3);
        miniPlayhead.style.opacity = eqIn.toFixed(3);
        for (let i = 0; i < eqBars.length; i++) {
          const b = eqBars[i];
          const wave = (Math.sin(t * b.freq + b.phase) * 0.5 + 0.5) * 0.72 + (Math.cos(t * 7.8 - b.phase) * 0.5 + 0.5) * 0.28;
          const h = Math.max(2, b.maxH * wave * eqIn);
          b.el.setAttribute('height', h.toFixed(1));
          b.el.setAttribute('y', (b.baseY - h).toFixed(1));
        }

        polys.forEach((p, idx) => {
          const pop = easeOutBack(clamp((t - 2.02 - idx * 0.06) / 0.28), 1.6);
          p.style.opacity = clamp((t - 2.02 - idx * 0.06) / 0.14).toFixed(3);
          const bob = t > 2.4 ? Math.sin(t * 1.6 + idx * 1.5) * 5.0 : 0;
          p.style.transform = `translateY(${(lerp(18, 0, pop) + bob).toFixed(1)}px)`;
        });
        camRigIcon.style.opacity = clamp((t - 2.08) / 0.2).toFixed(3);
        camRecLed.setAttribute('opacity', (Math.sin(t * 7.0) > 0 ? 1 : 0.2).toString());

        const titleP = easeOutExpo(clamp((t - 2.40) / 0.38));
        brandBlock.style.opacity = titleP.toFixed(3);
        brandTitle.style.transform = `translateY(${lerp(34, 0, titleP).toFixed(1)}px) scale(${lerp(1.14, 1, titleP).toFixed(3)})`;
        brandTitle.style.letterSpacing = `${lerp(0.22, 0.085, titleP).toFixed(3)}em`;

        const titleSheen = t < 3.4 ? clamp((t - 2.68) / 0.65) : ((t - 3.4) % 3.6) / 0.85;
        brandTitle.style.setProperty('--sheen-pos', `${(titleSheen <= 1 ? lerp(160, -80, titleSheen) : 160).toFixed(1)}%`);

        const subP = easeOutExpo(clamp((t - 2.62) / 0.36));
        brandSubtitle.style.opacity = subP.toFixed(3);
        brandSubtitle.style.transform = `translateY(${lerp(10, 0, subP).toFixed(1)}px)`;
        brandSubtitle.style.letterSpacing = `${lerp(0.32, 0.2, subP).toFixed(3)}em`;

        const hudIn = easeOutExpo(clamp((t - 0.14) / 0.22));
        hudBlock.style.opacity = hudIn.toFixed(3);
        hudBlock.style.transform = `translateY(${lerp(16, 0, hudIn).toFixed(1)}px)`;

        let pctVal = 0;
        if (t < 0.55) pctVal = lerp(0, 18, easeOutExpo(clamp((t - 0.14) / 0.38)));
        else if (t < 1.15) pctVal = lerp(18, 42, easeOutExpo(clamp((t - 0.55) / 0.42)));
        else if (t < 1.75) pctVal = lerp(42, 65, easeOutExpo(clamp((t - 1.15) / 0.42)));
        else if (t < 2.40) pctVal = lerp(65, 88, easeOutExpo(clamp((t - 1.75) / 0.52)));
        else pctVal = lerp(88, 100, easeOutExpo(clamp((t - 2.40) / 1.45)));

        const pct = Math.round(pctVal);
        hudBarFill.style.width = `${pctVal.toFixed(2)}%`;
        hudPercent.textContent = `${pct}%`;

        const orbActive = pctVal > 2 && pctVal < 99.6;
        hudEnergyOrb.style.opacity = orbActive ? '1' : (pctVal >= 99.6 ? '0.5' : '0');

        if (orbActive && isPlaying && Math.random() < 0.55) {
          const fRect = phoneFrame.getBoundingClientRect();
          const bRect = hudBarShell.getBoundingClientRect();
          const orbX = (bRect.left - fRect.left) + bRect.width * (pctVal / 100);
          const orbY = (bRect.top - fRect.top) + bRect.height * 0.5;
          spawnSparks(orbX, orbY, 2, 0.32, 32);
        }

        hudStatus.textContent = pct >= 100 ? 'AI ENGINE READY' : 'LOADING AI ENGINE...';

        const uiT = Math.min(t, DURATION);
        timelineFill.style.width = `${(uiT / DURATION) * 100}%`;
        timelineTime.textContent = `${uiT.toFixed(1)}s`;
      }

      // 5. Interactive Parallax, Resize & Director Controls
      function handlePointerMove(e) {
        const rect = phoneFrame.getBoundingClientRect();
        const pt = e.touches ? e.touches[0] : e;
        targetTilt.x = clamp((pt.clientX - rect.left) / rect.width, 0, 1) * 2 - 1;
        targetTilt.y = -(clamp((pt.clientY - rect.top) / rect.height, 0, 1) * 2 - 1);
      }

      function resetTilt() {
        targetTilt.x = 0;
        targetTilt.y = 0;
      }

      phoneFrame.addEventListener('mousemove', handlePointerMove);
      phoneFrame.addEventListener('mouseleave', resetTilt);
      phoneFrame.addEventListener('touchmove', handlePointerMove, { passive: true });
      phoneFrame.addEventListener('touchend', resetTilt);

      function handleResize() {
        const rect = phoneFrame.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        cw = rect.width;
        ch = rect.height;
        dpr = Math.min(window.devicePixelRatio || 1, 2);

        [bgCanvas, fgCanvas].forEach((c) => {
          c.width = Math.round(cw * dpr);
          c.height = Math.round(ch * dpr);
          c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
        });
      }

      function replay() {
        elapsed = 0;
        nextBoltTime = 0;
        sparks.length = 0;
        shockwaves.length = 0;
        lightningBolts.length = 0;
        beats = { vSlam: false, slash1: false, slash2: false, coreIgnite: false, titleSlam: false, lockIn100: false };
        if (!isPlaying) togglePlayPause();
      }

      function togglePlayPause() {
        isPlaying = !isPlaying;
        iconPlayPause.textContent = isPlaying ? '❚❚' : '▶';
        labelPlayPause.textContent = isPlaying ? 'Pause' : 'Play';
      }

      function toggleSpeed() {
        speed = speed === 1.0 ? 0.5 : 1.0;
        btnSpeed.querySelector('span').textContent = speed === 1.0 ? '1x' : '0.5x';
        btnSpeed.classList.toggle('active', speed === 0.5);
      }

      function toggleSFX() {
        sfxEnabled = !sfxEnabled;
        if (sfxEnabled) initAudio();
        iconSfx.textContent = sfxEnabled ? '🔊' : '🔇';
        btnSfx.classList.toggle('active', sfxEnabled);
      }

      function toggleView() {
        const isFull = stage.classList.toggle('fullscreen-mode');
        labelView.textContent = isFull ? 'Phone' : 'Full';
        btnView.classList.toggle('active', isFull);
        handleResize();
        setTimeout(handleResize, 420);
      }

      btnReplay.addEventListener('click', replay);
      btnPlayPause.addEventListener('click', togglePlayPause);
      btnSpeed.addEventListener('click', toggleSpeed);
      btnSfx.addEventListener('click', toggleSFX);
      btnView.addEventListener('click', toggleView);

      timelineTrack.addEventListener('click', (e) => {
        const rect = timelineTrack.getBoundingClientRect();
        elapsed = clamp((e.clientX - rect.left) / rect.width) * DURATION;
        nextBoltTime = elapsed;
        beats = {
          vSlam: elapsed > 0.14,
          slash1: elapsed > 0.56,
          slash2: elapsed > 1.16,
          coreIgnite: elapsed > 1.76,
          titleSlam: elapsed > 2.42,
          lockIn100: elapsed > 3.85
        };
      });

      window.addEventListener('resize', handleResize);

      function loop(now) {
        requestAnimationFrame(loop);
        const rawDt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        const dt = isPlaying ? rawDt * speed : 0;
        elapsed += dt;

        updateChoreography(elapsed, dt);
        renderBackgroundCanvas(elapsed, dt);
        renderForegroundVFX(elapsed, dt);
      }

      window.onload = function () {
        buildAudioEqualizer();
        buildHUDTicks();
        initDustMotes();
        handleResize();
        lastTime = performance.now();
        requestAnimationFrame(loop);
      };
    })();
  </script>
</body>
</html>
```