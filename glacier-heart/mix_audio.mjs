// mix_audio.mjs — builds audio/cues.json from the shared timeline (§10 cue plan) and renders audio/mix.wav
// (48 kHz stereo, exactly 60.000 s) with ffmpeg: atrim / adelay / volume / afade / pan / input looping /
// lowpass / amix=normalize=0, then a two-pass loudnorm (I=-16, TP=-1.5, LRA=11). Recorded files only:
// no synthesis, no pitch changes.
//   node mix_audio.mjs            → cues.json + mix.wav
//   node mix_audio.mjs --cues     → cues.json only
import { execFileSync, spawnSync as require_spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as TL from './timeline.mjs';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const A = (f) => `assets/audio/${f}.ogg`;
const E = TL.EVENTS;
const END = E.fade[1];                 // 57.0: every cave / lake sound is gone by here
const DUR = {};
function dur(file) {
  if (DUR[file] == null) DUR[file] = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(ROOT, file)]).toString());
  return DUR[file];
}

// ---------------------------------------------------------------- cue builders
const cues = [];
/** One-shot: plays the file from trimStart (fadeOut applies at its natural end, or at `end` if given). */
function shot(f, start, gainDb, pan = 0, o = {}) { cues.push({ file: A(f), start: r3(start), gainDb, pan, fadeIn: o.fadeIn ?? 0, fadeOut: o.fadeOut ?? 0, loop: false, trimStart: o.trimStart ?? 0, trimEnd: o.trimEnd ?? null, end: o.end ?? null, lowpassHz: o.lowpassHz ?? null, tag: o.tag ?? '' }); }
/** Loop: the file is looped for [start, end] (seamless crossfaded loops supplied in the pack). */
function loop(f, start, end, gainDb, fadeIn, fadeOut, pan = 0, o = {}) { cues.push({ file: A(f), start: r3(start), end: r3(end), gainDb, pan, fadeIn, fadeOut, loop: true, trimStart: o.trimStart ?? 0, trimEnd: null, lowpassHz: o.lowpassHz ?? null, tag: o.tag ?? '' }); }
const r3 = (x) => Math.round(x * 1000) / 1000;

