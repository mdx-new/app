/** The import command: an existing MkDocs project becomes an MDX.new project. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { run } from '../src/index.ts';

let folder: string;
let source: string;
let target: string;
const printed: string[] = [];
const read = (file: string) => readFileSync(path.join(target, file), 'utf8');

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation((...values) => void printed.push(values.join(' ')));
  folder = mkdtempSync(path.join(tmpdir(), 'docs-import-'));
  // A person types the command in `folder`, so relative paths are resolved from there.
  vi.stubEnv('INIT_CWD', folder);
  source = path.join(folder, 'site');
  target = path.join(folder, 'out');
  mkdirSync(path.join(source, 'docs'), { recursive: true });
  writeFileSync(
    path.join(source, 'mkdocs.yml'),
    ['site_name: Kestrel Docs', 'nav:', '  - Home: index.md', '  - Guide: guide.md', ''].join('\n'),
  );
  writeFileSync(path.join(source, 'docs/index.md'), '# Welcome\n\n!!! note\n    Kestrel sends webhooks.\n');
  writeFileSync(path.join(source, 'docs/guide.md'), '# Guide\n\nRead this first.\n');
});

afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

describe('docs import mkdocs', () => {
  it('converts a MkDocs project and writes a report of what changed', async () => {
    expect(await run(['import', 'mkdocs', 'site', '--into', 'out'])).toBe(0);
    for (const file of ['docs.config.json', 'docs/index.md', 'docs/guide.md', 'IMPORT-REPORT.md']) {
      expect(existsSync(path.join(target, file)), file).toBe(true);
    }
    // mkdocs.yml became docs.config.json: its site_name is the project name.
    expect(JSON.parse(read('docs.config.json')).name).toBe('Kestrel Docs');
    expect(read('docs/index.md')).toContain('Kestrel sends webhooks.');
    expect(read('IMPORT-REPORT.md')).toContain('Import report: MkDocs');
    expect(printed.join('\n')).toContain('Imported 2 pages');
  });

  it('will not write into a folder that is not empty, unless forced', async () => {
    await expect(run(['import', 'mkdocs', 'site', '--into', 'out'])).rejects.toThrow('--force');
    expect(await run(['import', 'mkdocs', 'site', '--into', 'out', '--force'])).toBe(0);
  });

  it('imports a Mintlify project too', async () => {
    const source = path.join(folder, 'mint');
    const target = path.join(folder, 'mint-out');
    mkdirSync(source, { recursive: true });
    writeFileSync(
      path.join(source, 'docs.json'),
      JSON.stringify({ name: 'Kestrel', navigation: { pages: ['index'] } }),
    );
    writeFileSync(path.join(source, 'index.mdx'), '# Welcome\n\n<Note>Hello.</Note>\n');
    expect(await run(['import', 'mintlify', 'mint', '--into', 'mint-out'])).toBe(0);
    const page = readFileSync(path.join(target, 'docs/index.mdx'), 'utf8');
    expect(page).toContain('> [!NOTE]');
    expect(JSON.parse(readFileSync(path.join(target, 'docs.config.json'), 'utf8')).name).toBe('Kestrel');
  });

  it('imports a GitBook space too', async () => {
    const source = path.join(folder, 'gitbook');
    const target = path.join(folder, 'gitbook-out');
    mkdirSync(source, { recursive: true });
    writeFileSync(
      path.join(source, 'README.md'),
      ['# Welcome', '', '{% hint style="info" %}', 'Kestrel sends webhooks.', '{% endhint %}'].join('\n'),
    );
    writeFileSync(path.join(source, 'SUMMARY.md'), '* [Home](README.md)\n');
    expect(await run(['import', 'gitbook', 'gitbook', '--into', 'gitbook-out'])).toBe(0);
    const page = readFileSync(path.join(target, 'docs/index.md'), 'utf8');
    expect(page).toContain('> [!NOTE]');
    expect(page).toContain('Kestrel sends webhooks.');
  });

  it('imports a Docusaurus project too', async () => {
    const source = path.join(folder, 'docusaurus');
    const target = path.join(folder, 'docusaurus-out');
    mkdirSync(path.join(source, 'docs'), { recursive: true });
    writeFileSync(
      path.join(source, 'docusaurus.config.js'),
      [
        'module.exports = {',
        "  title: 'Kestrel Docs',",
        "  url: 'https://docs.kestrel.example',",
        "  baseUrl: '/',",
        '};',
      ].join('\n'),
    );
    writeFileSync(
      path.join(source, 'docs/index.md'),
      ['# Welcome', '', ':::note', 'Kestrel sends webhooks.', ':::'].join('\n'),
    );
    expect(await run(['import', 'docusaurus', 'docusaurus', '--into', 'docusaurus-out'])).toBe(0);
    const page = readFileSync(path.join(target, 'docs/index.md'), 'utf8');
    expect(page).toContain('> [!NOTE]');
    expect(page).toContain('Kestrel sends webhooks.');
    expect(JSON.parse(readFileSync(path.join(target, 'docs.config.json'), 'utf8')).name).toBe('Kestrel Docs');
  });

  it('imports a Nextra project too', async () => {
    const source = path.join(folder, 'nextra');
    const target = path.join(folder, 'nextra-out');
    mkdirSync(path.join(source, 'pages'), { recursive: true });
    writeFileSync(path.join(source, 'pages/_meta.json'), JSON.stringify({ index: 'Home' }));
    writeFileSync(
      path.join(source, 'pages/index.mdx'),
      ['# Welcome', '', '<Callout type="info">', 'Kestrel sends webhooks.', '</Callout>'].join('\n'),
    );
    expect(await run(['import', 'nextra', 'nextra', '--into', 'nextra-out'])).toBe(0);
    const page = readFileSync(path.join(target, 'docs/index.mdx'), 'utf8');
    expect(page).toContain('> [!NOTE]');
    expect(page).toContain('Kestrel sends webhooks.');
  });

  it('imports a ReadMe project too', async () => {
    const source = path.join(folder, 'readme');
    const target = path.join(folder, 'readme-out');
    mkdirSync(path.join(source, 'docs'), { recursive: true });
    writeFileSync(
      path.join(source, 'docs/index.md'),
      [
        '# Welcome',
        '',
        '[block:callout]',
        '{"type": "info", "body": "Kestrel sends webhooks."}',
        '[/block]',
        '',
      ].join('\n'),
    );
    expect(await run(['import', 'readme', 'readme', '--into', 'readme-out'])).toBe(0);
    const page = readFileSync(path.join(target, 'docs/index.md'), 'utf8');
    expect(page).toContain('> [!NOTE]');
    expect(page).toContain('Kestrel sends webhooks.');
    expect(readFileSync(path.join(target, 'IMPORT-REPORT.md'), 'utf8')).toContain('Import report: ReadMe');
  });

  it('names the tools it knows when it meets another, and changes nothing', async () => {
    await expect(run(['import', 'hugo', 'site'])).rejects.toThrow(/mkdocs.*mintlify.*gitbook/i);
    await expect(run(['import'])).rejects.toThrow(/mkdocs.*mintlify.*gitbook/i);
  });
});
