// audio.js — every sound is synthesized with WebAudio (no audio files).
//  * turn click: a short band-passed noise burst (the plastic "tick") plus a tiny pitch blip whose
//    pitch depends on the face, so different faces sound subtly different.
//  * solved chord: a soft, slowly decaying major-ninth chord.
// The same functions drive an OfflineAudioContext to render the film's soundtrack to WAV.

const FACE_PITCH = { U: 1180, D: 820, R: 1040, L: 900, F: 1110, B: 960, M: 760, E: 740, S: 780, x: 600, y: 600, z: 600 };

/** Deterministic noise buffer (seeded LCG) so offline renders are reproducible. */
function noiseBuffer(ctx) {
  const len = Math.floor(ctx.sampleRate * 0.08);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < len; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff - 1); }
  return buf;
}

export function scheduleClick(ctx, dest, noise, t, face, gain = 1, pan = 0) {
  const out = ctx.createGain();
  out.gain.value = gain;
  let node = out;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; out.connect(p); node = p; }
  node.connect(dest);
  // noise tick
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2600 + (FACE_PITCH[face] || 1000) * 0.9;
  bp.Q.value = 1.4;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.55, t + 0.002);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  src.connect(bp).connect(ng).connect(out);
  src.start(t);
  src.stop(t + 0.07);
  // pitch blip
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  const f0 = FACE_PITCH[face] || 1000;
  osc.frequency.setValueAtTime(f0 * 1.25, t);
  osc.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 0.03);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.12, t + 0.002);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  osc.connect(og).connect(out);
  osc.start(t);
  osc.stop(t + 0.05);
}

export function scheduleChord(ctx, dest, t, gain = 1, root = 261.63) {
  const ratios = [1, 1.25, 1.5, 2, 2.25]; // major add9 voicing
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t);
  master.gain.exponentialRampToValueAtTime(0.16 * gain, t + 0.04);
  master.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 2400;
  master.connect(lp).connect(dest);
  ratios.forEach((r, i) => {
    const o = ctx.createOscillator();
    o.type = i % 2 ? 'sine' : 'triangle';
    o.frequency.value = root * r;
    const g = ctx.createGain();
    g.gain.value = 1 / ratios.length;
    o.connect(g).connect(master);
    o.start(t + i * 0.035);
    o.stop(t + 2.8);
  });
}

export class AudioEngine {
  constructor() { this.ctx = null; this.muted = false; this.noise = null; }
  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);
    this.noise = noiseBuffer(this.ctx);
    return this.ctx;
  }
  resume() { const c = this.ensure(); if (c && c.state === 'suspended') c.resume(); }
  click(face, gain = 1, pan = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    scheduleClick(this.ctx, this.master, this.noise, this.ctx.currentTime + 0.005, face, gain, pan);
  }
  chord(gain = 1, root) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    scheduleChord(this.ctx, this.master, this.ctx.currentTime + 0.01, gain, root);
  }
}

/** Render a list of {t, type:'click'|'chord', face, gain, pan, root} events to a WAV (ArrayBuffer). */
export async function renderOfflineWav(events, duration, sampleRate = 48000) {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(ctx.destination);
  const noise = noiseBuffer(ctx);
  for (const e of events) {
    if (e.t >= duration) continue;
    if (e.type === 'click') scheduleClick(ctx, master, noise, e.t, e.face, e.gain ?? 1, e.pan ?? 0);
    else scheduleChord(ctx, master, e.t, e.gain ?? 1, e.root);
  }
  const buf = await ctx.startRendering();
  return encodeWav(buf);
}

function encodeWav(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, data[c][i]));
    out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
  }
  return out.buffer;
}
