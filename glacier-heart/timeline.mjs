// =====================================================================================
// GLACIER HEART — timeline.mjs
// Shared, dependency-free maths used by the page (visuals), mix_audio.mjs (audio cues)
// and render.mjs. Everything here is a pure function of its inputs: no clocks, no
// unseeded randomness. Coordinates: Y up, travel toward −Z, lake surface y = 0.
// =====================================================================================

export const FPS = 30;
export const FRAMES = 1800;
export const DURATION = 60;
export const SEED = 0x61AC1E;

// ------------------------------------------------------------------ PRNG & hash noise
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Integer hash → [0,1). Accepts up to three integer keys. */
export function hash(a, b = 0, c = 0) {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9E3779B1) ^ SEED) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
/** Smooth 1D value noise in [-1,1]. */
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const a = hash(i, seed) * 2 - 1, b = hash(i + 1, seed) * 2 - 1;
  return a + (b - a) * smooth(f);
}
/** Smooth 2D value noise in [-1,1]. */
export function noise2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = smooth(fx), sy = smooth(fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy) * 2 - 1;
}
/** Smooth 3D value noise in [-1,1]. */
export function noise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const sx = smooth(x - ix), sy = smooth(y - iy), sz = smooth(z - iz);
  const L = (dx, dy, dz) => hash(ix + dx + Math.imul(iz + dz, 7919), iy + dy, seed);
  const lerp = (a, b, t) => a + (b - a) * t;
  const v0 = lerp(lerp(L(0, 0, 0), L(1, 0, 0), sx), lerp(L(0, 1, 0), L(1, 1, 0), sx), sy);
  const v1 = lerp(lerp(L(0, 0, 1), L(1, 0, 1), sx), lerp(L(0, 1, 1), L(1, 1, 1), sx), sy);
  return lerp(v0, v1, sz) * 2 - 1;
}
export function fbm1(x, seed = 0, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise1(x * f, seed + i * 17); f *= 2; a *= 0.5; } return s; }
export function fbm2(x, y, seed = 0, oct = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f, seed + i * 31); f *= 2.03; a *= 0.5; } return s; }
export function fbm3(x, y, z, seed = 0, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f, seed + i * 13); f *= 2.01; a *= 0.5; } return s; }

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const easeInOut = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ PCHIP (Fritsch–Carlson)
/** Monotone cubic interpolant through (xs, ys). Returns f with f.d(x) = derivative. */
export function pchip(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  // one-sided three-point end slopes (shape preserving)
  const endSlope = (h0, h1, d0, d1) => {
    let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (Math.sign(s) !== Math.sign(d0)) s = 0; else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(s) > Math.abs(3 * d0)) s = 3 * d0;
    return s;
  };
  if (n > 2) { m[0] = endSlope(h[0], h[1], d[0], d[1]); m[n - 1] = endSlope(h[n - 2], h[n - 3], d[n - 2], d[n - 3]); }
  else { m[0] = m[1] = d[0]; }
  const seg = (x) => { let i = 0; if (x <= xs[0]) return 0; if (x >= xs[n - 1]) return n - 2; let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; } i = lo; return i; };
  const f = (x) => {
    if (x <= xs[0]) return ys[0] + m[0] * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1] + m[n - 1] * (x - xs[n - 1]);
    const i = seg(x), t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
  };
  f.d = (x) => {
    if (x <= xs[0]) return m[0];
    if (x >= xs[n - 1]) return m[n - 1];
    const i = seg(x), t = (x - xs[i]) / h[i], t2 = t * t;
    return ((6 * t2 - 6 * t) * ys[i] + (3 * t2 - 4 * t + 1) * h[i] * m[i] + (-6 * t2 + 6 * t) * ys[i + 1] + (3 * t2 - 2 * t) * h[i] * m[i + 1]) / h[i];
  };
  return f;
}
/** Cosine-eased keyframe curve (zero slope at every key): used for bank and camera keys. */
export function keyCurve(keys) {
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const [x0, y0] = keys[i], [x1, y1] = keys[i + 1];
      if (x <= x1) { const t = (x - x0) / (x1 - x0); return y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos(Math.PI * t)); }
    }
    return keys[keys.length - 1][1];
  };
}

