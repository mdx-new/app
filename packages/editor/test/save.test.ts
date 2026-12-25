/** What the editor writes for each kind of edit, letter by letter. */
import type { Node as PageNode } from '@tiptap/pm/model';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { openPage, type PageFormat, pageSchema, readSnippet, savePage } from '../src/index.ts';

const schema = pageSchema();
const { nodes, marks } = schema;

/** Opens a page, makes one change and returns the saved text (or null when it was refused). */
function edit(
  source: string,
  change: (tr: Transaction, doc: PageNode) => Transaction,
  format: PageFormat = 'mdx',
) {
  const page = openPage(source, format, schema);
  const saved = savePage(page, change(EditorState.create({ doc: page.doc }).tr, page.doc).doc);
  return saved.ok ? saved.text : null;
}

/** The position just before the first occurrence of some words. */
function find(doc: PageNode, words: string): number {
  let at = -1;
  doc.descendants((node, pos) => {
    const inside = node.isTextblock
      ? node.textBetween(0, node.content.size, '', '\uFFFC').indexOf(words)
      : -1;
    if (at === -1 && inside !== -1) at = pos + 1 + inside;
  });
  if (at === -1) throw new Error(`"${words}" is not on the page`);
  return at;
}

const replace = (words: string, by: string) => (tr: Transaction, doc: PageNode) =>
  tr.insertText(by, find(doc, words), find(doc, words) + words.length);

const kinds = (source: string, format: PageFormat = 'mdx') => {
  const found: string[] = [];
  openPage(source, format, schema).doc.forEach((node) => {
    found.push(node.type.name);
  });
  return found;
};

describe('changing words', () => {
  it('keeps the way everything around them was typed', () => {
    const source = 'A *b*   __c__ &copy; \\* [d]( /e  "f" )\nnext line  \nlast\n';
    expect(edit(source, replace('next', 'new'))).toBe(source.replace('next', 'new'));
  });

  it('keeps Windows line endings, tabs and odd list markers', () => {
    const source = '# One\r\n\r\n*\tfirst\r\n*\tsecond\r\n\r\n3) third\r\n3) fourth\r\n';
    expect(edit(source, replace('second', '2nd'))).toBe(source.replace('second', '2nd'));
    expect(edit(source, replace('fourth', '4th'))).toBe(source.replace('fourth', '4th'));
  });

  it('keeps the padding of a table', () => {
    const source = '| Name   | Use |\n|:-------|----:|\n| `a\\|b` | one |\n| c      | two |\n';
    expect(edit(source, replace('two', '2'))).toBe(source.replace('two', '2'));
    expect(edit(source, replace('a|b', 'a|c'))).toBe(source.replace('a\\|b', 'a\\|c'));
  });

  it('keeps an indented component, its tags and its blank lines', () => {
    const source =
      '<Tabs>\n  <Tab title="npm"  data-x={1 > 0}>\n\n    Run it.\n\n    ```bash\n    npm i\n    ```\n  </Tab>\n  <Tab title="pnpm">Same.</Tab>\n</Tabs>\n';
    expect(edit(source, replace('Run it', 'Do it'))).toBe(source.replace('Run it', 'Do it'));
    expect(edit(source, replace('npm i', 'npm ci'))).toBe(source.replace('npm i', 'npm ci'));
    expect(edit(source, replace('Same', 'Also'))).toBe(source.replace('Same', 'Also'));
  });

  it('keeps an alert marker and the quote signs', () => {
    const source = '> [!WARNING]\n> Slow\n> down.\n>\n> Please.\n';
    expect(edit(source, replace('Please', 'Now'))).toBe(source.replace('Please', 'Now'));
    expect(edit(source, replace('Slow', 'Calm'))).toBe(source.replace('Slow', 'Calm'));
  });

  it('writes signs that would be read as formatting with a backslash, and no others', () => {
    expect(edit('One.\n', replace('One', 'snake_case, 2 * 3, a < b, *so*, {x}'))).toBe(
      'snake_case, 2 * 3, a \\< b, \\*so\\*, \\{x}.\n',
    );
    expect(edit('One.\n', replace('One', '# not a title'))).toBe('\\# not a title.\n');
    expect(edit('One.\n', replace('One', '1. not a list'))).toBe('1\\. not a list.\n');
  });
});

