// CHAMBER + ICICLES + ICE WALL: six icicle chandeliers, ≥ 30 crystal clusters, the falling icicles F1/F2,
// fringe icicles along the cave and at the mouth arch, and the thin ice wall that shatters at 44.6 s.

const CHAMBER = { pockets: [], falls: [], group: new THREE.Group() };

/** Ceiling point above a world position (projected onto the track frame). */
function ceilingAt(s, lateral) {
  const fr = caveFrame(s), prof = TL.caveProfile(s);
  const x = clamp(lateral, -prof.W * 0.97, prof.W * 0.97);
  const y = prof.Yc + (prof.H - prof.Yc) * Math.sqrt(Math.max(0, 1 - (x / prof.W) ** 2));
  const d = wallDisp([fr.p[0] + fr.r[0] * x, fr.p[1] + y, fr.p[2] + fr.r[2] * x], s, Math.acos(clamp(x / prof.W, -1, 1)), 0);
  const yy = y + d * 0.9;
  return new THREE.Vector3(fr.p[0] + fr.r[0] * x + fr.u[0] * yy, fr.p[1] + fr.r[1] * x + fr.u[1] * yy, fr.p[2] + fr.r[2] * x + fr.u[2] * yy);
}
function icicleGeometry() {
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; const r = Math.pow(1 - t, 1.25) * (1 + 0.12 * Math.sin(t * 31)) + 0.004; pts.push(new THREE.Vector2(r, -t)); }
  pts.push(new THREE.Vector2(0, -1.0));
  const g = new THREE.LatheGeometry(pts, 10);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6, uv.getY(i) * 2);
  return g;
}
function icicleMaterial(transmissive) {
  const p = k3Paths('ice_002');
  if (!transmissive) {
    return new THREE.MeshStandardMaterial({ map: tex(p.diff, { srgb: true }), color: 0xbfe2ff, normalMap: tex(p.nor), roughness: 0.15, metalness: 0, emissive: 0x2a6ab0, emissiveIntensity: 0.35, envMapIntensity: 1.6 });
  }
  return new THREE.MeshPhysicalMaterial({ color: 0xf0fbff, transmission: 1, thickness: 0.25, ior: 1.31, roughness: 0.06, attenuationColor: new THREE.Color(0x7fdcff), attenuationDistance: 0.6,
    normalMap: tex(p.nor, { repeat: [1, 1] }), normalScale: new THREE.Vector2(0.4, 0.4), emissive: new THREE.Color(0x3aa8ff), emissiveIntensity: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 });
}
function crystalGeometry() {
  const body = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false); body.translate(0, 0.5, 0);
  const tip = new THREE.ConeGeometry(1, 0.55, 6, 1, false); tip.translate(0, 1.275, 0);
  const g = BGU.mergeGeometries([body.toNonIndexed(), tip.toNonIndexed()]);
  g.computeVertexNormals();
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.8);
  return g;
}

