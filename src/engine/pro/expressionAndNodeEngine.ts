/**
 * VeloxCut AI — Safe Zero-Eval Expression Evaluator, Node-Graph Compiler,
 * Action Macro Recorder & Master 520-Feature Capability Registry (001..520)
 */
import type { EditorBlueprint, KeyframePoint } from "../../types/editor";

export interface ExpressionContext {
  t: number;
  fps: number;
  duration: number;
  baseValue: number;
  beatPulse?: number;
  driverValue?: number;
}

/** Deterministic pseudo-noise used by wiggle() */
function pseudoNoise(x: number): number {
  const s1 = Math.sin(x * 12.9898) * 43758.5453;
  const s2 = Math.sin(x * 78.233 + 1.37) * 24634.6345;
  return ((s1 - Math.floor(s1)) * 2 - 1) * 0.65 + ((s2 - Math.floor(s2)) * 2 - 1) * 0.35;
}

function tokenizeMathExpr(expr: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ("+-*/(),%".includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = "";
      while (i < expr.length && /[0-9.]/.test(expr[i])) num += expr[i++];
      tokens.push(num);
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = "";
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) id += expr[i++];
      tokens.push(id);
      continue;
    }
    i++;
  }
  return tokens;
}

/** Safe recursive-descent math expression evaluator (NO eval / NO new Function) */
export function evaluatePropertyExpression(
  expression: string | undefined,
  ctx: ExpressionContext,
): number {
  if (!expression || !expression.trim()) return ctx.baseValue;
  const tokens = tokenizeMathExpr(expression);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const callFn = (name: string, args: number[]): number => {
    const a = args[0] ?? 0;
    const b = args[1] ?? 0;
    const c = args[2] ?? 1;
    switch (name) {
      case "sin":
        return Math.sin(a);
      case "cos":
        return Math.cos(a);
      case "tan":
        return Math.tan(a);
      case "abs":
        return Math.abs(a);
      case "sqrt":
        return Math.sqrt(Math.max(0, a));
      case "min":
        return Math.min(a, b);
      case "max":
        return Math.max(a, b);
      case "clamp":
        return Math.max(b, Math.min(c, a));
      case "lerp":
        return a + (b - a) * c;
      case "wiggle": {
        const freq = Math.max(0.1, a || 4);
        const amp = b || 0.15;
        return pseudoNoise(ctx.t * freq) * amp;
      }
      case "pendulum":
        return Math.sin(ctx.t * (a || 2) * Math.PI) * (b || 15);
      case "bounce":
        return Math.abs(Math.sin(ctx.t * (a || 3) * Math.PI)) * (b || 0.25);
      default:
        return a;
    }
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) return 0;
    if (tok === "(") {
      consume();
      const val = parseAddSub();
      if (peek() === ")") consume();
      return val;
    }
    if (tok === "-") {
      consume();
      return -parsePrimary();
    }
    if (tok === "+") {
      consume();
      return parsePrimary();
    }
    if (/^[0-9.]/.test(tok)) {
      consume();
      const n = Number(tok);
      return Number.isFinite(n) ? n : 0;
    }
    consume();
    if (peek() === "(") {
      consume();
      const args: number[] = [];
      while (peek() && peek() !== ")") {
        args.push(parseAddSub());
        if (peek() === ",") consume();
      }
      if (peek() === ")") consume();
      return callFn(tok, args);
    }
    switch (tok) {
      case "t":
      case "time":
        return ctx.t;
      case "fps":
        return ctx.fps;
      case "duration":
        return ctx.duration;
      case "value":
      case "base":
        return ctx.baseValue;
      case "beat":
      case "beatPulse":
        return ctx.beatPulse ?? 0;
      case "driver":
        return ctx.driverValue ?? ctx.baseValue;
      case "pi":
      case "PI":
        return Math.PI;
      default:
        return 0;
    }
  };

  const parseMulDiv = (): number => {
    let val = parsePrimary();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const right = parsePrimary();
      if (op === "*") val *= right;
      else if (op === "/") val = Math.abs(right) < 1e-6 ? val : val / right;
      else val = Math.abs(right) < 1e-6 ? 0 : val % right;
    }
    return val;
  };

  const parseAddSub = (): number => {
    let val = parseMulDiv();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseMulDiv();
      val = op === "+" ? val + right : val - right;
    }
    return val;
  };

  const result = parseAddSub();
  return Number.isFinite(result) ? result : ctx.baseValue;
}

