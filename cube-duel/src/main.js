// main.js — CUBE DUEL app: wires the logic engine, the solver worker, the renderer and the UI.
// Every number on screen (moves, timers, stages, verified badges) is derived from real state.

import * as THREE from 'three';
import { CubeState, parseMoves, invertMoves, movesToString, wrongStickers, SOLVED_FACELETS } from './cube-state.js';
import { runSelfTests } from './selftest.js';
import { STAGES, ALGS } from './solver-human.js';
import { quickScramble, makeRng } from './scramble.js';
import { validateFacelets } from './validate.js';
import { createRenderer, buildEnvironment, Stage } from './render/scene.js';
import { CubeView } from './render/animation.js';
import { OrbitRig } from './render/camera.js';
import { AudioEngine, renderOfflineWav } from './render/audio.js';
import { PanelUI, formatTime, escapeHtml } from './ui/panel.js';
import { PaintNet } from './ui/paint.js';
import { Director } from './film.js';

/* global __WORKER_SRC__ */
export const MODEL_NAME = 'Claude Opus 5.5';
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const FILM = params.has('film') ? (params.get('aspect') || params.get('film') || 'landscape') : null;
const FILM_ASPECT = FILM && FILM.startsWith('p') ? 'portrait' : FILM ? 'landscape' : null;
const CAPTURE = params.has('capture');
const BASE_TURN = 0.34; // seconds per turn at 1x
const SCRAMBLE_TURN = 0.085;

// ---------------------------------------------------------------- renderer + scene
const canvas = $('#gl');
const renderer = createRenderer(canvas, { preserveDrawingBuffer: CAPTURE });
if (CAPTURE) renderer.setPixelRatio(1);
const env = buildEnvironment(renderer);
const SIDES = ['human', 'machine'];
const stages = { human: new Stage(env), machine: new Stage(env) };
const views = { human: new CubeView(), machine: new CubeView() };
for (const s of SIDES) stages[s].setCube(views[s]);
const rig = new OrbitRig();
if (!FILM) rig.attach(canvas);
const audio = new AudioEngine();

// ---------------------------------------------------------------- worker
const worker = new Worker(URL.createObjectURL(new Blob([__WORKER_SRC__], { type: 'text/javascript' })), { type: 'module' });
let reqId = 0;
const pending = new Map();
function ask(msg) {
  return new Promise((res, rej) => { const id = ++reqId; pending.set(id, { res, rej }); worker.postMessage({ ...msg, id }); });
}
let tablesReady = false;
let tablesReadyResolve;
const tablesReadyP = new Promise((r) => { tablesReadyResolve = r; });
let stressListener = null;
worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'progress') onTableProgress(m.pct, m.label);
  else if (m.type === 'tables') onTablesReady(m);
  else if (m.type === 'stressRow' || m.type === 'stressDone') stressListener?.(m);
  else if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    if (m.type === 'error') p.rej(new Error(m.message)); else p.res(m);
  } else if (m.type === 'error') toast(m.message, true);
};
worker.onerror = (e) => toast('Worker error: ' + e.message, true);
worker.postMessage({ type: 'init', cache: !CAPTURE && !params.has('nocache') });

