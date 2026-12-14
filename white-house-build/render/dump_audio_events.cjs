// Writes render/audio_events.json: the exact event list the page plays (WH.audioEvents()).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 8765, THREE_DIR = process.env.THREE_DIR;
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  if (THREE_DIR) await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', r =>
    r.fulfill({ path: path.join(THREE_DIR, r.request().url().split('three@0.170.0/')[1]), contentType: 'application/javascript' }));
  await page.goto(`http://localhost:${PORT}/index.html?render=1`);
  await page.evaluate(() => window.WH.ready);
  const ev = await page.evaluate(() => window.WH.audioEvents());
  fs.writeFileSync(path.join(__dirname, 'audio_events.json'), JSON.stringify(ev, null, 1));
  console.log('events', ev.one.length, 'loops', ev.loops.length);
  await browser.close();
})();
