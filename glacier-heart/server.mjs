// Tiny static file server for GLACIER HEART (ES modules do not load from file://).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.json':'application/json',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.hdr':'application/octet-stream', '.glb':'model/gltf-binary',
  '.ttf':'font/ttf', '.ogg':'audio/ogg', '.wav':'audio/wav', '.css':'text/css', '.md':'text/plain; charset=utf-8', '.wasm':'application/wasm' };
export function startServer(port = 8123) {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/glacier-heart.html';
    const fp = path.join(ROOT, path.normalize(p));
    if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.stat(fp, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(fp).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
      fs.createReadStream(fp).pipe(res);
    });
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r(srv)));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const port = +process.argv[2] || 8123;
  startServer(port).then(() => console.log(`GLACIER HEART: http://127.0.0.1:${port}/glacier-heart.html`));
}