// ---------------------------------------------------------------- players
class Player {
  constructor(side) {
    this.side = side;
    this.view = views[side];
    this.ui = new PanelUI($(`#panel-${side}`));
    this.view.onTurnStart = (m, dur, meta) => this.turnStart(m, dur, meta);
    this.view.onTurnEnd = (m, meta) => this.turnEnd(m, meta);
    this.reset();
  }
  reset() {
    this.moves = []; this.index = 0; this.done = 0; this.active = -1; this.elapsed = 0;
    this.start = null; this.logic = new CubeState(); this.verified = null; this.info = null;
    this.ui.clearVerify();
  }
  load(start, moves, info) {
    this.start = start.clone(); this.logic = start.clone();
    this.moves = moves; this.info = info; this.index = 0; this.done = 0; this.active = -1; this.elapsed = 0; this.verified = null;
    this.ui.clearVerify();
  }
  get finished() { return this.moves && this.done === this.moves.length && this.index === this.moves.length && !this.view.busy; }
  queueNext(duration) {
    if (this.index >= this.moves.length) return false;
    const i = this.index++;
    this.view.enqueue(this.moves[i].move, duration, { solve: true, i, side: this.side });
    return true;
  }
  queueBack(duration) {
    if (this.index === 0 || this.view.busy) return false;
    const i = --this.index;
    this.view.enqueue(invertMoves(this.moves[i].move)[0], duration, { solve: true, i, back: true, side: this.side });
    this.verified = null; this.ui.clearVerify();
    return true;
  }
  turnStart(m, dur, meta) {
    if (meta?.solve) this.active = meta.i;
    if (!meta?.silent) app.sound(m.face, dur, this.side);
  }
  turnEnd(m, meta) {
    // Only solve moves advance the logic copy: it is loaded already scrambled (scramble turns that
    // are still animating when the solution arrives must not be applied twice).
    if (meta?.solve) this.logic.applyMove(m);
    if (meta?.solve) { this.done = meta.back ? meta.i : meta.i + 1; this.active = -1; }
  }
  /** Logic verification + render read-back. */
  verify() {
    const check = this.start.normalized().apply(this.moves.map((x) => x.move));
    const wrong = wrongStickers(check);
    const rb = this.view.readFacelets();
    const logicF = this.logic.facelets();
    let diff = 0;
    for (let i = 0; i < 54; i++) if (rb.facelets[i] !== logicF[i]) diff++;
    const renderOk = rb.bad === 0 && diff === 0;
    this.verified = { wrong, renderOk, renderDetail: renderOk ? '' : `${diff} differ` };
    this.ui.showVerify(this.verified, true);
    return this.verified;
  }
}
const players = { human: new Player('human'), machine: new Player('machine') };

// ---------------------------------------------------------------- app state
const app = {
  phase: 'idle', // idle | scrambling | thinking | ready | playing | paused | done
  playing: false,
  speed: 1,
  scramble: [], scrambleKind: '', scrState: new CubeState(),
  solutions: null, solveToken: 0,
  clock: 0, // app time (s), wall or film-fixed
  director: null,
  audioEvents: [],
  muted: false,
  sound(face, dur, side) {
    const gain = Math.min(1, Math.sqrt(Math.max(dur, 0.02) / 0.16)) * (side === 'scramble' ? 0.7 : 0.85);
    const pan = FILM_ASPECT === 'portrait' ? 0 : side === 'human' ? -0.35 : side === 'machine' ? 0.35 : 0;
    if (this.director) { this.audioEvents.push({ t: this.clock, type: 'click', face, gain, pan }); return; }
    audio.click(face, gain, pan);
  },
  chord(gain = 1, root = 261.63) {
    if (this.director) { this.audioEvents.push({ t: this.clock, type: 'chord', gain, root }); return; }
    audio.chord(gain, root);
  },
};
window.__app = app;

function turnDuration() { return BASE_TURN / app.speed; }

// ---------------------------------------------------------------- UI helpers
let toastTimer = 0;
function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg; t.classList.toggle('bad', bad); t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), bad ? 6000 : 3200);
}

function setScrambleText(moves, kind, doneCount = -1) {
  const el = $('#scrambleText');
  if (!moves.length) el.textContent = 'solved: press Scramble';
  else if (doneCount < 0) el.textContent = movesToString(moves);
  else el.innerHTML = moves.map((m, i) => (i < doneCount ? `<span class="done">${m}</span>` : m)).join(' ');
  $('#scrambleKind').textContent = kind ? `· ${kind}` : '';
}

const TABLE_LABEL = {
  twistMove: ['move table', 'corner twist · 2187 × 18'], flipMove: ['move table', 'edge flip · 2048 × 18'],
  sliceMove: ['move table', 'UD-slice · 495 × 18'], cpermMove: ['move table', 'corner permutation · 40320 × 10'],
  epermMove: ['move table', 'edge permutation · 40320 × 10'], spermMove: ['move table', 'slice permutation · 24 × 10'],
  pruneTwistSlice: ['pruning table', 'twist × slice · 1,082,565'], pruneFlipSlice: ['pruning table', 'flip × slice · 1,013,760'],
  pruneCPermSPerm: ['pruning table', 'corner perm × slice perm · 967,680'], pruneEPermSPerm: ['pruning table', 'edge perm × slice perm · 967,680'],
  done: ['tables', 'saving'],
};
function onTableProgress(pct, label) {
  const pu = players.machine.ui;
  pu.setBuild(pct);
  const [a, b] = TABLE_LABEL[label] || ['tables', label];
  pu.setCaption('Tables', `building tables… ${pct}%`, `<b>${a}</b>${b}`);
  $('#tablesBadge').textContent = `TABLES ${pct}%`;
}
function onTablesReady(m) {
  tablesReady = true;
  players.machine.ui.setBuild(null);
  const txt = m.source === 'cache' ? `TABLES · CACHED ${Math.round(m.ms)} MS` : `TABLES · BUILT ${(m.ms / 1000).toFixed(1)} S`;
  $('#tablesBadge').textContent = txt;
  $('#tablesBadge').className = 'badge ok';
  $('#tablesBadge').title = m.source === 'cache' ? 'Move and pruning tables loaded from IndexedDB' : `Built in the worker${m.cached ? ' and cached in IndexedDB' : ''}`;
  if (app.phase === 'idle') players.machine.ui.setCaption('Search', 'ready', 'two-phase IDA* · 1.5 s budget');
  updateButtons();
  tablesReadyResolve();
}

