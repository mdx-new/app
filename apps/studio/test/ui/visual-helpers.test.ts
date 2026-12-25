import { openPage, pageSchema } from '@mdxnew/editor';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { createHistory, recordHistory, redoHistory, undoHistory } from '../../src/ui/page-history.ts';
import {
  deleteBlockAtPos,
  joinHeadAndBody,
  labelForSource,
  moveSiblingBlock,
  safeLinkError,
  slashQueryAt,
  snippetToNodes,
  splitHeadParts,
  summarizeTagProps,
  validateInlineSource,
  validateSourceBlock,
} from '../../src/ui/visual-helpers.ts';

const schema = pageSchema();

describe('labelForSource', () => {
  it('names common protected block kinds clearly', () => {
    expect(labelForSource('import Foo from "./foo"')).toBe('Import');
    expect(labelForSource('export const x = 1')).toBe('Export');
    expect(labelForSource('{count + 1}')).toBe('Expression');
    expect(labelForSource('<!-- note -->')).toBe('Comment');
    expect(labelForSource('[docs]: /docs')).toBe('Link definition');
    expect(labelForSource('[^1]: note')).toBe('Footnote definition');
    expect(labelForSource('<div class="x">hi</div>')).toBe('HTML');
    expect(labelForSource('<Chart data={rows} />')).toBe('Custom component');
    expect(labelForSource('???')).toBe('Protected source');
  });
});

describe('validateSourceBlock and validateInlineSource', () => {
  it('accepts valid source and rejects empty or broken MDX', () => {
    const page = openPage('See [docs].\n\n[docs]: /docs\n', 'mdx', schema);
    const ok = validateSourceBlock('<Chart data={rows} />', page, schema);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.verbatim).toBe(true);

    const converted = validateSourceBlock('## Fixed heading', page, schema);
    expect(converted.ok).toBe(true);
    if (converted.ok) expect(converted.verbatim).toBe(false);

    expect(validateSourceBlock('   ', page, schema).ok).toBe(false);
    expect(validateSourceBlock('<Tab title="unclosed"', page, schema).ok).toBe(false);
  });

  it('validates inline source without allowing block breaks or unsafe atom drift', () => {
    const page = openPage('Hello {name}.\n', 'mdx', schema);
    const expr = validateInlineSource('{name}', page, schema);
    expect(expr.ok && expr.verbatim).toBe(true);
    const id = validateInlineSource('{#setup}', page, schema, 'heading');
    expect(id.ok && id.verbatim).toBe(true);
    expect(validateInlineSource('{#setup}', page, schema, 'paragraph').ok).toBe(false);
    const plain = validateInlineSource('plain text', page, schema);
    expect(plain.ok && !plain.verbatim).toBe(true);
    expect(validateInlineSource('a\nb', page, schema).ok).toBe(false);
    expect(validateInlineSource('a\n\nb', page, schema).ok).toBe(false);
    expect(validateInlineSource('', page, schema).ok).toBe(false);
    expect(validateInlineSource('a | b', page, schema, 'cell').ok).toBe(false);
  });

  it('converts insert templates into real nodes', () => {
    const page = openPage('Start\n', 'mdx', schema);
    const callout = snippetToNodes(
      '<Callout type="warning" title="Rate limits">Slow down.</Callout>',
      page,
      schema,
    );
    expect(callout?.[0]?.type.name).toBe('component');
    const alert = snippetToNodes('> [!NOTE]\n> Worth knowing.', page, schema);
    expect(alert?.[0]?.type.name).toBe('alert');
    const table = snippetToNodes('| A | B |\n| --- | --- |\n| 1 | 2 |', page, schema);
    expect(table?.[0]?.type.name).toBe('table');
  });
});

describe('safeLinkError', () => {
  it('allows web, mail, and relative paths while rejecting script and data schemes', () => {
    expect(safeLinkError('https://example.com')).toBeNull();
    expect(safeLinkError('mailto:hi@example.com')).toBeNull();
    expect(safeLinkError('/docs/start')).toBeNull();
    expect(safeLinkError('#heading')).toBeNull();
    expect(safeLinkError('javascript:alert(1)')).not.toBeNull();
    expect(safeLinkError('data:text/html,<script>')).not.toBeNull();
    expect(safeLinkError('mailto:hi@example.com', { allowMailto: false })).not.toBeNull();
    expect(safeLinkError('   ')).not.toBeNull();
  });
});

