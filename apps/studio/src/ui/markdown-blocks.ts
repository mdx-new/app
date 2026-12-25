/**
 * Splits a page into the blocks a visual editor works on, and puts them back.
 *
 * The one promise kept here is that an edit never changes a byte it did not
 * touch. The blocks of a document are contiguous ranges that cover it exactly,
 * so joining their text gives the original back, and replacing one block
 * leaves every other byte where it was. This file knows nothing about React or
 * the compiler: it is plain text handling that both sides can share.
 *
 * It is deliberately forgiving. A fence that is never closed runs to the end,
 * an unclosed component stays on its own line, and blank runs are kept as
 * blocks of their own, so nothing can silently disappear.
 */

export type BlockKind =
  | 'frontmatter'
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'quote'
  | 'code'
  | 'table'
  | 'component'
  | 'html'
  | 'blank'
  | 'other';

export interface Block {
  kind: BlockKind;
  text: string;
  /** Offset of the first byte of the block. */
  start: number;
  /** Offset just past the last byte of the block. */
  end: number;
}

/** One line with the pieces kept apart: the whole line, its text, and its ending. */
interface Line {
  start: number;
  end: number;
  /** The line including its line ending. */
  text: string;
  /** The line without its line ending, for matching. */
  body: string;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const QUOTE = /^ {0,3}>/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
const SETEXT = /^ {0,3}(?:=+|-+)[ \t]*$/;
const THEMATIC = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const COMPONENT = /^[ \t]*<([A-Z][\w.-]*)/;
const HTML = /^[ \t]*<([a-z][a-z0-9]*)(?=[\s/>])/;
const FRONT_MATTER = /^---[ \t]*$/;

/** Lowercase HTML tags that open a block, as in CommonMark. */
const BLOCK_HTML = new Set([
  'address',
  'article',
  'aside',
  'base',
  'basefont',
  'blockquote',
  'body',
  'caption',
  'center',
  'col',
  'colgroup',
  'dd',
  'details',
  'dialog',
  'dir',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'frame',
  'frameset',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'head',
  'header',
  'hr',
  'html',
  'iframe',
  'legend',
  'li',
  'link',
  'main',
  'menu',
  'menuitem',
  'nav',
  'noframes',
  'ol',
  'optgroup',
  'option',
  'p',
  'param',
  'search',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'title',
  'tr',
  'track',
  'ul',
]);

/** Tags that end by themselves, so they never need a closing partner. */
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/** Cuts a document into lines, keeping each line ending exactly as it was. */
function toLines(source: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf('\n', start);
    const end = newline === -1 ? source.length : newline + 1;
    const text = source.slice(start, end);
    let body = text.endsWith('\n') ? text.slice(0, -1) : text;
    if (body.endsWith('\r')) body = body.slice(0, -1);
    lines.push({ start, end, text, body });
    start = end;
  }
  return lines;
}

/** A line's text and ending, for the parts of an edit that are copied rather than parsed. */
function stripEol(text: string): { body: string; eol: string } {
  if (text.endsWith('\r\n')) return { body: text.slice(0, -2), eol: '\r\n' };
  if (text.endsWith('\n')) return { body: text.slice(0, -1), eol: '\n' };
  if (text.endsWith('\r')) return { body: text.slice(0, -1), eol: '\r' };
  return { body: text, eol: '' };
}

function isTableDelimiter(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|');
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell.trim()));
}

/** True when a line would begin a new block, so a paragraph must stop before it. */
function beginsBlock(body: string): boolean {
  return (
    FENCE.test(body) ||
    HEADING.test(body) ||
    QUOTE.test(body) ||
    LIST_ITEM.test(body) ||
    THEMATIC.test(body) ||
    COMPONENT.test(body) ||
    (HTML.test(body) && BLOCK_HTML.has(HTML.exec(body)?.[1] ?? ''))
  );
}

interface Tag {
  name: string;
  closing: boolean;
  selfClosing: boolean;
  /** Offset just past the closing `>`. */
  end: number;
}

