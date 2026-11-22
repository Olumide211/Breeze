import * as THREE from 'three';
import { ISLAND } from './config';
import type { Terrain } from './terrain';
import type { Noise } from './noise';
import { range, type Rng } from './rng';
import { palmVertex, palmFragment, MAX_PALMS } from '../shaders/palm';
import { makeFrondTexture } from './textures';
import { ERUPT_T } from './config';

export interface Palm {
  base: THREE.Vector3;
  height: number;
  phase: number;
  away: THREE.Vector3; // horizontal unit vector away from the volcano
  dist: number;
}

const SHOCK_SPEED = 160; // units/s

export class Palms {
  mesh: THREE.Mesh;
  palms: Palm[] = [];
  uniforms: Record<string, THREE.IUniform>;
  private bend: THREE.Vector3[];
  constructor(private terrain: Terrain, private noise: Noise, rng: Rng, shared: Record<string, THREE.IUniform>) {
    // place palms on the lower green slopes and near the shore, on the camera side
    let tries = 0;
    while (this.palms.length < 30 && tries++ < 4000) {
      const phi = range(rng, -0.75, 0.75);
      const r = range(rng, ISLAND.R0 * 0.62, ISLAND.R0 * 1.05);
      const x = r * Math.sin(phi), z = r * Math.cos(phi);
      const h = terrain.height(x, z);
      if (h < 0.45 || h > 9) continue;
      // avoid the lava river gullies
      if (terrain.riverGullies.some((gi) => {
        const [gx, gz] = terrain.gullyCenter(terrain.gullies[gi], r);
        return Math.hypot(gx - x, gz - z) < 3.2;
      })) continue;
      if (this.palms.some((p) => Math.hypot(p.base.x - x, p.base.z - z) < 3.0)) continue;
      const away = new THREE.Vector3(x, 0, z).normalize();
      this.palms.push({ base: new THREE.Vector3(x, h - 0.15, z), height: range(rng, 6.0, 9.5), phase: range(rng, 0, 6.28), away, dist: Math.hypot(x, z) });
    }
    this.bend = Array.from({ length: MAX_PALMS }, () => new THREE.Vector3());
    const frond = makeFrondTexture();
    this.uniforms = { ...shared, uBend: { value: this.bend }, uFrond: { value: frond } };

    const positions: number[] = [], uvs: number[] = [], aPalm: number[] = [], aH: number[] = [], aKind: number[] = [];
    const indices: number[] = [];
    let vbase = 0;
    this.palms.forEach((p, pi) => {
      const lean = new THREE.Vector3(range(rng, -1, 1), 0, range(rng, -1, 1)).normalize().multiplyScalar(range(rng, 0.6, 1.6));
      // trunk: tapered curved tube
      const segs = 10, rad = 6;
      const trunkPt = (s: number) => new THREE.Vector3(p.base.x + lean.x * s * s, p.base.y + p.height * s, p.base.z + lean.z * s * s);
      for (let i = 0; i <= segs; i++) {
        const s = i / segs;
        const c = trunkPt(s);
        const r = 0.34 * (1 - s * 0.4);
        for (let j = 0; j < rad; j++) {
          const a = (j / rad) * Math.PI * 2;
          positions.push(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
          uvs.push(j / rad, s);
          aPalm.push(pi); aH.push(s); aKind.push(0);
        }
      }
      for (let i = 0; i < segs; i++)
        for (let j = 0; j < rad; j++) {
          const a = vbase + i * rad + j, b = vbase + i * rad + ((j + 1) % rad);
          indices.push(a, a + rad, b, b, a + rad, b + rad);
        }
      vbase += (segs + 1) * rad;
      // fronds: drooping cards from the crown
      const crown = trunkPt(1);
      const nF = 9;
      for (let f = 0; f < nF; f++) {
        const az = (f / nF) * Math.PI * 2 + range(rng, -0.25, 0.25);
        const len = range(rng, 3.4, 4.6) * (p.height / 6);
        const lift = range(rng, 0.25, 0.65);
        const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
        const side = new THREE.Vector3(-dir.z, 0, dir.x);
        const fs = 6;
        for (let i = 0; i <= fs; i++) {
          const s = i / fs;
          const out = dir.clone().multiplyScalar(len * s);
          const y = lift * len * s - 1.15 * len * s * s * 0.55;
          const width = 0.75 * (p.height / 6);
          const tilt = 0.25 * s; // cards droop at the sides
          for (const k of [-1, 1]) {
            positions.push(crown.x + out.x + side.x * width * k, crown.y + y - tilt * Math.abs(k) * width, crown.z + out.z + side.z * width * k);
            uvs.push(k < 0 ? 0 : 1, s);
            aPalm.push(pi); aH.push(1 + s * 0.5); aKind.push(1);
          }
        }
        for (let i = 0; i < fs; i++) {
          const a = vbase + i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        vbase += (fs + 1) * 2;
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aPalm', new THREE.Float32BufferAttribute(aPalm, 1));
    geo.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
    geo.setAttribute('aKind', new THREE.Float32BufferAttribute(aKind, 1));
    geo.setIndex(indices);
    const mat = new THREE.ShaderMaterial({ vertexShader: palmVertex, fragmentShader: palmFragment, uniforms: this.uniforms, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }

  update(t: number) {
    this.palms.forEach((p, i) => {
      // gentle sway from smooth noise
      const sx = this.noise.s1(t * 0.9 + p.phase * 3) * 0.22 + Math.sin(t * 2.1 + p.phase) * 0.12;
      const sz = this.noise.s1(t * 0.8 + p.phase * 5 + 40) * 0.18;
      // shockwave: bend away from the volcano, then spring back (damped)
      const arrive = ERUPT_T + p.dist / SHOCK_SPEED;
      let shock = 0;
      if (t > arrive) {
        const tau = t - arrive;
        shock = 1.9 * Math.sin(2 * Math.PI * 1.6 * tau + 0.0) * Math.exp(-tau / 0.32) + 0.9 * (1 - Math.exp(-tau / 0.05)) * Math.exp(-tau / 0.35);
      }
      const scale = p.height / 6;
      this.bend[i].set((sx + p.away.x * shock) * scale, 0, (sz + p.away.z * shock) * scale);
    });
  }
}
