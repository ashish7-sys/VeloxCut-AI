import glTransitions from "gl-transitions";
import type { EffectsCatalogEntry } from "../src/types/blueprint";

const CURATED_TOP_50_NAMES: Array<{ name: string; category: string; desc: string }> = [
  { name: "WhipPan", category: "Motion", desc: "High-speed horizontal directional whip pan with streak blur." },
  { name: "WhipSpin", category: "Motion", desc: "Rotational spin-whip transition tailored for beat drops." },
  { name: "WhipTilt", category: "Motion", desc: "Vertical tilt whip cut for fast action reels." },
  { name: "CrossZoom", category: "Zoom", desc: "Radial motion-blurred zoom punch across edit points." },
  { name: "SimpleZoom", category: "Zoom", desc: "Smooth exponential zoom-in cut." },
  { name: "SimpleZoomOut", category: "Zoom", desc: "Smooth pull-out zoom transition." },
  { name: "ZoomInOut", category: "Zoom", desc: "Dynamic pull-in then pull-out velocity zoom." },
  { name: "ZoomWipeLeft", category: "Zoom", desc: "Zoom-accelerated lateral wipe leftward." },
  { name: "ZoomWipeRight", category: "Zoom", desc: "Zoom-accelerated lateral wipe rightward." },
  { name: "DreamyZoom", category: "Zoom", desc: "Soft optical zoom warp for cinematic transitions." },
  { name: "DirectionalWarp", category: "Motion", desc: "Directional stretch warp cut along vector angle." },
  { name: "DirectionalWipe", category: "Clean", desc: "Crisp feathered directional wipe." },
  { name: "DirectionalScaled", category: "Motion", desc: "Scaled momentum slide between scenes." },
  { name: "DirectionalEased", category: "Motion", desc: "Cubic-eased directional push." },
  { name: "GlitchBands", category: "Glitch", desc: "Sync-torn horizontal glitch slices." },
  { name: "GlitchDisplace", category: "Glitch", desc: "Chromatic displacement glitch tear." },
  { name: "GlitchFlicker", category: "Glitch", desc: "Rapid high-contrast digital strobe glitch." },
  { name: "GlitchMemories", category: "Glitch", desc: "Block-offset RGB glitch dissolve." },
  { name: "StripDatamoshGlitch", category: "Glitch", desc: "Datamosh-inspired vertical strip smear." },
  { name: "FilmBurn", category: "Light", desc: "Warm celluloid light leak burn transition." },
  { name: "FilmDissolve", category: "Light", desc: "Organic film-curve cross dissolve." },
  { name: "LightRays", category: "Light", desc: "Volumetric radial light rays flash cut." },
  { name: "LightStreaks", category: "Light", desc: "Anamorphic horizontal lens flare streaks." },
  { name: "LightWipe", category: "Light", desc: "Soft glowing sweep across frame." },
  { name: "LightningFlash", category: "Impact", desc: "Electric exposure spike flash cut." },
  { name: "FlashFade", category: "Impact", desc: "Bright peak flash fading cleanly into next clip." },
  { name: "BloomDissolve", category: "Light", desc: "Highlight bloom swell crossfade." },
  { name: "BokehDissolve", category: "Light", desc: "Shallow depth-of-field bokeh melt." },
  { name: "GlowDissolve", category: "Light", desc: "Radiant glow lift transition." },
  { name: "DefocusBlur", category: "Optical", desc: "Rack-focus lens blur swap." },
  { name: "TangentMotionBlur", category: "Motion", desc: "Directional tangent motion smear." },
  { name: "CameraShake", category: "Impact", desc: "Beat-triggered impact camera shake cut." },
  { name: "ShutterWipe", category: "Clean", desc: "Mechanical camera shutter wipe." },
  { name: "Shockwave", category: "Impact", desc: "Expanding radial refraction ripple on bass hits." },
  { name: "Ripple", category: "Optical", desc: "Smooth concentric optical wave." },
  { name: "WarpSpeed", category: "Zoom", desc: "Hyperspace radial streak zoom." },
  { name: "Vortex", category: "Stylized", desc: "Controlled twist vortex reveal." },
  { name: "Swirl", category: "Stylized", desc: "Center-pinned rotational swirl cut." },
  { name: "StretchSlide", category: "Motion", desc: "Elastic stretch-and-snap slide." },
  { name: "SplitSlideInHorizontal", category: "Clean", desc: "Dual split-screen horizontal reveal." },
  { name: "SplitSlideInVertical", category: "Clean", desc: "Dual split-screen vertical reveal." },
  { name: "SlashSplit", category: "Impact", desc: "Angled blade slash split transition." },
  { name: "ImpactFrames", category: "Impact", desc: "High-contrast anime/phonk impact flash frame." },
  { name: "Overexposure", category: "Impact", desc: "Blown-highlight cinematic cut." },
  { name: "BurnThrough", category: "Light", desc: "Dark amber edge burn-through." },
  { name: "SmokeDissolve", category: "Stylized", desc: "Organic noise-driven smoke fade." },
  { name: "Anaglyph", category: "Glitch", desc: "Red/cyan stereoscopic split flash." },
  { name: "ParallaxPush", category: "Motion", desc: "Layered parallax depth push." },
  { name: "CorePunch", category: "Impact", desc: "Center punch-in shock transition." },
  { name: "VhsTracking", category: "Retro", desc: "Analog VHS tracking tear sweep." },
];

