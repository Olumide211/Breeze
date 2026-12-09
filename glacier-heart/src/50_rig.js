// CAMERA RIG + LANTERN PENDULUM: keyframed sled-local offsets followed by critically damped springs,
// pre-simulated from T = 0 at 1/240 s into lookup tables (so ?t= renders the same frame as a sequential run).

const RIG_DT = 1 / 240;
const RIG = { n: 0, cam: null, look: null, pend: null };
const CAM_KEYS = [
  // T, offset (right, up, behind), look-at (right, up, behind) relative to the sled
  [0, [-14, 20, 30], [0, 1, -14]],
  [3, [-5, 11, 17], [0, 1.2, -10]],
  [6, [0, 6, 12], [0, 1.5, -8]],
  [9, [0, 2.8, 7], [0, 1.6, -6]],
  [18, [0, 2.2, 6], [0, 1.5, -7]],
  [22, [0, 1.9, 5.2], [0, 1.4, -8]],
  [30, [0, 1.9, 5.2], [0, 1.4, -8]],
  [32, [2.5, 2.6, 6.5], [0, 2.2, -6]],
  [37, [0, 1.1, 4], [0, 3.5, -8]],
  [41, [0, 1.8, 5.5], [0, 1.8, -10]],
  [44.4, [0, 1.65, 4.4], [0, 1.8, -10]],
  [44.6, [0, 2.2, 6.5], [0, 1.8, -10]],
  [46, [-1.5, 1.6, 7], [0, 2.5, -12]],
  [53, [-1.5, 1.6, 7], [0, 2.5, -12]],
  [54, [-1.5, 1.6, 7], [0, 2.5, -12]],
  [57, [10, 22, 60], [0, 6, -40]],
  [60, [10, 22, 60], [0, 6, -40]],
];
const camKeyFns = [0, 1, 2].map((c) => TL.keyCurve(CAM_KEYS.map((k) => [k[0], k[1][c]])));
const lookKeyFns = [0, 1, 2].map((c) => TL.keyCurve(CAM_KEYS.map((k) => [k[0], k[2][c]])));
const FOV_KEYS = TL.keyCurve([[0, 52], [3, 54], [6, 56], [9, 60], [18, 62], [22, 62], [30, 62], [32, 64], [37, 66], [41, 60], [44.55, 60]]);
function fovAt(T) {
  if (T >= 44.6) {
    if (T < 46) { const u = (T - 44.6) / 1.4; return lerp(78, 62, 1 - Math.pow(1 - u, 2.4)); }
    return TL.keyCurve([[46, 62], [47.5, 60], [53, 60], [54, 58], [57, 46]])(T);
  }
  let f = FOV_KEYS(T);
  // tunnel: widen with speed (62° → 72°)
  const w = smoothstep(19, 22, T) * (1 - smoothstep(30, 32, T));
  f += w * 10 * clamp((TL.speedAt(T) - 18) / 8, 0, 1);
  return f;
}
/** Unbanked sled-local frame for camera offsets: right, world-up, forward(tangent). */
function rigFrame(T) {
  const s = TL.sAt(T), t = TL.TRACK.tangent(s), r = TL.TRACK.rightV(s);
  return { t, r };
}
function rigTarget(T, keys, out) {
  const { t, r } = rigFrame(T);
  const ox = keys[0](T), oy = keys[1](T), oz = keys[2](T);
  out[0] = r[0] * ox - t[0] * oz; out[1] = oy - t[1] * oz; out[2] = r[2] * ox - t[2] * oz;
  return out;
}
/** Keeps a world point inside the cave profile (shrunk by a margin) and above floors/terrain/lake. */
function clampCamera(Q, sGuess) {
  const P = TL.PLACES;
  const s = TL.TRACK.nearestS(Q[0], Q[1], Q[2], sGuess, 18);
  if (s > P.mouth + 1.0 && s < P.wall - 0.3) {
    const fr = caveFrame(s), prof = TL.caveProfile(s);
    const d = [Q[0] - fr.p[0], Q[1] - fr.p[1], Q[2] - fr.p[2]];
    let x = d[0] * fr.r[0] + d[1] * fr.r[1] + d[2] * fr.r[2];
    let y = d[0] * fr.u[0] + d[1] * fr.u[1] + d[2] * fr.u[2];
    const zt = d[0] * fr.t[0] + d[1] * fr.t[1] + d[2] * fr.t[2];
    const m = 0.85 + wallAmp(s) * 0.9;
    const Wm = prof.W - m, Hm = prof.H - m;
    if (y > prof.Yc) {
      const ex = x / Wm, ey = (y - prof.Yc) / Math.max(0.5, Hm - prof.Yc); const e = Math.hypot(ex, ey);
      if (e > 1) { x /= e; y = prof.Yc + (y - prof.Yc) / e; }
    } else if (Math.abs(x) > Wm) x = Math.sign(x) * Wm;
    y = Math.max(y, TL.floorHeightAt(prof, x) + 0.45);
    Q[0] = fr.p[0] + fr.r[0] * x + fr.u[0] * y + fr.t[0] * zt;
    Q[1] = fr.p[1] + fr.r[1] * x + fr.u[1] * y + fr.t[1] * zt;
    Q[2] = fr.p[2] + fr.r[2] * x + fr.u[2] * y + fr.t[2] * zt;
  } else {
    const gh = groundHeightAt(Q[0], Q[2]);
    if (Q[1] < gh + 0.45) Q[1] = gh + 0.45;
  }
  return Q;
}

