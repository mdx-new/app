/**
 * Pure helpers for the Tiptap visual editor: protected-block validation, block moves,
 * slash-menu matching, component prop metadata, URL checks, and cross-view undo history.
 *
 * Nothing here touches React or the DOM, so every behavior can be unit-tested directly.
 */
import { BUILT_IN_COMPONENTS, COMPONENT_ALIASES, type ComponentSpec } from '@mdxnew/content-model/components';
import { type Opened, PageSyntaxError, readSnippet, splitHead } from '@mdxnew/editor';
import { Fragment, type Node as PageNode, type Schema } from '@tiptap/pm/model';
import { type EditorState, NodeSelection, Selection, type Transaction } from '@tiptap/pm/state';

/** Gives a protected source block a short plain-language label for non-coders. */
export function labelForSource(source: string): string {
  const trimmed = source.trimStart();
  if (/^import[\s{*'"]/.test(trimmed)) return 'Import';
  if (/^export\s/.test(trimmed)) return 'Export';
  if (/^(?:<!--|\{\/\*)/.test(trimmed)) return 'Comment';
  if (/^\[\^[^\]]+\]:\s/.test(trimmed)) return 'Footnote definition';
  if (/^\[[^\]]+\]:\s/.test(trimmed)) return 'Link definition';
  if (/^\{/.test(trimmed)) return 'Expression';
  if (/^<[a-z]/.test(trimmed)) return 'HTML';
  if (/^<[A-Z]/.test(trimmed)) return 'Custom component';
  return 'Protected source';
}

export type SourceCheck =
  | { ok: true; nodes: PageNode[]; verbatim: boolean }
  | { ok: false; error: string; line: number | null };

/**
 * Checks edited source from a protected block in the context of the page.
 * When it parses back as one protected block, `verbatim` is true so the exact text typed
 * by the author is stored without trimming.
 */
export function validateSourceBlock(source: string, page: Opened, schema: Schema): SourceCheck {
  if (source.trim() === '') {
    return { ok: false, error: 'Source cannot be empty. Use Delete to remove this block.', line: null };
  }
  try {
    const nodes = readSnippet(source, page, schema);
    const verbatim = nodes.length === 1 && nodes[0]!.type.name === 'sourceBlock';
    return { ok: true, nodes, verbatim };
  } catch (error) {
    if (error instanceof PageSyntaxError) {
      return { ok: false, error: error.message, line: error.line };
    }
    return { ok: false, error: (error as Error).message, line: null };
  }
}

export type InlineSourceCheck =
  | { ok: true; verbatim: true }
  | { ok: true; verbatim: false; content: Fragment }
  | { ok: false; error: string };

/** Strips the probe wrapper text `x ` / ` y` around a parsed inline snippet. */
function unwrapProbe(block: PageNode, hasSuffix: boolean): Fragment | null {
  const parts: PageNode[] = [];
  block.forEach((child) => {
    parts.push(child);
  });
  const schema = block.type.schema;
  const first = parts[0];
  if (!first?.isText || !first.text!.startsWith('x ')) return null;
  const trimmedFirst = first.text!.slice(2);
  if (trimmedFirst === '') parts.shift();
  else parts[0] = schema.text(trimmedFirst, first.marks);
  if (hasSuffix) {
    const last = parts.at(-1);
    if (!last?.isText || !last.text!.endsWith(' y')) return null;
    const trimmedLast = last.text!.slice(0, -2);
    if (trimmedLast === '') parts.pop();
    else parts[parts.length - 1] = schema.text(trimmedLast, last.marks);
  }
  return Fragment.from(parts);
}

export type InlineContext = 'paragraph' | 'heading' | 'cell';

/** Checks edited inline source (expression, inline tag, heading ID, or footnote ref). */
export function validateInlineSource(
  source: string,
  page: Opened,
  schema: Schema,
  context: InlineContext = 'paragraph',
): InlineSourceCheck {
  if (source.trim() === '') {
    return { ok: false, error: 'Inline source cannot be empty. Delete it if you want it removed.' };
  }
  if (/[\r\n]/.test(source)) {
    return { ok: false, error: 'Inline source must stay on one line.' };
  }
  const inTableCell = context === 'cell';
  const isHeadingId = context === 'heading' && /^\{#[\p{L}\p{N}_.-]+\}$/u.test(source.trim());
  const probe = isHeadingId ? `## x ${source}` : inTableCell ? `| x ${source} y |\n| --- |` : `x ${source} y`;
  try {
    const nodes = readSnippet(probe, page, schema);
    if (nodes.length !== 1) {
      return {
        ok: false,
        error: 'That would split the sentence into separate blocks. Edit it in Write view.',
      };
    }
    const holder = inTableCell
      ? nodes[0]!.type.name === 'table'
        ? nodes[0]!.firstChild?.firstChild
        : null
      : nodes[0]!.isTextblock
        ? nodes[0]!
        : null;
    if (!holder) {
      return { ok: false, error: 'That cannot stay inside this line. Edit it in Write view.' };
    }
    const inner = unwrapProbe(holder, !isHeadingId);
    if (!inner || inner.childCount === 0) {
      return { ok: false, error: 'That cannot be parsed cleanly inside this line. Edit it in Write view.' };
    }
    if (
      inner.childCount === 1 &&
      inner.firstChild!.type.name === 'inlineSource' &&
      inner.firstChild!.attrs.source === source
    ) {
      return { ok: true, verbatim: true };
    }
    if (inTableCell) {
      let allowed = true;
      inner.forEach((child) => {
        if (!['text', 'image', 'inlineSource'].includes(child.type.name)) allowed = false;
      });
      if (!allowed) {
        return { ok: false, error: 'That syntax cannot sit inside a table cell. Edit it in Write view.' };
      }
    }
    return { ok: true, verbatim: false, content: inner };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/** Converts an insert-menu template into real editor blocks using the page's context. */
export function snippetToNodes(text: string, page: Opened, schema: Schema): PageNode[] | null {
  try {
    const nodes = readSnippet(text, page, schema);
    return nodes.length > 0 ? nodes : null;
  } catch {
    return null;
  }
}

/** Looks up the canonical spec for a built-in component tag or alias. */
export function componentSpec(name: string): { canonical: string; spec: ComponentSpec } | null {
  const canonical = Object.hasOwn(COMPONENT_ALIASES, name) ? COMPONENT_ALIASES[name]!.name : name;
  if (!Object.hasOwn(BUILT_IN_COMPONENTS, canonical)) return null;
  return { canonical, spec: BUILT_IN_COMPONENTS[canonical]! };
}

/** Short summary of plain string/boolean props for a component card header. */
export function summarizeTagProps(settings: { name: string; value: string | true | null }[]): string {
  const parts: string[] = [];
  for (const setting of settings) {
    if (!setting.name || parts.length >= 2) continue;
    if (setting.value === true) parts.push(setting.name);
    else if (setting.value !== null && setting.value !== '') parts.push(setting.value);
  }
  return parts.join(' · ');
}

/** Allows safe web, email, anchor, and relative paths while rejecting script/data URLs. */
export function safeLinkError(raw: string, options: { allowMailto?: boolean } = {}): string | null {
  const value = raw.trim();
  if (!value) return 'Enter a URL or path.';
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f) return 'URL contains invalid control characters.';
  }
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value)?.[1]?.toLowerCase();
  const allowed = options.allowMailto === false ? ['http', 'https'] : ['http', 'https', 'mailto'];
  if (scheme && !allowed.includes(scheme)) {
    return `Links with "${scheme}:" are not allowed.`;
  }
  return null;
}

export interface BlockRange {
  index: number;
  from: number;
  to: number;
  node: PageNode;
  parentPos: number;
  parentCount: number;
}

/** Locates the sibling block that owns `pos` (top-level by default, or inside a container). */
export function blockAtPos(doc: PageNode, pos: number, topLevelOnly = false): BlockRange | null {
  if (doc.childCount === 0) return null;
  const clamped = Math.min(Math.max(pos, 0), doc.content.size);
  const $pos = doc.resolve(clamped);
  if ($pos.depth === 0) {
    const index = Math.min($pos.index(0), doc.childCount - 1);
    const node = doc.child(index);
    let from = 0;
    for (let i = 0; i < index; i++) from += doc.child(i).nodeSize;
    return { index, from, to: from + node.nodeSize, node, parentPos: 0, parentCount: doc.childCount };
  }
  const depth = topLevelOnly ? 1 : Math.min($pos.depth, Math.max(1, $pos.depth));
  const parentDepth = depth - 1;
  const index = $pos.index(parentDepth);
  const parent = $pos.node(parentDepth);
  if (index >= parent.childCount) return null;
  const from = $pos.before(depth);
  const node = parent.child(index);
  return {
    index,
    from,
    to: from + node.nodeSize,
    node,
    parentPos: parentDepth === 0 ? 0 : $pos.before(parentDepth),
    parentCount: parent.childCount,
  };
}

/** Builds a transaction that swaps a block with its neighbor inside the same parent. */
export function moveSiblingBlock(
  state: EditorState,
  pos: number,
  step: -1 | 1,
  topLevelOnly = false,
): Transaction | null {
  const target = blockAtPos(state.doc, pos, topLevelOnly);
  if (!target) return null;
  const otherIndex = target.index + step;
  if (otherIndex < 0 || otherIndex >= target.parentCount) return null;
  const $from = state.doc.resolve(target.from);
  const parent = $from.parent;
  const other = parent.child(otherIndex);

  const tr = state.tr;
  let landed = target.from;
  if (step < 0) {
    const prevFrom = target.from - other.nodeSize;
    tr.delete(target.from, target.to);
    tr.insert(prevFrom, target.node);
    landed = prevFrom;
  } else {
    const insertAt = target.from + other.nodeSize;
    tr.delete(target.from, target.to);
    tr.insert(insertAt, target.node);
    landed = insertAt;
  }
  const selection =
    target.node.isAtom && target.node.type.spec.selectable !== false
      ? NodeSelection.create(tr.doc, landed)
      : Selection.near(tr.doc.resolve(Math.min(landed + 1, tr.doc.content.size)));
  tr.setSelection(selection).scrollIntoView();
  return tr;
}

/** Removes the block at `pos`, keeping an empty paragraph if the page would become empty. */
export function deleteBlockAtPos(state: EditorState, pos: number, topLevelOnly = false): Transaction | null {
  const target = blockAtPos(state.doc, pos, topLevelOnly);
  if (!target) return null;
  const tr = state.tr;
  if (target.parentCount === 1 && target.parentPos === 0) {
    const empty = state.schema.nodes.paragraph!.create();
    tr.replaceWith(target.from, target.to, empty);
    tr.setSelection(Selection.near(tr.doc.resolve(1)));
  } else if (target.parentCount === 1) {
    const empty = state.schema.nodes.paragraph!.create();
    tr.replaceWith(target.from, target.to, empty);
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(target.from + 1, tr.doc.content.size))));
  } else {
    tr.delete(target.from, target.to);
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(target.from, tr.doc.content.size))));
  }
  return tr.scrollIntoView();
}

