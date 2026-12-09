// camera position probe around the cave mouth (small viewport)
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
import * as TL from '../timeline.mjs';
const times = (process.argv[2] || '5,6,6.6,7,7.5,7.9,8.25,8.4').split(',').map(Number);
const port = 8190 + Math.floor(Math.random() * 20);
const srv = await startServer(port);
const browser = await puppeteer.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', headless: true, protocolTimeout: 0,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=320,180'] });
const page = await browser.newPage(); await page.setViewport({ width: 320, height: 180 });
await page.goto(`http://127.0.0.1:${port}/glacier-heart.html?render=1`, { waitUntil: 'load', timeout: 0 });
await page.waitForFunction('window.__ready === true || window.__error', { timeout: 0, polling: 500 });
const m = TL.PLACES.mouth, pm = TL.TRACK.point(m), tm = TL.TRACK.tangent(m);
for (const T of times) {
  const c = await page.evaluate((T) => { window.renderTime(T); return window.getCamera(); }, T);
  const s = TL.sAt(T), cs = TL.TRACK.nearestS(c[0], c[1], c[2], s - 6, 30), tp = TL.TRACK.point(cs);
  const along = (c[0] - pm[0]) * tm[0] + (c[1] - pm[1]) * tm[1] + (c[2] - pm[2]) * tm[2];
  console.log(`T=${T} sledS=${s.toFixed(1)} camS=${cs.toFixed(1)} (mouth ${m.toFixed(1)}) cam=${c.map((v) => v.toFixed(1))} trackAtCam=${tp.map((v) => v.toFixed(1))} heightAboveTrack=${(c[1] - tp[1]).toFixed(1)} pastMouthPlane=${along.toFixed(1)}`);
}
await browser.close(); srv.close();
