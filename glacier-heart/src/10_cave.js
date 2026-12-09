// CAVE: banked cross-section tube from the mouth to the ice wall. Transmissive ice shell (near) + standard
// twin (far), opaque inner shell, bubbles, crack planes, fractures, glow strips, floor, fringe icicles, moulins.

const CAVE = { chunks: [], pockets: [], moulins: [], fringe: null, all: new THREE.Group() };
CAVE.all.name = 'cave';

/** Banked section frame at arc length s: {p, t, r, u} as arrays. */
function caveFrame(s) {
  const p = TL.TRACK.point(s), t = TL.TRACK.tangent(s), r0 = TL.TRACK.rightV(s), u0 = TL.TRACK.upV(s);
  const b = TL.bankDegAtS(s) * D2R, cb = Math.cos(b), sb = Math.sin(b);
  const r = [r0[0] * cb - u0[0] * sb, r0[1] * cb - u0[1] * sb, r0[2] * cb - u0[2] * sb];
  const u = [u0[0] * cb + r0[0] * sb, u0[1] * cb + r0[1] * sb, u0[2] * cb + r0[2] * sb];
  return { p, t, r, u };
}
function sectionKind(s) {
  const P = TL.PLACES;
  if (s < P.hallEnd) return 'hall'; if (s < P.tunnelEnd) return 'tunnel'; if (s < P.exitPortal) return 'chamber'; return 'gate';
}
function wallAmp(s) {
  const k = sectionKind(s), P = TL.PLACES;
  let a = k === 'hall' ? 0.75 : k === 'tunnel' ? 0.38 : k === 'chamber' ? 0.9 : 0.3;
  a *= smoothstep(P.mouth, P.mouth + 5, s) * (1 - smoothstep(P.wall - 4, P.wall, s)) * 0.85 + 0.15;
  return a;
}
const FLOOR_A = 0.80; // half-angle of the floor strip around a = -π/2
/** Undisplaced profile point & outward normal (in world space) at (s, a). */
function profileWorld(s, a, fr, prof) {
  const [x, y] = TL.profilePoint(prof, a);
  const e = 0.01; const [x1, y1] = TL.profilePoint(prof, a - e), [x2, y2] = TL.profilePoint(prof, a + e);
  let nx = (y2 - y1), ny = -(x2 - x1); const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  // ensure outward (away from the section centre at (0, Yc))
  if (nx * x + ny * (y - prof.Yc) < 0) { nx = -nx; ny = -ny; }
  const P = [fr.p[0] + fr.r[0] * x + fr.u[0] * y, fr.p[1] + fr.r[1] * x + fr.u[1] * y, fr.p[2] + fr.r[2] * x + fr.u[2] * y];
  const N = [fr.r[0] * nx + fr.u[0] * ny, fr.r[1] * nx + fr.u[1] * ny, fr.r[2] * nx + fr.u[2] * ny];
  return { P, N, x, y };
}
/** Wall displacement field (outward metres); layer 0 = shell surface, 1 = inner shell. */
function wallDisp(P, s, a, layer) {
  const floorDist = Math.min(Math.abs(a + Math.PI / 2), Math.abs(a - 3 * Math.PI / 2));
  const wm = smoothstep(FLOOR_A, FLOOR_A + 0.35, floorDist);
  const amp = wallAmp(s);
  const big = TL.fbm3(P[0] / 7.5, P[1] / 6.0, P[2] / 7.5, 3, 3);
  const small = TL.fbm3(P[0] / 1.9, P[1] / 1.6, P[2] / 1.9, 7, 2);
  let d = amp * (big * 1.25 + small * (DEBUG_FLAG === 'nosmall' ? 0 : 0.35)) * wm;
  if (DEBUG_FLAG === 'nodisp') d = 0;
  if (layer === 1) d = 0.95 + 1.15 * (0.5 + 0.5 * TL.fbm3(P[0] / 9, P[1] / 7, P[2] / 9, 21, 3)) + d * 0.7 + (sectionKind(s) === 'chamber' ? 0.8 : 0);
  return d;
}