/**
 * Reads one tag from `at` (which must be a `<`). Strings and braces in the
 * attributes are stepped over, so a `>` inside `{a > b}` or `title="a > b"`
 * does not end the tag early. Returns null for a lone `<` in prose.
 */
function readTag(source: string, at: number): Tag | null {
  let i = at + 1;
  let closing = false;
  if (source[i] === '/') {
    closing = true;
    i += 1;
  }
  let name = '';
  const named = /^[A-Za-z][\w.:-]*/.exec(source.slice(i));
  if (named) {
    name = named[0]!;
    i += name.length;
  } else if (source[i] !== '>') {
    return null;
  }
  let brace = 0;
  let quote: string | null = null;
  while (i < source.length) {
    const ch = source[i]!;
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') brace += 1;
    else if (ch === '}') {
      if (brace > 0) brace -= 1;
    } else if (brace === 0 && ch === '>') {
      return { name, closing, selfClosing: source[i - 1] === '/', end: i + 1 };
    }
    i += 1;
  }
  return null;
}

interface Scan {
  /** Offset just past the element's closing `>`, or the end of the source. */
  end: number;
  /** False when the element was never closed. */
  closed: boolean;
}

/**
 * Walks from an opening `<` to the end of the element it starts, keeping a
 * stack of open tag names so nested components are matched by name. Braces and
 * quotes are honoured in the same way as `readTag`.
 */
function scanElement(source: string, at: number): Scan {
  const stack: string[] = [];
  let brace = 0;
  let quote: string | null = null;
  let i = at;
  while (i < source.length) {
    const ch = source[i]!;
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '{') {
      brace += 1;
      i += 1;
      continue;
    }
    if (ch === '}') {
      if (brace > 0) brace -= 1;
      i += 1;
      continue;
    }
    if (brace > 0) {
      // Inside an expression, only strings need care; tags do not start here.
      if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      i += 1;
      continue;
    }
    if (ch !== '<') {
      i += 1;
      continue;
    }
    const tag = readTag(source, i);
    if (!tag) {
      i += 1;
      continue;
    }
    i = tag.end;
    if (tag.closing) {
      if (stack.length === 0) continue; // a stray close, ignored
      const match = stack.lastIndexOf(tag.name);
      if (match === -1) stack.pop();
      else stack.length = match;
      if (stack.length === 0) return { end: i, closed: true };
    } else if (!tag.selfClosing && !(tag.name === tag.name.toLowerCase() && VOID.has(tag.name))) {
      stack.push(tag.name);
    } else if (stack.length === 0) {
      return { end: i, closed: true };
    }
  }
  return { end: source.length, closed: false };
}

/** The end of the line that contains `at`, so every block starts and ends on a boundary. */
function lineEndAfter(source: string, at: number): number {
  const newline = source.indexOf('\n', at);
  return newline === -1 ? source.length : newline + 1;
}

/**
 * Cuts a document into blocks. The blocks are contiguous and cover the input
 * exactly: joining their text always gives the document back.
 */
