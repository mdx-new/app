/**
 * The authoring MCP server, as a real MCP client sees it.
 *
 * The point of these tests is the promise the tools make: an editing tool proposes and
 * writes nothing, a person applies, and a refusal comes back as an answer the agent can
 * learn from rather than a crash.
 */

import { type AuthoringOptions, fileChangeStore, fileWorkspace, type Workspace } from '@mdxnew/authoring';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { fixture } from '../../engine/test/fixture.ts';
import { createAuthoringServer } from '../src/authoring.ts';
import { fakeSource, SITE } from './fake.ts';

const open: (() => Promise<void>)[] = [];
const folders: { dispose(): void }[] = [];

afterEach(async () => {
  for (const close of open.splice(0)) await close();
  for (const folder of folders.splice(0)) folder.dispose();
});

const options: AuthoringOptions = { contentDir: 'docs', defaultVersion: 'v1' };

function project(files: Record<string, string | object> = {}) {
  const folder = fixture({
    'docs.config.json': { name: 'Kestrel' },
    'docs/index.md': '---\ntitle: Home\ndescription: Start here.\n---\n\n# Home\n\nWelcome.\n',
    'docs/guide/_meta.json': { order: ['install'] },
    'docs/guide/install.md':
      '---\ntitle: Install\ndescription: How to install.\n---\n\n# Install\n\nRun it.\n',
    'docs/guide/next.md': '# Next\n\nSee [install](/guide/install).\n',
    ...files,
  });
  folders.push(folder);
  return folder;
}

async function connect(
  workspace: Workspace,
  settings: { canWrite?: boolean; canApply?: boolean; autoApply?: boolean } = {},
) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const store = fileChangeStore(workspace, {
    dir: `${workspace.root}/.docs-cache/changes`,
    ...(settings.autoApply ? { autoApply: true } : {}),
  });
  const server = createAuthoringServer({
    source: fakeSource(SITE),
    workspace,
    options,
    store,
    ...(settings.canWrite === undefined ? {} : { canWrite: settings.canWrite }),
    ...(settings.canApply === undefined ? {} : { canApply: settings.canApply }),
  });
  await server.connect(serverSide);
  const client = new Client({ name: 'test-agent', version: '1.0.0' });
  await client.connect(clientSide);
  open.push(async () => {
    await client.close();
    await server.close();
  });
  return client;
}

const textOf = (result: { content: unknown }) =>
  (result.content as { type: string; text: string }[]).map((part) => part.text).join('\n');

const call = async (client: Client, name: string, args: Record<string, unknown> = {}) =>
  (await client.callTool({ name, arguments: args })) as {
    content: { type: string; text: string }[];
    isError?: boolean;
  };

