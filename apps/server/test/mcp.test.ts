/**
 * The remote MCP server, called the way a coding agent calls it: JSON-RPC over HTTP.
 *
 * The point of these tests is access. A private page must not be reachable through MCP by
 * someone who could not open it in a browser, through any of the five tools.
 *
 * The calls are written out by hand rather than made through an MCP client library, so
 * the test shows the exact bytes on the wire and leaves no background connection open.
 */
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import { deploy } from '../../cli/src/commands/deploy.ts';
import type { Project } from '../src/modules/projects/index.ts';
import { ADMIN, createClient, DOCS } from './helpers/client.ts';
import { type Owner, setUpOwner, type TestServer, testServer } from './helpers/server.ts';

const PRIVATE_WORD = 'quokka';
const PRIVATE_TITLE = 'Wombat runbook';

let server: TestServer;
let owner: Owner;
let project: Project;
let site: Fixture;
let deployToken: string;

const api = (route = '') => `${ADMIN}/api/v1/projects/${project.id}${route}`;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  server = await testServer();
  owner = await setUpOwner(server);
  project = (
    await owner.client.json<Project>(`${ADMIN}/api/v1/organizations/${owner.orgId}/projects`, {
      method: 'POST',
      json: { name: 'Kestrel' },
    })
  ).body;
  deployToken = (
    await owner.client.json<{ token: string }>(api('/tokens'), {
      method: 'POST',
      json: { name: 'CI', kind: 'deploy' },
    })
  ).body.token;

  site = fixture({
    'docs.config.json': { name: 'Kestrel', audiences: ['staff'], url: DOCS },
    'docs/index.md': '# Welcome\n\nPublic home page.\n',
    'docs/guide.md': '# Guide\n\nPublic instructions.\n',
    'docs/team/_meta.json': { title: 'Team', audience: 'staff' },
    'docs/team/runbook.md': `---\ntitle: ${PRIVATE_TITLE}\n---\n\nRestart ${PRIVATE_WORD} first.\n`,
  });
  const code = await deploy({
    root: site.root,
    outDir: path.join(site.root, 'dist'),
    server: ADMIN,
    project: project.id,
    token: deployToken,
    environment: 'production',
    untrusted: false,
    fetch: async (input, init) => server.app.request(String(input), init),
  });
  expect(code).toBe(0);
});

afterAll(async () => {
  await server.dispose();
});

interface RpcResult {
  status: number;
  /** The text of the first content block, or the error message. */
  text: string;
  isError: boolean;
}

/** Reads a JSON-RPC answer that may arrive as JSON or as a server-sent event. */
function readAnswer(body: string, contentType: string): { result?: unknown; error?: unknown } {
  if (contentType.includes('text/event-stream')) {
    const payloads = body
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const last = payloads.at(-1);
    return last ? (JSON.parse(last) as { result?: unknown; error?: unknown }) : {};
  }
  if (!body) return {};
  try {
    return JSON.parse(body) as { result?: unknown; error?: unknown };
  } catch {
    // A refusal such as 403 is plain text, not JSON-RPC.
    return {};
  }
}

/** One tool call, as an agent would send it. */
async function callTool(
  name: string,
  args: Record<string, unknown>,
  options: { cookie?: string; origin?: string } = {},
): Promise<RpcResult> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.origin) headers.origin = options.origin;
  const response = await createClient(server.app).request(`${DOCS}/_mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  const body = await response.text();
  const answer = readAnswer(body, response.headers.get('content-type') ?? '');
  if (answer.error) {
    return { status: response.status, text: JSON.stringify(answer.error), isError: true };
  }
  if (!answer.result) return { status: response.status, text: body, isError: true };
  const result = answer.result as { content?: { type: string; text: string }[]; isError?: boolean };
  return {
    status: response.status,
    text: (result?.content ?? []).map((part) => part.text).join('\n'),
    isError: result?.isError === true,
  };
}

/** The cookie header a signed-in browser would send to the documentation address. */
function cookieFor(client: ReturnType<typeof createClient>): string {
  const jar = client.jars.get(new URL(DOCS).host);
  if (!jar?.size) throw new Error('That client has no cookies for the documentation address.');
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}

describe('the remote MCP server', () => {
  it('lists only the pages an anonymous reader may open', async () => {
    const result = await callTool('list_pages', {});
    expect(result.status).toBe(200);
    expect(result.text).toContain('/guide');
    expect(result.text).not.toContain('/team/runbook');
    expect(result.text).not.toContain(PRIVATE_TITLE);
  });

  it('refuses to read a private page', async () => {
    const result = await callTool('read_page', { route: '/team/runbook' });
    expect(result.isError).toBe(true);
    expect(result.text).not.toContain(PRIVATE_WORD);
  });

  it('finds nothing in a private page through search or grep', async () => {
    const searched = await callTool('search_docs', { query: PRIVATE_WORD });
    const grepped = await callTool('grep_docs', { pattern: PRIVATE_WORD });
    // The question is echoed back, which is not a leak; a result would be.
    expect(searched.text).toContain('Nothing matched');
    expect(grepped.text).toContain('No page contains');
    expect(searched.text).not.toContain(PRIVATE_TITLE);
    expect(grepped.text).not.toContain(PRIVATE_TITLE);
  });

  it('gives a member the private page', async () => {
    const member = await server.signIn('maya@kestrel.example', DOCS);
    const result = await callTool('read_page', { route: '/team/runbook' }, { cookie: cookieFor(member) });
    expect(result.isError).toBe(false);
    expect(result.text).toContain(PRIVATE_WORD);
  });

  it('refuses a request that comes from another site', async () => {
    const result = await callTool('list_pages', {}, { origin: 'https://evil.example' });
    expect(result.status).toBe(403);
  });

  it('is not a documentation page', async () => {
    const response = await createClient(server.app).request(`${DOCS}/_mcp`);
    expect(response.status).not.toBe(200);
  });

  it('says which site it is serving', async () => {
    const response = await createClient(server.app).request(`${DOCS}/_mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2026-07-28',
          capabilities: {},
          clientInfo: { name: 'test-agent', version: '1.0.0' },
        },
      }),
    });
    const answer = readAnswer(await response.text(), response.headers.get('content-type') ?? '');
    const result = answer.result as { serverInfo?: { name: string } } | undefined;
    expect(result?.serverInfo?.name).toBe('Kestrel');
  });
});
