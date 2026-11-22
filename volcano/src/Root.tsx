import React from 'react';
import { Composition } from 'remotion';
import { Volcano } from './Volcano';
import { FPS, FRAMES, WIDTH, HEIGHT } from './scene/config';

export const RemotionRoot: React.FC = () => (
  <Composition id="Volcano" component={Volcano} durationInFrames={FRAMES} fps={FPS} width={WIDTH} height={HEIGHT} />
);
