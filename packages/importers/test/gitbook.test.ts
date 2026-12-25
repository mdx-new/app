/** A whole GitBook space in, an MDX.new project out. */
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
import { importGitbook } from '../src/gitbook.ts';

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'gitbook-import-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

const SAMPLE: Record<string, string> = {
  '.gitbook.yaml': [
    'root: ./',
    'title: Kestrel Docs',
    'structure:',
    '  readme: README.md',
    '  summary: SUMMARY.md',
    'redirects:',
    '  /old: /guide/',
  ].join('\n'),
  'README.md': [
    '---',
    'description: Send webhooks that arrive.',
    '---',
    '# Kestrel Docs',
    '',
    'Welcome to the docs.',
  ].join('\n'),
  'SUMMARY.md': [
    '# Table of contents',
    '',
    '* [Home](README.md)',
    '* [Guide](guide/README.md)',
    '    * [Start](guide/start.md)',
    '* [API](api.md)',
  ].join('\n'),
  'guide/README.md': '# Guide\n\nAll the guides.',
  'guide/start.md': [
    '# Start',
    '',
    '{% hint style="info" %}',
    'Read this first.',
    '{% endhint %}',
    '',
    '{% tabs %}',
    '{% tab title="npm" %}',
    '```bash',
    'npm install kestrel',
    '```',
    '{% endtab %}',
    '{% tab title="pnpm" %}',
    '```bash',
    'pnpm add kestrel',
    '```',
    '{% endtab %}',
    '{% endtabs %}',
    '',
    '{% code title="index.js" %}',
    '```js',
    'run();',
    '```',
    '{% endcode %}',
    '',
    '![Logo](.gitbook/assets/logo.png)',
    '',
    '{% include "/includes/note.md" %}',
    '',
    '{% stepper %}',
    'Step one.',
    '{% endstepper %}',
  ].join('\n'),
  'api.md': '# API\n\nSee [the guide](guide/README.md).',
  '.gitbook/assets/logo.png': 'PNG',
  '.gitbook/includes/note.md': 'A shared note.',
};

