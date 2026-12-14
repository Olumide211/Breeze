// Deterministic frame dump: node render/render_frames.cjs <outdir> <vertical 0|1> [first] [last] [step]
// Opens index.html?render=1 in headless Chromium, steps WH.renderFrame(i) and saves the canvas as PNG.
// Already-written frames are skipped, so an interrupted run can simply be restarted.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 8765;
const THREE_DIR = process.env.THREE_DIR;          // optional: serve three.js from a local copy instead of the CDN
(async () => {
  const [out, vert, a, b, st] = process.argv.slice(2);
  const V = vert === '1', W = V ? 1080 : 1920, H = V ? 1920 : 1080;
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  if (THREE_DIR) await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', r => {
    r.fulfill({ path: path.join(THREE_DIR, r.request().url().split('three@0.170.0/')[1]), contentType: 'application/javascript' });
  });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[page]', m.text().slice(0, 400)); });
  await page.goto(`http://localhost:${PORT}/index.html?render=1${V ? '&vertical=1' : ''}`);
  if (!await page.evaluate(() => window.WH.ready)) { console.log('not ready', await page.evaluate(() => window.WH.error)); process.exit(1); }
  const N = await page.evaluate(() => Math.round(window.WH.total * window.WH.fps));   // 42 s * 60 = 2520
  const first = a ? +a : 0, last = b ? +b : N - 1, step = st ? +st : 1;
  const canvas = await page.$('canvas#c'); const t0 = Date.now(); let done = 0;
  for (let i = first; i <= last; i += step) {
    const f = path.join(out, `f${String(i).padStart(5, '0')}.png`);
    if (fs.existsSync(f) && fs.statSync(f).size > 0) continue;
    await page.evaluate(i => window.WH.renderFrame(i), i);
    await canvas.screenshot({ path: f + '.tmp.png' }); fs.renameSync(f + '.tmp.png', f);
    if (++done % 25 === 0) console.log(`frame ${i}  ${((Date.now() - t0) / done / 1000).toFixed(2)} s/frame`);
  }
  console.log('done', first, last, step, ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  await browser.close();
})();
