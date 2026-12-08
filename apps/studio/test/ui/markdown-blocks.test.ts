import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Block, replaceBlock, setFrontMatter, splitBlocks } from '../../src/ui/markdown-blocks.ts';

/** A published page from the docs site, read from disk so the tests use real input. */
function page(name: string): string {
  return readFileSync(new URL(`../../../docs/docs/${name}`, import.meta.url), 'utf8');
}

/** The blocks cover the input exactly: same bytes, same order, no gaps. */
function expectCoverage(source: string): Block[] {
  const blocks = splitBlocks(source);
  expect(blocks.map((block) => block.text).join('')).toBe(source);
  let offset = 0;
  for (const block of blocks) {
    expect(block.start).toBe(offset);
    expect(source.slice(block.start, block.end)).toBe(block.text);
    offset = block.end;
  }
  expect(offset).toBe(source.length);
  return blocks;
}

const kinds = (source: string): string[] => splitBlocks(source).map((block) => block.kind);

describe('splitBlocks', () => {
  it('returns nothing for an empty document', () => {
    expect(splitBlocks('')).toEqual([]);
  });

  it('round-trips real docs pages from disk', () => {
    for (const name of ['index.md', 'write-pages.md', 'configuration.md', 'plugins.md']) {
      const source = page(name);
      const blocks = expectCoverage(source);
      expect(blocks.length).toBeGreaterThan(0);
    }
  });

  it('round-trips a document with no trailing newline', () => {
    const source = 'First line\nsecond line';
    const blocks = expectCoverage(source);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.kind).toBe('paragraph');
    expect(blocks[0]!.text).toBe(source);
  });

  it('keeps CRLF line endings exactly as they are', () => {
    const source = '# Title\r\n\r\nSome text.\r\n\r\n```\r\ncode\r\n```\r\n';
    const blocks = expectCoverage(source);
    expect(blocks.map((block) => block.kind)).toEqual(['heading', 'blank', 'paragraph', 'blank', 'code']);
    for (const block of blocks) expect(block.text).toContain('\r\n');
  });

  it('keeps a run of blank lines as one block', () => {
    const blocks = expectCoverage('a\n\n\nb\n');
    expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'blank', 'paragraph']);
    expect(blocks[1]!.text).toBe('\n\n');
  });

  it('keeps blank lines inside a code fence', () => {
    const source = '```\nfirst\n\nsecond\n```\nafter\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('code');
    expect(blocks[0]!.text).toBe('```\nfirst\n\nsecond\n```\n');
  });

  it('does not close a ~~~~ fence on ``` inside it', () => {
    const source = '~~~~md\n```\ninside\n```\n~~~~\nafter\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('code');
    expect(blocks[0]!.text).toBe('~~~~md\n```\ninside\n```\n~~~~\n');
    expect(blocks[1]!.kind).toBe('paragraph');
  });

  it('runs an unclosed fence to the end of the document', () => {
    const source = 'text\n```\ncode\nmore code\n';
    const blocks = expectCoverage(source);
    expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'code']);
    expect(blocks[1]!.text).toBe('```\ncode\nmore code\n');
  });

  it('reads front matter with --- inside a string value', () => {
    const source = '---\ntitle: "A --- B"\ndescription: |\n  ---\n  still here\n---\nBody\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('frontmatter');
    expect(blocks[0]!.text).toBe('---\ntitle: "A --- B"\ndescription: |\n  ---\n  still here\n---\n');
    expect(blocks[1]!.kind).toBe('paragraph');
  });

  it('treats front matter as such only at the very top', () => {
    const source = '\n---\ntitle: x\n---\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('blank');
    expect(blocks.some((block) => block.kind === 'frontmatter')).toBe(false);
  });

  it('keeps a multi-line component whole, with braces and quotes in its attributes', () => {
    const source = [
      '<Callout type="note" meta={{ depth: { n: 1 }, label: "a > b" }}>',
      '  <Badge>New</Badge>',
      '  Text with a > b and {not: code}.',
      '</Callout>',
      '',
      'After.',
      '',
    ].join('\n');
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('component');
    expect(blocks[0]!.text.trimEnd().split('\n')).toHaveLength(4);
    expect(blocks[1]!.kind).toBe('blank');
    expect(blocks[2]!.kind).toBe('paragraph');
  });

  it('ends a self-closing component on its own line', () => {
    const source = '<Icon name="star" />\n\nText\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('component');
    expect(blocks[0]!.text).toBe('<Icon name="star" />\n');
  });

  it('keeps a table with a pipe in a code span together', () => {
    const source = '| Name | Value |\n| --- | --- |\n| `a|b` | 1 |\n| c | 2 |\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('table');
    expect(blocks[0]!.text).toBe(source);
  });

  it('names headings, lists, quotes, html and rules', () => {
    expect(kinds('# Heading\n')).toEqual(['heading']);
    expect(kinds('- one\n- two\n')).toEqual(['list']);
    expect(kinds('> quoted\n> more\n')).toEqual(['quote']);
    expect(kinds('<div>\n  <p>Hi</p>\n</div>\n')).toEqual(['html']);
    expect(kinds('---\n')).toEqual(['other']);
    expect(kinds('Title\n=====\n')).toEqual(['heading']);
  });

  it('groups an indented list with its items', () => {
    const source = '- one\n  - nested\n\n- two\n';
    const blocks = expectCoverage(source);
    expect(blocks[0]!.kind).toBe('list');
    expect(blocks[0]!.text).toBe(source);
  });
});

