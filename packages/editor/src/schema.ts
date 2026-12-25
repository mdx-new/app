/**
 * What a page is made of while it is being edited.
 *
 * Most of the pieces are Tiptap's own (paragraphs, headings, lists, bold text). Four are ours:
 *
 *   sourceBlock   a part of the page the editor does not understand well enough to redraw.
 *                 It is shown as source, and kept letter for letter.
 *   inlineSource  the same, for something small inside a sentence.
 *   component     a documentation component whose contents can be edited, such as a tab.
 *                 Its opening tag is kept exactly as it was written.
 *   alert         a callout written the GitHub way, `> [!NOTE]`.
 *
 * This file has no interface code, so the same definitions run in tests without a browser.
 * The dashboard adds how each piece looks.
 */
import { type Extensions, getSchema, mergeAttributes, Node } from '@tiptap/core';
import { Code } from '@tiptap/extension-code';
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import type { Schema } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';

/** An attribute that is kept in the document but never written to copied HTML. */
const kept = <T>(value: T) => ({ default: value, rendered: false });

/** An attribute that survives copy and paste inside the editor. */
const copied = (name: string, value: string | null) => ({
  default: value,
  parseHTML: (element: HTMLElement) => element.getAttribute(`data-${name}`) ?? value,
  renderHTML: (attributes: Record<string, unknown>) =>
    attributes[name] === null || attributes[name] === undefined
      ? {}
      : { [`data-${name}`]: String(attributes[name]) },
});

export const SourceBlock = Node.create({
  name: 'sourceBlock',
  group: 'block',
  atom: true,
  isolating: true,
  draggable: true,
  addAttributes: () => ({ source: copied('source', '') }),
  parseHTML: () => [{ tag: 'div[data-source-block]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-source-block': '' }),
    ['pre', {}, String(node.attrs.source)],
  ],
});

export const InlineSource = Node.create({
  name: 'inlineSource',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ source: copied('source', '') }),
  parseHTML: () => [{ tag: 'span[data-inline-source]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-inline-source': '' }),
    String(node.attrs.source),
  ],
});

/** A picture. Its address is shown rather than loaded: opening a page must not call other sites. */
export const Picture = Node.create({
  name: 'image',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes: () => ({
    src: copied('src', ''),
    alt: copied('alt', ''),
    title: copied('title', null),
  }),
  parseHTML: () => [{ tag: 'span[data-picture]' }],
  renderHTML: ({ HTMLAttributes, node }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-picture': '' }),
    String(node.attrs.alt || node.attrs.src),
  ],
});

export const Component = Node.create({
  name: 'component',
  group: 'block',
  content: 'block+',
  isolating: true,
  defining: true,
  draggable: true,
  addAttributes: () => ({
    name: copied('name', ''),
    /** The opening tag, exactly as written. */
    open: copied('open', ''),
  }),
  parseHTML: () => [{ tag: 'div[data-component]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-component': '' }), 0],
});

export const ALERT_KINDS = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const Alert = Node.create({
  name: 'alert',
  group: 'block',
  content: 'block+',
  defining: true,
  draggable: true,
  addAttributes: () => ({ kind: copied('kind', 'NOTE') }),
  parseHTML: () => [{ tag: 'div[data-alert]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-alert': '' }), 0],
});

/**
 * A table cell holds one line of text, as in Markdown. Two parts of Tiptap's own table are
 * left out on purpose: its inline styles, which the dashboard's security policy refuses, and
 * merged cells, which Markdown cannot express.
 */
const cellContent = '(text | image | inlineSource)*';
/** Which side a column leans to. Every cell carries it, so it moves along with its column. */
const cellAttributes = () => ({
  align: copied('align', null),
  colspan: { default: 1, rendered: false, parseHTML: () => 1 },
  rowspan: { default: 1, rendered: false, parseHTML: () => 1 },
  colwidth: { default: null, rendered: false, parseHTML: () => null },
});
/** Moves to the next cell on Enter instead of splitting a one-line Markdown cell. */
const inTableCell = (editor: {
  state: { selection: { $from: { depth: number; node(depth: number): { type: { name: string } } } } };
}) => {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === 'tableCell' || name === 'tableHeader') return true;
  }
  return false;
};

export const PlainTable = Table.extend({
  renderHTML: () => ['table', {}, ['tbody', {}, 0]],
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Enter: () => {
        if (!inTableCell(this.editor)) return false;
        this.editor.commands.goToNextCell();
        return true;
      },
      'Shift-Enter': () => inTableCell(this.editor),
    };
  },
});
export const PlainTableCell = TableCell.extend({ content: cellContent, addAttributes: cellAttributes });
export const PlainTableHeader = TableHeader.extend({ content: cellContent, addAttributes: cellAttributes });

/** A code block. `info` is everything after the opening fence: the language, then any settings. */
export const PlainCodeBlock = Node.create({
  name: 'codeBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  addAttributes: () => ({ info: copied('info', '') }),
  parseHTML: () => [{ tag: 'pre', preserveWhitespace: 'full' }],
  renderHTML: ({ HTMLAttributes }) => ['pre', HTMLAttributes, ['code', {}, 0]],
});

/** Whether the items of a list have blank lines between them in the file. */
const spread = () => kept(false);

export const PlainBulletList = BulletList.extend({ addAttributes: () => ({ spread: spread() }) });

export const PlainOrderedList = OrderedList.extend({
  addAttributes: () => ({
    start: {
      default: 1,
      parseHTML: (element: HTMLElement) => Number(element.getAttribute('start') ?? 1),
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes.start === 1 ? {} : { start: attributes.start },
    },
    spread: spread(),
  }),
});

/** A list item may open with anything, and may carry a checkbox. */
export const PlainListItem = ListItem.extend({
  content: 'block+',
  addAttributes: () => ({
    /** Null when the item has no checkbox. */
    checked: {
      default: null,
      parseHTML: (element: HTMLElement) => {
        const value = element.getAttribute('data-checked');
        return value === null ? null : value === 'true';
      },
      renderHTML: (attributes: Record<string, unknown>) =>
        attributes.checked === null ? {} : { 'data-checked': String(attributes.checked) },
    },
  }),
});

/** Code may also be bold or a link, which Tiptap's default does not allow and Markdown does. */
export const PlainCode = Code.extend({ excludes: '' });

/** Our own pieces, which the dashboard replaces with versions that know how to draw themselves. */
export interface OwnNodes {
  sourceBlock?: Node;
  inlineSource?: Node;
  picture?: Node;
  component?: Node;
  alert?: Node;
  codeBlock?: Node;
  listItem?: Node;
}

/** Everything a page can hold, in one list for Tiptap. */
export function pageExtensions(own: OwnNodes = {}): Extensions {
  return [
    StarterKit.configure({
      bulletList: false,
      code: false,
      codeBlock: false,
      listItem: false,
      orderedList: false,
      trailingNode: false,
      underline: false,
      link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https' },
    }),
    PlainCode,
    PlainBulletList,
    PlainOrderedList,
    own.listItem ?? PlainListItem,
    own.codeBlock ?? PlainCodeBlock,
    own.sourceBlock ?? SourceBlock,
    own.inlineSource ?? InlineSource,
    own.picture ?? Picture,
    own.component ?? Component,
    own.alert ?? Alert,
    PlainTable.configure({ resizable: false, View: null }),
    TableRow,
    PlainTableHeader,
    PlainTableCell,
  ];
}

let schema: Schema | null = null;

/** The page schema on its own, for work that needs no editor on screen. */
export function pageSchema(): Schema {
  schema ??= getSchema(pageExtensions());
  return schema;
}
