// film.js — the film-mode director. Drives a deterministic ~35 s shot list on a fixed 1/60 s
// timestep (never the wall clock), so every captured frame is reproducible:
//  (1) slow push-in on the solved cubes, light sweep, title fades in
//  (2) the scramble plays fast with clicks, scramble string shown
//  (3) both solvers start together, gentle camera orbit
//  (4) the machine finishes: "VERIFIED SOLVED ✓" punches in
//  (5) the human continues, stage captions ticking, speed ramping
//  (6) both verified: hero pull-out with the scoreboard
//  (7) hold the final frame (with the credit) for 2 s
// Solutions are computed before frame 0 with a fixed *node* budget, so both aspects (and any
// re-render) get identical moves.

import { CubeState } from './cube-state.js';

export const FILM_SEED = 20261210;
const T_TITLE = 4.5;        // end of shot 1
const RACE_BEAT = 0.7;      // pause between scramble end and race start
const BASE = 0.30;          // seconds per turn while both race
const RAMP = 2.2;           // seconds of speed ramp after the machine finishes
const HUMAN_TAIL = 13.0;    // human should finish this long after the machine
const PULL = 3.2;           // pull-out duration
const HOLD = 2.0;           // final hold

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const lerp = (a, b, t) => a + (b - a) * t;

