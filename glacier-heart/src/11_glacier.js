// GLACIER + TERRAIN: valley heightfield with crevasses, ice cliff with the cave mouth, glacier body, terminus
// cliff over the lake, far mountains, rim forest, rocks and debris.

const WORLD = { ext: new THREE.Group(), lakeGroup: new THREE.Group(), glacierGroup: new THREE.Group() };
WORLD.ext.name = 'exterior';
WORLD.ext.add(WORLD.lakeGroup, WORLD.glacierGroup);
const LAKE_C = { x: 0, z: -1350 }, LAKE_R = 1250;

// ---- track lookup by z for the open sections
const _zTable = [];
(function () { for (let s = -40; s <= TL.TRACK.sMax; s += 1) { const p = TL.TRACK.point(s); _zTable.push(p); } })();
function trackAtZ(z) {
  // the track is monotone in z: binary search (z decreases along s)
  let lo = 0, hi = _zTable.length - 1;
  if (z >= _zTable[0][2]) return _zTable[0]; if (z <= _zTable[hi][2]) return _zTable[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (_zTable[m][2] > z) lo = m; else hi = m; }
  const a = _zTable[lo], b = _zTable[hi], t = (z - a[2]) / (b[2] - a[2]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z];
}

/** Analytic terrain height (also used for camera/ground clamps and prop placement). */
let _mouthPlane = null;
function terrainHeight(x, z) {
  const mtn = mountainHeight(x, z);
  if (!_mouthPlane) { const s = TL.PLACES.mouth, p = TL.TRACK.point(s), t = TL.TRACK.tangent(s); _mouthPlane = { p, t }; }
  // behind the ice cliff (inside the glacier, where the cave runs) the valley ground is sunk out of the way
  const behind = (x - _mouthPlane.p[0]) * _mouthPlane.t[0] + (z - _mouthPlane.p[2]) * _mouthPlane.t[2] > 3.0;   // the ground runs on under the cave floor's first metres, so no gap shows at the threshold
  if (z > -100 && behind) return Math.max(_mouthPlane.p[1] - 40, mtn);
  if (z > -100) {
    // valley glacier approach
    const tp = trackAtZ(Math.min(z, 60)), dx = x - tp[0];
    const base = tp[1] - 0.04 + Math.max(0, z - 60) * 0.02;
    const corr = smoothstep(7, 26, Math.abs(dx));
    const n = TL.fbm2(x / 46, z / 46, 3) * 2.6 + TL.fbm2(x / 11, z / 11, 4) * 0.45;
    const moraine = 16 * smoothstep(95, 170, Math.abs(dx)) + 26 * smoothstep(230, 420, Math.abs(dx));
    let h = base + corr * (n + moraine) + (1 - corr) * TL.fbm2(x / 13, z / 13, 6) * 0.06;
    h -= crevasseDepth(x, z, dx);
    return Math.max(h, mtn);
  }
  if (z > -735) {
    // glacier body (behind the cliff line) above the cave
    const h = 80 + TL.fbm2(x / 60, z / 60, 8) * 5 + Math.max(0, Math.abs(x) - 260) * 0.25 + smoothstep(-110, -200, z) * 6;
    return Math.max(h, mtn);
  }
  // lake basin
  const r = Math.hypot((x - LAKE_C.x) / 1.15, z - LAKE_C.z);
  const shore = smoothstep(LAKE_R - 60, LAKE_R + 160, r);
  return Math.max(-6 + shore * 30 + TL.fbm2(x / 80, z / 80, 9) * 4 * shore, mtn);
}
function mountainHeight(x, z) {
  // ridged mountains around everything, rising with distance from the travel corridor
  const r1 = Math.hypot((x - LAKE_C.x) / 1.15, z - LAKE_C.z) - LAKE_R - 250;
  const rv = Math.abs(x) - 380;
  const d = Math.min(Math.max(r1, -1), z > -735 ? Math.max(rv, -1) : Math.max(r1, -1));
  if (d <= 0) return -999;
  let ridge = 0, a = 1, f = 1 / 700;
  for (let i = 0; i < 5; i++) { ridge += a * (1 - Math.abs(TL.noise2(x * f, z * f, 50 + i))); a *= 0.5; f *= 2.1; }
  return smoothstep(0, 900, d) * (120 + 260 * ridge * ridge) + d * 0.04 - 10;
}
let _caustImg = null;
function crevasseDepth(x, z, dx) {
  const adx = Math.abs(dx);
  const zone = smoothstep(22, 32, adx) * (1 - smoothstep(85, 110, adx)) * smoothstep(-70, -50, z) * (1 - smoothstep(110, 150, z));
  if (zone <= 0 || !_caustImg) return 0;
  // Worley cell edges (stretched so the crevasses run across the glacier flow)
  const w = sampleImg(_caustImg, x / 150 + 0.31, z / 55 + 0.17, 0);
  const c = smoothstep(0.6, 0.74, w);
  return c * zone * 5.0;
}
function groundHeightAt(x, z) {
  const s = TL.TRACK.nearestS(x, 0, z, Math.max(0, -z), 60);
  const p = TL.TRACK.point(s);
  if (Math.hypot(p[0] - x, p[2] - z) < 4) return p[1];
  return Math.max(terrainHeight(x, z), z < -735 ? 0 : -999);
}

