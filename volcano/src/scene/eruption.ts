import * as THREE from 'three';
import { ERUPT_T, GRAVITY, ISLAND } from './config';
import type { Noise } from './noise';
import { range, type Rng } from './rng';
import type { Terrain } from './terrain';
import type { River } from './rivers';
import type { Billboards } from './billboards';
import { craterGlow, eruptionIntensity, flash, fountainEnv, riverProgress, riverReachTime, smoothstep, mix, clamp01 } from './timeline';

const lin = (hex: string) => new THREE.Color(hex); // THREE.Color parses sRGB hex into linear working space
const C = {
  lava: lin('#ff6a20'),
  hot: lin('#fff2a0'),
  red: new THREE.Color(0.32, 0.025, 0.006),
  ashDark: lin('#5c5058'),
  ashPale: lin('#9a8a90'),
  steam: new THREE.Color(0.55, 0.52, 0.56),
};

interface Bomb {
  launch: number; T: number;
  p0: THREE.Vector3; v: THREE.Vector3;
  size: number; trail: number; trailDt: number;
  target: THREE.Vector3; sea: boolean; rot: number;
}

const cool = (f: number, out: THREE.Color) => {
  // yellow -> orange -> dark red over the flight (f 0..1); returns HDR colour
  out.copy(C.hot).multiplyScalar(2.6).lerp(new THREE.Color().copy(C.lava).multiplyScalar(1.6), smoothstep(0.0, 0.35, f));
  out.lerp(new THREE.Color().copy(C.red).multiplyScalar(0.9), smoothstep(0.35, 1.0, f));
  return out;
};

export class Eruption {
  vent: THREE.Vector3;
  fountainH = 20; // world height of the full fountain; solved against the camera in world.ts
  private core: { u0: number; a: number; k: number; speed: number; sz: number; ph: number }[] = [];
  private tops: { ph: number; a: number; k: number; sz: number }[] = [];
  private spray: { ph: number; life: number; dir: number; hk: number; vh: number; sz: number }[] = [];
  private bombs: Bomb[] = [];
  private plume: { b: number; a: number; k: number; rot: number; spin: number; sz: number; ph: number; up: number }[] = [];
  private ash: { x: number; y0: number; z: number; v: number; sz: number; ph: number }[] = [];
  private embers: { ph: number; a: number; k: number; speed: number; sz: number }[] = [];
  private riverSteam: { ph: number; dx: number; dz: number; sz: number; rot: number }[] = [];

