/**
 * Inline formatting for one block's text: the Markdown markers that bold,
 * italic, inline code and links add, and the same markers taken away again by
 * a second press.
 *
 * Everything here is plain text in and plain text out, so the visual editor can
 * put the result back through its block replacement and a test can check it
 * without a browser. Offsets are positions in the block's own text, never the
 * whole page.
 */

export type MarkKind = 'bold' | 'italic' | 'code' | 'link';

/** What the selection is already formatted as, for the pressed state of the buttons. */
export interface MarkMarks {
  bold: boolean;
  italic: boolean;
  code: boolean;
  link: boolean;
}

export const NO_MARKS: MarkMarks = { bold: false, italic: false, code: false, link: false };

/** A block's text after a change, and the selection to leave in it. */
export interface MarkEdit {
  text: string;
  start: number;
  end: number;
}

const MARKERS: Record<'bold' | 'italic' | 'code', { before: string; after: string }> = {
  bold: { before: '**', after: '**' },
  italic: { before: '_', after: '_' },
  code: { before: '`', after: '`' },
};

/** The markers sit just outside the selection. */
function outside(text: string, start: number, end: number, before: string, after: string): boolean {
  return (
    start >= before.length &&
    text.slice(start - before.length, start) === before &&
    text.slice(end, end + after.length) === after
  );
}

/** The selection itself is the marked text, markers included. */
function inside(text: string, start: number, end: number, before: string, after: string): boolean {
  const selected = text.slice(start, end);
  return (
    selected.length >= before.length + after.length && selected.startsWith(before) && selected.endsWith(after)
  );
}

/** True when the selection is marked, whether the markers are inside it or around it. */
function wrapped(text: string, start: number, end: number, before: string, after: string): boolean {
  return outside(text, start, end, before, after) || inside(text, start, end, before, after);
}

/**
 * Adds the markers for bold, italic or inline code, or removes them when the
 * selection already has them. An empty selection gets the pair with the caret
 * between them, so the next thing typed is marked.
 */
export function toggleMark(
  text: string,
  start: number,
  end: number,
  kind: 'bold' | 'italic' | 'code',
): MarkEdit {
  const { before, after } = MARKERS[kind];
  const selected = text.slice(start, end);

  if (outside(text, start, end, before, after)) {
    return {
      text: text.slice(0, start - before.length) + selected + text.slice(end + after.length),
      start: start - before.length,
      end: end - before.length,
    };
  }

  if (inside(text, start, end, before, after)) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return { text: text.slice(0, start) + inner + text.slice(end), start, end: start + inner.length };
  }

  const inner = start === end ? '' : selected;
  return {
    text: text.slice(0, start) + before + inner + after + text.slice(end),
    start: start + before.length,
    end: start + before.length + inner.length,
  };
}

/** A link the selection is part of, with the ranges of its label and address. */
interface LinkRange {
  label: [number, number];
  address: [number, number];
}

/** The `[label](address)` the selection sits in or is, if there is one. */
function linkRange(text: string, start: number, end: number): LinkRange | null {
  // The selection is a whole link, markers and all.
  const whole = /^\[([^\]]*)\]\(([^)]*)\)$/.exec(text.slice(start, end));
  if (whole) {
    const labelStart = start + 1;
    const addressStart = labelStart + whole[1]!.length + 2;
    return {
      label: [labelStart, labelStart + whole[1]!.length],
      address: [addressStart, addressStart + whole[2]!.length],
    };
  }

  const open = text.lastIndexOf('[', start);
  if (open === -1 || start <= open) return null;
  const middle = text.indexOf('](', open + 1);
  if (middle === -1) return null;
  const close = text.indexOf(')', middle + 2);
  if (close === -1 || end > close + 1) return null;
  // A closing bracket between the opener and a selection in the label means this is another link.
  if (start <= middle && text.slice(open + 1, start).includes(']')) return null;
  return { label: [open + 1, middle], address: [middle + 2, close] };
}

/**
 * Makes a link: the selected text becomes the label and the address is left
 * selected, so it can be typed over. With nothing selected a placeholder label
 * is used. Inside an existing link the address is selected instead.
 */
export function linkEdit(text: string, start: number, end: number): MarkEdit {
  const existing = linkRange(text, start, end);
  if (existing) {
    return { text, start: existing.address[0], end: existing.address[1] };
  }

  const label = text.slice(start, end) || 'link text';
  const address = start + label.length + 3;
  return {
    text: text.slice(0, start) + `[${label}](url)` + text.slice(end),
    start: address,
    end: address + 'url'.length,
  };
}

/** Runs the action for a kind, whichever of the four it is. */
export function applyMark(text: string, start: number, end: number, kind: MarkKind): MarkEdit {
  return kind === 'link' ? linkEdit(text, start, end) : toggleMark(text, start, end, kind);
}

/** What the selection is already formatted as. */
export function detectMarks(text: string, start: number, end: number): MarkMarks {
  return {
    bold: wrapped(text, start, end, '**', '**'),
    // A double underscore is emphasis of a different kind, not italic.
    italic: wrapped(text, start, end, '_', '_') && !wrapped(text, start, end, '__', '__'),
    code: wrapped(text, start, end, '`', '`') && !wrapped(text, start, end, '```', '```'),
    link: linkRange(text, start, end) !== null,
  };
}
