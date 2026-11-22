import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { ThreeCanvas } from '@remotion/three';
import { useFrame, useThree } from '@react-three/fiber';
import { useCurrentFrame, useDelayRender } from 'remotion';
import { WIDTH, HEIGHT } from './scene/config';
import { createWorld } from './scene/world';

// Renders the imperatively-built world. All motion derives from the Remotion frame
// number (t = frame / 30); R3F's own clock and render loop are never used.
const World: React.FC = () => {
  const { gl } = useThree();
  const frame = useCurrentFrame();
  const { delayRender, continueRender } = useDelayRender();
  const world = useMemo(() => createWorld(gl), [gl]);
  const handle = useRef<number | null>(null);

  // Priority 1 subscription disables R3F's default render of its (empty) scene.
  useFrame(() => undefined, 1);

  useLayoutEffect(() => {
    handle.current = delayRender(`volcano frame ${frame}`);
    return () => {
      if (handle.current !== null) continueRender(handle.current);
      handle.current = null;
    };
  }, [frame, delayRender, continueRender]);

  useEffect(() => {
    world.render(frame);
    if (handle.current !== null) {
      continueRender(handle.current);
      handle.current = null;
    }
  }, [frame, world, continueRender]);

  return null;
};

export const Volcano: React.FC = () => (
  <ThreeCanvas
    width={WIDTH}
    height={HEIGHT}
    dpr={1}
    gl={{ antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' }}
    style={{ backgroundColor: '#3a1a22' }}
  >
    <World />
  </ThreeCanvas>
);