  constructor(private terrain: Terrain, private noise: Noise, rng: Rng, private rivers: River[]) {
    this.vent = terrain.vent();
    for (let i = 0; i < 560; i++) this.core.push({ u0: rng(), a: range(rng, 0, 6.283), k: Math.sqrt(rng()), speed: range(rng, 1.3, 2.2), sz: range(rng, 0.7, 1.3), ph: range(rng, 0, 100) });
    for (let i = 0; i < 70; i++) this.tops.push({ ph: range(rng, 0, 100), a: range(rng, 0, 6.283), k: rng(), sz: range(rng, 0.8, 1.6) });
    for (let i = 0; i < 700; i++) this.spray.push({ ph: rng(), life: range(rng, 0.55, 1.0), dir: range(rng, 0, 6.283), hk: range(rng, 0.55, 1.08), vh: range(rng, 2, 16), sz: range(rng, 0.12, 0.32) });

    // ---- bombs: staggered bursts, seeded launch angles/speeds, aimed at slopes or sea
    const bursts = [0.55, 0.6, 0.68, 0.78, 0.9, 1.02, 1.15];
    const vent = this.vent;
    for (let i = 0; i < 70; i++) {
      const launch = bursts[Math.floor(rng() * bursts.length)] + range(rng, 0, 0.05);
      const sea = rng() < 0.3;
      const phi = sea ? range(rng, -0.85, 0.85) : range(rng, -1.25, 1.25);
      const r = sea ? range(rng, ISLAND.R0 * 1.06, ISLAND.R0 * 1.55) : range(rng, ISLAND.RC * 1.8, ISLAND.R0 * 0.92);
      const tx = r * Math.sin(phi), tz = r * Math.cos(phi);
      const target = new THREE.Vector3(tx, Math.max(0, terrain.height(tx, tz)), tz);
      const p0 = vent.clone().add(new THREE.Vector3(range(rng, -1, 1), 0.5, range(rng, -1, 1)));
      let H = range(rng, 8, 36);
      let T = 0, vy = 0;
      for (let it = 0; it < 40; it++) {
        vy = Math.sqrt(2 * GRAVITY * H);
        T = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * (p0.y - target.y))) / GRAVITY;
        if (launch + T <= 1.82) break;
        H *= 0.85;
      }
      const v = new THREE.Vector3((target.x - p0.x) / T, vy, (target.z - p0.z) / T);
      const size = 0.45 + 2.0 * Math.pow(rng(), 2.4);
      this.bombs.push({ launch, T, p0, v, size, trail: 0, trailDt: 0, target, sea, rot: range(rng, 0, 6.28) });
    }
    // only the 12 largest carry long trails; next 30 short; the rest none
    const order = this.bombs.map((b, i) => i).sort((a, b) => this.bombs[b].size - this.bombs[a].size || a - b);
    order.forEach((bi, rank) => {
      const b = this.bombs[bi];
      if (rank < 12) { b.trail = 34; b.trailDt = 0.011; }
      else if (rank < 42) { b.trail = 6; b.trailDt = 0.009; }
    });

    // ---- plume sprites: constant emission from 0.56 s on
    const N = 340;
    for (let i = 0; i < N; i++) {
      const b = 0.56 + (i / N) * 2.5 + range(rng, 0, 0.01);
      this.plume.push({ b, a: range(rng, 0, 6.283), k: Math.sqrt(rng()), rot: range(rng, 0, 6.283), spin: range(rng, -0.4, 0.4), sz: range(rng, 0.8, 1.25), ph: range(rng, 0, 100), up: range(rng, 0.85, 1.15) });
    }
    for (let i = 0; i < 520; i++) this.ash.push({ x: range(rng, -46, 46), y0: range(rng, 0, 80), z: range(rng, -10, 112), v: range(rng, 2.5, 6), sz: range(rng, 0.18, 0.46), ph: range(rng, 0, 6.283) });
    for (let i = 0; i < 45; i++) this.embers.push({ ph: rng(), a: range(rng, 0, 6.283), k: rng(), speed: range(rng, 6, 14), sz: range(rng, 0.2, 0.45) });
    for (let i = 0; i < 60; i++) this.riverSteam.push({ ph: rng(), dx: range(rng, -2.5, 2.5), dz: range(rng, -1.5, 2.5), sz: range(rng, 0.8, 1.3), rot: range(rng, 0, 6.28) });
  }

  bombPos(b: Bomb, tau: number, out: THREE.Vector3) {
    return out.set(b.p0.x + b.v.x * tau, b.p0.y + b.v.y * tau - 0.5 * GRAVITY * tau * tau, b.p0.z + b.v.z * tau);
  }

  /** Fill sprite pools and lava light uniforms for time t. */
  update(t: number, add: Billboards, smoke: Billboards, lava: THREE.Vector4[], lavaRad: number[]) {
    const v = this.vent;
    const env = fountainEnv(t);
    const er = eruptionIntensity(t);
    const glow = craterGlow(t);
    const FH = this.fountainH;
    const col = new THREE.Color();
    const tmp = new THREE.Vector3();
    add.begin();
    smoke.begin();

    // ---- crater halo + flash
    add.push({ x: v.x, y: v.y + 2.5, z: v.z, size: 18 + 8 * er, ...rgb(C.lava, 0.16 * glow), a: 1, rot: 0 });
    add.push({ x: v.x, y: v.y + 1.2, z: v.z, size: 7, ...rgb(C.hot, 0.45 * glow), a: 1, rot: 0 });
    const fl = flash(t);
    if (fl > 0.002) {
      add.push({ x: v.x, y: v.y + 4, z: v.z + 2, size: 60, ...rgb(C.hot, 0.9 * fl), a: 1, rot: 0 });
      add.push({ x: v.x, y: v.y + 3, z: v.z + 2, size: 20, ...rgb(C.hot, 3.5 * fl), a: 1, rot: 0 });
    }

    // ---- rumble embers (before and just after the eruption)
    const emberEnv = smoothstep(0.03, 0.2, t) * (1 - smoothstep(0.7, 1.1, t));
    if (emberEnv > 0) for (const e of this.embers) {
      const life = 0.9;
      const age = ((t / life + e.ph) % 1) * life;
      const y = v.y + age * e.speed;
      const r = e.k * 2.2 + age * 1.5;
      const fade = Math.sin((age / life) * Math.PI);
      add.push({ x: v.x + Math.cos(e.a) * r, y, z: v.z + Math.sin(e.a) * r, size: e.sz * 1.6, ...rgb(cool(age / life * 0.6, col), 0.8), a: fade * emberEnv, rot: 0 });
    }

    // ---- fountain column
    if (env > 0.001) {
      for (const p of this.core) {
        const s = (p.u0 + t * p.speed) % 1;
        const flick = 1 + 0.06 * this.noise.s1(t * 11 + p.ph);
        const H = FH * env * flick;
        const y = v.y + H * s;
        const w = (0.35 + 2.1 * Math.pow(s, 1.4)) * (0.45 + 0.55 * env);
        const wob = this.noise.s1(t * 4 + p.ph) * 0.4 * s;
        const x = v.x + Math.cos(p.a) * p.k * w + wob;
        const z = v.z + Math.sin(p.a) * p.k * w;
        const heat = (1 - p.k) * (1 - 0.45 * s);
        col.copy(C.lava).multiplyScalar(1.0).lerp(tmpCol.copy(C.hot).multiplyScalar(2.4), Math.pow(heat, 1.6));
        const topFade = 1 - smoothstep(0.9, 1.0, s) * (0.5 + 0.5 * this.noise.n1(t * 14 + p.ph));
        const a = smoothstep(0, 0.05, s) * topFade * (0.55 + 0.45 * env) * 0.22;
        add.push({ x, y, z, size: (1.15 - 0.35 * s) * p.sz * (0.6 + 0.4 * env), ...rgb(col, 1), a, rot: 0 });
      }
      // flickering top
      for (const p of this.tops) {
        const on = smoothstep(0.35, 0.75, this.noise.n1(t * 16 + p.ph));
        const H = FH * env;
        const y = v.y + H * (0.86 + 0.16 * this.noise.n1(t * 9 + p.ph * 2));
        const w = 2.4 * p.k * (0.45 + 0.55 * env);
        add.push({ x: v.x + Math.cos(p.a) * w, y, z: v.z + Math.sin(p.a) * w, size: 1.3 * p.sz, ...rgb(C.hot, 2.0), a: on * 0.6 * env, rot: 0 });
      }
    }

    // ---- fine spray: ballistic loops seeded per particle, scaled by fountain at birth
    for (const p of this.spray) {
      const age = ((t / p.life + p.ph) % 1) * p.life;
      const tb = t - age;
      const e = fountainEnv(tb);
      if (e < 0.02) continue;
      const vy = Math.sqrt(2 * GRAVITY * FH * e * p.hk);
      const y = v.y + vy * age - 0.5 * GRAVITY * age * age;
      if (y < v.y - 3) continue;
      const hx = Math.cos(p.dir) * p.vh * age, hz = Math.sin(p.dir) * p.vh * age;
      const f = age / p.life;
      add.push({ x: v.x + hx, y, z: v.z + hz, size: p.sz * 1.5, ...rgb(cool(f * 0.8, col), 0.8), a: 0.8 * (1 - f * 0.5), rot: 0 });
    }

    // ---- bombs
    for (const b of this.bombs) {
      const tau = t - b.launch;
      if (tau < 0) continue;
      if (tau <= b.T) {
        const f = tau / b.T;
        this.bombPos(b, tau, tmp);
        cool(f, col);
        add.push({ x: tmp.x, y: tmp.y, z: tmp.z, size: b.size * 1.8, ...rgb(col, 0.45), a: 1, rot: 0 });
        add.push({ x: tmp.x, y: tmp.y, z: tmp.z, size: b.size * 0.75, ...rgb(col, 1.1), a: 1, rot: 0 });
      }
      for (let k = 1; k <= b.trail; k++) {
        const tk = tau - k * b.trailDt;
        if (tk < 0) break;
        if (tk > b.T) continue;
        this.bombPos(b, tk, tmp);
        const q = k / b.trail;
        cool(tk / b.T, col);
        add.push({ x: tmp.x, y: tmp.y, z: tmp.z, size: b.size * (2.0 - 1.3 * q), ...rgb(col, 0.4), a: Math.pow(1 - q, 1.6), rot: 0 });
      }
      // landing effects
      const after = tau - b.T;
      if (after > 0) {
        const p = b.target;
        if (!b.sea) {
          const splash = Math.exp(-after / 0.22);
          const ember = Math.exp(-after / 0.9);
          add.push({ x: p.x, y: p.y + 0.4, z: p.z, size: b.size * (3 + 6 * (1 - splash)), ...rgb(C.lava, 1.1), a: splash, rot: 0 });
          add.push({ x: p.x, y: p.y + 0.25, z: p.z, size: b.size * 1.6, ...rgb(C.lava, 0.8), a: ember, rot: 0 });
        } else {
          for (let k = 0; k < 3; k++) {
            const a = after - k * 0.08;
            if (a < 0 || a > 1.8) continue;
            const life = a / 1.8;
            smoke.push({ x: p.x + (k - 1) * 0.5 * b.size, y: 0.3 + a * 3.2, z: p.z, size: b.size * (1.5 + 4 * life), ...rgb(C.steam, 1), a: 0.5 * Math.sin(Math.PI * Math.sqrt(life)) * (1 - life), rot: b.rot + k });
          }
          const hiss = Math.exp(-after / 0.12);
          add.push({ x: p.x, y: 0.3, z: p.z, size: b.size * 3, ...rgb(C.lava, 0.8), a: hiss, rot: 0 });
        }
      }
    }

    // ---- ash plume
    for (const p of this.plume) {
      const a = t - p.b;
      if (a < 0) continue;
      const rise = (32 * (1 - Math.exp(-a * 2.2)) + 14 * a) * p.up;
      const spread = 1.6 + 0.34 * rise + 2.5 * a;
      const bx = this.noise.s3(p.ph, t * 0.45, 0.5) * 2.5 * (0.4 + a);
      const bz = this.noise.s3(p.ph, t * 0.45, 9.5) * 2.0 * (0.4 + a);
      const x = v.x + Math.cos(p.a) * p.k * spread + bx + 2.6 * Math.pow(a, 1.5);
      const z = v.z + Math.sin(p.a) * p.k * spread * 0.8 + bz;
      const y = v.y + 1.5 + rise;
      const size = (3.6 + 0.3 * rise + 3.5 * a) * p.sz;
      const k = smoothstep(0, 55, rise);
      col.copy(C.ashDark).lerp(C.ashPale, k).multiplyScalar(1.15);
      // orange underlighting from the vent and fountain
      const lit = (0.25 + 1.7 * er) * Math.exp(-rise / 9) + 0.12 * glow * Math.exp(-rise / 25);
      col.r += 1.0 * lit; col.g += 0.25 * lit; col.b += 0.05 * lit;
      const alpha = smoothstep(0, 0.12, a) * mix(0.9, 0.72, smoothstep(0.5, 2.4, a));
      smoke.push({ x, y, z, size, ...rgb(col, 1), a: alpha, rot: p.rot + p.spin * a });
    }

    // ---- gently falling ash (builds toward the hold)
    const ashEnv = smoothstep(1.3, 2.5, t);
    if (ashEnv > 0) for (const p of this.ash) {
      const span = 80;
      const y = (((p.y0 - p.v * t) % span) + span) % span;
      const x = p.x + Math.sin(t * 1.3 + p.ph) * 0.6 + 1.5 * t;
      col.copy(C.ashPale).multiplyScalar(0.9);
      smoke.push({ x, y, z: p.z, size: p.sz, ...rgb(col, 1), a: 0.85 * ashEnv, rot: p.ph });
    }

    // ---- lava lights (terrain + sea streaks)
    for (const l of lava) l.set(0, 0, 0, 0);
    lava[0].set(v.x, v.y + 2, v.z, 3 * glow);
    lavaRad[0] = 9;
    lava[1].set(v.x, v.y + FH * env * 0.55, v.z, 4 * env);
    lavaRad[1] = 16;
    lava[2].set(v.x, v.y + 6, v.z + 3, 12 * fl);
    lavaRad[2] = 40;
    let li = 3;
    this.rivers.forEach((rv, ri) => {
      const pr = riverProgress(ri, t);
      for (let k = 0; k < 12; k++) {
        const s = pr * (k + 0.5) / 12;
        if (pr <= 0) { li++; continue; }
        const pnt = rv.curve.getPointAt(clamp01(s));
        const head = k === 11 ? 1.6 : 1;
        lava[li].set(pnt.x, pnt.y + 1.0, pnt.z, 1.5 * head);
        lavaRad[li] = 3.5;
        li++;
      }
      // river heads glow + steam where they reach the shore
      if (pr > 0) {
        const hp = rv.curve.getPointAt(clamp01(pr));
        add.push({ x: hp.x, y: hp.y + 0.5, z: hp.z, size: 2.2, ...rgb(C.hot, 0.8), a: 1 - 0.6 * smoothstep(0.97, 1.0, pr), rot: 0 });
      }
      const reach = riverReachTime(ri) - 0.12;
      if (t > reach) {
        const e = rv.end;
        for (const s of this.riverSteam) {
          const life = 1.6;
          const born = reach + s.ph * life; // stagger first births
          if (t < born) continue;
          const age = ((t - born) % life);
          const f = age / life;
          const c2 = col.copy(C.steam).multiplyScalar(1.1);
          c2.r += 0.25 * (1 - f); c2.g += 0.06 * (1 - f);
          smoke.push({ x: e.x + s.dx * (0.6 + f), y: 0.6 + age * 5, z: e.z + s.dz, size: (1.2 + 5 * f) * s.sz, ...rgb(c2, 1), a: 0.42 * Math.sin(Math.PI * Math.sqrt(f)) * smoothstep(0, 0.4, t - reach), rot: s.rot + f });
        }
      }
    });
  }
}

const tmpCol = new THREE.Color();
const rgb = (c: THREE.Color, k: number) => ({ r: c.r * k, g: c.g * k, b: c.b * k });
