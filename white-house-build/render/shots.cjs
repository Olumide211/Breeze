// Quick look: node render/shots.cjs <outdir> <vertical 0|1> t1 t2 ...  (page must be served on PORT)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 8765;
const THREE_DIR = process.env.THREE_DIR; // optional local copy of three@0.170.0/package
(async () => {
  const [out, vert, ...times] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const V = vert === '1', W = V ? 1080 : 1920, H = V ? 1920 : 1080;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  if (THREE_DIR) await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', r => {
    const rel = r.request().url().split('three@0.170.0/')[1]; const f = path.join(THREE_DIR, rel);
    r.fulfill({ path: f, contentType: 'application/javascript' });
  });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.type(), m.text().slice(0, 600)); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  const t0 = Date.now();
  await page.goto(`http://localhost:${PORT}/index.html?render=1${V ? '&vertical=1' : ''}`);
  const ok = await page.evaluate(() => window.WH.ready);
  console.log('ready', ok, (Date.now() - t0) / 1000, 's', await page.evaluate(() => window.WH.error || ''));
  if (!ok) { await browser.close(); return; }
  const canvas = await page.$('canvas#c');
  for (const ts of times) {
    const t = parseFloat(ts); const a = Date.now();
    await page.evaluate(t => window.WH.renderTime(t), t);
    await canvas.screenshot({ path: path.join(out, `t${t.toFixed(2).padStart(5, '0')}.png`) });
    console.log('t', t, ((Date.now() - a) / 1000).toFixed(2) + 's');
  }
  await browser.close();
})();