export class Director {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.ready = false;
    this.tReady = null; this.tRace = null; this.tMachine = null; this.tHuman = null; this.tEnd = Infinity;
    this.dFast = 0.08;
    this.started = false;
    this.el = {
      filmTitle: document.querySelector('#filmTitle'),
      topbar: document.querySelector('.topbar'),
      scramble: document.querySelector('#scrambleLine'),
      credit: document.querySelector('#credit'),
      scoreboard: document.querySelector('#scoreboard'),
      panelParts: [...document.querySelectorAll('.panel-head, .ticker, .caption')],
      verify: { human: document.querySelector('#panel-human .verify'), machine: document.querySelector('#panel-machine .verify') },
    };
    this.prepare();
  }

  /** Precompute the seeded random-state scramble and both solutions (node budget → deterministic). */
  async prepare() {
    await this.tablesReadyP;
    const scr = await this.ask({ type: 'randomScramble', seed: FILM_SEED, budgetMs: 1e9, maxNodes: 2_000_000 });
    this.scrambleMoves = scr.moves;
    const st = new CubeState().apply(scr.moves);
    this.solutions = await this.ask({ type: 'solve', facelets: st.normalized().logicalFacelets(), budgetMs: 1e9, maxNodes: 4_000_000 });
    this.ready = true;
  }

  turnDuration(side) {
    if (side === 'machine') return BASE;
    if (this.tMachine === null) return BASE;
    const u = clamp01((this.app.clock - this.tMachine) / RAMP);
    return Math.exp(lerp(Math.log(BASE), Math.log(this.dFast), smooth(u)));
  }

  cameraExtra(side) {
    const t = this.app.clock;
    const push = easeOut(t / T_TITLE);
    let distanceScale = lerp(2.05, 1.0, push);
    let azimuth = lerp(-0.42, 0, push) + (side === 'human' ? 0 : 0);
    let elevation = lerp(0.1, 0, push);
    let targetY = 0;
    if (this.tRace !== null) azimuth += 0.3 * smooth(Math.max(0, t - this.tRace) / 26);
    if (this.tHuman !== null) {
      const p = smooth((t - this.tHuman - 0.5) / PULL);
      distanceScale *= lerp(1, this.aspect === 'portrait' ? 1.32 : 1.6, p);
      elevation += 0.12 * p;
      targetY += (this.aspect === 'portrait' ? -0.2 : -1.75) * p;
    }
    return { distanceScale, azimuth, elevation, targetY };
  }

  /** Called every fixed step before the views advance. */
  update(t) {
    const { app, players, stages } = this;
    // shot 1: light sweep across the solved cubes
    for (const s of ['human', 'machine']) {
      const sw = stages[s].sweep;
      const u = clamp01((t - 0.3) / 3.6);
      sw.intensity = 16 * Math.sin(Math.PI * u) ** 2;
      sw.position.set(lerp(-9, 9, u), 4.5, 7);
    }
    // shot 2: the scramble
    if (!this.started && t >= T_TITLE && this.ready) {
      this.started = true;
      this.beginDuel(this.scrambleMoves, 'random state, seed ' + FILM_SEED, { scrambleTurn: 0.12 });
      this.loadSolutions(this.solutions);
    }
    if (this.started && this.tReady === null && app.phase === 'ready') {
      this.tReady = t;
    }
    // shot 3: race starts together
    if (this.tReady !== null && this.tRace === null && t >= this.tReady + RACE_BEAT) {
      this.tRace = t;
      app.playing = true; app.phase = 'playing';
    }
    // shot 4/5: machine verified → compute the human's ramp so it lands HUMAN_TAIL later
    if (this.tMachine === null && players.machine.verified) {
      this.tMachine = t;
      const h = players.human;
      const remaining = h.moves.length - h.done;
      const rampMoves = Math.min(remaining, Math.round(RAMP / ((BASE + 0.1) / 2)));
      this.dFast = Math.min(BASE, Math.max(0.035, (HUMAN_TAIL - RAMP) / Math.max(1, remaining - rampMoves)));
    }
    if (this.tHuman === null && players.human.verified) {
      this.tHuman = t;
      this.tEnd = t + 0.5 + PULL + HOLD;
      this.showScoreboard();
    }
    this.overlays(t);
  }

  overlays(t) {
    const E = this.el;
    const op = (el, v) => { const s = v.toFixed(3); if (el.style.opacity !== s) el.style.opacity = s; };
    op(E.filmTitle, smooth((t - 0.5) / 1.1) * (1 - smooth((t - T_TITLE + 0.35) / 0.6)));
    op(E.topbar, smooth((t - T_TITLE) / 0.6));
    op(E.scramble, this.started ? smooth((t - T_TITLE) / 0.4) * (this.tRace === null ? 1 : lerp(1, 0.55, smooth((t - this.tRace) / 1.5))) : 0);
    const panels = this.tReady === null ? 0 : smooth((t - this.tReady) / 0.5);
    // captions and tickers step aside for the scoreboard in the hero pull-out
    const outro = this.tHuman === null ? 1 : 1 - smooth((t - this.tHuman - 0.9) / 0.5);
    for (const p of E.panelParts) op(p, p.classList.contains('panel-head') ? panels : panels * outro);
    op(E.credit, this.tEnd < Infinity ? smooth((t - (this.tEnd - HOLD - 0.4)) / 0.4) : 0);
    // scoreboard fade-in after the pull-out starts
    if (this.tHuman !== null) {
      const u = smooth((t - this.tHuman - 1.1) / 0.6);
      op(E.scoreboard, u);
      E.scoreboard.style.transform = this.aspect === 'portrait'
        ? `translate(-50%, calc(-50% + ${(1 - u) * 24}px))` : `translate(-50%, ${(1 - u) * 24}px)`;
    } else op(E.scoreboard, 0);
    // verified badge punch, driven by the film clock (CSS animations would use the wall clock)
    for (const s of ['human', 'machine']) {
      const p = this.players[s];
      const v = E.verify[s];
      if (!p.verified) continue;
      const u = clamp01((t - p.verifiedAt) / 0.42);
      const c1 = 2.2, c3 = c1 + 1;
      const back = 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
      v.style.opacity = String(clamp01(u * 2.5));
      v.style.transform = `translate(-50%, -50%) scale(${lerp(1.6, 1, back).toFixed(4)})`;
      // landscape outro: lift the badges with the cubes so the scoreboard never covers them
      if (this.aspect !== 'portrait' && this.tHuman !== null) v.style.top = `${lerp(77, 62, smooth((t - this.tHuman - 0.5) / PULL)).toFixed(2)}%`;
    }
  }

  /** API exposed on window.__film for the capture script. */
  api(tick, renderFrame, renderOfflineWav) {
    const self = this;
    return {
      get ready() { return self.ready; },
      get info() {
        return {
          scramble: self.scrambleMoves, aspect: self.aspect, tEnd: self.tEnd,
          human: self.players.human.moves.length, machine: self.players.machine.moves.length,
          tRace: self.tRace, tMachine: self.tMachine, tHuman: self.tHuman,
          verified: { human: self.players.human.verified, machine: self.players.machine.verified },
        };
      },
      /** Advance the fixed-step clock to frame i (i / 60 s) and render it. */
      frame(i) {
        const target = i / 60;
        let guard = 0;
        while (self.app.clock < target - 1e-9 && guard++ < 100000) tick(1 / 60);
        renderFrame();
        return { t: self.app.clock, done: self.app.clock >= self.tEnd - 1e-9 };
      },
      async audioWav() {
        const buf = await renderOfflineWav(self.app.audioEvents, self.tEnd + 0.1);
        const bytes = new Uint8Array(buf);
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
      },
      events() { return self.app.audioEvents.length; },
    };
  }
}
