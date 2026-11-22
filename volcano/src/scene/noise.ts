import type { Rng } from './rng';

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Seeded smooth value noise, output in [0, 1].
export class Noise {
  private p = new Uint16Array(512);
  private v = new Float32Array(256);
  constructor(rng: Rng) {
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255];
    for (let i = 0; i < 256; i++) this.v[i] = rng();
  }
  private h1(i: number) {
    return this.v[this.p[i & 255]];
  }
  private h2(i: number, j: number) {
    return this.v[this.p[(this.p[i & 255] + j) & 511] & 255];
  }
  private h3(i: number, j: number, k: number) {
    return this.v[this.p[(this.p[(this.p[i & 255] + j) & 511] + k) & 511] & 255];
  }
  n1(x: number) {
    const i = Math.floor(x);
    return lerp(this.h1(i), this.h1(i + 1), fade(x - i));
  }
  n2(x: number, y: number) {
    const i = Math.floor(x), j = Math.floor(y);
    const u = fade(x - i), w = fade(y - j);
    return lerp(lerp(this.h2(i, j), this.h2(i + 1, j), u), lerp(this.h2(i, j + 1), this.h2(i + 1, j + 1), u), w);
  }
  n3(x: number, y: number, z: number) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const u = fade(x - i), w = fade(y - j), s = fade(z - k);
    const a = lerp(lerp(this.h3(i, j, k), this.h3(i + 1, j, k), u), lerp(this.h3(i, j + 1, k), this.h3(i + 1, j + 1, k), u), w);
    const b = lerp(lerp(this.h3(i, j, k + 1), this.h3(i + 1, j, k + 1), u), lerp(this.h3(i, j + 1, k + 1), this.h3(i + 1, j + 1, k + 1), u), w);
    return lerp(a, b, s);
  }
  fbm2(x: number, y: number, oct = 4) {
    let s = 0, a = 0.5, n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * this.n2(x, y);
      n += a;
      x = x * 2.03 + 17.1;
      y = y * 2.03 + 5.3;
      a *= 0.5;
    }
    return s / n;
  }
  /** Signed smooth noise in [-1, 1]. */
  s1(x: number) {
    return this.n1(x) * 2 - 1;
  }
  s3(x: number, y: number, z: number) {
    return this.n3(x, y, z) * 2 - 1;
  }
}
