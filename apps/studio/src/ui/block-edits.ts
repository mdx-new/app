/**
 * Block-level edits for the visual editor, and the metadata read from a page's
 * front matter.
 *
 * An edit is a region of the document and what replaces it, not a whole new
 * document. The caller can therefore write it through the browser's own
 * editing command on the source textarea, which keeps undo, and a test can
 * check that no byte outside the region changed.
 */
import { splitBlocks } from './markdown-blocks.ts';

export interface Edit {
  /** Offset of the first byte replaced. */
  from: number;
  /** Offset just past the last byte replaced. */
  to: number;
  /** What takes its place. */
  text: string;
  /** Offset of the block the action moved or made, for putting the caret back. */
  focus?: number;
  /** The selection to leave in the block at `focus`, when a placeholder is chosen. */
  select?: [number, number];
}

/** The document with one region rewritten. */
export function applyEdit(markdown: string, edit: Edit): string {
  return markdown.slice(0, edit.from) + edit.text + markdown.slice(edit.to);
}

/**
 * Moves a block past the next block in a direction, stepping over blank runs.
 * The two blocks trade places and everything between them stays as it was.
 * Returns null at the ends of the page, or when the neighbor is front matter.
 */
export function moveBlock(markdown: string, index: number, step: -1 | 1): Edit | null {
  const blocks = splitBlocks(markdown);
  const block = blocks[index];
  if (!block || block.kind === 'frontmatter' || block.kind === 'blank') return null;
  let at = index + step;
  while (at >= 0 && at < blocks.length && blocks[at]!.kind === 'blank') at += step;
  const other = blocks[at];
  if (!other || other.kind === 'frontmatter') return null;

  const [first, second] = step < 0 ? [other, block] : [block, other];
  const middle = markdown.slice(first.end, second.start);
  // If the last block of the file had no trailing newline, keep the line ending
  // between the swapped blocks so they never fuse onto one line.
  let top = second.text;
  let bottom = first.text;
  if (!top.endsWith('\n') && bottom.endsWith('\n')) {
    const eol = bottom.endsWith('\r\n') ? '\r\n' : '\n';
    top += eol;
    bottom = bottom.slice(0, -eol.length);
  }
  const text = top + middle + bottom;
  // Where the moved block now begins: at the top of the region going up, after
  // the neighbor (and the gap) going down.
  const focus = step < 0 ? first.start : first.start + top.length + middle.length;
  return { from: first.start, to: second.end, text, focus };
}

/**
 * Removes a block, and the blank run beside it, so no double gap is left.
 * The caret lands on the nearest block that is still shown.
 */
export function deleteBlock(markdown: string, index: number): Edit | null {
  const blocks = splitBlocks(markdown);
  const block = blocks[index];
  if (!block || block.kind === 'frontmatter') return null;

  let from = block.start;
  let to = block.end;
  if (block.kind !== 'blank') {
    const next = blocks[index + 1];
    const before = blocks[index - 1];
    if (next?.kind === 'blank') to = next.end;
    else if (before?.kind === 'blank') from = before.start;
  }

  const removed = to - from;
  const later = blocks.find((item) => item.start >= to && item.kind !== 'blank');
  const earlier = [...blocks].reverse().find((item) => item.end <= from && item.kind !== 'blank');
  const focus = later ? later.start - removed : earlier ? earlier.end : 0;
  return { from, to, text: '', focus };
}

/** The words in a paragraph the editor adds, chosen so typing replaces them. */
export const NEW_PARAGRAPH = 'New paragraph';

/**
 * Adds a block after a block, with blank lines on both sides. The text is given
 * with the part to select afterwards, so the writer can type over a placeholder.
 */
export function insertBlockAfter(
  markdown: string,
  index: number,
  content: { text: string; select?: [number, number] },
): Edit | null {
  const blocks = splitBlocks(markdown);
  const block = blocks[index];
  if (!block || block.kind === 'frontmatter') return null;

  const next = blocks[index + 1];
  let at: number;
  let before: string;
  if (next?.kind === 'blank') {
    // The gap is already there: the block goes after all of it.
    at = next.end;
    before = '';
  } else {
    at = block.end;
    before = block.text.endsWith('\n') ? '\n' : '\n\n';
  }
  // A blank line after too, unless the block is the last thing on the page.
  const after = markdown.slice(at).trim() === '' ? '' : '\n';
  // A multi-line block ends with a line ending of its own, so the next block stays apart.
  const body = content.text.endsWith('\n') ? content.text : `${content.text}\n`;
  const text = `${before}${body}${after}`;
  const start = at + before.length;
  const [from, to] = content.select ?? [0, 0];
  return {
    from: at,
    to: at,
    text,
    focus: start + from,
    select: [start + from, start + to],
  };
}

