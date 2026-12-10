// camera.js — a small orbit rig (no addons): drag to orbit, pinch / wheel to zoom, double-tap to
// reset. Both stage cameras share one rig so the two cubes are always seen from the same angle.

// distance is a zoom factor relative to the distance that fits the cube in its slot
export const DEFAULT_VIEW = { azimuth: 0.62, elevation: 0.46, distance: 1, targetY: -0.3 };

export class OrbitRig {
  constructor() {
    this.reset();
    this.enabled = true;
    this.onChange = null;
  }

  reset() {
    Object.assign(this, structuredClone(DEFAULT_VIEW));
  }

  /** Place a camera according to the rig (optionally with an extra azimuth offset). */
  apply(camera, fit, extra = {}) {
    const az = this.azimuth + (extra.azimuth || 0);
    const el = Math.min(1.35, Math.max(-0.15, this.elevation + (extra.elevation || 0)));
    const d = fit * this.distance * (extra.distanceScale || 1);
    const ty = this.targetY + (extra.targetY || 0);
    camera.position.set(d * Math.cos(el) * Math.sin(az), ty + d * Math.sin(el), d * Math.cos(el) * Math.cos(az));
    camera.lookAt(0, ty, 0);
  }

  /** Wire pointer, wheel and touch gestures on an element. */
  attach(el) {
    const pts = new Map();
    let lastTap = 0, pinch0 = 0, dist0 = 0;
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = this.distance;
      }
      const now = performance.now();
      if (e.pointerType !== 'mouse' && now - lastTap < 320 && pts.size === 1) { this.reset(); this.onChange?.(); }
      lastTap = now;
    });
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      if (pts.size === 1) {
        this.azimuth -= (e.clientX - p.x) * 0.0085;
        this.elevation = Math.min(1.35, Math.max(-0.15, this.elevation + (e.clientY - p.y) * 0.0065));
        this.onChange?.();
      }
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0 > 0) this.distance = Math.min(2.2, Math.max(0.55, (dist0 * pinch0) / d));
        this.onChange?.();
      }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('dblclick', () => { this.reset(); this.onChange?.(); });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distance = Math.min(2.2, Math.max(0.55, this.distance * Math.exp(e.deltaY * 0.001)));
      this.onChange?.();
    }, { passive: false });
  }
}