describe('summarizeTagProps', () => {
  it('keeps at most two plain prop values for the header summary', () => {
    expect(
      summarizeTagProps([
        { name: 'type', value: 'warning' },
        { name: 'title', value: 'Rate limits' },
        { name: 'icon', value: 'alert' },
      ]),
    ).toBe('warning · Rate limits');
    expect(
      summarizeTagProps([
        { name: 'data', value: null },
        { name: 'open', value: true },
      ]),
    ).toBe('open');
  });
});

describe('block moves and deletes', () => {
  it('swaps sibling blocks up and down cleanly', () => {
    const page = openPage('First\n\nSecond\n\nThird\n', 'mdx', schema);
    const state = EditorState.create({ doc: page.doc });
    const posSecond = page.doc.child(0).nodeSize + 1;
    const up = moveSiblingBlock(state, posSecond, -1, true)!;
    expect(up.doc.child(0).textContent).toBe('Second');
    expect(up.doc.child(1).textContent).toBe('First');

    const down = moveSiblingBlock(EditorState.create({ doc: up.doc }), 1, 1, true)!;
    expect(down.doc.child(0).textContent).toBe('First');
    expect(down.doc.child(1).textContent).toBe('Second');
  });

  it('keeps an empty paragraph when deleting the only block', () => {
    const page = openPage('Only\n', 'mdx', schema);
    const state = EditorState.create({ doc: page.doc });
    const tr = deleteBlockAtPos(state, 1, true)!;
    expect(tr.doc.childCount).toBe(1);
    expect(tr.doc.child(0).type.name).toBe('paragraph');
    expect(tr.doc.child(0).textContent).toBe('');
  });
});

describe('slashQueryAt', () => {
  const stateWith = (source: string, find: string) => {
    const page = openPage(source, 'mdx', schema);
    const state = EditorState.create({ doc: page.doc });
    let pos = -1;
    page.doc.descendants((node, at) => {
      if (node.isTextblock && pos === -1) {
        const idx = node.textContent.indexOf(find);
        if (idx !== -1) pos = at + 1 + idx + find.length;
      }
    });
    return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)));
  };

  it('matches at the start of a paragraph or after whitespace, never mid-word or in code', () => {
    expect(slashQueryAt(stateWith('/cal\n', '/cal'))).toEqual({ from: 1, to: 5, query: 'cal' });
    expect(slashQueryAt(stateWith('See /tab\n', '/tab'))?.query).toBe('tab');
    expect(slashQueryAt(stateWith('a/b\n', '/b'))).toBeNull();
    expect(slashQueryAt(stateWith('```\n/cal\n```\n', '/cal'))).toBeNull();
  });
});

describe('cross-view PageHistory', () => {
  it('merges visual steps, pops on undo back to base, and redoes cleanly', () => {
    let h = createHistory('v0');
    h = recordHistory(h, 'v1', 'write', 100);
    h = recordHistory(h, 'v2', 'visual', 200);
    h = recordHistory(h, 'v3', 'visual', 900);
    expect(h.past).toEqual(['v0', 'v1']);
    expect(h.present).toBe('v3');

    // Undoing inside Tiptap back to v1 pops instead of pushing a duplicate.
    h = recordHistory(h, 'v1', 'visual', 1000);
    expect(h.past).toEqual(['v0']);
    expect(h.present).toBe('v1');
    expect(h.future).toEqual(['v3']);

    h = undoHistory(h)!;
    expect(h.present).toBe('v0');
    h = redoHistory(h)!;
    expect(h.present).toBe('v1');
  });
});

describe('splitHeadParts', () => {
  it('keeps BOM separate and flags TOML front matter as non-YAML', () => {
    expect(splitHeadParts('\uFEFF---\ntitle: Hi\n---\nBody\n')).toEqual({
      bom: '\uFEFF',
      frontMatter: '---\ntitle: Hi\n---\n',
      body: 'Body\n',
      isYaml: true,
    });
    expect(splitHeadParts('+++\ntitle = "Hi"\n+++\nBody\n')).toEqual({
      bom: '',
      frontMatter: '+++\ntitle = "Hi"\n+++\n',
      body: 'Body\n',
      isYaml: false,
    });
    expect(joinHeadAndBody('---\ntitle: Hi\n---', 'Hello\n')).toBe('---\ntitle: Hi\n---\nHello\n');
    expect(joinHeadAndBody('---\ntitle: Hi\n---\n', 'Hello\n')).toBe('---\ntitle: Hi\n---\nHello\n');
  });
});
