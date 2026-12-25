/** A whole Nextra project in, an MDX.new project out. */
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
import { importNextra } from '../src/nextra.ts';

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'nextra-import-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

const SAMPLE: Record<string, string> = {
  'next.config.js': [
    'module.exports = {',
    "  basePath: '/docs',",
    '  async redirects() {',
    '    return [',
    "      { source: '/old', destination: '/docs/guide/start', permanent: true },",
    '    ];',
    '  },',
    '};',
  ].join('\n'),
  'theme.config.jsx': [
    'export default {',
    '  logo: <span>Kestrel Docs</span>,',
    '  footer: { content: <p>© 2026 Kestrel</p> },',
    "  project: { link: 'https://github.com/kestrel' },",
    '};',
  ].join('\n'),
  'public/logo.svg': '<svg></svg>',
  'pages/_meta.json': JSON.stringify(
    {
      index: 'Home',
      guide: 'Guide',
      api: { title: 'API', type: 'page' },
      contact: { title: 'Contact', href: 'https://kestrel.example' },
    },
    null,
    2,
  ),
  'pages/index.mdx': [
    '---',
    'title: Welcome',
    'description: Send webhooks that arrive.',
    'date: 2026-01-01',
    'theme:',
    '  typesetting: article',
    '---',
    "import { Callout, Tabs } from 'nextra/components'",
    '',
    '# Welcome',
    '',
    '<Callout type="warning" title="Careful">',
    'Slow down.',
    '</Callout>',
    '',
    "<Tabs items={['npm', 'pnpm']}>",
    '  <Tabs.Tab>',
    '    ```bash',
    '    npm install kestrel',
    '    ```',
    '  </Tabs.Tab>',
    '  <Tabs.Tab>',
    '    ```bash',
    '    pnpm add kestrel',
    '    ```',
    '  </Tabs.Tab>',
    '</Tabs>',
    '',
    '<Steps>',
    '### First',
    'Do the first thing.',
    '',
    '### Second',
    'Do the second thing.',
    '</Steps>',
    '',
    '<Unknown>Keep me.</Unknown>',
  ].join('\n'),
  'pages/guide/_meta.json': JSON.stringify({ start: 'Start' }, null, 2),
  'pages/guide/start.mdx': [
    '# Start',
    '',
    '<Cards>',
    '  <Card title="Quickstart" href="/docs/guide/start">',
    '    Five minutes.',
    '  </Card>',
    '</Cards>',
    '',
    '<FileTree>',
    '- docs/',
    '  - index.mdx',
    '</FileTree>',
    '',
    'See [the API](/docs/api) and [home](../index.mdx).',
  ].join('\n'),
  'pages/guide/image.png': 'PNG',
  'pages/api.mdx': '# API\n\nBack to [start](guide/start.mdx).',
};

