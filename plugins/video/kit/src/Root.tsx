import React from "react";
import { Composition } from "remotion";
import { Doc, type DocProps } from "./Doc";

const FPS = 30;
/** A moment's hold on the last frame, so the video doesn't end on the last word. */
const TAIL = 1;
const EMPTY: DocProps = {
  script: { title: "", scenes: {} },
  timeline: { beats: [], total: 1 },
  audio: null,
};

export const Root: React.FC = () => (
  <Composition
    id="Doc"
    component={Doc}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={FPS * 2}
    defaultProps={EMPTY}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(FPS, Math.ceil((props.timeline.total + TAIL) * FPS)),
    })}
  />
);
