/** A whole ReadMe project in, an MDX.new project out. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importReadme } from '../src/readme.ts';

const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'readme-import-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return root;
}

const SAMPLE: Record<string, string> = {
  'readme.json': JSON.stringify(
    {
      name: 'Kestrel Docs',
      description: 'Send webhooks that arrive.',
      logo: 'images/logo.png',
      colors: { primary: '#0896d4' },
      links: [{ label: 'Website', url: 'https://kestrel.example' }],
    },
    null,
    2,
  ),
  'docs/_order.yaml': ['- index', '- Guide:', '  - guide/start'].join('\n'),
  'docs/index.md': [
    '# Welcome',
    '',
    '[block:callout]',
    '{',
    '  "type": "info",',
    '  "title": "Good to know",',
    '  "body": "Kestrel **sends** webhooks."',
    '}',
    '[/block]',
    '',
    '[block:code]',
    '{',
    '  "codes": [',
    '    {"code": "npm install kestrel", "language": "shell", "name": "npm"},',
    '    {"code": "pnpm add kestrel", "language": "shell", "name": "pnpm"}',
    '  ]',
    '}',
    '[/block]',
    '',
    '[block:api-header]',
    '{"type": "basic", "title": "Sending"}',
    '[/block]',
    '',
    '[block:parameters]',
    '{',
    '  "data": {"h-0": "Name", "h-1": "Type", "0-0": "`url`", "0-1": "string"},',
    '  "cols": 2,',
    '  "rows": 1',
    '}',
    '[/block]',
    '',
    '[block:image]',
    '{',
    '  "images": [',
    '    {"image": ["/images/diagram.png", "A diagram"], "caption": "The flow"}',
    '  ]',
    '}',
    '[/block]',
    '',
    '[block:embed]',
    '{"url": "https://kestrel.example/video", "title": "A video"}',
    '[/block]',
    '',
  ].join('\n'),
  'docs/guide/start.md': [
    '# Start',
    '',
    'See [the home page](../index.md) and [the diagram](../images/diagram.png).',
    '',
    'Try @embedUrl(https://kestrel.example/demo).',
    '',
    '```md',
    '[block:callout]',
    '{"type": "info", "body": "An example, not a block."}',
    '[/block]',
    '```',
    '',
  ].join('\n'),
  'docs/images/logo.png': 'PNG',
  'docs/images/diagram.png': 'PNG',
  'reference/kestrel.yaml': 'openapi: 3.0.0\n',
};

function read(root: string, name: string): string {
  return readFileSync(path.join(root, name), 'utf8');
}

function run(files: Record<string, string>) {
  const root = project(files);
  const out = path.join(root, 'imported');
  const result = importReadme({ root, out });
  return { root, out, result };
}

function warnings(result: ReturnType<typeof importReadme>): string {
  return result.report.warnings.map((entry) => entry.message).join('\n');
}

function skipped(result: ReturnType<typeof importReadme>): string {
  return result.report.skipped.map((entry) => entry.message).join('\n');
}

describe('importing a ReadMe project', () => {
  it('writes an MDX.new project from the pages, assets and specs', () => {
    const { out, result } = run(SAMPLE);
    expect(result.report.pages).toBe(2);
    expect(result.report.assets).toBe(2);
    expect(result.files).toContain('docs/index.md');
    expect(result.files).toContain('docs/guide/start.md');
    expect(result.files).toContain('docs/images/logo.png');
    expect(result.files).toContain('openapi/kestrel.yaml');
    expect(existsSync(path.join(out, 'IMPORT-REPORT.md'))).toBe(true);
    expect(read(out, 'openapi/kestrel.yaml')).toBe('openapi: 3.0.0\n');
  });

  it('converts callouts, code, API headers, parameter tables, images and embeds', () => {
    const { out, result } = run(SAMPLE);
    const page = read(out, 'docs/index.md');
    expect(page).toContain('title: Welcome');
    expect(page).toContain('> [!NOTE]');
    expect(page).toContain('> **Good to know**');
    expect(page).toContain('> Kestrel **sends** webhooks.');
    // Two codes are named, each in its own fence with its language.
    expect(page).toContain('**npm**');
    expect(page).toContain('```shell\nnpm install kestrel\n```');
    expect(page).toContain('```shell\npnpm add kestrel\n```');
    expect(page).toContain('## Sending');
    expect(page).toContain('| Name | Type |');
    expect(page).toContain('| --- | --- |');
    expect(page).toContain('| `url` | string |');
    expect(page).toContain('![A diagram](/images/diagram.png)');
    expect(page).toContain('*The flow*');
    expect(page).toContain('[A video](https://kestrel.example/video)');
    expect(page).not.toContain('[block:');
    expect(result.report.converted.callouts).toBe(1);
    expect(result.report.converted['code blocks']).toBe(1);
    expect(result.report.converted['parameter tables']).toBe(1);
    expect(result.report.converted.images).toBe(1);
    expect(result.report.converted.embeds).toBe(2);
  });

  it('says that a parameter table lost its styling', () => {
    const { result } = run(SAMPLE);
    expect(warnings(result)).toMatch(/parameters block became a plain table/);
  });

  it('keeps an unknown block as its JSON, and names it', () => {
    const { out, result } = run({
      'docs/index.md': ['# Home', '', '[block:html]', '{"html": "<div>Hello</div>"}', '[/block]', ''].join(
        '\n',
      ),
    });
    const page = read(out, 'docs/index.md');
    expect(page).toContain('```json');
    expect(page).toContain('"html": "<div>Hello</div>"');
    expect(warnings(result)).toMatch(/block "html" has no equivalent/);
  });

  it('leaves a block alone inside a code fence, and keeps one it cannot read', () => {
    const { out, result } = run({
      'docs/index.md': [
        '# Home',
        '',
        '```md',
        '[block:callout]',
        '{"type": "info", "body": "An example."}',
        '[/block]',
        '```',
        '',
        '[block:callout]',
        'This payload is not JSON.',
        '[/block]',
        '',
      ].join('\n'),
    });
    const page = read(out, 'docs/index.md');
    // The example keeps its fence and its markers: it was never a block of this page.
    expect(page).toContain('```md\n[block:callout]\n{"type": "info", "body": "An example."}\n[/block]\n```');
    // The unreadable block is kept as it was written, and named.
    expect(page).toContain('[block:callout]\nThis payload is not JSON.\n[/block]');
    expect(warnings(result)).toMatch(/could not be read \(its payload is not JSON\)/);
  });

  it('rewrites links, from the page file and from the address', () => {
    const { out } = run(SAMPLE);
    const page = read(out, 'docs/guide/start.md');
    expect(page).toContain('[the home page](/)');
    expect(page).toContain('[the diagram](/images/diagram.png)');
    expect(page).toContain('[https://kestrel.example/demo](https://kestrel.example/demo)');
  });

  it('turns _order.yaml into _meta.json, with the section title and the order', () => {
    const { out } = run(SAMPLE);
    expect(JSON.parse(read(out, 'docs/_meta.json'))).toEqual({ order: ['guide'] });
    expect(JSON.parse(read(out, 'docs/guide/_meta.json'))).toEqual({
      title: 'Guide',
      order: ['start'],
    });
  });

  it('reads a per-folder _order file written as JSON', () => {
    const { out } = run({
      'docs/index.md': '# Home\n',
      'docs/guide/_order.json': JSON.stringify(['start', 'advanced']),
      'docs/guide/start.md': '# Start\n',
      'docs/guide/advanced.md': '# Advanced\n',
    });
    expect(JSON.parse(read(out, 'docs/guide/_meta.json'))).toEqual({ order: ['start', 'advanced'] });
  });

  it('carries the settings it can read from readme.json', () => {
    const { out } = run(SAMPLE);
    const config = JSON.parse(read(out, 'docs.config.json'));
    expect(config.name).toBe('Kestrel Docs');
    expect(config.description).toBe('Send webhooks that arrive.');
    expect(config.navbar.links).toEqual([{ label: 'Website', href: 'https://kestrel.example' }]);
    expect(config.logo).toEqual({ light: 'docs/images/logo.png' });
    expect(JSON.parse(read(out, 'theme.json'))).toEqual({ brand: '#0896d4' });
  });

  it('never runs readme.json: one that is not JSON is named and left out', () => {
    const { out, result } = run({
      'readme.json': 'module.exports = { name: "Kestrel" }',
      'docs/index.md': '# Home\n',
    });
    expect(warnings(result)).toMatch(/could not be read as JSON/);
    expect(JSON.parse(read(out, 'docs.config.json')).name).toBe('Documentation');
  });

  it('refuses a folder that already has something in it, unless forced', () => {
    const root = project(SAMPLE);
    const out = path.join(root, 'imported');
    mkdirSync(out);
    writeFileSync(path.join(out, 'keep.txt'), 'mine');
    expect(() => importReadme({ root, out })).toThrow(/not empty/);
    expect(() => importReadme({ root, out, force: true })).not.toThrow();
    expect(existsSync(path.join(out, 'keep.txt'))).toBe(true);
  });

  it('says plainly when there is no docs folder', () => {
    const root = project({ 'notes.txt': 'Nothing here.' });
    expect(() => importReadme({ root, out: path.join(root, 'out') })).toThrow(/docs\//);
  });

  it('names the files in reference/ that are not specs', () => {
    const { result } = run({
      'docs/index.md': '# Home\n',
      'reference/openapi.yaml': 'openapi: 3.0.0\n',
      'reference/notes.md': '# Notes\n',
    });
    expect(result.report.skipped.map((entry) => entry.file)).toContain('reference/notes.md');
    expect(skipped(result)).toMatch(/OpenAPI specs/);
  });
});
