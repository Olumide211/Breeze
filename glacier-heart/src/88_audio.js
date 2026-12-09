// LIVE AUDIO (WebAudio): CINEMATIC plays the same audio/cues.json as the offline mix, scheduled by the
// cinematic time T; PLAY mixes the same recordings by position, speed and events. Recordings only:
// no oscillators, no generated noise, playbackRate always 1 (no pitch changes).

const AUD = { ctx: null, buffers: new Map(), cues: null, master: null, started: false, playing: [], cineT0: 0, lastT: -1, loops: {}, ready: null };

async function audioLoad() {
  if (AUD.ready) return AUD.ready;
  AUD.ready = (async () => {
    const res = await fetch('audio/cues.json'); AUD.cues = (await res.json()).cues;
    const files = new Set(AUD.cues.map((c) => c.file));
    for (const f of ['ambience/wind_open_ice_loop', 'ambience/cave_drone_loop', 'ambience/cave_drips_loop_01', 'ambience/wind_cold_loop', 'sled/sled_snow_loop', 'sled/sled_ice_loop_01',
      'sled/ice_scrape_01', 'sled/ice_scrape_02', 'sled/ice_scrape_03', 'sled/sled_ice_slash', 'whoosh/whoosh_03', 'glass/icicle_break_01', 'ice/ice_shatter_03']) files.add(`assets/audio/${f}.ogg`);
    for (let i = 1; i <= 4; i++) files.add(`assets/audio/glass/glass_ting_0${i}.ogg`);
    await Promise.all([...files].map(async (f) => {
      const ab = await (await fetch(f)).arrayBuffer();
      AUD.buffers.set(f, await AUD.ctx.decodeAudioData(ab));
    }));
  })();
  return AUD.ready;
}
function audioInit() {
  if (AUD.ctx) return;
  AUD.ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 48000 });
  AUD.master = AUD.ctx.createGain(); AUD.master.gain.value = 0.9; AUD.master.connect(AUD.ctx.destination);
}
const dbToGain = (db) => Math.pow(10, db / 20);

/** Starts one cue at audio-context time `when`, `offset` seconds into the cue. */
function playCue(c, when, offset = 0) {
  const buf = AUD.buffers.get(c.file); if (!buf) return null;
  const ctx = AUD.ctx;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = !!c.loop;
  const g = ctx.createGain(); const pan = ctx.createStereoPanner(); pan.pan.value = c.pan || 0;
  let node = src;
  if (c.lowpassHz) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = c.lowpassHz; src.connect(lp); node = lp; }
  node.connect(g); g.connect(pan); pan.connect(AUD.master);
  const len = c.loop ? c.end - c.start : Math.min(buf.duration - (c.trimStart || 0), (c.end ?? 1e9) - c.start);
  const base = dbToGain(c.gainDb);
  // gain envelope (fade in / out) in cue-local time, starting at `offset`
  const env = (t) => { let k = 1; if (c.fadeIn > 0) k *= Math.min(1, t / c.fadeIn); const fo = c.fadeOut || 0.01; if (t > len - fo) k *= Math.max(0, (len - t) / fo); return base * k; };
  g.gain.setValueAtTime(env(offset), when);
  if (c.fadeIn > 0 && offset < c.fadeIn) g.gain.linearRampToValueAtTime(base, when + (c.fadeIn - offset));
  const foStart = len - (c.fadeOut || 0.01);
  if (foStart > offset) g.gain.setValueAtTime(base, when + (foStart - offset));
  g.gain.linearRampToValueAtTime(0, when + Math.max(0.01, len - offset));
  const startIn = c.loop ? ((c.trimStart || 0) + offset) % buf.duration : (c.trimStart || 0) + offset;
  src.start(when, startIn); src.stop(when + Math.max(0.01, len - offset) + 0.05);
  const h = { src, g, c }; AUD.playing.push(h); src.onended = () => { const i = AUD.playing.indexOf(h); if (i >= 0) AUD.playing.splice(i, 1); };
  return h;
}
function stopAllCues() { for (const h of AUD.playing.slice()) { try { h.src.stop(); } catch (e) { /* already stopped */ } } AUD.playing.length = 0; }

