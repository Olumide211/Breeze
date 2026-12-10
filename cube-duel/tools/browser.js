// browser.js — shared Playwright helpers: a tiny static server for dist/, routing the cdnjs
// Three.js URL to the identical local npm copy (offline, deterministic), and console capture.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('..', import.meta.url).pathname;
export const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js';

export function serve(port = 0) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const srv = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = join(ROOT, 'dist', p === '/' ? 'index.html' : p);
    if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({ srv, url: `http://127.0.0.1:${srv.address().port}/` })));
}

export async function launch() {
  return chromium.launch({ args: ['--use-angle=vulkan', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
}

/** New page with CDN routing and console capture into `log`. */
export async function newPage(browser, viewport, log, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr || 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage();
  await page.route(THREE_URL, (route) => route.fulfill({
    status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' },
    body: readFileSync(join(ROOT, 'node_modules/three/build/three.module.min.js')),
  }));
  page.on('console', (m) => log.push({ type: m.type(), text: m.text(), vp: `${viewport.width}x${viewport.height}` }));
  page.on('pageerror', (e) => log.push({ type: 'pageerror', text: e.message, vp: `${viewport.width}x${viewport.height}` }));
  return page;
}