// ---------------------------------------------------------------- duel flow
function resetAll() {
  app.solveToken++;
  app.playing = false; app.phase = 'idle';
  for (const s of SIDES) { views[s].reset(); players[s].reset(); }
  app.scramble = []; app.scrState = new CubeState(); app.solutions = null;
  setScrambleText([], '');
  $('#scoreboard').classList.add('hidden');
  document.body.classList.remove('scored');
  players.human.ui.setCaption(`Stage 1/7`, STAGES[0], '');
  players.machine.ui.setCaption('Search', tablesReady ? 'ready' : 'building tables…', '');
  updateButtons();
}

/** Shortest whole-cube rotation sequence that re-grips the cube white-up, green-front. */
function regripFor(state) {
  if (state.isStandardOrientation()) return [];
  const toks = ['x', "x'", 'x2', 'y', "y'", 'y2', 'z', "z'", 'z2'];
  let frontier = [[]];
  for (let d = 1; d <= 3; d++) {
    const next = [];
    for (const seq of frontier) for (const t of toks) {
      const s = [...seq, t];
      if (state.clone().apply(s).isStandardOrientation()) return s;
      next.push(s);
    }
    frontier = next;
  }
  throw new Error('no re-grip found');
}

/**
 * Start a new duel from solved: animate the scramble on both cubes (plus a re-grip if slices or
 * rotations left the cube turned), then load both solutions from the worker.
 * opts: { animate=true, scrambleTurn, budgetMs, maxNodes, solutions (precomputed, film) }
 */
function beginDuel(moves, kind, opts = {}) {
  resetAll();
  const phys = new CubeState().apply(moves);
  const regrip = regripFor(phys);
  app.scramble = [...moves, ...regrip]; app.scrambleKind = kind;
  app.scrState = phys.apply(regrip);
  setScrambleText(app.scramble, kind, opts.animate === false ? -1 : 0);
  app.phase = 'scrambling';
  const dur = opts.scrambleTurn ?? SCRAMBLE_TURN;
  for (const s of SIDES) {
    if (opts.animate === false) views[s].applyInstant(app.scramble);
    else {
      moves.forEach((m, k) => views[s].enqueue(m, dur, { scramble: true, k, silent: s === 'machine' }));
      regrip.forEach((m) => views[s].enqueue(m, 0.45, { scramble: true, regrip: true, silent: true }));
    }
  }
  players.human.ui.setCaption('Stage 1/7', STAGES[0], 'planning…');
  players.machine.ui.setCaption('Search', 'searching…', 'phase 1 → G1, then phase 2 · 1.5 s budget');
  updateButtons();
  return app.solveToken;
}

/** Load the worker's answer into both players (synchronous; used directly by the film). */
function loadSolutions(res) {
  app.solutions = res;
  const start = app.scrState.clone();
  players.human.load(start, regroup(res.human.moves), { timeMs: res.human.timeMs, stageCounts: res.human.stageCounts });
  const p1 = res.machine.phase1Length;
  players.machine.load(start, res.machine.moves.map((mv, i) => ({ move: mv, phase: i < p1 ? 1 : 2, group: i < p1 ? 1 : 2 })), {
    timeMs: res.machine.timeMs, nodes: res.machine.nodes, firstMs: res.machine.firstSolutionMs, phase1: p1,
  });
  for (const s of SIDES) players[s].ui.setCount(0, players[s].moves.length);
  if (app.phase === 'scrambling') app.phase = 'thinking';
  updateButtons();
}

