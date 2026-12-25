import { describe, expect, it } from 'vitest';
import {
  applyEdit,
  deleteBlock,
  insertBlockAfter,
  insertParagraphAfter,
  moveBlock,
  NEW_PARAGRAPH,
  readFrontMatter,
} from '../../src/ui/block-edits.ts';
import { setFrontMatter, splitBlocks } from '../../src/ui/markdown-blocks.ts';

const PAGE = '## A\n\nOne.\n\n## B\n\nTwo.\n';

describe('applyEdit', () => {
  it('rewrites one region and leaves the rest byte for byte', () => {
    expect(applyEdit('hello world', { from: 6, to: 11, text: 'there' })).toBe('hello there');
  });
});

describe('moveBlock', () => {
  it('moves a block up past the blank run and its neighbor', () => {
    const edit = moveBlock(PAGE, 4, -1)!;
    expect(applyEdit(PAGE, edit)).toBe('## A\n\n## B\n\nOne.\n\nTwo.\n');
    // The caret goes to the top of the moved block, which now opens the region.
    expect(edit.focus).toBe(PAGE.indexOf('One.'));
  });

  it('moves a block down to the same place as moving its neighbor up', () => {
    const edit = moveBlock(PAGE, 2, 1)!;
    expect(applyEdit(PAGE, edit)).toBe('## A\n\n## B\n\nOne.\n\nTwo.\n');
    expect(edit.focus).toBe('## A\n\n## B\n\n'.length);
  });

  it('keeps blocks separated when the last block has no trailing newline', () => {
    const source = 'First\n\nSecond';
    const moved = applyEdit(source, moveBlock(source, 2, -1)!);
    expect(moved).toBe('Second\n\nFirst');
    expect(applyEdit(moved, moveBlock(moved, 0, 1)!)).toBe(source);

    const crlf = 'First\r\n\r\nSecond';
    const movedCrlf = applyEdit(crlf, moveBlock(crlf, 2, -1)!);
    expect(movedCrlf).toBe('Second\r\n\r\nFirst');
    expect(applyEdit(movedCrlf, moveBlock(movedCrlf, 0, 1)!)).toBe(crlf);
  });

  it('keeps the gap between the two blocks exactly as it was', () => {
    const source = 'First\n\n\n\nSecond\n';
    const edit = moveBlock(source, 2, -1)!;
    expect(edit.from).toBe(0);
    expect(edit.to).toBe(source.length);
    expect(edit.text).toBe('Second\n\n\n\nFirst\n');
  });

  it('does nothing at the ends of the page', () => {
    expect(moveBlock(PAGE, 0, -1)).toBeNull();
    expect(moveBlock(PAGE, 6, 1)).toBeNull();
  });

  it('does not move a block above the front matter', () => {
    expect(moveBlock('---\ntitle: x\n---\nBody\n', 1, -1)).toBeNull();
  });

  it('does nothing for a blank block or a missing one', () => {
    expect(moveBlock(PAGE, 1, -1)).toBeNull();
    expect(moveBlock(PAGE, 99, 1)).toBeNull();
  });
});

describe('deleteBlock', () => {
  it('removes the block and the blank run after it', () => {
    const edit = deleteBlock('A\n\nB\n', 0)!;
    expect(edit.from).toBe(0);
    expect(edit.to).toBe(3);
    expect(applyEdit('A\n\nB\n', edit)).toBe('B\n');
    expect(edit.focus).toBe(0);
  });

  it('removes the blank run before the last block', () => {
    const source = 'A\n\nB\n';
    const edit = deleteBlock(source, 2)!;
    expect(applyEdit(source, edit)).toBe('A\n');
    expect(edit.focus).toBe(2);
  });

  it('keeps both neighbors apart when the block between them goes', () => {
    const source = 'A\n\nB\n\nC\n';
    expect(applyEdit(source, deleteBlock(source, 2)!)).toBe('A\n\nC\n');
  });

  it('does not touch the front matter', () => {
    expect(deleteBlock('---\ntitle: x\n---\nBody\n', 0)).toBeNull();
  });
});

describe('insertParagraphAfter', () => {
  it('adds a paragraph between two blocks, with blank lines on both sides', () => {
    const source = 'A\n\nB\n';
    const edit = insertParagraphAfter(source, 0)!;
    const next = applyEdit(source, edit);
    expect(next).toBe(`A\n\n${NEW_PARAGRAPH}\n\nB\n`);
    expect(splitBlocks(next).map((block) => block.kind)).toEqual([
      'paragraph',
      'blank',
      'paragraph',
      'blank',
      'paragraph',
    ]);
    // The placeholder is selected, so typing replaces it.
    expect(next.slice(edit.select![0], edit.select![1])).toBe(NEW_PARAGRAPH);
  });

  it('adds a paragraph after a heading that runs straight into text', () => {
    const source = '## A\nBody\n';
    expect(applyEdit(source, insertParagraphAfter(source, 0)!)).toBe(`## A\n\n${NEW_PARAGRAPH}\n\nBody\n`);
  });

  it('adds the last paragraph without a trailing blank', () => {
    expect(applyEdit('A\n', insertParagraphAfter('A\n', 0)!)).toBe(`A\n\n${NEW_PARAGRAPH}\n`);
    expect(applyEdit('A', insertParagraphAfter('A', 0)!)).toBe(`A\n\n${NEW_PARAGRAPH}\n`);
  });

  it('does not touch the front matter', () => {
    expect(insertParagraphAfter('---\ntitle: x\n---\nBody\n', 0)).toBeNull();
  });
});

