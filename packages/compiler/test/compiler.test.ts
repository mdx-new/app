import { type Node, plainText } from '@mdxnew/content-model';
import { describe, expect, it } from 'vitest';
import { parsePage } from '../src/index.ts';
import { readLiteral } from '../src/literal.ts';

const mdx = (source: string, customComponents: string[] = []) =>
  parsePage(source, { file: 'docs/page.mdx', format: 'mdx', customComponents });
const md = (source: string) => parsePage(source, { file: 'docs/page.md', format: 'md' });
const find = (nodes: Node[], type: string): Node[] =>
  nodes.flatMap((n) => [...(n.type === type ? [n] : []), ...('children' in n ? find(n.children, type) : [])]);

describe('literal values', () => {
  it('reads plain data', () => {
    expect(readLiteral('[1, -2, "a", true, null, {k: `v`}]')).toEqual({
      ok: true,
      value: [1, -2, 'a', true, null, { k: 'v' }],
    });
  });

  it.each([
    'process.env.SECRET',
    'fetch("/x")',
    '1 + 1',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: this is the code being refused.
    '`a${b}`',
    '[...x]',
    '({ __proto__: {} })',
    '(() => 1)()',
    '"a", process.exit()',
    '/re/',
  ])('refuses %s', (code) => {
    expect(readLiteral(code).ok).toBe(false);
  });
});

describe('pages', () => {
  it('takes the title from front matter, else the first heading', () => {
    expect(mdx('---\ntitle: From front\n---\n\n# Heading\n\nText').title).toBe('From front');
    const page = mdx('# Heading\n\nText');
    expect(page.title).toBe('Heading');
    expect(find(page.tree.children, 'heading')).toHaveLength(0);
  });

  it('explains a misspelled front matter key with its line', () => {
    const { diagnostics } = mdx('---\ntitle: A\naudiance: staff\n---\n');
    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: 'front-matter-unknown-key',
        line: 3,
        hint: 'Did you mean "audience"?',
      }),
    ]);
  });

  it('gives headings stable, unique anchors and honours custom ones', () => {
    const page = mdx(
      '## Set up\n\n## Set up\n\n## Retries {#retry-policy}\n\n```\n## not a heading {#x}\n```\n',
    );
    expect(find(page.tree.children, 'heading').map((h) => h.type === 'heading' && h.id)).toEqual([
      'set-up',
      'set-up-1',
      'retry-policy',
    ]);
    expect(find(page.tree.children, 'code')[0]).toMatchObject({ value: '## not a heading {#x}' });
    expect(page.diagnostics).toEqual([]);
  });

  it('turns GitHub admonitions into callouts, in .md too', () => {
    const [callout] = md('> [!CAUTION]\n> Do not do **this**.').tree.children;
    expect(callout).toMatchObject({ type: 'component', name: 'Callout', props: { type: 'danger' } });
    expect(plainText(callout!).trim()).toBe('Do not do this.');
    expect(md('> just a quote').tree.children[0]?.type).toBe('blockquote');
  });

  it('accepts built-in components and Mintlify names', () => {
    const page = mdx(
      '<Warning>Careful</Warning>\n\n<CardGroup cols={2}>\n<Card title="A" href="/a">x</Card>\n</CardGroup>',
    );
    expect(page.diagnostics).toEqual([]);
    expect(page.tree.children[0]).toMatchObject({ name: 'Callout', props: { type: 'warning' } });
    expect(page.tree.children[1]).toMatchObject({ name: 'Cards', props: { cols: 2 } });
  });

  it('suggests the right name for an unknown component', () => {
    const { diagnostics } = mdx('Text\n\n<Callot>hi</Callot>');
    expect(diagnostics[0]).toMatchObject({
      code: 'unknown-component',
      line: 3,
      hint: 'Did you mean <Callout>?',
    });
  });

  it('allows components from the repository', () => {
    const page = mdx('<PriceTable plan="pro" seats={5} />', ['PriceTable']);
    expect(page.diagnostics).toEqual([]);
    expect(page.tree.children[0]).toMatchObject({ name: 'PriceTable', props: { plan: 'pro', seats: 5 } });
  });

  it.each([
    ['import x from "y"', 'import and export'],
    ['export const a = 1', 'import and export'],
    ['Value: {process.env.KEY}', 'is JavaScript'],
    ['<Card title={secret}>x</Card>', 'would need to run code'],
    ['<Card title="a" {...props}>x</Card>', 'spread'],
    ['<script>alert(1)</script>', 'not allowed'],
  ])('refuses code: %s', (source, message) => {
    const { diagnostics } = mdx(source);
    expect(diagnostics.some((d) => d.severity === 'error' && d.message.includes(message))).toBe(true);
  });

  it('drops comments and keeps literal text in braces', () => {
    const page = mdx('{/* hidden */}\n\nPrice: {"$5"}');
    expect(page.diagnostics).toEqual([]);
    expect(page.tree.children.map(plainText)).toEqual(['Price: $5']);
  });

  it('keeps safe HTML and leaves out handlers and styles', () => {
    const page = mdx('<div className="grid" onClick="x()" style="color:red">hi</div>');
    expect(page.tree.children[0]).toMatchObject({ name: 'div', props: { class: 'grid' } });
    expect(page.diagnostics.map((d) => d.code)).toEqual(['ignored-attribute', 'ignored-attribute']);
  });

  it('reports syntax errors with a line and a hint', () => {
    const { diagnostics } = mdx('Intro\n\n<!-- note -->');
    expect(diagnostics[0]).toMatchObject({ code: 'syntax', line: 3 });
    expect(diagnostics[0]?.hint).toContain('{/*');
  });

  it('resolves reference links and reads Image with a dark variant', () => {
    const page = mdx('[the guide][g]\n\n[g]: /guide\n\n<Image src="a.png" dark="a-dark.png" alt="Flow" />');
    expect(find(page.tree.children, 'link')[0]).toMatchObject({ url: '/guide' });
    expect(find(page.tree.children, 'image')[0]).toMatchObject({ darkUrl: 'a-dark.png', alt: 'Flow' });
  });

  it('parses math only when math is switched on', () => {
    const off = parsePage('Cost $5 and $10.\n\n$$\nx^2\n$$', { file: 'p.md', format: 'md' });
    expect(find(off.tree.children, 'inlineMath')).toHaveLength(0);
    expect(find(off.tree.children, 'math')).toHaveLength(0);

    const on = parsePage('Inline $x^2$.\n\n$$\n\\frac{a}{b}\n$$', {
      file: 'p.md',
      format: 'md',
      math: true,
    });
    expect(find(on.tree.children, 'inlineMath')).toMatchObject([{ value: 'x^2' }]);
    expect(find(on.tree.children, 'math')).toMatchObject([{ value: '\\frac{a}{b}' }]);
  });
});
