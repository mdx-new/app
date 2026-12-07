/** A whole MkDocs project in, an MDX.new project out. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importMkdocs } from '../src/mkdocs.ts';

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'mkdocs-import-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

const SAMPLE = {
  'mkdocs.yml': [
    'site_name: Kestrel Docs',
    'site_description: Send webhooks that arrive.',
    'site_url: https://docs.kestrel.example/guide/',
    'copyright: Kestrel is a fictional company.',
    'repo_url: https://github.com/kestrel/docs',
    'edit_uri: edit/main/docs/',
    'nav:',
    '  - Home: index.md',
    '  - Guide:',
    '      - Getting started: guide/start.md',
    '      - Advanced: guide/advanced.md',
    '  - Blog: https://blog.kestrel.example',
    'theme:',
    '  name: material',
    '  logo: assets/logo.svg',
    '  favicon: assets/icon.svg',
    'markdown_extensions:',
    '  - admonition',
    '  - pymdownx.tabbed',
    'plugins:',
    '  - search',
    '  - redirects:',
    '      redirect_maps:',
    '        old.md: guide/start.md',
  ].join('\n'),
  'docs/index.md': '# Welcome\n\nStart here.',
  'docs/guide/start.md': [
    '# Start',
    '',
    '!!! tip "Quick"',
    '    Install it first.',
    '',
    '=== "npm"',
    '    npm install kestrel',
    '',
    '=== "pnpm"',
    '    pnpm add kestrel',
  ].join('\n'),
  'docs/guide/advanced.md': 'Advanced text.',
  'docs/assets/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  'docs/assets/icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
};

function read(root: string, name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

describe('importing a MkDocs project', () => {
  it('writes an MDX.new project beside the settings, pages and assets', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const { report, files } = importMkdocs({ root, out });

    expect(report.pages).toBe(3);
    expect(report.assets).toBe(2);
    expect(files).toContain('docs/index.md');
    expect(files).toContain('docs/guide/start.mdx');
    expect(files).toContain('docs/assets/logo.svg');
    expect(files).toContain('IMPORT-REPORT.md');
    expect(existsSync(path.join(out, 'IMPORT-REPORT.md'))).toBe(true);
  });

  it('carries the mkdocs.yml settings over', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Kestrel Docs');
    expect(config.description).toBe('Send webhooks that arrive.');
    expect(config.url).toBe('https://docs.kestrel.example');
    expect(config.basePath).toBe('/guide');
    expect(config.footer).toEqual({ text: 'Kestrel is a fictional company.' });
    expect(config.navbar).toEqual({ links: [{ label: 'Blog', href: 'https://blog.kestrel.example' }] });
    expect(config.editUrl).toBe('https://github.com/kestrel/docs/edit/main/docs/{path}');
    expect(config.logo).toEqual({ light: 'docs/assets/logo.svg' });
    expect(config.favicon).toBe('docs/assets/icon.svg');
  });

  it('turns the navigation into _meta.json, with the section title', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    expect(JSON.parse(read(out, 'docs/_meta.json')).order).toEqual(['guide']);
    expect(JSON.parse(read(out, 'docs/guide/_meta.json'))).toEqual({
      title: 'Guide',
      order: ['start', 'advanced'],
    });
  });

  it('converts the pages, takes the title from the first heading, and drops that heading', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    const start = read(out, 'docs/guide/start.mdx');
    expect(start).toContain('title: Getting started');
    expect(start).not.toMatch(/^# Start$/m);
    expect(start).toContain('> [!TIP]');
    expect(start).toContain('<Tabs>');
    expect(start).toContain('<Tab title="npm">');
    // The home page's title comes from its heading, because the nav calls it "Home".
    const home = read(out, 'docs/index.md');
    expect(home).toContain('title: Home');
    expect(home).not.toContain('# Welcome');
  });

  it('writes redirects for the redirects plugin and the old .html addresses', () => {
    const root = project({ ...SAMPLE, 'mkdocs.yml': `${SAMPLE['mkdocs.yml']}\nuse_directory_urls: false\n` });
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    const redirects = read(out, 'redirects.txt');
    expect(redirects).toContain('/guide/start.html /guide/start/');
    expect(redirects).toContain('/old /guide/start');
  });

  it('refuses a folder that already has something in it, unless forced', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    mkdirSync(out);
    writeFileSync(path.join(out, 'keep.txt'), 'mine');
    expect(() => importMkdocs({ root, out })).toThrow(/not empty/);
    expect(() => importMkdocs({ root, out, force: true })).not.toThrow();
    expect(existsSync(path.join(out, 'keep.txt'))).toBe(true);
  });

  it('says plainly when there is no mkdocs.yml', () => {
    const root = project({ 'docs/index.md': 'Hi.' });
    expect(() => importMkdocs({ root, out: path.join(root, 'out') })).toThrow(/mkdocs\.yml/);
  });
});