function precomputeRigs() {
  const n = Math.ceil(60 / RIG_DT) + 1;
  RIG.n = n; RIG.cam = new Float32Array(n * 3); RIG.look = new Float32Array(n * 3); RIG.pend = new Float32Array(n * 2);
  const w = 7.0, wl = 8.0;
  const c = [0, 0, 0], v = [0, 0, 0], l = [0, 0, 0], lv = [0, 0, 0], tgt = [0, 0, 0], ltgt = [0, 0, 0], Q = [0, 0, 0];
  rigTarget(0, camKeyFns, c); rigTarget(0, lookKeyFns, l);
  // pendulum: angles (pitch about right axis, roll about forward axis), relative to world vertical
  let pp = 0, pv = 0, rp = 0, rv = 0;
  const g = 9.81, L = 0.32, damp = 1.3;
  for (let i = 0; i < n; i++) {
    const T = i * RIG_DT;
    rigTarget(T, camKeyFns, tgt); rigTarget(T, lookKeyFns, ltgt);
    for (let k = 0; k < 3; k++) {
      const a = w * w * (tgt[k] - c[k]) - 2 * w * v[k]; v[k] += a * RIG_DT; c[k] += v[k] * RIG_DT;
      const al = wl * wl * (ltgt[k] - l[k]) - 2 * wl * lv[k]; lv[k] += al * RIG_DT; l[k] += lv[k] * RIG_DT;
    }
    // collision clamp in world space (relative state is re-derived so the spring stays continuous)
    const sp = TL.sledPose(T).pos, s = TL.sAt(T);
    Q[0] = sp[0] + c[0]; Q[1] = sp[1] + c[1]; Q[2] = sp[2] + c[2];
    clampCamera(Q, s - 4);
    const dx = Q[0] - sp[0] - c[0], dy = Q[1] - sp[1] - c[1], dz = Q[2] - sp[2] - c[2];
    if (dx || dy || dz) { c[0] += dx; c[1] += dy; c[2] += dz; v[0] *= 0.9; v[1] *= 0.9; v[2] *= 0.9; }
    RIG.cam[i * 3] = c[0]; RIG.cam[i * 3 + 1] = c[1]; RIG.cam[i * 3 + 2] = c[2];
    RIG.look[i * 3] = l[0]; RIG.look[i * 3 + 1] = l[1]; RIG.look[i * 3 + 2] = l[2];
    // lantern pendulum driven by longitudinal acceleration, centripetal + bank, and runner jolts
    const vs = TL.speedAt(T), along = (TL.speedAt(T + 0.01) - TL.speedAt(T - 0.01)) / 0.02;
    const kappa = TL.TRACK.curvature(s);
    const latAcc = vs * vs * kappa + (TL.lateralVelAt(T + 0.01) - TL.lateralVelAt(T - 0.01)) / 0.02;
    const jolt = 1.8 * TL.noise1(s * 1.7, 41) * clamp(vs / 20, 0, 1.5) + (Math.abs(T - TL.EVENTS.breakout) < 0.05 ? -60 : 0);
    const pa = -(g / L) * Math.sin(pp) - damp * pv - (along + jolt) / L * Math.cos(pp);
    const ra = -(g / L) * Math.sin(rp) - damp * rv - latAcc / L * Math.cos(rp);
    pv += pa * RIG_DT; pp += pv * RIG_DT; rv += ra * RIG_DT; rp += rv * RIG_DT;
    RIG.pend[i * 2] = clamp(pp, -0.7, 0.7); RIG.pend[i * 2 + 1] = clamp(rp, -0.7, 0.7);
  }
}
function rigSample(arr, T, dim, out) {
  const f = clamp(T / RIG_DT, 0, RIG.n - 1.0001), i = Math.floor(f), t = f - i;
  for (let k = 0; k < dim; k++) out[k] = arr[i * dim + k] + (arr[(i + 1) * dim + k] - arr[i * dim + k]) * t;
  return out;
}

