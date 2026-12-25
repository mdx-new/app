/** A whole MkDocs project in, an MDX.new project out. */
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

  it('turns the navigation into a written-out sidebar in the top _meta.json', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      nav: [
        { title: 'Home', page: 'index' },
        {
          title: 'Guide',
          items: [
            { title: 'Getting started', page: 'guide/start' },
            { title: 'Advanced', page: 'guide/advanced' },
          ],
        },
      ],
    });
  });

  it('keeps the first heading as the page title and puts the nav label in the sidebar', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    const start = read(out, 'docs/guide/start.mdx');
    expect(start).toContain('title: Start');
    expect(start).not.toMatch(/^# Start$/m);
    expect(start).toContain('<Callout type="tip" title="Quick">');
    expect(start).toContain('<Tabs>');
    expect(start).toContain('<Tab title="npm">');
    const home = read(out, 'docs/index.md');
    expect(home).toContain('title: Welcome');
    expect(home).not.toContain('# Welcome');
  });

  it('turns math on, resolves INHERIT, and redirects uppercase paths', () => {
    const { out } = run({
      'base.yml': 'site_name: Base\nmarkdown_extensions:\n  - pymdownx.arithmatex\n',
      'mkdocs.yml': 'INHERIT: base.yml\nsite_name: Child\n',
      'docs/CONTRIBUTING.md': '# Contributing\n\nFormula $x^2$.',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Child');
    expect(config.math).toBe(true);
    expect(read(out, 'redirects.txt')).toContain('/CONTRIBUTING /contributing');
  });

  it('expands literate-nav SUMMARY.md folders and snippet base_path safely', () => {
    const root = project({
      'mkdocs.yml': [
        'site_name: Lit',
        'plugins:',
        '  - literate-nav:',
        '      nav_file: SUMMARY.md',
        'markdown_extensions:',
        '  - pymdownx.snippets:',
        '      base_path: [includes]',
        'nav:',
        '  - Guide: guide/',
      ].join('\n'),
      'includes/shared.md': 'Shared snippet.',
      'outside.txt': 'nope',
      'docs/guide/SUMMARY.md': '- [Intro](intro.md)\n',
      'docs/guide/intro.md': '# Intro\n\n--8<-- "shared.md"\n',
    });
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    expect(read(out, 'docs/guide/intro.md')).toContain('Shared snippet.');
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      nav: [{ title: 'Guide', items: [{ title: 'Intro', page: 'guide/intro' }] }],
    });
  });

  it('refuses snippets that escape the project root', () => {
    const outer = mkdtempSync(path.join(tmpdir(), 'mkdocs-outer-'));
    made.push(outer);
    writeFileSync(path.join(outer, 'secret.md'), 'top-secret');
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\nmarkdown_extensions:\n  - pymdownx.snippets\n',
      'docs/index.md': `--8<-- "${path.join(outer, 'secret.md')}"\n`,
    });
    expect(read(out, 'docs/index.md')).not.toContain('top-secret');
    expect(result.report.skipped.map((entry) => entry.message).join('\n')).toContain('not found');
  });

  it('strips heading attribute lists from titles and keeps custom anchors in the body', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\nmarkdown_extensions:\n  - attr_list\n',
      'docs/page.md': '# Overview { #overview }\n\n## Details { #custom-id }\n',
    });
    const page = read(out, 'docs/page.md');
    expect(page).toContain('title: Overview');
    expect(page).not.toContain('{ #overview }');
    expect(page).toContain('## Details {#custom-id}');
  });

  it('writes redirects for the redirects plugin and the old .html addresses', () => {
    const root = project({ ...SAMPLE, 'mkdocs.yml': `${SAMPLE['mkdocs.yml']}\nuse_directory_urls: false\n` });
    const out = path.join(root, 'imported');
    importMkdocs({ root, out });
    const redirects = read(out, 'redirects.txt');
    expect(redirects).toContain('/guide/start.html /guide/start\n');
    expect(redirects).toContain('/old /guide/start\n');
  });

  it('points a redirect at the address a page is served at, anchor kept', () => {
    const { out } = run({
      'mkdocs.yml': [
        'site_name: Docs',
        'plugins:',
        '  - redirects:',
        '      redirect_maps:',
        '        old.md: guide/index.md',
        '        older.md: guide/start.md#setup',
      ].join('\n'),
      'docs/guide/index.md': 'Guide.',
      'docs/guide/start.md': '# Start\n\n## Setup',
    });
    const redirects = read(out, 'redirects.txt');
    expect(redirects).toContain('/old /guide\n');
    expect(redirects).toContain('/older /guide/start#setup');
  });

  it('drops a known front matter key whose value this project cannot read', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': ['---', 'search:', '  exclude: true', 'tags: [a]', '---', '# Page'].join('\n'),
    });
    const page = read(out, 'docs/page.md');
    expect(page).not.toContain('search:');
    expect(page).toContain('tags:');
    expect(warnings(result)).toMatch(
      /front matter key "search" has a value this project does not understand/,
    );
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

