/**
 * Writes the text inside a paragraph as Markdown.
 *
 * There are two ways in. `patchText` changes only the letters that changed and copies the
 * rest from the file. `writeText` writes a paragraph from nothing. Both try the plainest
 * spelling first and check it by reading it back; only when it would be misread do they
 * add backslashes, so `snake_case` and `2 * 3` stay as they were typed.
 */
import type { Node as PageNode, Schema } from '@tiptap/pm/model';
import { diff, type Hunk } from './diff.ts';
import { meaningOfUnits, trimUnits } from './meaning.ts';
import { type Opened, openPage } from './open.ts';
import { fromContent, hasWrap, sameUnit, sameWrap, type Unit, type Wrap } from './units.ts';

/** How cautious to be: plain, every risky sign escaped, or also spelling out letters. */
export type Care = 0 | 1 | 2;

export interface Style {
  eol: string;
  italic: '_' | '*';
  bullet: '-' | '*' | '+';
}

export interface TextContext {
  page: Opened;
  style: Style;
  kind: 'paragraph' | 'heading' | 'cell';
  /** What a further line starts with. */
  prefix: string;
}

const WORD = /[\p{L}\p{N}]/u;
const SPACE = /[ \t]/;
const PUNCTUATION = /[\p{P}\p{S}]/u;
const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;

const spellOut = (char: string) => `&#x${char.codePointAt(0)!.toString(16)};`;

/** Moves spaces out from the ends of bold, italic and struck text, where Markdown refuses them. */
function tidyEdges(units: Unit[], startWraps: Wrap[], endWraps: Wrap[]): Unit[] {
  const tidy = units.slice();
  for (const type of ['bold', 'italic', 'strike'] as const) {
    const has = (wraps: Wrap[]) => wraps.some((wrap) => wrap.type === type);
    const drop = (index: number) => {
      const unit = tidy[index]!;
      tidy[index] = { ...unit, wraps: unit.wraps.filter((wrap) => wrap.type !== type) };
    };
    const blank = (unit: Unit) =>
      (unit.atom?.type.name === 'hardBreak' || (!unit.atom && SPACE.test(unit.char))) &&
      !unit.wraps.some((wrap) => wrap.type === 'code');
    let open = has(startWraps);
    for (let i = 0; i < tidy.length; i++) {
      if (!has(tidy[i]!.wraps)) open = false;
      else if (!open && blank(tidy[i]!)) drop(i);
      else open = true;
    }
    open = has(endWraps);
    for (let i = tidy.length - 1; i >= 0; i--) {
      if (!has(tidy[i]!.wraps)) open = false;
      else if (!open && blank(tidy[i]!)) drop(i);
      else open = true;
    }
  }
  return tidy;
}

function destination(href: string): string {
  let depth = 0;
  let balanced = true;
  for (const char of href) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (depth < 0) balanced = false;
  }
  if (href === '' || /[\s<>]/.test(href) || !balanced || depth !== 0) {
    return `<${href.replace(/[<>\\]/g, '\\$&').replace(/[\r\n]+/g, ' ')}>`;
  }
  return href.replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\').replace(/&(?=#?\w+;)/g, '\\&');
}

const title = (text: string | null) =>
  text === null ? '' : ` "${text.replace(/["\\]/g, '\\$&').replace(/\s*[\r\n]+\s*/g, ' ')}"`;

interface WriteOptions {
  context: TextContext;
  care: Care;
  /** What the file has just before and after the part being written. */
  before: string;
  after: string;
  start: Wrap[];
  end: Wrap[];
}

