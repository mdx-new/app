import { type NavItem, plainText } from '@mdxnew/content-model';
import { toMarkdown } from '@mdxnew/renderer';
import { afterAll, describe, expect, it } from 'vitest';
import { loadContent, loadProject, matchRedirect } from '../src/index.ts';
import { type Fixture, fixture } from './fixture.ts';

const made: Fixture[] = [];
afterAll(() => {
  for (const f of made) f.dispose();
});

function load(files: Record<string, string | object>) {
  const f = fixture({ 'docs.config.json': { name: 'Kestrel' }, ...files });
  made.push(f);
  return loadContent(loadProject(f.root));
}

/** Resolves every page and returns all problems found. */
function check(content: ReturnType<typeof load>) {
  return [...content.diagnostics, ...content.pages.flatMap((p) => content.resolve(p).diagnostics)];
}

const outline = (items: NavItem[]): unknown[] =>
  items.map((i) => (i.children ? [i.title, outline(i.children)] : i.title));

describe('navigation', () => {
  const content = load({
    'docs/index.md': '# Welcome',
    'docs/zeta.md': '# Zeta',
    'docs/guides/_meta.json': { title: 'How to', order: ['second', 'first'] },
    'docs/guides/first.md': '# First',
    'docs/guides/second.md': '# Second',
    'docs/guides/secret.md': '---\nhidden: true\n---\n# Hidden',
    'docs/01-intro.md': '# Introduction',
  });

  it('follows the folders, with _meta.json for order and labels', () => {
    expect(outline(content.nav.latest!)).toEqual([
      'Welcome',
      'Introduction',
      ['How to', ['Second', 'First']],
      'Zeta',
    ]);
  });

  it('drops ordering numbers from addresses', () => {
    expect(content.pages.map((p) => p.route)).toContain('/intro');
  });

  it('suggests a fix for a name in _meta.json that matches nothing', () => {
    const broken = load({
      'docs/index.md': '# A',
      'docs/setup.md': '# S',
      'docs/_meta.json': { order: ['setpu'] },
    });
    expect(broken.diagnostics[0]).toMatchObject({ code: 'unknown-nav-entry', hint: 'Did you mean "setup"?' });
  });

  it('follows a written-out nav in the top _meta.json and warns if nested', () => {
    const custom = load({
      'docs/_meta.json': {
        nav: [
          { title: 'Start', page: 'index' },
          {
            title: 'Cross folder',
            items: [
              { title: 'First guide', page: 'a/one' },
              { title: 'Ref page', page: 'b/two' },
            ],
          },
        ],
      },
      'docs/index.md': '# Home',
      'docs/a/one.md': '# One',
      'docs/b/two.md': '# Two',
      'docs/b/unlisted.md': '# Unlisted',
      'docs/b/_meta.json': { nav: ['two'] },
    });
    expect(outline(custom.nav.latest!)).toEqual(['Start', ['Cross folder', ['First guide', 'Ref page']]]);
    expect(custom.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'unknown-nav-entry',
        file: 'b/_meta.json',
        message: expect.stringContaining('top folder'),
      }),
    );
  });
});

describe('versions written once', () => {
  const content = load({
    'docs.config.json': { name: 'K', versions: [{ id: 'v3' }, { id: 'v2' }, { id: 'v1' }] },
    'docs/index.md': '# Home',
    'docs/retries.mdx': '# Retries\n\nAlways.\n\n<Version since="v3">\nReplay a delivery.\n</Version>',
    'docs/new.mdx': '---\nsince: v3\n---\n# New thing',
    'docs/_versions/v2/index.md': '# Home (v2)',
    'docs/_versions/v2/legacy.md': '# Legacy',
  });
  const titles = (version: string) =>
    content.pages.filter((p) => p.version === version).map((p) => [p.route, p.title]);

  it('gives the newest version no prefix', () => {
    expect(titles('v3')).toEqual(
      expect.arrayContaining([
        ['/', 'Home'],
        ['/new', 'New thing'],
      ]),
    );
    expect(titles('v3').map(([route]) => route)).not.toContain('/legacy');
  });

  it('uses the nearest newer overlay for older versions', () => {
    expect(titles('v1')).toEqual(
      expect.arrayContaining([
        ['/v1', 'Home (v2)'],
        ['/v1/legacy', 'Legacy'],
        ['/v1/retries', 'Retries'],
      ]),
    );
    expect(titles('v1').map(([route]) => route)).not.toContain('/v1/new');
  });

  it('removes blocks that a version does not have', () => {
    const text = (version: string) =>
      plainText(content.resolve(content.find(version, 'retries')!).variants[0]!.tree);
    expect(text('v3')).toContain('Replay a delivery');
    expect(text('v2')).not.toContain('Replay a delivery');
  });
});

