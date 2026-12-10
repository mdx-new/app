/**
 * Minimal static preview server for the MDX.new marketing site (apps/web/dist).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { buildMarketingSite } from './build.ts';

const port = Number(process.env.WEB_PORT ?? process.env.PORT ?? 3001);
const { outDir, pages } = buildMarketingSite();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${port}`);
  const cleanPath = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
  const safeRel = path.normalize(cleanPath).replace(/^(\.\.(\/|\\|$))+/, '');

  const candidates = [path.join(outDir, safeRel), path.join(outDir, safeRel, 'index.html')];

  for (const candidate of candidates) {
    if (!candidate.startsWith(outDir)) continue;
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      const ext = path.extname(candidate);
      res.writeHead(200, {
        'content-type': MIME[ext] ?? 'application/octet-stream',
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'referrer-policy': 'strict-origin-when-cross-origin',
      });
      res.end(readFileSync(candidate));
      return;
    }
  }

  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(port, () => {
  console.log(`MDX.new marketing site (${pages.length} pages) listening at http://localhost:${port}`);
});
