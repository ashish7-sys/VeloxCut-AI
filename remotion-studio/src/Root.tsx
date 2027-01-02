import React from "react";
import { Composition } from "remotion";
import { BlueprintComposition, type RemotionBlueprintProps } from "./BlueprintComposition";

const defaultProps: RemotionBlueprintProps = {
  blueprint: {
    title: "VeloxCut Composition",
    canvas: {
      width: 1080,
      height: 1920,
      fps: 60,
      durationMs: 12000,
      bgColorHexARGB: "#ff0b0d11",
    },
    camera3DRig: { lensMm: 50, sensorWidthMm: 36 },
    tracks: [],
  },
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="VeloxBlueprint"
      component={BlueprintComposition}
      durationInFrames={720}
      fps={60}
      width={1080}
      height={1920}
      defaultProps={defaultProps}
    />
  );
};
