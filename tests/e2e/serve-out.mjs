import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const PORT = Number(process.env.TEST_WEB_PORT ?? '3100');
const OUT_DIR = resolve(process.cwd(), process.env.STATIC_OUT_DIR ?? 'out');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
};

function resolveFile(urlPathname) {
  const clean = decodeURIComponent(urlPathname.split('?')[0]).replace(/^\/+/, '');
  const candidate = resolve(OUT_DIR, clean);
  if (!candidate.startsWith(OUT_DIR)) return null;

  if (existsSync(candidate)) {
    const st = statSync(candidate);
    if (st.isFile()) return candidate;
    if (st.isDirectory()) {
      const idx = join(candidate, 'index.html');
      if (existsSync(idx)) return idx;
    }
  }
  const htmlFallback = `${candidate}.html`;
  if (existsSync(htmlFallback) && statSync(htmlFallback).isFile()) return htmlFallback;
  return null;
}

const server = createServer((req, res) => {
  const reqPath = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`).pathname;
  const filePath = resolveFile(reqPath);
  if (!filePath) {
    const notFound = join(OUT_DIR, '404.html');
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    if (existsSync(notFound)) {
      createReadStream(notFound).pipe(res);
    } else {
      res.end('Not found');
    }
    return;
  }

  const ext = extname(filePath).toLowerCase();
  res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' });
  createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Static test server serving ${OUT_DIR} at http://127.0.0.1:${PORT}`);
});