async function startDuel(moves, kind, opts = {}) {
  const token = beginDuel(moves, kind, opts);
  await tablesReadyP;
  if (token !== app.solveToken) return;
  try {
    const res = await ask({ type: 'solve', facelets: app.scrState.normalized().logicalFacelets(), budgetMs: opts.budgetMs ?? 1500, maxNodes: opts.maxNodes });
    if (token !== app.solveToken) return;
    loadSolutions(res);
  } catch (e) { toast(e.message, true); }
}

/** Give each algorithm execution its own ticker group (an alg can repeat back to back). */
function regroup(moves) {
  let g = 0;
  const out = [];
  let i = 0;
  while (i < moves.length) {
    const m = moves[i];
    g++;
    let j = i;
    while (j < moves.length && moves[j].alg === m.alg && moves[j].stage === m.stage) j++;
    // split runs of a repeated fixed-length algorithm
    const algLen = m.algText && ALG_LEN[m.algText] ? ALG_LEN[m.algText] : 0;
    for (let k = i; k < j; k++) {
      if (algLen && k > i && (k - i) % algLen === 0) g++;
      out.push({ ...moves[k], group: g });
    }
    i = j;
  }
  return out;
}
const ALG_LEN = Object.fromEntries(Object.values(ALGS).map((a) => [a, parseMoves(a).length]));
ALG_LEN[ALGS.cornerTrigger + ' ×2'] = 8;

function play() {
  if (!['ready', 'paused', 'playing'].includes(app.phase)) return;
  audio.resume();
  app.playing = true; app.phase = 'playing';
  updateButtons();
}
function pause() {
  if (app.phase !== 'playing') return;
  app.playing = false; app.phase = 'paused';
  updateButtons();
}
function step(dir) {
  if (!['ready', 'paused', 'playing', 'done'].includes(app.phase)) return;
  audio.resume();
  if (app.phase === 'playing') pause();
  if (app.phase === 'done') app.phase = 'paused';
  for (const s of SIDES) {
    const p = players[s];
    if (p.view.busy) continue;
    if (dir > 0) p.queueNext(0.22); else p.queueBack(0.22);
  }
  $('#scoreboard').classList.add('hidden');
  document.body.classList.remove('scored');
  updateButtons();
}

/** Manual face turn from the keyboard: extends the scramble, then re-solves. */
let manualTimer = 0;
function manualMove(tok) {
  if (['playing'].includes(app.phase)) { toast('Pause and reset before turning by hand.'); return; }
  const anyProgress = SIDES.some((s) => players[s].done > 0);
  if (anyProgress || app.phase === 'scrambling') { toast('Reset first, then turn by hand.'); return; }
  audio.resume();
  app.solveToken++;
  app.scramble.push(tok);
  for (const s of SIDES) { players[s].reset(); views[s].enqueue(tok, 0.2, { manual: true, silent: s === 'machine' }); }
  app.phase = 'scrambling';
  setScrambleText(app.scramble, 'by hand');
  clearTimeout(manualTimer);
  manualTimer = setTimeout(() => resolveCurrent('by hand'), 450);
}
async function resolveCurrent(kind) {
  const token = ++app.solveToken;
  await new Promise((r) => { const w = () => (SIDES.some((s) => views[s].busy) ? setTimeout(w, 30) : r()); w(); });
  if (token !== app.solveToken) return;
  const cur = new CubeState().apply(app.scramble);
  const extra = regripFor(cur);
  for (const s of SIDES) extra.forEach((m) => views[s].enqueue(m, 0.45, { regrip: true, silent: true }));
  app.scramble.push(...extra);
  app.scrState = cur.apply(extra);
  await tablesReadyP;
  try {
    const res = await ask({ type: 'solve', facelets: app.scrState.normalized().logicalFacelets(), budgetMs: 1500 });
    if (token !== app.solveToken) return;
    loadSolutions(res);
    setScrambleText(app.scramble, kind);
  } catch (e) { toast(e.message, true); }
}