// ------------------------------------------------------------------ TRACK (centripetal Catmull–Rom)
// Marker control points from the spec plus a few intermediate points (marked "·") tuned so the
// section arc lengths land within ±15 % of the table. Lake points use y = 0 (the ice surface; the
// spec's 0.15 is the sled's runner height which the sled pose adds itself).
export const CONTROL_POINTS = [
  [0, 38, 40],            // · lead-in (behind the start, keeps the tangent at s=0 straight)
  [0, 38, 0],             // A start (s = 0)
  [3, 37.6, -40],
  [-4, 36.5, -78],        // A end ≈ s 80
  [-8.2, 35.5, -100],     // · cave mouth ≈ s 84
  [-10, 34, -125],
  [-6, 31, -185],
  [0, 28, -250],          // B end ≈ s 260
  [9, 25.6, -290],
  [22, 23, -330],
  [20, 20, -380],
  [4, 17.5, -420],
  [-16, 15, -455],
  [-20, 13, -495],
  [-10, 11.5, -528],
  [0, 10.5, -555],        // C end ≈ s 570
  [0, 8, -625],
  [0, 6.5, -705],         // D end: exit portal ≈ s 722
  [0, 6.2, -722.5],       // · thin ice wall ≈ s 740
  [0, 0.9, -770],         // ramp
  [-12, 0, -840],
  [10, 0, -915],
  [0, 0, -985],           // F start ≈ s 980
  [0, 0, -1015],
  [0, 0, -1060],          // · run-out (PLAY mode end and camera look-ahead)
  [0, 0, -1120],          // · tail
];

function catmullCentripetal(p0, p1, p2, p3, t) {
  const d = (a, b) => Math.max(1e-4, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 0.5));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const tt = t1 + (t2 - t1) * t;
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const A1 = (t1 - tt) / (t1 - t0) * p0[k] + (tt - t0) / (t1 - t0) * p1[k];
    const A2 = (t2 - tt) / (t2 - t1) * p1[k] + (tt - t1) / (t2 - t1) * p2[k];
    const A3 = (t3 - tt) / (t3 - t2) * p2[k] + (tt - t2) / (t3 - t2) * p3[k];
    const B1 = (t2 - tt) / (t2 - t0) * A1 + (tt - t0) / (t2 - t0) * A2;
    const B2 = (t3 - tt) / (t3 - t1) * A2 + (tt - t1) / (t3 - t1) * A3;
    out[k] = (t2 - tt) / (t2 - t1) * B1 + (tt - t1) / (t2 - t1) * B2;
  }
  return out;
}

export const TRACK_DS = 0.25; // resample step (m)

