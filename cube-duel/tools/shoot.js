// shoot.js — Playwright self-review: screenshots at 1440x900 and 390x844, console capture,
// in-browser checks (render read-back after a full solve, 10,000-turn drift test, paint-mode
// rejections). Usage: node tools/shoot.js [passName]
import { writeFileSync, mkdirSync } from 'node:fs';
import { serve, launch, newPage } from './browser.js';
import { SOLVED_FACELETS, CubeState } from '../src/cube-state.js';

const pass = process.argv[2] || 'pass';
const dir = `shots/${pass}`;
mkdirSync(dir, { recursive: true });
const { srv, url } = await serve();
const browser = await launch();
const log = [];
const results = { pass, viewports: {} };
const STAGES = ['White Cross', 'White Corners', 'Middle Layer Edges', 'Yellow Cross', 'Yellow Edges', 'Position Yellow Corners', 'Orient Yellow Corners'];

async function shot(page, name) { await page.screenshot({ path: `${dir}/${name}.png` }); console.log('  shot', name); }
const settle = (page, ms = 600) => page.waitForTimeout(ms);

for (const [tag, vp, opts] of [['desktop', { width: 1440, height: 900 }, {}], ['mobile', { width: 390, height: 844 }, { mobile: true, dpr: 2 }]]) {
  console.log(tag);
  const R = (results.viewports[tag] = {});
  const page = await newPage(browser, vp, log, opts);
  await page.goto(url + '?nocache');
  // "building tables… N%"
  await page.waitForFunction(() => /\d+%/.test(document.querySelector('#tablesBadge').textContent), null, { timeout: 30000, polling: 20 });
  await shot(page, `${tag}-01-building-tables`);
  await page.waitForFunction(() => document.querySelector('#tablesBadge').className.includes('ok'), null, { timeout: 60000 });
  await settle(page);
  R.engineBadge = await page.$eval('#engineBadge', (e) => e.textContent);
  R.tablesBadge = await page.$eval('#tablesBadge', (e) => e.textContent);
  await shot(page, `${tag}-02-load`);
  // mid-scramble (quick 25 so it is long enough to catch mid-way)
  await page.selectOption('#scrambleMode', 'quick');
  await page.click('#btnScramble');
  await page.waitForFunction(() => { const v = window.__debug.views.human; return v.queue.length > 6 && v.queue.length < 16; }, null, { timeout: 30000, polling: 30 });
  await shot(page, `${tag}-03-mid-scramble`);
  await page.waitForFunction(() => ['ready', 'playing'].includes(window.__app.phase), null, { timeout: 60000 });
  await page.evaluate(() => window.__debug.fx.pause());
  const lens = await page.evaluate(() => ({ h: window.__debug.players.human.moves.length, m: window.__debug.players.machine.moves.length }));
  R.solutionLengths = lens;
  // each human stage, mid-way through it; the machine is shown at the same fraction of its solve
  for (const [k, st] of STAGES.entries()) {
    const n = await page.evaluate((st) => { const d = window.__debug; const a = d.stageStart(st), c = d.stageCount(st); return a < 0 ? -1 : a + Math.floor(c / 2); }, st);
    if (n < 0) { console.log('  stage empty', st); continue; }
    await page.evaluate(([n, h, m]) => { window.__debug.seek('human', n); window.__debug.seek('machine', Math.round((n / h) * m)); }, [n, lens.h, lens.m]);
    await settle(page, 700);
    await shot(page, `${tag}-04-stage${k + 1}-${st.toLowerCase().replace(/ /g, '-')}`);
  }
  // play the last 3 moves of each side for real, then both verified + scoreboard
  await page.evaluate(([h, m]) => { window.__debug.seek('human', h - 3); window.__debug.seek('machine', m - 3); window.__debug.fx.setSpeedSlider(70); window.__debug.fx.play(); }, [lens.h, lens.m]);
  await page.waitForFunction(() => window.__app.phase === 'done', null, { timeout: 120000 });
  await settle(page, 900);
  R.verify = await page.evaluate(() => ({
    human: window.__debug.players.human.verified, machine: window.__debug.players.machine.verified,
    badgeH: document.querySelector('#panel-human .verify').textContent, badgeM: document.querySelector('#panel-machine .verify').textContent,
    scoreboard: document.querySelector('#scoreboard').innerText,
  }));
  await shot(page, `${tag}-05-both-verified`);
  // render read-back after 10,000 random turns (desktop only: same code path)
  if (tag === 'desktop') R.drift = await page.evaluate(() => { const r = window.__debug.driftTest(10000); return { turns: r.turns, readbackMatches: r.readbackMatches, gridError: r.gridError }; });
  // paint mode
  await page.evaluate(() => window.__debug.fx.pause());
  await page.click('#btnPaint');
  await page.evaluate(() => { const n = window.__paintNet; n.clear(); const s = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'; const v = s.split(''); for (let i = 0; i < 30; i++) n.values[i] = v[i]; n.refresh(); });
  await settle(page, 300);
  await shot(page, `${tag}-06-paint-mode`);
  // invalid cube: twisted corner, flipped edge, parity swap, wrong colour count
  const solved = SOLVED_FACELETS.split('');
  const twisted = solved.slice(); [twisted[8], twisted[9], twisted[20]] = ['R', 'F', 'U'];
  const flipped = solved.slice(); [flipped[5], flipped[10]] = ['R', 'U'];
  const parity = solved.slice(); [parity[5], parity[7], parity[10], parity[19]] = ['U', 'U', 'F', 'R'];
  const count = solved.slice(); count[0] = 'R';
  R.paintRejections = {};
  for (const [name, f] of [['flipped edge', flipped], ['parity swap', parity], ['wrong colour count', count], ['twisted corner', twisted]]) {
    await page.evaluate((s) => window.__paintNet.set(s), f.join(''));
    await page.click('#paintGo');
    await settle(page, 300);
    R.paintRejections[name] = await page.$eval('#paintErr', (e) => e.textContent);
  }
  await shot(page, `${tag}-07-invalid-cube`);
  // a valid painted cube is accepted
  const painted = new CubeState().apply("R U R' U' F2 D L'").facelets();
  await page.evaluate((s) => window.__paintNet.set(s), painted);
  await page.click('#paintGo');
  await page.waitForFunction(() => !document.querySelector('#dlgPaint').open, null, { timeout: 20000 });
  R.paintAccepted = true;
  await page.close();
}

// film frames
for (const [aspect, vp] of [['landscape', { width: 1920, height: 1080 }], ['portrait', { width: 1080, height: 1920 }]]) {
  const page = await newPage(browser, vp, log);
  await page.goto(url + `?film=1&aspect=${aspect}&capture=1`);
  await page.waitForFunction(() => window.__film && window.__film.ready, null, { timeout: 90000 });
  for (const sec of [2.2, 6.0, 13.5]) {
    await page.evaluate((f) => window.__film.frame(f), Math.round(sec * 60));
    await shot(page, `film-${aspect}-${String(sec).replace('.', '_')}s`);
  }
  // advance until the machine is verified, then to mid-human, then to the end
  let f = 13.5 * 60;
  let info = await page.evaluate(() => window.__film.info);
  while (info.tMachine === null) { f += 30; await page.evaluate((i) => window.__film.frame(i), f); info = await page.evaluate(() => window.__film.info); }
  await page.evaluate((i) => window.__film.frame(i), f + 20);
  await shot(page, `film-${aspect}-machine-verified`);
  let r;
  do { f += 60; r = await page.evaluate((i) => window.__film.frame(i), f); info = await page.evaluate(() => window.__film.info); if (info.tHuman === null && f % 180 === 0) await shot(page, `film-${aspect}-human-${f}`); } while (!r.done);
  await shot(page, `film-${aspect}-final`);
  results[`film-${aspect}`] = info;
  await page.close();
}

results.console = log;
writeFileSync(`${dir}/results.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify({ ...results, console: log.length }, null, 1).slice(0, 4000));
console.log('console messages:', log.length, log.slice(0, 10));
await browser.close(); srv.close();