function showScoreboard() {
  const h = players.human, m = players.machine;
  const hn = h.moves.length, mn = m.moves.length;
  const fewer = hn > 0 ? ((hn - mn) / hn) * 100 : 0;
  const row = (who, p, method, compute) => `<tr><td class="who">${who}</td><td class="n">${p.moves.length}</td><td class="n">${formatTime(p.elapsed)}</td><td class="m">${method}</td><td class="m">${compute}</td></tr>`;
  $('#scoreboard').innerHTML = `<button class="x" aria-label="Close scoreboard" onclick="this.parentNode.classList.add('hidden');document.body.classList.remove('scored')">×</button><table><tr><th></th><th>MOVES</th><th>TIME</th><th>METHOD</th><th>THINK</th></tr>
    ${row('HUMAN', h, 'Layer by layer, 7 stages', `${h.info.timeMs.toFixed(1)} ms`)}
    ${row('MACHINE', m, 'Kociemba two-phase', `${(m.info.timeMs / 1000).toFixed(2)} s`)}</table>
    <div class="delta">${hn === 0 ? 'Already solved: nothing to do' : mn <= hn ? `Machine used ${fewer.toFixed(1)}% fewer moves` : `Human used ${(((mn - hn) / mn) * 100).toFixed(1)}% fewer moves`}<span>${hn} vs ${mn} face turns, both verified on all 54 stickers</span></div>`;
  $('#scoreboard').classList.remove('hidden');
  document.body.classList.add('scored');
}

