/** The Markdown dialect: Material's syntax in, ordinary Markdown out. */
import { describe, expect, it } from 'vitest';
import { convertMarkdown, needsMdx, toMdx } from '../src/markdown.ts';
import type { ImportReport } from '../src/report.ts';

function report(): ImportReport {
  return {
    tool: 'MkDocs',
    source: '/from',
    target: '/to',
    pages: 0,
    assets: 0,
    converted: {},
    skipped: [],
    warnings: [],
  };
}

function convert(
  text: string,
  read?: (relative: string) => string | null,
): { text: string; report: ImportReport } {
  const one = report();
  return { text: convertMarkdown(text, { file: 'page.md', read, report: one }), report: one };
}

describe('admonitions', () => {
  it('turns !!! into a callout, keeping the title and the content', () => {
    const { text } = convert(
      ['!!! note "Good to know"', '    First line.', '', '    Second line.'].join('\n'),
    );
    expect(text).toBe(
      ['> [!NOTE]', '> **Good to know**', '>', '> First line.', '>', '> Second line.'].join('\n'),
    );
  });

  it('maps the Material types onto the five callout kinds', () => {
    const kinds = (type: string) => convert(`!!! ${type}\n    x`).text.split('\n')[0];
    expect(kinds('tip')).toBe('> [!TIP]');
    expect(kinds('success')).toBe('> [!TIP]');
    expect(kinds('info')).toBe('> [!NOTE]');
    expect(kinds('warning')).toBe('> [!WARNING]');
    expect(kinds('danger')).toBe('> [!CAUTION]');
    expect(kinds('unknown-kind')).toBe('> [!NOTE]');
  });

  it('turns a collapsible block into a callout and says it no longer folds', () => {
    const { text, report: one } = convert('??? warning "Careful"\n    Body.');
    expect(text).toBe(['> [!WARNING]', '> **Careful**', '>', '> Body.'].join('\n'));
    expect(one.warnings.map((entry) => entry.message).join()).toContain('no longer folds');
  });

  it('keeps a nested admonition inside its parent', () => {
    const { text } = convert(['!!! note', '    Outer.', '', '    !!! tip', '        Inner.'].join('\n'));
    expect(text).toContain('> Outer.');
    expect(text).toContain('> > [!TIP]');
    expect(text).toContain('> > Inner.');
  });

  it('leaves an admonition inside a code fence alone', () => {
    const source = ['```', '!!! note', '    not an admonition', '```'].join('\n');
    expect(convert(source).text).toBe(source);
  });

  it('keeps an admonition inside a list item, at the item indentation', () => {
    const { text } = convert(['1. one', '2. two', '   !!! note', '       body', '3. three'].join('\n'));
    expect(text).toBe(['1. one', '2. two', '   > [!NOTE]', '   > body', '3. three'].join('\n'));
  });
});

describe('content tabs', () => {
  it('turns === groups into Tabs, and needs .mdx for them', () => {
    const source = ['=== "Node"', '    npm install', '', '=== "Python"', '    pip install'].join('\n');
    const { text } = convert(source);
    expect(text).toContain('<Tabs>');
    expect(text).toContain('<Tab title="Node">');
    expect(text).toContain('npm install');
    expect(text).toContain('<Tab title="Python">');
    expect(text.trimEnd().endsWith('</Tabs>')).toBe(true);
    expect(needsMdx(text)).toBe(true);
  });

  it('keeps a code fence inside a tab', () => {
    const source = ['=== "Node"', '    ```js', '    const x = 1;', '    ```'].join('\n');
    const { text } = convert(source);
    expect(text).toContain('```js');
    expect(text).toContain('const x = 1;');
  });

  it('falls back to labeled sections when tabs are not allowed', () => {
    const one = report();
    const text = convertMarkdown(['=== "Node"', '    one', '', '=== "Python"', '    two'].join('\n'), {
      file: 'page.md',
      report: one,
      tabs: false,
    });
    expect(text).not.toContain('<Tabs>');
    expect(text).toContain('**Node**');
    expect(text).toContain('**Python**');
  });

  it('keeps a tab group inside a list item, at the item indentation', () => {
    const { text } = convert(['- item', '  === "One"', '      body'].join('\n'));
    expect(text).toContain('  <Tabs>');
    expect(text).toContain('  <Tab title="One">');
    expect(text).toContain('  body');
    expect(text).not.toMatch(/^<Tabs>/m);
  });
});