/** Builds the arc-length parametrised track. s = 0 at CONTROL_POINTS[1]. */
export function buildTrack() {
  const cp = CONTROL_POINTS;
  const dense = []; const SUB = 400;
  for (let i = 0; i < cp.length - 1; i++) {
    const p0 = cp[Math.max(0, i - 1)], p1 = cp[i], p2 = cp[i + 1], p3 = cp[Math.min(cp.length - 1, i + 2)];
    const P0 = i === 0 ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1], 2 * p1[2] - p2[2]] : p0;
    const P3 = i + 2 >= cp.length ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1], 2 * p2[2] - p1[2]] : p3;
    for (let j = 0; j < SUB; j++) dense.push({ p: catmullCentripetal(P0, p1, p2, P3, j / SUB), cp: j === 0 ? i : -1 });
  }
  dense.push({ p: cp[cp.length - 1].slice(), cp: cp.length - 1 });
  // cumulative length
  const cum = [0];
  for (let i = 1; i < dense.length; i++) { const a = dense[i - 1].p, b = dense[i].p; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
  const cpIndexDense = []; dense.forEach((d, i) => { if (d.cp >= 0) cpIndexDense[d.cp] = i; });
  const s0 = cum[cpIndexDense[1]]; // s = 0 at the first real control point
  const cpS = cpIndexDense.map((i) => cum[i] - s0);
  const sMin = -s0, sMax = cum[cum.length - 1] - s0;
  const N = Math.floor((sMax - sMin) / TRACK_DS) + 1;
  const pos = new Float64Array(N * 3);
  let j = 0;
  for (let k = 0; k < N; k++) {
    const target = sMin + k * TRACK_DS + s0;
    while (j < cum.length - 2 && cum[j + 1] < target) j++;
    const t = (target - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
    const a = dense[j].p, b = dense[j + 1].p;
    pos[k * 3] = a[0] + (b[0] - a[0]) * t; pos[k * 3 + 1] = a[1] + (b[1] - a[1]) * t; pos[k * 3 + 2] = a[2] + (b[2] - a[2]) * t;
    // the lake is perfectly flat: no spline wobble below or above the ice at y = 0
    if (pos[k * 3 + 2] < -760) { const z = pos[k * 3 + 2]; pos[k * 3 + 1] = z < -830 ? 0 : Math.max(0, pos[k * 3 + 1]) * smoothstep(-830, -800, z); }
  }
  // tangents (central differences over ±2 m) and a horizontal right vector
  const tan = new Float64Array(N * 3), right = new Float64Array(N * 3), up = new Float64Array(N * 3);
  const W = 8;
  for (let k = 0; k < N; k++) {
    const a = Math.max(0, k - W), b = Math.min(N - 1, k + W);
    let tx = pos[b * 3] - pos[a * 3], ty = pos[b * 3 + 1] - pos[a * 3 + 1], tz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
    tan[k * 3] = tx; tan[k * 3 + 1] = ty; tan[k * 3 + 2] = tz;
    // right = tangent × worldUp, normalised (horizontal)
    let rx = -tz, rz = tx; const rl = Math.hypot(rx, rz); rx /= rl; rz /= rl;
    right[k * 3] = rx; right[k * 3 + 1] = 0; right[k * 3 + 2] = rz;
    // up = right × tangent
    up[k * 3] = 0 * tz - rz * ty; up[k * 3 + 1] = rz * tx - rx * tz; up[k * 3 + 2] = rx * ty - 0 * tx;
  }
  const idx = (s) => clamp((s - sMin) / TRACK_DS, 0, N - 1.000001);
  const sampleArr = (arr, s, out = [0, 0, 0]) => {
    const f = idx(s), i = Math.floor(f), t = f - i;
    for (let c = 0; c < 3; c++) out[c] = arr[i * 3 + c] + (arr[(i + 1) * 3 + c] - arr[i * 3 + c]) * t;
    return out;
  };
  const track = {
    sMin, sMax, N, pos, tan, right, up, cpS,
    point: (s, o) => sampleArr(pos, s, o),
    tangent: (s, o) => { const v = sampleArr(tan, s, o); const l = Math.hypot(v[0], v[1], v[2]); v[0] /= l; v[1] /= l; v[2] /= l; return v; },
    rightV: (s, o) => { const v = sampleArr(right, s, o); const l = Math.hypot(v[0], v[1], v[2]); v[0] /= l; v[1] /= l; v[2] /= l; return v; },
    upV: (s, o) => { const v = sampleArr(up, s, o); const l = Math.hypot(v[0], v[1], v[2]); v[0] /= l; v[1] /= l; v[2] /= l; return v; },
    /** signed horizontal curvature (1/m): positive = turning right */
    curvature: (s) => {
      const a = sampleArr(tan, s - 3), b = sampleArr(tan, s + 3);
      const ha = Math.atan2(a[0], -a[2]), hb = Math.atan2(b[0], -b[2]);
      let dh = hb - ha; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      return dh / 6;
    },
    /** nearest s to a world point (local search around a guess) */
    nearestS: (x, y, z, guess, range = 40) => {
      let best = guess, bd = Infinity;
      for (let s = guess - range; s <= guess + range; s += 0.5) { const p = sampleArr(pos, s); const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < bd) { bd = d; best = s; } }
      for (let s = best - 0.5; s <= best + 0.5; s += 0.05) { const p = sampleArr(pos, s); const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < bd) { bd = d; best = s; } }
      return best;
    },
  };
  return track;
}

export const TRACK = buildTrack();