describe('formatting', () => {
  const mark =
    (words: string, name: string, attrs = {}) =>
    (tr: Transaction, doc: PageNode) =>
      tr.addMark(find(doc, words), find(doc, words) + words.length, marks[name]!.create(attrs));

  it('adds only the signs it needs', () => {
    expect(edit('Read the *whole* guide.\n', mark('guide', 'bold'))).toBe('Read the *whole* **guide**.\n');
    expect(edit('Read the guide.\n', mark('guide', 'link', { href: '/a (b' }))).toBe(
      'Read the [guide](</a (b>).\n',
    );
    expect(edit('Use a`b here.\n'.replace('`', '\\`'), mark('a`b', 'code'))).toBe('Use ``a`b`` here.\n');
  });

  it('leaves a space outside, where Markdown wants it', () => {
    expect(edit('one two three\n', mark('two ', 'bold'))).toBe('one **two** three\n');
  });

  it('copes with bold that ends in the middle of code or next to a sign', () => {
    expect(edit('see `abcd` now\n', mark('cd now', 'bold'))).toBe('see `ab`**`cd` now**\n');
    const text = edit('x(a)b\n', mark('(a)', 'bold'))!;
    let strong = '';
    openPage(text, 'mdx', schema).doc.descendants((node) => {
      if (node.marks.length > 0) strong += node.text;
    });
    expect(strong).toBe('(a)');
  });
});

describe('changing blocks', () => {
  const at = (doc: PageNode, index: number) => {
    let pos = 0;
    for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
    return pos;
  };

  it('writes a new list item like the ones beside it', () => {
    const add = (tr: Transaction, doc: PageNode) =>
      tr.insert(
        doc.child(0).nodeSize - 1,
        nodes.listItem!.create(null, nodes.paragraph!.create(null, schema.text('new'))),
      );
    expect(edit('*   a\n*   b\n\nEnd\n', add)).toBe('*   a\n*   b\n*   new\n\nEnd\n');
    expect(edit('1) a\n2) b\n\nEnd\n', add)).toBe('1) a\n2) b\n3) new\n\nEnd\n');
    expect(edit('1. a\n1. b\n\nEnd\n', add)).toBe('1. a\n1. b\n1. new\n\nEnd\n');
  });

  it('ticks a box and changes nothing else', () => {
    const tick = (tr: Transaction) => tr.setNodeAttribute(1, 'checked', true);
    expect(edit('- [ ] a\n- [ ]  b\n', tick)).toBe('- [x] a\n- [ ]  b\n');
  });

  it('changes a heading level without touching its words or its id', () => {
    const source = 'Hi\n\n##  Set *up* {#setup}\n';
    expect(edit(source, (tr, doc) => tr.setNodeAttribute(at(doc, 1), 'level', 3))).toBe(
      source.replace('##', '###'),
    );
  });

  it('moves a block with its own spelling', () => {
    const source = '# A\n\n__b__ *c*\n\nd\n';
    expect(
      edit(source, (tr, doc) => tr.delete(at(doc, 2), at(doc, 3)).insert(at(doc, 1), doc.child(2))),
    ).toBe('# A\n\nd\n\n__b__ *c*\n');
  });

  it('keeps both halves of a split paragraph as typed', () => {
    expect(edit('__a__ b. *c* d.\n', (tr, doc) => tr.split(find(doc, ' *c*'.replace(/\*/g, ''))))).toBe(
      '__a__ b.\n\n*c* d.\n',
    );
  });

  it('adds a row and a column to a table', () => {
    const cell = (type: string, text: string) => nodes[type]!.create(null, schema.text(text));
    const source = '| a | b |\n| :-- | --- |\n| 1 | 2 |\n\nEnd\n';
    const row = (tr: Transaction, doc: PageNode) =>
      tr.insert(
        doc.child(0).nodeSize - 1,
        nodes.tableRow!.create(null, [cell('tableCell', 'x|y'), nodes.tableCell!.create()]),
      );
    expect(edit(source, row)).toBe('| a | b |\n| :-- | --- |\n| 1 | 2 |\n| x\\|y |  |\n\nEnd\n');
  });

  it('writes a code fence long enough for the code inside it', () => {
    const code = nodes.codeBlock!.create({ info: 'md' }, schema.text('```\nx\n```'));
    expect(edit('One\n', (tr, doc) => tr.insert(doc.content.size, code))).toBe(
      'One\n\n````md\n```\nx\n```\n````\n',
    );
  });

  it('starts an empty page', () => {
    const add = (tr: Transaction) => tr.insertText('Hello', 1);
    expect(edit('', add)).toBe('Hello\n');
    expect(edit('\n', add)).toBe('\nHello\n');
  });
});

