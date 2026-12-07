/**
 * A small web server for previewing a built site on your own machine. It behaves like
 * a good static host: clean addresses, redirects, Markdown on request and a 404 page.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { CONTENT_TYPES, matchRedirect, type Redirect } from '@mdxnew/engine';

export interface SiteSource {
  read(path: string): Buffer | undefined;
  redirects(): Redirect[];
  basePath(): string;
}

const TYPES: Record<string, string> = {
  ...CONTENT_TYPES,
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
};

export function serveSite(
  source: SiteSource,
  extra?: (req: IncomingMessage, res: ServerResponse) => boolean,
): Server {
  return createServer((req, res) => {
    if (extra?.(req, res)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();

    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
    } catch {
      return void res.writeHead(400).end('Bad address');
    }

    const base = source.basePath().replace(/\/$/, '');
    if (base) {
      if (pathname !== base && !pathname.startsWith(`${base}/`)) {
        return void res.writeHead(302, { location: `${base}/` }).end();
      }
      pathname = pathname.slice(base.length) || '/';
    }

    const send = (status: number, path: string, body: Buffer) => {
      const extension = path.slice(path.lastIndexOf('.') + 1);
      res.writeHead(status, {
        'content-type': TYPES[extension] ?? 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };

    const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    const target = matchRedirect(source.redirects(), clean);
    if (target) {
      return void res.writeHead(301, { location: target.startsWith('/') ? base + target : target }).end();
    }

    // Agents may ask for Markdown with a header instead of a different address.
    if (req.headers.accept?.includes('text/markdown')) {
      const markdown = clean === '/' ? '/index.md' : `${clean}.md`;
      const body = source.read(markdown);
      if (body) return void send(200, markdown, body);
    }

    for (const candidate of [clean, `${clean === '/' ? '' : clean}/index.html`]) {
      const body = source.read(candidate);
      if (body) return void send(200, candidate, body);
    }
    send(404, '/404.html', source.read('/404.html') ?? Buffer.from('Not found'));
  });
}

/** Listens on the requested port, moving up if it is taken. */
export function listen(server: Server, port: number, host: string, attempts = 10): Promise<number> {
  return new Promise((resolve, reject) => {
    const attempt = (candidate: number, left: number) => {
      const failed = (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE' && left > 0) attempt(candidate + 1, left - 1);
        else reject(error);
      };
      server.once('error', failed);
      server.listen(candidate, host, () => {
        server.off('error', failed);
        const address = server.address();
        resolve(typeof address === 'object' && address ? address.port : candidate);
      });
    };
    attempt(port, attempts);
  });
}