// Nominal (spec) arc length → true arc length of this track, piecewise linear through anchors.
// Anchors tie the spec's section boundaries to the corresponding marker control points.
const cpAt = (z) => TRACK.cpS[CONTROL_POINTS.findIndex((c) => c[2] === z)];
const NOMINAL_ANCHORS = [
  [0, 0],
  [80, cpAt(-78)],
  [84, cpAt(-78) + 4.0],
  [260, cpAt(-250)],
  [570, cpAt(-555)],
  [722, cpAt(-705)],
  [740, cpAt(-722.5)],
  [775, cpAt(-770) + 14],
  [980, cpAt(-985)],
  [1015, cpAt(-1015)],
  [1120, cpAt(-1120)],
];
export function S(nominal) {
  const A = NOMINAL_ANCHORS;
  if (nominal <= A[0][0]) return nominal;
  for (let i = 0; i < A.length - 1; i++) if (nominal <= A[i + 1][0]) return lerp(A[i][1], A[i + 1][1], (nominal - A[i][0]) / (A[i + 1][0] - A[i][0]));
  return A[A.length - 1][1] + (nominal - A[A.length - 1][0]);
}

// ------------------------------------------------------------------ key places (true arc length)
export const PLACES = {
  mouth: S(84),               // cave mouth plane
  hallEnd: S(260),
  tunnelEnd: S(570),
  chamberCenter: S(646),
  exitPortal: S(722),
  wall: S(740),               // thin ice wall (breakout)
  rampFoot: S(775),
  glideStart: S(980),
  end: S(1015),
  moulins: [S(120), S(165), S(215)],
  bends: [S(346), S(437), S(516)],
};
export const SECTIONS = [
  { id: 'A', name: 'Glacier approach', s0: 0, s1: S(80) },
  { id: 'B', name: 'Cave mouth + hall', s0: S(80), s1: S(260) },
  { id: 'C', name: 'Banked tunnel', s0: S(260), s1: S(570) },
  { id: 'D', name: 'Crystal chamber', s0: S(570), s1: S(722) },
  { id: 'E', name: 'Ice gate, breakout, lake', s0: S(722), s1: S(980) },
  { id: 'F', name: 'Glide and pull-back', s0: S(980), s1: S(1015) },
];
export function sectionAt(s) { for (const sec of SECTIONS) if (s < sec.s1) return sec.id; return 'F'; }

