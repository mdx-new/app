/**
 * The remote documentation MCP server, at /_mcp on a documentation site.
 *
 * It is the same five tools as the local server, but the answers are limited to what the
 * caller may read: the reader is resolved from the request exactly as it is for a page,
 * and the tools are built from that reader's view. A private page therefore cannot be
 * reached through MCP by someone who could not open it in a browser.
 */
import { createDocsHandler, createDocsServer, type McpHttpHandler } from '@mdxnew/mcp';
import type { Context, Hono } from 'hono';
import { createRetrieval } from '../retrieval/index.ts';
import type { Visit } from './serve.ts';
import type { Reading, SiteView } from './view.ts';

/** Underscore paths can never be documentation pages, so this cannot collide. */
export const MCP_PATH = '/_mcp';

/** How many prepared handlers to keep. One per release and reader scope. */
const KEPT_HANDLERS = 100;

export interface McpDependencies {
  view: Reading;
  visit(c: Context): Promise<Visit | 'unknown-site' | 'bad-token'>;
  /** False for a preview the caller may not enter. */
  mayEnter(visit: Visit): boolean;
  /** True when the caller has used up their allowance. */
  limited(c: Context, kind: string, max: number): Promise<boolean>;
}

/** A reader's scope, as a short key: "all" for members, otherwise the audiences. */
function scopeKey(view: SiteView): string {
  return view.reader.all ? 'all' : `a:${[...view.reader.audiences].sort().join(',')}`;
}

export function mcpRoute(app: Hono, deps: McpDependencies) {
  const { view, visit, mayEnter, limited } = deps;
  // A handler is stateless and cheap, but it holds a small event bus. Reusing one per
  // release and reader scope avoids making a new one for every tool call.
  const handlers = new Map<string, McpHttpHandler>();

  function handlerFor(published: SiteView, origin: string): McpHttpHandler {
    const key = `${published.releaseId}:${scopeKey(published)}`;
    const existing = handlers.get(key);
    if (existing) {
      handlers.delete(key);
      handlers.set(key, existing);
      return existing;
    }
    const source = createRetrieval(published, origin);
    const handler = createDocsHandler(() => createDocsServer(source, { name: published.manifest.name }));
    handlers.set(key, handler);
    if (handlers.size > KEPT_HANDLERS) handlers.delete(handlers.keys().next().value!);
    return handler;
  }

  app.all(MCP_PATH, async (c) => {
    const url = new URL(c.req.url);

    // A page on another site must not be able to borrow a reader's cookies to read
    // private documentation through this address.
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
    if (current === 'bad-token')
      return c.json({ title: 'invalid_token', status: 401, detail: 'That token is not valid.' }, 401);
    if (current === 'unknown-site') return c.text('No documentation here.', 404);
    if (!mayEnter(current)) return c.text('Sign in to use this documentation over MCP.', 401);

    const published = await view(current.site.project.id, current.site.environment, current.reader);
    if (!published) return c.text('Nothing has been published yet.', 404);

    // Reading is cheap, but grep reads every page, so there is still a ceiling.
    if (await limited(c, `mcp:${current.site.project.id}`, 600)) {
      c.header('retry-after', '600');
      return c.text('Too many requests. Try again in a few minutes.', 429);
    }

    const response = await handlerFor(published, url.origin).fetch(c.req.raw);
    c.header('cache-control', 'private, no-store');
    return response;
  });
}
