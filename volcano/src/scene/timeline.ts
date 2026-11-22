import { ERUPT_T } from './config';

// Pure functions of timeline time t (seconds). Nothing here reads a clock.
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (x: number) => {
  x = clamp01(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const easeOutSine = (x: number) => Math.sin((clamp01(x) * Math.PI) / 2);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Fountain height envelope 0..1: shoots up 0.55-0.78, holds, eases down from 1.80. */
export const fountainEnv = (t: number) => {
  if (t < ERUPT_T) return 0;
  if (t < 0.78) return easeOutCubic((t - ERUPT_T) / (0.78 - ERUPT_T));
  if (t < 1.8) return 1;
  return mix(1, 0.14, easeOutSine((t - 1.8) / 1.0));
};

/** Overall eruption intensity (light, glow) 0..1+ */
export const eruptionIntensity = (t: number) => {
  if (t < ERUPT_T) return 0;
  const rise = smoothstep(ERUPT_T, 0.62, t);
  return rise * mix(1, 0.55, smoothstep(1.8, 2.8, t));
};

/** Crater glow: brightens steadily through the rumble, peaks at eruption. */
export const craterGlow = (t: number) => {
  const rumble = mix(0.25, 1.0, smoothstep(0, ERUPT_T, t));
  return rumble + 0.6 * eruptionIntensity(t);
};

/** Flash at the vent at the moment of eruption. */
export const flash = (t: number) => (t < ERUPT_T ? 0 : Math.exp(-(t - ERUPT_T) / 0.055));

/** 2-frame exposure bump right after the eruption (frames 17 and 18). */
export const exposureForFrame = (frame: number) => (frame === 17 ? 1.28 : frame === 18 ? 1.12 : 1.0);

/** Rumble shake amplitude in px. */
export const shakeAmp = (t: number) => {
  if (t < ERUPT_T) return 4 * smoothstep(0, ERUPT_T, t);
  return mix(4, 2.2, smoothstep(ERUPT_T, 1.2, t)) * (1 - smoothstep(1.9, 2.6, t));
};

/** Camera kick: damped spring, ~25 px, decays over ~0.4 s. Returns [x, y] px. */
export const kick = (t: number): [number, number] => {
  if (t < ERUPT_T) return [0, 0];
  // phase so the first rendered frame after the eruption (t = 17/30) carries the full kick
  const tau = Math.max(0, t - (ERUPT_T + 1 / 60));
  const env = Math.exp(-tau / 0.085);
  return [9 * env * Math.cos(2 * Math.PI * 4.2 * tau + 0.9), 25 * env * Math.cos(2 * Math.PI * 4.6 * tau)];
};

/** Lava river reveal 0..1, from 0.85 s with slightly different speeds. */
export const RIVER_TIMING = [
  { start: 0.85, dur: 1.45 },
  { start: 0.92, dur: 1.75 },
  { start: 1.0, dur: 2.25 },
];
export const riverProgress = (i: number, t: number) => {
  const { start, dur } = RIVER_TIMING[i];
  const x = clamp01((t - start) / dur);
  // ease-in-out but with an initial gush: lava leaves the crater quickly, slows on the flats
  return 1 - Math.pow(1 - x, 1.6);
};
/** Time at which river i reaches the shore (progress 1). */
export const riverReachTime = (i: number) => RIVER_TIMING[i].start + RIVER_TIMING[i].dur;
