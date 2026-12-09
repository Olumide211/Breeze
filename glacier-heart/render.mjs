// =====================================================================================
// GLACIER HEART — render.mjs
// Offline deterministic renderer: Node + Puppeteer drive glacier-heart.html?render=1 in headless
// Chrome, call window.renderFrame(n) for n = 0…1799 and save the canvas to frames/%05d.png.
// Resumable (existing frames are skipped) and splittable into frame ranges / parallel workers.
//
//   node render.mjs frames [--from 0] [--to 1799] [--step 1] [--workers 1]
//   node render.mjs stills [--times 3,9,14] [--prefix qc]      → stills/<prefix>_<T>.png
//   node render.mjs motion --from 20 --to 25 [--w 960 --h 540]  → tests/motion_<from>_<to>.mp4
//   node render.mjs check                                       → determinism check (same frame twice + ?t=)
//   node render.mjs encode                                      → render/video_only.mp4 + mux audio → render/glacier-heart.mp4
// =====================================================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from './server.mjs';
import { FRAMES, FPS } from './timeline.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const cmd = args[0] || 'frames';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const CHROME = process.env.CHROME_PATH || ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const PORT = +(opt('port', 8130));

const GPU_FLAG_SETS = [
  ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'],
  ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
];

async function openPage(query = '', viewport = { width: 1920, height: 1080 }) {
  let lastErr;
  for (const flags of (process.env.GH_SWIFTSHADER ? GPU_FLAG_SETS.slice(1) : GPU_FLAG_SETS)) {
    const browser = await puppeteer.launch({
      executablePath: CHROME, headless: true, protocolTimeout: 0,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${viewport.width},${viewport.height}`, ...flags],
    });
    const page = await browser.newPage();
    await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /error/i.test(t)) errors.push(t); if (process.env.GH_VERBOSE) console.log('  [page]', t); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/glacier-heart.html?render=1${query}`, { waitUntil: 'load', timeout: 0 });
    try {
      await page.waitForFunction('window.__ready === true || window.__error', { timeout: 0, polling: 500 });
      const err = await page.evaluate('window.__error || null');
      if (err) throw new Error(err);
      await page.evaluate('document.fonts.ready.then(() => true)');
      const info = await page.evaluate(() => { const gl = document.getElementById('gl').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
      console.log(`[render] page ready (${flags[0]}): ${info}`);
      return { browser, page, errors };
    } catch (e) { lastErr = e; console.log(`[render] flags ${flags.join(' ')} failed: ${String(e.message).slice(0, 300)}`); await browser.close(); }
  }
  throw lastErr;
}
async function grab(page, fn, arg) {
  const url = await page.evaluate((fnName, a) => { window[fnName](a); return document.getElementById('gl').toDataURL('image/png'); }, fn, arg);
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}
const fmtT = (t) => (Number.isInteger(t) ? String(t) : String(+t.toFixed(2)));

async function renderFrames(from, to, step) {
  const dir = path.join(ROOT, 'frames'); fs.mkdirSync(dir, { recursive: true });
  const todo = []; for (let n = from; n <= to; n += step) if (!fs.existsSync(path.join(dir, `${String(n).padStart(5, '0')}.png`))) todo.push(n);
  console.log(`[render] frames ${from}..${to} step ${step}: ${todo.length} to render`);
  if (!todo.length) return;
  const { browser, page } = await openPage();
  const t0 = Date.now(); let done = 0;
  for (const n of todo) {
    const buf = await grab(page, 'renderFrame', n);
    const f = path.join(dir, `${String(n).padStart(5, '0')}.png`);
    fs.writeFileSync(f + '.tmp', buf); fs.renameSync(f + '.tmp', f);
    done++;
    const el = (Date.now() - t0) / 1000, per = el / done, eta = per * (todo.length - done);
    if (done % 5 === 0 || done === todo.length) console.log(`[render] frame ${n} (${done}/${todo.length}) ${per.toFixed(2)} s/frame, ETA ${(eta / 60).toFixed(1)} min`);
  }
  await browser.close();
}

async function main() {
  const srv = await startServer(PORT);
  try {
    if (cmd === 'frames') {
      const from = +opt('from', 0), to = +opt('to', FRAMES - 1), step = +opt('step', 1), workers = +opt('workers', 1);
      if (workers > 1) {
        // split into interleaved ranges handled by child processes (each its own browser)
        const kids = [];
        for (let w = 0; w < workers; w++) {
          kids.push(new Promise((res) => {
            const p = spawn(process.execPath, [fileURLToPath(import.meta.url), 'frames', '--from', String(from + w * step), '--to', String(to), '--step', String(step * workers), '--port', String(PORT + 1 + w)], { stdio: 'inherit' });
            p.on('exit', res);
          }));
        }
        await Promise.all(kids);
      } else await renderFrames(from, to, step);
    } else if (cmd === 'stills') {
      const times = (opt('times', '3,9,14,22,28,36,40,44.8,50,55.5,58.8')).split(',').map(Number);
      const prefix = opt('prefix', 'qc');
      const q = opt('query', '');
      const dir = path.join(ROOT, opt('dir', 'stills')); fs.mkdirSync(dir, { recursive: true });
      const { browser, page, errors } = await openPage(q);
      for (const t of times) {
        const t0 = Date.now();
        const buf = await grab(page, 'renderTime', t);
        fs.writeFileSync(path.join(dir, `${prefix}_${fmtT(t)}.png`), buf);
        console.log(`[stills] T=${t} → ${prefix}_${fmtT(t)}.png (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      }
      const dbg = await page.evaluate(() => window.getDebug && window.getDebug());
      console.log('[stills] debug', JSON.stringify(dbg));
      if (errors.length) console.log('[stills] page errors:\n  ' + errors.slice(0, 20).join('\n  '));
      await browser.close();
    } else if (cmd === 'motion') {
      const from = +opt('from', 20), to = +opt('to', 25), w = +opt('w', 960), h = +opt('h', 540);
      const dir = path.join(ROOT, 'tests', `motion_${from}_${to}`); fs.mkdirSync(dir, { recursive: true });
      const { browser, page } = await openPage(`&w=${w}&h=${h}`, { width: w, height: h });
      const cams = [];
      for (let n = Math.round(from * FPS); n <= Math.round(to * FPS); n++) {
        const f = path.join(dir, `${String(n).padStart(5, '0')}.png`);
        const tf = Date.now(); const buf = await grab(page, 'renderFrame', n); fs.writeFileSync(f, buf); console.log('[motion] frame', n, ((Date.now() - tf) / 1000).toFixed(2) + ' s');
        cams.push(await page.evaluate(() => window.getCamera()));
      }
      await browser.close();
      // camera delta report (jitter / snap detection)
      let maxJerk = 0, maxStep = 0, at = 0;
      for (let i = 2; i < cams.length; i++) {
        const a = cams[i - 2], b = cams[i - 1], c = cams[i];
        const step = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
        const jerk = Math.hypot(c[0] - 2 * b[0] + a[0], c[1] - 2 * b[1] + a[1], c[2] - 2 * b[2] + a[2]);
        if (jerk > maxJerk) { maxJerk = jerk; at = from + i / FPS; } maxStep = Math.max(maxStep, step);
      }
      fs.writeFileSync(path.join(ROOT, 'tests', `motion_${from}_${to}.json`), JSON.stringify({ maxStep, maxJerk, at, cams }, null, 0));
      console.log(`[motion] max camera step ${maxStep.toFixed(3)} m/frame, max 2nd difference ${maxJerk.toFixed(4)} m at T≈${at.toFixed(2)}`);
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-start_number', String(Math.round(from * FPS)), '-i', path.join(dir, '%05d.png'), '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', path.join(ROOT, 'tests', `motion_${from}_${to}.mp4`)]);
    } else if (cmd === 'check') {
      const n = +opt('frame', 1340), T = n / FPS;
      const { browser, page } = await openPage();
      const a = await grab(page, 'renderFrame', n);
      await grab(page, 'renderFrame', 300);
      const b = await grab(page, 'renderFrame', n);
      await browser.close();
      const { browser: b2, page: p2 } = await openPage(`&t=${T}`);
      const c = await grab(p2, 'renderFrame', n);
      await b2.close();
      fs.mkdirSync(path.join(ROOT, 'tests'), { recursive: true });
      for (const [k, buf] of [['a', a], ['b', b], ['c', c]]) fs.writeFileSync(path.join(ROOT, 'tests', `det_${k}.png`), buf);
      const same = (x, y) => execFileSync('ffmpeg', ['-v', 'error', '-i', x, '-i', y, '-filter_complex', 'psnr', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const r = (x, y) => { try { return execFileSync('sh', ['-c', `ffmpeg -i ${x} -i ${y} -filter_complex "blend=all_mode=difference,signalstats" -f null - 2>&1 | grep -o "YMAX:[0-9]*" | sort -u | head -3; cmp -s ${x} ${y} && echo BYTE-IDENTICAL || echo DIFFERENT-BYTES`], { encoding: 'utf8' }); } catch (e) { return String(e); } };
      const tdir = path.join(ROOT, 'tests');
      console.log('[check] same frame twice:', r(path.join(tdir, 'det_a.png'), path.join(tdir, 'det_b.png')).trim().replace(/\n/g, ' '));
      console.log('[check] sequential vs ?t=:', r(path.join(tdir, 'det_a.png'), path.join(tdir, 'det_c.png')).trim().replace(/\n/g, ' '));
      void same;
    } else if (cmd === 'encode') {
      fs.mkdirSync(path.join(ROOT, 'render'), { recursive: true });
      const missing = []; for (let n = 0; n < FRAMES; n++) if (!fs.existsSync(path.join(ROOT, 'frames', `${String(n).padStart(5, '0')}.png`))) missing.push(n);
      if (missing.length) { console.log(`[encode] ${missing.length} frames missing, e.g. ${missing.slice(0, 10).join(',')}`); process.exitCode = 1; return; }
      const vOnly = path.join(ROOT, 'render', 'video_only.mp4');
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(ROOT, 'frames', '%05d.png'), '-frames:v', String(FRAMES), '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', vOnly], { stdio: 'inherit' });
      const mix = path.join(ROOT, 'audio', 'mix.wav');
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', vOnly, '-i', mix, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-t', '60', '-movflags', '+faststart', path.join(ROOT, 'render', 'glacier-heart.mp4')], { stdio: 'inherit' });
      console.log('[encode] wrote render/glacier-heart.mp4');
    }
  } finally { srv.close(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