describe('audiences', () => {
  const content = load({
    'docs.config.json': { name: 'K', audiences: ['customer', 'staff'] },
    'docs/index.mdx': '# Home\n\nPublic.\n\n<Audience only="staff">\nInternal phone: 555.\n</Audience>',
    'docs/internal/_meta.json': { audience: 'staff' },
    'docs/internal/runbook.md': '# Runbook',
  });

  it('inherits from the folder', () => {
    expect(content.find('latest', 'internal/runbook')?.access).toEqual(['staff']);
  });

  it('makes a separate copy for each audience used in blocks', () => {
    const { variants } = content.resolve(content.find('latest', '')!);
    const byLabel = Object.fromEntries(variants.map((v) => [v.label, toMarkdown(v.tree)]));
    expect(Object.keys(byLabel).sort()).toEqual(['public', 'staff']);
    expect(byLabel.public).not.toContain('555');
    expect(byLabel.staff).toContain('555');
  });

  it('refuses to widen access from inside a restricted folder', () => {
    const broken = load({
      'docs.config.json': { name: 'K', audiences: ['customer', 'staff'] },
      'docs/internal/_meta.json': { audience: 'staff' },
      'docs/internal/leak.md': '---\naudience: [staff, customer]\n---\n# Leak',
    });
    expect(broken.diagnostics).toContainEqual(expect.objectContaining({ code: 'audience-widens' }));
    expect(broken.find('latest', 'internal/leak')?.access).toEqual(['staff']);
  });

  it('keeps a page with a misspelled audience private and says so', () => {
    const broken = load({
      'docs.config.json': { name: 'K', audiences: ['staff'] },
      'docs/a.md': '---\naudience: stafff\n---\n# A',
    });
    expect(broken.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'unknown-audience', hint: 'Did you mean "staff"?' }),
    );
    expect(broken.find('latest', 'a')?.access).toEqual(['stafff']);
  });
});

describe('looks per folder and page', () => {
  const content = load({
    'theme.json': { preset: 'graphite' },
    'docs/theme.json': { fontSize: 18 },
    'docs/index.md': '# Home',
    'docs/other.md': '# Other',
    'docs/guides/theme.json': { accent: { light: '#7a1fa2' }, font: 'editorial' },
    'docs/guides/install.md': '# Install',
    'docs/guides/deep/theme.json': { density: 'compact' },
    'docs/guides/deep/tuning.md': '# Tuning',
    'docs/guides/deep/page.md':
      '---\nappearance: dark\ntheme:\n  accent:\n    light: "#1d6a4b"\n  density: comfortable\n---\n# Page',
  });
  const look = (key: string) => content.find('latest', key)!.theme;

  it('applies a folder theme to its pages and not to others', () => {
    expect(look('guides/install').accent?.light).toBe('#7a1fa2');
    expect(look('guides/install').font).toBe('editorial');
    expect(look('other').accent).toBeUndefined();
    expect(look('other').font).toBeUndefined();
    expect(look('other').preset).toBe('graphite');
  });

  it('applies a file at the content root to everything', () => {
    expect(look('other').fontSize).toBe(18);
    expect(look('guides/install').fontSize).toBe(18);
  });

  it('lets a nested folder win over its parent, key by key', () => {
    expect(look('guides/deep/tuning').density).toBe('compact');
    expect(look('guides/deep/tuning').accent?.light).toBe('#7a1fa2');
  });

  it('lets a page win over its folder', () => {
    expect(look('guides/deep/page').accent?.light).toBe('#1d6a4b');
    expect(look('guides/deep/page').density).toBe('comfortable');
    expect(look('guides/deep/page').appearance).toBe('dark');
    expect(look('guides/deep/page').font).toBe('editorial');
  });

  it('explains a bad value in a folder theme', () => {
    const broken = load({
      'docs/index.md': '# H',
      'docs/guides/theme.json': { accent: { light: 'purple' } },
      'docs/guides/a.md': '# A',
    });
    expect(broken.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'invalid-setting', file: 'docs/guides/theme.json' }),
    );
    expect(broken.diagnostics.find((d) => d.code === 'invalid-setting')?.message).toContain('accent.light');
  });

  it('explains a bad token in a page', () => {
    const broken = load({ 'docs/a.md': '---\ntheme:\n  font: comic\n---\n# A' });
    expect(broken.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'front-matter-value', file: 'docs/a.md' }),
    );
  });

  it('warns about a hard-to-read accent in a folder theme', () => {
    const pale = load({
      'docs/index.md': '# H',
      'docs/pale/theme.json': { accent: { light: '#ffd54a' } },
      'docs/pale/a.md': '# A',
    });
    expect(pale.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'low-contrast', file: 'docs/pale/theme.json' }),
    );
  });
});

