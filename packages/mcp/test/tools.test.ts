import { describe, expect, it } from 'vitest';
import { findLines, isValidPattern } from '../src/grep.ts';
import { normalizeRoute } from '../src/source.ts';
import { grepDocs, listPages, listVersions, readPage, searchDocs } from '../src/tools.ts';
import { fakeSource, SITE } from './fake.ts';

const source = fakeSource(SITE);

describe('normalizeRoute', () => {
  it('accepts what an agent is likely to paste', () => {
    expect(normalizeRoute('/guide/install')).toBe('/guide/install');
    expect(normalizeRoute('/guide/install/')).toBe('/guide/install');
    expect(normalizeRoute('/guide/install.md')).toBe('/guide/install');
    expect(normalizeRoute('guide/install')).toBe('/guide/install');
    expect(normalizeRoute('https://docs.example.com/guide/install?x=1')).toBe('/guide/install');
    expect(normalizeRoute('/index.md')).toBe('/');
    expect(normalizeRoute('')).toBe('/');
  });
});

describe('list_pages', () => {
  it('shows the sidebar order and the folder a page is in', async () => {
    const result = await listPages(source);
    expect(result.text).toContain('Documentation content from Kestrel');
    expect(result.text).toContain('Guide/');
    expect(result.text).toContain('- Install (/guide/install): Get it running');
    expect(result.text).toContain('- Welcome (/)');
  });

  it('lists only the version asked for', async () => {
    const result = await listPages(source, { version: 'v1' });
    expect(result.text).toContain('/old');
    expect(result.text).not.toContain('/guide/install');
  });
});

describe('read_page', () => {
  it('returns Markdown with a source address', async () => {
    const result = await readPage(source, { route: '/guide/install.md' });
    expect(result.isError).toBeUndefined();
    expect(result.text).toContain('Source: https://docs.example.com/guide/install');
    expect(result.text).toContain('Run `npm install kestrel`.');
  });

  it('says what to do when the page does not exist', async () => {
    const result = await readPage(source, { route: '/nope' });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('There is no page at /nope');
    expect(result.text).toContain('list_pages');
  });

  it('does not return a page from another version', async () => {
    const result = await readPage(source, { route: '/old', version: 'latest' });
    expect(result.isError).toBe(true);
  });
});

describe('search_docs', () => {
  it('finds a page by its words', async () => {
    const result = await searchDocs(source, { query: 'npm install' });
    expect(result.text).toContain('/guide/install');
    expect(result.text).toContain('read_page');
  });

  it('says so when nothing matches', async () => {
    const result = await searchDocs(source, { query: 'penguin' });
    expect(result.text).toContain('Nothing matched');
  });

  it('refuses an empty question', async () => {
    const result = await searchDocs(source, { query: '   ' });
    expect(result.isError).toBe(true);
  });
});

describe('grep_docs', () => {
  it('returns the page, the line number and the line', async () => {
    const result = await grepDocs(source, { pattern: 'KESTREL_TOKEN' });
    expect(result.text).toContain('Install (/guide/install)');
    expect(result.text).toContain('5: Set KESTREL_TOKEN before starting.');
  });

  it('ignores letter case unless asked not to', async () => {
    expect((await grepDocs(source, { pattern: 'kestrel_token' })).text).toContain('KESTREL_TOKEN');
    expect((await grepDocs(source, { pattern: 'kestrel_token', ignoreCase: false })).text).toContain(
      'No page contains',
    );
  });

  it('explains a pattern that is not valid instead of failing', async () => {
    const result = await grepDocs(source, { pattern: '([' });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('is not a valid pattern');
  });
});

describe('list_versions', () => {
  it('marks the default and the archived version', async () => {
    const result = await listVersions(source);
    expect(result.text).toContain('- latest: Latest (default)');
    expect(result.text).toContain('- v1: 1.x (archived)');
  });
});

describe('findLines', () => {
  it('finishes quickly on a pattern that would hang a normal regular expression', () => {
    // With JavaScript's own engine this pattern takes minutes on 40 letters.
    const text = 'a'.repeat(40);
    const started = Date.now();
    expect(findLines(text, '(a+)+$')).toEqual([{ line: 1, text }]);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('reports whether a pattern is valid', () => {
    expect(isValidPattern('a+b')).toBe(true);
    expect(isValidPattern('([')).toBe(false);
  });
});
