/** The block-aware Python-Markdown converter: nested blocks, includes, math and extensions. */
import { describe, expect, it } from 'vitest';
import { convertPythonMarkdown, expandIncludes } from '../src/python-markdown.ts';
import type { ImportReport } from '../src/report.ts';

function freshReport(): ImportReport {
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
  source: string,
  options: {
    read?: (name: string) => string | null;
    extensions?: string[];
    annotateAll?: boolean;
    dedentSubsections?: boolean;
    unicodeSlugs?: boolean;
    components?: boolean;
  } = {},
) {
  const report = freshReport();
  const extensions = options.extensions ? new Set(options.extensions) : undefined;
  const ctx = {
    file: 'page.md',
    report,
    read: options.read,
    extensions,
    annotateAll: options.annotateAll,
    dedentSubsections: options.dedentSubsections,
    unicodeSlugs: options.unicodeSlugs,
    components: options.components,
  };
  const expanded = expandIncludes(source, ctx);
  return { text: convertPythonMarkdown(expanded, ctx), report };
}

describe('block-aware admonitions, folds and tabs', () => {
  it('keeps an admonition, fold and tab inside a list item instead of turning them into code', () => {
    const source = [
      '1. First step',
      '',
      '    !!! warning "Careful"',
      '        Watch out.',
      '',
      '    ???+ note "More"',
      '        Details here.',
      '',
      '    === "CLI"',
      '        ```bash',
      '        echo hi',
      '        ```',
      '',
      '    === "API"',
      '        Call it.',
    ].join('\n');
    const { text } = convert(source);
    expect(text).toContain('<Callout type="warning" title="Careful">');
    expect(text).toContain('<Accordion title="More" open>');
    expect(text).toContain('<Tabs>');
    expect(text).toContain('<Tab title="CLI">');
    expect(text).toContain('echo hi');
    expect(text).not.toContain('!!! warning');
    expect(text).not.toContain('=== "CLI"');
  });

  it('preserves the original label for non-standard admonition types and hides empty titles', () => {
    expect(convert('!!! hint\n    Helpful.').text).toContain('<Callout type="tip" title="Hint">');
    expect(convert('!!! info ""\n    Quiet.').text).toContain('> [!NOTE]\n> Quiet.');
  });

  it('falls back to plain Markdown and <details> when components are disabled', () => {
    const source = [
      '!!! note "Heads up"',
      '    Body.',
      '',
      '??? tip "Expand"',
      '    Hidden.',
      '',
      '=== "One"',
      '    First.',
    ].join('\n');
    const { text } = convert(source, { components: false });
    expect(text).not.toContain('<Callout');
    expect(text).not.toContain('<Accordion');
    expect(text).not.toContain('<Tabs>');
    expect(text).toContain('> [!NOTE]');
    expect(text).toContain('<details>');
    expect(text).toContain('<summary>Expand</summary>');
    expect(text).toContain('**One**');
  });

  it('splits tab groups on ===! and strips HTML tags from tab labels', () => {
    const source = [
      '=== "Slower <small>smaller</small>"',
      '    One.',
      '',
      '===! "Separate"',
      '    Two.',
    ].join('\n');
    const { text } = convert(source);
    expect(text.match(/<Tabs>/g)).toHaveLength(2);
    expect(text).toContain('<Tab title="Slower smaller">');
    expect(text).toContain('<Tab title="Separate">');
  });

  it('handles pymdownx.blocks /// syntax without eating prose that looks like a key', () => {
    const source = [
      '/// admonition | Notice',
      '    type: warning',
      '    Note: keep this line.',
      '///',
      '',
      '/// tab | First',
      'Alpha.',
      '///',
      '',
      '/// tab | Second',
      'Beta.',
      '///',
    ].join('\n');
    const { text } = convert(source);
    expect(text).toContain('<Callout type="warning" title="Notice">');
    expect(text).toContain('Note: keep this line.');
    expect(text).toContain('<Tabs>');
    expect(text).toContain('<Tab title="First">');
    expect(text).toContain('<Tab title="Second">');
  });
});