describe('a theme in a folder', () => {
  const content = load({
    'theme.json': { preset: 'graphite' },
    'theme/theme.json': { preset: 'meadow', fontSize: 18, accent: { light: '#1d6a4b' } },
    'docs/index.md': '# Home',
    'docs/other.md': '# Other',
    'docs/guides/theme.json': { accent: { light: '#7a1fa2' } },
    'docs/guides/a.md': '# A',
  });
  const look = (key: string) => content.find('latest', key)!.theme;

  it('uses theme/theme.json in place of the file at the top', () => {
    expect(look('other').preset).toBe('meadow');
    expect(look('other').fontSize).toBe(18);
    expect(look('other').accent?.light).toBe('#1d6a4b');
  });

  it('still lets a content folder win over it', () => {
    expect(look('guides/a').accent?.light).toBe('#7a1fa2');
    expect(look('guides/a').preset).toBe('meadow');
  });

  it('reports a mistake in the folder by its path', () => {
    const broken = load({ 'theme/theme.json': { preset: 'comic' }, 'docs/index.md': '# H' });
    expect(broken.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'invalid-setting', file: 'theme/theme.json' }),
    );
  });
});

describe('a check written in front matter', () => {
  it('is read when it names a person and a real past day', () => {
    const content = load({
      'docs/index.md': '# Home',
      'docs/a.md': '---\nchecked:\n  by: Maya Reyes\n  at: 2026-01-05\n---\n# A',
    });
    expect(content.diagnostics.filter((d) => d.code.startsWith('front-matter'))).toEqual([]);
    expect(content.find('latest', 'a')?.record.frontMatter.checked).toEqual({
      by: 'Maya Reyes',
      at: '2026-01-05',
    });
  });

  it('explains a day that does not exist, a future day and a check with no name', () => {
    const bad = load({
      'docs/index.md': '# Home',
      'docs/a.md': '---\nchecked:\n  by: Maya\n  at: 2026-02-31\n---\n# A',
      'docs/b.md': '---\nchecked:\n  by: Maya\n  at: 2999-01-01\n---\n# B',
      'docs/c.md': '---\nchecked:\n  at: 2026-01-05\n---\n# C',
    });
    const messages = bad.diagnostics.map((d) => d.message).join('\n');
    expect(bad.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'front-matter-value', file: 'docs/a.md' }),
    );
    expect(messages).toContain('That date does not exist.');
    expect(messages).toContain('A check cannot be dated in the future.');
    expect(bad.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'front-matter-value', file: 'docs/c.md' }),
    );
  });
});