function heightfield(x0, x1, z0, z1, step, hfn, colorFn) {
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv, col = colorFn ? new Float32Array(p.count * 3) : null;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); p.setY(i, hfn(x, z)); uv.setXY(i, x, -z);
    if (col) { const c = colorFn(x, z); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
  }
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Instances every mesh of a GLB at the given transforms (one InstancedMesh per sub-mesh). */
function instanceModel(name, list, { tint = null, snow = null, castShadow = false, alphaTest = 0.5, parent = WORLD.ext } = {}) {
  const src = GLB.get(name); src.updateMatrixWorld(true);
  const out = [];
  src.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    let mat = o.material.clone();
    if (mat.transparent || mat.alphaTest > 0 || mat.alphaMap) { mat.transparent = false; mat.alphaTest = alphaTest; mat.depthWrite = true; mat.side = THREE.DoubleSide; }
    if (mat.transmission) mat.transmission = 0;
    if (tint) mat.color.multiply(tint);
    if (snow) patchMaterial(mat, { snow, key: name + 'snow' });
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.name = name; im.computeBoundingSphere(); im.castShadow = castShadow; im.receiveShadow = true;
    parent.add(im); out.push(im);
  });
  return out;
}
function trs(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
}

/** Vertical cliff face with an arch hole. frame: origin, right, normal (facing the viewer). */
function cliffWithArch({ origin, right, normal, u0, u1, v0, v1, step, archW, archH, archYc, amp, curve, seed, mat }) {
  const nu = Math.round((u1 - u0) / step), nv = Math.round((v1 - v0) / step);
  const pos = [], uv = [], idx = [], keep = [];
  const inArch = (u, v) => {
    if (v < -0.5 || Math.abs(u) > archW + 0.2) return false;
    if (v <= archYc) return true;
    const e = (u / (archW + 0.2)) ** 2 + ((v - archYc) / (archH - archYc + 0.2)) ** 2; return e < 1;
  };
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv;
    const archD = Math.max(0, Math.hypot(u / (archW + 1), Math.max(0, v - archYc) / (archH - archYc + 1)) - 1);
    const nearArch = smoothstep(0.0, 0.6, archD) * (v > -0.5 || Math.abs(u) > archW + 2 ? 1 : 1);
    const d = (TL.fbm2(u / 5, v / 22, seed) * 2.2 + TL.fbm2(u / 1.6, v / 3.5, seed + 3) * 0.45) * amp * nearArch + curve * u * u;
    pos.push(origin.x + right.x * u - normal.x * d, origin.y + v, origin.z + right.z * u - normal.z * d);
    uv.push(u / 3, v / 3); keep.push(!inArch(u, v));
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    if (keep[a] && keep[b] && keep[c] && keep[d]) idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // front faces toward the viewer
  const n = g.attributes.normal; let sum = 0; for (let k = 0; k < n.count; k += 97) sum += n.getX(k) * normal.x + n.getZ(k) * normal.z;
  if (sum < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false;
  return m;
}

function buildGlacier() {
  _caustImg = IMG.get(NOISE.caust);
  const P = TL.PLACES;
  // ---------------- materials
  const snowMat = pbr('snow_02', { repeat: [0.25, 0.25], env: 0.8, normalScale: 0.45 });
  snowMat.vertexColors = true; snowMat.color.setRGB(0.96, 0.98, 1.0);
  patchMaterial(snowMat, { sparkle: 0.9, antiTile: true, tintFbm: { color: 0xb8cfee, amount: 0.35 }, key: 'snowGround' });
  const farMat = pbr('dark_rock', { repeat: [1 / 26, 1 / 26], tint: ROCK_TINT.clone().multiplyScalar(0.9) });
  const aerial = tex(phPaths('snow_field_aerial').diff, { srgb: true });
  patchMaterial(farMat, { snow: { amount: 1.0, th: 0.62, scale: 1 / 22 }, uniforms: { gSnowDiff: { value: aerial } }, key: 'farTerrain' });
  WORLD.mats = { snowMat, farMat };

  // ---------------- near valley terrain (1.5 m grid) with crevasses (vertex colour → blue ice)
  // starts one row in front of z = -100: that row is the glacier body (80 m), and the step up to it from the sunk ground
  // behind the cliff made a vertical wall straight across the cave tube
  const nearG = heightfield(-260, 260, -98.5, 170, 1.5, terrainHeight, (x, z) => {
    const tp = trackAtZ(Math.min(z, 60)); const cd = crevasseDepth(x, z, x - tp[0]);
    const k = smoothstep(0.3, 4.5, cd);
    return [lerp(1, 0.16, k), lerp(1, 0.42, k), lerp(1, 0.85, k)];
  });
  const near = new THREE.Mesh(nearG, snowMat); near.name = 'nearSnow'; near.receiveShadow = true; WORLD.glacierGroup.add(near);
  // ---------------- far terrain (25 m grid), slightly lowered under the near patch
  const farG = heightfield(-3600, 3600, -4400, 2600, 25, (x, z) => {
    let h = terrainHeight(x, z);
    if (x > -250 && x < 250 && z > -90 && z < 165) h -= 1.5;
    return h;
  });
  {
    // The 25 m grid cannot follow the cliff line: between its rows at z = -75 (approach ground) and z = -100 (glacier
    // body, 80 m) it made a slope that stood in front of the ice cliff, buried the arch and cut through the tube. Drop
    // every far triangle lying wholly on the near patch within the cliff's span; the near patch and the cliff cover it.
    const pm = TL.TRACK.point(P.mouth), rm = TL.TRACK.rightV(P.mouth), pa = farG.attributes.position, ix = farG.index.array, keep = [];
    const under = (k) => { const x = pa.getX(k), z = pa.getZ(k); return x > -250.01 && x < 250.01 && z > -100.01 && z < 165 && Math.abs((x - pm[0]) * rm[0] + (z - pm[2]) * rm[2]) < 185; };
    for (let k = 0; k < ix.length; k += 3) if (!(under(ix[k]) && under(ix[k + 1]) && under(ix[k + 2]))) keep.push(ix[k], ix[k + 1], ix[k + 2]);
    farG.setIndex(keep);
  }
  const far = new THREE.Mesh(farG, farMat); far.name = 'farTerrain'; far.receiveShadow = true; WORLD.ext.add(far);

  // ---------------- ice cliff with the cave mouth (16 m arch, 9 m high)
  const sM = P.mouth, pM = TL.TRACK.point(sM), tM = TL.TRACK.tangent(sM), rM = TL.TRACK.rightV(sM);
  const profM = TL.caveProfile(sM + 0.01);
  // the lake terminus is seen from far away at night and carries a strong glow; the mouth cliff is seen from a few
  // metres in moonlight and the lantern, so it gets a much lower glow and reflection
  const makeCliffMat = (emI, env, color, key) => {
    const m = new THREE.MeshStandardMaterial({
      map: tex(k3Paths('ice_001').diff, { srgb: true, repeat: [1, 1] }), color: new THREE.Color(color),
      normalMap: tex(k3Paths('ice_001').nor), roughnessMap: iceAuxClone('ice_001', [1, 1]), roughness: 0.7,
      emissive: new THREE.Color(0x2f86d0), emissiveIntensity: emI, envMapIntensity: env,
    });
    patchMaterial(m, { snow: { amount: 1, th: 0.55, scale: 0.25 }, sparkle: 0.5, antiTile: true, emissiveFbm: { scale: 0.03, amount: 0.7 }, key });
    return m;
  };
  const cliffMat = makeCliffMat(2.2, 2.4, 0xa8d4ff, 'cliff');
  const mouthCliffMat = makeCliffMat(0.28, 0.9, 0x7fb4e6, 'cliffMouth');
  const origin = new THREE.Vector3(pM[0], pM[1], pM[2]);
  const cliff = cliffWithArch({ origin, right: new THREE.Vector3(rM[0], 0, rM[2]), normal: new THREE.Vector3(-tM[0], 0, -tM[2]).normalize(), u0: -190, u1: 190, v0: -4, v1: 50, step: 1.0,
    archW: profM.W, archH: profM.H, archYc: profM.Yc, amp: 1.3, curve: 0.0016, seed: 31, mat: mouthCliffMat });
  cliff.name = 'cliff'; WORLD.glacierGroup.add(cliff);
  // framing rock (tinted mountainside sections) left and right of the arch, boulders at the foot
  const fr = [];
  const place = (u, v, back, ry, s) => { const x = pM[0] + rM[0] * u - tM[0] * back, z = pM[2] + rM[2] * u - tM[2] * back; return trs(x, pM[1] + v, z, ry, s); };
  const yawM = Math.atan2(-tM[0], -tM[2]);
  fr.push(place(-profM.W - 5.5, -1.5, -1.0, yawM + 0.15, 1.05), place(profM.W + 5.0, -1.8, -1.2, yawM - 0.2 + Math.PI, 1.1), place(-profM.W - 13, -2, 0.5, yawM + 0.5, 1.3), place(profM.W + 14, -2, 0.8, yawM - 0.6, 1.25));
  instanceModel('mountainside', fr, { tint: ROCK_TINT, snow: { amount: 1, th: 0.6, scale: 0.25 }, parent: WORLD.glacierGroup });
  const bould = [];
  const rng = TL.mulberry32(TL.SEED ^ 0x61A);
  for (let i = 0; i < 16; i++) { const side = i % 2 ? 1 : -1; const u = side * (profM.W + 2 + rng() * 26), back = 2 + rng() * 14; bould.push(place(u, terrainHeight(pM[0] + rM[0] * u - tM[0] * back, pM[2] + rM[2] * u - tM[2] * back) - pM[1] - 0.2, back, rng() * 6.3, 1.2 + rng() * 2.4)); }
  instanceModel('boulder_01', bould, { tint: ROCK_TINT, snow: { amount: 1, th: 0.45, scale: 0.25 }, castShadow: true, parent: WORLD.glacierGroup });
  WORLD.mouth = { p: pM, t: tM, r: rM, prof: profM };

  // ---------------- seracs / rock outcrops on the glacier and moraine
  const rf1 = [], rf2 = [], boul = [];
  for (let i = 0; i < 26; i++) {
    const side = rng() < 0.5 ? -1 : 1, z = -70 + rng() * 210, tp = trackAtZ(Math.min(z, 60));
    const x = tp[0] + side * (35 + rng() * 150);
    const y = terrainHeight(x, z) - 0.6;
    (i % 3 === 0 ? rf1 : i % 3 === 1 ? rf2 : boul).push(trs(x, y, z, rng() * 6.28, 1.2 + rng() * 2.6));
  }
  instanceModel('rock_face_01', rf1, { tint: ROCK_TINT, snow: { amount: 1, th: 0.5, scale: 0.25 }, parent: WORLD.glacierGroup });
  instanceModel('rock_face_02', rf2, { tint: ROCK_TINT, snow: { amount: 1, th: 0.5, scale: 0.25 }, parent: WORLD.glacierGroup });
  instanceModel('boulder_01', boul, { tint: ROCK_TINT, snow: { amount: 1, th: 0.45, scale: 0.25 }, parent: WORLD.glacierGroup });
  // ---------------- rim forest on the lateral moraines (≥ 100 m from the track)
  const firM = [], fir = [], pine = [], dead = [], stump = [], logs = [], branches = [];
  const treeSpot = (minD, maxD) => {
    for (let k = 0; k < 20; k++) {
      const side = rng() < 0.5 ? -1 : 1, z = -82 + rng() * 240, tp = trackAtZ(Math.min(z, 60));
      const x = tp[0] + side * (minD + rng() * (maxD - minD));
      if (Math.abs(x - tp[0]) >= 100) return [x, terrainHeight(x, z), z];
    }
    return [150, terrainHeight(150, 0), 0];
  };
  for (let i = 0; i < 26; i++) { const [x, y, z] = treeSpot(112, 260); firM.push(trs(x, y - 0.3, z, rng() * 6.28, 1.0 + rng() * 0.4)); }
  for (let i = 0; i < 34; i++) { const [x, y, z] = treeSpot(102, 230); fir.push(trs(x, y - 0.1, z, rng() * 6.28, 3 + rng())); }
  for (let i = 0; i < 26; i++) { const [x, y, z] = treeSpot(102, 230); pine.push(trs(x, y - 0.1, z, rng() * 6.28, 3.5 + rng())); }
  for (let i = 0; i < 10; i++) { const [x, y, z] = treeSpot(100, 200); dead.push(trs(x, y - 0.1, z, rng() * 6.28, 2.2 + rng() * 1.5)); }
  for (let i = 0; i < 8; i++) { const [x, y, z] = treeSpot(100, 200); stump.push(trs(x, y, z, rng() * 6.28, 1.5 + rng())); }
  for (let i = 0; i < 8; i++) { const [x, y, z] = treeSpot(100, 200); logs.push(trs(x, y + 0.1, z, rng() * 6.28, 1.3 + rng())); }
  for (let i = 0; i < 10; i++) { const [x, y, z] = treeSpot(100, 200); branches.push(trs(x, y, z, rng() * 6.28, 2 + rng() * 2)); }
  const treeSnow = { amount: 1, th: 0.25, scale: 0.6 };
  instanceModel('fir_sapling_medium', firM, { snow: treeSnow, parent: WORLD.glacierGroup });
  instanceModel('fir_sapling', fir, { snow: treeSnow, parent: WORLD.glacierGroup });
  instanceModel('pine_sapling_small', pine, { snow: treeSnow, parent: WORLD.glacierGroup });
  instanceModel('dead_quiver_trunk', dead, { snow: treeSnow, parent: WORLD.glacierGroup });
  instanceModel('tree_stump_01', stump, { snow: treeSnow, parent: WORLD.glacierGroup });
  instanceModel(rng() < 0.5 ? 'dead_tree_trunk' : 'dead_tree_trunk_02', logs, { snow: treeSnow, parent: WORLD.glacierGroup });
  instanceModel('dry_branches_medium_01', branches, { snow: treeSnow, parent: WORLD.glacierGroup });
  // ---------------- small debris near (but clear of) the track
  const deb1 = [], deb2 = [], deb3 = [], deb4 = [];
  for (let i = 0; i < 60; i++) {
    const side = rng() < 0.5 ? -1 : 1, z = -78 + rng() * 150, tp = trackAtZ(Math.min(z, 60));
    const x = tp[0] + side * (6 + rng() * 40); const y = terrainHeight(x, z);
    const arr = [deb1, deb2, deb3, deb4][i % 4];
    const sc = (i % 4) >= 2 ? 0.9 + rng() * 1.2 : 3 + rng() * 4;
    arr.push(trs(x, y - 0.05, z, rng() * 6.28, sc));
  }
  instanceModel('rock_07', deb1, { tint: ROCK_TINT, snow: { amount: 1, th: 0.5, scale: 0.25 }, parent: WORLD.glacierGroup });
  instanceModel('rock_09', deb2, { tint: ROCK_TINT, snow: { amount: 1, th: 0.5, scale: 0.25 }, parent: WORLD.glacierGroup });
  instanceModel('namaqualand_rocks_01', deb3, { tint: ROCK_TINT, snow: { amount: 1, th: 0.5, scale: 0.25 }, parent: WORLD.glacierGroup });
  instanceModel('namaqualand_stones_01', deb4, { tint: ROCK_TINT, snow: { amount: 1, th: 0.5, scale: 0.25 }, parent: WORLD.glacierGroup });

  // ---------------- terminus cliff over the lake with the exit hole at the ice wall
  const sW = P.wall, pW = TL.TRACK.point(sW), tW = TL.TRACK.tangent(sW), rW = TL.TRACK.rightV(sW);
  const profW = TL.caveProfile(sW - 0.3);
  const term = cliffWithArch({ origin: new THREE.Vector3(pW[0], pW[1], pW[2]), right: new THREE.Vector3(rW[0], 0, rW[2]), normal: new THREE.Vector3(tW[0], 0, tW[2]).normalize(),
    u0: -520, u1: 520, v0: -pW[1] - 3, v1: 76, step: 2.0, archW: profW.W, archH: profW.H, archYc: profW.Yc, amp: 2.2, curve: -0.0007, seed: 47, mat: cliffMat });
  WORLD.lakeGroup.add(term);
  // fine collar around the exit hole (the 2 m terminus grid is too coarse right at the arch)
  const collar = cliffWithArch({ origin: new THREE.Vector3(pW[0] + tW[0] * 0.05, pW[1], pW[2] + tW[2] * 0.05), right: new THREE.Vector3(rW[0], 0, rW[2]), normal: new THREE.Vector3(tW[0], 0, tW[2]).normalize(),
    u0: -12, u1: 12, v0: -2, v1: 10, step: 0.35, archW: profW.W, archH: profW.H, archYc: profW.Yc, amp: 0.4, curve: 0, seed: 48, mat: cliffMat });
  WORLD.lakeGroup.add(collar);
  WORLD.wallFrame = { p: pW, t: tW, r: rW, prof: profW };
  // ramp from the exit down onto the lake (snow + ice)
  {
    const pts = [], uvs = [], idx = []; const NW = 16; let row = 0;
    for (let s = sW - 0.5; s <= P.rampFoot + 12; s += 1, row++) {
      const p = TL.TRACK.point(s), r = TL.TRACK.rightV(s);
      for (let j = 0; j <= NW; j++) {
        const u = -9 + 18 * j / NW; const fall = Math.max(0, Math.abs(u) - 3.5);
        const y = Math.max(-0.4, p[1] - fall * fall * 0.06 + TL.fbm2(s / 4, u / 4, 61) * 0.12 * smoothstep(1, 4, Math.abs(u)));
        pts.push(p[0] + r[0] * u, y - 0.02, p[2] + r[2] * u); uvs.push(u / 4, s / 4);
      }
    }
    for (let i = 0; i < row - 1; i++) for (let j = 0; j < NW; j++) { const a = i * (NW + 1) + j, b = a + 1, c = a + NW + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
    const rampMat = pbr('snow_01', { repeat: [1, 1] }); patchMaterial(rampMat, { sparkle: 0.6, key: 'ramp' });
    const ramp = new THREE.Mesh(g, rampMat); ramp.receiveShadow = true; WORLD.lakeGroup.add(ramp);
  }
  scene.add(WORLD.ext);
}