/** Imports a fixture project, and hands back where it went and what was said. */
function run(files: Record<string, string>) {
  const root = project(files);
  const out = path.join(root, 'imported');
  const result = importMkdocs({ root, out });
  return { root, out, result };
}

/** Every warning of an import, as one searchable text. */
function warnings(result: ReturnType<typeof importMkdocs>): string {
  return result.report.warnings.map((entry) => entry.message).join('\n');
}

describe('defects found in review', () => {
  it('does not take a --- inside a code block for the end of the front matter', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': [
        '---',
        '',
        'Some text.',
        '',
        '```',
        '---',
        '```',
        '',
        '!!! note',
        '    Body text.',
      ].join('\n'),
    });
    const page = read(out, 'docs/page.md');
    expect(page).toContain('Some text.');
    expect(page).toContain('Body text.');
    expect(page).not.toMatch(/^---\n\{\}\n---/m);
  });

  it('survives an empty markdown_extensions or plugins entry', () => {
    const { result } = run({
      'mkdocs.yml': ['site_name: Docs', 'markdown_extensions:', '  -', 'plugins:', '  -'].join('\n'),
      'docs/index.md': 'Hi.',
    });
    expect(result.report.pages).toBe(1);
  });

  it('keeps malformed front matter, warns, and imports the page', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': ['---', 'title: foo: bar', '---', '', '# Heading', '', 'Body.'].join('\n'),
    });
    const page = read(out, 'docs/page.md');
    expect(page).toContain('title: foo: bar');
    expect(page).toContain('# Heading');
    expect(warnings(result)).toMatch(/front matter could not be read/i);
  });

  it('warns and skips a site_url that is not a full URL', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\nsite_url: docs.example.com\n',
      'docs/index.md': 'Hi.',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.url).toBeUndefined();
    expect(warnings(result)).toMatch(/site_url/);
  });

  it('warns instead of crashing on a redirect with no target', () => {
    const { out, result } = run({
      'mkdocs.yml': [
        'site_name: Docs',
        'plugins:',
        '  - redirects:',
        '      redirect_maps:',
        '        old.md: null',
        '        gone.md: new.md',
      ].join('\n'),
      'docs/index.md': 'Hi.',
    });
    const redirects = read(out, 'redirects.txt');
    expect(redirects).toContain('/gone /new');
    expect(redirects).not.toContain('null');
    expect(warnings(result)).toMatch(/redirect from "old\.md"/);
  });

  it('does not add a second front matter when the first ends with ...', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': ['---', 'description: Kept.', '...', '', '# Heading', '', 'Body.'].join('\n'),
    });
    const page = read(out, 'docs/page.md');
    expect(page.match(/^---$/gm)).toHaveLength(2);
    expect(page).toContain('description: Kept.');
    expect(page).toContain('title: Heading');
  });

  it('keeps front matter that is a list or a scalar and reports it', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/list.md': ['---', '- one', '- two', '---', '', 'Body.'].join('\n'),
      'docs/scalar.md': ['---', 'just a sentence', '---', '', 'Body.'].join('\n'),
    });
    expect(read(out, 'docs/list.md')).toContain('- one');
    expect(read(out, 'docs/list.md')).toContain('- two');
    expect(read(out, 'docs/scalar.md')).toContain('just a sentence');
    expect(warnings(result)).toMatch(/not a key\/value mapping/);
  });

  it('does not end front matter at an indented --- inside a block scalar', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': [
        '---',
        'description: |',
        '  First line.',
        '  ---',
        '  Last line.',
        '---',
        '',
        '# Heading',
        '',
        'Body.',
      ].join('\n'),
    });
    const page = read(out, 'docs/page.md');
    expect(page).toContain('First line.');
    expect(page).toContain('Last line.');
    expect(page.match(/^---$/gm)).toHaveLength(2);
  });

  it('looks for the first heading after the front matter', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': [
        '---',
        '# a YAML comment',
        'description: Hi.',
        'title: Existing',
        '---',
        '',
        '# Real heading',
        '',
        'Body.',
      ].join('\n'),
    });
    const page = read(out, 'docs/page.md');
    expect(page).toContain('# a YAML comment');
    expect(page).toContain('title: Existing');
    expect(page).not.toContain('# Real heading');
  });

  it('sends index pages to their folder when use_directory_urls is false', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\nuse_directory_urls: false\n',
      'docs/index.md': 'Home.',
      'docs/guide/index.md': 'Guide.',
      'docs/guide/start.md': 'Start.',
    });
    const redirects = read(out, 'redirects.txt').trimEnd().split('\n');
    expect(redirects).toContain('/index.html /');
    expect(redirects).toContain('/guide/index.html /guide');
    expect(redirects).toContain('/guide/start.html /guide/start');
    expect(redirects).not.toContain('/guide/index.html /');
    expect(redirects).not.toContain('/index.html /index/');
  });

  it('prefers an explicit front-matter title to the heading, and says when they differ', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': ['---', 'title: From front matter', '---', '', '# From heading', '', 'Body.'].join(
        '\n',
      ),
    });
    const page = read(out, 'docs/page.md');
    expect(page).toContain('title: From front matter');
    expect(page).not.toContain('# From heading');
    expect(warnings(result)).toMatch(/heading "From heading" was dropped/);
  });

  it('counts a tab group once when the page falls back from MDX to Markdown', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/page.md': ['=== "npm"', '    npm install', '', '<!-- unclosed'].join('\n'),
    });
    expect(result.report.converted['tab groups']).toBe(1);
    expect(read(out, 'docs/page.md')).toContain('**npm**');
    expect(warnings(result)).toMatch(/plain Markdown or HTML/);
  });

  it('copies hidden files and follows symlinks', () => {
    const root = project({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/index.md': 'Hi.',
      'docs/real.txt': 'real',
      'docs/.hidden.txt': 'hidden',
    });
    symlinkSync(path.join(root, 'docs/real.txt'), path.join(root, 'docs/link.txt'));
    const out = path.join(root, 'imported');
    const { files } = importMkdocs({ root, out });
    expect(files).toContain('docs/.hidden.txt');
    expect(files).toContain('docs/link.txt');
    expect(read(out, 'docs/link.txt')).toBe('real');
  });

  it('keeps external CSS/JS addresses and prefixes only local files', () => {
    const { out, result } = run({
      'mkdocs.yml': [
        'site_name: Docs',
        'extra_css:',
        '  - https://cdn.example/x.css',
        '  - styles/local.css',
        'extra_javascript:',
        '  - https://cdn.example/x.js',
        '  - js/local.js',
        '  - js/missing.js',
      ].join('\n'),
      'docs/index.md': 'Hi.',
      'docs/styles/local.css': 'body {}',
      'docs/js/local.js': 'x();',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.css).toEqual(['https://cdn.example/x.css', 'docs/styles/local.css']);
    expect(config.js).toEqual(['https://cdn.example/x.js', 'docs/js/local.js', 'docs/js/missing.js']);
    expect(warnings(result)).toMatch(/js\/missing\.js/);
  });

  it('reports an output name that a page and a copied file both want', () => {
    const { out, result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/a.md': ['=== "one"', '    text'].join('\n'),
      'docs/a.mdx': 'the copied file',
    });
    const page = read(out, 'docs/a.mdx');
    expect(page).toContain('<Tabs>');
    expect(page).not.toContain('the copied file');
    expect(warnings(result)).toMatch(/already written from/);
  });

  it('reports two pages that would become the same .mdx file', () => {
    const { result } = run({
      'mkdocs.yml': 'site_name: Docs\n',
      'docs/b.md': ['=== "one"', '    first'].join('\n'),
      'docs/b.markdown': ['=== "two"', '    second'].join('\n'),
    });
    expect(result.files.filter((file) => file === 'docs/b.mdx')).toHaveLength(1);
    expect(warnings(result)).toMatch(/already written from "b\.markdown"/);
  });

  it('warns when the navigation names one page twice', () => {
    const { out, result } = run({
      'mkdocs.yml': ['site_name: Docs', 'nav:', '  - First: a.md', '  - Second: a.md'].join('\n'),
      'docs/a.md': 'Body.',
    });
    expect(warnings(result)).toMatch(/more than once, as "First" and "Second"/);
    expect(read(out, 'docs/a.md')).toContain('title: Second');
  });

  it('reports a theme given as a string, a nav map, and a nav entry that is a number', () => {
    const theme = run({
      'mkdocs.yml': 'site_name: Docs\ntheme: readthedocs\n',
      'docs/index.md': 'Hi.',
    });
    expect(warnings(theme.result)).toMatch(/theme "readthedocs" was not Material/);

    const navMap = run({
      'mkdocs.yml': ['site_name: Docs', 'nav:', '  Home: index.md'].join('\n'),
      'docs/index.md': 'Hi.',
    });
    expect(warnings(navMap.result)).toMatch(/navigation is not a list/);

    const navNumber = run({
      'mkdocs.yml': ['site_name: Docs', 'nav:', '  - 42'].join('\n'),
      'docs/index.md': 'Hi.',
    });
    expect(warnings(navNumber.result)).toMatch(/navigation entry 42/);
  });

  it('strips bare meta headers, respects dedent_subsections, unicode slugs, and repoRoot includes', () => {
    const base = mkdtempSync(path.join(tmpdir(), 'mkdocs-reporoot-'));
    try {
      const site = path.join(base, 'site');
      const out = path.join(base, 'out');
      mkdirSync(path.join(site, 'docs'), { recursive: true });
      mkdirSync(path.join(base, 'shared'), { recursive: true });
      writeFileSync(
        path.join(base, 'shared/code.py'),
        ['# --8<-- [start:part]', '    print(1)', '# --8<-- [end:part]'].join('\n'),
      );
      writeFileSync(
        path.join(site, 'mkdocs.yml'),
        [
          'site_name: Docs',
          'markdown_extensions:',
          '  - meta',
          '  - toc:',
          '      slugify: !!python/name:pymdownx.slugs.uslugify',
          '  - pymdownx.snippets',
          '  - markdown_include_variants',
        ].join('\n'),
      );
      writeFileSync(
        path.join(site, 'docs/index.md'),
        [
          'title: Custom Meta Title',
          'author: Example Writer',
          '',
          'Body text.',
          '',
          '## 中文 标题',
          '',
          '## 中文 标题',
          '',
          '{* ../../shared/code.py *}',
          '',
          '```py',
          '--8<-- "../../shared/code.py:part"',
          '```',
        ].join('\n'),
      );
      importMkdocs({ root: site, repoRoot: base, out });
      const page = read(out, 'docs/index.md');
      expect(page).toContain('title: Custom Meta Title');
      expect(page).not.toContain('Example Writer');
      expect(page).toContain('Body text.');
      expect(page).toContain('## 中文 标题\n\n## 中文 标题 {#中文-标题_1}');
      expect(page).toContain('    print(1)');
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('refuses symlinked INHERIT and docs_dir pointing outside the project', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'mkdocs-symlink-'));
    try {
      writeFileSync(path.join(outside, 'secret.yml'), 'site_name: Leaked\n');
      mkdirSync(path.join(outside, 'docs'));
      writeFileSync(path.join(outside, 'docs/secret.md'), '# Leaked\n');
      const root = project({
        'mkdocs.yml': 'site_name: Safe\nINHERIT: base.yml\n',
        'docs/index.md': '# Home\n',
      });
      symlinkSync(path.join(outside, 'secret.yml'), path.join(root, 'base.yml'));
      const out = path.join(root, 'out');
      importMkdocs({ root, out });
      expect(JSON.parse(read(out, 'docs.config.json')).name).toBe('Safe');

      const docsRoot = project({ 'mkdocs.yml': 'site_name: Safe\ndocs_dir: linked\n' });
      symlinkSync(path.join(outside, 'docs'), path.join(docsRoot, 'linked'));
      expect(() => importMkdocs({ root: docsRoot, out: path.join(docsRoot, 'out') })).toThrow(
        /outside the project/,
      );
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('drops unknown front matter keys before validating MDX so tabs are preserved', () => {
    const { out } = run({
      'mkdocs.yml': 'site_name: Docs\nmarkdown_extensions:\n  - pymdownx.tabbed\n',
      'docs/tabs.md': [
        '---',
        'title: Tabs Page',
        'status: deprecated',
        '---',
        '',
        '=== "One"',
        '    First.',
        '',
        '=== "Two"',
        '    Second.',
      ].join('\n'),
    });
    const page = read(out, 'docs/tabs.mdx');
    expect(page).toContain('<Tabs>');
    expect(page).not.toContain('status:');
  });
});