function buildCues() {
  const [B1, B2, B3] = TL.BANK_PEAKS, BO = E.breakout;
  // ---- 0–6 drone over the glacier
  loop('ambience/wind_cold_loop', 0.0, 8.4, -16, 1.5, 8.4 - E.mouthSled, 0, { tag: 'glacier wind' });
  loop('sled/sled_snow_loop', 0.3, 8.2, -14, 1.5, 1.2, 0, { tag: 'runners on snow' });
  shot('metal_wood/lantern_swing', 1.0, -14); shot('metal_wood/lantern_swing', 4.4, -14);
  shot('metal_wood/lantern_jingle_01', 3.2, -18, -0.2); shot('metal_wood/lantern_jingle_02', 5.4, -18);
  shot('whoosh/whoosh_pass_ski', E.mouthSled - 0.3, -10, 0, { tag: 'camera swoop' });
  // ---- 6–18 dive and hall
  shot('whoosh/whoosh_01', E.mouthCamera + 0.1, -10, 0, { tag: 'mouth' });
  shot('metal_wood/chain_creak', 8.0, -24); shot('metal_wood/lantern_swing', 7.0, -12);
  loop('ambience/cave_drone_loop', E.mouthSled, 45.0, -18, 2.5, 45.0 - 43.6, 0, { tag: 'cave bed' });
  loop('sled/sled_ice_loop_01', 7.4, 18.5, -20, 1.2, 1.0, 0, { tag: 'runners on ice (hall)' });
  loop('ambience/wind_whistle_loop', 9.0, 31.0, -26, 3, 2);
  loop('ambience/cave_drips_loop_01', 9.0, 32.0, -22, 2, 2, -0.4);
  loop('ambience/cave_drips_loop_02', 14.0, 30.0, -24, 2, 2, 0.5);
  shot('ice/ice_creak_01', 11.0, -20, -0.5); shot('ice/ice_crack_01', 13.2, -16, 0.6); shot('ice/ice_crackle_01', 15.6, -22, -0.3);
  shot('ice/ice_crack_02', 16.4, -18, 0.4); shot('ice/ice_creak_02', 19.0, -22, -0.4);
  shot('metal_wood/wood_creak_01', 10.4, -22); shot('metal_wood/wood_creak_chair_01', 17.0, -24);
  // ---- 18–32 tunnel
  loop('sled/sled_ice_loop_01', 17.5, 32.5, -14, 1.0, 1.5, 0, { tag: 'runners on ice (tunnel)' });
  loop('sled/sled_ice_loop_02', 18.5, 32.0, -22, 1.0, 1.5);
  shot('whoosh/whoosh_02', 18.3, -10); shot('whoosh/whoosh_03', B1 - 0.3, -12); shot('whoosh/whoosh_04', B2 - 0.3, -12, 0.3); shot('whoosh/whoosh_05', B3 - 0.3, -12, -0.3);
  const bank = [[B1, 'sled/ice_scrape_01', -14, -0.5, -12], [B2, 'sled/ice_scrape_02', -14, 0.5, -12], [B3, 'sled/ice_scrape_03', -16, -0.4, -14]];
  for (const [t, f, g, p, gs] of bank) { shot(f, t, g, p, { tag: 'bank peak' }); shot('sled/sled_ice_slash', t, gs, p, { tag: 'bank peak' }); shot('metal_wood/lantern_jingle_03', t, -20); }
  shot('ice/ice_crack_03', 19.8, -16, 0.7); shot('ice/ice_crack_alt_01', 23.4, -24, -0.6); shot('ice/ice_crack_04', 24.6, -18, -0.6);
  shot('ice/ice_crack_alt_02', 28.4, -24, 0.7); shot('ice/ice_crack_alt_03', 31.2, -24, -0.5);
  shot('metal_wood/wood_squeak_01', 22.4, -26); shot('metal_wood/rope_creak_01', 25.2, -26); shot('metal_wood/wood_squeak_02', 27.7, -26); shot('metal_wood/rope_creak_02', 30.9, -26);
  // ---- 32–44 chamber
  loop('ambience/cave_drips_reverb_loop', 31.0, BO - 0.2, -20, 3, 0.4);
  loop('sled/sled_ice_loop_01', 32.0, BO - 0.1, -24, 1.5, 0.3); loop('sled/sled_ice_loop_02', 32.0, BO - 0.1, -24, 1.5, 0.3);
  shot('metal_wood/lantern_swing', 33.0, -14);
  shot('glass/chime_01', 32.3, -20); shot('glass/icicle_tinkle_01', 33.4, -22, -0.5); shot('glass/icicle_tinkle_02', 34.2, -24, 0.6);
  shot('glass/chime_02', 38.3, -22); shot('glass/icicle_tinkle_03', 39.2, -24, -0.4); shot('glass/icicle_tinkle_04', 40.1, -24, 0.5);
  shot('metal_wood/wood_creak_chair_02', 36.8, -26);
  const [F1, F2] = E.icicleFalls;
  shot('glass/icicle_break_01', F1.hit, -10, -0.7, { tag: 'icicle F1' }); shot('ice/ice_shatter_03', F1.hit + 0.05, -22, -0.7, { tag: 'icicle F1' });
  shot('glass/icicle_break_02', F2.hit, -10, 0.6, { tag: 'icicle F2' }); shot('ice/ice_shatter_04', F2.hit + 0.05, -24, 0.6, { tag: 'icicle F2' });
  shot('impacts/rumble_swell', E.wallCracks[0] - 1.8, -12, 0, { fadeIn: 4.0, fadeOut: 3.0, tag: 'build' });
  shot('ice/ice_fracture_01', E.wallCracks[0], -18, -0.3, { tag: 'wall crack' }); shot('ice/ice_fracture_02', E.wallCracks[1], -16, 0.3, { tag: 'wall crack' }); shot('ice/ice_fracture_03', E.wallCracks[2], -14, 0, { tag: 'wall crack' });
  shot('impacts/glacier_roar', 42.6, -9, 0, { fadeOut: 3, tag: 'build' });
  // ---- 44.6 breakout (all relative to the shatter frame)
  shot('ice/ice_shatter_05', BO - 0.05, -2, 0, { tag: 'breakout' }); shot('ice/ice_shatter_01', BO, -5, 0, { tag: 'breakout' }); shot('ice/ice_shatter_02', BO + 0.02, -6, 0, { tag: 'breakout' });
  shot('ice/ice_shatter_03', BO + 0.12, -9, -0.5, { tag: 'breakout' }); shot('ice/ice_shatter_04', BO + 0.25, -9, 0.5, { tag: 'breakout' });
  shot('impacts/impact_soft_01', BO - 0.02, -4, 0, { tag: 'breakout' }); shot('impacts/impact_soft_02', BO - 0.02, -5, 0, { tag: 'breakout' });
  shot('ice/ice_crack_02', BO + 0.3, -14); shot('whoosh/whoosh_06', BO + 0.4, -8); shot('metal_wood/lantern_swing', BO + 0.5, -10);
  shot('metal_wood/lantern_jingle_01', BO + 0.7, -16); shot('metal_wood/wood_creak_01', BO + 0.8, -20);
  // ---- 44.6–57 lake
  loop('ambience/wind_open_ice_loop', BO, END, -18, 3.0, 0.7, 0, { tag: 'lake wind' });
  loop('ambience/lake_ice_ambience_loop', 45.0, END, -20, 3, 0.7);
  loop('ambience/wind_strong_loop', 46.0, 56.0, -28, 4, 1.0, -0.2);
  loop('sled/sled_ice_loop_01', 45.0, 55.0, -19, 0.6, 2.0, 0, { tag: 'runners on lake ice' }); loop('sled/sled_ice_loop_02', 45.5, 53.0, -26, 1, 2);
  shot('ice/ice_creak_02', 47.2, -26, 0.3); shot('ice/ice_fracture_03', 50.4, -26, -0.5, { lowpassHz: 3000, tag: 'far boom' }); shot('ice/ice_crack_alt_02', 52.0, -30);
  shot('whoosh/whoosh_01', 48.6, -18); shot('whoosh/whoosh_02', 54.2, -20); shot('metal_wood/lantern_swing', 55.0, -14);
  // ---- shard pickups
  TL.SHARDS.forEach((s, i) => {
    const pan = Math.max(-0.8, Math.min(0.8, s.lateral / 2.5));
    shot(`glass/glass_ting_0${(i % 4) + 1}`, s.T, -12, r3(pan), { tag: `shard ${String(s.id).padStart(2, '0')}` });
    if (s.id === 8 || s.id === 16) shot('glass/glass_clink_01', s.T, -24, r3(pan), { tag: `shard ${String(s.id).padStart(2, '0')}` });
  });
  // ---- 57–60 title
  shot('glass/chime_02', E.title + 0.2, -24, 0, { tag: 'title chime' });
  cues[cues.length - 1].allowAfterCut = true;
  // global rule: everything except the title chime is gone by 57.0 (≤ 30 ms fade at the cut)
  for (const c of cues) {
    if (c.allowAfterCut) continue;
    const d = dur(c.file);
    const naturalEnd = c.loop ? c.end : c.start + (c.trimEnd ?? d) - c.trimStart;
    if (naturalEnd > END) { c.end = END; c.fadeOut = Math.max(Math.min(c.fadeOut || 0.03, END - c.start), 0.03); c.cutAt = END; }
  }
  cues.sort((a, b) => a.start - b.start);
  return cues;
}

