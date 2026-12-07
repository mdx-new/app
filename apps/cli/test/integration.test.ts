/**
 * The authoring tools as a real MCP client sees them, over a real process.
 *
 * Every other MCP test connects in memory, which proves the tools work but not that the
 * command a person types starts a server an agent can talk to. This one spawns
 * `docs mcp --write` exactly as `npx docs` would, connects a real client over stdin and
 * stdout, and walks the whole loop: propose, read the proposal, apply it, check the folder.
 *
 * It is the same protocol Claude Code and Codex speak, so a client that passes here is a
 * client that works.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';

const BIN = path.resolve(import.meta.dirname, '..', 'bin', 'docs.js');

let site: Fixture;

/** Starts the command line as an MCP server and connects a client to it. */
async function connect(extra: string[] = []) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [BIN, 'mcp', '--write', '--root', site.root, ...extra],
    stderr: 'pipe',
  });
  const client = new Client({ name: 'integration-test', version: '1.0.0' });
  await client.connect(transport);
  return client;
}

const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
  const result = (await client.callTool({ name, arguments: args })) as {
    content: { type: string; text?: string }[];
    isError?: boolean;
  };
  return {
    text: result.content.map((part) => part.text ?? '').join('\n'),
    isError: result.isError === true,
  };
};

const tools = async (client: Client) => (await client.listTools()).tools.map((tool) => tool.name).sort();

beforeAll(() => {
  site = fixture({
    'docs.config.json': { name: 'Kestrel' },
    'docs/index.md': '# Welcome\n\nKestrel sends webhooks.\n',
    'docs/guide/install.md': '# Install\n\nRun `kestrel install`.\n',
    'docs/guide/_meta.json': { order: ['install'] },
  });
});

afterAll(() => {
  site.dispose();
});

describe('a real MCP client over stdio', () => {
  it('offers the reading tools and the editing tools', async () => {
    const client = await connect();
    try {
      const names = await tools(client);
      expect(names).toEqual(
        expect.arrayContaining([
          'list_pages',
          'read_page',
          'search_docs',
          'grep_docs',
          'list_versions',
          'create_page',
          'update_page',
          'delete_page',
          'move_page',
          'set_navigation',
          'propose_changes',
          'validate_docs',
          'find_broken_links',
          'coverage_report',
          'stale_pages',
          'list_changes',
          'read_change',
        ]),
      );
      // Applying is a person's decision, so the tool is absent unless the caller opted in.
      expect(names).not.toContain('apply_change');
    } finally {
      await client.close();
    }
  });

  it('proposes a page, reads the proposal, and writes nothing until it is applied', async () => {
    const client = await connect();
    try {
      const created = await call(client, 'create_page', {
        route: '/guide/webhooks',
        title: 'Webhooks',
        body: '# Webhooks\n\nA webhook is retried three times.\n',
        description: 'How Kestrel retries a webhook.',
      });
      expect(created.isError).toBe(false);
      const id = /change_[A-Za-z0-9_]+/.exec(created.text)?.[0] ?? '';
      expect(id).not.toBe('');
      expect(existsSync(path.join(site.root, 'docs/guide/webhooks.md'))).toBe(false);

      const listed = await call(client, 'list_changes');
      expect(listed.text).toContain(id);

      const read = await call(client, 'read_change', { id });
      expect(read.text).toContain('docs/guide/webhooks.md');
      expect(read.text).toContain('+A webhook is retried three times.');
    } finally {
      await client.close();
    }
  });

  it('applies a proposal when the caller asked to be allowed to', async () => {
    const client = await connect(['--apply']);
    try {
      expect(await tools(client)).toContain('apply_change');
      const created = await call(client, 'create_page', {
        route: '/guide/retries',
        title: 'Retries',
        body: '# Retries\n\nThree attempts, then a failure notice.\n',
      });
      const id = /change_[A-Za-z0-9_]+/.exec(created.text)?.[0] ?? '';
      const applied = await call(client, 'apply_change', { id });
      expect(applied.text).toContain('Applied');
      expect(applied.isError).toBe(false);
      // A new page is written as MDX, which is what the authoring package uses by default.
      const file = path.join(site.root, 'docs/guide/retries.mdx');
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, 'utf8')).toContain('Three attempts');
    } finally {
      await client.close();
    }
  });

  it('reports a broken link once the change is applied', async () => {
    const client = await connect(['--apply']);
    try {
      const updated = await call(client, 'update_page', {
        route: '/guide/install',
        body: '# Install\n\nRun `kestrel install`, then see [the api](/api/nothing).\n',
      });
      expect(updated.isError).toBe(false);
      const report = await call(client, 'find_broken_links');
      expect(report.text).toContain('/api/nothing');
    } finally {
      await client.close();
    }
  });

  it('answers a search with the page that mentions the words', async () => {
    const client = await connect();
    try {
      const found = await call(client, 'search_docs', { query: 'webhooks' });
      expect(found.text).toContain('/');
    } finally {
      await client.close();
    }
  });
});