/**
 * Adds a first block to a page that has none yet (empty, or only front matter
 * and blank lines). Keeps front matter untouched and separates the new block
 * cleanly with a blank line when front matter precedes it.
 */
export function insertFirstBlock(
  markdown: string,
  content: { text: string; select?: [number, number] },
): Edit {
  const blocks = splitBlocks(markdown);
  const first = blocks[0];
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const body = content.text.endsWith('\n') ? content.text : `${content.text}${eol}`;
  const [from, to] = content.select ?? [0, 0];

  if (first?.kind === 'frontmatter') {
    const next = blocks[1];
    const at = next?.kind === 'blank' ? next.end : first.end;
    const before = next?.kind === 'blank' ? '' : first.text.endsWith('\n') ? eol : `${eol}${eol}`;
    const after = markdown.slice(at).trim() === '' ? '' : eol;
    const start = at + before.length;
    return {
      from: at,
      to: at,
      text: `${before}${body}${after}`,
      focus: start + from,
      select: [start + from, start + to],
    };
  }

  const after = markdown.trim() === '' ? '' : eol;
  return {
    from: 0,
    to: 0,
    text: `${body}${after}`,
    focus: from,
    select: [from, to],
  };
}

/** Adds a paragraph after a block, with blank lines on both sides. */
export function insertParagraphAfter(markdown: string, index: number): Edit | null {
  return insertBlockAfter(markdown, index, {
    text: NEW_PARAGRAPH,
    select: [0, NEW_PARAGRAPH.length],
  });
}

export interface FrontMatterFields {
  title: string;
  description: string;
  tags: string;
}

/** A scalar as YAML would read it: bare, or quoted. */
function unquote(value: string): string {
  const text = value.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replace(/''/g, "'");
  }
  return text;
}

function asList(value: string): string[] {
  return value
    .split(',')
    .map((item) => unquote(item))
    .filter(Boolean);
}

function hasIndentedAhead(lines: string[], from: number): boolean {
  for (let i = from; i < lines.length; i++) {
    if (lines[i]!.trim() === '') continue;
    return /^\s+\S/.test(lines[i]!);
  }
  return false;
}

function hasListItemAhead(lines: string[], from: number): boolean {
  for (let i = from; i < lines.length; i++) {
    if (lines[i]!.trim() === '') continue;
    return /^\s*-\s+/.test(lines[i]!);
  }
  return false;
}

/**
 * Reads the title, description and tags from the front matter, for the
 * metadata fields. Understands plain scalars, quoted strings, folded text
 * (`|` or `>`), inline lists and block lists; anything else is ignored.
 */
export function readFrontMatter(markdown: string): FrontMatterFields {
  const fields: FrontMatterFields = { title: '', description: '', tags: '' };
  const first = splitBlocks(markdown)[0];
  if (first?.kind !== 'frontmatter') return fields;

  const lines = first.text
    .replace(/\r?\n$/, '')
    .split(/\r?\n/)
    .slice(1, -1);
  const listed: Record<string, string[]> = {};
  const folded: Record<string, string[]> = {};
  let open: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && open && !folded[open]) {
      const items = listed[open] ?? [];
      items.push(unquote(item[1]!));
      listed[open] = items;
      continue;
    }
    if (open && !folded[open] && listed[open] && line.trim() === '' && hasListItemAhead(lines, i + 1)) {
      continue;
    }
    if (open && folded[open]) {
      if (/^\s+\S/.test(line)) {
        folded[open]!.push(line.trim());
        continue;
      }
      if (line.trim() === '' && hasIndentedAhead(lines, i + 1)) {
        continue;
      }
    }
    const pair = /^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/.exec(line);
    if (!pair) {
      open = null;
      continue;
    }
    const key = pair[1]!;
    const value = pair[2]!.trim();
    if (/^[|>](?:[+-][1-9]?|[1-9][+-]?)?(?:[ \t]+#.*)?$/.test(value)) {
      folded[key] = [];
      open = key;
      continue;
    }
    open = value === '' ? key : null;
    if (key === 'title') fields.title = unquote(value);
    else if (key === 'description') fields.description = unquote(value);
    else if (key === 'tags') {
      if (value.startsWith('[') && value.endsWith(']')) fields.tags = asList(value.slice(1, -1)).join(', ');
      else if (value !== '') fields.tags = asList(unquote(value)).join(', ');
      else listed.tags = [];
    }
  }

  if (folded.title?.length) fields.title = folded.title.join(' ');
  if (folded.description?.length) fields.description = folded.description.join(' ');
  if (listed.tags?.length) fields.tags = listed.tags.join(', ');
  return fields;
}
