// quick smoke: load, wait for tables, scramble, screenshot
import { serve, launch, newPage } from './browser.js';
const { srv, url } = await serve();
const browser = await launch();
const log = [];
const page = await newPage(browser, { width: 1440, height: 900 }, log);
await page.goto(url);
await page.waitForFunction(() => document.querySelector('#tablesBadge').className.includes('ok'), null, { timeout: 60000 });
console.log(await page.$eval('#engineBadge', (e) => e.textContent), await page.$eval('#tablesBadge', (e) => e.textContent));
await page.screenshot({ path: 'shots/smoke-load.png' });
await page.click('#btnScramble');
await page.waitForTimeout(4000);
await page.screenshot({ path: 'shots/smoke-race.png' });
console.log(JSON.stringify(log.slice(0, 20), null, 1));
await browser.close(); srv.close();
