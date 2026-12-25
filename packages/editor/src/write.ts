/**
 * Writes changed blocks back as Markdown.
 *
 * `patch` changes a block where it stands: a list with one edited item keeps every other
 * item's letters, a table keeps its other cells, a component keeps its tags. When a change
 * is too large for that, `fresh` writes the block from nothing in the style of the page.
 */
import { Fragment, type Node as PageNode } from '@tiptap/pm/model';
import { diff } from './diff.ts';
import { type Care, patchText, type Style, type TextContext, writeText } from './inline.ts';
import { columnAligns, meaningOf, trimUnits } from './meaning.ts';
import type { Opened, Place } from './open.ts';
import { readOpeningTag } from './tags.ts';
import { dedent, fromContent, sameUnit } from './units.ts';

/** A block has no spelling in Markdown that reads back as what is on the screen. */
export class CannotWrite extends Error {}

const TEXT_KINDS: Record<string, TextContext['kind']> = {
  paragraph: 'paragraph',
  heading: 'heading',
  tableCell: 'cell',
  tableHeader: 'cell',
};
const LISTS = new Set(['bulletList', 'orderedList']);
const isBlankParagraph = (node: PageNode) => node.type.name === 'paragraph' && meaningOf(node) === '';
const BLANK_LINE = /(?:\r\n|\n|\r)[ \t>]*(?:\r\n|\n|\r)/;

/** Follows the habits already in the page: its line endings, its bullets, its italics. */
export function styleOf(source: string): Style {
  const count = (pattern: RegExp) => source.match(pattern)?.length ?? 0;
  const bullets = (['-', '*', '+'] as const).map((sign) => ({
    sign,
    uses: count(new RegExp(`^[ \\t>]*\\${sign}[ \\t]+\\S`, 'gm')),
  }));
  bullets.sort((a, b) => b.uses - a.uses);
  return {
    eol: /\r\n|\n|\r/.exec(source)?.[0] ?? '\n',
    italic:
      count(/(?<![*\w])\*[^*\s][^*\n]*\*(?!\*)/g) > count(/(?<![_\w])_[^_\s][^_\n]*_(?!\w)/g) ? '*' : '_',
    bullet: bullets[0]!.uses > 0 ? bullets[0]!.sign : '-',
  };
}

export class Writer {
  private readonly source: string;
  private readonly style: Style;
  private readonly page: Opened;
  private readonly care: Care;

  constructor(page: Opened, style: Style, care: Care) {
    this.page = page;
    this.source = page.source;
    this.style = style;
    this.care = care;
  }

  private raw(place: { from: number; to: number }): string {
    return this.source.slice(place.from, place.to);
  }

  /** Adds what nests a block to each of its lines after the first. */
  private nest(text: string, prefix: string): string {
    return text.replace(
      /\n(?=(\n|$)?)/g,
      (_, blank) => this.style.eol + (blank === undefined ? prefix : prefix.trimEnd()),
    );
  }

  // ---- Changing a block where it stands ------------------------------------------------