describe('replaceBlock', () => {
  it('changes one block and leaves every other byte identical', () => {
    const source = page('write-pages.md');
    const blocks = splitBlocks(source);
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index]!;
      const marker = `<<${block.kind} ${index}>>`;
      const edited = replaceBlock(source, index, marker);
      expect(edited).toBe(source.slice(0, block.start) + marker + source.slice(block.end));
    }
  });

  it('returns the document unchanged for an index that does not exist', () => {
    const source = '# Title\n';
    expect(replaceBlock(source, -1, 'x')).toBe(source);
    expect(replaceBlock(source, 99, 'x')).toBe(source);
  });
});

describe('setFrontMatter', () => {
  it('adds front matter when there is none, leaving the page after it', () => {
    const source = '# Title\n\nBody\n';
    const edited = setFrontMatter(source, { title: 'Hello', description: 'A: B' });
    expect(edited.startsWith('---\n')).toBe(true);
    expect(edited.endsWith(source)).toBe(true);
    expect(edited).toContain('title: Hello\n');
    expect(edited).toContain('description: "A: B"\n');
  });

  it('updates an existing key and keeps the other lines', () => {
    const source = '---\ntitle: Old\ndraft: true\n---\nBody\n';
    const edited = setFrontMatter(source, { title: 'New' });
    expect(edited).toBe('---\ntitle: New\ndraft: true\n---\nBody\n');
  });

  it('leaves the rest of the document byte for byte', () => {
    const source = '---\ntitle: Old\n---\n\n# Page\n\nBody with --- inside.\n';
    const edited = setFrontMatter(source, { title: 'New', sidebar: 'Guide' });
    expect(edited.endsWith('\n\n# Page\n\nBody with --- inside.\n')).toBe(true);
    expect(edited).toContain('title: New\n');
    expect(edited).toContain('sidebar: Guide\n');
  });

  it('keeps CRLF endings', () => {
    const source = '---\r\ntitle: Old\r\n---\r\nBody\r\n';
    const edited = setFrontMatter(source, { title: 'New' });
    expect(edited).toBe('---\r\ntitle: New\r\n---\r\nBody\r\n');
  });

  it('does not add a second block when one is already there', () => {
    const once = setFrontMatter('Body\n', { title: 'One' });
    const twice = setFrontMatter(once, { title: 'Two' });
    expect(twice).toContain('title: Two');
    expect(twice).not.toContain('title: One');
    expect(twice.match(/^---/gm)).toHaveLength(2);
  });

  it('does nothing for an empty set of fields', () => {
    const source = 'Body\n';
    expect(setFrontMatter(source, {})).toBe(source);
  });
});
