/**
 * Minimal static preview server for the MDX.new marketing site (apps/web/dist).
 *
 * It rebuilds the site once on start and then serves the same files a static host
 * would, so what is previewed is the deployable output, not a separate rendering.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { buildMarketingSite } from './build.ts';

// WEB_PORT wins over a generic PORT (which a hosting platform may set) so the
// marketing site and the product server can run side by side locally.
const port = Number(process.env.WEB_PORT ?? process.env.PORT ?? 3001);
const { outDir, pages } = buildMarketingSite();

// The file types the build writes. Fonts especially need their real type, or a
// browser refuses to use them.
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
  // The request path is untrusted: normalise it and strip any leading ".."
  // segments, then (below) refuse anything that still resolves outside the
  // output folder, so no request can read another file on this machine.
  const cleanPath = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
  const safeRel = path.normalize(cleanPath).replace(/^(\.\.(\/|\\|$))+/, '');

  // A clean address may be a file (/assets/styles.css) or a route folder
  // (/compare/mintlify -> .../index.html), exactly as a static host resolves it.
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
