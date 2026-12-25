/**
 * What the Insert control offers, and the text each choice puts on the page.
 *
 * The list is plain data so it can be filtered and tested without React. The
 * component entries come from the single definition in the content model, so a
 * component added there appears in the menu with the same example the compiler
 * documents. The studio does not depend on that package yet, so it is read by
 * path; when the dependency is added this is the only line that changes.
 */
import { BUILT_IN_COMPONENTS } from '@mdxnew/content-model/components';

export type InsertGroup = 'Blocks' | 'Components';

export interface InsertItem {
  id: string;
  label: string;
  group: InsertGroup;
  /** A short note shown under the label. */
  hint?: string;
  /** The Markdown or JSX written to the page. */
  text: string;
  /** The part of `text` selected after insertion, so typing replaces it. */
  select: [number, number];
}

/** The range of a marker inside a template, or the start when it is absent. */
function around(text: string, marker: string): [number, number] {
  const at = text.indexOf(marker);
  return at === -1 ? [0, 0] : [at, at + marker.length];
}

function block(id: string, label: string, text: string, marker: string, hint?: string): InsertItem {
  return { id, label, group: 'Blocks', hint, text, select: around(text, marker) };
}

/** A table shaped like the one the Write toolbar makes. */
const TABLE = '| Column | Column |\n| --- | --- |\n| Text | Text |';

/** The Markdown form of a callout, as the Write toolbar writes it. */
const CALLOUT = '> [!NOTE]\n> Worth knowing.';

const BLOCKS: InsertItem[] = [
  block('paragraph', 'Paragraph', 'New paragraph', 'New paragraph'),
  block('heading', 'Heading', '## New heading', 'New heading'),
  block('list', 'List', '- New item', 'New item'),
  block('quote', 'Quote', '> New quote', 'New quote'),
  block('code', 'Code block', '```\ncode\n```', 'code'),
  block('table', 'Table', TABLE, 'Column'),
  block('callout', 'Callout', CALLOUT, 'Worth knowing.'),
];

/** A component with no example of its own still gets a tag to edit. */
function placeholder(name: string): string {
  return `<${name}>…</${name}>`;
}

/**
 * Where to put the caret in a component: its first attribute value, else the
 * placeholder text, else just inside the opening tag.
 */
function componentSelect(text: string): [number, number] {
  const attribute = /="([^"]*)"/.exec(text);
  if (attribute) {
    const start = attribute.index + 2;
    return [start, start + attribute[1]!.length];
  }
  const dots = text.indexOf('…');
  if (dots !== -1) return [dots, dots + 1];
  const open = text.indexOf('>');
  return [open + 1, open + 1];
}

const COMPONENTS: InsertItem[] = Object.entries(BUILT_IN_COMPONENTS).map(([name, spec]) => {
  const text = spec.example || placeholder(name);
  return {
    id: `component:${name}`,
    label: name,
    group: 'Components' as const,
    hint: spec.description,
    text,
    select: componentSelect(text),
  };
});

/** Everything the Insert control can add, blocks first. */
export const INSERT_ITEMS: InsertItem[] = [...BLOCKS, ...COMPONENTS];

/** The items whose label, group or hint contains every word of the query. */
export function filterInsertItems(query: string, items: InsertItem[] = INSERT_ITEMS): InsertItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return items;
  return items.filter((item) => {
    const haystack = `${item.label} ${item.group} ${item.hint ?? ''}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** The item with an id, or undefined. */
export function findInsertItem(id: string): InsertItem | undefined {
  return INSERT_ITEMS.find((item) => item.id === id);
}