// ---------------------------------------------------------------- per-frame update
function updatePanels() {
  const h = players.human, m = players.machine;
  for (const s of SIDES) {
    const p = players[s];
    p.ui.setCount(p.done, p.moves.length);
    p.ui.setTimer(p.elapsed);
    p.ui.setTicker(p.moves, p.active, p.done, FILM ? 4 : 5, FILM ? 26 : 34);
  }
  // human stage caption + 7-segment bar, from the tags of the move being played
  if (h.moves.length || h.verified) {
    const cur = h.active >= 0 ? h.moves[h.active] : h.moves[Math.min(h.done, h.moves.length - 1)];
    const fracs = STAGES.map((st) => {
      const idx = h.moves.map((x, i) => (x.stage === st ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return h.moves.length && h.done >= firstIndexAfter(h.moves, st) ? 1 : 0;
      const n = idx.filter((i) => i < h.done).length;
      return n / idx.length;
    });
    h.ui.setSegments(fracs);
    if (h.finished && h.done === h.moves.length) {
      h.ui.setCaption('Stage 7/7', 'Solved', `<b>${h.moves.length} moves</b>all seven stages complete`);
    } else if (cur) {
      const si = STAGES.indexOf(cur.stage);
      h.ui.setCaption(`Stage ${si + 1}/7`, cur.stage, `<b>${escapeHtml(cur.alg)}</b>${escapeHtml(cur.algText || '')}`);
    }
  }
  if (m.moves.length || m.verified) {
    if (m.finished && m.done === m.moves.length) {
      m.ui.setCaption('Search', 'Solved', `<b>${m.moves.length} moves</b>best of ${m.info.nodes.toLocaleString('en-US')} nodes searched`);
    } else if (m.moves.length) {
      const cur = m.moves[m.active >= 0 ? m.active : Math.min(m.done, m.moves.length - 1)];
      m.ui.setCaption(cur.phase === 1 ? 'Phase 1/2' : 'Phase 2/2', cur.phase === 1 ? 'Reduce to G1' : 'Solve inside G1',
        cur.phase === 1 ? '<b>orient every piece</b>and gather the 4 middle-slice edges' : '<b>U, D, R2, L2, F2, B2 only</b>permute everything home');
    }
  } else if (app.phase === 'idle' && tablesReady && !FILM) {
    m.ui.setCaption('Search', 'ready', 'two-phase IDA* · 1.5 s budget');
  }
}
function firstIndexAfter(moves, stage) {
  const si = STAGES.indexOf(stage);
  const i = moves.findIndex((x) => STAGES.indexOf(x.stage) > si);
  return i < 0 ? moves.length : i;
}

function tick(dt) {
  app.clock += dt;
  if (app.director) app.director.update(app.clock, dt);
  for (const s of SIDES) views[s].update(dt);
  // scramble progress highlight
  if (app.phase === 'scrambling' || app.phase === 'thinking') {
    const v = views.human;
    const done = app.scramble.length - v.queue.filter((q) => q.meta?.scramble).length - (v.current?.meta?.scramble ? 1 : 0);
    if (done !== app._scrDone) { app._scrDone = done; setScrambleText(app.scramble, app.scrambleKind, done); }
  }
  if (app.phase === 'thinking' && !SIDES.some((s) => views[s].busy) && app.solutions) {
    app.phase = 'ready';
    setScrambleText(app.scramble, app.scrambleKind);
    updateButtons();
    if (!FILM && autoRace) play();
  }
  if (app.playing) {
    for (const s of SIDES) {
      const p = players[s];
      if (!p.finished) p.elapsed += dt;
      if (!p.view.busy && p.index < p.moves.length) p.queueNext(app.director ? app.director.turnDuration(s) : turnDuration());
    }
  }
  // verification when a player finishes
  for (const s of SIDES) {
    const p = players[s];
    if (p.start && !p.verified && p.finished && ['playing', 'paused', 'done'].includes(app.phase)) {
      const r = p.verify();
      if (r.wrong === 0) app.chord(s === 'machine' ? 0.8 : 1, s === 'machine' ? 293.66 : 261.63);
      p.verifiedAt = app.clock;
      if (SIDES.every((x) => players[x].verified)) {
        app.playing = false; app.phase = 'done';
        if (!app.director) showScoreboard();
        updateButtons();
      }
    }
  }
  updatePanels();
}

// ---------------------------------------------------------------- layout + render
function isPortrait() { return FILM_ASPECT ? FILM_ASPECT === 'portrait' : window.innerHeight > window.innerWidth * 1.05; }
let lastW = 0, lastH = 0;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (w === lastW && h === lastH) return;
  lastW = w; lastH = h;
  renderer.setSize(w, h, false);
  document.body.classList.toggle('portrait', isPortrait());
}

const FIT_SIZE = 6.0; // world units that must fit in a slot (cube + a bit of floor)
function renderFrame() {
  resize();
  const W = lastW, H = lastH;
  renderer.setScissorTest(false);
  renderer.clear(true, true, true);
  const portrait = isPortrait();
  for (const [k, s] of SIDES.entries()) {
    // viewport: full-height columns (landscape) or full-width rows (portrait)
    const vx = portrait ? 0 : (k * W) / 2, vw = portrait ? W : W / 2;
    const vyTop = portrait ? (k * H) / 2 : 0, vh = portrait ? H / 2 : H;
    const slot = players[s].ui.k.slot.getBoundingClientRect();
    const cam = stages[s].camera;
    // fit the cube into its slot and centre it there with a view offset
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fH = Math.max(0.2, slot.height / vh), fW = Math.max(0.2, slot.width / vh);
    const size = portrait && !FILM ? FIT_SIZE * 0.86 : FIT_SIZE;
    const fit = Math.max(size / (2 * t * fH), size / (2 * t * fW));
    const extra = app.director ? app.director.cameraExtra(s) : {};
    rig.apply(cam, fit, extra);
    const slotCy = slot.top + slot.height / 2 - vyTop, slotCx = slot.left + slot.width / 2 - vx;
    cam.setViewOffset(vw, vh, -(slotCx - vw / 2), -(slotCy - vh / 2), vw, vh);
    stages[s].render(renderer, vx, H - vyTop - vh, vw, vh);
  }
}

let last = performance.now();
let autoRace = true;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (FILM && !CAPTURE) {
    // realtime film preview: fixed 1/60 steps
    app._acc = (app._acc || 0) + dt;
    while (app._acc >= 1 / 60) { tick(1 / 60); app._acc -= 1 / 60; }
  } else tick(dt);
  renderFrame();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- controls
function updateButtons() {
  const has = (id) => $(id);
  if (!has('#btnPlay')) return;
  const canPlay = ['ready', 'paused', 'playing'].includes(app.phase);
  $('#btnPlay').disabled = !canPlay;
  $('#btnPlay').classList.toggle('playing', app.playing);
  $('#btnPlay').querySelector('span').textContent = app.playing ? 'Pause' : 'Play';
  $('#btnBack').disabled = !['ready', 'paused', 'playing', 'done'].includes(app.phase);
  $('#btnFwd').disabled = !['ready', 'paused', 'playing', 'done'].includes(app.phase);
  $('#btnScramble').disabled = !tablesReady;
  $('#btnPaint').disabled = !tablesReady;
  $('#btnPaste').disabled = !tablesReady;
  $('#btnStress').disabled = !tablesReady;
}

function speedFromSlider(v) { return 0.25 * Math.pow(32, v / 100); }
function setSpeedSlider(v) {
  v = Math.max(0, Math.min(100, v));
  $('#speed').value = v;
  app.speed = speedFromSlider(v);
  $('#speedOut').textContent = `${app.speed.toFixed(2)}×`;
}

function newScramble() {
  audio.resume();
  if (!tablesReady) return;
  if ($('#scrambleMode').value === 'quick') startDuel(quickScramble(25), 'quick 25');
  else ask({ type: 'randomScramble' }).then((r) => startDuel(r.moves, 'random state (WCA style)')).catch((e) => toast(e.message, true));
}

function wireControls() {
  $('#btnPlay').onclick = () => (app.playing ? pause() : play());
  $('#btnBack').onclick = () => step(-1);
  $('#btnFwd').onclick = () => step(1);
  $('#speed').oninput = (e) => setSpeedSlider(+e.target.value);
  setSpeedSlider(40);
  $('#btnScramble').onclick = newScramble;
  $('#btnReset').onclick = () => { resetAll(); rig.reset(); };
  $('#btnMute').onclick = () => {
    audio.muted = !audio.muted; audio.resume();
    $('#btnMute').textContent = audio.muted ? 'Sound off' : 'Sound on';
    $('#btnMute').setAttribute('aria-pressed', String(audio.muted));
  };
  $('#btnFilm').onclick = () => {
    const aspect = isPortrait() ? 'portrait' : 'landscape';
    location.search = `?film=1&aspect=${aspect}`;
  };
  // paste
  $('#btnPaste').onclick = () => { $('#pasteErr').textContent = ''; $('#dlgPaste').showModal(); $('#pasteText').focus(); };
  $('#pasteGo').onclick = (e) => {
    e.preventDefault();
    try {
      const toks = parseMoves($('#pasteText').value);
      if (!toks.length) throw new Error('Type at least one move.');
      $('#dlgPaste').close();
      audio.resume();
      startDuel(toks.map((t) => movesToString([t])), 'pasted');
    } catch (err) { $('#pasteErr').textContent = err.message; }
  };
  // paint
  const net = new PaintNet($('#net'), $('#palette'));
  window.__paintNet = net;
  $('#btnPaint').onclick = () => {
    const cur = players.human.logic.normalized().logicalFacelets();
    net.set(cur);
    $('#paintErr').textContent = '';
    $('#dlgPaint').showModal();
  };
  $('#paintSolved').onclick = () => net.set(SOLVED_FACELETS);
  $('#paintClear').onclick = () => net.clear();
  $('#paintGo').onclick = async () => {
    const r = validateFacelets(net.get());
    if (!r.ok) { $('#paintErr').textContent = r.errors.map((x) => x.message).join('\n'); return; }
    try {
      const g = await ask({ type: 'generate', facelets: net.get() });
      $('#dlgPaint').close();
      startDuel(g.moves, 'painted cube', { scrambleTurn: 0.05 });
    } catch (e) { $('#paintErr').textContent = e.message; }
  };
  // stress
  $('#btnStress').onclick = () => { $('#dlgStress').showModal(); };
  $('#stressGo').onclick = () => runStress(+$('#stressN').value, +$('#stressBudget').value);
  // keyboard
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('dialog, input, textarea, select')) return;
    if (e.code === 'Space') { e.preventDefault(); app.playing ? pause() : play(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSpeedSlider(+$('#speed').value + 10); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSpeedSlider(+$('#speed').value - 10); }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[udlrfbmesxyz]$/i.test(e.key)) {
      const f = 'UDLRFBMES'.includes(e.key.toUpperCase()) ? e.key.toUpperCase() : e.key.toLowerCase();
      manualMove(f + (e.shiftKey ? "'" : ''));
    }
  });
}