describe('other syntax', () => {
  it('drops a heading attribute list and says an anchor may break', () => {
    const { text, report: one } = convert('## Install { #install .md-button }');
    expect(text).toBe('## Install');
    expect(one.warnings[0]?.message).toContain('anchor');
  });

  it('turns key combinations into keycaps', () => {
    expect(convert('Press ++ctrl+alt+del++ now.').text).toBe(
      'Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Del</kbd> now.',
    );
  });

  it('turns mark, caret and tilde into ordinary HTML', () => {
    expect(convert('==marked== and ^^inserted^^ and H~2~O').text).toBe(
      '<mark>marked</mark> and <ins>inserted</ins> and H<sub>2</sub>O',
    );
  });

  it('does not touch inline formatting inside a code span', () => {
    expect(convert('`H~2~O` and `==x==` and `++ctrl++` and H~2~O').text).toBe(
      '`H~2~O` and `==x==` and `++ctrl++` and H<sub>2</sub>O',
    );
  });

  it('shows critic changes in view mode', () => {
    expect(convert('{--old--} {++new++} {~~a~>b~~}').text).toBe(
      '<del>old</del> <ins>new</ins> <del>a</del><ins>b</ins>',
    );
    expect(convert('before {~~one~>two~~} after').text).toBe('before <del>one</del><ins>two</ins> after');
  });

  it('reads a long run of critic markers quickly', () => {
    const line = `{~~${'~>'.repeat(100_000)}`;
    const started = performance.now();
    const { text } = convert(line);
    expect(performance.now() - started).toBeLessThan(2000);
    // No closing marker, so nothing is read as a change.
    expect(text).not.toContain('<del>');
    expect(text).not.toContain('<ins>');
  });

  it('leaves admonitions and tabs inside an indented code block alone', () => {
    const source = ['Text.', '', '    !!! note', '        code', '', '    === "Tab"', '        code'];
    const { text } = convert(source.join('\n'));
    expect(text).toBe(source.join('\n'));
    // The code block ends at the first line that is not indented.
    expect(convert([...source, '', '!!! tip', '    real'].join('\n')).text).toContain('> [!TIP]');
  });

  it('does not close a fence on a line that has an info string', () => {
    const source = ['```js', '!!! note', '```python', '<br>', '```', '!!! tip', '    real'].join('\n');
    const { text } = convert(source);
    expect(text).not.toContain('> [!NOTE]');
    expect(text).toContain('> [!TIP]');
  });

  it('inlines a snippet, and reports one it cannot find', () => {
    const read = (name: string) => (name === 'part.md' ? 'Included text.' : null);
    expect(convert('Before\n--8<-- "part.md"\nAfter', read).text).toContain('Included text.');
    const missing = convert('--8<-- "gone.md"', read);
    expect(missing.text).toContain('missing snippet');
    expect(missing.report.skipped[0]?.message).toContain('gone.md');
  });

  it('comments out a generated mkdocstrings section and reports it', () => {
    const { text, report: one } = convert('::: my_package.MyClass');
    expect(text).toContain('generated section left out');
    expect(one.skipped).toHaveLength(1);
  });

  it('says when Jinja or icon shortcodes were left as text', () => {
    const { report: one } = convert('{% if x %}hi{% endif %} :material-check:');
    const messages = one.warnings.map((entry) => entry.message).join(' ');
    expect(messages).toContain('Jinja');
    expect(messages).toContain('icon');
  });
});

