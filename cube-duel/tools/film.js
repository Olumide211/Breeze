// film.js — deterministic MP4 render. Drives window.__film.frame(i) (fixed 1/60 s steps, never the
// wall clock), screenshots every frame, pipes PNGs into ffmpeg (H.264, yuv420p, veryfast, CRF 18,
// 60 fps), renders the synthesized soundtrack offline (OfflineAudioContext → WAV) and muxes it.
// Usage: node tools/film.js landscape|portrait [maxFrames]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, renameSync, existsSync, unlinkSync } from 'node:fs';
import { serve, launch, newPage } from './browser.js';

const aspect = process.argv[2] || 'landscape';
const maxFrames = +(process.argv[3] || 6000);
const vp = aspect === 'portrait' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
mkdirSync('out', { recursive: true });
const silent = `out/.cube-duel-${aspect}-video.mp4`, wav = `out/.cube-duel-${aspect}.wav`, final = `out/cube-duel-${aspect}.mp4`;

const { srv, url } = await serve();
const browser = await launch();
const log = [];
const page = await newPage(browser, vp, log);
await page.goto(url + `?film=1&aspect=${aspect}&capture=1`);
await page.waitForFunction(() => window.__film && window.__film.ready, null, { timeout: 120000 });

const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '60', '-movflags', '+faststart', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
const ffDone = new Promise((r, j) => ff.on('close', (c) => (c === 0 ? r() : j(new Error('ffmpeg exit ' + c)))));
const t0 = Date.now();
let i = 0, done = false;
while (!done && i < maxFrames) {
  const r = await page.evaluate((k) => window.__film.frame(k), i);
  const png = await page.screenshot({ type: 'png' });
  if (!ff.stdin.write(png)) await new Promise((res) => ff.stdin.once('drain', res));
  done = r.done;
  i++;
  if (i % 120 === 0) console.log(`${aspect}: frame ${i} (t=${r.t.toFixed(2)} s) ${((Date.now() - t0) / i).toFixed(0)} ms/frame`);
}
// hold: done is reported on the first frame at tEnd; the final 2 s hold is already inside tEnd
ff.stdin.end();
await ffDone;
const info = await page.evaluate(() => window.__film.info);
let audio = 'none';
for (let attempt = 1; attempt <= 3 && audio === 'none'; attempt++) {
  try {
    const b64 = await page.evaluate(() => window.__film.audioWav());
    writeFileSync(wav, Buffer.from(b64, 'base64'));
    await new Promise((r, j) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', final], { stdio: 'inherit' })
      .on('close', (c) => (c === 0 ? r() : j(new Error('mux exit ' + c)))));
    audio = 'aac';
  } catch (e) { console.log(`audio attempt ${attempt} failed: ${e.message}`); }
}
if (audio === 'none') renameSync(silent, final); else if (existsSync(silent)) unlinkSync(silent);
const summary = { aspect, frames: i, seconds: i / 60, renderMinutes: +((Date.now() - t0) / 60000).toFixed(1), audio, info, console: log };
writeFileSync(`out/film-${aspect}.json`, JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ ...summary, console: log.length }, null, 1));
await browser.close(); srv.close();
