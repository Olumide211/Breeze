// timing probe: renderFrame vs PNG encode per section, optional ?dbg flag
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
const dbg = process.argv[2] || '', frames = (process.argv[3] || '30,31,32,270,660,1080,1340,1500').split(',').map(Number);
const port = 8170 + Math.floor(Math.random() * 20);
const srv = await startServer(port);
const browser = await puppeteer.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', headless: true, protocolTimeout: 0,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1920,1080'] });
const page = await browser.newPage(); await page.setViewport({ width: 1920, height: 1080 });
await page.goto(`http://127.0.0.1:${port}/glacier-heart.html?render=1${dbg ? '&dbg=' + dbg : ''}`, { waitUntil: 'load', timeout: 0 });
await page.waitForFunction('window.__ready === true || window.__error', { timeout: 0, polling: 500 });
await page.evaluate((n) => window.renderFrame(n), frames[0]); console.log(await page.evaluate(() => JSON.stringify(window.__sceneNames || null)));
for (const n of frames) {
  const r = await page.evaluate((n) => { const gl = document.getElementById('gl').getContext('webgl2'); const px = new Uint8Array(4);
    const a = performance.now(); window.renderFrame(n); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const b = performance.now();
    const u = document.getElementById('gl').toDataURL('image/png'); const c = performance.now(); return [b - a, c - b, u.length]; }, n);
  console.log(`${dbg || 'base'} n=${n} render ${(r[0] / 1000).toFixed(1)} s  png ${(r[1] / 1000).toFixed(1)} s`);
}
await browser.close(); srv.close();
