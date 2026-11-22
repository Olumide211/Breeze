// Usage: node scripts/render.mjs stills [t1 t2 ...] | video
// Renders with Chrome's "angle" GL backend, falling back to "swangle" if it fails.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderStill, renderMedia, selectComposition, openBrowser } from '@remotion/renderer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'out');
fs.mkdirSync(outDir, { recursive: true });

const mode = process.argv[2] ?? 'video';
const extra = process.argv.slice(3).map(Number).filter((n) => !Number.isNaN(n));

// Use a locally installed Chrome Headless Shell if REMOTION_BROWSER is set (or a known path exists);
// otherwise Remotion downloads its own.
const candidates = [process.env.REMOTION_BROWSER, '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'];
const browserExecutable = candidates.find((p) => p && fs.existsSync(p)) ?? null;
const GL_ORDER = process.env.REMOTION_GL ? [process.env.REMOTION_GL] : ['angle', 'swangle'];

const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts'), onProgress: () => undefined });

const withGl = async (fn) => {
  let lastErr;
  for (const gl of GL_ORDER) {
    const chromiumOptions = { gl };
    let browser;
    try {
      browser = await openBrowser('chrome', { browserExecutable, chromiumOptions });
      const composition = await selectComposition({ serveUrl, id: 'Volcano', puppeteerInstance: browser, browserExecutable, chromiumOptions });
      console.log(`[render] gl=${gl}`);
      const r = await fn({ composition, chromiumOptions, browser });
      await browser.close({ silent: true });
      return r;
    } catch (e) {
      lastErr = e;
      console.warn(`[render] gl=${gl} failed: ${e?.message ?? e}`);
      try { await browser?.close({ silent: true }); } catch {}
    }
  }
  throw lastErr;
};

const t0 = Date.now();
if (mode === 'stills') {
  const times = extra.length ? extra : [0.3, 0.6, 1.2, 2.5];
  await withGl(async ({ composition, chromiumOptions, browser }) => {
    for (const t of times) {
      const frame = Math.round(t * 30);
      const output = path.join(outDir, `still_${t.toFixed(2)}s.png`);
      await renderStill({ composition, serveUrl, frame, output, chromiumOptions, browserExecutable, puppeteerInstance: browser, timeoutInMilliseconds: 240000,
        onBrowserLog: (l) => l.text.includes('[volcano]') && console.log(l.text) });
      console.log(`[render] still t=${t}s frame=${frame} -> ${path.relative(root, output)}`);
    }
  });
} else {
  await withGl(async ({ composition, chromiumOptions, browser }) => {
    await renderMedia({
      composition, serveUrl, codec: 'h264', crf: 16, pixelFormat: 'yuv420p', imageFormat: 'png', colorSpace: 'bt709', muted: true, enforceAudioTrack: false,
      outputLocation: path.join(outDir, 'volcano.mp4'), chromiumOptions, browserExecutable, puppeteerInstance: browser,
      concurrency: Number(process.env.CONCURRENCY ?? 2), timeoutInMilliseconds: 240000, overwrite: true,
      onProgress: ({ renderedFrames, encodedFrames }) => {
        if (renderedFrames % 10 === 0) process.stdout.write(`\r[render] rendered ${renderedFrames}/90 encoded ${encodedFrames}/90   `);
      },
    });
    console.log('\n[render] -> out/volcano.mp4');
  });
}
console.log(`[render] done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
