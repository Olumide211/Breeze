// Headless smoke test of the interactive page: click to start, press C (PLAY), steer/boost, screenshot, errors.
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
const srv = await startServer(8131);
const browser = await puppeteer.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', headless: true, protocolTimeout: 0,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--window-size=960,540'] });
const page = await browser.newPage(); await page.setViewport({ width: 960, height: 540 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
await page.goto('http://127.0.0.1:8131/glacier-heart.html', { waitUntil: 'load', timeout: 0 });
await page.waitForFunction('window.__ready === true || window.__error', { timeout: 0 });
console.log('ready; error =', await page.evaluate(() => window.__error || null));
await page.mouse.click(480, 270);
await new Promise((r) => setTimeout(r, 4000));
await page.screenshot({ path: 'tests/play_cine.png' });
await page.keyboard.press('KeyC');
await new Promise((r) => setTimeout(r, 2000));
await page.keyboard.down('KeyD'); await new Promise((r) => setTimeout(r, 3000)); await page.keyboard.up('KeyD');
await page.keyboard.down('Space'); await new Promise((r) => setTimeout(r, 3000)); await page.keyboard.up('Space');
const st = await page.evaluate(() => JSON.stringify(getState()));
console.log('play state', st);
await page.screenshot({ path: 'tests/play_game.png' });
// fast-forward the run to the lake and the finish
await page.evaluate(() => playJump(735));
await new Promise((r) => setTimeout(r, 8000));
console.log('after wall', await page.evaluate(() => JSON.stringify(getState())));
await page.evaluate(() => playJump(1010));
await new Promise((r) => setTimeout(r, 5000));
console.log('end', await page.evaluate(() => JSON.stringify(getState())));
await page.screenshot({ path: 'tests/play_end.png' });
await page.keyboard.press('KeyR'); await new Promise((r) => setTimeout(r, 1500));
console.log('restart', await page.evaluate(() => JSON.stringify(getState())));
await page.keyboard.press('KeyC'); await new Promise((r) => setTimeout(r, 1500));
console.log('back', await page.evaluate(() => getState().mode));
console.log('errors:', errors.length ? errors.join('\n') : 'none');
await browser.close(); srv.close?.(); process.exit(0);