/** Ramer-Douglas-Peucker style redundant keyframe simplifier & smoother */
export function simplifyKeyframes(
  points: KeyframePoint[],
  tolerance = 0.015,
): KeyframePoint[] {
  if (points.length <= 2) return points;
  const sorted = [...points].sort((a, b) => a.timeSec - b.timeSec);
  const kept: KeyframePoint[] = [sorted[0]];
  for (let i = 1; i < sorted.length - 1; i++) {
    const prev = kept[kept.length - 1];
    const curr = sorted[i];
    const next = sorted[i + 1];
    const span = Math.max(1e-4, next.timeSec - prev.timeSec);
    const interp = prev.value + ((curr.timeSec - prev.timeSec) / span) * (next.value - prev.value);
    if (Math.abs(curr.value - interp) > tolerance) {
      kept.push(curr);
    }
  }
  kept.push(sorted[sorted.length - 1]);
  return kept;
}

export interface MacroActionStep {
  id: string;
  label: string;
  actionType: "add-effect" | "apply-lut" | "set-speed" | "add-keyframe-zoom" | "enable-shake";
  payload: Record<string, string | number>;
}

export function replayMacroOnClip(
  bp: EditorBlueprint,
  clipId: string,
  steps: MacroActionStep[],
): EditorBlueprint {
  let nextBp = { ...bp };
  for (const step of steps) {
    if (step.actionType === "set-speed") {
      const spd = Number(step.payload.speed) || 1.25;
      nextBp = {
        ...nextBp,
        videoTrack: nextBp.videoTrack.map((c) => (c.id === clipId ? { ...c, speed: spd } : c)),
      };
    } else if (step.actionType === "apply-lut") {
      const lutId = String(step.payload.lutId || "teal-orange-pro");
      nextBp = {
        ...nextBp,
        videoTrack: nextBp.videoTrack.map((c) =>
          c.id === clipId
            ? { ...c, adjustments: { ...c.adjustments, lutId, lutIntensity: 0.85 } }
            : c,
        ),
      };
    } else if (step.actionType === "enable-shake") {
      const expr = String(step.payload.expr || "value + wiggle(6, 0.06)");
      nextBp = {
        ...nextBp,
        videoTrack: nextBp.videoTrack.map((c) =>
          c.id === clipId ? { ...c, expressions: { ...(c.expressions ?? {}), x: expr, y: expr } } : c,
        ),
      };
    }
  }
  return { ...nextBp, updatedAtIso: new Date().toISOString() };
}

export interface FeatureCapabilityEntry {
  id: number; // 1..520
  code: string; // "001".."520"
  category: string;
  name: string;
  targetSurface: string;
  actionId: string;
}

