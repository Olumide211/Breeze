import * as THREE from 'three';
import type { Rng } from './rng';

// Periodic value noise on an integer lattice (tileable textures).
const makeLattice = (rng: Rng, n: number) => {
  const v = new Float32Array(n * n);
  for (let i = 0; i < v.length; i++) v[i] = rng();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const g = (i: number, j: number) => v[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    const a = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * ux;
    const b = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * ux;
    return a + (b - a) * uy;
  };
};

/** Tileable ripple normal map for the sea. */
export const makeSeaNormalMap = (rng: Rng, size = 256) => {
  const octs = [8, 16, 32, 64].map((n) => ({ n, f: makeLattice(rng, n) }));
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let s = 0, a = 1;
      for (const o of octs) {
        s += a * o.f((x / size) * o.n, (y / size) * o.n);
        a *= 0.55;
      }
      h[y * size + x] = s;
    }
  const data = new Uint8Array(size * size * 4);
  const H = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 6;
      const dy = (H(x, y + 1) - H(x, y - 1)) * 6;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round(((-dx / l) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((-dy / l) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
};

/** Soft billowy smoke puff. R = alpha, G = top-lit shading term. */
export const makeSmokeTexture = (rng: Rng, size = 128) => {
  const f1 = makeLattice(rng, 4), f2 = makeLattice(rng, 8), f3 = makeLattice(rng, 16);
  const fb = (x: number, y: number) => 0.6 * f1(x * 4, y * 4) + 0.28 * f2(x * 8, y * 8) + 0.12 * f3(x * 16, y * 16);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1), v = y / (size - 1);
      const dx = u * 2 - 1, dy = v * 2 - 1;
      const r = Math.hypot(dx, dy);
      const n = fb(u, v);
      const fall = Math.max(0, 1 - r);
      const a = Math.min(1, Math.max(0, Math.pow(fall, 0.9) * (0.35 + 1.1 * n) - 0.12) * 1.5);
      // shading: lighter toward the top of the puff and where the noise "bulges"
      const nUp = fb(u, Math.max(0, v - 0.06));
      const shade = Math.min(1, Math.max(0, 0.5 + (n - nUp) * 4 + dy * 0.35));
      const i = (y * size + x) * 4;
      data[i] = Math.round(a * 255);
      data[i + 1] = Math.round(shade * 255);
      data[i + 2] = 0;
      data[i + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
};

/** Palm frond card: central rib + drooping leaflets (alpha in R). u across, v along. */
export const makeFrondTexture = (w = 64, h = 256) => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / (w - 1)) * 2 - 1; // -1..1 across
      const v = y / (h - 1); // 0 base -> 1 tip
      const halfW = Math.sin(Math.PI * Math.min(1, v * 1.15)) * 0.95 * (1 - v * 0.35);
      const rib = Math.abs(u) < 0.07 * (1 - v * 0.7);
      // leaflets slant back toward the base
      const k = v * 34 + Math.abs(u) * 5;
      const leaf = Math.abs(u) < halfW && k - Math.floor(k) < 0.55 && v > 0.06;
      const a = rib || leaf ? 255 : 0;
      const i = (y * w + x) * 4;
      data[i] = a;
      data[i + 1] = a;
      data[i + 2] = a;
      data[i + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
};
