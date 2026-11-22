import * as THREE from 'three';
import { ISLAND } from './config';
import type { Noise } from './noise';
import { range, type Rng } from './rng';
import { smoothstep } from './timeline';

export interface Gully {
  phi0: number; // azimuth (0 = facing camera, +x to the right)
  amp: number; // meander amplitude (world units)
  freq: number;
  phase: number;
  depth: number;
  width: number;
}

const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};

export class Terrain {
  gullies: Gully[] = [];
  /** Indices of the gullies that carry lava rivers. */
  riverGullies = [0, 1, 2];
  constructor(private noise: Noise, rng: Rng) {
    // Three river gullies facing the camera, then the rest spread around the cone.
    const riverPhis = [-0.40, 0.06, 0.42];
    for (const phi0 of riverPhis) {
      this.gullies.push({ phi0, amp: range(rng, 1.5, 3.0), freq: range(rng, 0.09, 0.14), phase: range(rng, 0, 6.28), depth: range(rng, 2.4, 2.8), width: 1.25 });
    }
    const n = 22;
    for (let i = 0; i < n; i++) {
      const phi0 = wrapAngle(-Math.PI + ((i + 0.5) / n) * Math.PI * 2 + range(rng, -0.12, 0.12));
      // keep clear of the river gullies
      if (riverPhis.some((p) => Math.abs(wrapAngle(p - phi0)) < 0.16)) continue;
      this.gullies.push({ phi0, amp: range(rng, 1.0, 3.5), freq: range(rng, 0.08, 0.16), phase: range(rng, 0, 6.28), depth: range(rng, 1.8, 3.4), width: range(rng, 0.7, 1.15) });
    }
  }

  baseRadius(phi: number) {
    const n = this.noise.n2(Math.cos(phi) * 1.4 + 3.1, Math.sin(phi) * 1.4 + 7.7);
    return ISLAND.R0 * (1 + 0.3 * (n - 0.5));
  }

  /** Lateral meander offset of a gully at radius r (world units, along the tangent). */
  gullyOffset(g: Gully, r: number) {
    const fadeIn = smoothstep(ISLAND.RC * 0.8, ISLAND.RC * 3.5, r);
    return fadeIn * (g.amp * Math.sin(r * g.freq + g.phase) + 1.2 * this.noise.s1(r * 0.05 + g.phase * 3.1));
  }

  gullyCenter(g: Gully, r: number): [number, number] {
    const phi = g.phi0 + this.gullyOffset(g, r) / Math.max(r, 1);
    return [r * Math.sin(phi), r * Math.cos(phi)];
  }

  /** Returns height and a 0..1 "carve" (cavity) amount. */
  sample(x: number, z: number): { h: number; carve: number } {
    const { RC, PEAK, CDEPTH } = ISLAND;
    const r = Math.hypot(x, z);
    const phi = Math.atan2(x, z);
    const R0 = this.baseRadius(phi);
    const rr = Math.max(r, RC);
    const u = rr / R0;
    const cone = PEAK * Math.pow(Math.max(0, 1 - u), 1.55);
    const ur = r / R0;
    const plain = 2.6 * (1 - smoothstep(0.8, 1.06, ur)) + 1.4 * smoothstep(0.6, 0.85, ur) * (1 - smoothstep(0.85, 1.05, ur));
    const seabed = -6 * smoothstep(1.02, 1.3, ur);
    // large-scale lumps: a shoulder on the left flank and uneven massing
    const shoulder = 5.5 * Math.exp(-(((x + 17) ** 2) / 90 + ((z - 4) ** 2) / 140)) * (1 - smoothstep(0.75, 1.0, ur));
    const lumps = (this.noise.fbm2(x * 0.035 + 11, z * 0.035 + 3, 3) - 0.5) * 9 * (1 - smoothstep(0.7, 1.05, ur)) * smoothstep(0.05, 0.25, ur);
    let h = cone + plain + seabed + shoulder + lumps;

    const slopeMask = smoothstep(RC * 1.05, RC * 2.2, r) * (1 - smoothstep(0.9, 1.08, ur));

    // gullies
    let carve = 0;
    for (const g of this.gullies) {
      const dphi = wrapAngle(phi - g.phi0);
      if (Math.abs(dphi) > 0.9) continue;
      const d = r * dphi - this.gullyOffset(g, r);
      const w = g.width * (0.9 + 0.05 * r);
      const c = g.depth * (0.55 + 0.6 * (1 - Math.abs(ur - 0.45))) * Math.exp(-(d * d) / (w * w));
      carve += c;
    }
    h -= carve * slopeMask;

    // radial ridges (angle-dominant ridged noise, sheared down the slope)
    const a = phi * 4.5 + r * 0.03;
    const ridgeN = this.noise.n2(Math.cos(phi) * 5 + r * 0.02, Math.sin(phi) * 5 + r * 0.02) * 0.5 + this.noise.n1(a * 1.7) * 0.5;
    const rr0 = 2 * ridgeN - 1;
    const ridged = 1 - Math.sqrt(rr0 * rr0 + 0.04);
    h += slopeMask * 3.0 * (ridged - 0.55);
    // fine detail
    h += (this.noise.fbm2(x * 0.11, z * 0.11, 4) - 0.5) * (1.0 + 1.6 * slopeMask);
    h += (this.noise.fbm2(x * 0.45 + 40, z * 0.45, 3) - 0.5) * 0.35;

    // crater
    const bowl = CDEPTH * (1 - smoothstep(0.15 * RC, 1.0 * RC, r));
    const lip = (1.1 + 1.8 * (this.noise.n2(Math.cos(phi) * 2.2 + 4, Math.sin(phi) * 2.2)) - 0.6) * Math.exp(-Math.pow((r - RC) / 1.6, 2));
    h += lip - bowl;
    return { h, carve: Math.min(1, (carve * slopeMask) / 3) };
  }

  height(x: number, z: number) {
    return this.sample(x, z).h;
  }

  buildGeometry(): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(ISLAND.SIZE, ISLAND.SIZE, ISLAND.SEG, ISLAND.SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const carve = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const s = this.sample(pos.getX(i), pos.getZ(i));
      pos.setY(i, s.h);
      carve[i] = s.carve;
    }
    geo.setAttribute('aCarve', new THREE.BufferAttribute(carve, 1));
    geo.computeVertexNormals();
    return geo;
  }

  /** Vent position: just above the crater floor. */
  vent(): THREE.Vector3 {
    return new THREE.Vector3(0, this.height(0, 0) + 0.6, 0);
  }
  rimHeight() {
    return this.height(0, ISLAND.RC);
  }
}