export function splitBlocks(markdown: string): Block[] {
  const lines = toLines(markdown);
  const blocks: Block[] = [];
  const count = lines.length;
  let i = 0;

  const add = (kind: BlockKind, from: number, to: number) => {
    const start = lines[from]!.start;
    const end = lines[to - 1]!.end;
    blocks.push({ kind, text: markdown.slice(start, end), start, end });
  };

  // Front matter sits only at the very top, and closes at a `---` of its own.
  if (count > 0 && FRONT_MATTER.test(lines[0]!.body)) {
    let close = -1;
    for (let j = 1; j < count; j++) {
      if (FRONT_MATTER.test(lines[j]!.body)) {
        close = j;
        break;
      }
    }
    if (close !== -1) {
      add('frontmatter', 0, close + 1);
      i = close + 1;
    }
  }

  while (i < count) {
    const body = lines[i]!.body;

    if (body.trim() === '') {
      let j = i + 1;
      while (j < count && lines[j]!.body.trim() === '') j++;
      add('blank', i, j);
      i = j;
      continue;
    }

    const fence = FENCE.exec(body);
    if (fence) {
      const marker = fence[1]!;
      let j = i + 1;
      for (; j < count; j++) {
        const close = FENCE_CLOSE.exec(lines[j]!.body);
        if (close && close[1]![0] === marker[0] && close[1]!.length >= marker.length) break;
      }
      // An unclosed fence runs to the end, so the rest of the page is never cut in half.
      const last = Math.min(j, count - 1);
      add('code', i, last + 1);
      i = last + 1;
      continue;
    }

    if (HEADING.test(body)) {
      add('heading', i, i + 1);
      i += 1;
      continue;
    }

    if (THEMATIC.test(body)) {
      add('other', i, i + 1);
      i += 1;
      continue;
    }

    if (QUOTE.test(body)) {
      let j = i + 1;
      while (j < count && QUOTE.test(lines[j]!.body)) j++;
      add('quote', i, j);
      i = j;
      continue;
    }

    if (LIST_ITEM.test(body)) {
      let j = i + 1;
      while (j < count) {
        const next = lines[j]!.body;
        if (LIST_ITEM.test(next) || /^[ \t]+\S/.test(next)) {
          j += 1;
          continue;
        }
        if (next.trim() === '') {
          let k = j;
          while (k < count && lines[k]!.body.trim() === '') k++;
          if (k < count && (LIST_ITEM.test(lines[k]!.body) || /^[ \t]+\S/.test(lines[k]!.body))) {
            j = k;
            continue;
          }
        }
        break;
      }
      add('list', i, j);
      i = j;
      continue;
    }

    if (COMPONENT.test(body)) {
      const from = i;
      const at = lines[i]!.start + body.indexOf('<');
      const scan = scanElement(markdown, at);
      // A component that is never closed keeps the rest of the page editable.
      const end = scan.closed ? lineEndAfter(markdown, scan.end) : lines[i]!.end;
      let j = from;
      while (j < count && lines[j]!.end <= end) j++;
      add('component', from, j);
      i = j;
      continue;
    }

    const html = HTML.exec(body);
    if (html && BLOCK_HTML.has(html[1]!)) {
      const from = i;
      const at = lines[i]!.start + body.indexOf('<');
      const scan = scanElement(markdown, at);
      let end: number;
      if (scan.closed) {
        end = lineEndAfter(markdown, scan.end);
      } else {
        // Raw HTML blocks in Markdown end at a blank line.
        let k = from + 1;
        while (k < count && lines[k]!.body.trim() !== '') k++;
        end = lines[k - 1]!.end;
      }
      let j = from;
      while (j < count && lines[j]!.end <= end) j++;
      add('html', from, j);
      i = j;
      continue;
    }

    if (body.includes('|') && i + 1 < count && isTableDelimiter(lines[i + 1]!.body)) {
      let j = i + 2;
      while (j < count && lines[j]!.body.trim() !== '' && lines[j]!.body.includes('|')) j++;
      add('table', i, j);
      i = j;
      continue;
    }

    // Everything else is a paragraph, unless a setext underline turns it into a heading.
    const from = i;
    let kind: BlockKind = 'paragraph';
    let j = i;
    while (j < count) {
      const next = lines[j]!.body;
      if (next.trim() === '') break;
      if (j > from && SETEXT.test(next)) {
        j += 1;
        kind = 'heading';
        break;
      }
      if (j > from && beginsBlock(next)) break;
      j += 1;
    }
    add(kind, from, j);
    i = j;
  }

  return blocks;
}

/** Replaces one block and leaves every other byte of the document as it was. */
export function replaceBlock(markdown: string, index: number, text: string): string {
  const target = splitBlocks(markdown)[index];
  if (!target) return markdown;
  return markdown.slice(0, target.start) + text + markdown.slice(target.end);
}

const PLAIN = /^[A-Za-z0-9_][A-Za-z0-9_ ./@+-]*$/;
const RESERVED = /^(?:true|false|null|yes|no|on|off|~)$/i;
const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;