describe('links and files', () => {
  const files = {
    'docs/index.mdx':
      '# Home\n\n[Install](./guides/install.md#set-up) [abs](/guides/install) ![logo](./_assets/logo.svg)',
    'docs/guides/install.md': '# Install\n\n## Set up\n\n[home](../index.md)',
    'docs/_assets/logo.svg':
      '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"><script>x()</script><rect/></svg>',
  };

  it('rewrites them to site addresses', () => {
    const content = load(files);
    expect(check(content)).toEqual([]);
    const markdown = toMarkdown(content.resolve(content.find('latest', '')!).variants[0]!.tree);
    expect(markdown).toContain('(/guides/install#set-up)');
    expect(markdown).toMatch(/\/_assets\/[0-9a-f]{12}\/logo\.svg/);
  });

  it('strips scripts from SVG files', () => {
    const content = load(files);
    check(content);
    const [asset] = content.assets.all();
    expect(asset!.content.toString()).not.toMatch(/script|onload/);
  });

  it('reports broken links, anchors and files with their line', () => {
    const content = load({
      'docs/index.md':
        '# Home\n\n[a](/gudes)\n\n[b](#nowhere)\n\n![c](./missing.png)\n\n[d](javascript:alert(1))',
      'docs/guides.md': '# Guides',
    });
    expect(check(content).map((d) => [d.code, d.line, d.severity])).toEqual([
      ['broken-link', 3, 'error'],
      ['broken-anchor', 5, 'warning'],
      ['broken-file', 7, 'error'],
      ['unsafe-link', 9, 'error'],
    ]);
  });

  it('serves a download link to a document, like a .docx', () => {
    const content = load({
      'docs/index.md': '# Home\n\n[Download](/files/spec.docx)',
      'docs/files/spec.docx': 'bytes',
    });
    expect(check(content)).toEqual([]);
    expect(content.assets.all()).toMatchObject([{ route: expect.stringMatching(/\/spec\.docx$/) }]);
  });

  it('does not treat a link inside an HTML comment as a link', () => {
    const content = load({
      'docs/index.md': '# Home\n\n<!-- <a href="/gone"><img src="./missing.png"></a> -->\n\n[a](/real)',
      'docs/real.md': '# Real',
    });
    expect(check(content)).toEqual([]);
  });

  it('never copies files from outside the project or hidden files', () => {
    const content = load({
      'docs/index.md': '# H\n\n[a](../../../etc/hosts.txt) [b](/.env.txt)',
      'docs/.env.txt': 'x',
    });
    expect(check(content).map((d) => d.code)).toEqual(['broken-file', 'broken-file']);
    expect(content.assets.all()).toEqual([]);
  });

  it('keeps a file private when only private pages use it', () => {
    const content = load({
      'docs.config.json': { name: 'K', audiences: ['staff'] },
      'docs/index.md': '# H',
      'docs/ops.md': '---\naudience: staff\n---\n# Ops\n\n![diagram](./net.png)',
      'docs/net.png': 'png',
    });
    check(content);
    expect(content.assets.all()[0]?.access).toEqual(['staff']);
  });
});

describe('redirects', () => {
  const content = load({
    'docs/index.md': '# Home',
    'docs/new.md': '# New',
    'redirects.txt': '# moved\n/old /new\n/older /old\n/gone /missing\n/a /b\n/b /a\n/blog/* /new\n',
  });

  it('follows chains and rejects loops and missing destinations', () => {
    expect(content.redirects).toEqual([
      { from: '/old', to: '/new' },
      { from: '/older', to: '/new' },
      { from: '/blog/*', to: '/new' },
    ]);
    expect(content.diagnostics.map((d) => d.line)).toEqual([3, 4, 5, 6]);
    expect(matchRedirect(content.redirects, '/blog/2024/x')).toBe('/new');
  });
});

describe('Markdown copies', () => {
  it('turns components into plain Markdown', () => {
    const content = load({
      'docs/index.mdx':
        '# H\n\n<Steps>\n<Step title="Install">Run it.</Step>\n</Steps>\n\n<Warning>Careful</Warning>\n\n' +
        '<ParamField query="limit" type="integer" required>Max rows.</ParamField>',
    });
    const markdown = toMarkdown(content.resolve(content.pages[0]!).variants[0]!.tree, 'H');
    expect(markdown).not.toMatch(/<[A-Z]/);
    expect(markdown).toContain('1. **Install**');
    expect(markdown).toContain('> [!WARNING]');
    expect(markdown).toContain('`limit` (integer, query, required)');
  });
});

describe('settings that cannot be read', () => {
  it('reports only that, not problems that follow from guessing the settings', () => {
    const content = load({
      'docs.config.json': '{ "name": ',
      'docs/index.md': '# H',
      'docs/staff.md': '---\naudience: staff\n---\n# Staff',
    });
    expect(content.diagnostics.map((d) => d.code)).toEqual(['invalid-json']);
  });
});
