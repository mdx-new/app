/**
 * What a page says, written out plainly, so two versions of it can be compared.
 *
 * After every save the new text is read again and its meaning compared with what is on the
 * screen. Differences that no reader could ever see are left out here: empty paragraphs,
 * spaces at the end of a line, and whether a space is bold.
 */
import type { Node as PageNode } from '@tiptap/pm/model';
import { readOpeningTag } from './tags.ts';
import { fromContent, type Unit, type Wrap } from './units.ts';

const SPACE = /[ \t]/;

/** An address that is its own label is a link whether or not anyone made it one. */
function isBareAddress(label: string, href: string): boolean {
  return (
    label === href || `http://${label}` === href || `https://${label}` === href || `mailto:${label}` === href
  );
}

/** Drops what is invisible at the edges of a paragraph: spaces and line breaks. */
export function trimUnits(units: Unit[]): Unit[] {
  const invisible = (unit: Unit) =>
    unit.atom
      ? unit.atom.type.name === 'hardBreak'
      : SPACE.test(unit.char) && !unit.wraps.some((w) => w.type === 'code');
  let from = 0;
  let to = units.length;
  while (from < to && invisible(units[from]!)) from += 1;
  while (to > from && invisible(units[to - 1]!)) to -= 1;
  return units.slice(from, to);
}

/** The formatting around a unit as one word. Neighbors share their list, so it is worked out once. */
function formatName(wraps: Wrap[], blank: boolean, bare: boolean): string {
  if (wraps.length === 0) return '';
  return wraps
    .filter((wrap) => !(blank && wrap.type !== 'link' && wrap.type !== 'code'))
    .filter((wrap) => !(bare && wrap.type === 'link'))
    .map((wrap) => (wrap.type === 'link' ? `link ${wrap.href} ${wrap.title ?? ''}` : wrap.type))
    .sort()
    .join('+');
}

export function meaningOfUnits(all: Unit[]): string {
  const units = trimUnits(all);
  // Labels of links, to recognize the bare addresses.
  const links = units.map((unit) => unit.wraps.find((wrap) => wrap.type === 'link'));
  const bare = new Array<boolean>(units.length).fill(false);
  for (let i = 0; i < units.length; ) {
    let end = i + 1;
    const href = links[i]?.href;
    while (end < units.length && links[end] && links[i] && links[end]!.href === href) end += 1;
    if (links[i]) {
      const label = units
        .slice(i, end)
        .map((unit) => (unit.atom ? '\n' : unit.char))
        .join('');
      if (isBareAddress(label, href!)) bare.fill(true, i, end);
    }
    i = end;
  }
  const isBreak = (unit: Unit | undefined) => unit?.atom?.type.name === 'hardBreak';
  let out = '';
  let last = '';
  let known: { wraps: Wrap[]; blank: boolean; bare: boolean; name: string } | null = null;
  units.forEach((unit, index) => {
    const blank = !unit.atom && SPACE.test(unit.char) && !unit.wraps.some((wrap) => wrap.type === 'code');
    if (blank && (isBreak(units[index - 1]) || isBreak(units[index + 1]))) return;
    if (known?.wraps !== unit.wraps || known.blank !== blank || known.bare !== bare[index]!) {
      known = {
        wraps: unit.wraps,
        blank,
        bare: bare[index]!,
        name: formatName(unit.wraps, blank, bare[index]!),
      };
    }
    const marks = known.name;
    if (marks !== last && !(blank && marks === '')) {
      out += `\u0001${marks}\u0002`;
      last = marks;
    }
    out += unit.atom ? `\u0003${unit.atom.type.name}${JSON.stringify(unit.atom.attrs)}\u0004` : unit.char;
  });
  return out;
}

const tagMeaning = (open: string) => {
  const tag = readOpeningTag(open);
  return tag ? JSON.stringify(tag.settings.map((s) => [s.name, s.value ?? open.slice(s.from, s.to)])) : open;
};

const trimLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();

/** The side each column of a table leans to, which its first row decides. */
export function columnAligns(table: PageNode): (string | null)[] {
  const aligns: (string | null)[] = [];
  table.firstChild!.forEach((cell) => {
    aligns.push(cell.attrs.align);
  });
  return aligns;
}

const meanings = new WeakMap<PageNode, string>();

/** One block's meaning, or '' when it shows nothing at all. */
export function meaningOf(node: PageNode): string {
  let meaning = meanings.get(node);
  if (meaning === undefined) {
    meaning = work(node);
    meanings.set(node, meaning);
  }
  return meaning;
}

function work(node: PageNode): string {
  const children = () => {
    const parts: string[] = [];
    node.forEach((child) => {
      const meaning = meaningOf(child);
      if (meaning) parts.push(meaning);
    });
    return parts.join('\n');
  };
  switch (node.type.name) {
    case 'paragraph': {
      const text = meaningOfUnits(fromContent(node));
      return text && `paragraph(${text})`;
    }
    case 'heading':
      return `heading${node.attrs.level}(${meaningOfUnits(fromContent(node))})`;
    case 'tableCell':
    case 'tableHeader':
      return `cell(${meaningOfUnits(fromContent(node))})`;
    case 'codeBlock':
      return `code[${String(node.attrs.info).trim()}](${node.textContent})`;
    case 'sourceBlock':
      return `source(${trimLines(node.attrs.source)})`;
    case 'component':
      return `component ${node.attrs.name}${tagMeaning(node.attrs.open)}{${children()}}`;
    case 'alert':
      return `alert ${node.attrs.kind}{${children()}}`;
    case 'orderedList':
      return `ordered ${node.attrs.start}{${children()}}`;
    case 'listItem':
      return `item ${node.attrs.checked}{${children()}}`;
    case 'table':
      return `table ${columnAligns(node).map((align) => align ?? '-')}{${children()}}`;
    default:
      return `${node.type.name}{${children()}}`;
  }
}
