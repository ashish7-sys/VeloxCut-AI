import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

interface Keyframe<T> {
  timeMs: number;
  value: T;
  interpolation: "linear" | "bezier" | "hold";
  bezier?: [number, number, number, number];
}

interface Clip {
  clipId: string;
  label: string;
  timelineStartMs: number;
  timelineEndMs: number;
  text?: {
    content: string;
    fontSize: number;
    colorHexARGB: string;
    align: "left" | "center" | "right";
  };
  transform?: {
    scale?: [number, number] | Keyframe<[number, number]>[];
    opacity?: number | Keyframe<number>[];
  };
}

interface Track {
  trackId: string;
  type: string;
  zIndex: number;
  clips: Clip[];
}

export interface RemotionBlueprintProps {
  blueprint: {
    title: string;
    canvas: {
      width: number;
      height: number;
      fps: number;
      durationMs: number;
      bgColorHexARGB: string;
    };
    camera3DRig: {
      lensMm: number;
      sensorWidthMm: number;
    };
    tracks: Track[];
  };
}

function argbToCssHex(argb: string): string {
  if (/^#[0-9a-fA-F]{8}$/.test(argb)) {
    return `#${argb.slice(3)}`;
  }
  return argb;
}

export const BlueprintComposition: React.FC<RemotionBlueprintProps> = ({ blueprint }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const timeMs = (frame / fps) * 1000;
  const perspectivePx = width * (blueprint.camera3DRig.lensMm / blueprint.camera3DRig.sensorWidthMm);

  const sortedTracks = [...blueprint.tracks].sort((a, b) => a.zIndex - b.zIndex);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: argbToCssHex(blueprint.canvas.bgColorHexARGB),
        perspective: `${perspectivePx}px`,
        transformStyle: "preserve-3d",
      }}
    >
      {sortedTracks.map((track) =>
        track.clips
          .filter((clip) => timeMs >= clip.timelineStartMs && timeMs <= clip.timelineEndMs)
          .map((clip) => {
            let scaleX = 1;
            if (Array.isArray(clip.transform?.scale) && typeof clip.transform.scale[0] === "object") {
              const kfs = clip.transform.scale as Keyframe<[number, number]>[];
              if (kfs.length >= 2) {
                scaleX = interpolate(
                  timeMs,
                  [kfs[0].timeMs, kfs[kfs.length - 1].timeMs],
                  [kfs[0].value[0], kfs[kfs.length - 1].value[0]],
                  {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                    easing: Easing.bezier(0.32, 0.94, 0.6, 1.0),
                  },
                );
              }
            }

            if (track.type === "text" && clip.text) {
              return (
                <AbsoluteFill
                  key={clip.clipId}
                  style={{
                    justifyContent: "center",
                    alignItems: "center",
                    transform: `scale(${scaleX})`,
                  }}
                >
                  <div
                    style={{
                      fontSize: clip.text.fontSize,
                      fontWeight: 800,
                      color: argbToCssHex(clip.text.colorHexARGB),
                      textAlign: clip.text.align,
                      letterSpacing: "0.02em",
                    }}
                  >
                    {clip.text.content}
                  </div>
                </AbsoluteFill>
              );
            }
            return null;
          }),
      )}
    </AbsoluteFill>
  );
};
