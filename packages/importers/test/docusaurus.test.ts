/** A whole Docusaurus project in, an MDX.new project out. */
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
import { importDocusaurus } from '../src/docusaurus.ts';

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'docusaurus-import-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

const SAMPLE: Record<string, string> = {
  'docusaurus.config.js': [
    'const config = {',
    "  title: 'Kestrel Docs',",
    "  tagline: 'Send webhooks that arrive.',",
    "  url: 'https://docs.kestrel.example',",
    "  baseUrl: '/',",
    "  favicon: 'img/favicon.ico',",
    '  plugins: [',
    "    ['@docusaurus/plugin-client-redirects', { redirects: [{ from: '/old', to: '/guide/start' }] }],",
    '  ],',
    '};',
    '',
    'module.exports = config;',
  ].join('\n'),
  'sidebars.js': [
    'module.exports = {',
    '  tutorialSidebar: [',
    "    'intro',",
    "    { type: 'category', label: 'Guide', items: ['guide/start', 'guide/tabs'] },",
    "    { type: 'link', label: 'GitHub', href: 'https://github.com/kestrel' },",
    '  ],',
    '};',
  ].join('\n'),
  'docs/intro.md': [
    '---',
    'id: welcome',
    'title: Welcome',
    'description: Start here.',
    'sidebar_label: Home',
    'sidebar_position: 1',
    'tags: [webhooks, api]',
    '---',
    '# Welcome',
    '',
    'Read the [guide](./guide/start.md).',
  ].join('\n'),
  'docs/guide/start.md': [
    '---',
    'title: Start',
    'slug: /guide/quick-start',
    '---',
    '# Start',
    '',
    ':::note',
    'Read this first.',
    ':::',
    '',
    ':::tip[Pro tip]',
    'Use pnpm.',
    ':::',
    '',
    '![Logo](/img/logo.png)',
  ].join('\n'),
  'docs/guide/tabs.mdx': [
    "import Tabs from '@theme/Tabs';",
    "import TabItem from '@theme/TabItem';",
    '',
    '# Tabs',
    '',
    '<Tabs>',
    '<TabItem value="npm" label="npm">',
    '',
    '```bash',
    'npm install kestrel',
    '```',
    '',
    '</TabItem>',
    '<TabItem value="pnpm">',
    '',
    'pnpm add kestrel',
    '',
    '</TabItem>',
    '</Tabs>',
    '',
    '<DocCardList />',
    '',
    '<Hero something />',
    '',
    '<details>',
    '<summary>More</summary>',
    'The rest.',
    '</details>',
  ].join('\n'),
  'docs/guide/_category_.json': JSON.stringify({ label: 'Guide', position: 2 }),
  'blog/2024-post.md': '# A post\n\nHello.',
  'src/pages/index.js': 'export default function Home() { return null; }',
  'static/img/logo.png': 'PNG',
  'static/img/favicon.ico': 'ICO',
};