/** Writes units in order, opening and closing formatting so that it always nests. */
function emit(input: Unit[], options: WriteOptions): string {
  const { context, care, start, end } = options;
  const { page, style, kind } = context;
  const mdx = page.format === 'mdx';
  const units = tidyEdges(input, start, end);
  let out = '';
  const open: Wrap[] = start.slice();
  let fence = '`';

  const previous = () => out.at(-1) ?? options.before.at(-1) ?? '';
  const runEnd = (from: number, wrap: Wrap) => {
    let to = from;
    while (to < units.length && hasWrap(units[to]!.wraps, wrap)) to += 1;
    return to;
  };
  const charAt = (index: number) =>
    index < units.length ? (units[index]!.atom ? '\uFFFC' : units[index]!.char) : (options.after[0] ?? '');

  const close = (keep: number) => {
    while (open.length > keep) out += open.pop()!.close ?? '';
  };
  const begin = (wrap: Wrap, from: number) => {
    // Formatting that carries on after this part is opened the way the file will close it.
    if (wrap.open !== null && end.includes(wrap)) {
      out += wrap.open;
      open.push(wrap);
      return;
    }
    const to = runEnd(from, wrap);
    const made: Wrap = { ...wrap, open: null, close: '' };
    if (wrap.type === 'bold') made.close = '**';
    else if (wrap.type === 'strike') made.close = '~~';
    else if (wrap.type === 'italic') {
      const touching = WORD.test(previous()) || WORD.test(charAt(to));
      const inner = open.some((outer) => outer.close === '*');
      made.close =
        (touching && !inner) || (style.italic === '*' && !open.some((w) => w.close === '**')) ? '*' : '_';
    } else if (wrap.type === 'link') {
      const label = units
        .slice(from, to)
        .map((unit) => (unit.atom ? '\n' : unit.char))
        .join('');
      const bare = care === 0 && label === wrap.href && /^https?:\/\/\S+$/.test(label) && wrap.title === null;
      made.close = bare ? '' : `](${destination(wrap.href)}${title(wrap.title)})`;
      if (!bare) out += '[';
      open.push(made);
      return;
    } else {
      const code = units
        .slice(from, to)
        .map((unit) => unit.char)
        .join('');
      const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
      fence = '`'.repeat(longest === 1 ? 2 : longest === 0 ? 1 : longest + 1);
      const pad = /^`|`$/.test(code) || (/^ .* $/.test(code) && code.trim() !== '') ? ' ' : '';
      made.close = pad + fence;
      out += fence + pad;
      open.push(made);
      return;
    }
    out += made.close;
    open.push(made);
  };
  const moveTo = (wraps: Wrap[], at: number, exact: boolean) => {
    let keep = 0;
    while (
      keep < open.length &&
      (exact ? wraps[keep] !== undefined && sameWrap(open[keep]!, wraps[keep]!) : hasWrap(wraps, open[keep]!))
    )
      keep += 1;
    // Nothing can begin inside code, so code closes before anything else opens.
    const code = open.findIndex((wrap) => wrap.type === 'code');
    if (code !== -1 && code < keep && wraps.some((wrap) => !hasWrap(open.slice(0, keep), wrap))) keep = code;
    close(keep);
    const unit = units[at];
    const onSpace = !exact && unit !== undefined && !unit.atom && SPACE.test(unit.char);
    // Bold cannot begin on a space; it waits for the letter after it.
    const waits = (wrap: Wrap) => onSpace && wrap.type !== 'link' && !wraps.some((w) => w.type === 'code');
    const wanted = wraps.filter((wrap) => !hasWrap(open, wrap) && !waits(wrap));
    // The formatting that lasts longest goes outside; code always goes innermost.
    if (!exact) {
      const reach = (wrap: Wrap) => (wrap.type === 'code' ? -1 : runEnd(at, wrap));
      wanted.sort((a, b) => reach(b) - reach(a));
    }
    for (const wrap of wanted) begin(wrap, at);
  };

  units.forEach((unit, index) => {
    moveTo(unit.wraps, index, false);
    if (unit.atom) {
      out += writeAtom(unit.atom, context);
      return;
    }
    const { char } = unit;
    if (open.at(-1)?.type === 'code') {
      out += kind === 'cell' && char === '|' ? '\\|' : char;
      return;
    }
    const lineStart = /(?:^|[\r\n][ \t>]*)$/.test(out) && (out !== '' || options.before === '');
    const next = charAt(index + 1);
    const closing =
      open.length > 0 && (index + 1 >= units.length || units[index + 1]!.wraps.length < unit.wraps.length);
    const last = previous();
    if (care === 2 && needsSpelling(char, unit, units[index - 1], units[index + 1])) {
      out += spellOut(char);
      return;
    }
    if (lineStart && kind !== 'heading') {
      const rest = units
        .slice(index, index + 12)
        .map((u) => u.char)
        .join('');
      const marker = /^(\d{1,9})([.)])(?=\s|$)/.exec(rest);
      if (/^(?:#{1,6}(?:\s|$)|>|[-+*](?:\s|$))/.test(rest) || (care > 0 && /^[-+=#:|~]/.test(rest))) {
        out += `\\${char}`;
        return;
      }
      if (mdx && care > 0 && /^(?:import|export)\b/.test(rest)) {
        out += spellOut(char);
        return;
      }
      if (
        marker &&
        units.slice(index, index + marker[1]!.length + 1).every((u) => !u.atom && u.wraps.length === 0)
      ) {
        const dotAt = index + marker[1]!.length;
        out += char;
        units[dotAt] = { ...units[dotAt]!, char: `\\${marker[2]}` };
        return;
      }
    }
    out += escapeChar(char, last, next, { mdx, kind, care, closing });
  });
  moveTo(end, units.length, true);
  return out;
}

