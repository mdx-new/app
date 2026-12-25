/**
 * The text of a paragraph, letter by letter, with the place of every letter in the file.
 *
 * This is what lets one changed word leave the rest of its paragraph alone. Each letter (or
 * picture, or protected piece) knows which characters of the file it came from and which
 * formatting it sits inside, including exactly how that formatting was typed: `*so*` or `_so_`.
 */
import type { Mark, Node as PageNode, Schema } from '@tiptap/pm/model';
import { decodeNamedCharacterReference } from 'decode-named-character-reference';
import type { PhrasingContent } from 'mdast';
import { range, unmask } from './parse.ts';

export type Format = 'bold' | 'italic' | 'strike' | 'link' | 'code';

/** One piece of formatting around a run of letters. */
export interface Wrap {
  type: Format;
  href: string;
  title: string | null;
  /** How it was opened and closed in the file, or null when the writer has just added it. */
  open: string | null;
  close: string | null;
}

export interface Unit {
  /** One letter, or '' when this is a picture, a line break or a protected piece. */
  char: string;
  atom: PageNode | null;
  /** The formatting around it, outermost first. */
  wraps: Wrap[];
  from: number;
  to: number;
}

/** A sentence uses something that cannot be followed letter by letter. */
export class Unmappable extends Error {}

export const sameWrap = (a: Wrap, b: Wrap): boolean =>
  a.type === b.type && a.href === b.href && a.title === b.title;

export const hasWrap = (wraps: Wrap[], wanted: Wrap): boolean => wraps.some((wrap) => sameWrap(wrap, wanted));

/** The same letter with the same formatting, in whatever order the formatting is nested. */
export function sameUnit(a: Unit, b: Unit): boolean {
  if (a.char !== b.char || a.wraps.length !== b.wraps.length) return false;
  if (a.atom ? !b.atom || !a.atom.hasMarkup(b.atom.type, b.atom.attrs) : b.atom) return false;
  return a.wraps.every((wrap) => hasWrap(b.wraps, wrap));
}