function buildChamber() {
  const P = TL.PLACES, rng = TL.mulberry32(TL.SEED ^ 0xC4A3);
  const G2 = CHAMBER.group; scene.add(G2);
  const icGeo = icicleGeometry();
  const icMatT = icicleMaterial(true), icMatS = icicleMaterial(false);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  // ---------------- six chandeliers: one large central, five on a 7 m ring
  const c = P.chamberCenter, cp = TL.TRACK.point(c), ct = TL.TRACK.tangent(c), cr = TL.TRACK.rightV(c);
  const centres = [[0, 0, 1.0]];
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.3; centres.push([Math.cos(a) * 7, Math.sin(a) * 7, 0.7]); }
  const chList = [];
  for (const [lat, along, scale] of centres) {
    const s = c + along; const top = ceilingAt(s, lat); top.y -= 0.25;
    chList.push({ top, scale, lat, s });
  }
  CHAMBER.chandeliers = chList;
  const total = chList.reduce((n, ch) => n + Math.round(60 + 60 * (ch.scale - 0.7) / 0.3), 0);
  const ims = new THREE.InstancedMesh(icGeo, icMatT, total);
  let ii = 0;
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fe8ff, emissiveIntensity: 6, roughness: 0.2, map: tex(k3Paths('ice_002').diff, { srgb: true }) });
  const crGeo = crystalGeometry();
  chList.forEach((ch, ci) => {
    const n = Math.round(60 + 60 * (ch.scale - 0.7) / 0.3);
    const rings = 4;
    for (let k = 0; k < n; k++) {
      const ring = k % rings, rr = (0.25 + ring * 0.45) * ch.scale * (0.85 + rng() * 0.3);
      const a = rng() * Math.PI * 2;
      const L = (3.5 - ring * 0.75) * ch.scale * (0.55 + rng() * 0.45) + 0.4;
      const rad = (0.05 + 0.07 * rng()) * (1 - ring * 0.15) * ch.scale + 0.02;
      ps.set(ch.top.x + Math.cos(a) * rr, ch.top.y - ring * 0.18 - rng() * 0.2, ch.top.z + Math.sin(a) * rr);
      q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.12, rng() * 6.28, (rng() - 0.5) * 0.12));
      m4.compose(ps, q, sc.set(rad, L, rad)); ims.setMatrixAt(ii++, m4);
    }
    // bright core: a small crystal cluster + glow + a pooled light (cyan / violet alternate)
    const core = new THREE.InstancedMesh(crGeo, coreMat, 6);
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28; m4.compose(new THREE.Vector3(ch.top.x + Math.cos(a) * 0.12, ch.top.y - 0.35, ch.top.z + Math.sin(a) * 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI + (rng() - 0.5) * 0.8, 0, (rng() - 0.5) * 0.8)), sc.set(0.05 * ch.scale, 0.5 * ch.scale, 0.05 * ch.scale)); core.setMatrixAt(k, m4); }
    G2.add(core);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(SPR.glow, { clampWrap: true }), color: new THREE.Color(ci % 2 ? 0x9a7cff : 0x6fe3ff).multiplyScalar(1.6), blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, transparent: true, fog: false }));
    glow.position.set(ch.top.x, ch.top.y - 0.6, ch.top.z); glow.scale.setScalar(3.2 * ch.scale); G2.add(glow);
    const floorY = TL.TRACK.point(ch.s)[1];
    CHAMBER.pockets.push({ pos: new THREE.Vector3(ch.top.x, lerp(ch.top.y, floorY, 0.45), ch.top.z), color: new THREE.Color(ci === 0 ? 0x6fe3ff : ci % 2 ? 0x8a6cff : 0x4fd0ff), power: ci === 0 ? 30 : 18, range: 24, bias: 6 });
  });
  ims.count = ii; ims.computeBoundingSphere(); G2.add(ims);
  G.uChandeliers.value = chList.map((ch) => ch.top);
  // ---------------- ≥ 30 crystal clusters on walls and floor (transmissive prisms with emissive cores)
  const crMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, transmission: 1, thickness: 0.35, ior: 1.45, roughness: 0.05, attenuationColor: new THREE.Color(0x8fdfff), attenuationDistance: 0.5,
    normalMap: tex(k3Paths('ice_002').nor), normalScale: new THREE.Vector2(0.25, 0.25), flatShading: true, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0x1a4a80, emissiveIntensity: 0.25 });
  const crCore = [new THREE.MeshStandardMaterial({ color: 0x9fefff, emissive: 0x4fd0ff, emissiveIntensity: 4.5, roughness: 0.3, map: tex(k3Paths('ice_002').diff, { srgb: true }) }),
    new THREE.MeshStandardMaterial({ color: 0xd0b0ff, emissive: 0x9a5cff, emissiveIntensity: 4.0, roughness: 0.3, map: tex(k3Paths('ice_002').diff, { srgb: true }) })];
  const NCL = 40, perCl = 5;
  const outer = new THREE.InstancedMesh(crGeo, crMat, NCL * perCl);
  const inners = [new THREE.InstancedMesh(crGeo, crCore[0], NCL * perCl), new THREE.InstancedMesh(crGeo, crCore[1], NCL * perCl)];
  let oi = 0; const ni = [0, 0];
  for (let k = 0; k < NCL; k++) {
    const s = P.tunnelEnd + 8 + rng() * (P.exitPortal - P.tunnelEnd - 16);
    const prof = TL.caveProfile(s), fr = caveFrame(s);
    const side = rng() < 0.5 ? -1 : 1;
    const onWall = rng() < 0.55;
    let base, nrm;
    if (onWall) {
      const a = side > 0 ? rng() * 0.9 : Math.PI - rng() * 0.9;
      const w = profileWorld(s, a, fr, prof); const d = wallDisp(w.P, s, a, 0) - 0.15;
      base = new THREE.Vector3(w.P[0] + w.N[0] * d, w.P[1] + w.N[1] * d, w.P[2] + w.N[2] * d); nrm = new THREE.Vector3(-w.N[0], -w.N[1], -w.N[2]);
    } else {
      const lat = side * (prof.floorHW * (0.45 + rng() * 0.45)); if (Math.abs(lat) < 2.8) continue;
      const fh = TL.floorHeightAt(prof, lat);
      base = new THREE.Vector3(fr.p[0] + fr.r[0] * lat + fr.u[0] * fh, fr.p[1] + fr.r[1] * lat + fr.u[1] * fh, fr.p[2] + fr.r[2] * lat + fr.u[2] * fh); nrm = new THREE.Vector3(...fr.u);
    }
    const scl = 0.6 + rng() * 1.1, ci = k % 2;
    for (let j = 0; j < perCl; j++) {
      const dir = nrm.clone().add(new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(1.1)).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const r = (0.06 + rng() * 0.09) * scl, h = (0.35 + rng() * 0.9) * scl;
      const off = new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5).multiplyScalar(0.3 * scl);
      ps.copy(base).add(off).addScaledVector(dir, -0.05);
      m4.compose(ps, q, sc.set(r, h, r)); outer.setMatrixAt(oi++, m4);
      m4.compose(ps.clone().addScaledVector(dir, 0.04), q, sc.set(r * 0.4, h * 0.75, r * 0.4)); inners[ci].setMatrixAt(ni[ci]++, m4);
    }
    if (k % 4 === 0) CHAMBER.pockets.push({ pos: base.clone().addScaledVector(nrm, 0.6), color: new THREE.Color(ci ? 0x9a5cff : 0x4fd0ff), power: 5, range: 9, bias: 0 });
  }
  outer.count = oi; inners[0].count = ni[0]; inners[1].count = ni[1];
  for (const im of [outer, ...inners]) { im.computeBoundingSphere(); G2.add(im); }
  CHAMBER.crystalCount = NCL;

  // ---------------- fringe icicles along the cave ceiling (interior: transmissive) and at the mouth arch (exterior)
  const fringeIn = [], fringeOut = [];
  for (let s = P.mouth + 1; s < P.wall - 2; s += 0.6) {
    const kind = sectionKind(s);
    const density = kind === 'hall' ? (s < P.mouth + 18 ? 1.0 : 0.25) : kind === 'tunnel' ? 0.35 : kind === 'chamber' ? 0.3 : 0.5;
    const cluster = 0.5 + 0.5 * Math.sin(s * 0.23) * Math.sin(s * 0.071 + 1.3);
    if (rng() > density * cluster + 0.05) continue;
    const prof = TL.caveProfile(s); const n = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const lat = (rng() - 0.5) * prof.W * 1.2; const top = ceilingAt(s + rng() * 0.5, lat);
      const L = (kind === 'tunnel' ? 0.25 + rng() * 0.8 : 0.3 + rng() * 1.4) * (s < P.mouth + 18 ? 1.3 : 1);
      // keep clear of the sled + camera corridor
      const clearH = top.y - TL.TRACK.point(s)[1]; if (clearH - L < 3.4) continue;
      fringeIn.push(new THREE.Matrix4().compose(top.add(new THREE.Vector3(0, 0.08, 0)), new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.1, rng() * 6, (rng() - 0.5) * 0.1)), new THREE.Vector3(0.025 + rng() * 0.05, L, 0.025 + rng() * 0.05)));
    }
  }
  {
    const im = new THREE.InstancedMesh(icGeo, icMatT, fringeIn.length); fringeIn.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere();
    CAVE.all.add(im); CHAMBER.fringeIn = im;
  }
  // mouth arch fringe (hangs from the cliff above the arch: opaque ice so exterior shots skip the transmission pass)
  {
    const M = WORLD.mouth, prof = M.prof;
    for (let k = 0; k < 140; k++) {
      const u = (rng() * 2 - 1) * (prof.W + 3);
      let v; if (Math.abs(u) < prof.W) v = prof.Yc + (prof.H - prof.Yc) * Math.sqrt(1 - (u / prof.W) ** 2) + 0.05; else v = prof.H + 0.3 + rng() * 2;
      const L = 0.3 + Math.pow(rng(), 1.5) * 2.4 * (1 - Math.abs(u) / (prof.W + 3) * 0.6);
      const x = M.p[0] + M.r[0] * u - M.t[0] * 0.25, z = M.p[2] + M.r[2] * u - M.t[2] * 0.25;
      fringeOut.push(new THREE.Matrix4().compose(new THREE.Vector3(x, M.p[1] + v + 0.05, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.08, rng() * 6, (rng() - 0.5) * 0.08)), new THREE.Vector3(0.04 + rng() * 0.08, L, 0.04 + rng() * 0.08)));
    }
    const im = new THREE.InstancedMesh(icGeo, icMatS, fringeOut.length); fringeOut.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); im.castShadow = true;
    WORLD.glacierGroup.add(im);
  }

  // ---------------- falling icicles F1 / F2
  for (const f of TL.EVENTS.icicleFalls) {
    const s = TL.sAt(f.hit) + 0.6, pose = TL.sledPose(f.hit);
    const lat = pose.lat + f.side;
    const top = ceilingAt(s, lat);
    const fr = caveFrame(s), prof = TL.caveProfile(s);
    const fh = TL.floorHeightAt(prof, lat);
    const floor = new THREE.Vector3(fr.p[0] + fr.r[0] * lat + fr.u[0] * fh, fr.p[1] + fr.r[1] * lat + fr.u[1] * fh, fr.p[2] + fr.r[2] * lat + fr.u[2] * fh);
    const L = 2.6, R = 0.2;
    const mesh = new THREE.Mesh(icGeo, icMatT); mesh.scale.set(R, L, R);
    mesh.position.copy(top); G2.add(mesh);
    CHAMBER.falls.push({ ...f, top, floor, L, mesh });
  }

  // ---------------- the thin ice wall at s = 740 (fractures light up from 41.8 s, glows from behind at 44.3 s)
  {
    const W = WORLD.wallFrame, prof = W.prof;
    const shape = new THREE.Shape();
    const N = 64;
    for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + FLOOR_A + (2 * Math.PI - 2 * FLOOR_A) * i / N; const [x, y] = TL.profilePoint(prof, a); const k = 1.08; if (i === 0) shape.moveTo(x * k, y - 0.25); else shape.lineTo(x * k, y * 1.04); }
    shape.lineTo(-prof.W * 0.8, -0.3); shape.lineTo(prof.W * 0.8, -0.3);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -0.45);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.5, uv.getY(i) / 2.5);
    const p = k3Paths('ice_002');
    const wm = new THREE.MeshStandardMaterial({ map: tex(p.diff, { srgb: true }), color: 0x9fd4f4, normalMap: tex(p.nor), roughness: 0.25, metalness: 0, emissive: 0xffffff, emissiveIntensity: 1, envMapIntensity: 1.4 });
    const U = { uCrack: { value: 0 }, uBack: { value: 0 }, uImpact: { value: new THREE.Vector3() } };
    wm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, { gCaust: G.gCaust, gFbm: G.gFbm, uTime: G.uTime });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPw;').replace('#include <project_vertex>', '#include <project_vertex>\nvWPw = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWPw; uniform float uCrack, uBack, uTime; uniform vec3 uImpact; uniform sampler2D gCaust, gFbm;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 d = vWPw - uImpact; float r = length( d );
          float web = texture2D( gCaust, vWPw.xy * 0.21 + vWPw.zy * 0.13 ).r;
          float web2 = texture2D( gCaust, vWPw.xy * 0.47 + 0.3 ).r;
          float ang = atan( d.y, d.x + d.z );
          float radial = smoothstep( 0.93, 1.0, abs( sin( ang * 7.0 + texture2D( gFbm, vec2( r * 0.2, ang ) ).r * 3.0 ) ) );
          float front = 1.0 - smoothstep( uCrack - 0.4, uCrack + 0.05, r + texture2D( gFbm, vWPw.xy * 0.3 ).r * 0.8 );
          float lines = max( smoothstep( 0.62, 0.8, web ), max( smoothstep( 0.7, 0.85, web2 ) * 0.6, radial * smoothstep( 4.5, 0.0, r ) ) );
          float glowF = texture2D( gFbm, vWPw.xy * 0.15 ).r;
          vec3 back = mix( vec3( 0.25, 0.55, 0.9 ), vec3( 0.2, 0.9, 0.6 ), smoothstep( 0.3, 0.8, glowF ) ) * uBack * ( 0.5 + glowF );
          totalEmissiveRadiance = vec3( 0.02, 0.06, 0.12 ) + back + vec3( 0.35, 0.85, 1.0 ) * lines * front * ( 2.2 + uBack * 3.0 );
        }`);
    };
    const wall = new THREE.Mesh(g, wm);
    const xAxis = new THREE.Vector3(W.r[0], 0, W.r[2]).normalize(), yAxis = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(-W.t[0], 0, -W.t[2]).normalize();
    wall.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    wall.position.set(W.p[0], W.p[1], W.p[2]);
    CAVE.all.add(wall);
    const imp = new THREE.Vector3(W.p[0], W.p[1] + 1.0, W.p[2]);
    U.uImpact.value.copy(imp);
    CHAMBER.wall = { mesh: wall, U, impact: imp };
  }
}

function updateChamber(T, pose) {
  const E = TL.EVENTS;
  // caustics strength (always moving in the chamber)
  const sc = pose.s;
  G.uCaustics.value = smoothstep(TL.PLACES.tunnelEnd - 15, TL.PLACES.tunnelEnd + 5, sc) * (1 - smoothstep(TL.PLACES.exitPortal + 5, TL.PLACES.wall, sc)) * 1.4;
  // falling icicles
  for (const f of CHAMBER.falls) {
    const u = (T - f.detach) / (f.hit - f.detach);
    if (u < 0) { f.mesh.visible = true; f.mesh.position.copy(f.top); f.mesh.rotation.set(0, 0, 0); }
    else if (u < 1) {
      f.mesh.visible = true;
      const y = lerp(f.top.y, f.floor.y + f.L, u * u);
      f.mesh.position.set(lerp(f.top.x, f.floor.x, u), y, lerp(f.top.z, f.floor.z, u));
      f.mesh.rotation.set(u * 0.15, 0, u * 0.1);
    } else f.mesh.visible = false;
  }
  // ice wall: crack propagation in three steps, backlight glow at 44.3, gone at the breakout
  const W = CHAMBER.wall;
  let cr = 0; const steps = E.wallCracks;
  if (T > 39.0) cr = 0.75 * smoothstep(39.0, 40.2, T);              // first hairline cracks around the impact point
  if (T > steps[0]) cr = 1.0 + 1.4 * smoothstep(steps[0], steps[0] + 0.5, T);
  if (T > steps[1]) cr += 1.6 * smoothstep(steps[1], steps[1] + 0.5, T);
  if (T > steps[2]) cr += 2.4 * smoothstep(steps[2], steps[2] + 0.4, T);
  W.U.uCrack.value = cr;
  W.U.uBack.value = 0.15 + smoothstep(43.6, 44.3, T) * 1.4 + smoothstep(44.3, 44.58, T) * 2.0;
  W.mesh.visible = T < E.breakout;
}
