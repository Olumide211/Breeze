import * as THREE from 'three';
import { billboardVertex, additiveFragment, smokeFragment } from '../shaders/billboard';

export interface Sprite {
  x: number; y: number; z: number;
  size: number;
  r: number; g: number; b: number; a: number;
  rot: number;
}

/** A pool of camera-facing quads rewritten every frame from analytic state. */
export class Billboards {
  mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private pos: Float32Array;
  private size: Float32Array;
  private color: Float32Array;
  private rot: Float32Array;
  private list: Sprite[] = [];
  constructor(public max: number, mode: 'additive' | 'smoke', uniforms: Record<string, THREE.IUniform>) {
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.color = new Float32Array(max * 4);
    this.rot = new Float32Array(max);
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iRot', new THREE.InstancedBufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: billboardVertex,
      fragmentShader: mode === 'additive' ? additiveFragment : smokeFragment,
      uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: mode === 'additive' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }
  begin() {
    this.list.length = 0;
  }
  push(s: Sprite) {
    if (this.list.length < this.max && s.a > 0.001 && s.size > 0) this.list.push(s);
  }
  /** Upload; optionally sort back-to-front (for alpha-blended smoke). */
  end(camera?: THREE.Camera) {
    let list = this.list;
    if (camera) {
      const cp = camera.position;
      const d = list.map((s) => (s.x - cp.x) ** 2 + (s.y - cp.y) ** 2 + (s.z - cp.z) ** 2);
      const idx = list.map((_, i) => i).sort((a, b) => d[b] - d[a] || a - b);
      list = idx.map((i) => list[i]);
    }
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      this.pos[i * 3] = s.x; this.pos[i * 3 + 1] = s.y; this.pos[i * 3 + 2] = s.z;
      this.size[i] = s.size;
      this.color[i * 4] = s.r; this.color[i * 4 + 1] = s.g; this.color[i * 4 + 2] = s.b; this.color[i * 4 + 3] = s.a;
      this.rot[i] = s.rot;
    }
    this.geo.instanceCount = list.length;
    for (const name of ['iPos', 'iSize', 'iColor', 'iRot']) (this.geo.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
  }
}