function read(root: string, name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

/** Every warning of an import, as one searchable text. */
function warnings(result: ReturnType<typeof importDocusaurus>): string {
  return result.report.warnings.map((entry) => entry.message).join('\n');
}

/** Everything left out of an import, as one searchable text. */
function skipped(result: ReturnType<typeof importDocusaurus>): string {
  return result.report.skipped.map((entry) => entry.message).join('\n');
}

describe('importing a Docusaurus site', () => {
  it('writes an MDX.new project from the docs, the static folder and the sidebar', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const { report, files } = importDocusaurus({ root, out });

    expect(report.pages).toBe(3);
    // Two static images; the _category_.json is navigation, not an asset.
    expect(report.assets).toBe(2);
    expect(files).toContain('docs/intro.md');
    expect(files).toContain('docs/guide/quick-start.md');
    expect(files).toContain('docs/guide/tabs.mdx');
    expect(files).toContain('docs/img/logo.png');
    expect(files).not.toContain('docs/guide/_category_.json');
    // The blog and src are Docusaurus features with no place here, and are named.
    expect(files.some((file) => file.includes('2024-post'))).toBe(false);
    expect(skipped({ report, files })).toMatch(/blog/i);
    expect(skipped({ report, files })).toMatch(/src\//);
    expect(existsSync(path.join(out, 'IMPORT-REPORT.md'))).toBe(true);
  });

  it('carries title, tagline and url over from the settings, read as text', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Kestrel Docs');
    expect(config.description).toBe('Send webhooks that arrive.');
    expect(config.url).toBe('https://docs.kestrel.example');
    expect(config.navbar.links).toEqual([{ label: 'GitHub', href: 'https://github.com/kestrel' }]);
  });

  it('turns the sidebar into a written-out sidebar in the top _meta.json', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      nav: ['intro', { title: 'Guide', items: ['guide/quick-start', 'guide/tabs'] }],
    });
  });

  it('preserves Info/Danger labels, strips backticks from H1 titles, drops JSX comments in .md, and redirects uppercase paths', () => {
    const root = project({
      'docusaurus.config.js': "module.exports = { title: 'Docs' };",
      'docs/0001-My-Doc.md': [
        '# Use `TryAdd` now',
        '',
        '{/* cspell:ignore TryAdd */}',
        '',
        ':::info',
        'Details.',
        ':::',
        '',
        ':::danger',
        'Careful.',
        ':::',
      ].join('\n'),
    });
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    const page = read(out, 'docs/0001-My-Doc.md');
    expect(page).toContain('title: Use TryAdd now');
    expect(page).not.toContain('cspell:ignore');
    expect(page).toContain('> **Info**');
    expect(page).toContain('> **Danger**');
    expect(read(out, 'redirects.txt')).toContain('/0001-My-Doc /my-doc');
  });

  it('allows a monorepo docs path inside repoRoot when explicitly given', () => {
    const outer = project({
      'docs/index.md': '# Mono\n\nHello.',
      'website/docusaurus.config.js': "module.exports = { title: 'Mono', docs: { path: '../docs' } };",
    });
    const out = path.join(outer, 'imported');
    expect(() => importDocusaurus({ root: path.join(outer, 'website'), out })).toThrow(/outside the project/);
    const { report } = importDocusaurus({ root: path.join(outer, 'website'), out, repoRoot: outer });
    expect(report.pages).toBe(1);
  });

  it('converts admonitions to callouts, with and without a title', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    const start = read(out, 'docs/guide/quick-start.md');
    expect(start).toContain('> [!NOTE]');
    expect(start).toContain('> Read this first.');
    expect(start).toContain('> [!TIP]');
    expect(start).toContain('> **Pro tip**');
    expect(start).toContain('> Use pnpm.');
  });

  it('converts Tabs and TabItem, and keeps details while unwrapping Hero', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const result = importDocusaurus({ root, out });
    const tabs = read(out, 'docs/guide/tabs.mdx');
    expect(tabs).toContain('<Tabs>');
    expect(tabs).toContain('<Tab title="npm">');
    // A tab with no label is named by its value.
    expect(tabs).toContain('<Tab title="pnpm">');
    expect(tabs).toContain('<details>');
    expect(tabs).toContain('The rest.');
    expect(tabs).not.toContain('@theme/Tabs');
    // Hero and DocCardList have no equivalent, and are named.
    expect(skipped(result)).toMatch(/<Hero>/);
    expect(skipped(result)).toMatch(/DocCardList/);
  });

  it('moves a page to its slug, and points links at the new address', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    expect(existsSync(path.join(out, 'docs/guide/quick-start.md'))).toBe(true);
    expect(existsSync(path.join(out, 'docs/guide/start.md'))).toBe(false);
    expect(read(out, 'docs/intro.md')).toContain('[guide](/guide/quick-start/)');
  });

  it('resolves an absolute Docusaurus address to the page it names', () => {
    // The page's slug is what makes it reachable at /docs/sidebar/items, not its file.
    const root = project({
      'docusaurus.config.js':
        "module.exports = { title: 'T', url: 'https://x.example', baseUrl: '/', docs: { routeBasePath: 'docs' } };",
      'docs/guides/docs/sidebar/items.mdx':
        '---\nslug: /sidebar/items\n---\n\n# Items\n\n## Collapsible categories\n',
      'docs/other.md': '# Other\n\nSee [items](/docs/sidebar/items#collapsible-categories).\n',
    });
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    expect(read(out, 'docs/other.md')).toContain('/sidebar/items/#collapsible-categories');
  });

  it('rewrites a raw HTML link without breaking its quotes', () => {
    const root = project({
      'docusaurus.config.js':
        "module.exports = { title: 'T', url: 'https://x.example', baseUrl: '/', docs: { routeBasePath: 'docs' } };",
      'docs/start.md': '# Start\n',
      'docs/other.md': '# Other\n\n<a href="/docs/start">go</a>\n',
    });
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    expect(read(out, 'docs/other.md')).toContain('href="/start/"');
  });

  it('keeps title, description and tags, and drops the rest with a note', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const result = importDocusaurus({ root, out });
    const intro = read(out, 'docs/intro.md');
    expect(intro).toContain('title: Welcome');
    expect(intro).toContain('description: Start here.');
    expect(intro).toContain('- webhooks');
    expect(intro).not.toContain('sidebar_label');
    expect(warnings(result)).toMatch(/"sidebar_label" has no meaning here/);
    expect(warnings(result)).toMatch(/"sidebar_position" has no meaning here/);
  });

  it('copies static assets and keeps the address they are served at', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    expect(existsSync(path.join(out, 'docs/img/logo.png'))).toBe(true);
    expect(read(out, 'docs/guide/quick-start.md')).toContain('![Logo](/img/logo.png)');
  });

  it('writes redirects from the client-redirects plugin, read as text', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importDocusaurus({ root, out });
    expect(read(out, 'redirects.txt')).toBe('/welcome /intro\n/old /guide/quick-start\n');
  });

  it('falls back to sidebar_position and folder order when the sidebar is built by code', () => {
    const files = {
      ...SAMPLE,
      'sidebars.js': [
        "const make = require('./sidebars.generated');",
        'module.exports = {',
        '  tutorialSidebar: make(),',
        '};',
      ].join('\n'),
      'docs/guide/start.md': ['---', 'title: Start', 'sidebar_position: 5', '---', '# Start'].join('\n'),
      'docs/guide/tabs.mdx': ['---', 'title: Tabs', 'sidebar_position: 1', '---', '# Tabs'].join('\n'),
      'docs/intro.md': ['---', 'title: Welcome', 'sidebar_position: 9', '---', '# Welcome'].join('\n'),
    };
    const root = project(files);
    const out = path.join(root, 'imported');
    const result = importDocusaurus({ root, out });
    expect(warnings(result)).toMatch(/sidebar is not a simple list/);
    // The folder comes first because _category_.json gives it position 2, against 9 for
    // the intro page; inside it, the lower sidebar_position comes first.
    expect(JSON.parse(read(out, 'docs/_meta.json')).order).toEqual(['guide', 'intro']);
    expect(JSON.parse(read(out, 'docs/guide/_meta.json'))).toEqual({
      title: 'Guide',
      order: ['tabs', 'start'],
    });
  });

  it('says which settings it could not read as text', () => {
    const root = project({
      'docusaurus.config.js': [
        "const title = 'Kestrel';",
        'module.exports = { title, url: process.env.SITE_URL };',
      ].join('\n'),
      'docs/index.md': '# Home',
    });
    const out = path.join(root, 'imported');
    const result = importDocusaurus({ root, out });
    expect(warnings(result)).toMatch(/"title" setting could not be read/);
    expect(JSON.parse(read(out, 'docs.config.json')).name).toBe('Documentation');
  });

  it('turns tabs into labeled sections when the page cannot be MDX', () => {
    const root = project({
      'docusaurus.config.js': 'module.exports = { title: "Kestrel" };',
      'docs/index.mdx': [
        '# Home',
        '',
        '<Tabs>',
        '<TabItem value="npm" label="npm">',
        'npm install',
        '</TabItem>',
        '</Tabs>',
        '',
        '<!-- unclosed',
      ].join('\n'),
    });
    const out = path.join(root, 'imported');
    const result = importDocusaurus({ root, out });
    expect(result.report.converted['tab groups']).toBe(1);
    expect(read(out, 'docs/index.md')).toContain('**npm**');
    expect(warnings(result)).toMatch(/Tabs became labeled sections/);
  });

  it('reports a draft page, and keeps it', () => {
    const root = project({
      'docusaurus.config.js': 'module.exports = { title: "Kestrel" };',
      'docs/draft.md': ['---', 'title: Draft', 'draft: true', '---', '# Draft', '', 'Not yet.'].join('\n'),
    });
    const out = path.join(root, 'imported');
    const result = importDocusaurus({ root, out });
    expect(existsSync(path.join(out, 'docs/draft.md'))).toBe(true);
    expect(warnings(result)).toMatch(/marked "draft"/);
  });

  it('refuses a folder that already has something in it, unless forced', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    mkdirSync(out);
    writeFileSync(path.join(out, 'keep.txt'), 'mine');
    expect(() => importDocusaurus({ root, out })).toThrow(/not empty/);
    expect(() => importDocusaurus({ root, out, force: true })).not.toThrow();
    expect(existsSync(path.join(out, 'keep.txt'))).toBe(true);
  });

  it('says plainly when there is no Docusaurus settings file', () => {
    const root = project({ 'docs/index.md': '# Home' });
    expect(() => importDocusaurus({ root, out: path.join(root, 'out') })).toThrow(/docusaurus\.config/);
  });
});