describe('the authoring MCP server', () => {
  it('offers reading, editing and analysis tools', async () => {
    const client = await connect(fileWorkspace(project().root), { canApply: true });
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      'apply_change',
      'coverage_report',
      'create_page',
      'delete_page',
      'find_broken_links',
      'grep_docs',
      'list_changes',
      'list_pages',
      'list_versions',
      'move_page',
      'propose_changes',
      'read_change',
      'read_page',
      'search_docs',
      'set_navigation',
      'stale_pages',
      'update_page',
      'validate_docs',
    ]);
    for (const tool of tools) expect(tool.description).toBeTruthy();
  });

  it('offers only reading tools when the caller may not write', async () => {
    const client = await connect(fileWorkspace(project().root), { canWrite: false });
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'coverage_report',
      'find_broken_links',
      'grep_docs',
      'list_changes',
      'list_pages',
      'list_versions',
      'read_change',
      'read_page',
      'search_docs',
      'stale_pages',
      'validate_docs',
    ]);
  });

  it('proposes a new page and writes nothing', async () => {
    const folder = project();
    const workspace = fileWorkspace(folder.root);
    const client = await connect(workspace);

    const result = await call(client, 'create_page', {
      route: '/guide/upgrade',
      title: 'Upgrade',
      description: 'How to upgrade.',
      body: '# Upgrade\n\nRun the newer one.',
      after: 'install',
    });
    const answer = textOf(result);
    expect(answer).toContain('Proposed change_');
    expect(answer).toContain('+title: Upgrade');
    expect(answer).toContain('Nothing has been written');
    expect(await workspace.exists('docs/guide/upgrade.mdx')).toBe(false);

    const listed = textOf(await call(client, 'list_changes'));
    expect(listed).toContain('proposed');
    expect(listed).toContain('Create /guide/upgrade');
  });

  it('applies a proposal only when the caller may apply', async () => {
    const folder = project();
    const workspace = fileWorkspace(folder.root);
    const client = await connect(workspace, { canApply: true });

    const proposed = textOf(
      await call(client, 'create_page', {
        route: '/guide/upgrade',
        title: 'Upgrade',
        body: '# Upgrade\n\nRun the newer one.',
      }),
    );
    const id = /Proposed (change_[A-Za-z0-9_]+)/.exec(proposed)?.[1];
    expect(id).toBeTruthy();

    const applied = textOf(await call(client, 'apply_change', { id }));
    expect(applied).toContain('Applied');
    expect(await workspace.read('docs/guide/upgrade.mdx')).toContain('# Upgrade');
  });

  it('writes at once when the person started the tool that way', async () => {
    const folder = project();
    const workspace = fileWorkspace(folder.root);
    const client = await connect(workspace, { autoApply: true });
    const answer = textOf(
      await call(client, 'create_page', {
        route: '/guide/upgrade',
        title: 'Upgrade',
        body: '# Upgrade',
      }),
    );
    expect(answer).toContain('Applied');
    expect(await workspace.exists('docs/guide/upgrade.mdx')).toBe(true);
  });

  it('changes a page and keeps the settings it was not asked about', async () => {
    const folder = project();
    const workspace = fileWorkspace(folder.root);
    const client = await connect(workspace, { autoApply: true });
    await call(client, 'update_page', { route: '/guide/install', body: '# Install\n\nRun it twice.' });
    const text = (await workspace.read('docs/guide/install.md'))!;
    expect(text).toContain('description: How to install.');
    expect(text).toContain('Run it twice.');
  });

  it('answers a refusal with something the agent can act on', async () => {
    const client = await connect(fileWorkspace(project().root));
    const result = await call(client, 'create_page', {
      route: '/guide/install',
      title: 'Install',
      body: '# Install',
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('already exists');
  });

  it('warns about the links a deletion breaks', async () => {
    const client = await connect(fileWorkspace(project().root));
    const answer = textOf(await call(client, 'delete_page', { route: '/guide/install' }));
    expect(answer).toContain('/guide/next');
  });

  it('sets the sidebar order', async () => {
    const folder = project();
    const workspace = fileWorkspace(folder.root);
    const client = await connect(workspace, { autoApply: true });
    await call(client, 'set_navigation', { folder: 'guide', order: ['next', 'install'] });
    expect(JSON.parse((await workspace.read('docs/guide/_meta.json'))!)).toEqual({
      order: ['next', 'install'],
    });
  });

  it('checks the documentation and finds a broken link', async () => {
    const folder = project({
      'docs/guide/broken.md': '# Broken\n\nSee [nowhere](/guide/missing).\n',
    });
    const client = await connect(fileWorkspace(folder.root));
    const checked = textOf(await call(client, 'validate_docs'));
    expect(checked).toContain('Checked 4 page(s)');
    expect(checked).toContain('broken-link');

    const links = textOf(await call(client, 'find_broken_links'));
    expect(links).toContain('/guide/broken');
    expect(links).toContain('/guide/missing');
  });

  it('reports what the documentation is missing', async () => {
    const client = await connect(fileWorkspace(project().root));
    const report = textOf(await call(client, 'coverage_report'));
    expect(report).toContain('Coverage');
    expect(report).toContain('Missing a description');
    expect(report).toContain('/guide/next');
  });

  it('finds the pages a code change made stale', async () => {
    const folder = project({
      'docs/webhooks.md':
        '---\ntitle: Webhooks\nsources: ["src/webhooks/*.ts"]\n---\n\n# Webhooks\n\nRetries.\n',
    });
    const client = await connect(fileWorkspace(folder.root));
    const stale = textOf(await call(client, 'stale_pages', { changedFiles: ['src/webhooks/send.ts'] }));
    expect(stale).toContain('/webhooks');
    expect(stale).toContain('src/webhooks/send.ts');

    const none = textOf(await call(client, 'stale_pages', { changedFiles: ['src/other.ts'] }));
    expect(none).toContain('No page describes');
  });

  it('proposes several files in one change', async () => {
    const folder = project();
    const workspace = fileWorkspace(folder.root);
    const client = await connect(workspace, { canApply: true });
    const answer = textOf(
      await call(client, 'propose_changes', {
        title: 'Add a page and its sidebar entry',
        summary: 'The upgrade guide was missing.',
        operations: [
          { kind: 'create', path: 'docs/guide/upgrade.mdx', content: '# Upgrade\n' },
          {
            kind: 'update',
            path: 'docs/guide/_meta.json',
            content: '{\n  "order": ["install", "upgrade"]\n}\n',
          },
        ],
      }),
    );
    expect(answer).toContain('2 file(s)');
    const id = /Proposed (change_[A-Za-z0-9_]+)/.exec(answer)?.[1];
    await call(client, 'apply_change', { id });
    expect(await workspace.exists('docs/guide/upgrade.mdx')).toBe(true);
    expect(JSON.parse((await workspace.read('docs/guide/_meta.json'))!)).toEqual({
      order: ['install', 'upgrade'],
    });
  });

  it('refuses a change set that touches a file twice', async () => {
    const client = await connect(fileWorkspace(project().root));
    const result = await call(client, 'propose_changes', {
      title: 'Twice',
      operations: [
        { kind: 'update', path: 'docs/index.md', content: '# One\n' },
        { kind: 'update', path: 'docs/index.md', content: '# Two\n' },
      ],
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('twice');
  });
});