export interface SlashQuery {
  from: number;
  to: number;
  query: string;
}

/**
 * Finds an active `/command` query immediately before the cursor inside an ordinary paragraph.
 * Never triggers inside code blocks, inline code, links, or mid-word paths like `a/b`.
 */
export function slashQueryAt(state: EditorState): SlashQuery | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== 'paragraph') return null;
  if ($from.marks().some((mark) => mark.type.name === 'code' || mark.type.name === 'link')) return null;

  const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\uFFFC');
  const match = /(?:^|\s)\/([a-z0-9-]*)$/i.exec(before);
  if (!match) return null;
  const query = match[1]!;
  const slashLen = query.length + 1;
  return {
    from: $from.pos - slashLen,
    to: $from.pos,
    query,
  };
}

export interface HeadParts {
  bom: string;
  /** Front matter block without the leading BOM. */
  frontMatter: string;
  body: string;
  /** True when there is no front matter or it uses YAML (`---`), false for TOML (`+++`). */
  isYaml: boolean;
}

/** Splits optional BOM and front matter cleanly so the metadata form never corrupts TOML or BOM. */
export function splitHeadParts(file: string): HeadParts {
  const { head, body } = splitHead(file);
  const bom = head.startsWith('\uFEFF') ? '\uFEFF' : '';
  const frontMatter = head.slice(bom.length);
  const isYaml = frontMatter === '' || frontMatter.startsWith('---');
  return { bom, frontMatter, body, isYaml };
}

/** Joins front matter and body without fusing body text onto a closing `---` delimiter. */
export function joinHeadAndBody(head: string, body: string): string {
  if (body === '' || head === '' || head === '\uFEFF' || /[\r\n]$/.test(head)) return head + body;
  const eol = head.includes('\r\n') ? '\r\n' : head.includes('\r') ? '\r' : '\n';
  return head + eol + body;
}