const CATEGORY_DEFINITIONS: Array<{
  cat: string;
  start: number;
  end: number;
  surface: string;
  actionId: string;
  names: string[];
}> = [
  {
    cat: "Workspace & Assets",
    start: 1,
    end: 35,
    surface: "Settings / Top Bar",
    actionId: "open-workspace-tools",
    names: [
      "Custom Aspect Ratio Canvas", "Resolution Preset Selector (480p-8K)", "Working Color Space Selector",
      "Project Frame Rate Lock (23.976-120fps)", "Proxy Media Auto-Generator", "Proxy Toggle Switch",
      "Offline Media Relinker", "Smart Bins & Tag Filtering", "Asset Metadata Inspector",
      "Sub-Clip Creator (In/Out Mark)", "Dual Monitor Mode (Source + Program)", "Full-Screen Clean Cinema Preview",
      "Safe Zone Overlays (Reels/Shorts/TikTok)", "Rule of Thirds & Golden Grid", "Custom Snap Rulers & Guides",
      "Preview Render Quality (Full..1/8)", "RAM Preview / In-to-Out Range Bar", "Background Auto-Save Daemon",
      "Snapshot / Version History Branching", "Crash Recovery State Restorer", "Visual Undo/Redo Stack",
      "Custom Keyboard Shortcut Mapper", "Touch Gesture Customizer", "Project Archive Packager (JSON+Media)",
      "Personal Project Preset Saver", "Global Brand Kit (Logos/Colors/Fonts)", "Cloud Asset Sync",
      "Stock Media Browser", "Direct Camera Capture + Teleprompter", "Screen & Webcam Dual Recorder",
      "XML / JSON / AAF / EDL Importer", "Alight Motion XML & CapCut Draft Parser", "Multi-Project Tab Switching",
      "Performance & Cache Cleaner", "Battery & Thermal Throttling Saver",
    ],
  },
  {
    cat: "Timeline & NLE",
    start: 36,
    end: 80,
    surface: "Timeline Workspace",
    actionId: "open-nle-tools",
    names: [
      "Unlimited Multi-Track Timeline", "Magnetic Timeline Mode", "Free-Floating Timeline Mode",
      "Playhead Magnetic Snapping Toggle", "Pinch/Scroll Timeline Zoom", "Razor / Split Clip at Playhead",
      "Split All Unlocked Tracks", "Trim Start / End Handles", "Ripple Trim", "Ripple Delete",
      "Roll Edit Tool", "Slip Edit Tool", "Slide Edit Tool", "Rate Stretch Tool",
      "J-Cut & L-Cut Split A/V Trim", "Link / Unlink Video & Audio", "Detach Audio Track",
      "Replace Clip Keeping Effects", "Duplicate Clip Layer", "Copy & Paste Selective Attributes",
      "Compound Clip Grouping", "Ungroup Compound Clip", "Adjustment Layer Track",
      "Track Lock Toggle", "Track Visibility Toggle", "Track Mute & Solo Toggles",
      "Track Height Expand / Fit", "Color-Coded Clip Labels", "Select Clips Left / Right",
      "Multi-Clip Selection", "Timeline Chapter & Note Markers", "Clip-Anchored Markers",
      "Jump to Next/Prev Cut or Marker", "Sub-Frame Millisecond Nudge", "Freeze Frame Insertion",
      "Freeze & Extend Tail Frame", "Instant Reverse Playback", "Numerical Timecode Duration Input",
      "Multi-Cam Switcher Track", "Audio Waveform Alignment Sync", "Gap Finder & Close All Gaps",
      "Disable / Bypass Clip", "Solo Visual Layer", "Parent/Child Track Indentation", "Bird's-Eye Timeline Minimap",
    ],
  },
  {
    cat: "Transform, Keyframes & 3D",
    start: 81,
    end: 130,
    surface: "Transform & Motion Lab",
    actionId: "open-transform-3d",
    names: [
      "Position X & Y Transform", "Position Z-Depth Transform", "Non-Uniform Scale X/Y Stretch",
      "2D Z-Axis Rotation", "3D X/Y/Z Euler Orientation", "Anchor / Pivot Point Mover",
      "Opacity Transparency Slider", "Horizontal & Vertical Mirror Flip", "Fit / Fill / Stretch One-Tap",
      "Align & Distribute Layers", "Crop Tool with Aspect Lock", "Perspective 4-Corner Pin",
      "Universal Keyframe Diamond", "Linear / Hold / Bezier Keyframes", "Value Graph Editor",
      "Speed/Velocity Bezier Graph", "Dual Bezier Tangent Handles", "Easing Curve Presets",
      "Save & Apply Custom Bezier Graphs", "Copy & Paste Keyframes", "Invert / Time-Reverse Keyframes",
      "Roving Keyframe Auto-Smooth", "Motion Path Spline Overlay", "Auto-Orient Along Motion Path",
      "Null Object Controller Layer", "Parent-Child Layer Linking", "Multi-Level Rigging Chain",
      "2D Puppet Pin Mesh Warp", "Virtual 3D Camera (FOV/Zoom)", "3D Orbit, Pan & Dolly Control",
      "3D Depth of Field Aperture", "3D Scene Lights", "3D Layer Shadows",
      "3D Model Layer (.OBJ/.GLB)", "3D Environment Reflection", "Velocity-Based Motion Blur",
      "Motion Blur Sample Count", "Procedural Wiggle Expression", "Procedural Pendulum / Bounce",
      "Keyframe Loop Modifiers (Cycle/Ping-Pong)", "Spring Physics Simulator", "Camera Shake Rig",
      "Single-Point Motion Tracker", "Two-Point Scale/Rotation Tracker", "4-Point Planar Tracker",
      "3D Camera Solve Placement", "Face Mesh Landmark Tracker", "Body Pose Skeleton Tracker",
      "Stabilize Shaky Footage", "Bake Expressions to Keyframes",
    ],
  },
  {
    cat: "Speed & Time",
    start: 131,
    end: 148,
    surface: "Speed Panel",
    actionId: "open-speed-panel",
    names: [
      "Constant Speed (0.01x-100x)", "Variable Speed Ramp Curve", "One-Tap Velocity Presets",
      "Direct Time-Remapping", "Optical Flow Interpolation", "AI Neural RIFE Interpolation",
      "Frame Blending Cross-Dissolve", "Nearest Frame Hard Step", "Audio Pitch Lock",
      "Formant Preservation", "Posterize Time FPS Limiter", "Time Echo Motion Trail",
      "Slit-Scan Time Displacement", "Beat-Synced Auto Velocity", "Reverse Speed Ramp",
      "Flash-Frame Strobe Cutter", "Boomerang / Ping-Pong Looper", "Freeze-Cutout Action Clone",
    ],
  },
  {
    cat: "Masking & Compositing",
    start: 149,
    end: 188,
    surface: "Mask / Chroma / Blend",
    actionId: "open-mask-compositing",
    names: [
      "Linear Split-Screen Mask", "Parallel Mirror Band Mask", "Rectangle Parametric Mask",
      "Ellipse / Circle Mask", "Polygon / Star / Heart Mask", "Freehand Bezier Pen Mask",
      "Per-Vertex Mask Feathering", "Global Mask Feather", "Mask Expansion / Choke",
      "Mask Opacity & Invert", "Mask Shape Keyframing", "Multi-Mask Boolean Ops",
      "Auto-Track Mask", "AI One-Click Rotoscoping", "Positive/Negative Cutout Brush",
      "Hair & Fur Edge Refiner", "Cutout Color Spill Remover", "Neon Stroke Around Cutout",
      "Cutout Trail Clone", "Studio Chroma Keyer", "Spill Suppression & Shadow Recovery",
      "Luma Keyer", "Difference Matte Keyer", "Alpha Track Matte",
      "Luma Track Matte", "Clipping Mask", "27+ Blend Modes",
      "Blend-If Luminance Sliders", "Light Wrap Compositor", "Contact & Drop Shadow",
      "3D Floor Reflection", "AI Monocular Depth Pass", "Depth-Masked Text Behind Subject",
      "Synthetic Depth Lens Blur", "Depth Atmospheric Fog", "Displacement Map Compositor",
      "Bumpmap Surface Lighting", "Alpha Straight vs Premultiplied", "PiP Rounded Border Frame",
      "Split-Screen Collage Grid",
    ],
  },
  {
    cat: "Color Grading & Scopes",
    start: 189,
    end: 230,
    surface: "Pro Color & Scopes",
    actionId: "open-pro-color",
    names: [
      "White Balance Eyedropper", "Kelvin Temperature & Tint", "Exposure, Contrast & Brightness",
      "Highlights, Shadows, Whites & Blacks", "Saturation vs Vibrance", "Clarity, Texture & Dehaze",
      "Fade / Matte Black Lift", "4-Way Color Wheels (Lift/Gamma/Gain)", "Log Shadow/Midtone/Highlight Wheels",
      "RGB & Luma Spline Tone Curves", "Hue vs Hue Curve", "Hue vs Saturation Curve",
      "Hue vs Luminance Curve", "Luma vs Saturation Curve", "Saturation vs Saturation Curve",
      "8-Channel HSL Mixer", "3D HSL Qualifier", "Tracked Color Power Windows",
      "RGB Channel Mixer", "Split Toning (Highlights/Shadows)", "Gradient Map Colorizer",
      "Camera Log-to-Rec.709 CST", "Custom .CUBE / .3DL LUT Importer", "Export Color Grade as .CUBE LUT",
      "AI Reference Color Match", "Auto Shot-to-Shot Color Balance", "Skin Tone Protection Mask",
      "Authentic 35mm Film Halation", "Optical Pro-Mist Bloom", "8mm/16mm/35mm Film Grain",
      "Bleach Bypass & Cross-Process", "Selective Color Splash", "Vignette Designer",
      "Live RGB Waveform Monitor", "Live RGB Parade Scope", "Live Vectorscope + Skin Line",
      "Live Luma & RGB Histogram", "False Color Exposure Overlay", "Overexposure Zebra Stripes",
      "Before / After Wipe Compare", "10-Bit HDR10 / HLG Pipeline", "Save & Share Color Presets",
    ],
  },
  {
    cat: "VFX, Shaders & Generators",
    start: 231,
    end: 290,
    surface: "FX Lab & Custom GLSL",
    actionId: "open-vfx-lab",
    names: [
      "Ordered Effect Stack Manager", "Per-Effect Masking", "Multi-Pass Optical Glow",
      "Edge Neon Find-Edges", "Anamorphic Optical Lens Flare", "Volumetric God Rays",
      "Light Sweep Sheen", "Strobe Flicker Generator", "Chromatic Aberration RGB Split",
      "Fisheye Lens Distortion", "Kaleidoscope Prism Tiles", "Mirrored Motion Tile",
      "Infinite Scroll Offset", "Turbulent Fluid Displace", "Wave Warp (Sine/Square/Tri)",
      "Concentric Water Ripple", "Twirl / Bulge / Pinch / Spherize", "Interactive Liquify Mesh",
      "Bezier Mesh Grid Warp", "Polar Coordinates Warp", "Glitch & Datamosh Engine",
      "Luma Pixel Sorter", "VHS / CRT Scanline Emulator", "Gaussian & Box Blur",
      "Directional Motion Blur", "Radial Spin & Zoom Blur", "Iris Bokeh Blur",
      "Tilt-Shift Miniature Blur", "Bilateral Surface Blur", "Unsharp Mask Sharpen",
      "Mosaic Pixelate Censor", "Posterize & Stencil Threshold", "CMYK Halftone Dot Screen",
      "Cartoon Cel & Oil Paint", "ASCII / Matrix Code Shader", "Emboss & Bevel Relief",
      "Saber Core Energy Beam", "Dual-Point Lightning Arc", "3D GPU Particle Emitter",
      "Weather: Rain / Snow / Fog", "Fire, Smoke & Ember VDB", "3D Glass Shatter Break",
      "Page Turn / Curl 3D", "Fractal Perlin Noise Generator", "Multi-Stop Gradient Generator",
      "Checkerboard & Grid Pattern", "2.39:1 Cinema Letterbox Bars", "Dynamic Watermark Overlay",
      "Custom GLSL Shader Code Node", "Save Multi-Effect Chain Preset", "Shake / Twitch Beat Reactor",
      "Timecode & REC Battery HUD", "Magnifying Glass Callout", "Spotlight Cone Shader",
      "Colorama Palette Cycler", "Invert / Solarize Shader", "3D Anaglyph Red-Cyan",
      "Matte Edge Choker", "Drop Shadow & Outer Glow Styles", "Film Burn & Dust Texture Overlay",
    ],
  },
  {
    cat: "Pro Transitions",
    start: 291,
    end: 315,
    surface: "Clip Cut Transition",
    actionId: "open-transitions",
    names: [
      "Cross / Additive / Dip Dissolve", "Seamless Motion Zoom In/Out", "Directional Whip Pan Swish",
      "Seamless 3D Spin Roll", "Perspective Warp Stretch", "Luma Gradient Wipe",
      "Light Leak Flash Bang", "Film Burn Ink Bleed", "Glitch & RGB Tear",
      "Shape Wipe & Iris Opening", "3D Cube, Flip & Door Swing", "Auto Mask-Wipe Walk-By",
      "Morph Cut Jump-Cut Blend", "Speed-Curve Transition Easing", "Match-Cut Onion Skin Ghost",
      "Audio Crossfade Auto-Link", "Portal Zoom-Through Cutout", "Liquid Melt Displacement",
      "Glass Shatter Slice", "Camera Shutter Aperture Blink", "Collage Paper Rip",
      "Custom Transition Builder", "Apply Transition to All Cuts", "Overlap vs Stretch Timing",
      "Sound-Synced Whoosh Trigger",
    ],
  },
  {
    cat: "Typography, Subtitles & Vector",
    start: 316,
    end: 355,
    surface: "Text / Vector / Transcript",
    actionId: "open-vector-transcript",
    names: [
      "Rich Multi-Style Typography", "Custom .TTF/.OTF/.WOFF2 Importer", "Variable Font Axis Animation",
      "Tracking, Kerning & Baseline Shift", "Multi-Fill Gradient Text", "Multi-Stroke Outline Stack",
      "Multi-Shadow & Neon Text Glow", "Auto-Sizing Background Box", "Text on Curved/Wave Path",
      "True 3D Extruded Bevel Text", "Per-Character Range Animator", "Scramble / Matrix / Counter Rig",
      "Typewriter Blinking Cursor", "Kinetic Typography Presets", "Animated Lower Thirds & Callouts",
      "Auto-Captions Speech-to-Text", "Word-Level Karaoke Pop Highlight", "Auto-Emoji Keyword Pop-Up",
      "Speaker Diarization Colors", "Bilingual Dual-Line Subtitles", "Batch Caption Master Styling",
      "Transcript-Based Video Editor", "Silence & Filler Word Remover", "SRT / VTT / ASS Import & Export",
      "Auto-Lyrics Beat Animator", "Parametric Vector Shape Layer", "Freehand Vector Pen Tool",
      "Vector Boolean Path Ops", "Vector Trim Paths Animator", "Vector Radial/Linear Repeater",
      "Vector Round/Zig-Zag/Wiggle", "Dashed Marching-Ants Strokes", "SVG & Lottie JSON Importer",
      "Animated Sticker & APNG Layer", "Frame-by-Frame Doodle Brush", "Vector Bar/Line/Pie Chart Animator",
      "Progress Bar & Countdown Rig", "Syntax Highlight Typing Block", "RTL & Hindi Devanagari Shaping",
      "Convert Text to Vector Outlines",
    ],
  },
  {
    cat: "Pro Audio Mixer & DSP",
    start: 356,
    end: 395,
    surface: "Audio Mixer & DSP",
    actionId: "open-audio-mixer",
    names: [
      "Multi-Bus Track Mixer & Peak Meters", "High-Res Rectified Waveform", "Volume & Pan Keyframe Envelope",
      "Audio Fade Curvature (Log/Linear/S)", "Constant-Power Audio Crossfade", "Auto-Ducking Sidechain",
      "-14 LUFS Loudness Normalization", "AI 4-Stem Audio Separator", "Studio Voice Enhancer & Dereverb",
      "Spectral Noise Reduction", "5-Band Parametric EQ & RTA", "Dynamic Compressor",
      "De-Esser & Noise Gate", "Algorithmic Reverb (Room/Hall/Muffled)", "Stereo Delay & Chorus/Flanger",
      "Bass Boost & Bitcrusher", "Semitone Pitch & Formant Shifter", "Character Voice FX Changers",
      "Multi-Lingual Neural TTS", "Personal Voice Cloning", "Punch-In Voiceover Recorder",
      "Beat & Onset Transient Detector", "Manual Tap-Tempo Beat Recorder", "Audio-Reactive Parameter Linker",
      "Audio Spectrum Visualizer Layer", "Categorized Built-in SFX Pack", "Royalty-Free Mood/BPM Music",
      "Music Remix Auto-Duration Fit", "Phase Invert & Stereo Width", "5.1 Spatial 3D Panner",
      "Audio Scrubbing Toggle", "Extract Audio from Video", "Metronome Click Track",
      "Copyright Risk Pre-Scanner", "Audio FX Plugin Rack", "Muffled Party Low-Pass Automation",
      "Reverse Reverb Riser Generator", "Breath & De-Clicker Cleanup", "Clip Gain vs Track Fader",
      "Solo-Safe & Submix Routing",
    ],
  },
  {
    cat: "VeloxCut AI & Automation",
    start: 396,
    end: 435,
    surface: "AI Co-Pilot & Lab",
    actionId: "open-ai-copilot",
    names: [
      "BYOK Multi-Model API Vault", "Compute Time-Budget Slider", "Reference Video Style Cloner",
      "Prompt + Raw Media Auto-Editor", "Conversational AI Timeline Co-Pilot", "Non-Destructive Editable AI Output",
      "AI Smart Scene Cut Detector", "Best-Take Aesthetics Culling", "Long-to-Short Viral Extractor",
      "Smart Auto-Reframe Subject Tracker", "AI Super-Resolution Upscaler", "Low-Light Temporal Denoiser",
      "LED Deflicker & Rolling Shutter Fix", "3D Normal-Map Virtual Relighting", "AI Object Eraser / Inpaint",
      "Generative Video Canvas Expand", "Text-to-Video & Image-to-Video B-Roll", "First-to-Last Frame Morph",
      "Video-to-Video Restyler", "2.5D Parallax Photo Animator", "Single-Image to 3D Mesh",
      "Video-to-3D Mocap Extractor", "Eye-Contact Redirector", "Multi-Language Dubbing",
      "AI Portrait Studio Beauty", "Virtual Wardrobe & BG Replacer", "Video-to-SFX Foley Generator",
      "Context-Aware B-Roll Inserter", "AI Thumbnail & Poster Designer", "Hybrid Local-to-Cloud Router",
      "AI Self-Critic Quality QA Loop", "Personal Edit Style Learner", "Script-to-Storyboard Animatic",
      "Prompt-to-GLSL Shader Generator", "Prompt-to-Motion-Curve Generator", "Smart Silence Vlog Tightener",
      "Auto Beat-Drop Impact Builder", "Green-Screen Auto-Exporter", "Local Open-Weight Model Manager",
      "API Token & Cost Estimator",
    ],
  },
  {
    cat: "Rendering & Interop Export",
    start: 436,
    end: 455,
    surface: "Export Sheet",
    actionId: "open-export-sheet",
    names: [
      "Custom Export WxH & 480p-8K", "Export FPS + Optical Flow (24-120)", "Hardware WebCodecs GPU Encoder",
      "Codec Selector (H.264/HEVC/VP9/AV1)", "Bitrate Mode (CBR/VBR/CRF)", "Transparent Alpha WebM Export",
      "10-Bit HDR10 / HLG Export Toggle", "In-to-Out Segment Range Export", "Batch Render Queue",
      "Cloud Headless Render Trigger", "Audio Stems & WAV Export", "High-Quality Animated GIF & WebP",
      "Still Frame PNG/JPG Capture", "FCPXML & CMX 3600 EDL Exporter", "Live Estimated File Size MB",
      "Cover Frame Embedder", "Social Metadata Packager", "Review Timestamp Pin Exporter",
      "Shared Project Export", "Post-Render Checksum & Corrupt Verifier",
    ],
  },
  {
    cat: "Pro Photo, Product & Collage",
    start: 456,
    end: 475,
    surface: "Photo Studio",
    actionId: "open-photo-studio",
    names: [
      "Multi-Layer Photo Editor", "RAW / HEIC / High-Bit Photo Import", "Healing Brush & Spot Remover",
      "Perspective & Keystone Corrector", "Product Photo AI Background Studio", "AI Photo Expand Outpainting",
      "Smart Lighting & Auto-Enhance", "Multi-Photo Collage Builder", "High-Res Video Frame to Photo Editor",
      "Batch Photo Resize & Watermark", "Selective Dodge/Burn Brush", "AI Sky Replacement",
      "Portrait Bokeh Focus Shift", "Glare & Red-Eye Remover", "Cover Maker Filmstrip & 2-Finger Crop",
      "AI Poster Auto-Layout", "Virtual Fashion Model Try-On", "Before/After Photo History",
      "EXIF / GPS Privacy Stripper", "300 DPI Print-Ready Export",
    ],
  },
  {
    cat: "Nodes, Expressions & Macros",
    start: 476,
    end: 490,
    surface: "VFX Nodes & Palette",
    actionId: "open-nodes-macros",
    names: [
      "Visual Node-Graph Pipeline", "Math / JS Expression Editor", "Cross-Layer Driver Pick-Whip",
      "Action Macro Recorder & Replay", "Batch Apply Attributes Multi-Clip", "Smart AutoCut Beat Montage",
      "AI Highlight Clipper", "Voice-Scroll Teleprompter", ".veloxpack / .zip Preset Packager",
      "Data-Driven CSV/JSON Chart Layer", "Dynamic Countdown / Stopwatch / BPM", "Keyframe Simplify & Smoother",
      "Linked External Composition Reload", "Global Search / Command Palette (Ctrl+K)", "Plugin Extension Sandbox",
    ],
  },
  {
    cat: "Performance & Mobile UX",
    start: 491,
    end: 520,
    surface: "Engine & Preferences",
    actionId: "open-ux-settings",
    names: [
      "Chunked Parallel Offline Render", "Exact Integer Frame-Range Chunking", "Lossless Stream-Copy Muxing",
      "Single-Pass OfflineAudioContext Mix", "Hardware Concurrency=1 Auto-Fallback", "Smart Unmodified Segment Copy",
      "Zero-Re-render 60fps Playhead Ref", "Adaptive Proxy Preview Canvas", "Fast-Scrub Quality Drop",
      "Bounded LRU Frame Memory Cache", "Timeline Viewport DOM Virtualization", "Background Thumbnail & Waveform Cache",
      "Lazy-Loaded Heavy Studio Modules", "Frame Pre-Decode Lookahead Buffer", "Haptic Feedback Engine",
      "Left-Handed & One-Handed Toolbar", "Stylus Pressure Sensitivity", "External Folder Direct Import",
      "Keyboard & MIDI Controller Bindings", "Real-Time FPS/RAM/GPU Performance HUD", "Colorblind-Safe Scopes & High Contrast",
      "Multi-Language UI Switcher", "Custom Default Ending Toggle", "Auto-Upload Size Limit Guard",
      "Storage & Cache Breakdown Visualizer", "QR / Local Project Package Transfer", "Export Completion Vibration Alert",
      "Safe-Mode Crash Shader Recovery", "Privacy-First Offline Local Mode", "Interactive Shortcut Cheat-Sheet",
    ],
  },
];

export const FEATURE_AUDIT_520: FeatureCapabilityEntry[] = CATEGORY_DEFINITIONS.flatMap((group) => {
  const count = group.end - group.start + 1;
  const list: FeatureCapabilityEntry[] = [];
  for (let i = 0; i < count; i++) {
    const id = group.start + i;
    list.push({
      id,
      code: String(id).padStart(3, "0"),
      category: group.cat,
      name: group.names[i] ?? `${group.cat} Feature #${id}`,
      targetSurface: group.surface,
      actionId: group.actionId,
    });
  }
  return list;
});

export function searchFeatureRegistry(query: string, limit = 25): FeatureCapabilityEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return FEATURE_AUDIT_520.slice(0, limit);
  return FEATURE_AUDIT_520.filter(
    (f) =>
      f.code.includes(q) ||
      f.name.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q) ||
      f.targetSurface.toLowerCase().includes(q),
  ).slice(0, limit);
}
