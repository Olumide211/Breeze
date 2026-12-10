// build.js — bundles src/ with esbuild and inlines everything into one self-contained
// dist/index.html. Three.js r160 is loaded from cdnjs through an import map (the only runtime
// library). The Web Worker source is bundled separately and embedded as a string (Blob URL).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';

const common = { bundle: true, write: false, minify: true, legalComments: 'none', target: 'es2020', charset: 'utf8' };
const workerOut = await build({ ...common, entryPoints: ['src/worker.js'], format: 'iife' });
const workerSrc = workerOut.outputFiles[0].text;
const mainOut = await build({
  ...common, entryPoints: ['src/main.js'], format: 'esm', external: ['three'],
  define: { __WORKER_SRC__: JSON.stringify(workerSrc) },
});
let js = mainOut.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/ui/styles.css', 'utf8');
let html = readFileSync('src/index.html', 'utf8');
html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
const kb = statSync('dist/index.html').size / 1024;
console.log(`dist/index.html ${kb.toFixed(1)} KB (worker ${(workerSrc.length / 1024).toFixed(1)} KB)`);
if (kb > 1536) { console.error('dist/index.html exceeds 1.5 MB'); process.exit(1); }
