/** A whole Mintlify project in, an MDX.new project out. */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importMintlify } from '../src/mintlify.ts';

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'mintlify-import-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

const SAMPLE = {
  'docs.json': JSON.stringify(
    {
      name: 'Kestrel Docs',
      description: 'Send webhooks that arrive.',
      logo: { light: 'logo/light.svg', dark: 'logo/dark.svg' },
      favicon: 'favicon.svg',
      colors: { primary: '#0896D4' },
      navbar: {
        links: [{ label: 'Blog', href: 'https://blog.kestrel.example' }],
        primary: { label: 'Sign up', href: 'https://kestrel.example/signup' },
      },
      footer: { socials: { github: 'https://github.com/kestrel' } },
      navigation: {
        groups: [{ group: 'Guide', pages: ['guide/start', 'guide/more'] }],
        pages: ['index'],
      },
      redirects: [{ source: '/old', destination: '/guide/start' }],
      openapi: ['api/openapi.json'],
    },
    null,
    2,
  ),
  'index.mdx': ['---', 'title: Welcome', '---', '', 'Start with the [guide](guide/start).'].join('\n'),
  'guide/start.mdx': [
    '# Start',
    '',
    '<Note>Read this first.</Note>',
    '',
    '<Snippet file="snippets/install.mdx" />',
    '',
    '<Tabs>',
    '<Tab title="npm">',
    '',
    '```bash',
    'npm install kestrel',
    '```',
    '',
    '</Tab>',
    '</Tabs>',
  ].join('\n'),
  'guide/more.mdx': [
    '<CardGroup cols={2}>',
    '<Card title="API" href="/api">The reference.</Card>',
    '</CardGroup>',
    '',
    '<Banner>Big news</Banner>',
  ].join('\n'),
  'snippets/install.mdx': 'Install it first.',
  'logo/light.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  'logo/dark.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  'favicon.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  'api/openapi.json': '{"openapi":"3.0.0"}',
};