const _camRel = [0, 0, 0], _lookRel = [0, 0, 0];
/** Places the cinematic camera for time T (sled pose given). Returns the look-at point. */
function placeCinematicCamera(T, pose) {
  rigSample(RIG.cam, T, 3, _camRel); rigSample(RIG.look, T, 3, _lookRel);
  const sp = pose.pos;
  // breathing / handheld sway (≤ 1.5 cm, ≤ 0.15°) and the breakout shake (≤ 8 cm over 0.4 s)
  let sx = 0.012 * TL.noise1(T * 0.9, 101), sy = 0.012 * TL.noise1(T * 0.8, 102), sz = 0.008 * TL.noise1(T * 0.7, 103);
  const ub = (T - TL.EVENTS.breakout) / 0.4;
  if (ub >= 0 && ub < 1) { const a = 0.08 * (1 - ub) * (1 - ub); sx += a * TL.noise1(T * 31, 104); sy += a * TL.noise1(T * 29, 105); sz += a * 0.5 * TL.noise1(T * 27, 106); }
  for (const tc of TL.EVENTS.wallCracks) { const u = (T - tc) / 0.35; if (u >= 0 && u < 1) { const a = 0.015 * (1 - u); sx += a * TL.noise1(T * 33, 107); sy += a * TL.noise1(T * 37, 108); } }
  for (const f of TL.EVENTS.icicleFalls) { const u = (T - f.hit) / 0.3; if (u >= 0 && u < 1) { const a = 0.01 * (1 - u); sy += a * TL.noise1(T * 35, 109); } }
  camera.position.set(sp[0] + _camRel[0] + sx, sp[1] + _camRel[1] + sy, sp[2] + _camRel[2] + sz);
  const look = new THREE.Vector3(sp[0] + _lookRel[0], sp[1] + _lookRel[1], sp[2] + _lookRel[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
  const rollW = smoothstep(17.5, 19.5, T) * (1 - smoothstep(31, 33, T));
  const roll = 0.7 * TL.bankDegAt(T) * D2R * rollW + 0.15 * D2R * TL.noise1(T * 0.6, 110);
  camera.rotateZ(-roll);
  camera.fov = fovAt(T); camera.aspect = OUT_W / OUT_H; camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return look;
}
function pendulumAt(T, out = [0, 0]) { return rigSample(RIG.pend, T, 2, out); }