describe('making a page safe for MDX', () => {
  it('escapes a literal brace outside code, and leaves code alone', () => {
    const text = toMdx('Use {name} here, but `{name}` stays.');
    expect(text).toBe('Use \\{name\\} here, but `{name}` stays.');
  });

  it('turns an HTML comment into a JSX comment, also over several lines', () => {
    expect(toMdx('<!-- one -->')).toBe('{/* one */}');
    expect(toMdx(['<!-- a', 'b -->', 'after'].join('\n'))).toBe(['{/* a', 'b */}', 'after'].join('\n'));
  });

  it('closes void tags', () => {
    expect(toMdx('Text <img src="x.png"> and <br> here')).toBe('Text <img src="x.png" /> and <br /> here');
  });

  it('does not rewrite void tags or comments inside a code span', () => {
    expect(toMdx('`<br>` and `<img src="x">` and `<!-- c -->`')).toBe(
      '`<br>` and `<img src="x">` and `<!-- c -->`',
    );
    expect(toMdx('`<br>` and <br>')).toBe('`<br>` and <br />');
  });

  it('does not escape braces inside a quoted JSX attribute', () => {
    expect(toMdx('<Tab title="Python {3.12}">')).toBe('<Tab title="Python {3.12}">');
    expect(toMdx('<img alt="{x}">')).toBe('<img alt="{x}" />');
    expect(toMdx('Use {name}')).toBe('Use \\{name\\}');
  });

  it('leaves front matter alone, even when the page becomes MDX', () => {
    const source = ['---', 'title: Config {env}', 'description: "a {b}"', '---', 'Body {x}'].join('\n');
    expect(toMdx(source)).toBe(
      ['---', 'title: Config {env}', 'description: "a {b}"', '---', 'Body \\{x\\}'].join('\n'),
    );
  });

  it('leaves a code fence exactly as it was', () => {
    const source = ['```html', '<!-- comment --> <img src="x"> {brace}', '```'].join('\n');
    expect(toMdx(source)).toBe(source);
  });

  it('does not close a fence on a line that has an info string', () => {
    const source = ['```js', '<br>', '```python', '<br>', '```'].join('\n');
    expect(toMdx(source)).toBe(source);
  });

  it('leaves braces inside formulas alone when math is enabled, and recognizes Callout/Accordion as MDX', () => {
    const source = ['Inline $x^{2}$ and {literal}.', '', '$$', '\\frac{a}{b}', '$$'].join('\n');
    expect(toMdx(source, { math: true })).toBe(
      ['Inline $x^{2}$ and \\{literal\\}.', '', '$$', '\\frac{a}{b}', '$$'].join('\n'),
    );
    expect(needsMdx('<Callout type="note">Hi</Callout>')).toBe(true);
    expect(needsMdx('<Accordion title="More">Body</Accordion>')).toBe(true);
    expect(toMdx('Safe\\{Core\\} and {/* note */} and <Cards cols={2}>')).toBe(
      'Safe\\{Core\\} and {/* note */} and <Cards cols={2}>',
    );
  });
});

describe('shapes from real projects', () => {
  it('reads a table rule quickly, and still warns about a real shortcode', () => {
    const rule = '| :---------------- | :---------------------------------------------- |';
    const started = performance.now();
    const { text, report: one } = convert(rule);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(text).toBe(rule);
    expect(one.warnings).toHaveLength(0);
    expect(
      convert(':material-alert:')
        .report.warnings.map((entry) => entry.message)
        .join(),
    ).toContain('shortcode');
  });

  it('reads an admonition type whatever its case', () => {
    const { text } = convert('!!! Warning\n    Body.');
    expect(text.split('\n')[0]).toBe('> [!WARNING]');
  });

  it('converts an admonition inside a blockquote, keeping the quote', () => {
    const { text } = convert(['> !!! note "Title"', '>     Body.'].join('\n'));
    expect(text).toBe(['> > [!NOTE]', '> > **Title**', '> >', '> > Body.'].join('\n'));
  });

  it('does not nest JSX comments around HTML comments or escape trailing heading ids', () => {
    const source = [
      '{/* <!-- vale off --> */}',
      '### Country flag <small>optional</small> {#country-flag}',
      'Plain {value} and <!-- note -->.',
    ].join('\n');
    expect(toMdx(source)).toBe(
      [
        '{/* <!-- vale off --> */}',
        '### Country flag <small>optional</small> {#country-flag}',
        'Plain \\{value\\} and {/* note */}.',
      ].join('\n'),
    );
  });

  it('keeps multi-line JSX comments intact without escaping their opener', () => {
    const source = ['{/* multi', '<!-- vale off -->', 'line */}\nAfter {x}.'].join('\n');
    expect(toMdx(source)).toBe(['{/* multi', '<!-- vale off -->', 'line */}\nAfter \\{x\\}.'].join('\n'));
  });

  it('neutralizes */ inside backticks within HTML comments without touching real code spans', () => {
    expect(toMdx('<!-- md:default `*/mkdocs.yml` -->')).toBe('{/* md:default `* /mkdocs.yml` */}');
    expect(toMdx('Write `<!-- keep -->` literally.')).toBe('Write `<!-- keep -->` literally.');
  });
});
