// Tiny static server: npm start, then open http://localhost:5173
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.fit': 'application/octet-stream' };
const port = +process.env.PORT || 5173;
http.createServer(async (q, s) => {
  try {
    const p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!p.startsWith(root)) throw 0;
    const f = p.endsWith(sep) ? join(p, 'index.html') : p;
    const body = await readFile(f);
    s.writeHead(200, { 'content-type': type[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch { s.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Stillair on http://localhost:${port}`));
