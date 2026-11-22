export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
export const FRAMES = 90;
export const DURATION = FRAMES / FPS; // 3.0 s

export const ERUPT_T = 0.55;

// Island geometry (world units)
export const ISLAND = {
  R0: 50, // base radius of the cone at sea level
  PEAK: 44, // nominal (un-cratered) apex height
  RC: 5.2, // crater rim radius
  CDEPTH: 3.6, // crater depth
  SIZE: 210, // terrain plane size
  SEG: 512, // terrain segments per side
};

export const CAMERA = {
  fov: 50,
  pos: [0, 3.0, 150] as const,
  target: [0, 22, 0] as const,
  pushIn: 0.06, // +6 % apparent scale over the shot
  tiltPx: 60, // tilt up 60 px on screen over the shot
};

export const FOUNTAIN_PX = 340; // on-screen height at t = 0.78 s
export const FOUNTAIN_MEASURE_T = 0.78;

export const GRAVITY = 220; // stylised gravity for bombs and spray (units / s^2)

// Palette (sRGB hex from the brief)
export const PALETTE = {
  lava: '#ff6a20',
  whiteHot: '#fff2a0',
  ashDark: '#5c5058',
  ashPale: '#9a8a90',
  haze: '#3a1a22',
  basalt: '#2a2226',
  ash: '#4a3a38',
  moss: '#59733a',
  green: '#3d5a2a',
  sand: '#c79a6a',
};