// ---------------------------------------------------------------- render
function run(args) { return execFileSync('ffmpeg', args, { cwd: ROOT, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }); }
function renderMix(cues) {
  const inputs = [], chains = [];
  cues.forEach((c, i) => {
    if (c.loop) inputs.push('-stream_loop', '-1');
    inputs.push('-i', c.file);
    const d = dur(c.file);
    const len = c.loop ? c.end - c.start : Math.min((c.trimEnd ?? d) - c.trimStart, (c.end ?? 1e9) - c.start);
    const f = [`aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo`, `atrim=start=${c.trimStart}:duration=${len.toFixed(4)}`, 'asetpts=PTS-STARTPTS', `volume=${c.gainDb}dB`];
    if (c.fadeIn > 0) f.push(`afade=t=in:st=0:d=${c.fadeIn}`);
    if (c.fadeOut > 0) f.push(`afade=t=out:st=${Math.max(0, len - c.fadeOut).toFixed(4)}:d=${c.fadeOut}`);
    else f.push(`afade=t=out:st=${Math.max(0, len - 0.01).toFixed(4)}:d=0.01`);
    if (c.lowpassHz) f.push(`lowpass=f=${c.lowpassHz}`);
    if (c.pan) {
      // equal-power balance for a stereo source (centre = unity)
      const ang = (c.pan + 1) * Math.PI / 4, gl = Math.cos(ang) * Math.SQRT2, gr = Math.sin(ang) * Math.SQRT2;
      f.push(`pan=stereo|c0=${Math.min(1, gl).toFixed(4)}*c0|c1=${Math.min(1, gr).toFixed(4)}*c1`);
    }
    const ms = Math.round(c.start * 1000);
    f.push(`adelay=delays=${ms}|${ms}:all=1`);
    chains.push(`[${i}:a]${f.join(',')}[c${i}]`);
  });
  const mix = `${cues.map((_, i) => `[c${i}]`).join('')}amix=inputs=${cues.length}:normalize=0:dropout_transition=0,apad=whole_dur=60,atrim=0:60,alimiter=limit=0.095:attack=2:release=120:level=false:asc=1[pre]`;  // peak control so the loudness gain stays linear
  const graph = chains.concat(mix).join(';\n');
  fs.mkdirSync(path.join(ROOT, 'audio'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'audio/filter_graph.txt'), graph);
  console.log(`[mix] ${cues.length} cues → premix`);
  run(['-y', '-hide_banner', '-loglevel', 'error', ...inputs, '-filter_complex_script', 'audio/filter_graph.txt', '-map', '[pre]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_f32le', 'audio/premix.wav']);
  // pass 1: measure
  const out = execSyncStderr(['-hide_banner', '-i', 'audio/premix.wav', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']);
  const js = JSON.parse(out.slice(out.lastIndexOf('{'), out.lastIndexOf('}') + 1));
  console.log('[mix] pass 1', js.input_i, 'LUFS, TP', js.input_tp, 'LRA', js.input_lra);
  // pass 2: linear normalisation with the measured values, back to 48 kHz, exactly 60.000 s
  const ln = `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${js.input_i}:measured_TP=${js.input_tp}:measured_LRA=${js.input_lra}:measured_thresh=${js.input_thresh}:offset=${js.target_offset}:linear=true:print_format=json`;
  const out2 = execSyncStderr(['-y', '-hide_banner', '-i', 'audio/premix.wav', '-af', `${ln},aresample=48000,apad=whole_dur=60,atrim=0:60`, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s24le', 'audio/mix.wav']);
  const js2 = JSON.parse(out2.slice(out2.lastIndexOf('{'), out2.lastIndexOf('}') + 1));
  console.log('[mix] pass 2 output', js2.output_i, 'LUFS, TP', js2.output_tp, 'type', js2.normalization_type);
  fs.writeFileSync(path.join(ROOT, 'audio/loudnorm.json'), JSON.stringify({ pass1: js, pass2: js2 }, null, 2));
}
function execSyncStderr(args) {
  const r = require_spawn('ffmpeg', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stderr;
}

const cueList = buildCues();
fs.mkdirSync(path.join(ROOT, 'audio'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'audio/cues.json'), JSON.stringify({ sampleRate: 48000, duration: 60, generatedFrom: 'timeline.mjs', cues: cueList }, null, 1));
console.log(`[mix] wrote audio/cues.json (${cueList.length} cues)`);
if (!process.argv.includes('--cues')) renderMix(cueList);
