/**
 * Hands out the dashboard: the files built from apps/studio, under /_studio/.
 *
 * The files are read once at start and served from memory, so no address a visitor types
 * can ever reach another file on the disk.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { FONTS_DIR } from '@mdxnew/theme';
import type { Hono } from 'hono';
import { compress } from 'hono/compress';

export const STUDIO_PATH = '/_studio';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Only this server's own code may run, and no other site may put the dashboard in a frame. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // Pictures of people come from their sign-in provider.
  "img-src 'self' data: https:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

interface Asset {
  body: Uint8Array<ArrayBuffer>;
  type: string;
}

function load(dir: string): Map<string, Asset> {
  const files = new Map<string, Asset>();
  if (!existsSync(path.join(dir, 'index.html'))) return files;
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const file = path.join(dir, name);
    if (!statSync(file).isFile()) continue;
    files.set(name.split(path.sep).join('/'), {
      body: new Uint8Array(readFileSync(file)),
      type: TYPES[path.extname(name)] ?? 'application/octet-stream',
    });
  }
  return files;
}

export function serveStudio(app: Hono, dir: string): { built: boolean } {
  const files = load(dir);
  const built = files.size > 0;
  // The editor's preview uses the published theme, which asks for its fonts by name.
  for (const name of readdirSync(FONTS_DIR).filter((file) => file.endsWith('.woff2'))) {
    const body = new Uint8Array(readFileSync(path.join(FONTS_DIR, name)));
    files.set(`theme-fonts/${name}`, { body, type: TYPES['.woff2']! });
  }

  app.get(STUDIO_PATH, (c) => c.redirect(`${STUDIO_PATH}/${new URL(c.req.url).search}`));
  app.use(`${STUDIO_PATH}/*`, compress());
  app.get(`${STUDIO_PATH}/*`, (c) => {
    if (!built) {
      return c.text(
        'The dashboard has not been built yet. Run "pnpm --filter @mdxnew/studio build", then restart the server.',
        503,
      );
    }
    const name = c.req.path.slice(STUDIO_PATH.length + 1);
    const isAsset = name.startsWith('assets/') || name.startsWith('theme-fonts/');
    // Any other address is a screen of the app, which reads it in the browser.
    const asset = files.get(name) ?? (isAsset ? undefined : files.get('index.html'));
    if (!asset) return c.text('Not found', 404);
    return c.body(asset.body, 200, {
      'content-type': asset.type,
      'content-security-policy': CSP,
      // Built files carry a fingerprint in their name, so they can be kept for good.
      'cache-control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
  });

  return { built };
}