/**
 * Bold or italic text cannot begin or end with a sign that touches a letter: the closing marks
 * of `**(a)**b` are not read as such. Spelling the letter as `&#x62;` settles it.
 */
function needsSpelling(char: string, unit: Unit, before: Unit | undefined, after: Unit | undefined): boolean {
  if (!WORD.test(char)) return false;
  const shaped = (wrap: Wrap) => wrap.type !== 'link' && wrap.type !== 'code';
  const changes = (other: Unit) =>
    other.wraps.some((wrap) => shaped(wrap) && !hasWrap(unit.wraps, wrap)) ||
    unit.wraps.some((wrap) => shaped(wrap) && !hasWrap(other.wraps, wrap));
  // Code, links and pictures put a sign of their own between two letters.
  const sign = (other: Unit) =>
    other.atom !== null ||
    PUNCTUATION.test(other.char) ||
    other.wraps.some((wrap) => !shaped(wrap) && !hasWrap(unit.wraps, wrap));
  return [before, after].some((other) => other !== undefined && changes(other) && sign(other));
}

function escapeChar(
  char: string,
  previous: string,
  next: string,
  at: { mdx: boolean; kind: TextContext['kind']; care: Care; closing: boolean },
): string {
  // Escaped already, by the numbered-list rule above.
  if (char.length === 2 && char[0] === '\\') return char;
  if (char === '|' && at.kind === 'cell') return '\\|';
  if (!ASCII_PUNCTUATION.test(char)) return char;
  if (at.care > 0)
    return /[\\`*_{}[\]<>#+\-=~|!&]/.test(char) ? `\\${char}` : char === ':' && next === '/' ? '\\:' : char;
  const spaced = (previous === '' || SPACE.test(previous)) && (next === '' || SPACE.test(next));
  switch (char) {
    case '\\':
      return at.closing || next === '' || ASCII_PUNCTUATION.test(next) ? '\\\\' : char;
    case '`':
      return '\\`';
    case '*':
      return spaced ? char : '\\*';
    case '_':
      return spaced || (WORD.test(previous) && WORD.test(next)) ? char : '\\_';
    case '{':
      return at.mdx ? '\\{' : char;
    case '<':
      return at.mdx || /[A-Za-z/!?]/.test(next) ? '\\<' : char;
    default:
      return char;
  }
}

