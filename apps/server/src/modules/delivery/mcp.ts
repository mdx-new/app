/**
 * The remote documentation MCP server, at /_mcp on a documentation site.
 *
 * It is the same five tools as the local server, but the answers are limited to what the
 * caller may read: the reader is resolved from the request exactly as it is for a page,
 * and the tools are built from that reader's view. A private page therefore cannot be
 * reached through MCP by someone who could not open it in a browser.
 *
 * Every tool call is also written down for the project's report: the tool, who called,
 * the routes it actually returned, the redacted words it asked and whether it failed.
 * One source is made per request, because the caller is bound to it; the MCP server
 * inside the handler is built fresh for every request anyway (it is stateless), so
 * nothing is lost by not sharing the handler between callers.
 */
import { createDocsHandler, createDocsServer } from '@mdxnew/mcp';
import type { Context, Hono } from 'hono';
import type { AgentReportStore, CallerInfo } from '../agents/index.ts';
import { createRetrieval } from '../retrieval/index.ts';
import type { Visit } from './serve.ts';
import type { Reading, SiteView } from './view.ts';

/** Underscore paths can never be documentation pages, so this cannot collide. */
export const MCP_PATH = '/_mcp';

export interface McpDependencies {
  view: Reading;
  visit(c: Context): Promise<Visit | 'unknown-site' | 'bad-token'>;
  /** False for a preview the caller may not enter. */
  mayEnter(visit: Visit): boolean;
  /** True when the caller has used up their allowance. */
  limited(c: Context, kind: string, max: number): Promise<boolean>;
  /** Writes down each tool call, and reads it back for the report. */
  ledger: AgentReportStore;
}

/** Who called, as the report keeps it: a kind, and the token id for an agent. */
function callerOf(visit: Visit): CallerInfo {
  const tokenId = visit.agentTokenId ?? null;
  return {
    projectId: visit.site.project.id,
    caller: tokenId ? 'agent' : visit.reader.member ? 'member' : 'anonymous',
    tokenId,
  };
}

export function mcpRoute(app: Hono, deps: McpDependencies) {
  const { view, visit, mayEnter, limited, ledger } = deps;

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

    const published: SiteView | null = await view(
      current.site.project.id,
      current.site.environment,
      current.reader,
    );
    if (!published) return c.text('Nothing has been published yet.', 404);

    // Reading is cheap, but grep reads every page, so there is still a ceiling.
    if (await limited(c, `mcp:${current.site.project.id}`, 600)) {
      c.header('retry-after', '600');
      return c.text('Too many requests. Try again in a few minutes.', 429);
    }

    const watched = ledger.watching(createRetrieval(published, url.origin), callerOf(current));
    const handler = createDocsHandler(() =>
      createDocsServer(watched.source, { name: published.manifest.name }),
    );
    const response = await handler.fetch(c.req.raw);
    const headers = new Headers(response.headers);
    headers.set('cache-control', 'private, no-store');

    // The tools run while the answer streams, so the request is not over when fetch
    // returns: it ends when the body does. The versions lookup is written then as a
    // call of its own, unless another tool already answered it.
    if (!response.body) {
      await watched.finish();
      return new Response(null, { status: response.status, statusText: response.statusText, headers });
    }
    const body = response.body.pipeThrough(new TransformStream({ flush: () => watched.finish() }));
    return new Response(body, { status: response.status, statusText: response.statusText, headers });
  });
}
