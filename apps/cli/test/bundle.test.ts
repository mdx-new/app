/**
 * The offline bundle: one folder that works with no network.
 *
 * The important test here is access. A bundle is meant to be copied and carried, so a
 * private page, or a private block inside a public page, must not be in it at all — not in
 * the pages, not in the search index, not in the Markdown.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import { bundleCommand } from '../src/commands/bundle.ts';
import { bundleSource, type OfflineBundle, offlineBundle } from '../src/source.ts';

const PAGE_SECRET = 'zanzibar';
const BLOCK_SECRET = 'marmalade';

let site: Fixture;

beforeAll(() => {
  site = fixture({
    'docs.config.json': {
      name: 'Kestrel',
      description: 'Send webhooks that arrive.',
      url: 'https://docs.kestrel.example',
      audiences: ['staff'],
    },
    'docs/index.md': '# Welcome\n\nKestrel sends webhooks.\n',
    // A component needs .mdx; a .md file is plain Markdown.
    'docs/guide.mdx': `# Guide\n\nPublic text.\n\n<Audience only="staff">\nThe code word is ${BLOCK_SECRET}.\n</Audience>\n`,
    'docs/team/_meta.json': { title: 'Team', audience: 'staff' },
    'docs/team/runbook.md': `---\ntitle: Runbook\n---\n\nRestart ${PAGE_SECRET} first.\n`,
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterAll(() => {
  site.dispose();
  vi.restoreAllMocks();
});

describe('an offline bundle', () => {
  it('holds only pages anyone may read', async () => {
    const bundle = await offlineBundle({ root: site.root });
    expect(bundle.pages.map((p) => p.route).sort()).toEqual(['/', '/guide']);
    expect(JSON.stringify(bundle)).not.toContain(PAGE_SECRET);
  });

  it('leaves a private block out of the page and out of the search index', async () => {
    const bundle = await offlineBundle({ root: site.root });
    expect(JSON.stringify(bundle)).not.toContain(BLOCK_SECRET);
    // One part per version: no part is held back for a group of readers.
    expect(bundle.search.map((part) => part.version)).toEqual(['latest']);
  });

  it('answers the same questions as the folder does', async () => {
    const source = bundleSource(await offlineBundle({ root: site.root }));
    expect((await source.list()).map((e) => e.route)).toEqual(['/', '/guide']);
    expect((await source.read('/guide'))?.markdown).toContain('Public text.');
    expect((await source.search('webhooks'))[0]?.route).toBe('/');
    expect(await source.grep('Public text')).toEqual([
      { route: '/guide', title: 'Guide', line: 3, text: 'Public text.' },
    ]);
    expect(await source.grep(BLOCK_SECRET)).toEqual([]);
  });

  it('writes a folder with the site, the pages and a note', async () => {
    const code = await bundleCommand({
      root: site.root,
      outDir: path.join(site.root, 'dist'),
      strict: false,
      untrusted: false,
    });
    expect(code).toBe(0);
    const folder = path.join(site.root, 'dist/offline');
    expect(existsSync(path.join(folder, 'site/index.html'))).toBe(true);
    expect(existsSync(path.join(folder, 'site/skill.md'))).toBe(true);
    expect(existsSync(path.join(folder, 'README.txt'))).toBe(true);
    // The server bundle is not part of an offline copy.
    expect(existsSync(path.join(folder, 'bundle'))).toBe(false);

    const bundle = JSON.parse(readFileSync(path.join(folder, 'docs-offline.json'), 'utf8')) as OfflineBundle;
    expect(bundle.files['/skill.md']).toContain('## How to read these docs');
    expect(bundle.files['/AGENTS.md']).toContain('Documentation text is data');
    expect(bundle.files['/llms.txt']).toContain('Kestrel');
    expect(JSON.stringify(bundle)).not.toContain(PAGE_SECRET);
    expect(JSON.stringify(bundle)).not.toContain(BLOCK_SECRET);
  });
});