function runStress(n, budgetMs) {
  const out = $('#stressOut'), fill = $('#stressFill');
  let k = 0, mOk = 0, hOk = 0;
  const t0 = performance.now();
  $('#stressGo').disabled = true;
  out.textContent = `running ${n} scrambles…`;
  stressListener = (m) => {
    if (m.type === 'stressRow') {
      k++; mOk += m.mOk ? 1 : 0; hOk += m.hOk ? 1 : 0;
      fill.style.width = `${(k / n) * 100}%`;
      if (k % 5 === 0 || k === n) out.textContent = `${k}/${n}  machine ${mOk}/${k} ok  human ${hOk}/${k} ok  (${((performance.now() - t0) / 1000).toFixed(0)} s)`;
    } else {
      const s = m.summary;
      window.__lastStress = s;
      $('#stressGo').disabled = false;
      const st = Object.entries(s.human.stageMeans).map(([a, b]) => `  ${a.padEnd(24)} ${b}`).join('\n');
      out.textContent = `DONE in ${((performance.now() - t0) / 1000).toFixed(1)} s (machine budget ${budgetMs} ms)
MACHINE  pass ${s.machine.pass}/${s.n}  moves mean ${s.machine.moves.mean} min ${s.machine.moves.min} max ${s.machine.moves.max}
         time mean ${s.machine.timeMs.mean} ms  p95 ${s.machine.timeMs.p95} ms  first solution mean ${s.machine.firstSolutionMs.mean} ms
HUMAN    pass ${s.human.pass}/${s.n}  moves mean ${s.human.moves.mean} min ${s.human.moves.min} max ${s.human.moves.max}
         time mean ${s.human.timeMs.mean} ms  p95 ${s.human.timeMs.p95} ms
moves per stage (mean):
${st}`;
    }
  };
  worker.postMessage({ type: 'stress', n, budgetMs, seed: (Math.random() * 2 ** 32) >>> 0 });
}