function buildCave() {
  const P = TL.PLACES;
  const s0 = P.mouth, s1 = P.wall + 0.2, ds = 0.75;
  const NR = Math.ceil((s1 - s0) / ds) + 1;
  const NA = 84;                      // wall/ceiling vertices around (from the right floor edge over the top to the left)
  const NF = 14;                      // floor vertices across
  const aStart = -Math.PI / 2 + FLOOR_A, aEnd = 3 * Math.PI / 2 - FLOOR_A;
  const rings = [];
  for (let i = 0; i < NR; i++) {
    const s = Math.min(s1, s0 + i * ds);
    const fr = caveFrame(s), prof = TL.caveProfile(s);
    const outer = [], inner = [], nrm = [], ang = [];
    for (let j = 0; j <= NA; j++) {
      const a = aStart + (aEnd - aStart) * (j / NA);
      const w = profileWorld(s, a, fr, prof);
      const d0 = wallDisp(w.P, s, a, 0), d1 = d0 + wallDisp(w.P, s, a, 1);
      outer.push([w.P[0] + w.N[0] * d0, w.P[1] + w.N[1] * d0, w.P[2] + w.N[2] * d0]);
      inner.push([w.P[0] + w.N[0] * d1, w.P[1] + w.N[1] * d1, w.P[2] + w.N[2] * d1]);
      nrm.push(w.N); ang.push(a);
    }
    // floor strip: from the left floor edge (a = 3π/2 − FLOOR_A) under the centre to the right edge (a = −π/2 + FLOOR_A)
    const floor = [];
    for (let j = 0; j <= NF; j++) {
      const a = (3 * Math.PI / 2 - FLOOR_A) + (2 * FLOOR_A) * (j / NF);
      const w = profileWorld(s, a > 3 * Math.PI / 2 ? a - 2 * Math.PI : a, fr, prof);
      floor.push(w.P);
    }
    rings.push({ s, fr, prof, outer, inner, nrm, ang, floor });
  }
  CAVE.rings = rings; CAVE.NA = NA; CAVE.NF = NF; CAVE.ds = ds;

  // ---- materials per section
  const M = {
    hall: { near: iceShellMaterial('ice_001', { attenuationColor: 0x3f9fd8, attenuationDistance: 3.4, thickness: 2.6, holes: true, frostRim: 0.7, emissive: 0x0d3a5a }), far: iceFarMaterial('ice_001', { holes: true }) },
    tunnel: { near: iceShellMaterial('ice_001', { attenuationColor: 0x52c0e8, attenuationDistance: 2.8, thickness: 2.2, emissive: 0x0e4a6e, emissiveIntensity: 0.16, frostRim: 0.9, sparkle: 1.6 }), far: iceFarMaterial('ice_001', { farColor: 0x62b6e0, farEmissive: 0x1a70a8 }) },
    chamber: { near: iceShellMaterial('ice_002', { attenuationColor: 0x58c8ff, attenuationDistance: 3.6, thickness: 2.0, color: 0xeaf8ff, frostRim: 0.5, sparkle: 1.4, clearcoat: 0.8 }), far: iceFarMaterial('ice_002', { farColor: 0x70c0e8, farEmissive: 0x2280b8 }) },
  };
  M.gate = M.tunnel;
  // chamber walls also receive caustics on their lower part
  patchMaterial(M.chamber.near, { ...M.chamber.near.userData.patch, caustics: { strength: 6.0 }, key: 'chamberNear' });
  const innerMats = {
    hall: iceInnerMaterial({ color: 0x4a88b8, emissive: 0x1a6aa0, emissiveIntensity: 0.85, holes: true }),
    tunnel: iceInnerMaterial({ color: 0x4a98c8, emissive: 0x2090c0, emissiveIntensity: 1.15 }),
    chamber: iceInnerMaterial({ color: 0x5494d0, emissive: 0x2a80c8, emissiveIntensity: 1.05 }),
  };
  innerMats.gate = innerMats.tunnel;
  const floorMats = {};
  const floorMat = (kind, snowAmt) => {
    const key = kind + ':' + snowAmt.toFixed(2);
    if (floorMats[key]) return floorMats[key];
    const p = k3Paths('ice_002');
    const m = new THREE.MeshPhysicalMaterial({
      map: tex(p.diff, { srgb: true, repeat: [1, 1] }), color: new THREE.Color(kind === 'chamber' ? 0x6fa6d8 : 0x6c9cc8),
      normalMap: tex(p.nor, { repeat: [1, 1] }), normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: iceAuxClone('ice_002', [1, 1]), roughness: kind === 'chamber' ? 0.35 : 0.7, metalness: 0,
      clearcoat: kind === 'chamber' ? 1.0 : 0.6, clearcoatRoughness: kind === 'chamber' ? 0.03 : 0.12,
      emissive: new THREE.Color(0x10345a), emissiveIntensity: 0.35, envMapIntensity: kind === 'chamber' ? 1.6 : 1.0,
    });
    const f = { snow: { amount: snowAmt, th: -0.2, scale: 0.25 }, sparkle: 0.8, antiTile: true, key: 'floor' + kind };
    if (kind === 'chamber') f.caustics = { strength: 0 };
    patchMaterial(m, f);
    floorMats[key] = m; return m;
  };

  // ---- shared instance geometries / materials
  const bubbleGeo = new THREE.IcosahedronGeometry(1, 1);
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xe8f6ff, roughness: 0.12, metalness: 0, emissive: 0x6aa8e0, emissiveIntensity: 0.55, envMapIntensity: 1.6 });
  const crackGeo = new THREE.PlaneGeometry(1, 1);
  const crackMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xe6f7ff, roughness: 0.25, emissive: 0x8fd6ff, emissiveIntensity: 0.55, side: THREE.DoubleSide, envMapIntensity: 1.5 }), { crackRidge: { scale: 0.55, th: 0.5 }, key: 'crack' });
  const fracMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xbff0ff, roughness: 0.2, emissive: 0x4fd0ff, emissiveIntensity: 2.4, side: THREE.DoubleSide }), { crackRidge: { scale: 0.32, th: 0.42 }, key: 'frac' });
  const stripGeo = new THREE.BoxGeometry(1, 1, 1);
  const stripMat = new THREE.MeshStandardMaterial({ color: 0x0a2440, emissive: 0x4fd0ff, emissiveIntensity: 3.2, roughness: 0.5, map: tex(NOISE.fbm, { repeat: [0.4, 2] }), emissiveMap: tex(NOISE.fbm, { repeat: [0.4, 2] }) });
  const rng = TL.mulberry32(TL.SEED ^ 0xCA5E);

  // ---- build chunks
  const RPC = 14; // rings per chunk (10.5 m)
  for (let c0 = 0; c0 < NR - 1; c0 += RPC) {
    const c1 = Math.min(NR - 1, c0 + RPC);
    const sMid = (rings[c0].s + rings[c1].s) / 2, kind = sectionKind(sMid);
    const chunk = { s0: rings[c0].s, s1: rings[c1].s, kind, group: new THREE.Group() };
    // wall surfaces (outer shell + inner shell share topology)
    // vertex normals are computed with one extra ring on each side, so neighbouring chunks share identical
    // normals on their common ring (no shading seam every 10.5 m)
    const gridGeo = (i0, i1, rowLen, vertAt, uvAt) => {
      const e0 = Math.max(0, i0 - 1), e1 = Math.min(NR - 1, i1 + 1);
      const pos = [], idx = [];
      for (let i = e0; i <= e1; i++) for (let j = 0; j < rowLen; j++) { const v = vertAt(i, j); pos.push(v[0], v[1], v[2]); }
      for (let i = 0; i < e1 - e0; i++) for (let j = 0; j < rowLen - 1; j++) { const a = i * rowLen + j, b = a + 1, c = a + rowLen, d = c + 1; idx.push(a, c, b, b, c, d); }
      const ext = new THREE.BufferGeometry(); ext.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ext.setIndex(idx); ext.computeVertexNormals();
      const off = (i0 - e0) * rowLen, cnt = (i1 - i0 + 1) * rowLen;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(off * 3, (off + cnt) * 3), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(ext.attributes.normal.array.slice(off * 3, (off + cnt) * 3)), 3));
      const uv = []; for (let i = i0; i <= i1; i++) for (let j = 0; j < rowLen; j++) { const t = uvAt(i, j); uv.push(t[0], t[1]); }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const ix = []; for (let i = 0; i < i1 - i0; i++) for (let j = 0; j < rowLen - 1; j++) { const a = i * rowLen + j, b = a + 1, c = a + rowLen, d = c + 1; ix.push(a, c, b, b, c, d); }
      g.setIndex(ix);
      return g;
    };
    const arcCache = new Map();
    const arcOf = (layer, i, j) => {
      const key = layer * 1e6 + i; let arr = arcCache.get(key);
      if (!arr) { arr = [0]; const R = rings[i], L = layer === 0 ? R.outer : layer === 1 ? R.inner : R.floor; for (let k = 1; k < L.length; k++) arr.push(arr[k - 1] + Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1], L[k][2] - L[k - 1][2])); arcCache.set(key, arr); }
      return arr[j];
    };
    const mk = (layer) => {
      const g = gridGeo(c0, c1, NA + 1, (i, j) => (layer === 0 ? rings[i].outer[j] : rings[i].inner[j]), (i, j) => [arcOf(layer, i, j) / 2.6, rings[i].s / 2.6]);
      orientInward(g, rings, c0);
      return g;
    };
    const gOuter = mk(0), gInner = mk(1);
    const mats = M[kind];
    chunk.near = new THREE.Mesh(gOuter, mats.near); chunk.far = new THREE.Mesh(gOuter, mats.far);
    chunk.inner = new THREE.Mesh(gInner, innerMats[kind]);
    chunk.near.receiveShadow = true; chunk.far.receiveShadow = true;
    // floor
    {
      const g = gridGeo(c0, c1, NF + 1, (i, j) => rings[i].floor[j], (i, j) => [arcOf(2, i, j) / 2.8, rings[i].s / 2.8]);
      // floor normals must point up
      const n = g.attributes.normal; if (n.getY(0) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } for (let k = 0; k < n.array.length; k++) n.array[k] = -n.array[k]; }
      const snowAmt = clamp(1 - (sMid - P.mouth) / 34, 0, 1) * 0.95 + (kind === 'hall' ? 0.05 : 0);
      chunk.floor = new THREE.Mesh(g, floorMat(kind === 'gate' ? 'tunnel' : kind, Math.round(snowAmt * 10) / 10));
      chunk.floor.receiveShadow = true;
    }
    // bubbles, cracks, fractures, strips inside the gap
    const len = chunk.s1 - chunk.s0;
    const nB = Math.round(len * (kind === 'tunnel' ? 58 : kind === 'chamber' ? 46 : 40));
    const bubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, nB);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const bands = [0.25 + rng() * 0.25, 0.45 + rng() * 0.25, 0.7 + rng() * 0.2];
    let bi = 0;
    for (let k = 0; k < nB * 3 && bi < nB; k++) {
      const s = chunk.s0 + rng() * len, u = rng();
      const ri = clamp(Math.round((s - s0) / ds), 0, NR - 1), R = rings[ri];
      const j = Math.floor(u * NA);
      const hgt = (R.outer[j][1] - R.fr.p[1]) / Math.max(1, R.prof.H);
      let acc = 0.12; for (const b of bands) acc += Math.exp(-((hgt - b) ** 2) / (2 * 0.035 ** 2));
      if (rng() > acc) continue;
      const f = 0.1 + rng() * 0.8;
      const o = R.outer[j], n = R.inner[j];
      ps.set(lerp(o[0], n[0], f), lerp(o[1], n[1], f), lerp(o[2], n[2], f));
      const r = 0.01 + 0.11 * Math.pow(rng(), 3.2);
      q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.4, rng() * 6.28, (rng() - 0.5) * 0.4));
      sc.set(r, r * (1.3 + rng() * 0.9), r);
      m4.compose(ps, q, sc); bubbles.setMatrixAt(bi++, m4);
    }
    bubbles.count = bi; bubbles.computeBoundingSphere();
    chunk.group.add(bubbles);
    const nC = Math.round(len * 0.55), nF = (rng() < (kind === 'tunnel' ? 0.75 : 0.45)) ? 1 + (rng() < 0.3 ? 1 : 0) : 0, nS = Math.round(len * 0.25);
    const cracks = new THREE.InstancedMesh(crackGeo, crackMat, nC), fracs = new THREE.InstancedMesh(crackGeo, fracMat, Math.max(1, nF)), strips = new THREE.InstancedMesh(stripGeo, stripMat, Math.max(1, nS));
    const placeInGap = (f, jRange) => {
      const s = chunk.s0 + rng() * len, ri = clamp(Math.round((s - s0) / ds), 0, NR - 1), R = rings[ri];
      const j = clamp(Math.floor(jRange[0] + rng() * (jRange[1] - jRange[0])), 0, NA);
      const o = R.outer[j], n = R.inner[j];
      const gap = Math.hypot(n[0] - o[0], n[1] - o[1], n[2] - o[2]);
      return { P: new THREE.Vector3(lerp(o[0], n[0], f), lerp(o[1], n[1], f), lerp(o[2], n[2], f)), N: new THREE.Vector3(...R.nrm[j]), T: new THREE.Vector3(...R.fr.t), gap };
    };
    const orient = (N, T, tilt) => {
      const z = N.clone(), x = T.clone().cross(z).normalize(), y = z.clone().cross(x).normalize();
      const base = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      return base.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * tilt, (rng() - 0.5) * tilt, rng() * 6.28)));
    };
    for (let k = 0; k < nC; k++) {
      const g = placeInGap(0.3 + rng() * 0.4, [NA * 0.04, NA * 0.96]);
      const size = Math.min(0.8 + rng() * 2.8, g.gap * 2.2);
      m4.compose(g.P, orient(g.N, g.T, 0.6), sc.set(size, size * (0.6 + rng() * 0.8), 1)); cracks.setMatrixAt(k, m4);
    }
    for (let k = 0; k < Math.max(1, nF); k++) {
      const g = placeInGap(0.62, [NA * 0.1, NA * 0.9]);
      const size = nF ? 5 + rng() * 5 : 0.0001;
      m4.compose(g.P, orient(g.N, g.T, 0.3), sc.set(size, size * 0.6, 1)); fracs.setMatrixAt(k, m4);
    }
    for (let k = 0; k < Math.max(1, nS); k++) {
      const g = placeInGap(0.85, [NA * 0.08, NA * 0.92]);
      const L = nS ? 1.2 + rng() * 3.5 : 0.0001;
      m4.compose(g.P, orient(g.N, g.T, 0.5), sc.set(L, 0.06 + rng() * 0.1, 0.06)); strips.setMatrixAt(k, m4);
    }
    for (const im of [cracks, fracs, strips]) { im.computeBoundingSphere(); chunk.group.add(im); }
    chunk.group.add(chunk.near, chunk.far, chunk.inner, chunk.floor);
    // bounding sphere for distance tests
    gOuter.computeBoundingSphere(); chunk.center = gOuter.boundingSphere.center.clone(); chunk.radius = gOuter.boundingSphere.radius;
    CAVE.chunks.push(chunk); CAVE.all.add(chunk.group);
  }
  // ---- glow pockets (embedded cyan lights drive the 4 pooled point lights)
  for (let s = P.mouth + 14; s < P.wall - 6; s += 13) {
    const fr = caveFrame(s), prof = TL.caveProfile(s); const side = (Math.round(s / 13) % 2) ? 1 : -1;
    const a = side > 0 ? 0.25 : Math.PI - 0.25; const w = profileWorld(s, a, fr, prof);
    const d = 1.1;
    CAVE.pockets.push({ s, pos: new THREE.Vector3(w.P[0] + w.N[0] * d, w.P[1] + w.N[1] * d, w.P[2] + w.N[2] * d), color: new THREE.Color(sectionKind(s) === 'tunnel' ? 0x4fd0ff : 0x3fb8ff), power: sectionKind(s) === 'tunnel' ? 9 : 6 });
  }
  scene.add(CAVE.all);
}
/** Flip triangle winding so that the surface's front faces point toward the cave axis. */
function orientInward(g, rings, c0) {
  const p = g.attributes.position, n = g.attributes.normal;
  const R = rings[c0], j = Math.floor(CAVE_NA_HALF(R));
  const v = new THREE.Vector3(p.getX(j), p.getY(j), p.getZ(j));
  const axis = new THREE.Vector3(R.fr.p[0] + R.fr.u[0] * R.prof.Yc, R.fr.p[1] + R.fr.u[1] * R.prof.Yc, R.fr.p[2] + R.fr.u[2] * R.prof.Yc);
  const toAxis = axis.sub(v).normalize();
  const nn = new THREE.Vector3(n.getX(j), n.getY(j), n.getZ(j));
  if (nn.dot(toAxis) < 0) {
    const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
    g.index.needsUpdate = true; for (let k = 0; k < n.array.length; k++) n.array[k] = -n.array[k]; n.needsUpdate = true;
  }
}
function CAVE_NA_HALF(R) { return R.outer.length / 2; }

/** Per-frame: crossfade near/far shells, cull chunks far from the camera. */
function updateCaveVisibility(camPos, active) {
  CAVE.all.visible = active;
  if (!active) return;
  for (const c of CAVE.chunks) {
    const d = camPos.distanceTo(c.center);
    const dMin = Math.max(0, d - c.radius), dMax = d + c.radius;
    c.group.visible = dMin < 150;
    c.near.visible = dMin < G.uFadeB.value + 1;
    c.far.visible = dMax > G.uFadeA.value - 1;
    // tiny gap-content is not worth drawing far away
    for (const ch of c.group.children) if (ch.isInstancedMesh) ch.visible = dMin < 60;
  }
}