describe('protected blocks', () => {
  it('keeps what it does not understand as source', () => {
    expect(
      kinds('import X from "./x"\n\n<Chart data={rows} />\n\n{1 + 1}\n\n[a]: /b\n\nText <Chart /> here\n'),
    ).toEqual(['sourceBlock', 'sourceBlock', 'sourceBlock', 'sourceBlock', 'paragraph']);
    expect(kinds('<div align="center">\n<b>Hi</b>\n</div>\n\n<!-- note -->\n', 'md')).toEqual([
      'sourceBlock',
      'sourceBlock',
    ]);
  });

  it('never runs or drops an expression inside a sentence', () => {
    const source = 'Costs {price * 2} today, <Chart x={() => 1} /> too.\n';
    expect(edit(source, replace('today', 'now'))).toBe(source.replace('today', 'now'));
  });

  it('refuses a page it cannot read', () => {
    expect(() => openPage('<Callout>never closed\n', 'mdx', schema)).toThrow();
  });

  it('keeps heading ids inside code blocks unmasked even after inner backticks', () => {
    const source = '````txt\n```not-a-close\n## Heading {#id}\n````\n';
    expect(edit(source, replace('Heading', 'Title'))).toBe(source.replace('Heading', 'Title'));
  });

  it('preserves container prefixes when line 0 of nested code or source shifts', () => {
    const tab = '<Tab title="npm">\n  ```bash\n  npm i\n  ```\n</Tab>\n';
    expect(edit(tab, replace('npm i', '# install\nnpm i'))).toBe(
      '<Tab title="npm">\n  ```bash\n  # install\n  npm i\n  ```\n</Tab>\n',
    );
    const quote = '> <section>\n> <div>hi</div>\n> </section>\n';
    const page = openPage(quote, 'md', schema);
    const updated = savePage(
      page,
      EditorState.create({ doc: page.doc }).tr.setNodeAttribute(1, 'source', '<div>hi</div>\n</section>').doc,
    );
    expect(updated).toEqual({ ok: true, text: '> <div>hi</div>\n> </section>\n' });
  });

  it('accepts trailing spaces in code info, multi-digit markers, and tildes in alt text', () => {
    const code = '```ts\nconst a = 1;\n```\n';
    const codePage = openPage(code, 'mdx', schema);
    expect(
      savePage(codePage, EditorState.create({ doc: codePage.doc }).tr.setNodeAttribute(0, 'info', 'ts ').doc),
    ).toEqual({ ok: true, text: code });

    expect(edit('Hello.\n', replace('Hello', '2026. Happy'))).toBe('2026\\. Happy.\n');
    expect(edit('Hello.\n', replace('Hello', '10) Next'))).toBe('10\\) Next.\n');
    const digitsCode = '10`. foo`\n';
    expect(edit(digitsCode, replace('foo', 'bar'))).toBe('10`. bar`\n');

    const img = '![pic](a.png)\n';
    const imgPage = openPage(img, 'mdx', schema);
    expect(
      savePage(
        imgPage,
        EditorState.create({ doc: imgPage.doc }).tr.setNodeAttribute(1, 'alt', '~~old~~').doc,
      ),
    ).toEqual({ ok: true, text: '![\\~\\~old\\~\\~](a.png)\n' });
  });

  it('protects Hugo shortcodes and escapes < surgically without collapsing line breaks', () => {
    const hugo = '{{< note >}}\nFor brevity, read this.\n{{< /note >}}\n';
    const opened = openPage(hugo, 'md', schema);
    expect(opened.doc.firstChild!.firstChild!.type.name).toBe('inlineSource');
    expect(opened.doc.firstChild!.firstChild!.attrs.source).toBe('{{< note >}}');
    expect(edit(hugo, replace('brevity', 'clarity'), 'md')).toBe(hugo.replace('brevity', 'clarity'));
    expect(
      savePage(
        opened,
        EditorState.create({ doc: opened.doc }).tr.setNodeAttribute(1, 'source', '{{< warning >}}').doc,
      ),
    ).toEqual({ ok: true, text: hugo.replace('{{< note >}}', '{{< warning >}}') });

    // When a letter is typed right after a plain `<` with a closing `>`, only `<` is escaped
    // and the soft line break stays intact instead of rewriting the whole paragraph.
    const angle = 'a < b >\nnext line\n';
    expect(edit(angle, replace('< b', '<foo b'), 'md')).toBe('a \\<foo b >\nnext line\n');
  });

  it('reads edited source back in the context of the page', () => {
    const page = openPage('See [docs].\n\n[docs]: /docs\n', 'mdx', schema);
    const [block] = readSnippet('Now [docs] **bold**', page, schema);
    expect(block!.type.name).toBe('paragraph');
    expect(block!.child(1).type.name).toBe('inlineSource');
    expect(() => readSnippet('<Tab', page, schema)).toThrow();
  });
});
