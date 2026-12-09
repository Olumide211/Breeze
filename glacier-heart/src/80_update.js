// UPDATE: buildWorld() and updateWorld(T) — the single function that poses the whole world for cinematic time T.

const POSE = { cur: null };
function buildWorld() {
  buildCave();
  buildGlacier();
  buildLake();
  buildAurora();
  buildSled();
  if (typeof buildChamber === 'function') buildChamber();
  if (typeof buildShafts === 'function') buildShafts();
  if (typeof buildShards === 'function') buildShards();
  if (typeof buildParticles === 'function') buildParticles();
  WORLD.far = WORLD.ext.children.find((c) => c.isMesh && c.material === WORLD.mats.farMat);
}

const FOG_KEYS = {
  // section → [colour, exp² density, height-fog density, height-fog base offset]
  glacier: [0x0b1628, 0.0021, 0.30, 0], cave: [0x06304e, 0.020, 0, 0], tunnel: [0x053a5c, 0.030, 0, 0], chamber: [0x07324e, 0.013, 0, 0], lake: [0x0a1526, 0.0016, 0.22, 0],
};
const _fogA = new THREE.Color(), _fogB = new THREE.Color();
function fogFor(T, camS) {
  const P = TL.PLACES;
  let a, b, t;
  if (T >= TL.EVENTS.breakout) { a = FOG_KEYS.lake; return { c: a[0], d: a[1], hd: a[2], base: 0 }; }
  // glacier → cave: blended across the mouth (camS mouth − 5 … mouth + 8) so the 10× density step never pops
  if (camS < P.mouth + 8 && T < 20) {
    const g = FOG_KEYS.glacier, c = FOG_KEYS.cave, k = smoothstep(P.mouth - 5, P.mouth + 8, camS);
    _fogA.set(g[0]); _fogB.set(c[0]); _fogA.lerp(_fogB, k);
    return { c: _fogA.getHex(), d: lerp(g[1], c[1], k * k), hd: g[2] * (1 - k), base: TL.TRACK.point(Math.max(0, Math.min(camS, P.mouth)))[1] - 1 };
  }
  // inside: blend by arc length between hall → tunnel → chamber
  if (camS < P.hallEnd - 20) { a = FOG_KEYS.cave; b = FOG_KEYS.cave; t = 0; }
  else if (camS < P.hallEnd + 10) { a = FOG_KEYS.cave; b = FOG_KEYS.tunnel; t = (camS - (P.hallEnd - 20)) / 30; }
  else if (camS < P.tunnelEnd - 10) { a = FOG_KEYS.tunnel; b = a; t = 0; }
  else if (camS < P.tunnelEnd + 15) { a = FOG_KEYS.tunnel; b = FOG_KEYS.chamber; t = (camS - (P.tunnelEnd - 10)) / 25; }
  else { a = FOG_KEYS.chamber; b = a; t = 0; }
  _fogA.set(a[0]); _fogB.set(b[0]); _fogA.lerp(_fogB, t);
  return { c: _fogA.getHex(), d: lerp(a[1], b[1], t), hd: 0, base: -1000 };
}