describe('staying inside the project', () => {
  it('refuses a docs path outside the project', () => {
    const root = project({
      'docusaurus.config.js': "module.exports = { title: 'T', docs: { path: '../outside' } };",
    });
    expect(() => importDocusaurus({ root, out: path.join(root, 'imported') })).toThrow(/outside the project/);
  });

  it('does not follow a link out of the project', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'docusaurus-outside-'));
    try {
      writeFileSync(path.join(outside, 'secret.md'), '# Secret\n');
      const root = project({
        'docusaurus.config.js': "module.exports = { title: 'T' };",
        'docs/index.md': '# Home\n',
      });
      symlinkSync(outside, path.join(root, 'docs/linked'));
      const out = path.join(root, 'imported');
      const result = importDocusaurus({ root, out });
      expect(existsSync(path.join(out, 'docs/linked'))).toBe(false);
      expect(existsSync(path.join(out, 'docs/linked/secret.md'))).toBe(false);
      expect(warnings(result)).toMatch(/outside the project/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('does not copy a static folder outside the project', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'docusaurus-static-'));
    try {
      writeFileSync(path.join(outside, 'x.png'), 'png');
      const root = project({
        'docusaurus.config.js': `module.exports = { title: 'T', staticDirectories: [${JSON.stringify(outside)}] };`,
        'docs/index.md': '# Home\n',
      });
      const out = path.join(root, 'imported');
      const result = importDocusaurus({ root, out });
      expect(existsSync(path.join(out, 'docs/x.png'))).toBe(false);
      expect(warnings(result)).toMatch(/outside the project/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('expands autogenerated sidebars, category-object shorthand, and emits id redirects', () => {
    const autoRoot = project({
      'docusaurus.config.js': "module.exports = { title: 'Docs' };",
      'sidebars.js': "module.exports = { main: [{ type: 'autogenerated', dirName: '.' }] };",
      'docs/index.md': '# Home\n',
      'docs/guides/_category_.json': JSON.stringify({ label: 'User Guides', position: 1 }),
      'docs/guides/index.md': '# Guides Overview\n',
      'docs/guides/setup.md': '---\nid: quick-setup\nsidebar_position: 2\n---\n# Setup\n',
      'docs/guides/install.md': '---\nsidebar_position: 1\n---\n# Install\n',
    });
    const autoOut = path.join(autoRoot, 'imported');
    importDocusaurus({ root: autoRoot, out: autoOut });
    const autoMeta = JSON.parse(read(autoOut, 'docs/_meta.json'));
    expect(autoMeta.nav).toEqual([
      {
        title: 'User Guides',
        items: [{ title: 'User Guides', page: 'guides/index' }, 'guides/install', 'guides/setup'],
      },
      'index',
    ]);
    expect(read(autoOut, 'redirects.txt')).toContain('/guides/quick-setup /guides/setup');

    const shortRoot = project({
      'docusaurus.config.js': "module.exports = { title: 'Docs' };",
      'sidebars.js': "module.exports = { docs: { Introduction: ['intro'] } };",
      'docs/intro.md': '# Intro\n',
    });
    const shortOut = path.join(shortRoot, 'imported');
    importDocusaurus({ root: shortRoot, out: shortOut });
    const shortMeta = JSON.parse(read(shortOut, 'docs/_meta.json'));
    expect(shortMeta.nav).toEqual([{ title: 'Introduction', items: ['intro'] }]);
  });

  it('refuses a symlinked docs folder outside the project and cleans .md JSX comments safely', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'docusaurus-symlink-docs-'));
    try {
      writeFileSync(path.join(outside, 'secret.md'), '# Secret\n');
      const root = project({ 'docusaurus.config.js': "module.exports = { title: 'T' };" });
      symlinkSync(outside, path.join(root, 'docs'));
      expect(() => importDocusaurus({ root, out: path.join(root, 'out') })).toThrow(/outside the project/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }

    const mdRoot = project({
      'docusaurus.config.js': "module.exports = { title: 'T' };",
      'docs/comments.md': [
        '# Comments',
        '',
        'Keep `{/* literal */}` inline.',
        '',
        '{/* multi',
        'line comment */}',
        '',
        'After.',
      ].join('\n'),
    });
    const mdOut = path.join(mdRoot, 'out');
    importDocusaurus({ root: mdRoot, out: mdOut });
    const page = read(mdOut, 'docs/comments.md');
    expect(page).toContain('`{/* literal */}`');
    expect(page).not.toContain('line comment');
    expect(page).toContain('After.');
  });
});