describe('insertBlockAfter', () => {
  it('adds the given block between two blocks, with blank lines on both sides', () => {
    const source = 'A\n\nB\n';
    const edit = insertBlockAfter(source, 0, { text: '## H', select: [3, 4] })!;
    const next = applyEdit(source, edit);
    expect(next).toBe('A\n\n## H\n\nB\n');
    expect(splitBlocks(next).map((block) => block.kind)).toEqual([
      'paragraph',
      'blank',
      'heading',
      'blank',
      'paragraph',
    ]);
    // The chosen part is selected, so typing replaces it.
    expect(next.slice(edit.select![0], edit.select![1])).toBe('H');
  });

  it('keeps a multi-line block whole and leaves no trailing blank', () => {
    const edit = insertBlockAfter('A\n', 0, { text: '```\ncode\n```' })!;
    expect(applyEdit('A\n', edit)).toBe('A\n\n```\ncode\n```\n');
  });

  it('does not touch the front matter', () => {
    expect(insertBlockAfter('---\ntitle: x\n---\nBody\n', 0, { text: 'B' })).toBeNull();
  });
});

describe('readFrontMatter', () => {
  it('reads nothing when there is no front matter', () => {
    expect(readFrontMatter('# Title\n')).toEqual({ title: '', description: '', tags: '' });
  });

  it('reads plain values', () => {
    const source = '---\ntitle: Hello\ndescription: A page.\ntags: a, b\n---\nBody\n';
    expect(readFrontMatter(source)).toEqual({
      title: 'Hello',
      description: 'A page.',
      tags: 'a, b',
    });
  });

  it('unquotes double and single quoted values', () => {
    const source = "---\ntitle: \"A: B\"\ndescription: 'It''s here'\n---\n";
    expect(readFrontMatter(source)).toEqual({
      title: 'A: B',
      description: "It's here",
      tags: '',
    });
  });

  it('reads tags written as a block list or an inline list', () => {
    expect(readFrontMatter('---\ntags:\n  - one\n  - two\n---\n').tags).toBe('one, two');
    expect(readFrontMatter('---\ntags:\n  - one\n\n  - two\n---\n').tags).toBe('one, two');
    expect(readFrontMatter('---\ntags: [one, two]\n---\n').tags).toBe('one, two');
  });

  it('reads folded text', () => {
    const source = '---\ndescription: |\n  First line\n  second line\n---\n';
    expect(readFrontMatter(source).description).toBe('First line second line');
    for (const indicator of ['>-', '>+', '|-', '|+', '>2-', '>- # summary']) {
      const yaml = `---\ndescription: ${indicator}\n  First line\n  second line\n---\n`;
      expect(readFrontMatter(yaml).description, indicator).toBe('First line second line');
    }
    const multi = '---\ntitle: Kestrel\ndescription: >-\n  Para 1\n\n  Para 2\n---\nBody\n';
    expect(readFrontMatter(multi).description).toBe('Para 1 Para 2');
    expect(setFrontMatter(multi, { description: 'Updated' })).toBe(
      '---\ntitle: Kestrel\ndescription: Updated\n---\nBody\n',
    );
  });

  it('ignores keys it does not show', () => {
    const source = '---\npageType: how-to\ntitle: Kept\n---\n';
    expect(readFrontMatter(source)).toEqual({ title: 'Kept', description: '', tags: '' });
  });

  it('writes over a block list without leaving its items behind', () => {
    const source = '---\ntitle: T\ntags:\n  - one\n  - two\n---\nBody\n';
    const next = setFrontMatter(source, { tags: ['one', 'three'] });
    expect(next).toBe('---\ntitle: T\ntags: [one, three]\n---\nBody\n');
    expect(readFrontMatter(next).tags).toBe('one, three');
  });

  it('removes a key when cleared to empty string or empty list', () => {
    const source = '---\ntitle: T\ndescription: Old\ntags:\n  - one\n---\nBody\n';
    const next = setFrontMatter(source, { description: '', tags: [] });
    expect(next).toBe('---\ntitle: T\n---\nBody\n');
  });

  it('writes over folded text as one value', () => {
    const source = '---\ndescription: |\n  Line one\n  line two\n---\n';
    expect(setFrontMatter(source, { description: 'Short' })).toBe('---\ndescription: Short\n---\n');
  });
});