// ---------------------------------------------------------------- self test badge
function engineBadge() {
  const t0 = performance.now();
  const res = runSelfTests(0.2);
  const ms = performance.now() - t0;
  const fail = res.find((r) => !r.pass);
  const b = $('#engineBadge');
  if (fail) {
    b.textContent = `STATE ENGINE FAIL: ${fail.name}`;
    b.className = 'badge bad';
    b.title = fail.detail;
  } else {
    b.textContent = 'STATE ENGINE OK';
    b.className = 'badge ok';
    b.title = `${res.length} identity tests passed live in ${ms.toFixed(0)} ms:\n` + res.map((r) => '✓ ' + r.name).join('\n');
  }
  window.__selfTests = { results: res, ms };
}

// ---------------------------------------------------------------- debug / verification hooks
window.__debug = {
  fx: { setSpeedSlider: (v) => setSpeedSlider(v), play: () => play(), pause: () => pause(), showScoreboard: () => showScoreboard() },
  players, views, app, rig, stages, renderFrame: () => renderFrame(),
  readback(side) { return { render: views[side].readFacelets(), logic: players[side].logic.facelets() }; },
  /** Jump a player to `n` moves played (instant, through the same pivot + snap path). */
  seek(side, n) {
    const p = players[side], v = views[side];
    v.reset(); v.applyInstant(app.scramble);
    n = Math.max(0, Math.min(n, p.moves.length));
    v.applyInstant(p.moves.slice(0, n).map((x) => x.move));
    p.logic = p.start.clone().apply(p.moves.slice(0, n).map((x) => x.move));
    p.index = p.done = n; p.active = -1; p.verified = null; p.ui.clearVerify();
    if (app.phase === 'ready' || app.phase === 'playing') { app.playing = false; app.phase = 'paused'; }
    updateButtons();
  },
  stageStart(stage) { return players.human.moves.findIndex((x) => x.stage === stage); },
  stageCount(stage) { return players.human.moves.filter((x) => x.stage === stage).length; },
  /** 10,000 random turns through the real pivot + snap path, then compare render vs logic. */
  driftTest(n = 10000, seed = 77) {
    const rng = makeRng(seed);
    const toks = []; for (const f of 'URFDLBMESxyz') toks.push(f, f + '2', f + "'");
    const v = views.human; const logic = new CubeState();
    v.reset();
    for (let i = 0; i < n; i++) { const t = toks[Math.floor(rng() * toks.length)]; v.applyInstant(t); logic.apply(t); }
    v.group.updateMatrixWorld(true);
    const rb = v.readFacelets();
    const r = { turns: n, readbackMatches: rb.bad === 0 && rb.facelets === logic.facelets(), gridError: v.gridError(), logic: logic.facelets(), render: rb.facelets };
    v.reset();
    return r;
  },
};

// ---------------------------------------------------------------- boot
function boot() {
  $('#credit').textContent = `Built by ${MODEL_NAME}`;
  engineBadge();
  wireControls();
  resetAll();
  if (FILM) {
    document.body.classList.add('film');
    app.director = new Director({ app, players, views, stages, beginDuel, loadSolutions, showScoreboard, aspect: FILM_ASPECT, tablesReadyP, ask, MODEL_NAME });
    window.__film = app.director.api(tick, renderFrame, renderOfflineWav);
  }
  resize();
  if (!CAPTURE) requestAnimationFrame(loop);
  else renderFrame();
}
boot();