/** Called on the click that starts the cinematic. */
function startLiveAudio() {
  if (RENDER_MODE) return;
  audioInit(); AUD.ctx.resume();
  audioLoad().then(() => { AUD.started = true; AUD.lastT = -1; });
}
/** Schedules the cue sheet against cinematic time T (re-syncs on loop / seek). */
function liveAudioTick(T) {
  if (!AUD.started || MODE !== 'cinematic') return;
  const now = AUD.ctx.currentTime;
  if (AUD.lastT < 0 || T < AUD.lastT - 0.05 || T - AUD.lastT > 0.5) {
    // (re)start: everything that should be sounding at T, offset into the cue
    stopAllCues();
    for (const c of AUD.cues) {
      const buf = AUD.buffers.get(c.file); if (!buf) continue;
      const len = c.loop ? c.end - c.start : Math.min(buf.duration - (c.trimStart || 0), (c.end ?? 1e9) - c.start);
      if (c.start <= T && c.start + len > T) playCue(c, now + 0.02, T - c.start);
    }
  } else {
    for (const c of AUD.cues) if (c.start > AUD.lastT && c.start <= T + 0.15 && c.start > T - 0.0) { if (!c._sched || c._sched < now - 1) { playCue(c, now + (c.start - T)); c._sched = now; } }
  }
  for (const c of AUD.cues) if (c._sched && c.start < T - 1) c._sched = 0;
  AUD.lastT = T;
}

// ---------------------------------------------------------------- PLAY audio
function playLoop(name, file) {
  const buf = AUD.buffers.get(`assets/audio/${file}.ogg`); if (!buf) return null;
  const src = AUD.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const g = AUD.ctx.createGain(); g.gain.value = 0; src.connect(g); g.connect(AUD.master); src.start();
  AUD.loops[name] = { src, g }; return AUD.loops[name];
}
function playShot(file, db, pan = 0) { playCue({ file: `assets/audio/${file}.ogg`, start: 0, gainDb: db, pan, fadeIn: 0, fadeOut: 0.02, loop: false, trimStart: 0 }, AUD.ctx.currentTime + 0.005); }
function playAudioStart() {
  audioInit(); AUD.ctx.resume(); stopAllCues(); AUD.started = false;
  audioLoad().then(() => {
    if (MODE !== 'play') return;
    for (const [n, f] of [['wind', 'ambience/wind_open_ice_loop'], ['windGl', 'ambience/wind_cold_loop'], ['drone', 'ambience/cave_drone_loop'], ['drips', 'ambience/cave_drips_loop_01'], ['snow', 'sled/sled_snow_loop'], ['ice', 'sled/sled_ice_loop_01']]) if (!AUD.loops[n]) playLoop(n, f);
    AUD.playReady = true;
  });
}
function playAudioStop() {
  for (const k in AUD.loops) { try { AUD.loops[k].src.stop(); } catch (e) { /* stopped */ } }
  AUD.loops = {}; AUD.playReady = false;
  if (AUD.ctx) { AUD.started = true; AUD.lastT = -1; }
}
let _tingI = 0;
function playAudioTick(dt, events) {
  if (!AUD.playReady) return;
  const P = TL.PLACES, s = PLAY.s, inCave = s > P.mouth && s < P.wall, lake = s >= P.wall;
  const v = clamp(PLAY.speed / 22, 0, 1.6), t = AUD.ctx.currentTime;
  const set = (n, db) => { const l = AUD.loops[n]; if (l) l.g.gain.setTargetAtTime(db === null ? 0 : dbToGain(db), t, 0.25); };
  set('wind', lake ? -18 : null); set('windGl', !inCave && !lake ? -16 : null);
  set('drone', inCave ? -18 : null); set('drips', inCave ? -24 : null);
  set('snow', !inCave && !lake && !PLAY.finished ? -14 + 6 * Math.log10(0.1 + v) : null);
  set('ice', (inCave || lake) && !PLAY.finished ? -16 + 8 * Math.log10(0.1 + v) : null);
  if (Math.abs(TL.bankDegAtS(s)) > 15 && inCave && Math.random() < dt * 0.6) playShot('sled/sled_ice_slash', -16, 0);
  for (const e of events) {
    if (e[0] === 'shard') { playShot(`glass/glass_ting_0${(_tingI++ % 4) + 1}`, -12, clamp(e[1] / 2.5, -0.8, 0.8)); }
    else if (e[0] === 'scrape') playShot(`sled/ice_scrape_0${1 + Math.floor(Math.random() * 3)}`, -12, e[1] * 0.6);
    else if (e[0] === 'icicle') { playShot('glass/icicle_break_01', -10, Math.sign(e[1]) * 0.6); playShot('ice/ice_shatter_03', -20, Math.sign(e[1]) * 0.6); }
    else if (e[0] === 'breakout') { for (const [f, db] of [['ice/ice_shatter_05', -2], ['ice/ice_shatter_01', -5], ['impacts/impact_soft_01', -4], ['whoosh/whoosh_06', -8]]) playShot(f, db); }
  }
  if (PLAY.boost && !AUD._boost) playShot('whoosh/whoosh_03', -12);
  AUD._boost = PLAY.boost;
}
