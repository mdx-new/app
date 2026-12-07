/**
 * The commands an agent uses when it has a terminal but no MCP client: `docs search`,
 * `docs read`, `docs list`, `docs grep` and `docs versions`.
 *
 * They read the folder directly, so these tests need no server and no network.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import {
  grepCommand,
  listCommand,
  readCommand,
  searchCommand,
  versionsCommand,
} from '../src/commands/agent-tools.ts';
import { repoSource } from '../src/source.ts';

let site: Fixture;
const printed: string[] = [];

beforeAll(() => {
  site = fixture({
    'docs.config.json': { name: 'Kestrel', url: 'https://docs.kestrel.example' },
    'docs/index.md': '# Welcome\n\nKestrel sends webhooks.\n',
    'docs/guide/_meta.json': { title: 'Guide' },
    'docs/guide/install.md': '# Install\n\nRun `npm install kestrel`.\n\nSet KESTREL_KEY first.\n',
    'docs/guide/deploy.md': '# Deploy\n\nRun `kestrel deploy`.\n',
    'docs/secret.md': '---\ntitle: Secret\nsearch: false\n---\n\n# Secret\n\nThe word is pangolin.\n',
  });
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    printed.push(args.map(String).join(' '));
  });
});

afterAll(() => {
  site.dispose();
  vi.restoreAllMocks();
});

const lastPrint = () => printed.at(-1) ?? '';

describe('the local source', () => {
  it('lists pages in sidebar order with their folder', async () => {
    const source = await repoSource({ root: site.root });
    const entries = await source.list();
    // The sidebar is built from the folder, so it is alphabetical.
    expect(entries.map((e) => e.route)).toEqual(['/', '/guide/deploy', '/guide/install', '/secret']);
    expect(entries.find((e) => e.route === '/guide/install')?.path).toEqual(['Guide']);
  });

  it('reads a page as Markdown', async () => {
    const source = await repoSource({ root: site.root });
    const page = await source.read('/guide/install');
    expect(page?.markdown).toContain('Run `npm install kestrel`.');
    expect(page?.title).toBe('Install');
  });

  it('searches with the same ranking the website uses', async () => {
    const source = await repoSource({ root: site.root });
    const hits = await source.search('install');
    expect(hits[0]?.route).toBe('/guide/install');
  });

  it('leaves out a page that asked not to be searched', async () => {
    const source = await repoSource({ root: site.root });
    const hits = await source.search('pangolin');
    expect(hits).toEqual([]);
  });

  it('greps the text of every page', async () => {
    const source = await repoSource({ root: site.root });
    const matches = await source.grep('KESTREL_KEY');
    expect(matches).toEqual([
      { route: '/guide/install', title: 'Install', line: 5, text: 'Set KESTREL_KEY first.' },
    ]);
  });

  it('reports the versions of the site', async () => {
    const source = await repoSource({ root: site.root });
    expect(await source.versions()).toEqual([
      { id: 'latest', label: 'Latest', default: true, archived: false },
    ]);
  });
});

describe('the agent commands', () => {
  const options = () => ({ root: site.root, json: false });

  it('prints search results and succeeds', async () => {
    expect(await searchCommand('install', options())).toBe(0);
    expect(lastPrint()).toContain('/guide/install');
  });

  it('fails when nothing matches, so a script can tell', async () => {
    expect(await searchCommand('penguin', options())).toBe(1);
  });

  it('prints a page and fails for a missing one', async () => {
    expect(await readCommand('/guide/deploy', options())).toBe(0);
    expect(lastPrint()).toContain('kestrel deploy');
    expect(await readCommand('/nope', options())).toBe(1);
  });

  it('prints the page list', async () => {
    expect(await listCommand(options())).toBe(0);
    expect(lastPrint()).toContain('Guide/');
  });

  it('prints grep matches', async () => {
    expect(await grepCommand('KESTREL_KEY', options())).toBe(0);
    expect(lastPrint()).toContain('5: Set KESTREL_KEY first.');
  });

  it('prints the versions', async () => {
    expect(await versionsCommand(options())).toBe(0);
    expect(lastPrint()).toContain('latest: Latest (default)');
  });

  it('writes JSON when asked, for a script', async () => {
    expect(await searchCommand('install', { ...options(), json: true })).toBe(0);
    const parsed = JSON.parse(lastPrint()) as { route: string }[];
    expect(parsed[0]?.route).toBe('/guide/install');
  });
});