function writeAtom(atom: PageNode, context: TextContext): string {
  const { style, prefix, kind } = context;
  switch (atom.type.name) {
    case 'hardBreak':
      return kind === 'paragraph' ? `\\${style.eol}${prefix}` : ' ';
    case 'image': {
      const alt = String(atom.attrs.alt)
        .replace(/[\\[\]`*_<{&|~]/g, '\\$&')
        .replace(/\s*[\r\n]+\s*/g, ' ');
      const text = `![${alt}](${destination(String(atom.attrs.src))}${title(atom.attrs.title)})`;
      return kind === 'cell' ? text.replace(/(?<!\\)\|/g, '\\|') : text;
    }
    default:
      return String(atom.attrs.source).replaceAll('\n', style.eol + prefix);
  }
}

/** Reads a paragraph's text back, on its own, and says what it means. Null if it cannot stand alone. */
function meaningOfText(text: string, context: TextContext, schema: Schema): string | null {
  const { page, kind, prefix } = context;
  if (text.trim() === '') return '';
  const lines = text
    .split(/\r\n|\n|\r/)
    .map((line, i) => (i > 0 && line.startsWith(prefix) ? line.slice(prefix.length) : line));
  const flat = lines.join('\n');
  // The names a link could refer to change how square brackets are read.
  const plain = (words: string) => words.toLowerCase().replace(/\s+/g, ' ');
  const words = plain(flat);
  const used = (name: string) => words.includes(plain(name));
  const mentioned = flat.includes('[')
    ? [
        ...page.names.links.filter(used).map((name) => `[${name}]: x`),
        ...page.names.notes.filter(used).map((name) => `[^${name}]: x`),
      ]
    : [];
  const wrapped = kind === 'heading' ? `# ${flat}` : kind === 'cell' ? `| ${flat} |\n| --- |` : flat;
  try {
    const opened = openPage([wrapped, ...mentioned].join('\n\n'), page.format, schema);
    if (opened.doc.childCount !== 1 + mentioned.length) return null;
    const block = opened.doc.firstChild!;
    const expected = kind === 'cell' ? 'table' : kind;
    if (block.type.name !== expected) return null;
    return meaningOfUnits(fromContent(kind === 'cell' ? block.firstChild!.firstChild! : block));
  } catch {
    return null;
  }
}

/** Writes a paragraph's text from nothing. Null when no spelling of it reads back correctly. */
export function writeText(all: Unit[], context: TextContext, least: Care = 0): string | null {
  const units = trimUnits(all);
  if (units.length === 0) return '';
  const wanted = meaningOfUnits(units);
  const schema = context.page.doc.type.schema;
  for (let care = least; care <= 2; care++) {
    const text = emit(units, { context, care: care as Care, before: '', after: '', start: [], end: [] });
    if (meaningOfText(text, context, schema) === wanted) return text;
  }
  return null;
}

interface Edge {
  at: number;
  wraps: Wrap[];
}

/**
 * Rewrites only the letters that changed. `old` is the paragraph as it was read, with every
 * letter's place; the result is the text between `from` and `to` with the change made.
 */
export function patchText(
  old: Unit[],
  now: Unit[],
  place: { from: number; to: number },
  context: TextContext,
  least: Care = 0,
): string | null {
  if (old.length === 0) return writeText(now, context, least);
  // Letters changed close together are one edit, so that a new word is written in one piece.
  const hunks = diff(old, now, sameUnit, 3);
  return (
    patchHunks(hunks, old, now, place, context, least) ??
    patchHunks(aroundAngle(hunks, old, now), old, now, place, context, least) ??
    patchHunks(aroundAddresses(hunks, old), old, now, place, context, least) ??
    writeText(now, context, least)
  );
}

/**
 * Typing a letter, slash, bang or question mark directly after `<` starts an HTML tag in
 * CommonMark. Widening the edit to include `<` escapes just that character instead of
 * rewriting the whole paragraph (which would collapse soft line breaks).
 */
function aroundAngle(hunks: Hunk[], old: Unit[], now: Unit[]): Hunk[] {
  const wide: Hunk[] = [];
  for (const hunk of hunks) {
    let { oldFrom, oldTo, newFrom, newTo } = hunk;
    const prev = old[oldFrom - 1];
    const firstAdded = now[newFrom];
    if (
      prev &&
      !prev.atom &&
      prev.char === '<' &&
      !prev.wraps.some((wrap) => wrap.type === 'code') &&
      firstAdded &&
      !firstAdded.atom &&
      /[A-Za-z/!?]/.test(firstAdded.char) &&
      oldFrom > 0 &&
      newFrom > 0
    ) {
      oldFrom -= 1;
      newFrom -= 1;
    }
    const last = wide.at(-1);
    if (last && oldFrom <= last.oldTo) {
      last.oldTo = Math.max(last.oldTo, oldTo);
      last.newTo = Math.max(last.newTo, newTo);
    } else wide.push({ oldFrom, oldTo, newFrom, newTo });
  }
  return wide;
}

/**
 * A bare address such as https://example.com is a link only while its label is the address.
 * An edit inside one has to replace the whole of it, so the edits are widened to cover it.
 */
function aroundAddresses(hunks: Hunk[], old: Unit[]): Hunk[] {
  const address = (index: number) =>
    old[index]?.wraps.find((wrap) => wrap.type === 'link' && !wrap.open?.startsWith('['));
  const wide: Hunk[] = [];
  for (const hunk of hunks) {
    let { oldFrom, oldTo, newFrom, newTo } = hunk;
    for (const edge = address(oldFrom); edge && address(oldFrom - 1) === edge; oldFrom--) newFrom -= 1;
    for (const edge = address(oldTo - 1) ?? address(oldTo); edge && address(oldTo) === edge; oldTo++)
      newTo += 1;
    const last = wide.at(-1);
    if (last && oldFrom <= last.oldTo) {
      last.oldTo = Math.max(last.oldTo, oldTo);
      last.newTo = Math.max(last.newTo, newTo);
    } else wide.push({ oldFrom, oldTo, newFrom, newTo });
  }
  return wide;
}

function patchHunks(
  hunks: Hunk[],
  old: Unit[],
  now: Unit[],
  place: { from: number; to: number },
  context: TextContext,
  least: Care,
): string | null {
  const { source, doc } = context.page;
  const schema = doc.type.schema;

  // Each edit is settled from left to right, so an edit can be checked against the text so far.
  let text = '';
  let copied = place.from;
  for (const hunk of hunks) {
    const [previous, next] = [old[hunk.oldFrom - 1], old[hunk.oldTo]];
    const starts: Edge[] = [
      previous ? { at: previous.to, wraps: previous.wraps } : { at: place.from, wraps: [] },
      ...(old[hunk.oldFrom] ? [{ at: old[hunk.oldFrom]!.from, wraps: old[hunk.oldFrom]!.wraps }] : []),
    ];
    const ends: Edge[] = [
      next ? { at: next.from, wraps: next.wraps } : { at: place.to, wraps: [] },
      ...(hunk.oldTo > 0 ? [{ at: old[hunk.oldTo - 1]!.to, wraps: old[hunk.oldTo - 1]!.wraps }] : []),
    ];
    const added = now.slice(hunk.newFrom, hunk.newTo);
    const intended = meaningOfUnits([...now.slice(0, hunk.newTo), ...old.slice(hunk.oldTo)]);
    const rest = source.slice(copied, place.to);
    const options = starts.flatMap((start) =>
      ends.filter((end) => end.at >= start.at && start.at >= copied).map((end) => ({ start, end })),
    );
    let settled: { text: string; copied: number; cost: number } | null = null;
    for (let care = least; care <= 2 && !settled; care++) {
      for (const { start, end } of options) {
        const kept = text + rest.slice(0, start.at - copied);
        const after = source.slice(end.at, place.to);
        const middle = emit(added, {
          context,
          care: care as Care,
          before: kept,
          after,
          start: start.wraps,
          end: end.wraps,
        });
        const cost = middle.length + (end.at - start.at);
        if (settled && settled.cost <= cost) continue;
        if (meaningOfText(kept + middle + after, context, schema) !== intended) continue;
        settled = { text: kept + middle, copied: end.at, cost };
      }
    }
    if (!settled) return null;
    ({ text, copied } = settled);
  }
  return text + source.slice(copied, place.to);
}