describe('includes and code fences', () => {
  it('expands snippet ranges, named sections, block delimiters and skips commented entries', () => {
    const files: Record<string, string> = {
      'code.py': ['# --8<-- [start:core]', 'x = 1', 'y = 2', '# --8<-- [end:core]', 'z = 3'].join('\n'),
      'a.md': 'Alpha.',
      'b.md': 'Beta.',
    };
    const source = [
      '```py',
      '--8<-- "code.py:core"',
      '```',
      '',
      '--8<--',
      'a.md',
      ';ignored.md',
      '--8<--',
      '',
      '--8<--',
      'b.md',
      '--8<--',
      '',
      ';--8<-- "literal.md"',
      '',
      '{* code.py ln[2:3] hl[2] *}',
    ].join('\n');
    const { text } = convert(source, {
      read: (name) => files[name] ?? null,
      extensions: ['pymdownx.snippets', 'markdown_include_variants'],
    });
    expect(text).toContain('x = 1\ny = 2');
    expect(text).not.toContain('start:core');
    expect(text).toContain('Alpha.');
    expect(text).toContain('Beta.');
    expect(text).toContain('--8<-- "literal.md"');
    expect(text).toContain('```py {2}');
  });

  it('does not expand includes for extensions that are not enabled', () => {
    const source = '{* a.py *}\n--8<-- "a.md"\n{!b.md!}';
    const { text } = convert(source, { read: () => 'SHOULD NOT APPEAR', extensions: [] });
    expect(text).toBe(source);
  });

  it('normalizes code fence options and strips code annotations when enabled', () => {
    const source = ['```title="requirements.txt" hl_lines="2 4" linenums="1"', 'a', 'b # (1)!', '```'].join(
      '\n',
    );
    const { text } = convert(source, { annotateAll: true });
    expect(text).toContain('```text title="requirements.txt" {2,4} showLineNumbers');
    expect(text).toContain('b # (1)');
    expect(text).not.toContain('(1)!');
  });
});

