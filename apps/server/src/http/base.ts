/** The behaviour every request gets: health checks, safety headers and one error format. */
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { Problem, problemResponse } from '../platform/http/errors.ts';
import type { Platform } from '../platform/index.ts';

export function createBaseApp(platform: Platform) {
  const app = new Hono();

  app.use('*', async (c, next) => {
    await next();
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');
    c.header('x-frame-options', 'SAMEORIGIN');
    c.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    c.header('cross-origin-opener-policy', 'same-origin');
    if (platform.config.docsUrl.startsWith('https:')) {
      c.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
  });

  // "Is the process alive?" never touches anything else, so a slow database does not restart it.
  app.get('/healthz', (c) => c.json({ status: 'ok' }));

  // "Can it serve requests?" checks the database and the file storage.
  app.get('/readyz', async (c) => {
    try {
      await platform.database.db.selectFrom('job').select('id').limit(1).execute();
      await platform.blobs.ping();
      return c.json({ status: 'ready' });
    } catch (error) {
      platform.log.error({ error: String(error) }, 'not ready');
      return c.json({ status: 'not_ready' }, 503);
    }
  });

  app.onError((error, c) => {
    if (error instanceof Problem) return problemResponse(c, error);
    if (error instanceof HTTPException) return error.getResponse();
    platform.log.error({ err: error, path: c.req.path }, 'request failed');
    return problemResponse(
      c,
      new Problem(500, 'internal_error', 'Something went wrong on the server. The details are in its log.'),
    );
  });

  return app;
}