function read(root: string, name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

/** Imports a fixture project, and hands back where it went and what was said. */
function run(files: Record<string, string>) {
  const root = project(files);
  const out = path.join(root, 'imported');
  const result = importMintlify({ root, out });
  return { root, out, result };
}

/** Every warning of an import, as one searchable text. */
function warnings(result: ReturnType<typeof importMintlify>): string {
  return result.report.warnings.map((entry) => entry.message).join('\n');
}

/** Everything left out of an import, as one searchable text. */
function skipped(result: ReturnType<typeof importMintlify>): string {
  return result.report.skipped.map((entry) => entry.message).join('\n');
}

describe('importing a Mintlify project', () => {
  it('writes an MDX.new project beside the settings, pages and assets', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const { report, files } = importMintlify({ root, out });

    expect(report.pages).toBe(3);
    expect(report.assets).toBe(3);
    expect(files).toContain('docs/index.mdx');
    expect(files).toContain('docs/guide/start.mdx');
    expect(files).toContain('docs/logo/light.svg');
    expect(files).toContain('openapi/api/openapi.json');
    expect(files).not.toContain('docs/docs.json');
    expect(files).not.toContain('docs/snippets/install.mdx');
    expect(existsSync(path.join(out, 'IMPORT-REPORT.md'))).toBe(true);
  });

  it('carries the docs.json settings over', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMintlify({ root, out });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Kestrel Docs');
    expect(config.description).toBe('Send webhooks that arrive.');
    expect(config.logo).toEqual({ light: 'docs/logo/light.svg', dark: 'docs/logo/dark.svg' });
    expect(config.favicon).toBe('docs/favicon.svg');
    expect(config.navbar).toEqual({
      links: [{ label: 'Blog', href: 'https://blog.kestrel.example' }],
      primary: { label: 'Sign up', href: 'https://kestrel.example/signup' },
    });
    expect(config.footer).toEqual({ links: [{ label: 'Github', href: 'https://github.com/kestrel' }] });
    // The primary color is a theme setting, so it goes to theme.json.
    expect(JSON.parse(read(out, 'theme.json'))).toEqual({ brand: '#0896D4' });
  });

  it('turns the navigation into a written-out sidebar in the top _meta.json', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMintlify({ root, out });
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      nav: ['index', { title: 'Guide', items: ['guide/start', 'guide/more'] }],
    });
  });

  it('converts the pages: callouts, tabs, snippets, and links to page addresses', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMintlify({ root, out });
    const start = read(out, 'docs/guide/start.mdx');
    expect(start).toContain('title: Start');
    expect(start).not.toMatch(/^# Start$/m);
    expect(start).toContain('> [!NOTE]');
    expect(start).toContain('> Read this first.');
    expect(start).toContain('Install it first.');
    expect(start).toContain('<Tabs>');
    expect(start).toContain('<Tab title="npm">');
    expect(read(out, 'docs/index.mdx')).toContain('[guide](/guide/start/)');
  });

  it('flattens cards into a list and reports a component it cannot translate', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const result = importMintlify({ root, out });
    const more = read(out, 'docs/guide/more.mdx');
    expect(more).toContain('- [API](/api): The reference.');
    expect(more).toContain('Big news');
    expect(skipped(result)).toMatch(/<Banner> has no equivalent/);
    expect(warnings(result)).toMatch(/card became a plain list entry/);
  });

  it('writes redirects from the redirects list', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMintlify({ root, out });
    expect(read(out, 'redirects.txt')).toBe('/old /guide/start\n');
  });

  it('reads the older mint.json format too', () => {
    const { out } = run({
      'mint.json': JSON.stringify({
        name: 'Old Mint',
        colors: { primary: '#123456' },
        navigation: [{ group: 'Getting started', pages: ['index'] }],
        topbarLinks: [{ name: 'Support', url: 'https://support.example' }],
        topbarCtaButton: { name: 'Sign in', url: 'https://app.example' },
        footerSocials: { x: 'https://x.example/kestrel' },
        openapi: 'spec.json',
        redirects: [{ source: '/home', destination: '/' }],
      }),
      'index.mdx': '# Home\n\nHello.',
      'spec.json': '{"openapi":"3.0.0"}',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Old Mint');
    expect(config.navbar.links).toEqual([{ label: 'Support', href: 'https://support.example' }]);
    expect(config.navbar.primary).toEqual({ label: 'Sign in', href: 'https://app.example' });
    expect(config.footer.links).toEqual([{ label: 'X', href: 'https://x.example/kestrel' }]);
    expect(JSON.parse(read(out, 'theme.json'))).toEqual({ brand: '#123456' });
    expect(existsSync(path.join(out, 'openapi/spec.json'))).toBe(true);
    expect(read(out, 'redirects.txt')).toBe('/home /\n');
  });

  it('reports a missing snippet and leaves a marker where it was', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': 'Before.\n\n<Snippet file="snippets/gone.mdx" />\n\nAfter.',
    });
    expect(read(out, 'docs/index.mdx')).toContain('missing snippet: snippets/gone.mdx');
    expect(skipped(result)).toMatch(/snippet include of "snippets\/gone.mdx" was left out/);
  });

  it('converts an accordion into a folding Accordion component', () => {
    const { out } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': '<Accordion title="Why?" defaultOpen>\nBecause.\n</Accordion>',
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).toContain('<Accordion title="Why?" open>');
    expect(page).toContain('Because.');
    expect(page).toContain('</Accordion>');
  });

  it('keeps Steps and Step as native components without leaking placeholders', () => {
    const { out } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': '<Steps>\n  <Step title="First">\n    Do it.\n  </Step>\n</Steps>',
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).toContain('<Steps>');
    expect(page).toContain('<Step title="First">');
    expect(page).not.toContain('\uE000');
  });

  it('refuses a folder that already has something in it, unless forced', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    mkdirSync(out);
    writeFileSync(path.join(out, 'keep.txt'), 'mine');
    expect(() => importMintlify({ root, out })).toThrow(/not empty/);
    expect(() => importMintlify({ root, out, force: true })).not.toThrow();
    expect(existsSync(path.join(out, 'keep.txt'))).toBe(true);
  });

  it('says plainly when there is no docs.json or mint.json', () => {
    const root = project({ 'index.mdx': 'Hi.' });
    expect(() => importMintlify({ root, out: path.join(root, 'out') })).toThrow(/docs\.json or mint\.json/);
  });

  it('says plainly when the settings file is not valid JSON', () => {
    const root = project({ 'docs.json': '{ not json', 'index.mdx': 'Hi.' });
    expect(() => importMintlify({ root, out: path.join(root, 'out') })).toThrow(/could not be read/);
  });

  it('drops a front matter key this project does not know, and names it', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': ['---', 'title: Home', 'og:image: /card.png', '---', '', 'Body.'].join('\n'),
    });
    expect(read(out, 'docs/index.mdx')).not.toContain('og:image');
    expect(warnings(result)).toMatch(/front matter key "og:image" has no meaning here/);
  });

  it('points a redirect at a page named with its extension, and moves a placeholder section', () => {
    const { out } = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navigation: { pages: ['guide/start'] },
        redirects: [
          { source: '/old-start', destination: '/guide/start.md' },
          { source: '/agent/:page', destination: '/automations/:page' },
          { source: '/mixed/:page', destination: '/automations/fixed' },
        ],
      }),
      'guide/start.mdx': '# Start',
    });
    expect(read(out, 'redirects.txt')).toBe('/old-start /guide/start\n/agent/* /automations/*\n');
  });

  it('leaves out an attribute that holds JSX code, like an svg icon', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': '<Card title="One" icon={<svg width="1" />}>Text.</Card>',
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).not.toContain('<svg');
    expect(page).toContain('- **One**: Text.');
    expect(warnings(result)).toMatch(/holds code/);
  });

  it('reads redirects from the file a $ref points at, resolves chains, and drops missing targets', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navigation: { pages: ['index', 'new'] },
        redirects: { $ref: './redirects.json' },
      }),
      'redirects.json': JSON.stringify([
        { source: '/old', destination: '/mid' },
        { source: '/mid', destination: '/new' },
        { source: '/dead', destination: '/missing' },
      ]),
      'index.mdx': '# Home\n\nBody.',
      'new.mdx': '# New\n\nBody.',
    });
    expect(read(out, 'redirects.txt')).toBe('/old /new\n/mid /new\n');
    expect(warnings(result)).toMatch(/no page at "\/missing"/);
  });

  it('fills empty navbar labels and redirects date-prefixed routes', () => {
    const { out } = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navbar: { links: [{ label: '', href: 'https://example.com' }] },
        navigation: { pages: ['2026-07-28/guide'] },
      }),
      '2026-07-28/guide.mdx': '# Guide\n',
    });
    expect(JSON.parse(read(out, 'docs.config.json')).navbar.links).toEqual([
      { label: 'https://example.com', href: 'https://example.com' },
    ]);
    expect(read(out, 'redirects.txt')).toContain('/2026-07-28/guide /07-28/guide');
  });

  it('does not turn a card whose link is code into a broken link', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': '<Card title="API" href={href}>The reference.</Card>',
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).toContain('- **API**: The reference.');
    expect(page).not.toContain('](href)');
    expect(warnings(result)).toMatch(/card link is code, not text/);
  });

  it('leaves out import and export lines, which this project does not run', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': [
        'import { Thing } from "./thing.jsx";',
        '',
        'export const Counter = () => {',
        '  return <button>1</button>;',
        '};',
        '',
        'Body.',
      ].join('\n'),
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).not.toContain('import { Thing }');
    expect(page).not.toContain('Counter');
    expect(page).not.toContain('<button>');
    expect(page).toContain('Body.');
    expect(skipped(result)).toMatch(/does not run code in pages/);
  });

  it('reads component names with a dot, like <Tree.File>', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({ name: 'Docs', navigation: { pages: ['index'] } }),
      'index.mdx': [
        '<Tree>',
        '  <Tree.Folder name="app">',
        '    <Tree.File name="page.tsx" />',
        '  </Tree.Folder>',
        '</Tree>',
      ].join('\n'),
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).not.toContain('<Tree.File');
    expect(page).not.toContain('<Tree.Folder');
    expect(skipped(result)).toMatch(/<Tree\.File> has no equivalent/);
  });
});