describe('math, inline extensions, HTML and headings', () => {
  it('converts TeX delimiters and keeps math untouched by caret/tilde/mark rules', () => {
    const source = [
      'Inline \\(x^2 + y_1^2\\) and $a^b + c^d$ and ==mark==.',
      '',
      '\\[',
      '  \\frac{1}{2}',
      '\\]',
    ].join('\n');
    const { text } = convert(source, {
      extensions: ['pymdownx.arithmatex', 'pymdownx.caret', 'pymdownx.mark'],
    });
    expect(text).toContain('$x^2 + y_1^2$');
    expect(text).toContain('$a^b + c^d$');
    expect(text).not.toContain('<sup>');
    expect(text).toContain('<mark>mark</mark>');
    expect(text).toContain('$$\n\\frac{1}{2}\n$$');
  });

  it('leaves prices, carets and marks alone when extensions are off', () => {
    const { text } = convert('Costs $5 to $10, x^2^, ==plain==.', { extensions: [] });
    expect(text).toBe('Costs $5 to $10, x^2^, ==plain==.');
  });

  it('converts definition lists, md_in_html, keys, critic, CJK bold and attr_list', () => {
    const source = [
      '<div class="grid" markdown>',
      '  **「重点」**词',
      '</div>',
      '',
      'Term',
      ':   Meaning.',
      '',
      'Press ++ctrl+enter++, ==hi==, {~~old~>new~~}.',
      '',
      '![pic](a.png){ width=200 }',
    ].join('\n');
    const { text } = convert(source, {
      extensions: [
        'md_in_html',
        'def_list',
        'pymdownx.keys',
        'pymdownx.mark',
        'pymdownx.critic',
        'attr_list',
      ],
    });
    expect(text).toContain('<strong>「重点」</strong>词');
    expect(text).toContain('<dl>');
    expect(text).toContain('<dt>\n\nTerm\n\n</dt>');
    expect(text).toContain('<kbd>Ctrl</kbd>+<kbd>Enter</kbd>');
    expect(convert('Use ++up+down++.', { extensions: ['pymdownx.keys'] }).text).toContain(
      '<kbd>Up</kbd>+<kbd>Down</kbd>',
    );
    expect(text).toContain('<del>old</del><ins>new</ins>');
    expect(text).toContain('<img src="a.png" alt="pic" width="200" />');
  });

  it('preserves heading ids only when valid and differing from our slug', () => {
    const { text } = convert('## Foo\n\n## Foo\n\n## Bar { #custom-bar }\n\n## Bad { #a:b }');
    expect(text).toContain('## Foo\n\n## Foo {#foo_1}');
    expect(text).toContain('## Bar {#custom-bar}');
    expect(text).not.toContain('{#a:b}');
  });

  it('keeps consecutive GitHub alerts separated by a blank line as separate callouts', () => {
    const source = ['> [!NOTE]', '> First note.', '', '> [!WARNING]', '> Second warning.'].join('\n');
    const { text } = convert(source);
    expect(text).toContain('> [!NOTE]\n> First note.');
    expect(text).toContain('> [!WARNING]\n> Second warning.');
    expect(text).not.toContain('> [!WARNING]\n> Second warning.\n> >');
    expect(text).not.toMatch(/>\s*>\s*\[!WARNING\]/);
  });

  it('does not rewrite arrows inside HTML comments and preserves quotes inside admonition titles', () => {
    const source = [
      '#### <!-- md:setting config.enabled -->',
      '',
      '!!! info "See [docs](https://example.com){target="_blank"} for details."',
      '    Body.',
      '',
      '<center>',
      '![Diagram](a.png)',
      '</center>',
    ].join('\n');
    const { text } = convert(source, { extensions: ['pymdownx.smartsymbols'] });
    expect(text).toContain('<!-- md:setting config.enabled -->');
    expect(text).not.toContain('→');
    expect(text).toContain('target="_blank"');
    expect(text).not.toContain('<center>');
    expect(text).toContain('![Diagram](a.png)');
  });

  it('respects dedentSubsections and unicodeSlugs flags', () => {
    const files: Record<string, string> = {
      'sample.py': ['# --8<-- [start:fn]', '    x = 1', '    y = 2', '# --8<-- [end:fn]'].join('\n'),
    };
    const raw = '```py\n--8<-- "sample.py:fn"\n```';
    const kept = convert(raw, {
      read: (name) => files[name] ?? null,
      extensions: ['pymdownx.snippets'],
    });
    const dedented = convert(raw, {
      read: (name) => files[name] ?? null,
      extensions: ['pymdownx.snippets'],
      dedentSubsections: true,
    });
    expect(kept.text).toContain('    x = 1');
    expect(dedented.text).toContain('\nx = 1\n');
    expect(convert('## 简介\n\n## 简介', { unicodeSlugs: true }).text).toBe('## 简介\n\n## 简介 {#简介_1}\n');
    expect(convert('## 简介 - Overview', { unicodeSlugs: true }).text).toContain('{#简介-overview}');
  });

  it('handles negative snippet bounds, trailing text after </center>, and quotes after alerts', () => {
    const files: Record<string, string> = { 'lines.txt': 'a\nb\nc\nd\n' };
    expect(
      convert('--8<-- "lines.txt:1:-2"', {
        read: (name) => files[name] ?? null,
        extensions: ['pymdownx.snippets'],
      }).text,
    ).toBe('a\nb\nc');
    expect(
      convert('--8<-- "lines.txt:-"', {
        read: (name) => files[name] ?? null,
        extensions: ['pymdownx.snippets'],
      }).text,
    ).toBe('');
    expect(convert('<center>middle</center> trailing').text).toContain('middle\ntrailing');
    const separated = convert(['> [!NOTE]', '> Alert body.', '', '> Ordinary quote.'].join('\n')).text;
    expect(separated).toContain('> [!NOTE]\n> Alert body.\n\n> Ordinary quote.');
  });

  it('keeps tab footnote refs, strips attribute lists in admonition titles, and preserves fenced blocks inside div', () => {
    const source = [
      '=== "C++[^ref1]"',
      '    Code.',
      '',
      '!!! info "See [docs](https://example.com){target=\'_blank\'}."',
      '    Body.',
      '',
      '<div class="termy">',
      '',
      '```console',
      '$ echo hi',
      '```',
      '',
      '</div>',
      '',
      '[^ref1]: Source note.',
    ].join('\n');
    const { text } = convert(source);
    expect(text).toContain('<Tab title="C++">');
    expect(text).toContain('[^ref1]\n\n</Tab>');
    expect(text).not.toContain("{target='_blank'}");
    expect(text).toContain('<div class="termy">\n\n```console\n$ echo hi\n```\n\n</div>');
  });

  it('does not treat escaped brackets inside links or titles as inline math', () => {
    const source = [
      '???+ note "[\\[TAG\\] Title](https://example.com)[^n1]"',
      '    Body.',
      '',
      '[^n1]: Note.',
    ].join('\n');
    const { text } = convert(source, { extensions: ['pymdownx.arithmatex', 'pymdownx.details'] });
    expect(text).not.toContain('$$TAG$$');
    expect(text).toContain('[\\[TAG\\] Title](https://example.com)');
    expect(text).toContain('[^n1]');
  });
});
