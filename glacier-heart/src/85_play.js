// PLAY MODE: real-time sled game on the same track, cross-section and bank profile as the film.
// A/D or ←/→ steer, Space boost, R restart, C back to the cinematic. Time-driven systems (icicle falls,
// the ice wall, fog, sections) are driven by the cinematic time of the sled's arc length, Tc = tAtS(s),
// so every event happens at its place on the track.

const PLAY = {
  active: false, keys: {}, s: 0, lat: 0, vLat: 0, speed: 16, energy: 1, boost: false, score: 0, shards: 0, best: 0,
  combo: 1, lastPick: -9, clock: 0, last: 0, shake: 0, finished: false, finishClock: 0, scrapeCool: 0, items: [], camPos: null, camLook: null,
  spray: [], fallHit: {}, broke: false, fov: 62,
};
const PLAY_END_S = 1015;

function playBuildShards() {
  if (PLAY.items.length) return;
  const grp = new THREE.Group(); grp.name = 'playShards'; scene.add(grp); PLAY.group = grp;
  const rng = TL.mulberry32(TL.SEED ^ 0x9A11);
  const list = TL.SHARDS.map((s) => ({ s: TL.sAt(s.T), lat: s.lateral, main: true }));
  for (let s = 25; s < PLAY_END_S - 10; s += 18 + rng() * 7) {
    if (list.some((e) => Math.abs(e.s - s) < 6)) continue;
    const prof = TL.caveProfile(s); const hw = s > TL.PLACES.mouth && s < TL.PLACES.wall ? prof.floorHW - 0.9 : (s >= TL.PLACES.wall ? 6 : 4);
    list.push({ s, lat: (rng() * 2 - 1) * Math.max(0.3, hw), main: false });
  }
  for (const e of list) { const g = makeShard(grp); e.grp = g; e.taken = false; e.takenAt = 0; PLAY.items.push(e); }
}

function playGroundPose(s, lat) {
  // world position on the track surface (lake: flat ice at y = 0 for any lateral)
  if (s >= TL.PLACES.wall + 30) {
    const p = TL.TRACK.point(s), r = TL.TRACK.rightV(s), t = TL.TRACK.tangent(s);
    return { pos: [p[0] + r[0] * lat, 0, p[2] + r[2] * lat], fwd: t, right: r, up: [0, 1, 0] };
  }
  const ps = TL.sledPose(TL.tAtS(s), lat);
  return ps;
}

function enterPlay() {
  MODE = 'play'; PLAY.active = true;
  playBuildShards();
  playRestart();
  if (SHARDS.group) SHARDS.group.visible = false;
  PLAY.group.visible = true;
  if (LAKE.mesh && LAKE.mesh.getRenderTarget) LAKE.mesh.getRenderTarget().setSize(512, 512);   // PLAY quality scale
  playAudioStart();
}
function exitPlay() {
  MODE = 'cinematic'; PLAY.active = false;
  if (SHARDS.group) SHARDS.group.visible = true;
  if (PLAY.group) PLAY.group.visible = false;
  playAudioStop();
  cineStartWall = performance.now();
}
function playRestart() {
  Object.assign(PLAY, { s: 2, lat: 0, vLat: 0, speed: 15, energy: 1, boost: false, score: 0, shards: 0, combo: 1, lastPick: -9, clock: 0, last: 0, shake: 0, finished: false, scrapeCool: 0, camPos: null, broke: false, fov: 62 });
  for (const e of PLAY.items) { e.taken = false; e.grp.visible = true; }
  PLAY.spray.length = 0;
  PLAY.best = +(localStorage.getItem('glacierHeartBest') || 0);
}

function playKey(e, down) {
  if (MODE !== 'play') return;
  const k = e.code;
  if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) { PLAY.keys[k] = down; e.preventDefault(); }
  if (down && k === 'KeyR') playRestart();
}

function playHalfWidth(s) {
  const P = TL.PLACES;
  if (s >= P.wall + 30) return 120;                                 // the open lake
  if (s > P.mouth - 0.5 && s < P.wall) return TL.caveProfile(s).floorHW - 0.4;
  if (s >= P.wall) return 9;                                         // the snow ramp
  return 12;                                                         // the glacier approach
}
function targetSpeed(s) {
  const k = TL.sectionAt(s);
  return k === 'A' ? 15 : k === 'B' ? 17 : k === 'C' ? 22 : k === 'D' ? 19 : k === 'E' ? 20 : 14;
}