const _pend = [0, 0];
/** Poses the world for cinematic time T. `ov` (PLAY mode) supplies its own sled pose and camera. */
function updateWorld(T, frame, ov = null) {
  G.uTime.value = T;
  const pose = ov ? ov.pose : TL.sledPose(T); POSE.cur = pose;
  const pend = pendulumAt(T, _pend);
  const flameW = placeSled(pose, T, pend);
  const look = ov ? ov.camera(pose) : placeCinematicCamera(T, pose);
  const cp = camera.position;
  const camS = TL.TRACK.nearestS(cp.x, cp.y, cp.z, pose.s - 6, 30);
  const camInCave = camS > TL.PLACES.mouth && camS < TL.PLACES.wall && T < TL.EVENTS.breakout;
  POSE.camS = camS; POSE.camInCave = camInCave;
  setEnvironmentMode(camInCave ? 'cave' : 'exterior');
  // moonlit glacier sky (deeper than the lake's). Near the mouth it fades towards black: the transmissive walls refract
  // the background, and inside the cave the background is the dark fog colour, so the swap would otherwise pop
  if (ENV_MODE === 'exterior') scene.backgroundIntensity = T < 20 ? 0.09 * (1 - 0.92 * smoothstep(-9, 0, camS - TL.PLACES.mouth)) : 0.55;
  // the exterior→cave environment swap is discrete: ramp both sides through a dim point at the mouth so it never pops
  if (T < 20) {
    const dm = camS - TL.PLACES.mouth;
    // the cave's ice reads almost entirely through its environment map, so the tunnel seen through the arch needs the
    // cave environment before the camera crosses the mouth plane: fade the exterior map out, swap at zero, fade in
    if (dm > 30) { /* well inside (or PLAY past the cave): keep the mode's own map */ }
    else if (dm < -8) { scene.environment = ENV.ext; scene.environmentIntensity = lerp(0.55, 0, smoothstep(-18, -8, dm)); }
    else { scene.environment = ENV.cave; scene.environmentIntensity = lerp(0, 0.38, smoothstep(-8, 7, dm)); }
  }
  // ---- visibility by section
  const exterior = T < 8.5 || T >= TL.EVENTS.breakout - 0.001;
  WORLD.glacierGroup.visible = T < 8.5;
  WORLD.lakeGroup.visible = T >= TL.EVENTS.breakout - 0.001;
  if (WORLD.far) WORLD.far.visible = exterior;
  AURORA.group.visible = exterior;
  ENV.moonMesh.visible = exterior;
  updateCaveVisibility(cp, T > 4.5 && T < 46.5);
  // ---- lights
  const fl = SLED.flicker;
  LIGHTS.lantern.position.copy(flameW);
  const mouthK = T < 20 ? smoothstep(-6, 3, camS - TL.PLACES.mouth) : (camInCave ? 1 : 0);   // 0 outside … 1 inside the mouth
  LIGHTS.lantern.intensity = lerp(5.5, 7.5, mouthK) * fl;
  G.uLantern.value.copy(flameW);
  if (LAKE.mat) { LAKE.mat.uniforms.uLanternPower.value = fl; }
  SLED.glow.material.opacity = 0.75 + 0.25 * fl;
  const md = ENV.moonDir;
  const fp = pose.pos;
  LIGHTS.moon.position.set(fp[0] + md.x * 150, fp[1] + md.y * 150, fp[2] + md.z * 150);
  LIGHTS.moon.target.position.set(fp[0], fp[1], fp[2]);
  LIGHTS.moon.intensity = 1.7 * (1 - mouthK);   // fades across the mouth instead of switching off
  LIGHTS.moon.castShadow = !camInCave;
  ENV.moonMesh.position.copy(cp).addScaledVector(md, MOON_DIST);
  // ---- fog
  const fg = fogFor(T, camS);
  scene.fog.color.setHex(fg.c); scene.fog.near = fg.d; scene.fog.far = encodeFogFar(fg.hd, fg.base);
  if (LAKE.mat) { LAKE.mat.uniforms.uFogColor.value.setHex(fg.c); LAKE.mat.uniforms.uFogDensity.value = fg.d; }
  // ---- aurora intensity: faint hint 0–6 s, off in the cave, ramps to full from the breakout
  let au = 0, hz = 0;
  if (T < 8.5) { au = 0.1; hz = 0.35; }
  if (T >= TL.EVENTS.breakout) { const u = smoothstep(44.6, 47.5, T); au = lerp(0.25, 1.0, u); hz = lerp(0.4, 1.0, u); }
  AURORA.uAurora.value = au; AURORA.uHaze.value = hz;
  if (typeof updateChamber === 'function') updateChamber(T, pose);
  if (typeof updateShafts === 'function') updateShafts(T, pose, camS);
  if (typeof updateShards === 'function' && !ov) updateShards(T, pose);
  if (typeof updateParticles === 'function') updateParticles(T, pose, frame, !!ov);
  updatePoolLights(T, cp);
  if (DEBUG_FLAG === 'noshadow') LIGHTS.lantern.castShadow = false;
  if (DEBUG_FLAG === 'nofar') CAVE.chunks.forEach((c) => { c.far.visible = false; });
  if (DEBUG_FLAG === 'nonear') CAVE.chunks.forEach((c) => { c.near.visible = false; });
  if (DEBUG_FLAG === 'nonormal') CAVE.chunks.forEach((c) => [c.near, c.far].forEach((g) => g.traverse((o) => { if (o.material && o.material.normalScale) o.material.normalScale.set(0, 0); })));
  if ((DEBUG_FLAG && (DEBUG_FLAG.startsWith('notex') || DEBUG_FLAG === 'noenv')) && !CAVE._nt) { CAVE._nt = true; const cv = document.createElement('canvas'); cv.width = cv.height = 4; const cx = cv.getContext('2d'); cx.fillStyle = 'rgb(128,128,255)'; cx.fillRect(0, 0, 4, 4); const seen = new Set();
    CAVE.chunks.forEach((c) => c.group.traverse((o) => { if (!o.isMesh || o.isInstancedMesh) return; const m = o.material; if (DEBUG_FLAG === 'noenv') { m.envMapIntensity = 0; return; } ({ notex: ['map', 'normalMap', 'roughnessMap', 'specularIntensityMap', 'thicknessMap', 'emissiveMap', 'metalnessMap', 'ib'], notexmap: ['map', 'ib'], notexnor: ['normalMap'], notexaux: ['roughnessMap', 'specularIntensityMap'], notexfbm: ['thicknessMap', 'emissiveMap'] })[DEBUG_FLAG].forEach((k) => { const t = m[k]; if (t && !seen.has(t)) { seen.add(t); t.image = cv; t.needsUpdate = true; } }); const ib = m.userData.patch && m.userData.patch.iceBody; if (['notex', 'notexmap'].includes(DEBUG_FLAG) && ib && ib.map && !seen.has(ib.map)) { seen.add(ib.map); ib.map.image = cv; ib.map.needsUpdate = true; } })); }
  if (DEBUG_FLAG === 'flatgfbm' && !CAVE._fg) { CAVE._fg = true; const d = new Uint8Array(16).fill(128); const t = new THREE.DataTexture(d, 2, 2); t.needsUpdate = true; G.gFbm.value = t; }
  if (DEBUG_FLAG === 'nostrips') CAVE.chunks.forEach((c) => c.group.traverse((o) => { if (o.isInstancedMesh && o.geometry.type === 'BoxGeometry') o.visible = false; }));
  if (DEBUG_FLAG.startsWith('hide:')) { const names = DEBUG_FLAG.slice(5).split('+'); scene.traverse((o) => { if (o !== scene && names.includes(o.name)) o.visible = false; }); if (!window.__sceneNames) window.__sceneNames = scene.children.map((c) => c.name + ':' + c.type + ':' + c.children.length); }
  if (DEBUG_FLAG === 'flatcave' && !CAVE._flat) { CAVE._flat = true; const fm = new THREE.MeshStandardMaterial({ color: 0x6699cc, roughness: 0.8 }); CAVE.chunks.forEach((c) => c.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) o.material = fm; })); }
  if (DEBUG_FLAG === 'nopool') for (const l of LIGHTS.pool) l.intensity = 0;
  if (DEBUG_FLAG === 'noinner') CAVE.chunks.forEach((c) => c.group.children.forEach((ch) => { if (ch.material && ch.material.name === 'iceInner') ch.visible = false; }));
  POSE.camS = camS; POSE.camInCave = camInCave; POSE.look = look;
}

