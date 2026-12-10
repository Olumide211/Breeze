// animation.js — CubeView: one rendered cube plus its turn animator.
// A turn attaches the 9 (or 27 for rotations) cubies of a layer to a pivot, rotates the pivot with an
// ease-in-out curve and a tiny overshoot settle, then detaches and snaps every cubie exactly back to
// the integer grid (positions rounded, rotation matrix rounded to {-1,0,1}): zero drift after any
// number of turns.

import * as THREE from 'three';
import { buildCube } from './cubies.js';
import { MOVE_GEO, moveQuarterTurns, faceletAt } from '../geometry.js';
import { parseMoves } from '../cube-state.js';

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

/** Ease-in-out with a ~2.4% overshoot that settles back to exactly 1 at t = 1. */
export function turnEase(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const a = 0.8, over = 0.024;
  if (t < a) {
    const u = t / a;
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    return e * (1 + over);
  }
  const u = (t - a) / (1 - a);
  return 1 + over * (1 - (1 - Math.cos(Math.PI * u)) / 2);
}

const _m = new THREE.Matrix4();
function snapCubie(c) {
  c.position.set(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.position.z));
  _m.makeRotationFromQuaternion(c.quaternion);
  const e = _m.elements;
  for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) e[i] = Math.round(e[i]);
  c.quaternion.setFromRotationMatrix(_m);
  c.updateMatrix();
}

export class CubeView {
  constructor() {
    const { group, cubies } = buildCube();
    this.group = group;          // put this inside a stage's cube root
    this.cubies = cubies;
    for (const c of cubies) c.userData.home = c.position.clone();
    this.pivot = new THREE.Group();
    this.group.add(this.pivot);
    this.queue = [];
    this.current = null;
    this.onTurnStart = null;     // (move, duration) => void (sound, ticker)
    this.onTurnEnd = null;
  }

  get busy() { return !!this.current || this.queue.length > 0; }

  /** Put every cubie back home (solved, standard orientation). */
  reset() {
    this.queue.length = 0;
    if (this.current) this._finish(false);
    for (const c of this.cubies) { c.position.copy(c.userData.home); c.quaternion.identity(); c.updateMatrix(); }
  }

  enqueue(move, duration, meta) {
    for (const m of typeof move === 'string' ? parseMoves(move) : [move]) this.queue.push({ m, duration, meta });
  }

  clearQueue() { this.queue.length = 0; }

  _begin(item) {
    const g = MOVE_GEO[item.m.face];
    let q = ((moveQuarterTurns(item.m.face, item.m.turns) % 4) + 4) % 4;
    if (q === 3) q = -1;
    if (q === 2) q = -2 * g.sign; // half turns spin the same way as the face's clockwise turn
    this.pivot.quaternion.identity();
    this.pivot.updateMatrixWorld(true);
    const members = this.cubies.filter((c) => g.layers.includes(Math.round(c.position.getComponent(g.axis))));
    for (const c of members) this.pivot.attach(c);
    this.current = { ...item, axis: g.axis, angle: (q * Math.PI) / 2, t: 0, members };
    if (this.onTurnStart) this.onTurnStart(item.m, item.duration, item.meta);
  }

  _finish(notify = true) {
    const cur = this.current;
    this.pivot.quaternion.setFromAxisAngle(AXES[cur.axis], cur.angle);
    this.pivot.updateMatrixWorld(true);
    for (const c of cur.members) { this.group.attach(c); snapCubie(c); }
    this.pivot.quaternion.identity();
    this.current = null;
    if (notify && this.onTurnEnd) this.onTurnEnd(cur.m, cur.meta);
  }

  /** Advance animations by dt seconds. Returns true while anything is moving. */
  update(dt) {
    let budget = dt;
    for (let guard = 0; guard < 64; guard++) {
      if (!this.current) {
        if (!this.queue.length) return false;
        this._begin(this.queue.shift());
        if (this.current.duration <= 0) { this._finish(); continue; }
      }
      const cur = this.current;
      const need = (1 - cur.t) * cur.duration;
      if (budget >= need) { budget -= need; this._finish(); continue; }
      cur.t += budget / cur.duration;
      this.pivot.quaternion.setFromAxisAngle(AXES[cur.axis], cur.angle * turnEase(cur.t));
      return true;
    }
    return true;
  }

  /** Apply moves instantly through the same pivot + snap path (used for drift tests / paint). */
  applyInstant(seq) {
    for (const m of typeof seq === 'string' ? parseMoves(seq) : seq.flatMap((s) => (typeof s === 'string' ? parseMoves(s) : [s]))) {
      this._begin({ m, duration: 0, meta: { silent: true } });
      this._finish(false);
    }
  }

  /**
   * Render read-back: read each sticker's world-space normal and colour from the scene graph and
   * return the 54-facelet string it implies (relative to this cube's own group).
   */
  readFacelets() {
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const rel = new THREE.Matrix4(), n = new THREE.Vector3(), p = new THREE.Vector3();
    const out = new Array(54).fill('?');
    let bad = 0;
    this.group.updateMatrixWorld(true);
    inv.copy(this.group.matrixWorld).invert();
    for (const c of this.cubies) {
      rel.multiplyMatrices(inv, c.matrixWorld);
      p.setFromMatrixPosition(rel);
      const pos = [Math.round(p.x), Math.round(p.y), Math.round(p.z)];
      for (const s of c.userData.stickers) {
        rel.multiplyMatrices(inv, s.matrixWorld);
        n.set(0, 0, 1).transformDirection(rel);
        const idx = faceletAt(pos, [Math.round(n.x), Math.round(n.y), Math.round(n.z)]);
        if (idx < 0) { bad++; continue; }
        out[idx] = s.material.userData.face;
      }
    }
    return { facelets: out.join(''), bad };
  }

  /** Largest deviation of any cubie from the exact grid (positions and rotation entries). */
  gridError() {
    let err = 0;
    for (const c of this.cubies) {
      for (const v of [c.position.x, c.position.y, c.position.z]) err = Math.max(err, Math.abs(v - Math.round(v)));
      _m.makeRotationFromQuaternion(c.quaternion);
      for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) err = Math.max(err, Math.abs(_m.elements[i] - Math.round(_m.elements[i])));
    }
    return err;
  }
}