function playStep(now) {
  const dt = Math.min(0.05, PLAY.last ? (now - PLAY.last) / 1000 : 1 / 60); PLAY.last = now;
  PLAY.clock += dt;
  const P = TL.PLACES, ev = [];
  if (!PLAY.finished) {
    // ---- forward speed
    const left = PLAY.keys.KeyA || PLAY.keys.ArrowLeft, right = PLAY.keys.KeyD || PLAY.keys.ArrowRight;
    PLAY.boost = !!PLAY.keys.Space && PLAY.energy > 0.02;
    PLAY.energy = clamp(PLAY.energy + (PLAY.boost ? -dt / 3 : dt / 5), 0, 1);
    const vT = targetSpeed(PLAY.s) * (PLAY.boost ? 1.6 : 1);
    PLAY.speed += (vT - PLAY.speed) * (1 - Math.exp(-dt * (PLAY.boost ? 2.5 : 0.9)));
    PLAY.s += PLAY.speed * dt;
    // ---- lateral physics: steering, outward drift ∝ curvature·v², damping
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    const curv = TL.TRACK.curvature ? TL.TRACK.curvature(PLAY.s) : 0;
    const drift = -curv * PLAY.speed * PLAY.speed * 0.35;
    PLAY.vLat += (steer * 18 + drift) * dt;
    PLAY.vLat *= Math.exp(-dt * 2.2);
    PLAY.lat += PLAY.vLat * dt;
    // ---- walls
    const hw = playHalfWidth(PLAY.s);
    PLAY.scrapeCool -= dt;
    if (Math.abs(PLAY.lat) > hw) {
      const sg = Math.sign(PLAY.lat); PLAY.lat = sg * hw; PLAY.vLat = -PLAY.vLat * 0.4 - sg * 0.5;
      if (PLAY.scrapeCool <= 0) { PLAY.speed *= 0.85; PLAY.shake = 0.6; PLAY.scrapeCool = 0.35; ev.push(['scrape', sg]); playBurst(sg, 26, 0xffd9a0); }
    }
    // ---- falling icicles (obstacles): they drop when the sled approaches, block a spot on the floor
    for (const f of CHAMBER.falls) {
      const sHit = TL.sAt(f.hit) + 0.6;
      const pose = TL.sledPose(f.hit); const fl = pose.lat + f.side;
      if (!PLAY.fallHit[f.id] && Math.abs(PLAY.s - sHit) < 1.1 && Math.abs(PLAY.lat - fl) < 0.9) {
        PLAY.fallHit[f.id] = true; PLAY.speed *= 0.8; PLAY.shake = 0.8; ev.push(['icicle', f.side]); playBurst(Math.sign(f.side), 40, 0xbfeaff);
      }
      if (PLAY.s < sHit - 30) PLAY.fallHit[f.id] = false;
    }
    // ---- the ice wall shatters as the sled crosses it
    if (!PLAY.broke && PLAY.s >= P.wall) { PLAY.broke = true; PLAY.shake = 1.0; ev.push(['breakout']); }
    // ---- shards
    for (const e of PLAY.items) {
      if (e.taken) continue;
      if (Math.abs(e.s - PLAY.s) < 1.0 && Math.abs(e.lat - PLAY.lat) < 1.0) {
        e.taken = true; e.takenAt = PLAY.clock;
        PLAY.combo = PLAY.clock - PLAY.lastPick < 2 ? Math.min(PLAY.combo + 1, 8) : 1; PLAY.lastPick = PLAY.clock;
        PLAY.score += PLAY.combo; PLAY.shards++; ev.push(['shard', e.lat]);
      }
    }
    if (PLAY.s >= PLAY_END_S) {
      PLAY.finished = true; PLAY.finishClock = PLAY.clock;
      if (PLAY.score > PLAY.best) { PLAY.best = PLAY.score; try { localStorage.setItem('glacierHeartBest', String(PLAY.best)); } catch (e) { /* private mode */ } }
      ev.push(['finish']);
    }
  } else {
    PLAY.speed *= Math.exp(-dt * 1.5); PLAY.s = Math.min(PLAY.s + PLAY.speed * dt, TL.TRACK.sMax - 5);
  }
  PLAY.shake = Math.max(0, PLAY.shake - dt * 2.2);

  // ---- pose
  const s = PLAY.s, Tc = TL.tAtS(Math.min(s, TL.sAt(56.9)));
  const g = playGroundPose(s, PLAY.lat);
  const bankT = TL.bankDegAtS(s) * D2R, roll = clamp(PLAY.vLat * 0.035, -0.35, 0.35);
  const pose = Object.assign({}, g, { T: Tc, s, lat: PLAY.lat, bank: (g.bank ?? bankT) + roll * 0.4, susPitch: 0.004 * Math.sin(PLAY.clock * 13), susRoll: roll * 0.25, yaw: clamp(PLAY.vLat / Math.max(6, PLAY.speed), -0.25, 0.25), speed: PLAY.speed });
  // the world clock follows the track (Tc) so section-bound effects happen where they belong
  const Tw = PLAY.finished ? Tc + (PLAY.clock - PLAY.finishClock) * 0.2 : Tc;
  LIGHTS.flash.intensity = 0;
  updateWorld(Tw, Math.floor(PLAY.clock * 60), { pose, camera: playCamera(dt) });
  // pickup flash
  for (const e of PLAY.items) if (e.taken) { const k = PLAY.clock - e.takenAt; if (k < 0.45) { const f = 22 * Math.exp(-k * 9); if (f > LIGHTS.flash.intensity) { LIGHTS.flash.position.copy(e.grp.position); LIGHTS.flash.intensity = f; } } }
  G.uTime.value = Tw;
  // ---- play shards (spin/bob, pop when taken)
  for (const e of PLAY.items) {
    const near = Math.abs(e.s - s) < 80 && (e.s < P.wall) === (s < P.wall + 2 || e.s < P.wall);
    if (!near && !e.taken) { e.grp.visible = false; continue; }
    const k = e.taken ? PLAY.clock - e.takenAt : -1;
    if (!e.grpPlaced) { const gp = playGroundPose(e.s, e.lat); e.grp.position.set(gp.pos[0] + gp.up[0] * 0.75, gp.pos[1] + gp.up[1] * 0.75, gp.pos[2] + gp.up[2] * 0.75); e.grpPlaced = true; }
    animateShard(e.grp, PLAY.clock, e.s * 0.37, k);
  }
  updatePlaySpray(dt, pose);
  playAudioTick(dt, ev);
  renderPost(Tw, Math.floor(PLAY.clock * 60), true);
  renderOverlay(Tw, 0);
}

