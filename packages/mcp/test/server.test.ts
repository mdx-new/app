/**
 * The MCP server as a real MCP client sees it: the tools are listed, called and answered
 * over a transport, not by calling the functions directly.
 */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createDocsServer } from '../src/server.ts';
import type { DocsSource } from '../src/source.ts';
import { fakeSource, SITE } from './fake.ts';

const open: (() => Promise<void>)[] = [];

async function connect(source: DocsSource) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = createDocsServer(source);
  await server.connect(serverSide);
  const client = new Client({ name: 'test-agent', version: '1.0.0' });
  await client.connect(clientSide);
  open.push(async () => {
    await client.close();
    await server.close();
  });
  return client;
}

afterEach(async () => {
  for (const close of open.splice(0)) await close();
});

const textOf = (result: { content: unknown }) =>
  (result.content as { type: string; text: string }[]).map((part) => part.text).join('\n');

describe('the documentation MCP server', () => {
  it('offers the five tools with descriptions', async () => {
    const client = await connect(fakeSource(SITE));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'grep_docs',
      'list_pages',
      'list_versions',
      'read_page',
      'search_docs',
    ]);
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.annotations?.readOnlyHint).toBe(true);
    }
  });

  it('reads a page', async () => {
    const client = await connect(fakeSource(SITE));
    const result = await client.callTool({ name: 'read_page', arguments: { route: '/guide/install' } });
    expect(textOf(result)).toContain('Run `npm install kestrel`.');
  });

  it('searches', async () => {
    const client = await connect(fakeSource(SITE));
    const result = await client.callTool({ name: 'search_docs', arguments: { query: 'deploy' } });
    expect(textOf(result)).toContain('/guide/deploy');
  });

  it('greps', async () => {
    const client = await connect(fakeSource(SITE));
    const result = await client.callTool({ name: 'grep_docs', arguments: { pattern: 'KESTREL_TOKEN' } });
    expect(textOf(result)).toContain('Set KESTREL_TOKEN before starting.');
  });

  it('reports a missing page as an error the agent can act on', async () => {
    const client = await connect(fakeSource(SITE));
    const result = await client.callTool({ name: 'read_page', arguments: { route: '/missing' } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('list_pages');
  });

  it('refuses a call that is missing an argument', async () => {
    const client = await connect(fakeSource(SITE));
    const result = await client.callTool({ name: 'read_page', arguments: {} });
    expect(result.isError).toBe(true);
  });

  it('names the site in the server information', async () => {
    const client = await connect(fakeSource(SITE, { name: 'Kestrel Docs' }));
    expect(client.getServerVersion()?.name).toBe('Kestrel Docs');
  });
});