const LINE_END = /[ \t]*(?:\r\n|\n|\r)[ \t>]*/y;
const REFERENCE = /&(?:#[xX]([0-9a-fA-F]{1,6})|#(\d{1,7})|([A-Za-z][A-Za-z0-9]{0,31}));/y;
const PUNCTUATION = /[!-/:-@[-`{-~]/;

function matchAt(pattern: RegExp, text: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/** Pairs each letter of a parsed text with the characters of the file that produced it. */
function alignText(source: string, value: string, from: number, to: number, wraps: Wrap[]): Unit[] {
  const units: Unit[] = [];
  let at = from;
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!;
    const start = at;
    const escaped = source[at + 1];
    if (char === '\n' || char === '\r') {
      const end = matchAt(LINE_END, source, at);
      if (!end) throw new Unmappable('line ending');
      if (char === '\r' && value[i + 1] === '\n') i += 1;
      at += end[0].length;
      // A line that simply wraps reads as a space, on the page and here.
      units.push({ char: ' ', atom: null, wraps, from: start, to: at });
      continue;
    }
    if (source[at] === '\\' && escaped === char && PUNCTUATION.test(char)) at += 2;
    else if (source[at] === '&' && char !== '&') at += referenceLength(source, at, value, i);
    else if (source[at] === '&') {
      const reference = matchAt(REFERENCE, source, at);
      at += reference && decodeReference(reference) === '&' ? reference[0].length : 1;
    } else if (source[at] === char) at += 1;
    else throw new Unmappable(`letter ${i}`);
    units.push({ char, atom: null, wraps, from: start, to: at });
    // A reference such as &#x1F600; can stand for two code units; the second takes no room.
    const reference = source[start] === '&' ? matchAt(REFERENCE, source, start) : null;
    const decoded = reference && at - start > 1 ? decodeReference(reference) : null;
    for (let extra = 1; decoded && extra < decoded.length; extra++) {
      i += 1;
      units.push({ char: value[i]!, atom: null, wraps, from: at, to: at });
    }
  }
  if (at !== to && source.slice(at, to).trim() !== '') throw new Unmappable('left over');
  return units;
}

function decodeReference(match: RegExpExecArray): string | null {
  const [, hex, decimal, name] = match;
  if (name) return decodeNamedCharacterReference(name) || null;
  const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(decimal!, 10);
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\uFFFD';
  return String.fromCodePoint(code);
}

function referenceLength(source: string, at: number, value: string, i: number): number {
  const reference = matchAt(REFERENCE, source, at);
  const decoded = reference && decodeReference(reference);
  if (!decoded || !value.startsWith(decoded, i)) throw new Unmappable('character reference');
  return reference![0].length;
}

/** Code between backticks: nothing is escaped, but the edges may be padded with a space. */
function alignCode(source: string, value: string, from: number, to: number, outer: Wrap[]): Unit[] {
  const fence = /^`+/.exec(source.slice(from, to))?.[0] ?? '';
  let start = from + fence.length;
  let end = to - fence.length;
  if (!fence || end <= start) throw new Unmappable('code');
  const inner = source.slice(start, end);
  const flat = value.replace(/\r\n|\n|\r/g, ' ');
  const padded = /^(?:[ ]|\r?\n)[\s\S]*(?:[ ]|\r?\n)$/.test(inner) && inner.trim() !== '';
  if (padded) {
    if (!inner.startsWith(' ') || !inner.endsWith(' ')) throw new Unmappable('code edge');
    start += 1;
    end -= 1;
  }
  const wraps = [
    ...outer,
    {
      type: 'code' as const,
      href: '',
      title: null,
      open: source.slice(from, start),
      close: source.slice(end, to),
    },
  ];
  const units: Unit[] = [];
  let at = start;
  for (let i = 0; i < flat.length; i++) {
    const begin = at;
    const lineEnd = flat[i] === ' ' ? matchAt(/(?:\r\n|\n|\r)[ \t>]*/y, source, at) : null;
    if (lineEnd) at += lineEnd[0].length;
    // Inside a table a bar is written \| even in code.
    else if (flat[i] === '|' && source.startsWith('\\|', at)) at += 2;
    else if (source[at] === flat[i]) at += 1;
    else throw new Unmappable('code letter');
    units.push({ char: flat[i]!, atom: null, wraps, from: begin, to: at });
  }
  if (at !== end) throw new Unmappable('code end');
  return units;
}

export interface UnitContext {
  source: string;
  schema: Schema;
  /** What each further line of this paragraph starts with, such as `> `. */
  prefix: string;
}

/** Source copied out of a nested place, without the marks that nest it. */
export function dedent(text: string, prefix: string): string {
  if (!/[\r\n]/.test(text)) return text;
  const bare = prefix.trimEnd();
  return text
    .split(/\r\n|\n|\r/)
    .map((line, index) => {
      if (index === 0 || prefix === '') return line;
      if (line.startsWith(prefix)) return line.slice(prefix.length);
      return line.trimEnd() === bare || line.trim() === '' ? '' : line;
    })
    .join('\n');
}

const SHORTCODE = /\{\{<(?:[^>"'\r\n]|"[^"\r\n]*"|'[^'\r\n]*')*>\}\}/g;

/**
 * Protects single-line Hugo shortcodes such as `{{< note >}}` as inline source so writers
 * cannot accidentally break them or trigger `<` escaping right after `<`.
 */
function protectShortcodes(aligned: Unit[], context: UnitContext): Unit[] {
  if (aligned.length < 6) return aligned;
  const text = aligned.map((unit) => unit.char).join('');
  if (!text.includes('{{<')) return aligned;
  const out: Unit[] = [];
  let cursor = 0;
  for (const match of text.matchAll(SHORTCODE)) {
    const start = match.index;
    const end = start + match[0].length;
    const from = aligned[start]!.from;
    const to = aligned[end - 1]!.to;
    // Leave escaped text such as `\{\{< note >}}` alone.
    if (context.source.slice(from, to) !== match[0]) continue;
    out.push(...aligned.slice(cursor, start));
    const atom = context.schema.nodes.inlineSource!.create({
      source: dedent(context.source.slice(from, to), context.prefix),
    });
    out.push({ char: '', atom, wraps: aligned[start]!.wraps, from, to });
    cursor = end;
  }
  if (cursor === 0) return aligned;
  out.push(...aligned.slice(cursor));
  return out;
}

const HTML_OPEN = /^<([A-Za-z][\w-]*)(?:\s[^>]*)?>$/;

/**
 * Turns the contents of a paragraph into units. Anything that is not plain text or known
 * formatting becomes one protected piece holding its own source.
 */
export function readUnits(nodes: PhrasingContent[], context: UnitContext, wraps: Wrap[] = []): Unit[] {
  const { source, schema, prefix } = context;
  const units: Unit[] = [];
  const atom = (node: PageNode, from: number, to: number) =>
    units.push({ char: '', atom: node, wraps, from, to });
  const protect = (from: number, to: number) =>
    atom(schema.nodes.inlineSource!.create({ source: dedent(source.slice(from, to), prefix) }), from, to);

  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]!;
    const { from, to } = range(node);
    switch (node.type) {
      case 'text':
        units.push(...protectShortcodes(alignText(source, unmask(node.value), from, to, wraps), context));
        break;
      case 'inlineCode':
        try {
          units.push(...alignCode(source, unmask(node.value), from, to, wraps));
        } catch (error) {
          if (!(error instanceof Unmappable)) throw error;
          protect(from, to);
        }
        break;
      case 'strong':
      case 'emphasis':
      case 'delete':
      case 'link': {
        const first = node.children[0];
        const last = node.children.at(-1);
        if (!first || !last) {
          protect(from, to);
          break;
        }
        const type = { strong: 'bold', emphasis: 'italic', delete: 'strike', link: 'link' }[
          node.type
        ] as Format;
        const wrap: Wrap = {
          type,
          href: node.type === 'link' ? node.url : '',
          title: node.type === 'link' ? (node.title ?? null) : null,
          open: source.slice(from, range(first).from),
          close: source.slice(range(last).to, to),
        };
        // The same formatting twice over, as in `**a **b** c**`, cannot be told apart later.
        if (wraps.some((outer) => outer.type === type)) protect(from, to);
        else units.push(...readUnits(node.children, context, [...wraps, wrap]));
        break;
      }
      case 'break': {
        const next = nodes[index + 1];
        atom(schema.nodes.hardBreak!.create(), from, next ? range(next).from : to);
        break;
      }
      case 'image':
        atom(
          schema.nodes.image!.create({ src: node.url, alt: node.alt ?? '', title: node.title ?? null }),
          from,
          to,
        );
        break;
      case 'html': {
        // `<kbd>Esc</kbd>` arrives as two tags with text between; keep the whole of it together.
        const name = HTML_OPEN.exec(node.value)?.[1];
        const close = name
          ? nodes.findIndex(
              (other, at) => at > index && other.type === 'html' && other.value === `</${name}>`,
            )
          : -1;
        if (close === -1) protect(from, to);
        else {
          protect(from, range(nodes[close]!).to);
          index = close;
        }
        break;
      }
      default:
        // Components, code in braces, footnotes and links by name.
        protect(from, to);
    }
  }
  return units;
}

/** Checks that the units and their formatting account for every character of their paragraph. */
export function assertCovers(units: Unit[], source: string, from: number, to: number): void {
  let at = from;
  let open: Wrap[] = [];
  const step = (next: Wrap[], until: number) => {
    let keep = 0;
    while (keep < open.length && open[keep] === next[keep]) keep += 1;
    const closing = open
      .slice(keep)
      .reverse()
      .map((wrap) => wrap.close);
    const opening = next.slice(keep).map((wrap) => wrap.open);
    if (source.slice(at, until) !== closing.join('') + opening.join('')) throw new Unmappable('gap');
    open = next;
  };
  for (const unit of units) {
    step(unit.wraps, unit.from);
    at = unit.to;
  }
  step([], to);
}

/** The formatting the page document stores, from the outside in. */
export function marksOf(wraps: Wrap[], schema: Schema): Mark[] {
  return wraps.map((wrap) =>
    wrap.type === 'link'
      ? schema.marks.link!.create({ href: wrap.href, title: wrap.title })
      : schema.marks[wrap.type]!.create(),
  );
}

/** Units as page content: letters with the same formatting joined into runs. */
export function toContent(units: Unit[], schema: Schema): PageNode[] {
  const nodes: PageNode[] = [];
  let text = '';
  let wraps: Wrap[] = [];
  const flush = () => {
    if (text) nodes.push(schema.text(text, marksOf(wraps, schema)));
    text = '';
  };
  for (const unit of units) {
    if (unit.atom) {
      flush();
      nodes.push(unit.atom.mark(marksOf(unit.wraps, schema)));
      continue;
    }
    if (unit.wraps !== wraps) {
      flush();
      wraps = unit.wraps;
    }
    text += unit.char;
  }
  flush();
  return nodes;
}

const HEADING_ID = /^\{#[\p{L}\p{N}_.-]+\}$/u;

/**
 * The id of a heading only counts at its end, and that is where the caret lands when someone
 * clicks after a heading. Words typed behind the id are taken to be meant before it.
 */
function idLast(units: Unit[]): Unit[] {
  const at = units.findIndex((unit) => unit.atom && HEADING_ID.test(String(unit.atom.attrs.source)));
  if (at === -1 || units.slice(at + 1).every((unit) => unit.char.trim() === '' && !unit.atom)) return units;
  const id = units[at]!;
  const rest = [...units.slice(0, at), ...units.slice(at + 1)];
  while (rest.length > 0 && rest.at(-1)!.char === ' ') rest.pop();
  return [...rest, { ...id, char: ' ', atom: null, wraps: [] }, id];
}

/** Page content as units. They have no place in any file yet. */
export function fromContent(block: PageNode): Unit[] {
  const units: Unit[] = [];
  const oneLine = block.type.name !== 'paragraph';
  block.forEach((node) => {
    const wraps: Wrap[] = node.marks.map((mark) => ({
      type: mark.type.name as Format,
      href: String(mark.attrs.href ?? ''),
      title: (mark.attrs.title as string | null) ?? null,
      open: null,
      close: null,
    }));
    if (oneLine && node.type.name === 'hardBreak') {
      units.push({ char: ' ', atom: null, wraps, from: 0, to: 0 });
      return;
    }
    if (!node.isText) {
      units.push({ char: '', atom: node.mark([]), wraps, from: 0, to: 0 });
      return;
    }
    const text = node.text!.replace(/\r\n|\n|\r/g, ' ');
    for (let i = 0; i < text.length; i++) units.push({ char: text[i]!, atom: null, wraps, from: 0, to: 0 });
  });
  return block.type.name === 'heading' ? idLast(units) : units;
}
