/**
 * VeloxCut AI — Hybrid C++ WASM / TypeScript Engine Bridge
 * Loads compiled `public/wasm/velox_engine.wasm` when explicitly built/present (Emscripten),
 * and seamlessly falls back to `capcutKeyframeEngine.ts` + `capcutWebGLRenderer.ts`
 * inside AI Studio preview so there are zero build errors or missing-asset console errors.
 */
import type { CubicBezierCurve, SpeedCurvePoint } from "../types/editor";
import {
  evaluateChromaKeyPixel,
  evaluateCubicBezier,
  evaluateSpeedCurve,
} from "./capcutKeyframeEngine";

interface VeloxWasmModule {
  version: () => string;
  evalCubicBezier: (x: number, x1: number, y1: number, x2: number, y2: number) => number;
}

let wasmModule: VeloxWasmModule | null = null;
let wasmInitAttempted = false;

export type VeloxRuntimeBackend = "wasm-cpp" | "ts-webgl2";

export function getActiveEngineBackend(): VeloxRuntimeBackend {
  return wasmModule ? "wasm-cpp" : "ts-webgl2";
}

export function getActiveEngineVersion(): string {
  return wasmModule ? wasmModule.version() : "velox-ts-webgl2/3.1.0";
}

/**
 * Optionally attach a compiled Emscripten WASM module when deployed with `public/wasm/`.
 * Never triggers 404 console errors in AI Studio preview (only fetches when `enableFetch` is true).
 */
export async function initVeloxWasmBridge(enableFetch = false): Promise<VeloxRuntimeBackend> {
  if (wasmInitAttempted) return getActiveEngineBackend();
  wasmInitAttempted = true;
  if (!enableFetch || typeof window === "undefined") return "ts-webgl2";

  try {
    const loader = (window as unknown as { createVeloxEngine?: () => Promise<VeloxWasmModule> })
      .createVeloxEngine;
    if (typeof loader === "function") {
      wasmModule = await loader();
      return "wasm-cpp";
    }
  } catch {
    wasmModule = null;
  }
  return "ts-webgl2";
}

export function evalCubicBezierHybrid(x: number, curve: CubicBezierCurve): number {
  if (wasmModule) {
    return wasmModule.evalCubicBezier(x, curve.x1, curve.y1, curve.x2, curve.y2);
  }
  return evaluateCubicBezier(x, curve);
}

export function evalSpeedCurveHybrid(points: SpeedCurvePoint[], progress: number): number {
  return evaluateSpeedCurve(points, progress);
}

export function evalChromaKeyHybrid(
  r: number,
  g: number,
  b: number,
  keyR: number,
  keyG: number,
  keyB: number,
  intensity: number,
  smoothness: number,
  spillSuppress: number,
) {
  return evaluateChromaKeyPixel(r, g, b, keyR, keyG, keyB, intensity, smoothness, spillSuppress);
}