  /** The block's text with only its changes made, or null when it must be written afresh. */
  patch(old: PageNode, now: PageNode): string | null {
    const place = this.page.places.get(old);
    if (!place || !sameKind(old, now)) return null;
    if (old.eq(now)) return this.raw(place);
    switch (old.type.name) {
      case 'paragraph':
      case 'heading':
      case 'tableCell':
      case 'tableHeader':
        return this.patchTextBlock(old, now, place);
      case 'codeBlock':
        return this.patchCode(old, now, place);
      case 'sourceBlock':
        return this.patchLines(this.raw(place), place.prefix, now.attrs.source);
      case 'component': {
        const text = this.patchParts(old, now, place);
        if (text === null || old.attrs.open === now.attrs.open) return text;
        const tag = readOpeningTag(text);
        return tag && this.nest(now.attrs.open, place.prefix) + text.slice(tag.end);
      }
      case 'alert': {
        const text = this.patchParts(old, now, place);
        return text === null ? null : text.replace(/^(>[ \t]*\[!)\w+/, `$1${now.attrs.kind}`);
      }
      case 'listItem': {
        const [before, after] = [old.attrs.checked, now.attrs.checked];
        if ((before === null) !== (after === null)) return null;
        const text = this.patchParts(old, now, place);
        return before === after || text === null ? text : text.replace(/\[[ \txX]\]/, after ? '[x]' : '[ ]');
      }
      case 'orderedList':
        return old.attrs.start === now.attrs.start ? this.patchParts(old, now, place) : null;
      case 'table':
        return this.patchTable(old, now, place);
      case 'tableRow':
        return old.childCount === now.childCount ? this.patchRow(old, now, place) : null;
      default:
        return this.patchParts(old, now, place);
    }
  }

  private context(kind: TextContext['kind'], prefix: string): TextContext {
    return { page: this.page, style: this.style, kind, prefix };
  }

  private patchTextBlock(old: PageNode, now: PageNode, place: Place): string | null {
    if (!place.text) return null;
    const { from, to } = place.text;
    let lead = this.source.slice(place.from, from);
    if (old.attrs.level !== now.attrs.level) {
      if (!/^#+/.test(lead)) return null;
      lead = lead.replace(/^#+/, '#'.repeat(now.attrs.level));
    }
    const units = fromContent(now);
    if (old.type.name === 'paragraph' && trimUnits(units).length === 0) return null;
    const context = this.context(TEXT_KINDS[old.type.name]!, place.prefix);
    const text = patchText(place.text.units(), units, { from, to }, context, this.care);
    if (text === null) return null;
    return lead + text + this.source.slice(to, place.to);
  }

  /** Changes lines of source or code, copying the lines that stay the same. */
  private patchLines(raw: string, prefix: string, now: string): string {
    const pieces = raw.match(/[^\r\n]*(?:\r\n|\n|\r|$)/g)!.slice(0, -1);
    if (pieces.length === 0) pieces.push('');
    if (/[\r\n]$/.test(raw)) pieces.push('');
    const old = dedent(raw, prefix).split('\n');
    const lines = now.replace(/\r\n|\r/g, '\n').split('\n');
    if (pieces.length !== old.length) return this.nest(lines.join('\n'), prefix);
    const kept = new Map<number, { oldIndex: number; text: string }>();
    let [i, j] = [0, 0];
    for (const hunk of [...diff(old, lines, (a, b) => a === b), null]) {
      const until = hunk ? hunk.oldFrom : old.length;
      for (; i < until; i++, j++) kept.set(j, { oldIndex: i, text: pieces[i]!.replace(/[\r\n]+$/, '') });
      if (hunk) [i, j] = [hunk.oldTo, hunk.newTo];
    }
    return lines
      .map((line, index) => {
        const hit = kept.get(index);
        if (hit) {
          // Only line 0 omits the container prefix; moving a line across index 0 adjusts it.
          if ((hit.oldIndex === 0) === (index === 0)) return hit.text;
          if (hit.oldIndex === 0) return hit.text ? prefix + hit.text : prefix.trimEnd();
          if (hit.text.startsWith(prefix)) return hit.text.slice(prefix.length);
          if (hit.text.trim() === '') return '';
        }
        return index === 0 ? line : (prefix + line).replace(line ? /$^/ : /[ \t]+$/, '');
      })
      .join(this.style.eol);
  }

  private patchCode(old: PageNode, now: PageNode, place: Place): string | null {
    const raw = this.raw(place);
    const fence = /^(`{3,}|~{3,})[^\r\n]*(?:\r\n|\n|\r)/.exec(raw);
    const close = /(?:^|\r\n|\n|\r)([ \t>]*)(`{3,}|~{3,})[ \t]*$/.exec(raw);
    if (!fence || !close || close.index + 1 < fence[0].length - 1) return null;
    const text = now.textContent;
    const sign = fence[1]![0]!;
    const oldInfo = String(old.attrs.info).trim();
    const newInfo = String(now.attrs.info).trim();
    // Code that holds a fence as long as this one needs a longer one around it.
    const inside = new RegExp(`^ {0,3}\\${sign}{${fence[1]!.length},}`, 'm');
    if (inside.test(text) || (sign === '`' && newInfo.includes('`'))) return null;
    const first = oldInfo === newInfo ? fence[0] : fence[1]! + newInfo + /[\r\n]+$/.exec(fence[0])![0];
    const last = raw.slice(raw.length - (close[0].length - /^[\r\n]*/.exec(close[0])![0].length));
    // The closing fence sits at the same depth as the lines of code do.
    const depth = close[1]!.length > place.prefix.length ? close[1]! : place.prefix;
    if (text === '') return first + last;
    if (old.textContent === text) return first + raw.slice(fence[0].length);
    const body = raw.slice(fence[0].length, raw.length - last.length);
    if (body === '')
      return first + this.nest(`${depth}${text}`.replace(/^/, ''), depth) + this.style.eol + last;
    const bodyText = body.replace(/(?:\r\n|\n|\r)$/, '');
    const lineEnd = body.slice(bodyText.length);
    const lead = bodyText.startsWith(depth) ? depth : '';
    const patched = this.patchLines(bodyText.slice(lead.length), depth, text);
    return first + (text.startsWith('\n') ? depth.trimEnd() : lead || depth) + patched + lineEnd + last;
  }

  /** Changes the parts of a container, copying the parts and the spacing that stay the same. */
  private patchParts(old: PageNode, now: PageNode, place: Place): string | null {
    const before = partsOf(old);
    const after = partsOf(now).filter((part) => !isBlankParagraph(part));
    const list = LISTS.has(old.type.name);
    const known = before.filter((part) => this.page.places.has(part));
    if (known.length === 0 || (after.length === 0 && old.type.name !== 'doc')) return null;
    if (known.length !== before.length) return null;
    const placeOf = (index: number) => this.page.places.get(before[index]!)!;

    const slots = pair(before, after);
    const oneLine =
      old.type.name === 'component' && !this.source.slice(place.from, placeOf(0).from).includes('\n');
    const inStep =
      after.length === before.length &&
      slots.every((slot, i) => slot === i && sameKind(before[i]!, after[i]!));
    if (oneLine && !inStep) return null;

    const inner = placeOf(0).prefix;
    const gapBefore = (index: number) => this.source.slice(placeOf(index - 1).to, placeOf(index).from);
    const { eol } = this.style;
    const tight = list && !(before.length > 1 ? BLANK_LINE.test(gapBefore(1)) : old.attrs.spread);
    const lineUp = list ? place.prefix : inner;
    const newGap = tight ? eol + lineUp : eol + lineUp.trimEnd() + eol + lineUp;

    let text = this.source.slice(place.from, placeOf(0).from);
    after.forEach((part, index) => {
      const slot = slots[index]!;
      const last = index > 0 ? slots[index - 1]! : -1;
      if (index > 0) {
        // Two blocks may sit on neighboring lines only because of what they are, so both must stay so.
        // Nothing is known about how a protected block meets its neighbor, so be careful sooner.
        const keeps = (at: number, now: PageNode) =>
          this.care > 0 && now.type.name === 'sourceBlock' ? before[at]!.eq(now) : sameKind(before[at]!, now);
        const adjacent = slot > 0 && last === slot - 1;
        const candidates = [
          slot > 0 ? gapBefore(slot) : '',
          last >= 0 && last + 1 < before.length ? gapBefore(last + 1) : '',
        ];
        // Spacing is kept between neighbors that stay neighbors; new neighbors need a clear line.
        if (
          adjacent &&
          ((keeps(slot, part) && keeps(last, after[index - 1]!)) || BLANK_LINE.test(candidates[0]!))
        )
          text += candidates[0];
        else
          text +=
            (tight ? candidates.find(Boolean) : candidates.find((gap) => BLANK_LINE.test(gap))) ?? newGap;
      }
      const own = slot >= 0 && !before[slot]!.eq(part) && !list ? this.moved(part) : null;
      const same = own !== null ? this.nest(own, inner) : slot >= 0 ? this.patch(before[slot]!, part) : null;
      if (same !== null) text += same;
      else if (list) text += this.newItem(before, part, slot >= 0 ? slot : last, lineUp);
      else
        text += this.nest(
          this.fresh(part, { inner, neighbors: this.neighbors(before, after, slots, index) }),
          inner,
        );
    });
    if (after.length === 0) return this.source.slice(place.from, placeOf(0).from).trimEnd();
    return text + this.source.slice(placeOf(before.length - 1).to, place.to);
  }

  /** The signs used by the lists on either side, so that a new list does not melt into them. */
  private neighbors(before: PageNode[], after: PageNode[], slots: number[], index: number): string {
    return [index - 1, index + 1]
      .filter((at) => after[at] && LISTS.has(after[at]!.type.name) && slots[at]! >= 0)
      .map((at) => /^(?:([-*+])|\d+([.)]))/.exec(this.raw(this.page.places.get(before[slots[at]!]!)!)))
      .map((match) => match?.[1] ?? match?.[2] ?? '')
      .join('');
  }

  /** A new list item, written with the same marker as the items around it. */
  private newItem(items: PageNode[], item: PageNode, near: number, prefix: string): string {
    const example = this.raw(this.page.places.get(items[Math.max(near, 0)]!)!);
    const marker = /^(?:([-*+])|(\d{1,9})([.)]))([ \t]*)/.exec(example)!;
    const space = marker[4] && marker[4].length < 5 ? marker[4] : ' ';
    let sign = marker[1] ?? '';
    if (!sign) {
      const second = items[1] ? /^\d+/.exec(this.raw(this.page.places.get(items[1])!))?.[0] : null;
      // Some people number every item 1 and let Markdown count.
      const counts =
        second === null || second !== /^\d+/.exec(this.raw(this.page.places.get(items[0]!)!))?.[0];
      sign = `${Number(marker[2]) + (counts ? 1 : 0)}${marker[3]}`;
    }
    return this.nest(this.itemText(item, sign + space), prefix);
  }

  /** A row may be shorter than its table. The cells it lacks stay out of the file while empty. */
  private patchRow(old: PageNode, now: PageNode, place: Place): string | null {
    let count = old.childCount;
    while (
      count > 1 &&
      !this.page.places.has(old.child(count - 1)) &&
      now.child(count - 1).childCount === 0
    ) {
      count -= 1;
    }
    const cells = (row: PageNode) => row.copy(Fragment.from(partsOf(row).slice(0, count)));
    return this.patchParts(cells(old), cells(now), place);
  }

  private patchTable(old: PageNode, now: PageNode, place: Place): string | null {
    const width = old.firstChild!.childCount;
    const sameShape = partsOf(now).every((row) => row.childCount === width);
    if (!sameShape || columnAligns(old).join() !== columnAligns(now).join()) return null;
    const before = partsOf(old);
    const after = partsOf(now);
    const rowPlace = (index: number) => this.page.places.get(before[index]!)!;
    const slots = pair(before, after);
    if (slots[0] !== 0) return null;
    const { eol } = this.style;
    // The line of dashes sits between the first two rows, and stays with the first.
    const headEnd = /^[^\r\n]*(?:\r\n|\n|\r)[^\r\n]*/.exec(this.source.slice(rowPlace(0).from, place.to));
    if (!headEnd) return null;
    const rule = this.source.slice(rowPlace(0).to, rowPlace(0).from + headEnd[0].length);
    let text = '';
    for (let index = 0; index < after.length; index++) {
      const slot = slots[index]!;
      if (index > 0) {
        // Lines that stay together keep what was between them, including spaces at their ends.
        const together = slot > 0 && slots[index - 1] === slot - 1;
        const end = slot === 1 ? rowPlace(0).from + headEnd[0].length : rowPlace(Math.max(slot - 1, 0)).to;
        text += together ? this.source.slice(end, rowPlace(slot).from) : eol + place.prefix;
      }
      const same = slot >= 0 ? this.patch(before[slot]!, after[index]!) : null;
      text += same ?? this.rowText(after[index]!, width);
      if (index === 0) text += rule;
    }
    return (
      text + this.source.slice(before.length === 1 ? place.to : rowPlace(before.length - 1).to, place.to)
    );
  }

  // ---- Writing a block from nothing ----------------------------------------------------

  /** The original text of a block that was moved here unchanged, without its old nesting. */
  private moved(block: PageNode): string | null {
    for (const [known, place] of this.page.places) {
      if (known.type === block.type && known.eq(block)) return dedent(this.raw(place), place.prefix);
    }
    return null;
  }

  /** The original text of a paragraph that is the front or the back of one that was split. */
  private partOf(block: PageNode): string | null {
    const now = trimUnits(fromContent(block));
    if (now.length < 2) return null;
    for (const [known, place] of this.page.places) {
      if (!place.text || known.type !== block.type || known.childCount < block.childCount) continue;
      if (known.textContent.length <= block.textContent.length) continue;
      const old = place.text.units();
      for (const from of [0, old.length - now.length]) {
        const part = old.slice(from, from + now.length);
        const whole = part.length === now.length && part.every((unit, index) => sameUnit(unit, now[index]!));
        if (!whole || part[0]!.wraps.length > 0 || part.at(-1)!.wraps.length > 0) continue;
        return dedent(this.source.slice(part[0]!.from, part.at(-1)!.to), place.prefix);
      }
    }
    return null;
  }

  private freshText(block: PageNode, kind: TextContext['kind']): string {
    const style = { ...this.style, eol: '\n' };
    const context = { ...this.context(kind, ''), style };
    const text = (this.care === 0 && kind === 'paragraph' && this.partOf(block)) || null;
    const written = text ?? writeText(fromContent(block), context, this.care);
    if (written === null) throw new CannotWrite(block.type.name);
    return written;
  }

  /** A block as plain Markdown lines, before it is nested in anything. */
  fresh(block: PageNode, around: { inner?: string; neighbors?: string } = {}): string {
    const own = this.care < 2 && !(LISTS.has(block.type.name) && around.neighbors) ? this.moved(block) : null;
    if (own !== null) return own;
    switch (block.type.name) {
      case 'paragraph':
        return this.freshText(block, 'paragraph');
      case 'heading':
        return `${'#'.repeat(block.attrs.level)} ${this.freshText(block, 'heading')}`.trimEnd();
      case 'horizontalRule':
        return '---';
      case 'sourceBlock':
        return String(block.attrs.source);
      case 'codeBlock': {
        const text = block.textContent;
        const info = String(block.attrs.info).trim();
        const sign = info.includes('`') ? '~' : '`';
        const runs = text.match(sign === '`' ? /`{3,}/g : /~{3,}/g) ?? [];
        const fence = sign.repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
        return `${fence}${info}\n${text === '' ? '' : `${text}\n`}${fence}`;
      }
      case 'blockquote':
        return quote(this.bodyText(block) || '');
      case 'alert':
        return quote(`[!${block.attrs.kind}]\n${this.bodyText(block)}`.trimEnd());
      case 'bulletList':
      case 'orderedList':
        return this.listText(block, around.neighbors ?? '');
      case 'table':
        return this.tableText(block);
      case 'component':
        return this.componentText(block);
      default:
        throw new CannotWrite(block.type.name);
    }
  }

  /** Several blocks one after another. */
  private bodyText(container: PageNode, between = '\n\n'): string {
    const blocks = partsOf(container).filter((block) => !isBlankParagraph(block));
    let last = '';
    return blocks
      .map((block, index) => {
        const joined = index > 0 && LISTS.has(blocks[index - 1]!.type.name) && LISTS.has(block.type.name);
        const text = this.fresh(block, { neighbors: joined ? (/^(?:\d+)?(\S)/.exec(last)?.[1] ?? '') : '' });
        last = text;
        const tight = container.type.name === 'listItem' && LISTS.has(block.type.name);
        return (index === 0 ? '' : tight ? '\n' : between) + text;
      })
      .join('');
  }

  private itemText(item: PageNode, marker: string): string {
    const box = item.attrs.checked === null ? '' : item.attrs.checked ? '[x] ' : '[ ] ';
    const body = this.bodyText(item);
    const indent = ' '.repeat(marker.length);
    const lines = body.split('\n').map((line, index) => (index === 0 || line === '' ? line : indent + line));
    return `${marker}${box}${lines.join('\n')}`.trimEnd();
  }

  private listText(list: PageNode, taken: string): string {
    const ordered = list.type.name === 'orderedList';
    const signs = ordered ? ['.', ')'] : [this.style.bullet, '-', '*', '+'];
    const sign = signs.find((candidate) => !taken.includes(candidate)) ?? signs[0]!;
    const items = partsOf(list).map((item, index) =>
      this.itemText(item, ordered ? `${list.attrs.start + index}${sign} ` : `${sign} `),
    );
    return items.join(list.attrs.spread ? '\n\n' : '\n');
  }

  private rowText(row: PageNode, width: number): string {
    const cells = partsOf(row).map((cell) => this.freshText(cell, 'cell'));
    while (cells.length < width) cells.push('');
    return `| ${cells.map((cell) => cell || ' ').join(' | ')} |`.replace(/ {3}/g, '  ');
  }

  private tableText(table: PageNode): string {
    const width = Math.max(...partsOf(table).map((row) => row.childCount));
    const [head, ...rows] = partsOf(table).map((row) => this.rowText(row, width));
    const aligns = columnAligns(table);
    const rules = Array.from({ length: width }, (_, column) => {
      const align = aligns[column];
      return align === 'center' ? ':---:' : align === 'right' ? '---:' : align === 'left' ? ':---' : '---';
    });
    return [head, `| ${rules.join(' | ')} |`, ...rows].join('\n');
  }

  private componentText(block: PageNode): string {
    const { name, open } = block.attrs;
    const tag = readOpeningTag(open);
    if (!tag) throw new CannotWrite('component');
    const blocks = partsOf(block).filter((part) => !isBlankParagraph(part));
    if (blocks.length === 0) return tag.selfClosing ? open : `${open}\n</${name}>`;
    const opening = tag.selfClosing ? open.replace(/\s*\/\s*>$/, '>') : open;
    // Components that only hold components sit line under line; text needs room around it.
    const packed = blocks.every((part) => part.type.name === 'component');
    const space = packed ? '\n' : '\n\n';
    return `${opening}${space}${this.bodyText(block, space)}${space}</${name}>`;
  }

  /** The whole page: `patchParts` for a document, which may also start or end up empty. */
  wholePage(now: PageNode): string {
    const { doc, places, source } = this.page;
    const blocks = partsOf(now).filter((block) => !isBlankParagraph(block));
    const empty = partsOf(doc).every((block) => !places.has(block));
    if (!empty) {
      const text = this.patchParts(doc, now, { from: 0, to: source.length, prefix: '' });
      if (text === null) throw new CannotWrite('page');
      return text;
    }
    if (blocks.length === 0) return source;
    return source + this.nest(this.bodyText(now), '') + this.style.eol;
  }
}

export function partsOf(node: PageNode): PageNode[] {
  const parts: PageNode[] = [];
  node.forEach((child) => {
    parts.push(child);
  });
  return parts;
}

/** Two blocks of which one could have been edited into the other. */
const sameKind = (a: PageNode, b: PageNode) => a.type === b.type && a.attrs.name === b.attrs.name;

const quote = (text: string) =>
  text
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n');

/**
 * Finds, for each part as it is now, the part it was before. Unchanged parts are matched
 * first; between them, changed parts are paired in order, those of the same kind foremost.
 */
export function pair(before: PageNode[], after: PageNode[]): number[] {
  const slots = new Array<number>(after.length).fill(-1);
  let [i, j] = [0, 0];
  for (const hunk of [...diff(before, after, (a, b) => a === b || a.eq(b)), null]) {
    const until = hunk ? hunk.oldFrom : before.length;
    for (; i < until && j < after.length; i++, j++) slots[j] = i;
    if (!hunk) break;
    let old = hunk.oldFrom;
    const spare = () => hunk.newTo - j - (hunk.oldTo - old);
    for (; j < hunk.newTo && old < hunk.oldTo; j++) {
      const kindFits = sameKind(before[old]!, after[j]!);
      if (!kindFits && spare() > 0) continue;
      slots[j] = old;
      old += 1;
    }
    [i, j] = [hunk.oldTo, hunk.newTo];
  }
  return slots;
}