function read(root: string, name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

/** Imports a fixture project, and hands back where it went and what was said. */
function run(files: Record<string, string>) {
  const root = project(files);
  const out = path.join(root, 'imported');
  const result = importGitbook({ root, out });
  return { root, out, result };
}

/** Every warning of an import, as one searchable text. */
function warnings(result: ReturnType<typeof importGitbook>): string {
  return result.report.warnings.map((entry) => entry.message).join('\n');
}

/** Everything left out of an import, as one searchable text. */
function skipped(result: ReturnType<typeof importGitbook>): string {
  return result.report.skipped.map((entry) => entry.message).join('\n');
}

describe('importing a GitBook space', () => {
  it('writes an MDX.new project beside the settings, pages and assets', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const { report, files } = importGitbook({ root, out });

    expect(report.pages).toBe(4);
    expect(report.assets).toBe(1);
    expect(files).toContain('docs/index.md');
    expect(files).toContain('docs/guide/index.md');
    expect(files).toContain('docs/guide/start.mdx');
    expect(files).toContain('docs/api.md');
    expect(files).toContain('docs/gitbook/assets/logo.png');
    // The summary and the includes are navigation and snippets, not pages or assets.
    expect(files).not.toContain('docs/SUMMARY.md');
    expect(files).not.toContain('docs/.gitbook/includes/note.md');
    expect(existsSync(path.join(out, 'IMPORT-REPORT.md'))).toBe(true);
  });

  it('carries the space settings over, and never invents them', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importGitbook({ root, out });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Kestrel Docs');
    expect(config.description).toBe('Send webhooks that arrive.');
  });

  it('turns the summary into a written-out sidebar in the top _meta.json', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    importGitbook({ root, out });
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      nav: [
        { title: 'Home', page: 'index' },
        {
          title: 'Guide',
          page: 'guide/index',
          items: [{ title: 'Start', page: 'guide/start' }],
        },
        { title: 'API', page: 'api' },
      ],
    });
  });

  it('converts hints, tabs, code, includes and unknown blocks', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    const result = importGitbook({ root, out });
    const start = read(out, 'docs/guide/start.mdx');
    expect(start).toContain('title: Start');
    expect(start).not.toMatch(/^# Start$/m);
    expect(start).toContain('> [!NOTE]');
    expect(start).toContain('> Read this first.');
    expect(start).toContain('<Tabs>');
    expect(start).toContain('<Tab title="npm">');
    expect(start).toContain('<Tab title="pnpm">');
    expect(start).toContain('```js title="index.js"');
    expect(start).toContain('run();');
    expect(start).toContain('A shared note.');
    // An unknown block is reported, and its content is kept.
    expect(start).toContain('Step one.');
    expect(skipped(result)).toMatch(/stepper/);
  });

  it('points asset links at the copied file without a leading dot', () => {
    const { out } = run(SAMPLE);
    expect(read(out, 'docs/guide/start.mdx')).toContain('![Logo](/gitbook/assets/logo.png)');
  });

  it('adds .html redirects when book.js or book.json marks a HonKit site, and keeps raw blocks', () => {
    const root = project({
      'book.js': 'module.exports = {};',
      'docs/README.md': '# HonKit Home\n',
      'docs/SUMMARY.md': '## Start\n\n* [Intro](README.md)\n* [Setup](setup.md)\n',
      'docs/setup.md': '# Setup Guide\n\n{% raw %}{{ keep }}{% endraw %}\n',
    });
    const out = path.join(root, 'imported');
    importGitbook({ root: path.join(root, 'docs'), out, repoRoot: root });
    expect(read(out, 'docs/setup.md')).toContain('title: Setup Guide');
    expect(read(out, 'docs/setup.md')).toContain('{{ keep }}');
    expect(read(out, 'docs/setup.md')).not.toContain('{% raw %}');
    expect(read(out, 'redirects.txt')).toContain('/setup.html /setup');
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({
      nav: [
        {
          title: 'Start',
          items: [
            { title: 'Intro', page: 'index' },
            { title: 'Setup', page: 'setup' },
          ],
        },
      ],
    });
  });

  it('points a README link at its folder, which is the folder index', () => {
    const { out } = run(SAMPLE);
    expect(read(out, 'docs/api.md')).toContain('[the guide](/guide/)');
  });

  it('writes redirects from .gitbook.yaml, without trailing slashes', () => {
    const { out } = run(SAMPLE);
    expect(read(out, 'redirects.txt')).toBe('/old /guide\n');
  });

  it('reads a bare folder: README.md, SUMMARY.md, no settings file', () => {
    const { out } = run({
      'README.md': '# Home\n\nHello there.',
      'SUMMARY.md': '* [Home](README.md)',
    });
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Home');
    expect(config.description).toBe('Hello there.');
    expect(read(out, 'docs/index.md')).toContain('title: Home');
  });

  it('honours the structure file names from .gitbook.yaml', () => {
    const { out } = run({
      '.gitbook.yaml': ['structure:', '  readme: HOME.md', '  summary: TOC.md'].join('\n'),
      'HOME.md': '# Home\n\nHi.',
      'TOC.md': '* [Home](HOME.md)',
    });
    expect(existsSync(path.join(out, 'docs/index.md'))).toBe(true);
    expect(existsSync(path.join(out, 'docs/HOME.md'))).toBe(false);
    expect(JSON.parse(read(out, 'docs.config.json')).name).toBe('Home');
  });

  it('reports a missing include and leaves a marker where it was', () => {
    const { out, result } = run({
      'README.md': '# Home\n\nBefore.\n\n{% include "/includes/gone.md" %}\n\nAfter.',
      'SUMMARY.md': '* [Home](README.md)',
    });
    expect(read(out, 'docs/index.md')).toContain('missing include: /includes/gone.md');
    expect(skipped(result)).toMatch(/include of "\/includes\/gone.md" was left out/);
  });

  it('falls back to labeled sections when a tabbed page cannot be MDX', () => {
    const { out, result } = run({
      'README.md': [
        '# Home',
        '',
        '{% tabs %}',
        '{% tab title="npm" %}',
        'npm install',
        '{% endtab %}',
        '{% endtabs %}',
        '',
        '<!-- unclosed',
      ].join('\n'),
      'SUMMARY.md': '* [Home](README.md)',
    });
    expect(result.report.converted['tab groups']).toBe(1);
    expect(read(out, 'docs/index.md')).toContain('**npm**');
    expect(warnings(result)).toMatch(/Tabs became labeled sections/);
  });

  it('refuses a folder that already has something in it, unless forced', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    mkdirSync(out);
    writeFileSync(path.join(out, 'keep.txt'), 'mine');
    expect(() => importGitbook({ root, out })).toThrow(/not empty/);
    expect(() => importGitbook({ root, out, force: true })).not.toThrow();
    expect(existsSync(path.join(out, 'keep.txt'))).toBe(true);
  });

  it('says plainly when there is no GitBook content', () => {
    const root = project({ 'notes.txt': 'Nothing here.' });
    expect(() => importGitbook({ root, out: path.join(root, 'out') })).toThrow(/\.gitbook\.yaml/);
  });

  it('refuses .gitbook.yaml root and include symlinks outside the project', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'gitbook-outside-'));
    try {
      mkdirSync(path.join(outside, 'docs'));
      writeFileSync(path.join(outside, 'secret.md'), 'SECRET');
      const traversal = project({ '.gitbook.yaml': `root: ../${path.basename(outside)}\n` });
      expect(() => importGitbook({ root: traversal, out: path.join(traversal, 'out') })).toThrow(
        /outside the project/,
      );

      const incRoot = project({
        'README.md': '# Home\n\n{% include "escape.md" %}\n',
        'SUMMARY.md': '* [Home](README.md)',
      });
      symlinkSync(path.join(outside, 'secret.md'), path.join(incRoot, 'escape.md'));
      const out = path.join(incRoot, 'out');
      importGitbook({ root: incRoot, out });
      expect(read(out, 'docs/index.md')).not.toContain('SECRET');
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('ignores $$ inside code fences and pre-scans math before converting earlier MDX pages', () => {
    const shell = run({
      'README.md': '# Home\n\n```sh\necho $$\n```\n',
      'SUMMARY.md': '* [Home](README.md)',
    });
    expect(JSON.parse(read(shell.out, 'docs.config.json')).math).toBeUndefined();

    const ordered = run({
      'a-first.md': [
        '# First',
        '',
        '{% tabs %}',
        '{% tab title="Math" %}',
        'Formula $x^{2}$ and {text}.',
        '{% endtab %}',
        '{% endtabs %}',
      ].join('\n'),
      'z-math.md': '# Math\n\n$$\na^2 + b^2 = c^2\n$$\n',
      'SUMMARY.md': '* [First](a-first.md)\n* [Math](z-math.md)',
    });
    expect(JSON.parse(read(ordered.out, 'docs.config.json')).math).toBe(true);
    expect(read(ordered.out, 'docs/a-first.mdx')).toContain('$x^{2}$');
    expect(read(ordered.out, 'docs/a-first.mdx')).toContain('\\{text\\}');
  });
});