// ------------------------------------------------------------------ distance s(T)
const S_KEYS = [[0, 0], [6, 80], [18, 260], [32, 570], [44, 730], [44.6, 740], [54, 980], [57, 1015]];
const sOfT = pchip(S_KEYS.map((k) => k[0]), S_KEYS.map((k) => S(k[1])));
/** Arc length along the track at cinematic time T (holds after 57 s). */
export function sAt(T) { if (T >= 57) return sOfT(57); return sOfT(Math.max(0, T)); }
export function speedAt(T) { if (T >= 57 || T < 0) return T < 0 ? sOfT.d(0) : 0; return sOfT.d(T); }
/** Inverse of sAt (bisection). */
export function tAtS(s) {
  let lo = 0, hi = 57;
  if (s <= 0) return 0; if (s >= sAt(57)) return 57;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (sAt(m) < s) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// ------------------------------------------------------------------ shards, lateral weave, bank
export const SHARDS = [
  [9.5, 1.2], [12.0, -1.5], [14.5, 0.8], [16.8, -1.0], [20.5, -0.8], [23.0, 1.3], [25.5, 0.2], [28.0, -1.4],
  [30.5, 0.6], [35.0, -1.2], [38.5, 1.5], [41.5, -0.5], [47.5, 2.0], [49.5, -2.2], [51.5, 1.5], [53.2, 0.0],
].map(([T, lateral], i) => ({ id: i + 1, T, lateral }));

// Weave through every shard; extra keys keep it calm at the breakout (wall hit near the centre).
const LAT_KEYS = [[0, 0], [5.5, 0], ...SHARDS.filter((s) => s.T < 44).map((s) => [s.T, s.lateral]), [43.6, 0], [44.6, 0], ...SHARDS.filter((s) => s.T > 44).map((s) => [s.T, s.lateral]), [56, 0], [60, 0]];
const latCurve = pchip(LAT_KEYS.map((k) => k[0]), LAT_KEYS.map((k) => k[1]));
export function lateralAt(T) { return latCurve(clamp(T, 0, 60)); }
export function lateralVelAt(T) { return latCurve.d(clamp(T, 0, 60)); }

export const BANK_PEAKS = [21.9, 26.0, 29.6];
const BANK_KEYS = [[18, 0], [21.9, 24], [24, 0], [26.0, -26], [28, 0], [29.6, 14], [32, 0]];
const bankDesign = keyCurve(BANK_KEYS);
/** Bank angle in degrees (positive = right-hand lean) by cinematic time. */
export function bankDegAt(T) {
  let b = 0;
  if (T > 18 && T < 32) b = bankDesign(T);
  // small ±3° sway elsewhere, faded in/out around the designed section
  const swayW = 1 - smoothstep(17, 18.5, T) + smoothstep(31.5, 33, T);
  b += 3 * clamp(swayW, 0, 1) * noise1(T * 0.35, 77) * (T > 44.6 ? 0.8 : 1);
  return b;
}
/** Bank by arc length (the track cross-section rolls with this). */
export function bankDegAtS(s) { return bankDegAt(tAtS(s)); }

// ------------------------------------------------------------------ fixed events
export const EVENTS = {
  mouthSled: 6.2, mouthCamera: 6.7,
  lightShafts: [9.3, 12.2, 15.3],
  bankPeaks: BANK_PEAKS,
  icicleFalls: [{ id: 'F1', detach: 35.85, hit: 36.2, side: -3.0 }, { id: 'F2', detach: 40.7, hit: 41.0, side: 2.5 }],
  wallCracks: [41.8, 42.9, 43.8],
  wallGlow: 44.3,
  breakout: 44.6,
  hudIn: [1.0, 2.0], hudOut: [53.5, 54.5],
  fade: [56.6, 57.0],
  title: 57.4, titleFull: 58.6, credit: 58.6, creditFull: 59.4,
};

/** Number of shards collected by time T. */
export function shardsCollected(T) { let n = 0; for (const s of SHARDS) if (s.T <= T + 1e-9) n++; return n; }

// ------------------------------------------------------------------ exposure (pre tone-mapping)
const EXPO_KEYS = [[0, 0.9], [5, 1.0], [6.3, 0.9], [6.9, 0.5], [7.6, 1.15], [18, 1.2], [32, 1.1], [40, 1.0], [44.3, 0.75], [44.6, 2.2], [46, 1.0], [54, 1.0], [56.6, 1.0]];
const expoCurve = pchip(EXPO_KEYS.map((k) => k[0]), EXPO_KEYS.map((k) => k[1]));
export function exposureAt(T) {
  // the flash: an instant rise at 44.6 and a decay to 1.0 by 46 s
  if (T >= 44.6 && T < 46) { const u = (T - 44.6) / 1.4; return 1.0 + 1.2 * Math.pow(1 - u, 2.2); }
  if (T > 44.3 && T < 44.6) return lerp(0.75, 0.8, (T - 44.3) / 0.3);
  return expoCurve(clamp(T, 0, 56.6));
}
/** Picture fade (1 = full picture, 0 = black) for the 56.6–57.0 fade to black (ease-in). */
export function pictureFadeAt(T) { if (T <= 56.6) return 1; if (T >= 57.0) return 0; const u = (T - 56.6) / 0.4; return 1 - u * u; }

// ------------------------------------------------------------------ cross-section of the cave
/** Cave cross-section dimensions at arc length s: W = profile half-width (m), Yc = springline
 *  height, H = ceiling height above the floor line, floorHW = flat-floor half-width. Returns
 *  null outside the cave. */
export function caveProfile(s) {
  const P = PLACES;
  if (s < P.mouth - 6 || s > P.wall + 0.5) return null;
  let floorHW, H;
  if (s < P.hallEnd) {
    // entrance hall: mouth arch (16 m wide, 9 m high) widening into a vault, tapering to the tunnel
    const u = (s - P.mouth) / (P.hallEnd - P.mouth);
    const vault = Math.sin(Math.PI * clamp(u * 1.15, 0, 1));
    floorHW = lerp(7.2, 3.3, smoothstep(0.62, 1.0, u)) + 3.4 * vault * (1 - smoothstep(0.55, 0.95, u));
    H = lerp(9, 5.6, smoothstep(0.6, 1.0, u)) + 4.6 * vault * (1 - smoothstep(0.5, 0.95, u));
    if (s < P.mouth + 2) { floorHW = 7.2; H = 9; }
  } else if (s < P.tunnelEnd) {
    floorHW = 3.2 + 0.25 * noise1(s * 0.05, 5); H = 5.5 + 0.4 * noise1(s * 0.04, 9);
    const e = smoothstep(P.tunnelEnd - 8, P.tunnelEnd, s); floorHW = lerp(floorHW, 4.2, e); H = lerp(H, 7, e);
  } else if (s < P.exitPortal) {
    // crystal chamber: elongated dome, ~16 m radius / 14 m high in the middle
    const half = (P.exitPortal - P.tunnelEnd) / 2, c = P.tunnelEnd + half;
    const d = Math.abs(s - c) / half;
    const k = Math.pow(clamp(1 - Math.pow(d, 5), 0, 1), 0.5);
    floorHW = Math.max(3.4, 14.0 * k); H = Math.max(5.2, 14.0 * Math.pow(k, 0.8));
  } else {
    // gate passage to the thin ice wall
    floorHW = 3.0; H = 4.6;
  }
  const W = floorHW * 1.18;
  const Yc = Math.min(H * 0.45, 2.6);
  return { W, Yc, H, floorHW };
}
/** Floor height (above the floor line) at lateral offset x for profile p (superellipse floor). */
export function floorHeightAt(p, x) {
  if (!p) return 0;
  const r = clamp(Math.abs(x) / p.W, 0, 0.999);
  return p.Yc - p.Yc * Math.pow(1 - r * r * r * r, 0.25);
}
/** Closed profile curve point for angle a ∈ [-π/2, 3π/2): a = -π/2 floor centre, 0 right wall,
 *  π/2 ceiling, π left wall. Returns [x (right), y (up)] in the banked section frame. */
export function profilePoint(p, a) {
  const c = Math.cos(a), sn = Math.sin(a);
  if (sn < 0) {
    const x = p.W * Math.sign(c) * Math.sqrt(Math.abs(c));
    const y = p.Yc - p.Yc * Math.sqrt(Math.abs(sn));
    return [x, y];
  }
  return [p.W * c, p.Yc + (p.H - p.Yc) * sn];
}
export function inCave(s) { return s >= PLACES.mouth && s <= PLACES.wall; }

// ------------------------------------------------------------------ sled pose (pure function of T)
const _v = [0, 0, 0];
/** Returns the sled pose at T: position (runner contact centre on the floor), basis vectors
 *  (fwd, right, up, already banked), bank/pitch/roll extras. */
export function sledPose(T, latOverride) {
  const s = sAt(T);
  const lat = latOverride ?? lateralAt(T);
  const p = TRACK.point(s), t = TRACK.tangent(s), r = TRACK.rightV(s), u = TRACK.upV(s);
  const bank = bankDegAt(T) * Math.PI / 180;
  // banked section frame: rotate right/up about the tangent by the bank (positive = right side down)
  const cb = Math.cos(bank), sb = Math.sin(bank);
  const R = [r[0] * cb - u[0] * sb, r[1] * cb - u[1] * sb, r[2] * cb - u[2] * sb];
  const U = [u[0] * cb + r[0] * sb, u[1] * cb + r[1] * sb, u[2] * cb + r[2] * sb];
  const prof = caveProfile(s);
  const fh = floorHeightAt(prof, lat);
  const pos = [p[0] + R[0] * lat + U[0] * fh, p[1] + R[1] * lat + U[1] * fh, p[2] + R[2] * lat + U[2] * fh];
  // suspension feel: tiny pitch / roll / bounce from hash noise of s
  const v = speedAt(T);
  const amp = clamp(v / 25, 0.2, 1.2);
  const susPitch = 0.6 * amp * noise1(s * 0.9, 11) * Math.PI / 180;
  const susRoll = 0.5 * amp * noise1(s * 1.1, 13) * Math.PI / 180;
  const yaw = clamp(lateralVelAt(T) / Math.max(4, v), -0.2, 0.2) * 0.8; // slight yaw from lateral motion
  return { T, s, lat, pos, fwd: t, right: R, up: U, bank, susPitch, susRoll, yaw, speed: v };
}