function read(root: string, name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

function run(files: Record<string, string>) {
  const root = project(files);
  const out = path.join(root, 'imported');
  const result = importNextra({ root, out });
  return { root, out, result };
}

function warnings(result: ReturnType<typeof importNextra>): string {
  return result.report.warnings.map((entry) => entry.message).join('\n');
}

function skipped(result: ReturnType<typeof importNextra>): string {
  return result.report.skipped.map((entry) => entry.message).join('\n');
}

describe('importing a Nextra project', () => {
  it('writes an MDX.new project from the pages, assets and public folder', () => {
    const { out, result } = run(SAMPLE);
    expect(result.report.pages).toBe(3);
    expect(result.report.assets).toBe(2);
    expect(result.files).toContain('docs/index.mdx');
    expect(result.files).toContain('docs/guide/start.mdx');
    expect(result.files).toContain('docs/api.mdx');
    expect(result.files).toContain('docs/guide/image.png');
    expect(result.files).toContain('docs/logo.svg');
    expect(existsSync(path.join(out, 'IMPORT-REPORT.md'))).toBe(true);
  });

  it('turns _meta files into _meta.json, with titles, order and labels', () => {
    const { out } = run(SAMPLE);
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      order: ['index', 'guide', 'api'],
      labels: { index: 'Home', api: 'API' },
    });
    expect(JSON.parse(read(out, 'docs/guide/_meta.json'))).toEqual({
      title: 'Guide',
      order: ['start'],
      labels: { start: 'Start' },
    });
    // An entry with only a link is not a page: it becomes a navbar link instead.
    expect(JSON.parse(read(out, 'docs.config.json')).navbar.links).toContainEqual({
      label: 'Contact',
      href: 'https://kestrel.example',
    });
  });

  it('converts callouts, tabs, steps and unknown components', () => {
    const { out, result } = run(SAMPLE);
    const page = read(out, 'docs/index.mdx');
    expect(page).toContain('> [!WARNING]');
    expect(page).toContain('> **Careful**');
    expect(page).toContain('> Slow down.');
    expect(page).toContain('<Tabs>');
    expect(page).toContain('<Tab title="npm">');
    expect(page).toContain('<Tab title="pnpm">');
    expect(page).toContain('<Steps>');
    expect(page).toContain('<Step title="First">');
    expect(page).toContain('Do the second thing.');
    // An unknown component is reported, and its content is kept.
    expect(page).toContain('Keep me.');
    expect(page).not.toContain('<Unknown>');
    expect(skipped(result)).toMatch(/<Unknown>/);
  });

  it('keeps the front matter this project understands and names the rest', () => {
    const { out, result } = run(SAMPLE);
    const page = read(out, 'docs/index.mdx');
    expect(page).toContain('title: Welcome');
    expect(page).toContain('description: Send webhooks that arrive.');
    expect(page).not.toContain('typesetting');
    expect(page).not.toMatch(/^date:/m);
    expect(warnings(result)).toMatch(/front matter key "date"/);
    expect(warnings(result)).toMatch(/front matter key "theme"/);
  });

  it('rewrites links, from a page file, an address and a base path', () => {
    const { out } = run(SAMPLE);
    expect(read(out, 'docs/api.mdx')).toContain('[start](/guide/start/)');
    const start = read(out, 'docs/guide/start.mdx');
    expect(start).toContain('href="/guide/start/"');
    expect(start).toContain('[the API](/api/)');
    expect(start).toContain('[home](/)');
    expect(start).toContain('<Cards>');
    expect(start).toContain('<FileTree>');
  });

  it('carries the settings it can read, and never runs the files', () => {
    const { out, result } = run(SAMPLE);
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Kestrel Docs');
    expect(config.description).toBe('Send webhooks that arrive.');
    expect(config.basePath).toBe('/docs');
    expect(config.footer).toEqual({ text: '© 2026 Kestrel' });
    expect(config.navbar.links).toEqual([{ label: 'Contact', href: 'https://kestrel.example' }]);
    // theme.config.jsx and next.config.js are JavaScript: nothing is run, and what was not
    // read is named.
    expect(skipped(result)).toMatch(/project link/);
  });

  it('writes redirects from next.config.js, pointed at the new routes', () => {
    const { out } = run(SAMPLE);
    expect(read(out, 'redirects.txt')).toBe('/old /guide/start\n');
  });

  it('reads _meta.js as a literal, without running it', () => {
    const { out } = run({
      'pages/_meta.js': [
        'export default {',
        "  index: 'Home',",
        "  guide: { title: 'Guide', type: 'dir' },",
        '};',
      ].join('\n'),
      'pages/index.mdx': '# Home\n\nHello.',
      'pages/guide/start.mdx': '# Start\n\nGo.',
    });
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      order: ['index', 'guide'],
      labels: { index: 'Home' },
    });
    expect(JSON.parse(read(out, 'docs/guide/_meta.json'))).toEqual({ title: 'Guide' });
  });

  it('imports an app router project, turning page files into folder index pages', () => {
    const { out, result } = run({
      'app/layout.tsx': 'export default function Layout() {}',
      'app/page.mdx': '# Home\n\nHello.',
      'app/about/page.mdx': '# About\n\nAbout us.',
      'app/blog/[slug]/page.mdx': '# Post',
    });
    expect(existsSync(path.join(out, 'docs/index.mdx'))).toBe(true);
    expect(existsSync(path.join(out, 'docs/about/index.mdx'))).toBe(true);
    expect(warnings(result)).toMatch(/dynamic route/);
  });

  it('finds the pages in src/content, not the app router beside it', () => {
    const { out, result } = run({
      'src/content/index.mdx': '# Home\n\nHello.',
      'src/content/guide/start.mdx': '# Start\n\nGo.',
      'src/app/layout.jsx': 'export default function Layout() {}',
      'src/app/page.jsx': 'export default function Page() {}',
    });
    expect(result.report.pages).toBe(2);
    expect(existsSync(path.join(out, 'docs/index.mdx'))).toBe(true);
    expect(existsSync(path.join(out, 'docs/guide/start.mdx'))).toBe(true);
    // The app router is named, but not imported.
    expect(warnings(result)).toMatch(/more than one pages folder/);
  });

  it('removes a multi-line export whole, so its body is not left behind', () => {
    const { out, result } = run({
      'pages/index.mdx': [
        '# Demo',
        '',
        'export async function Demo() {',
        '  const mdx = `',
        '    <Callout>',
        '      Inside a template.',
        '    </Callout>`',
        '  return mdx',
        '}',
        '',
        '<Demo />',
        '',
        'After the demo.',
      ].join('\n'),
    });
    const page = read(out, 'docs/index.mdx');
    expect(page).not.toContain('Inside a template.');
    expect(page).not.toContain('const mdx');
    expect(page).toContain('After the demo.');
    expect(warnings(result)).toMatch(/export was removed/);
    expect(warnings(result)).not.toMatch(/never closed/);
  });

  it('refuses a folder that already has something in it, unless forced', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    mkdirSync(out);
    writeFileSync(path.join(out, 'keep.txt'), 'mine');
    expect(() => importNextra({ root, out })).toThrow(/not empty/);
    expect(() => importNextra({ root, out, force: true })).not.toThrow();
    expect(existsSync(path.join(out, 'keep.txt'))).toBe(true);
  });

  it('says plainly when there is no Nextra content', () => {
    const root = project({ 'notes.txt': 'Nothing here.' });
    expect(() => importNextra({ root, out: path.join(root, 'out') })).toThrow(/pages folder/);
  });

  it('keeps card attributes after JSX icon props, reads imported redirects.json, enables latex, copies assets, and prefers H1 titles', () => {
    const { out } = run({
      'next.config.js': [
        "const redirections = require('./redirects.json');",
        'module.exports = {',
        '  latex: true,',
        '  async redirects() { return redirections; },',
        '};',
      ].join('\n'),
      'redirects.json': JSON.stringify([
        { source: '/old', destination: '/guide/Setup' },
        { source: '/gone', destination: '/nowhere' },
      ]),
      'assets/diagram.png': 'PNG',
      'pages/_meta.json': JSON.stringify({ guide: 'Guide' }),
      'pages/guide/_meta.json': JSON.stringify({ Setup: 'Short Label' }),
      'pages/guide/Setup.mdx': [
        '# Full Page Heading',
        '',
        '![Diagram](../../assets/diagram.png)',
        '',
        '<Cards>',
        '  <Card icon={<DemoIcon />} title="Install" href="./Setup" />',
        '</Cards>',
      ].join('\n'),
    });
    const page = read(out, 'docs/guide/Setup.mdx');
    expect(page).toContain('title: Full Page Heading');
    expect(page).toContain('title="Install"');
    expect(page).not.toContain('DemoIcon');
    expect(page).not.toContain('} title=');
    expect(page).toContain('![Diagram](/assets/diagram.png)');
    expect(existsSync(path.join(out, 'docs/assets/diagram.png'))).toBe(true);
    expect(JSON.parse(read(out, 'docs.config.json')).math).toBe(true);
    const redirects = read(out, 'redirects.txt');
    expect(redirects).toContain('/old /guide/setup');
    expect(redirects).toContain('/guide/Setup /guide/setup');
    expect(redirects).not.toContain('/gone');
  });

  it('cleans escaped braces and inline formatting from H1 titles', () => {
    const { out } = run({
      'pages/core.mdx': '# Safe\\{Core\\} `setup`\n\nBody.\n',
    });
    expect(read(out, 'docs/core.mdx')).toContain('title: Safe{Core} setup');
  });

  it('refuses a symlinked redirects.json pointing outside the project', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'nextra-symlink-'));
    try {
      writeFileSync(
        path.join(outside, 'redirects.json'),
        JSON.stringify([{ source: '/secret', destination: '/core' }]),
      );
      const root = project({
        'next.config.js': [
          "const $redirects = require('./redirects.json');",
          'module.exports = { async redirects() { return $redirects; } };',
        ].join('\n'),
        'pages/core.mdx': '# Core\n',
      });
      symlinkSync(path.join(outside, 'redirects.json'), path.join(root, 'redirects.json'));
      const out = path.join(root, 'out');
      importNextra({ root, out });
      expect(existsSync(path.join(out, 'redirects.txt'))).toBe(false);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('collects navbar links only from the root _meta.json and deduplicates by href', () => {
    const { out } = run({
      'pages/_meta.json': JSON.stringify({
        docs: { title: 'Docs', type: 'page', href: 'https://example.com' },
        dup: { title: 'Docs Again', type: 'page', href: 'https://example.com' },
      }),
      'pages/guide/_meta.json': JSON.stringify({
        back: { title: '← Go Back', type: 'page', href: '/' },
      }),
      'pages/guide/intro.mdx': '# Intro\n',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.navbar.links).toEqual([{ label: 'Docs', href: 'https://example.com' }]);
  });
});