/** The four pooled cyan point lights follow the nearest glow pockets / chandeliers (no popping). */
const _pocketD = [];
function updatePoolLights(T, cp) {
  const list = CAVE.pockets.concat(CHAMBER_POCKETS());
  if (!CAVE.all.visible || !list.length) { for (const l of LIGHTS.pool) l.intensity = 0; return; }
  _pocketD.length = 0;
  for (const p of list) _pocketD.push([p.pos.distanceTo(cp) - (p.bias || 0), p]);
  _pocketD.sort((a, b) => a[0] - b[0]);
  const cutoff = _pocketD[Math.min(4, _pocketD.length - 1)][0];
  for (let i = 0; i < 4; i++) {
    const l = LIGHTS.pool[i], e = _pocketD[i];
    if (!e) { l.intensity = 0; continue; }
    const w = smoothstep(cutoff, cutoff - 6, e[0]) * (1 - smoothstep(45, 60, e[0]));
    const p = e[1];
    l.position.copy(p.pos); l.color.copy(p.color);
    const pulse = 0.8 + 0.2 * TL.noise1(T * 0.8 + i * 7.3 + p.pos.x, 300);
    l.intensity = p.power * w * pulse; l.distance = p.range || 18;
  }
}
function CHAMBER_POCKETS() { return (typeof CHAMBER !== 'undefined' && CHAMBER.pockets) ? CHAMBER.pockets : []; }
