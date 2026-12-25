import { parsePage } from '@mdxnew/compiler';
import { describe, expect, it } from 'vitest';
import { parseCodeMeta } from '../src/code.ts';
import { renderBody } from '../src/index.ts';

const render = async (source: string, format: 'md' | 'mdx' = 'mdx') =>
  renderBody(parsePage(source, { file: 'p', format }).tree);

describe('raw HTML in Markdown', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href="  JaVaScRiPt:alert(1)">x</a>',
    '<a href="jav&#x61;script:alert(1)">x</a>',
    '<a href="jav\tascript:alert(1)">x</a>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '<svg onload=alert(1)>',
    '<div style="x" onclick="y()">z</div>',
    '<form action=/x><input name=p></form>',
    '<<script>script>alert(1)<</script>/script>',
    '<img src="a" alt="`<script>`">',
  ])('is harmless: %s', async (html) => {
    const { html: out } = await render(`${html}\n`, 'md');
    expect(out).not.toMatch(/<script|<svg|<form|<input|\son\w+=|javascript:|style=/i);
  });

  it('keeps tags that are split around Markdown balanced', async () => {
    const { html } = await render(
      '<details><summary>More</summary>\n\n**bold**\n\n</details>\n\n</div>\n',
      'md',
    );
    expect(html).toContain('<details><summary>More</summary>');
    expect(html).toContain('<strong>bold</strong></p></details>');
    expect(html).not.toContain('</div>');
  });

  it('closes what an author forgot to close', async () => {
    const { html } = await render('<div class="a">\n\ntext\n', 'md');
    expect(html.endsWith('</div>')).toBe(true);
  });
});

describe('pages', () => {
  it('escapes text and never turns it into tags', async () => {
    const { html } = await render('A `<b>` and \\<img onerror=1> here');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
  });

  it('lists headings for the table of contents, skipping hidden ones', async () => {
    const { headings, html } = await render(
      '## One\n\n<Accordion title="x">\n\n## Inside\n\n</Accordion>\n\n### Two',
    );
    expect(headings.map((h) => [h.depth, h.id])).toEqual([
      [2, 'one'],
      [3, 'two'],
    ]);
    expect(html).toContain('<h2 id="inside">');
    expect(html).toContain('class="anchor" href="#one"');
  });

  it('colors code with classes only, and marks lines', async () => {
    const { html } = await render(
      '```ts title="a.ts" {1}\nconst a = "x";\nlet b = 2; // [!code ++]\nold(); // [!code --]\n```',
    );
    expect(html).toContain('<span class="ds-code-title">a.ts</span>');
    expect(html).toContain('<span class="k">const</span>');
    expect(html).toContain('data-hl');
    expect(html).toContain('data-diff="+"');
    expect(html).not.toContain('[!code');
    expect(html).not.toContain('style=');
  });

  it('reads code block settings in the common styles', () => {
    expect(parseCodeMeta('title="x.js" showLineNumbers {2-4,7}')).toMatchObject({
      title: 'x.js',
      numbered: true,
    });
    expect([...parseCodeMeta('{2-4,7}').highlighted]).toEqual([2, 3, 4, 7]);
    expect(parseCodeMeta('[config.ts]').title).toBe('config.ts');
    expect(parseCodeMeta('npm').title).toBe('npm');
  });

  it('draws tabs that stay in step, and Mermaid placeholders', async () => {
    const result = await render(
      '<CodeGroup>\n\n```bash npm\nnpm i x\n```\n\n```bash pnpm\npnpm add x\n```\n\n</CodeGroup>\n\n```mermaid\ngraph TD; A-->B\n```',
    );
    expect(result.html).toContain('data-tabs="npm|pnpm"');
    expect(result.html).toContain('role="tablist"');
    expect(result.mermaid).toBe(true);
    expect(result.html).toContain('A--&#62;B');
  });

  it('shows a placeholder for a repository component that is not run', async () => {
    const tree = parsePage('<Price />', { file: 'p', format: 'mdx', customComponents: ['Price'] }).tree;
    expect((await renderBody(tree)).html).toContain('is not run in this build');
    expect((await renderBody(tree, { custom: () => '<b>$5</b>' })).html).toContain('<b>$5</b>');
  });

  it('turns a footnote into a note beside its line', async () => {
    const { html } = await render('Text[^a] more.\n\n[^a]: The *note*.');
    expect(html).toContain('aria-controls="note-a"');
    expect(html).toContain('<span class="dx-note" id="note-a" role="note">');
    expect(html).toContain('<em>note</em>');
    expect(html).not.toContain('class="docs-footnotes"');
  });

  it('keeps notes that cannot sit in the margin at the end', async () => {
    // A note referred to from a table, and one holding a list.
    const { html } = await render(
      '| A |\n| - |\n| x[^a] |\n\nText[^b].\n\n[^a]: In a table.\n\n[^b]: See:\n\n    - one',
    );
    expect(html).toContain('class="docs-footnotes"');
    expect(html).toContain('href="#fn-a"');
    expect(html).toContain('href="#fn-b"');
    expect(html).not.toContain('class="dx-note"');
  });

  it('keeps the prompt of a terminal block out of the command', async () => {
    const { html } = await render('```bash\n$ npm install\n```');
    expect(html).toContain('data-kind="terminal"');
    expect(html).toContain('<span class="prompt" aria-hidden="true">$ </span>');
    expect(html).toContain('<span class="ds-code-title">Terminal</span>');
  });

  it('folds a very long code block', async () => {
    const { html } = await render(`\`\`\`js\n${'x();\n'.repeat(40)}\`\`\``);
    expect(html).toContain('ds-code--long');
    expect(html).toContain('Show all 40 lines');
  });

  it('renders math as MathML with its TeX annotation, and falls back to code on invalid TeX', async () => {
    const tree = parsePage('Inline $x^2$.\n\n$$\n\\frac{a}{b}\n$$\n\n$\\badcommand{$', {
      file: 'p.md',
      format: 'md',
      math: true,
    }).tree;
    const { html } = await renderBody(tree);
    expect(html).toContain('<span class="docs-math"><math>');
    expect(html).toContain('<div class="docs-math" tabindex="0" role="group" aria-label="Formula"><math');
    expect(html).toContain('<annotation encoding="application/x-tex">x^2</annotation>');
    expect(html).toContain('<annotation encoding="application/x-tex">\\frac{a}{b}</annotation>');
    expect(html).toContain('<code>\\badcommand{</code>');
  });
});
