import React from "react";
import { Composition } from "remotion";
import { DemoVideo } from "./Video";
import { TOTAL_FRAMES } from "./timing";
import { FPS } from "./timeline";

export const Root: React.FC = () => <Composition id="CountersignDemo" component={DemoVideo} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1920} height={1080} />;