/** Writes a value so YAML reads it back as the same string. */
function yamlScalar(value: string): string {
  if (value === value.trim() && PLAIN.test(value) && !RESERVED.test(value) && !NUMBER.test(value)) {
    return value;
  }
  // A JSON string is also a valid YAML double-quoted scalar.
  return JSON.stringify(value);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export type FrontMatterValue = string | string[] | undefined;

/** Formats a front matter value as YAML, or returns null when the key should be removed. */
function formatYamlValue(value: FrontMatterValue): string | null {
  if (value === undefined) return null;
  if (Array.isArray(value)) {
    const items = value.map((item) => item.trim()).filter(Boolean);
    if (items.length === 0) return null;
    return `[${items.map(yamlScalar).join(', ')}]`;
  }
  if (value === '') return null;
  return yamlScalar(value);
}

function hasContinuationAhead(lines: { body: string }[], from: number): boolean {
  for (let i = from; i < lines.length; i++) {
    const body = lines[i]!.body;
    if (body.trim() === '') continue;
    return /^[ \t]+\S/.test(body) || /^[ \t]*-[ \t]+/.test(body);
  }
  return false;
}

/** Updates keys in place and appends the rest, keeping every other front matter line as it was. */
function mergeFields(inner: Line[], fields: [string, FrontMatterValue][], eol: string): string[] {
  const out = inner.map((line) => ({ body: line.body, text: line.text }));
  for (const [key, value] of fields) {
    const pattern = new RegExp(`^${escapeRegExp(key)}[ \\t]*:`);
    const at = out.findIndex((line) => pattern.test(line.body));
    const formatted = formatYamlValue(value);
    if (at === -1) {
      if (formatted === null) continue;
      const body = `${key}: ${formatted}`;
      out.push({ body, text: body + eol });
    } else {
      // A block list or folded value continues on the lines below (possibly across blank
      // lines), and those belong to the key: they go with it rather than being left orphaned.
      let end = at + 1;
      while (end < out.length) {
        const body = out[end]!.body;
        if (/^[ \t]+\S/.test(body) || /^[ \t]*-[ \t]+/.test(body)) {
          end += 1;
        } else if (body.trim() === '' && hasContinuationAhead(out, end + 1)) {
          end += 1;
        } else {
          break;
        }
      }
      if (formatted === null) {
        out.splice(at, end - at);
      } else {
        const old = stripEol(out[at]!.text).eol;
        const body = `${key}: ${formatted}`;
        out[at] = { body, text: body + (old || eol) };
        out.splice(at + 1, end - at - 1);
      }
    }
  }
  return out.map((line) => line.text);
}

/**
 * Sets keys in the front matter, adding a front matter block at the top when
 * there is none. Arrays are written as YAML lists so schema-checked fields like
 * `tags` stay valid, and empty or undefined values remove the key. Only the
 * front matter block is touched; the rest of the page is returned byte for byte.
 */
export function setFrontMatter(markdown: string, fields: Record<string, FrontMatterValue>): string {
  const entries = Object.entries(fields);
  if (entries.length === 0) return markdown;

  const first = splitBlocks(markdown)[0];
  if (first?.kind === 'frontmatter') {
    const lines = toLines(first.text);
    const opening = lines[0]!;
    const closing = lines[lines.length - 1]!;
    const eol = stripEol(opening.text).eol || '\n';
    const merged = mergeFields(lines.slice(1, -1), entries, eol);
    return (
      markdown.slice(0, first.start) +
      opening.text +
      merged.join('') +
      closing.text +
      markdown.slice(first.end)
    );
  }

  const lines = entries
    .map(([key, value]) => {
      const formatted = formatYamlValue(value);
      return formatted === null ? null : `${key}: ${formatted}`;
    })
    .filter((line): line is string => line !== null);
  if (lines.length === 0) return markdown;

  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const body = lines.map((line) => `${line}${eol}`).join('');
  return `---${eol}${body}---${eol}${markdown}`;
}
