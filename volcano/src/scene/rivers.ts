import * as THREE from 'three';
import { ISLAND } from './config';
import type { Terrain } from './terrain';
import { riverVertex, riverFragment } from '../shaders/river';

export interface River {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  length: number;
  uniforms: Record<string, THREE.IUniform>;
  end: THREE.Vector3; // where it meets the sand / water
}

const RADIUS = 0.78;

/** Trace the valley floor of a gully from the crater lip to the shore. */
const tracePath = (terrain: Terrain, gi: number): THREE.Vector3[] => {
  const g = terrain.gullies[gi];
  const pts: THREE.Vector3[] = [];
  const offsets: number[] = [];
  const rs: number[] = [];
  // Start over the lip, inside the crater, so it reads as spilling out.
  for (let r = ISLAND.RC * 0.75; r < ISLAND.R0 * 1.25; r += 0.6) {
    // search across the gully for the lowest point
    const phiC = g.phi0 + terrain.gullyOffset(g, r) / Math.max(r, 1);
    let best = 0, bestH = Infinity;
    const span = r < ISLAND.RC * 1.4 ? 0 : 2.4;
    for (let o = -span; o <= span + 1e-6; o += 0.3) {
      const phi = phiC + o / Math.max(r, 1);
      const h = terrain.height(r * Math.sin(phi), r * Math.cos(phi));
      if (h < bestH - 0.05) { bestH = h; best = o; }
    }
    rs.push(r);
    offsets.push(best);
  }
  // smooth the lateral offsets so the path is fluid
  const sm = offsets.map((_, i) => {
    let s = 0, n = 0;
    for (let k = -4; k <= 4; k++) {
      const j = i + k;
      if (j >= 0 && j < offsets.length) { s += offsets[j]; n++; }
    }
    return s / n;
  });
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i];
    const phi = g.phi0 + (terrain.gullyOffset(g, r) + sm[i]) / Math.max(r, 1);
    const x = r * Math.sin(phi), z = r * Math.cos(phi);
    const h = terrain.height(x, z);
    pts.push(new THREE.Vector3(x, h, z));
    if (h < 0.15 && r > ISLAND.R0 * 0.5) break; // reached the sand / waterline
  }
  // Lift: sit the tube on the surface. Use the max of nearby heights to avoid
  // dipping under bumps between samples, then raise by a fraction of the radius.
  return pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const hm = Math.max(p.y, terrain.height((p.x + prev.x) / 2, (p.z + prev.z) / 2), terrain.height((p.x + next.x) / 2, (p.z + next.z) / 2));
    return new THREE.Vector3(p.x, Math.max(hm, -0.05) + RADIUS * 0.42, p.z);
  });
};

export const buildRivers = (terrain: Terrain, shared: Record<string, THREE.IUniform>): River[] => {
  return terrain.riverGullies.map((gi, idx) => {
    const pts = tracePath(terrain, gi);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const length = curve.getLength();
    const geo = new THREE.TubeGeometry(curve, Math.max(64, Math.round(length * 6)), RADIUS, 10, false);
    // Flatten the tube a little so it spreads like a flow, not a pipe.
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getX(i);
      const c = curve.getPointAt(Math.min(1, t));
      const dy = pos.getY(i) - c.y;
      pos.setY(i, c.y + dy * 0.6);
    }
    geo.computeVertexNormals();
    const uniforms: Record<string, THREE.IUniform> = {
      ...shared,
      uProgress: { value: 0 },
      uLength: { value: length },
      uSeed: { value: idx * 7.31 + 1.7 },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: riverVertex,
      fragmentShader: riverFragment,
      uniforms,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 1;
    return { mesh, curve, length, uniforms, end: pts[pts.length - 1].clone() };
  });
};