const _pc = new THREE.Vector3(), _pl = new THREE.Vector3();
function playCamera(dt) {
  return (pose) => {
    const sp = pose.pos, t = pose.fwd;
    const back = PLAY.boost ? 6.2 : 5.4, up = 2.1;
    const Q = [sp[0] - t[0] * back, sp[1] + up - t[1] * back, sp[2] - t[2] * back];
    clampCamera(Q, pose.s - back);
    _pc.set(Q[0], Q[1], Q[2]);
    _pl.set(sp[0] + t[0] * 8, sp[1] + 1.4 + t[1] * 8, sp[2] + t[2] * 8);
    if (!PLAY.camPos) { PLAY.camPos = _pc.clone(); PLAY.camLook = _pl.clone(); }
    const a = 1 - Math.exp(-dt * 9), b = 1 - Math.exp(-dt * 12);
    PLAY.camPos.lerp(_pc, a); PLAY.camLook.lerp(_pl, b);
    const sh = PLAY.shake * 0.06;
    camera.position.copy(PLAY.camPos).add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
    camera.up.set(0, 1, 0); camera.lookAt(PLAY.camLook);
    camera.rotateZ(-0.5 * (pose.bank || 0));
    const fovT = 60 + clamp((PLAY.speed - 14) * 0.6, 0, 10) + (PLAY.boost ? 8 : 0);
    PLAY.fov += (fovT - PLAY.fov) * (1 - Math.exp(-dt * 4));
    camera.fov = PLAY.fov; camera.aspect = OUT_W / OUT_H; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    return PLAY.camLook.clone();
  };
}