describe('staying inside the project', () => {
  it('does not copy an OpenAPI spec from outside the project', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'mintlify-outside-'));
    try {
      writeFileSync(path.join(outside, 'spec.json'), '{"openapi":"3.1.0"}');
      const root = project({
        'docs.json': JSON.stringify({
          name: 'Docs',
          openapi: [path.join(outside, 'spec.json')],
        }),
        'index.mdx': '# Home\n',
      });
      const out = path.join(root, 'imported');
      const result = importMintlify({ root, out });
      expect(existsSync(path.join(out, 'openapi'))).toBe(false);
      expect(result.report.warnings.map((one) => one.message).join()).toMatch(/outside the project/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('unwraps default versions in navigation and rewrites internal links to resolved redirects', () => {
    const { out } = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navigation: {
          tabs: [
            {
              tab: 'Guide',
              versions: [
                { version: 'v2', default: true, pages: ['intro'] },
                { version: 'v1', pages: ['old'] },
              ],
            },
          ],
        },
        redirects: [
          { source: '/legacy', destination: '/mid' },
          { source: '/mid', destination: '/intro' },
        ],
      }),
      'intro.mdx': '# Intro\n\nSee [here](/legacy#top).\n',
      'old.mdx': '# Old\n',
    });
    const meta = JSON.parse(read(out, 'docs/_meta.json'));
    expect(meta.nav).toEqual([{ title: 'Guide', items: ['intro'] }]);
    const page = read(out, 'docs/intro.mdx');
    expect(page).toContain('](/intro/#top)');
    expect(page).not.toContain('](/legacy');
  });

  it('resolves $ref entries in navigation inside the project and rejects escapes', () => {
    const { out, result } = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navigation: {
          versions: [
            {
              version: 'v2',
              dropdowns: [
                {
                  dropdown: 'SDK',
                  anchors: [{ anchor: 'Python', pages: { $ref: './sdk-pages.json' } }],
                },
              ],
            },
          ],
        },
      }),
      'sdk-pages.json': JSON.stringify([{ group: 'Core', pages: ['sdk/app'] }]),
      'sdk/app.mdx': '# App\n',
    });
    const meta = JSON.parse(read(out, 'docs/_meta.json'));
    expect(meta.nav).toEqual([
      { title: 'SDK', items: [{ title: 'Python', items: [{ title: 'Core', items: ['sdk/app'] }] }] },
    ]);

    const escaped = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navigation: { pages: { $ref: '../outside.json' } },
      }),
      'index.mdx': '# Home\n',
    });
    expect(warnings(escaped.result)).toMatch(/outside the project/);
    expect(result.report.warnings).toHaveLength(0);
  });

  it('picks the first version even when it uses $ref and refuses symlinked OpenAPI or redirects outside', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'mintlify-symlink-'));
    try {
      writeFileSync(path.join(outside, 'spec.json'), '{"openapi":"3.1.0"}');
      writeFileSync(
        path.join(outside, 'redirects.json'),
        JSON.stringify([{ source: '/a', destination: '/v2' }]),
      );
      const root = project({
        'docs.json': JSON.stringify({
          name: 'Docs',
          openapi: ['linked-spec.json'],
          redirects: { $ref: './linked-redirects.json' },
          navigation: {
            versions: [{ $ref: './v2.json' }, { version: 'v1', pages: ['v1'] }],
          },
        }),
        'v2.json': JSON.stringify({ version: 'v2', pages: ['v2'] }),
        'v2.mdx': '# V2\n',
        'v1.mdx': '# V1\n',
      });
      symlinkSync(path.join(outside, 'spec.json'), path.join(root, 'linked-spec.json'));
      symlinkSync(path.join(outside, 'redirects.json'), path.join(root, 'linked-redirects.json'));
      const out = path.join(root, 'out');
      const result = importMintlify({ root, out });
      expect(JSON.parse(read(out, 'docs/_meta.json')).nav).toEqual(['v2']);
      expect(existsSync(path.join(out, 'openapi'))).toBe(false);
      expect(existsSync(path.join(out, 'redirects.txt'))).toBe(false);
      expect(result.report.warnings.map((one) => one.message).join()).toMatch(/outside the project/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('derives readable navbar labels from icon or type when label is empty', () => {
    const { out } = run({
      'docs.json': JSON.stringify({
        name: 'Docs',
        navbar: {
          links: [{ href: 'https://discord.gg/example', icon: 'discord', label: '' }],
          primary: { href: 'https://github.com/org/repo', type: 'github' },
        },
        navigation: { pages: ['index'] },
      }),
      'index.mdx': '# Home\n',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.navbar.links).toEqual([{ label: 'Discord', href: 'https://discord.gg/example' }]);
    expect(config.navbar.primary).toEqual({ label: 'GitHub', href: 'https://github.com/org/repo' });
  });
});
