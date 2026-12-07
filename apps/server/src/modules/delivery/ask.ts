/**
 * The reader assistant's one address, at /_ask on a documentation site.
 *
 * It answers with server-sent events so the reader sees words as they are written. The
 * reader is resolved exactly as it is for a page, so the assistant can only ever quote
 * documentation that person could open themselves.
 */
import type { AssistantEvent } from '@mdxnew/api-contract';
import type { Context, Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { clientIp } from '../../platform/http/client-ip.ts';
import type { Platform } from '../../platform/index.ts';
import type { Assistant } from '../assistant/index.ts';
import type { Visit } from './serve.ts';

/** Underscore paths can never be documentation pages, so this cannot collide. */
export const ASK_PATH = '/_ask';

export interface AskRouteDependencies {
  platform: Platform;
  assistant: Assistant;
  visit(c: Context): Promise<Visit | 'unknown-site' | 'bad-token'>;
  mayEnter(visit: Visit): boolean;
}

export function askRoute(app: Hono, deps: AskRouteDependencies) {
  const { platform, assistant, visit, mayEnter } = deps;

  app.post(ASK_PATH, async (c) => {
    const url = new URL(c.req.url);

    // Another site must not be able to spend this project's budget with a reader's cookie.
    const origin = c.req.header('origin');
    if (origin) {
      let host: string | null = null;
      try {
        host = new URL(origin).host;
      } catch {
        host = null;
      }
      if (host !== url.host) return c.text('Cross-site requests are not allowed here.', 403);
    }

    const current = await visit(c);
    if (current === 'bad-token') return c.json({ message: 'That token is not valid.' }, 401);
    if (current === 'unknown-site') return c.text('No documentation here.', 404);
    if (!mayEnter(current)) return c.text('Sign in to ask this documentation.', 401);

    const body = (await c.req.json().catch(() => null)) as { question?: unknown; route?: unknown } | null;
    const question = typeof body?.question === 'string' ? body.question : '';
    const route = typeof body?.route === 'string' ? body.route : undefined;

    // Proxies must not hold the stream until it ends, or nothing would appear to arrive.
    // The event stream sets its own cache-control, which is what a stream needs.
    c.header('x-accel-buffering', 'no');

    return streamSSE(c, async (stream) => {
      const events = assistant.ask({
        projectId: current.site.project.id,
        environment: current.site.environment,
        reader: current.reader,
        question,
        ...(route ? { route } : {}),
        address: clientIp(c, platform.config.trustedProxies),
        signal: c.req.raw.signal,
      });
      for await (const event of events) {
        await stream.writeSSE({ data: JSON.stringify(event satisfies AssistantEvent) });
      }
    });
  });
}
