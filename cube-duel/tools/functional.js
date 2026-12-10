// functional.js — exercises paste (with slices + rotations → re-grip), keyboard turns and the
// in-browser stress-test button; records console messages. Usage: node tools/functional.js [N]
import { writeFileSync } from 'node:fs';
import { serve, launch, newPage } from './browser.js';
const N = +(process.argv[2] || 1000);
const { srv, url } = await serve();
const browser = await launch();
const log = [];
const out = {};
const page = await newPage(browser, { width: 1440, height: 900 }, log);
await page.goto(url);
await page.waitForFunction(() => document.querySelector('#tablesBadge').className.includes('ok'), null, { timeout: 60000 });
// paste with a bad token → clear error
await page.click('#btnPaste');
await page.fill('#pasteText', "R U Q2");
await page.click('#pasteGo');
out.pasteError = await page.$eval('#pasteErr', (e) => e.textContent);
// paste checkerboard + rotation: needs a re-grip before solving
await page.fill('#pasteText', "M2 E2 S2 x y'");
await page.click('#pasteGo');
await page.waitForFunction(() => ['ready', 'playing'].includes(window.__app.phase), null, { timeout: 60000 });
out.pasted = await page.evaluate(() => ({ scramble: window.__app.scramble.join(' '), human: window.__debug.players.human.moves.length, machine: window.__debug.players.machine.moves.length }));
await page.evaluate(() => { const d = window.__debug; d.fx.pause(); d.seek('human', d.players.human.moves.length - 1); d.seek('machine', d.players.machine.moves.length - 1); d.fx.play(); });
await page.waitForFunction(() => window.__app.phase === 'done', null, { timeout: 60000 });
out.pastedVerify = await page.evaluate(() => [window.__debug.players.human.verified, window.__debug.players.machine.verified]);
// keyboard: reset, then R, shift+U (U'), F → re-solve
await page.click('#btnReset');
for (const k of ['r', 'U', 'f']) await page.keyboard.press(k === 'U' ? 'Shift+U' : k);
await page.waitForFunction(() => ['ready', 'playing'].includes(window.__app.phase), null, { timeout: 60000 });
out.keyboard = await page.evaluate(() => ({ scramble: window.__app.scramble.join(' '), machine: window.__debug.players.machine.moves.map((m) => m.move).join(' ') }));
await page.keyboard.press('Space');
out.afterSpace = await page.evaluate(() => window.__app.phase);
// stress button
await page.evaluate(() => window.__debug.fx.pause());
await page.click('#btnStress');
await page.fill('#stressN', String(N));
await page.selectOption('#stressBudget', '150');
const t0 = Date.now();
await page.click('#stressGo');
await page.waitForFunction(() => !!window.__lastStress, null, { timeout: 3600000, polling: 2000 });
out.stressUI = await page.evaluate(() => window.__lastStress);
out.stressUIwallS = (Date.now() - t0) / 1000;
out.stressText = await page.$eval('#stressOut', (e) => e.textContent);
await page.screenshot({ path: 'shots/pass2/desktop-08-stress-test.png' });
out.console = log;
writeFileSync('out/functional.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, stressUI: undefined }, null, 1));
await browser.close(); srv.close();