export function buildEffectsCatalog(): {
  totalCount: number;
  glTransitionsAvailableInPkg: number;
  entries: EffectsCatalogEntry[];
} {
  const pkgList = (Array.isArray(glTransitions) ? glTransitions : []) as Array<{ name: string }>;
  const pkgSet = new Set(pkgList.map((t) => t.name));

  const curatedGl: EffectsCatalogEntry[] = CURATED_TOP_50_NAMES.filter((t) => pkgSet.has(t.name)).map(
    (t) => ({
      effectId: `gl_${t.name.toLowerCase()}`,
      name: t.name,
      kind: "gl_transition",
      category: t.category,
      description: t.desc,
      parameters: { durationMs: 360, engine: "gl-transitions", glslVerified: true },
    }),
  );

  const customGlsl: EffectsCatalogEntry[] = [
    {
      effectId: "glsl_pull_zoom_blur",
      name: "Pull-In / Pull-Out Zoom Blur",
      kind: "custom_glsl",
      category: "Zoom",
      description: "Radial 16-tap velocity zoom blur shader with cubic-out ease.",
      parameters: { samples: 16, strength: 0.45, durationMs: 320 },
    },
    {
      effectId: "glsl_whip_pan_dir",
      name: "Directional Whip Pan",
      kind: "custom_glsl",
      category: "Motion",
      description: "Angle-locked motion blur whip transition tuned for 60fps.",
      parameters: { angleDeg: 0, blurPx: 42, durationMs: 280 },
    },
    {
      effectId: "glsl_spin_blur",
      name: "Spin Blur",
      kind: "custom_glsl",
      category: "Motion",
      description: "Rotational radial blur sweep centered on subject bounding box.",
      parameters: { rotationDeg: 180, samples: 12, durationMs: 340 },
    },
    {
      effectId: "glsl_glitch_tear",
      name: "Glitch Tear",
      kind: "custom_glsl",
      category: "Glitch",
      description: "Horizontal scanline tear with chromatic RGB offset.",
      parameters: { slices: 18, rgbOffsetPx: 14, durationMs: 220 },
    },
    {
      effectId: "glsl_flash_cut",
      name: "Flash Cut",
      kind: "custom_glsl",
      category: "Impact",
      description: "Single-frame peak exposure flash decaying over 8 frames.",
      parameters: { peakExposure: 1.4, decayMs: 140 },
    },
    {
      effectId: "glsl_light_burn",
      name: "Light Burn",
      kind: "custom_glsl",
      category: "Light",
      description: "Warm amber film-gate leak burn sweep across the cut.",
      parameters: { warmth: 0.85, durationMs: 420 },
    },
    {
      effectId: "glsl_shake_cut",
      name: "Shake Cut",
      kind: "custom_glsl",
      category: "Impact",
      description: "High-frequency damped X/Y/Roll impulse synced to 808 peaks.",
      parameters: { ampPx: 26, rollDeg: 2.5, decayMs: 260 },
    },
  ];

  const fxModules: EffectsCatalogEntry[] = [
    { effectId: "fx_rgb_split", name: "RGB Split (Chromatic Aberration)", kind: "fx_module", category: "Stylized", description: "Channel-offset radial aberration pulsed on drops.", parameters: { offsetPx: 6 } },
    { effectId: "fx_neon_bloom", name: "Neon Bloom / Glow", kind: "fx_module", category: "Light", description: "Thresholded highlight bloom pass for dark edits.", parameters: { threshold: 0.72, intensity: 0.8 } },
    { effectId: "fx_halation", name: "Halation", kind: "fx_module", category: "Film", description: "Warm red-orange glow bleeding around bright film highlights.", parameters: { spread: 14, tint: "#ff5a2d" } },
    { effectId: "fx_velocity_ramp", name: "Cubic-Bezier Velocity Ramp", kind: "fx_module", category: "Motion", description: "Optical-flow time remapping (2.4× → 0.42× → 1.0×).", parameters: { curve: "0,0,0.2,1" } },
    { effectId: "fx_camera_shake", name: "Camera Shake (X/Y/Roll)", kind: "fx_module", category: "Impact", description: "Multi-axis damped sinusoidal camera punch.", parameters: { magnitude: 18, freqHz: 14 } },
    { effectId: "fx_film_grain", name: "35mm Film Grain", kind: "fx_module", category: "Film", description: "Subtle temporal luminance grain preventing banding.", parameters: { amount: 0.08 } },
    { effectId: "fx_vignette", name: "Optical Vignette", kind: "fx_module", category: "Color", description: "Natural lens corner falloff pulling focus to subject.", parameters: { strength: 0.35 } },
    { effectId: "fx_vhs_scanlines", name: "VHS / CRT Scanlines", kind: "fx_module", category: "Retro", description: "Subtle phosphor scanline texture for retro edits.", parameters: { opacity: 0.16 } },
    { effectId: "fx_exposure_flash", name: "Exposure Flash", kind: "fx_module", category: "Impact", description: "Peak white/exposure lift snapped to downbeats.", parameters: { evBoost: 0.9 } },
    { effectId: "fx_kinetic_captions", name: "Kinetic Beat-Synced Captions", kind: "fx_module", category: "Typography", description: "Word-pop typography animated directly on RMS peaks.", parameters: { bounceScale: 1.16 } },
  ];

  const combos: EffectsCatalogEntry[] = [
    {
      effectId: "combo_velocity_impact",
      name: "Velocity Impact",
      kind: "combo_preset",
      category: "Combo",
      description: "Velocity ramp + Pull-In Zoom Blur + Flash Cut + 808 Sub Impact.",
      parameters: { includes: ["fx_velocity_ramp", "glsl_pull_zoom_blur", "glsl_flash_cut", "sfx_sub_drop"] },
    },
    {
      effectId: "combo_phonk_dark_edit",
      name: "Phonk Dark Edit",
      kind: "combo_preset",
      category: "Combo",
      description: "Phonk Dark Teal LUT + Shake Cut + RGB Split + Neon Bloom + 808 Impact.",
      parameters: { includes: ["lut_phonk_dark_teal", "glsl_shake_cut", "fx_rgb_split", "fx_neon_bloom"] },
    },
    {
      effectId: "combo_anime_amv_pulse",
      name: "Anime AMV Pulse",
      kind: "combo_preset",
      category: "Combo",
      description: "Anime Vibrant LUT + ImpactFrames + WhipPan + Kinetic Captions.",
      parameters: { includes: ["lut_anime_vibrant", "gl_impactframes", "gl_whippan", "fx_kinetic_captions"] },
    },
    {
      effectId: "combo_cinematic_3d_hook",
      name: "Cinematic 3D Hook",
      kind: "combo_preset",
      category: "Combo",
      description: "Moody Cinema LUT + Halation + Metallic 3D Title behind subject + Riser.",
      parameters: { includes: ["lut_moody_cinema", "fx_halation", "b3d_metallic_title", "sfx_cinematic_riser"] },
    },
  ];

  const luts: EffectsCatalogEntry[] = [
    { effectId: "lut_phonk_dark_teal", name: "Phonk Dark Teal", kind: "lut_cube", category: "Dark", description: "Crushed blacks, deep cyan-teal shadows, crisp amber highs." },
    { effectId: "lut_moody_cinema", name: "Moody Cinema", kind: "lut_cube", category: "Cinema", description: "Low-key contrast with filmic desaturated shadows." },
    { effectId: "lut_anime_vibrant", name: "Anime Vibrant", kind: "lut_cube", category: "Vibrant", description: "Punchy cel-shaded saturation with glowing highlights." },
    { effectId: "lut_vintage_35mm", name: "Vintage 35mm", kind: "lut_cube", category: "Film", description: "Lifted warm matte shadows with subtle green midtones." },
    { effectId: "lut_high_contrast_bw", name: "High-Contrast B&W", kind: "lut_cube", category: "Monochrome", description: "Silver-gelatin crisp black & white contrast curve." },
    { effectId: "lut_warm_golden_hour", name: "Warm Golden Hour", kind: "lut_cube", category: "Warm", description: "Rich amber sunlight wash with soft shadow rolloff." },
    { effectId: "lut_midnight_cobalt", name: "Midnight Cobalt", kind: "lut_cube", category: "Night", description: "Deep sapphire night tones for street & car edits." },
    { effectId: "lut_bleach_bypass", name: "Bleach Bypass", kind: "lut_cube", category: "Cinema", description: "Metallic low-saturation high-grit action look." },
    { effectId: "lut_cyber_neon", name: "Cyber Neon", kind: "lut_cube", category: "Stylized", description: "Magenta/cyan split toning tuned for neon footage." },
    { effectId: "lut_matte_editorial", name: "Matte Editorial", kind: "lut_cube", category: "Clean", description: "Balanced commercial look for vlogs & tech reviews." },
    { effectId: "lut_emerald_noir", name: "Emerald Noir", kind: "lut_cube", category: "Dark", description: "Deep emerald midtones with clean neutral whites." },
    { effectId: "lut_desert_ochre", name: "Desert Ochre", kind: "lut_cube", category: "Warm", description: "Dry sandstone warmth with crisp sky blues." },
    { effectId: "lut_clean_studio", name: "Clean Studio", kind: "lut_cube", category: "Clean", description: "True-to-life natural skin tones and subtle contrast." },
    { effectId: "lut_tokyo_drift", name: "Tokyo Drift", kind: "lut_cube", category: "Night", description: "High-contrast sodium vapor & electric teal night grade." },
    { effectId: "lut_silver_chrome", name: "Silver Chrome", kind: "lut_cube", category: "Monochrome", description: "Cool metallic monochrome for product macro shots." },
    { effectId: "lut_sunset_velvet", name: "Sunset Velvet", kind: "lut_cube", category: "Warm", description: "Soft peach highlights paired with cool indigo lows." },
  ];

  const blender3D: EffectsCatalogEntry[] = [
    { effectId: "b3d_metallic_title", name: "Metallic Extruded 3D Title", kind: "blender_3d", category: "Blender 3D", description: "Transparent RGBA brushed-titanium extruded hero title.", parameters: { bevel: 0.08, shutterAngle: 180 } },
    { effectId: "b3d_neon_glow_text", name: "Neon Glow 3D Text", kind: "blender_3d", category: "Blender 3D", description: "Emissive glass-tube 3D typography with alpha bloom.", parameters: { emissionStrength: 6.5 } },
    { effectId: "b3d_glass_info_card", name: "Glassmorphic Info Card", kind: "blender_3d", category: "Blender 3D", description: "Frosted translucent lower-third/stat card in 3D space.", parameters: { ior: 1.45, roughness: 0.22 } },
    { effectId: "b3d_subject_depth_mask", name: "Subject Depth Masking", kind: "blender_3d", category: "Blender 3D", description: "Places extruded 3D text behind foreground subject alpha matte.", parameters: { featherPx: 2.5 } },
  ];

  const sfxSynth: EffectsCatalogEntry[] = [
    { effectId: "sfx_sub_drop", name: "Sub Bass Drop", kind: "sfx_synth", category: "Impact", description: "Synthesized 140Hz → 34Hz exponential sine sub drop.", parameters: { durationMs: 1400, startHz: 140, endHz: 34 } },
    { effectId: "sfx_808_impact", name: "808 Impact Hit", kind: "sfx_synth", category: "Impact", description: "Punchy saturated 808 kick with tight transient click.", parameters: { durationMs: 900, startHz: 180, endHz: 46 } },
    { effectId: "sfx_cinematic_riser", name: "Cinematic Riser", kind: "sfx_synth", category: "Build", description: "Filtered harmonic noise sweep ramping into the beat drop.", parameters: { durationMs: 2200, startHz: 180, endHz: 4200 } },
    { effectId: "sfx_reverse_swell", name: "Reverse Swell", kind: "sfx_synth", category: "Build", description: "Exponential reversed chord swell cutting cleanly on frame 0.", parameters: { durationMs: 1200, baseHz: 220 } },
    { effectId: "sfx_fast_whoosh", name: "Fast Whoosh", kind: "sfx_synth", category: "Motion", description: "Bandpass-swept stereo air burst for whip pans.", parameters: { durationMs: 420, peakHz: 1900 } },
    { effectId: "sfx_glitch_tick", name: "Glitch Tick", kind: "sfx_synth", category: "Glitch", description: "High-precision digital burst for strobe & tear cuts.", parameters: { durationMs: 180, baseHz: 2800 } },
  ];

  const entries: EffectsCatalogEntry[] = [
    ...curatedGl,
    ...customGlsl,
    ...fxModules,
    ...combos,
    ...luts,
    ...blender3D,
    ...sfxSynth,
  ];

  return {
    totalCount: entries.length,
    glTransitionsAvailableInPkg: pkgList.length,
    entries,
  };
}