// ---- spray (stateful particles are fine in PLAY; drawn with the cinematic spray mesh)
function playBurst(side, n, color) {
  const pose = POSE.cur; if (!pose) return;
  for (let i = 0; i < n; i++) {
    const p = pose.pos;
    PLAY.spray.push({ p: [p[0] + pose.right[0] * side * 0.4, p[1] + 0.2, p[2] + pose.right[2] * side * 0.4],
      v: [pose.right[0] * side * (2 + Math.random() * 4) + pose.fwd[0] * PLAY.speed * 0.4, 1 + Math.random() * 3, pose.right[2] * side * (2 + Math.random() * 4) + pose.fwd[2] * PLAY.speed * 0.4],
      age: 0, life: 0.5 + Math.random() * 0.5, size: 0.05 + Math.random() * 0.06, a: 0.8, rot: Math.random() * 6 });
  }
}
function updatePlaySpray(dt, pose) {
  // emission from both runners ∝ speed, flare on the outside runner when banking or boosting
  const rate = PLAY.finished ? 0 : PLAY.speed * 90 * (PLAY.boost ? 1.6 : 1);
  const n = Math.floor(rate * dt + Math.random());
  const P = TL.PLACES, snow = pose.s < P.mouth || (pose.s > P.wall && pose.s < P.rampFoot);
  for (let i = 0; i < n; i++) {
    const side = Math.random() < 0.5 ? -1 : 1, R = pose.right, F = pose.fwd, U = pose.up;
    const flare = (side === -Math.sign(PLAY.vLat) ? Math.min(1, Math.abs(PLAY.vLat) / 4) : 0) + (PLAY.boost ? 0.5 : 0);
    const k = (snow ? 1 : 0.6) * clamp(PLAY.speed / 20, 0.3, 1.5);
    const lat = side * (0.4 + Math.random() * 1.6 + flare * 3) * k, up = (0.5 + Math.random() * 2 + flare * 2) * k, fw = PLAY.speed * (0.12 + Math.random() * 0.3);
    PLAY.spray.push({ p: [pose.pos[0] + R[0] * side * 0.31 - F[0] * 0.6, pose.pos[1] + 0.02, pose.pos[2] + R[2] * side * 0.31 - F[2] * 0.6],
      v: [F[0] * fw + R[0] * lat + U[0] * up, F[1] * fw + U[1] * up, F[2] * fw + R[2] * lat + U[2] * up], age: 0, life: 0.6 + Math.random() * 0.5,
      size: (snow ? 0.08 : 0.05) * (0.6 + Math.random() * 0.8), a: (snow ? 0.5 : 0.32) * (1 + flare * 0.5), rot: Math.random() * 6, floor: pose.pos[1] });
  }
  const g = PART.spray.geometry, pos = g.attributes.position.array, info = g.attributes.info.array;
  let w = 0;
  for (let i = 0; i < PLAY.spray.length; i++) {
    const q = PLAY.spray[i]; q.age += dt; if (q.age > q.life) continue;
    q.v[0] *= Math.exp(-dt * 1.6); q.v[2] *= Math.exp(-dt * 1.6); q.v[1] = q.v[1] * Math.exp(-dt * 1.6) - 9.81 * dt;
    q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt; if (q.floor !== undefined && q.p[1] < q.floor) q.p[1] = q.floor;
    PLAY.spray[w++] = q;
    if (w <= PART.sprayN) { const j = w - 1, u = q.age / q.life; pos.set(q.p, j * 3); info[j * 4] = q.size * (1 + q.age * 2.2); info[j * 4 + 1] = q.a * (1 - u) * (1 - u); info[j * 4 + 2] = 0; info[j * 4 + 3] = q.rot + q.age; }
  }
  PLAY.spray.length = w;
  g.setDrawRange(0, Math.min(w, PART.sprayN)); g.attributes.position.needsUpdate = true; g.attributes.info.needsUpdate = true;
}

// ---- PLAY HUD (Marcellus, same style as the film HUD) + result overlay
OVL.extra = (ctx, k, W, H) => {
  const px = 24 * k;
  ctx.save();
  ctx.font = `${px}px Marcellus`; ctx.fillStyle = '#e6f3ff'; ctx.shadowColor = 'rgba(0,10,25,0.75)'; ctx.shadowBlur = 10 * k; ctx.shadowOffsetY = 2 * k;
  ctx.globalAlpha = 0.92;
  spacedText(ctx, `SCORE ${String(PLAY.score).padStart(3, '0')}${PLAY.combo > 1 && PLAY.clock - PLAY.lastPick < 2 ? '   ×' + PLAY.combo : ''}`, 64 * k, 70 * k, px * 0.28);
  spacedText(ctx, `SHARDS ${String(PLAY.shards).padStart(2, '0')}`, 64 * k, 108 * k, px * 0.28);
  spacedText(ctx, `${Math.round(PLAY.speed * 3.6)} KM/H`, W - 64 * k - 170 * k, 70 * k, px * 0.28);
  // energy bar
  const bw = 170 * k, bh = 6 * k, bx = W - 64 * k - bw, by = 96 * k;
  ctx.shadowBlur = 0; ctx.globalAlpha = 0.35; ctx.fillStyle = '#9fc6e8'; ctx.fillRect(bx, by, bw, bh);
  ctx.globalAlpha = 0.95; ctx.fillStyle = PLAY.boost ? '#bff4ff' : '#7fd8ff'; ctx.fillRect(bx, by, bw * PLAY.energy, bh);
  if (PLAY.finished) {
    const a = clamp((PLAY.clock - PLAY.finishClock) / 0.8, 0, 1);
    ctx.globalAlpha = 0.55 * a; ctx.fillStyle = '#020610'; ctx.fillRect(0, H * 0.36, W, H * 0.28);
    ctx.globalAlpha = a; ctx.fillStyle = '#eaf6ff'; ctx.shadowColor = 'rgba(140,225,255,0.8)'; ctx.shadowBlur = 18 * k;
    ctx.font = `${44 * k}px Marcellus`; spacedText(ctx, `SCORE ${PLAY.score}`, W / 2, H * 0.47, 44 * k * 0.3, 'center');
    ctx.font = `${24 * k}px Marcellus`; ctx.shadowBlur = 0; ctx.globalAlpha = 0.8 * a;
    spacedText(ctx, `BEST ${PLAY.best}   ·   R TO RESTART`, W / 2, H * 0.55, 24 * k * 0.3, 'center');
  }
  ctx.restore();
};
