/**
 * Imports a Nextra project: finds the folder that holds the pages (`content/`, `pages/` or
 * `app/`), converts every page, copies `public/` and the other files, turns `_meta.json` (or
 * `_meta.js`) into `_meta.json` files, reads `theme.config.jsx` and `next.config.js` as text,
 * and writes a report of what could not be translated.
 *
 * Nextra settings files are JavaScript, and this importer NEVER runs them. A literal is read
 * when it is plainly written; anything built by code is reported as not read instead of
 * guessed at.
 *
 * Nothing in the source folder is changed or deleted. The result is a new MDX.new project
 * in another folder, which a person can read, edit and publish.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parsePage } from '@mdxnew/compiler';
import { frontMatterSchema } from '@mdxnew/content-model';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { anchorMap, type LinkFixer, rewriteLinks, routeOf } from './links.ts';
import { closesFence, fenceOf, toMdx } from './markdown.ts';
import type { ImportResult } from './mkdocs.ts';
import { inside, insideReal } from './paths.ts';
import { type ImportReport, note, reportMarkdown } from './report.ts';

export interface NextraOptions {
  /** The Nextra project: the folder with next.config.js and the pages. */
  root: string;
  /** Where the MDX.new project is written. Must be empty, or missing. */
  out: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
}

const PAGE = /\.(md|mdx|markdown)$/i;
/** An address that is already complete: a scheme (https:) or protocol-relative (//). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
/** The files Nextra reads as navigation rather than serving as pages. */
const META = /^_meta\.(json|js|mjs|cjs|ts|tsx)$/i;
/** theme.config.jsx and its siblings. All of them are JavaScript. */
const THEME_CONFIG = ['theme.config.jsx', 'theme.config.tsx', 'theme.config.js', 'theme.config.ts'];
/** next.config.js and its siblings. */
const NEXT_CONFIG = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'];

/**
 * Every file under `folder`, as paths relative to it with forward slashes. `.git`,
 * `node_modules` and `.next` are repository housekeeping, not documentation, so they are
 * skipped; so is the folder being written into. A symlink is followed to what it points at,
 * and a broken one is reported.
 */
function walk(folder: string, skip: string, report: ImportReport): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  // The folder as the file system really has it, so a link's target can be compared.
  const start = realpathSync(folder);
  const visit = (current: string) => {
    const real = realpathSync(current);
    if (!inside(start, real)) {
      note(
        report.warnings,
        path.relative(folder, current),
        'A link points outside the project, so it was not followed.',
      );
      return;
    }
    if (seen.has(real)) return; // a symlink that points back at a folder already read
    seen.add(real);
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.next') continue;
      const full = path.join(current, entry.name);
      if (path.resolve(full) === skip) continue;
      const relative = path.relative(folder, full).split(path.sep).join('/');
      try {
        const info = statSync(full); // follows a symlink to its target
        if (info.isDirectory()) visit(full);
        else if (info.isFile()) {
          if (inside(start, realpathSync(full))) found.push(relative);
          else note(report.warnings, relative, 'A link points outside the project, so it was not copied.');
        } else
          note(report.warnings, relative, 'The entry is neither a file nor a folder, so it was skipped.');
      } catch {
        note(
          report.warnings,
          relative,
          'The entry could not be read (a broken symlink?), so it was skipped.',
        );
      }
    }
  };
  visit(folder);
  return found.sort();
}

function write(file: string, content: string | Buffer): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/** A plain mapping, as opposed to a list, a string, a number or nothing. */
function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(report: ImportReport, name: string): void {
  report.converted[name] = (report.converted[name] ?? 0) + 1;
}

/** The label a `_meta` entry gives: a plain string, or its `title`. */
function titleOf(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry;
  return isMapping(entry) && typeof entry.title === 'string' ? entry.title : undefined;
}

/** Applies a change to every line that is not inside a code fence. */
function outsideFences(text: string, change: (line: string) => string): string {
  let fence: string | null = null;
  return text
    .split('\n')
    .map((line) => {
      const marker = fenceOf(line);
      if (fence) {
        if (closesFence(marker, fence)) fence = null;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      return change(line);
    })
    .join('\n');
}

/** How many columns of whitespace a line starts with. A tab counts as four. */
function indentOf(line: string): number {
  let columns = 0;
  for (const character of line) {
    if (character === ' ') columns += 1;
    else if (character === '\t') columns += 4;
    else break;
  }
  return columns;
}

/** Removes up to `columns` of leading whitespace, never content. */
function stripIndent(line: string, columns: number): string {
  let left = columns;
  let at = 0;
  while (left > 0 && at < line.length) {
    const character = line[at]!;
    if (character === ' ') left -= 1;
    else if (character === '\t') left -= 4;
    else break;
    at += 1;
  }
  return line.slice(at);
}

/** Removes the indentation every line shares, so component bodies can be read on their own. */
function dedent(lines: string[]): string[] {
  const widths = lines.filter((line) => line.trim()).map(indentOf);
  const common = widths.length ? Math.min(...widths) : 0;
  if (!common) return lines;
  return lines.map((line) => (line.trim() ? stripIndent(line, common) : ''));
}

function indentLines(lines: string[], indent: string): string[] {
  if (!indent) return lines;
  return lines.map((line) => (line === '' ? '' : indent + line));
}

/** A readable title from a file or folder name: "get-started" becomes "Get started". */
function titleFromName(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ---- reading JavaScript as text ------------------------------------------------------------

/** What a JavaScript literal can hold, as this importer reads it. */
type JsValue = string | number | boolean | null | JsValue[] | { [key: string]: JsValue };

/** Skips whitespace and JavaScript comments. */
function skipSpace(text: string, at: number): number {
  for (;;) {
    while (at < text.length && /\s/.test(text[at]!)) at += 1;
    if (text.startsWith('//', at)) {
      const end = text.indexOf('\n', at);
      at = end === -1 ? text.length : end + 1;
      continue;
    }
    if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2);
      at = end === -1 ? text.length : end + 2;
      continue;
    }
    return at;
  }
}

/**
 * Reads one JavaScript literal (a string, number, true/false/null, array or object) from
 * `at`. Anything else, such as a name, a call or a spread, is not a literal: it returns
 * undefined, and the caller falls back to something it can read. This never runs code.
 */
function readLiteral(text: string, at: number): { value: JsValue; next: number } | undefined {
  at = skipSpace(text, at);
  const start = text[at];
  if (start === undefined) return undefined;

  if (start === '[') {
    const items: JsValue[] = [];
    at += 1;
    for (;;) {
      at = skipSpace(text, at);
      if (text[at] === ']') return { value: items, next: at + 1 };
      const item = readLiteral(text, at);
      if (!item) return undefined;
      items.push(item.value);
      at = skipSpace(text, item.next);
      if (text[at] === ',') {
        at += 1;
        continue;
      }
      if (text[at] === ']') return { value: items, next: at + 1 };
      return undefined;
    }
  }

  if (start === '{') {
    const entries: { [key: string]: JsValue } = {};
    at += 1;
    for (;;) {
      at = skipSpace(text, at);
      if (text[at] === '}') return { value: entries, next: at + 1 };
      let key: string;
      if (text[at] === '"' || text[at] === "'" || text[at] === '`') {
        const read = readLiteral(text, at);
        if (!read || typeof read.value !== 'string') return undefined;
        key = read.value;
        at = read.next;
      } else {
        const name = /^[A-Za-z_$][\w$-]*/.exec(text.slice(at));
        if (!name) return undefined;
        key = name[0]!;
        at += key.length;
      }
      at = skipSpace(text, at);
      if (text[at] !== ':') return undefined;
      const value = readLiteral(text, at + 1);
      if (!value) return undefined;
      entries[key] = value.value;
      at = skipSpace(text, value.next);
      if (text[at] === ',') {
        at += 1;
        continue;
      }
      if (text[at] === '}') return { value: entries, next: at + 1 };
      return undefined;
    }
  }

  if (start === '"' || start === "'" || start === '`') {
    let value = '';
    at += 1;
    while (at < text.length) {
      const character = text[at]!;
      if (character === '\\') {
        const escaped = text[at + 1];
        if (escaped === undefined) return undefined;
        value += escaped === 'n' ? '\n' : escaped === 't' ? '\t' : escaped === 'r' ? '\r' : escaped;
        at += 2;
        continue;
      }
      // A template with an expression is not a plain string.
      if (start === '`' && character === '$' && text[at + 1] === '{') return undefined;
      if (character === start) return { value, next: at + 1 };
      value += character;
      at += 1;
    }
    return undefined;
  }

  const rest = text.slice(at);
  const word = /^(?:true|false|null)\b/.exec(rest);
  if (word) {
    const value = word[0] === 'null' ? null : word[0] === 'true';
    return { value, next: at + word[0]!.length };
  }
  const number = /^-?\d+(?:\.\d+)?/.exec(rest);
  if (number) return { value: Number(number[0]!), next: at + number[0]!.length };
  return undefined;
}

/** True when only a semicolon, whitespace or a comment is left after `at`. */
function atEnd(text: string, at: number): boolean {
  let rest = text.slice(skipSpace(text, at));
  if (rest.startsWith(';')) rest = rest.slice(1);
  return rest.trim() === '';
}

/**
 * The object a settings file exports, when it is a plain literal. `module.exports = {…}` and
 * `export default {…}` are read directly; `export default meta` is followed to
 * `const meta = {…}`. Anything else returns undefined.
 */
function exportedLiteral(text: string): JsValue | undefined {
  const marker = /(?:module\.exports\s*=|export\s+default)\s*/.exec(text);
  if (!marker) return undefined;
  const rest = text.slice(marker.index + marker[0]!.length);
  const direct = readLiteral(rest, 0);
  if (direct && atEnd(rest, direct.next)) return direct.value;
  const name = /^([A-Za-z_$][\w$]*)/.exec(rest.trimStart())?.[1];
  if (!name) return undefined;
  const declaration = new RegExp(`(?:const|let|var)\\s+${name}\\s*(?::[^=]+)?=`).exec(text);
  if (!declaration) return undefined;
  const after = text.slice(declaration.index + declaration[0]!.length);
  return readLiteral(after, 0)?.value;
}

/**
 * The text of a balanced `open…close` pair starting at `at`, strings and comments included,
 * so a `]` inside a quoted label does not end an array early.
 */
function sliceBalanced(text: string, at: number, open: string, close: string): string | undefined {
  if (text[at] !== open) return undefined;
  let depth = 0;
  let quote: string | null = null;
  for (let index = at; index < text.length; index += 1) {
    const character = text[index]!;
    if (quote) {
      if (character === '\\') {
        index += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (text.startsWith('//', index)) {
      const end = text.indexOf('\n', index);
      index = end === -1 ? text.length : end;
      continue;
    }
    if (text.startsWith('/*', index)) {
      const end = text.indexOf('*/', index + 2);
      index = end === -1 ? text.length : end + 1;
      continue;
    }
    if (character === open) depth += 1;
    else if (character === close) {
      depth -= 1;
      if (depth === 0) return text.slice(at, index + 1);
    }
  }
  return undefined;
}

/** One plainly quoted setting from a JavaScript file, read as text. */
function quotedSetting(text: string, key: string): string | undefined {
  const found = new RegExp(
    `\\b${key}\\s*:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)"|\`([^\`$]*)\`)`,
  ).exec(text);
  if (!found) return undefined;
  const value = found[1] ?? found[2] ?? found[3];
  return value === undefined ? undefined : value.replace(/\\(.)/g, '$1');
}

/**
 * The text of one property in a JSX settings file, read as text: from `key:` to the comma or
 * line end that closes it, counting braces, brackets, parentheses and angle brackets so a
 * multi-line JSX value is kept whole. Nothing is run.
 */
function property(text: string, key: string): string | undefined {
  const found = new RegExp(`\\b${key}\\s*:`).exec(text);
  if (!found) return undefined;
  let at = found.index + found[0]!.length;
  let depth = 0;
  let quote: string | null = null;
  const start = at;
  for (; at < text.length; at += 1) {
    const character = text[at]!;
    if (quote) {
      if (character === '\\') at += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (character === '<' && /[A-Za-z/]/.test(text[at + 1] ?? '')) depth += 1;
    else if (character === '>' && depth > 0) depth -= 1;
    else if (character === '{' || character === '[' || character === '(') depth += 1;
    else if (character === '}' || character === ']' || character === ')') depth -= 1;
    else if (depth <= 0 && (character === ',' || character === '\n')) break;
  }
  return text.slice(start, at).trim() || undefined;
}

/** The words of a JSX or quoted snippet, tags and punctuation removed. */
function wordsOf(snippet: string | undefined): string | undefined {
  if (!snippet) return undefined;
  const trimmed = snippet.trim();
  const quoted = /^['"`]([^'"`]*)['"`]$/.exec(trimmed);
  if (quoted) return quoted[1]!.trim() || undefined;
  const text = trimmed
    .replace(/<[^>]*>/g, ' ')
    .replace(/[{}[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || undefined;
}

// ---- front matter -------------------------------------------------------------------------

interface FrontMatterBlock {
  /** The line of the closing delimiter. */
  end: number;
  /** What the YAML between the delimiters means. */
  value: unknown;
  /** Why the YAML could not be read, when it could not. */
  error?: string;
}

/**
 * The front matter at the top of a page, if there is one. It opens with `---` at column 0
 * and closes with `---` or `...` at column 0. A delimiter inside a code fence does not
 * close it.
 */
function readFrontMatter(text: string): FrontMatterBlock | null {
  const lines = text.split(/\r?\n/);
  if (!/^---\s*$/.test(lines[0] ?? '')) return null;
  let fence: string | null = null;
  for (let at = 1; at < lines.length; at += 1) {
    const line = lines[at]!;
    const marker = fenceOf(line);
    if (fence) {
      if (closesFence(marker, fence)) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    if (!/^(?:---|\.\.\.)\s*$/.test(line)) continue;
    const raw = lines.slice(1, at).join('\n');
    try {
      // An empty block is an empty mapping, not a missing one.
      return { end: at, value: raw.trim() === '' ? {} : parseYaml(raw) };
    } catch (error) {
      return { end: at, value: undefined, error: error instanceof Error ? error.message : String(error) };
    }
  }
  return null;
}

/** Adds or replaces fields in a page's front matter, keeping the rest that has a meaning here. */
function setFrontMatter(
  text: string,
  fields: Record<string, unknown>,
  handlers: { dropped?: (key: string) => void; warn?: (message: string) => void } = {},
): string {
  const lines = text.split('\n');
  const block = readFrontMatter(text);
  if (block) {
    if (block.error !== undefined) {
      handlers.warn?.(`The front matter could not be read (${block.error}) and was kept as it is.`);
      return text;
    }
    if (!isMapping(block.value)) {
      handlers.warn?.('The front matter is not a key/value mapping and was kept as it is.');
      return text;
    }
    const existing = block.value;
    const kept: Record<string, unknown> = {};
    let changed = false;
    for (const [key, value] of Object.entries(existing)) {
      // A key this project does not know would stop the build, so it is dropped and named.
      const field = frontMatterSchema.shape[key as keyof typeof frontMatterSchema.shape];
      if (field?.safeParse(value).success) kept[key] = value;
      else if (field) {
        handlers.warn?.(
          `The front matter key "${key}" has a value this project does not understand, so it was dropped.`,
        );
        changed = true;
      } else {
        handlers.dropped?.(key);
        changed = true;
      }
    }
    const merged = { ...kept, ...fields };
    // Nothing to add and nothing to drop: the page keeps its front matter byte for byte.
    if (!changed && JSON.stringify(merged) === JSON.stringify(existing)) return text;
    return ['---', stringifyYaml(merged).trimEnd(), '---', ...lines.slice(block.end + 1)].join('\n');
  }
  if (!Object.keys(fields).length) return text;
  return ['---', stringifyYaml(fields).trimEnd(), '---', '', ...lines].join('\n');
}

/** A readable fallback title for a page: its file name, or "Home" for a folder's index. */
function fallbackTitle(name: string): string {
  const base = path.posix.basename(name).replace(PAGE, '');
  if (base !== 'index') return titleFromName(base);
  const owner = path.posix.basename(path.posix.dirname(name));
  return owner ? titleFromName(owner) : 'Home';
}

/** The first level-1 heading outside a code block, from `start` on, with its line number. */
function firstHeading(lines: string[], start = 0): { text: string; at: number } | null {
  let fence: string | null = null;
  for (let at = start; at < lines.length; at += 1) {
    const line = lines[at]!;
    const marker = fenceOf(line);
    if (fence) {
      if (closesFence(marker, fence)) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    const heading = /^#\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const clean = heading[1]!
        .replace(/\\([{}[\]])/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[`*]|<[^>]+>/g, '')
        .trim();
      return { text: clean, at };
    }
  }
  return null;
}

// ---- components ---------------------------------------------------------------------------

interface ConvertContext {
  /** The page in the new project, for the report. */
  file: string;
  report: ImportReport;
  /** False turns tab groups into labeled sections instead (a page that cannot be MDX). */
  tabs?: boolean;
  /** True inside a tab group, where a tab is a tab. */
  inTabs?: boolean;
  /** The tab labels a `<Tabs items={…}>` gives its children, in order. */
  tabTitles?: string[];
  /** Which tab is being converted, shared by every nested call of one group. */
  tabAt?: { next: number };
}

/** Nextra callout types, mapped to the five GitHub callout kinds this project reads. */
const CALLOUTS: Record<string, string> = {
  default: 'NOTE',
  info: 'NOTE',
  warning: 'WARNING',
  error: 'CAUTION',
  important: 'IMPORTANT',
};

/** Components MDX.new itself knows under the same name, which are kept as they are. */
const NATIVE = new Set([
  'Frame',
  'Tooltip',
  'Icon',
  'Badge',
  'Columns',
  'Column',
  'ParamField',
  'ResponseField',
  'RequestExample',
  'ResponseExample',
]);

/** A JSX tag name: `Tabs`, or Nextra's dotted `Tabs.Tab`. */
const TAG = String.raw`[A-Z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*`;
const ATTRS = String.raw`((?:\s+(?:[^\s/>"'{]|\/(?!>)|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})+)*)`;
const OPEN_SELF = new RegExp(`^([ \\t]*)<(${TAG})${ATTRS}\\s*\\/>\\s*$`);
const OPEN = new RegExp(`^([ \\t]*)<(${TAG})${ATTRS}\\s*>\\s*$`);
const CLOSE = new RegExp(`^([ \\t]*)<\\/(${TAG})>\\s*$`);
const PAIRED = new RegExp(`^([ \\t]*)<(${TAG})${ATTRS}\\s*>(.*)<\\/\\2>\\s*$`);
const INLINE = new RegExp(String.raw`<(${TAG})${ATTRS}\s*\/>|<(${TAG})${ATTRS}\s*>([\s\S]*?)<\/\3>`, 'g');

/** An `import` line, with the module it imports from. */
const IMPORT = /^\s*import\s+(?:(?:[\w$*{}\s,]+)\s+from\s+)?['"]([^'"]+)['"]\s*;?\s*$/;

/** Removes JSX attributes whose value holds a nested JSX element (`icon={<Foo />}`). */
function dropJsxAttributes(attrs: string, report: ImportReport, file: string): string {
  let out = '';
  let at = 0;
  const pattern = /\s+[A-Za-z][\w-]*=\{/g;
  while (at < attrs.length) {
    pattern.lastIndex = at;
    const match = pattern.exec(attrs);
    if (!match) {
      out += attrs.slice(at);
      break;
    }
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let quote: string | null = null;
    let end = -1;
    for (let i = open; i < attrs.length; i += 1) {
      const ch = attrs[i]!;
      if (quote) {
        if (ch === '\\') i += 1;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end !== -1 && /<[A-Za-z/]/.test(attrs.slice(open + 1, end))) {
      note(report.warnings, file, 'An attribute holding JSX code was removed.');
      out += attrs.slice(at, match.index);
      at = end + 1;
    } else {
      out += attrs.slice(at, open + 1);
      at = open + 1;
    }
  }
  return out;
}
/** The value of one attribute, written as `name="text"`, `name='text'` or `name={literal}`. */
function attribute(attrs: string, name: string): string | undefined {
  const found = new RegExp(String.raw`(?:^|\s)${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^{}]*)\})`).exec(
    attrs,
  );
  return found ? (found[1] ?? found[2] ?? found[3]) : undefined;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * The line of the closing tag that matches the one opened before `start`. Tags of the same
 * name nest, and a tag written inside a code block is only an example, so fences are
 * followed too.
 */
function findClose(lines: string[], start: number, tag: string): number {
  let depth = 1;
  let fence: string | null = null;
  for (let at = start; at < lines.length; at += 1) {
    const line = lines[at]!;
    const marker = fenceOf(line);
    if (fence) {
      if (closesFence(marker, fence)) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    const close = CLOSE.exec(line);
    if (close && close[2] === tag) {
      depth -= 1;
      if (depth === 0) return at;
      continue;
    }
    if (!OPEN_SELF.test(line) && OPEN.test(line)) {
      const open = OPEN.exec(line)!;
      if (open[2] === tag) depth += 1;
    }
  }
  return -1;
}

/** The quoted strings of a `<Tabs items={…}>` list, in order. */
function itemTitles(value: string | undefined): string[] {
  if (!value) return [];
  return [...value.matchAll(/'([^']*)'|"([^"]*)"/g)].map((found) => found[1] ?? found[2] ?? '');
}

/** Splits converted lines into heading-led sections, for `<Steps>`. */
function sections(lines: string[]): { title?: string; body: string[] }[] {
  const found: { title?: string; body: string[] }[] = [];
  let current: { title?: string; body: string[] } = { body: [] };
  let fence: string | null = null;
  for (const line of lines) {
    const marker = fenceOf(line);
    if (fence) {
      current.body.push(line);
      if (closesFence(marker, fence)) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      current.body.push(line);
      continue;
    }
    const heading = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (heading) {
      if (current.title !== undefined || current.body.some((one) => one.trim()))
        found.push({ ...current, body: trimBlank(current.body) });
      current = { title: heading[1]!, body: [] };
      continue;
    }
    current.body.push(line);
  }
  if (current.title !== undefined || current.body.some((one) => one.trim()))
    found.push({ ...current, body: trimBlank(current.body) });
  return found;
}

/** Drops blank lines at both ends of a block. */
function trimBlank(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]!.trim() === '') start += 1;
  while (end > start && lines[end - 1]!.trim() === '') end -= 1;
  return lines.slice(start, end);
}

/** Translates one component with a block body into the lines that replace it. */
function render(tag: string, attrs: string, body: string[], context: ConvertContext): string[] {
  const { report, file } = context;

  switch (tag) {
    case 'Callout': {
      count(report, 'callouts');
      const type = (attribute(attrs, 'type') ?? 'default').toLowerCase();
      const kind = CALLOUTS[type];
      if (!kind) note(report.warnings, file, `The callout type "${type}" became a note.`);
      const title = attribute(attrs, 'title');
      const lines = [`> [!${kind ?? 'NOTE'}]`];
      if (title) lines.push(`> **${title}**`, '>');
      for (const line of convertBody(dedent(body), context)) lines.push(line ? `> ${line}` : '>');
      return lines;
    }
    case 'Tabs': {
      count(report, 'tab groups');
      const titles = itemTitles(attribute(attrs, 'items'));
      const inner = convertBody(dedent(body), {
        ...context,
        inTabs: true,
        tabTitles: titles,
        tabAt: { next: 0 },
      });
      // A page that cannot be MDX keeps the tab bodies as labeled sections.
      if (context.tabs === false) return inner;
      return ['<Tabs>', '', ...inner, '', '</Tabs>'];
    }
    case 'Tabs.Tab': {
      const at = context.tabAt?.next ?? 0;
      if (context.tabAt) context.tabAt.next = at + 1;
      const label =
        attribute(attrs, 'title') ?? attribute(attrs, 'label') ?? context.tabTitles?.[at] ?? `Tab ${at + 1}`;
      const inner = convertBody(dedent(body), context);
      if (context.tabs === false || !context.inTabs) {
        if (context.tabs !== false && !context.inTabs)
          note(report.warnings, file, 'A tab outside a tab group became a section.');
        return [`**${label}**`, '', ...inner, ''];
      }
      return [`<Tab title="${escapeAttribute(label)}">`, '', ...inner, '', '</Tab>'];
    }
    case 'Steps': {
      count(report, 'steps');
      const inner = convertBody(dedent(body), context);
      const parts = sections(inner);
      const lines = ['<Steps>'];
      if (!parts.length) {
        lines.push(`<Step title="${escapeAttribute(attribute(attrs, 'title') ?? 'Step')}">`, '', '</Step>');
      }
      for (const [at, part] of parts.entries()) {
        const title = part.title ?? (at === 0 ? (attribute(attrs, 'title') ?? 'Step') : `Step ${at + 1}`);
        lines.push(`<Step title="${escapeAttribute(title)}">`, '', ...part.body, '', '</Step>');
      }
      lines.push('</Steps>');
      return lines;
    }
    case 'Cards':
      count(report, 'card groups');
      return ['<Cards>', '', ...convertBody(dedent(body), context), '', '</Cards>'];
    case 'Card': {
      count(report, 'cards');
      const inner = convertBody(dedent(body), context);
      let title = attribute(attrs, 'title');
      let content = inner;
      if (!title) {
        const first = inner.findIndex((line) => line.trim() !== '');
        if (first !== -1 && !/^[#<\-*|>]/.test(inner[first]!.trim())) {
          title = inner[first]!.trim();
          content = [...inner.slice(0, first), ...inner.slice(first + 1)];
        }
      }
      if (!title) {
        title = attribute(attrs, 'href') ?? 'Card';
        note(report.warnings, file, `A card without a title was called "${title}".`);
      }
      const rest = dropJsxAttributes(
        attrs.replace(/\s*\btitle\s*=\s*(?:"[^"]*"|'[^']*'|\{[^{}]*\})/, ''),
        report,
        file,
      );
      content = trimBlank(content);
      return [`<Card${rest} title="${escapeAttribute(title)}">`, '', ...content, '', '</Card>'];
    }
    case 'FileTree':
      count(report, 'file trees');
      return ['<FileTree>', '', ...convertBody(dedent(body), context), '', '</FileTree>'];
    case 'Code': {
      count(report, 'code blocks');
      const title = attribute(attrs, 'title');
      return [...(title ? [`**${title}**`, ''] : []), ...convertBody(dedent(body), context)];
    }
    default:
      break;
  }

  if (NATIVE.has(tag)) {
    count(report, 'native components');
    const fixed = tag === 'Icon' ? attrs.replace(/\bicon(\s*=)/, 'name$1') : attrs;
    const inner = convertBody(dedent(body), context);
    if (!inner.length) return [`<${tag}${fixed} />`];
    return [`<${tag}${fixed}>`, ...inner, `</${tag}>`];
  }

  note(
    report.skipped,
    file,
    `The component <${tag}> has no equivalent here, so it was removed and its content kept.`,
  );
  return convertBody(dedent(body), context);
}

/** One component written inside a line of text rather than on lines of its own. */
function inline(
  tag: string,
  attrs: string,
  inner: string,
  selfClosing: boolean,
  context: ConvertContext,
): string {
  if (tag === 'Callout') {
    count(context.report, 'callouts');
    note(context.report.warnings, context.file, 'An inline <Callout> became bold text instead of a callout.');
    return `**Note:** ${inner}`;
  }
  if (NATIVE.has(tag)) {
    count(context.report, 'native components');
    const fixed = tag === 'Icon' ? attrs.replace(/\bicon(\s*=)/, 'name$1') : attrs;
    return selfClosing ? `<${tag}${fixed} />` : `<${tag}${fixed}>${inner}</${tag}>`;
  }
  note(
    context.report.skipped,
    context.file,
    `The component <${tag}> has no equivalent here, so it was removed and its content kept.`,
  );
  return inner;
}

/** Translates the components that sit inside one ordinary line of text. */
function convertInline(line: string, context: ConvertContext): string {
  if (!/<[A-Z]/.test(line)) return line;
  return line.replace(
    INLINE,
    (_whole, selfTag?: string, selfAttrs?: string, tag?: string, attrs?: string, inner?: string) => {
      if (selfTag) return inline(selfTag, selfAttrs ?? '', '', true, context);
      return inline(tag!, attrs ?? '', inner ?? '', false, context);
    },
  );
}

/**
 * The last line of the statement that starts at `start`. An export can be a multi-line
 * function or object, so its brackets are counted until they are all closed again, with
 * strings, template literals and comments read as text rather than code.
 */
function statementEnd(lines: string[], start: number): number {
  let depth = 0;
  let quote: string | null = null;
  let block = false;
  for (let at = start; at < lines.length; at += 1) {
    const line = lines[at]!;
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index]!;
      if (block) {
        if (character === '*' && line[index + 1] === '/') {
          block = false;
          index += 1;
        }
        continue;
      }
      if (quote) {
        if (character === '\\') index += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === '/' && line[index + 1] === '/') break;
      if (character === '/' && line[index + 1] === '*') {
        block = true;
        index += 1;
        continue;
      }
      if (character === '"' || character === "'" || character === '`') quote = character;
      else if (character === '{' || character === '[' || character === '(') depth += 1;
      else if (character === '}' || character === ']' || character === ')') depth -= 1;
    }
    if (depth <= 0 && quote === null && !block) return at;
  }
  return lines.length - 1;
}

/**
 * Translates the components of a page, line by line. A component on lines of its own is
 * paired with its closing tag (same-name tags nest) and its body is converted in turn; a
 * component written inside a line is translated in place. Code blocks are left alone.
 */
function convertBody(lines: string[], context: ConvertContext): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  let at = 0;

  while (at < lines.length) {
    const line = lines[at]!;
    const marker = fenceOf(line);

    if (fence) {
      out.push(line);
      if (closesFence(marker, fence)) fence = null;
      at += 1;
      continue;
    }
    if (marker) {
      fence = marker;
      out.push(line);
      at += 1;
      continue;
    }

    const imported = IMPORT.exec(line);
    if (imported) {
      const from = imported[1]!;
      if (from === 'nextra' || from.startsWith('nextra/') || from.startsWith('nextra-theme'))
        count(context.report, 'imports');
      else if (from.startsWith('.') || from.startsWith('@/'))
        note(
          context.report.skipped,
          context.file,
          `The import from "${from}" was removed; the component's content was kept where it was used.`,
        );
      else
        note(
          context.report.warnings,
          context.file,
          `The import from "${from}" was removed; MDX.new may not have that component.`,
        );
      at += 1;
      continue;
    }
    if (/^\s*export\s+/.test(line)) {
      // The whole statement goes, not just its first line: half a function would leave its
      // body behind, where a template literal can look like an unclosed component.
      const end = statementEnd(lines, at);
      note(
        context.report.warnings,
        context.file,
        'An export was removed; anything it defined is not available to this page.',
      );
      at = end + 1;
      continue;
    }

    const self = OPEN_SELF.exec(line);
    if (self) {
      const [, indent = '', tag = '', attrs = ''] = self;
      out.push(...indentLines(render(tag, attrs, [], context), indent));
      at += 1;
      continue;
    }

    const open = OPEN.exec(line);
    if (open) {
      const [, indent = '', tag = '', attrs = ''] = open;
      const close = findClose(lines, at + 1, tag);
      if (close === -1) {
        note(
          context.report.warnings,
          context.file,
          `The component <${tag}> is never closed, so its opening tag was kept as text.`,
        );
        out.push(line);
        at += 1;
        continue;
      }
      out.push(...indentLines(render(tag, attrs, lines.slice(at + 1, close), context), indent));
      at = close + 1;
      continue;
    }

    const paired = PAIRED.exec(line);
    if (paired) {
      const [, indent = '', tag = '', attrs = '', inner = ''] = paired;
      out.push(...indentLines(render(tag, attrs, [inner], context), indent));
      at += 1;
      continue;
    }

    out.push(convertInline(line, context));
    at += 1;
  }
  return out;
}

/** True when a page now holds a component, so it has to be saved as `.mdx`. */
function hasComponents(text: string): boolean {
  let fence: string | null = null;
  for (const line of text.split('\n')) {
    const marker = fenceOf(line);
    if (fence) {
      if (closesFence(marker, fence)) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    if (
      /<(Tabs|Tab|Cards|Card|Steps|Step|FileTree|Frame|Tooltip|Icon|Badge|Columns|Column|ParamField|ResponseField|RequestExample|ResponseExample)\b/.test(
        line,
      )
    )
      return true;
  }
  return false;
}

/**
 * Rewrites simple JSX attribute values (`cols={2}`, `required={true}`) as quoted text,
 * which this project reads, so the MDX cleaner does not escape their braces. Code blocks
 * are left alone.
 */
function normaliseProps(text: string): string {
  return outsideFences(text, (line) =>
    line.replace(/(\s[A-Za-z][\w-]*)=\{([^{}]*)\}/g, (whole, name: string, value: string) => {
      const trimmed = value.trim();
      if (trimmed === 'true' || trimmed === 'false' || /^-?\d+(?:\.\d+)?$/.test(trimmed))
        return `${name}="${trimmed}"`;
      const quoted = /^"([^"]*)"$/.exec(trimmed) ?? /^'([^']*)'$/.exec(trimmed);
      if (quoted) return `${name}="${escapeAttribute(quoted[1]!)}"`;
      return whole;
    }),
  );
}

// ---- navigation ---------------------------------------------------------------------------

/** What one folder's `_meta.json` will say. */
interface FolderMeta {
  title?: string;
  order: string[];
  labels: Record<string, string>;
  hidden: string[];
}

/** A page as it was found, before it is converted. */
interface PlannedPage {
  /** The page in the source, relative to the pages folder. */
  file: string;
  /** Where it goes in the new project, before components may make it `.mdx`. */
  name: string;
}

/**
 * Reads one `_meta` file as a mapping. JSON is parsed; JavaScript is read as a literal and
 * never run.
 */
function metaValue(file: string, text: string): unknown {
  if (/\.json$/i.test(file)) return JSON.parse(text);
  return exportedLiteral(text);
}

// ---- the import ---------------------------------------------------------------------------

export function importNextra(options: NextraOptions): ImportResult {
  const root = path.resolve(options.root);
  const out = path.resolve(options.out);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const report: ImportReport = {
    tool: 'Nextra',
    source: root,
    target: out,
    pages: 0,
    assets: 0,
    converted: {},
    skipped: [],
    warnings: [],
  };

  const filesWritten: string[] = [];
  const outDocs = path.join(out, 'docs');

  // ---- where the pages are
  // Content folders come before app folders: a Nextra 4 project with src/content keeps
  // its pages there, and src/app only holds the layout that serves them.
  const CONTENT_DIRS = ['content', 'src/content', 'pages', 'src/pages', 'app', 'src/app'];
  const found = CONTENT_DIRS.filter((dir) => {
    const full = path.resolve(root, dir);
    return existsSync(full) && statSync(full).isDirectory();
  });
  if (!found.length)
    throw new Error(`There is no Nextra pages folder in ${root} (expected content/, pages/ or app/).`);
  const contentPath = found[0]!;
  if (found.length > 1)
    note(
      report.warnings,
      '.',
      `The project has more than one pages folder (${found.join(', ')}); only "${contentPath}" was imported.`,
    );
  const contentDir = path.resolve(root, contentPath);
  const appMode = /(^|\/)app$/.test(contentPath);

  // ---- settings files, read as text
  const themeFile = THEME_CONFIG.map((name) => path.join(root, name)).find((file) => existsSync(file));
  const themeText = themeFile ? readFileSync(themeFile, 'utf8') : undefined;
  const themeName = themeFile ? path.basename(themeFile) : 'theme.config.jsx';
  const nextFile = NEXT_CONFIG.map((name) => path.join(root, name)).find((file) => existsSync(file));
  const nextText = nextFile ? readFileSync(nextFile, 'utf8') : undefined;
  const nextName = nextFile ? path.basename(nextFile) : 'next.config.js';

  const basePath = nextText ? (quotedSetting(nextText, 'basePath') ?? '') : '';
  const routeBasePath = nextText ? (quotedSetting(nextText, 'contentDirBasePath') ?? '') : '';
  const math = Boolean(nextText && /\blatex\s*:\s*true\b/.test(nextText));
  if (nextText && /\bassetPrefix\s*:/.test(nextText))
    note(report.warnings, nextName, 'The assetPrefix setting was not carried over.');

  // ---- pages, planned first so the _meta files can name them
  const files = walk(contentDir, out, report);
  const planned: PlannedPage[] = [];
  const special = new Set<string>();
  const seenReactPage = { done: false };

  for (const file of files) {
    if (META.test(path.posix.basename(file))) continue;
    const segments = file.split('/');

    if (appMode) {
      const base = path.posix.basename(file);
      if (
        /^(layout|template|loading|error|global-error|not-found|route|default|middleware|instrumentation|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\.[jt]sx?$/i.test(
          base,
        )
      ) {
        special.add(file);
        continue;
      }
      if (/^page\.[jt]sx?$/i.test(base) && !PAGE.test(base)) {
        if (!seenReactPage.done) {
          seenReactPage.done = true;
          note(
            report.skipped,
            file,
            'React pages (.tsx) were not imported; only Markdown and MDX pages were.',
          );
        }
        special.add(file);
        continue;
      }
      if (!PAGE.test(file) || !/^page\.(md|mdx|markdown)$/i.test(base)) continue;
      const dirs = segments.slice(0, -1).filter((one) => !/^\(.+\)$/.test(one));
      const dynamic = dirs.some((one) => /[[@]/.test(one));
      if (dynamic) {
        special.add(file);
        note(
          report.warnings,
          file,
          'A page under a dynamic route ([slug] or a parallel route) cannot be kept as a fixed page, so it was skipped.',
        );
        continue;
      }
      const extension = /\.mdx$/i.test(file) ? '.mdx' : /\.markdown$/i.test(file) ? '.markdown' : '.md';
      planned.push({ file, name: [...dirs, `index${extension}`].join('/') });
      continue;
    }

    const base = path.posix.basename(file);
    const bare = base.replace(PAGE, '');
    if (segments[0] === 'api' && segments.length > 1) {
      special.add(file);
      continue;
    }
    if (/^_(app|document|error)\b/i.test(bare) || /^(404|500)$/.test(bare)) {
      special.add(file);
      continue;
    }
    if (PAGE.test(file)) planned.push({ file, name: file });
  }

  if (files.some((file) => /^api\//.test(file)))
    note(report.skipped, 'api/', 'Nextra API routes were not imported: they are code, not documentation.');

  // ---- which names exist in each folder, for reading _meta
  const pageBases = new Map<string, Set<string>>();
  const childFolders = new Map<string, Set<string>>();
  const addTo = (map: Map<string, Set<string>>, key: string, name: string) => {
    const set = map.get(key) ?? new Set<string>();
    set.add(name);
    map.set(key, set);
  };
  for (const page of planned) {
    const parts = page.name.split('/');
    const base = parts.pop()!.replace(PAGE, '');
    addTo(pageBases, parts.join('/'), base);
    for (let at = 0; at < parts.length; at += 1)
      addTo(childFolders, parts.slice(0, at).join('/'), parts[at]!);
  }

  // ---- navigation from _meta files
  const folders = new Map<string, FolderMeta>();
  const folder = (key: string): FolderMeta => {
    let meta = folders.get(key);
    if (!meta) {
      meta = { order: [], labels: {}, hidden: [] };
      folders.set(key, meta);
    }
    return meta;
  };
  const metaFiles = files.filter((file) => META.test(path.posix.basename(file)));
  metaFiles.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  const folderMetaLinks: { links: { label: string; href: string }[] }[] = [];
  for (const file of metaFiles) {
    const key = path.posix.dirname(file).replace(/^\.$/, '');
    const text = readFileSync(path.join(contentDir, file), 'utf8');
    let value: unknown;
    try {
      value = metaValue(file, text);
    } catch (error) {
      note(
        report.warnings,
        file,
        `The _meta file could not be read (${error instanceof Error ? error.message : String(error)}).`,
      );
      continue;
    }
    if (!isMapping(value)) {
      note(
        report.warnings,
        file,
        'The _meta file is not a simple object written in the file (it may be built by code), so it was not read.',
      );
      continue;
    }
    const meta = folder(key);
    const navbar: { label: string; href: string }[] = [];
    for (const [name, entry] of Object.entries(value)) {
      if (name === '*') {
        note(report.warnings, file, 'The "*" settings apply to every entry and were not kept.');
        continue;
      }
      const exists = name === 'index' || pageBases.get(key)?.has(name) || childFolders.get(key)?.has(name);
      if (!exists) {
        const href = isMapping(entry) && typeof entry.href === 'string' ? entry.href : undefined;
        if (href) {
          navbar.push({ label: titleOf(entry) ?? name, href });
          continue;
        }
        note(report.warnings, file, `The _meta file lists "${name}", but there is no such page or folder.`);
        continue;
      }
      meta.order.push(name);
      const title = titleOf(entry);
      if (title) {
        if (childFolders.get(key)?.has(name)) {
          const child = folder(key ? `${key}/${name}` : name);
          if (!child.title) child.title = title;
          else if (child.title !== title)
            note(
              report.warnings,
              `${key ? `${key}/` : ''}${name}/_meta.json`,
              `The _meta file calls this folder "${title}", but it is already called "${child.title}".`,
            );
        } else meta.labels[name] = title;
      }
      if (!isMapping(entry)) continue;
      const type = typeof entry.type === 'string' ? entry.type : undefined;
      const display = typeof entry.display === 'string' ? entry.display : undefined;
      if (display === 'hidden') meta.hidden.push(name);
      if (type === 'separator')
        note(
          report.skipped,
          file,
          `The separator "${title ?? name}" was not kept: this sidebar has no separator.`,
        );
      if (type === 'menu' || typeof entry.href === 'string') {
        const href = typeof entry.href === 'string' ? entry.href : undefined;
        if (href) navbar.push({ label: title ?? name, href });
        else note(report.skipped, file, `The menu "${title ?? name}" has no plain link, so it was not kept.`);
      }
      const rest = Object.keys(entry).filter((one) => !['title', 'type', 'display', 'href'].includes(one));
      if (rest.length)
        note(report.warnings, file, `The settings on "${name}" (${rest.join(', ')}) were not kept.`);
    }
    if (key === '' && navbar.length) folderMetaLinks.push({ links: navbar });
  }

  const navTitle = (name: string): string | undefined => {
    const key = path.posix.dirname(name).replace(/^\.$/, '');
    const base = path.posix.basename(name).replace(PAGE, '');
    return folders.get(key)?.labels[base];
  };

  // ---- pages, converted
  const convertedPages: { file: string; name: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();
  const nameOf = new Map<string, string>();
  const pageSet = new Set(planned.map((page) => page.file));

  for (const page of planned) {
    const source = path.join(contentDir, page.file);
    const text = readFileSync(source, 'utf8');
    const lines = text.split(/\r?\n/);
    const front = readFrontMatter(text);
    const fields = front && isMapping(front.value) ? front.value : {};
    const keepsFrontMatter = Boolean(front && (front.error !== undefined || !isMapping(front.value)));
    const heading = firstHeading(lines, front ? front.end + 1 : 0);
    const nav = navTitle(page.name);
    const existing = typeof fields.title === 'string' ? fields.title : undefined;
    const title = existing ?? (heading?.text || undefined) ?? nav ?? fallbackTitle(page.name);

    let body = text;
    // A leading H1 is the page's title, and this project draws the title from the front
    // matter, so keeping it would show the title twice.
    if (heading && title && !keepsFrontMatter) {
      const copy = [...lines];
      copy.splice(heading.at, 1);
      body = copy.join('\n');
      if (heading.text !== title)
        note(
          report.warnings,
          page.file,
          `The page's heading "${heading.text}" was dropped: the title is "${title}".`,
        );
    }

    const tags = Array.isArray(fields.tags)
      ? fields.tags
          .map((tag) =>
            typeof tag === 'string'
              ? tag
              : isMapping(tag) && typeof tag.label === 'string'
                ? tag.label
                : undefined,
          )
          .filter((tag): tag is string => tag !== undefined)
      : undefined;
    const own: Record<string, unknown> = { ...(title ? { title } : {}), ...(tags?.length ? { tags } : {}) };

    const convert = (tabs: boolean): string =>
      setFrontMatter(
        normaliseProps(convertBody(body.split('\n'), { file: page.file, report, tabs }).join('\n')),
        own,
        {
          dropped: (key) =>
            note(
              report.warnings,
              page.file,
              `The front matter key "${key}" has no meaning here and was dropped.`,
            ),
          warn: (message) => note(report.warnings, page.file, message),
        },
      );

    // The first pass may be thrown away when the page falls back to Markdown, so its
    // counts are kept aside: one tab group must not be reported as two.
    const counts = { ...report.converted };
    let converted = convert(true);
    let name = page.name;
    if (/\.mdx$/i.test(page.file) || hasComponents(converted)) {
      const mdx = toMdx(converted, { math });
      const parsed = parsePage(mdx, { file: page.file, format: 'mdx', math });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        if (hasComponents(converted)) {
          // The page is not valid MDX even after cleaning (unusual HTML, a stray <…>), so
          // keep it as Markdown and turn its tabs into labeled sections.
          report.converted = counts;
          converted = convert(false);
          note(report.warnings, page.file, 'Tabs became labeled sections: the page would not parse as MDX.');
        } else
          note(
            report.warnings,
            page.file,
            'The page could not be read as MDX, so it was saved as Markdown; its components may not render.',
          );
        name = name.replace(/\.mdx$/i, '.md');
      } else {
        converted = mdx;
        name = name.replace(PAGE, '.mdx');
      }
    }
    anchors.set(page.file, anchorMap(text));
    nameOf.set(page.file, name);
    convertedPages.push({ file: page.file, name, text: converted });
  }

  // ---- other files: the pages folder's own files, and public/
  const metaSet = new Set(metaFiles);
  const docsAssets = files.filter(
    (file) =>
      !pageSet.has(file) &&
      !metaSet.has(file) &&
      !special.has(file) &&
      !planned.some((page) => page.file === file),
  );
  const publicDir = path.join(root, 'public');
  const publicAssets: { source: string; target: string }[] = [];
  if (existsSync(publicDir) && statSync(publicDir).isDirectory())
    for (const file of walk(publicDir, out, report))
      publicAssets.push({ source: path.join(publicDir, file), target: file });
  // Also copy image/media files referenced from a sibling assets/ directory outside pages/.
  const extraAssetsDir = path.join(root, 'assets');
  const extraAssets: { source: string; target: string }[] = [];
  if (existsSync(extraAssetsDir) && statSync(extraAssetsDir).isDirectory()) {
    for (const file of walk(extraAssetsDir, out, report)) {
      if (/\.(png|jpe?g|webp|gif|avif|svg|pdf|mp4|webm)$/i.test(file))
        extraAssets.push({ source: path.join(extraAssetsDir, file), target: `assets/${file}` });
    }
  }

  const assetSet = new Set([
    ...docsAssets,
    ...publicAssets.map((asset) => asset.target),
    ...extraAssets.map((asset) => asset.target),
  ]);

  // ---- addresses, for links and redirects
  const addresses = new Map<string, string>();
  const remember = (address: string, file: string) => {
    const clean = address.replace(/^\.?\//, '').replace(/\/+$/, '');
    if (!clean) return; // the root page is '/', which the link fixer knows
    if (!addresses.has(clean)) addresses.set(clean, file);
  };
  const stripSlashes = (value: string) => value.replace(/^\/|\/$/g, '');
  for (const page of planned) {
    for (const name of new Set([page.file, nameOf.get(page.file) ?? page.name])) {
      const noExt = name.replace(PAGE, '');
      const route = stripSlashes(routeOf(name.replace(/\.mdx$/i, '.md')));
      remember(name, page.file);
      remember(noExt, page.file);
      remember(route, page.file);
      if (/\/index$|^index$/.test(noExt)) remember(path.posix.dirname(noExt).replace(/^\.$/, ''), page.file);
      for (const prefix of [
        basePath,
        routeBasePath,
        basePath && routeBasePath ? `${basePath}/${routeBasePath}` : '',
      ])
        if (prefix) remember(`${stripSlashes(prefix)}/${route}`, page.file);
    }
  }
  const rootIndex = planned.find((page) => /^index\.(md|mdx|markdown)$/i.test(page.name))?.file;
  if (rootIndex && !addresses.has('')) addresses.set('', rootIndex);

  const findAddress = (from: string, pathname: string): string | undefined => {
    const clean = pathname.replace(/^\.?\//, '').replace(/\/+$/, '');
    const candidates = [clean];
    if (!pathname.startsWith('/'))
      candidates.unshift(
        path.posix.normalize(path.posix.join(path.posix.dirname(from), clean)).replace(/^\.\//, ''),
      );
    else {
      for (const prefix of [basePath, routeBasePath, `${basePath}/${routeBasePath}`]) {
        const trimmed = stripSlashes(prefix);
        if (trimmed && (clean === trimmed || clean.startsWith(`${trimmed}/`)))
          candidates.push(clean.slice(trimmed.length).replace(/^\//, ''));
      }
      // As a last resort the first segments are dropped one by one until something matches.
      const segments = clean.split('/');
      for (let at = 1; at < segments.length; at += 1) candidates.push(segments.slice(at).join('/'));
    }
    for (const candidate of candidates) {
      const found = addresses.get(candidate.replace(/^\.?\//, '').replace(/\/+$/, ''));
      if (found) return found;
    }
    return undefined;
  };

  // A link may name a page that moved (app router, or a base path), so it is pointed at the
  // page by its old name first; the link fixer then turns it into the new address.
  const remapLinks = (value: string, from: string): string =>
    outsideFences(value, (line) =>
      line
        .replace(/\]\(((?:[^()\s]|\([^()\s]*\))+)([^)]*)\)/g, (whole, target: string, _suffix: string) => {
          if (EXTERNAL.test(target) || target.startsWith('#')) return whole;
          const cut = /^([^#?]*)(.*)$/.exec(target)!;
          const found = findAddress(from, cut[1]!);
          if (found) return `](/${found}${cut[2]!})`;
          const asAsset = cut[1]!.replace(/^(?:\.\.?\/)+/, '');
          if (asAsset.startsWith('assets/') && assetSet.has(asAsset)) return `](/${asAsset}${cut[2]!})`;
          return whole;
        })
        .replace(
          /((?:href|src)=)(["'])([^"']*)\2/g,
          (whole, start: string, quote: string, target: string) => {
            if (EXTERNAL.test(target) || target.startsWith('#')) return whole;
            const cut = /^([^#?]*)(.*)$/.exec(target)!;
            const found = findAddress(from, cut[1]!);
            // `start` already holds the opening quote.
            if (found) return `${start}${quote}/${found}${cut[2]!}${quote}`;
            const asAsset = cut[1]!.replace(/^(?:\.\.?\/)+/, '');
            if (asAsset.startsWith('assets/') && assetSet.has(asAsset))
              return `${start}${quote}/${asAsset}${cut[2]!}${quote}`;
            return whole;
          },
        ),
    );

  const fixer: LinkFixer = {
    pages: pageSet,
    files: assetSet,
    route: (file) => routeOf((nameOf.get(file) ?? file).replace(/\.mdx$/i, '.md')),
    missing: (from, target) =>
      note(report.warnings, from, `The link "${target}" points at a page or file that was not imported.`),
    renamed: (from, target, before, after) =>
      note(
        report.warnings,
        from,
        `The anchor "#${before}" became "#${after}"${target === from ? '' : ` on ${fixer.route(target)}`}: the heading id changed in the move.`,
      ),
    templated: (from, line) =>
      note(report.warnings, from, `A line was commented out because its link needs a template: ${line}`),
    unsafe: (from, target) =>
      note(
        report.warnings,
        from,
        `The link "${target}" runs JavaScript, which this project never allows, so it was removed.`,
      ),
  };

  // Two sources can want the same output name (a page that gained Tabs beside a copied
  // file, or two extensions that both become .mdx). The first keeps the name; the second
  // is reported, never silently overwritten.
  const claimed = new Map<string, string>();
  const claim = (output: string, from: string): boolean => {
    const before = claimed.get(output);
    if (before !== undefined) {
      note(
        report.warnings,
        from,
        `The file "${output}" was already written from "${before}", so this one was not written.`,
      );
      return false;
    }
    claimed.set(output, from);
    return true;
  };

  for (const page of convertedPages) {
    const text = rewriteLinks(remapLinks(page.text, page.file), page.file, fixer, anchors);
    const output = path.posix.join('docs', page.name);
    if (!claim(output, page.file)) continue;
    write(path.join(outDocs, page.name), text);
    report.pages += 1;
    filesWritten.push(output);
  }

  for (const [key, meta] of folders) {
    if (!meta.title && !meta.order.length && !meta.hidden.length && !Object.keys(meta.labels).length)
      continue;
    const data: Record<string, unknown> = {};
    if (key && meta.title) data.title = meta.title;
    if (meta.order.length) data.order = meta.order;
    if (Object.keys(meta.labels).length) data.labels = meta.labels;
    if (meta.hidden.length) data.hidden = meta.hidden;
    const output = path.posix.join('docs', key, '_meta.json');
    if (!claim(output, '_meta (navigation)')) continue;
    write(path.join(outDocs, key, '_meta.json'), `${JSON.stringify(data, null, 2)}\n`);
    filesWritten.push(output);
  }

  for (const file of docsAssets) {
    const output = path.posix.join('docs', file);
    if (!claim(output, file)) continue;
    write(path.join(outDocs, file), readFileSync(path.join(contentDir, file)));
    report.assets += 1;
    filesWritten.push(output);
  }
  for (const asset of publicAssets) {
    const output = path.posix.join('docs', asset.target);
    if (!claim(output, asset.source)) continue;
    write(path.join(outDocs, asset.target), readFileSync(asset.source));
    report.assets += 1;
    filesWritten.push(output);
  }
  for (const asset of extraAssets) {
    const output = path.posix.join('docs', asset.target);
    if (!claim(output, asset.source)) continue;
    write(path.join(outDocs, asset.target), readFileSync(asset.source));
    report.assets += 1;
    filesWritten.push(output);
  }

  // ---- settings
  const logoText = wordsOf(property(themeText ?? '', 'logo'));
  const logoImage = /<img[^>]*\bsrc\s*=\s*["']([^"']+)["']/.exec(
    property(themeText ?? '', 'logo') ?? '',
  )?.[1];
  const footerSnippet = property(themeText ?? '', 'footer');
  const footerText = wordsOf(
    footerSnippet && /\bcontent\s*:/.test(footerSnippet) ? property(footerSnippet, 'content') : footerSnippet,
  );
  const indexPage = planned.find((page) => /^index\.(md|mdx|markdown)$/i.test(page.name));
  const indexText = indexPage ? readFileSync(path.join(contentDir, indexPage.file), 'utf8') : '';
  const indexFront = indexText ? readFrontMatter(indexText) : null;
  const indexFields = indexFront && isMapping(indexFront.value) ? indexFront.value : {};
  const indexHeading = indexText
    ? firstHeading(indexText.split(/\r?\n/), indexFront ? indexFront.end + 1 : 0)
    : null;

  const name =
    logoText ||
    (typeof indexFields.title === 'string' && indexFields.title) ||
    indexHeading?.text ||
    'Documentation';

  const config: Record<string, unknown> = { name };
  if (typeof indexFields.description === 'string' && indexFields.description)
    config.description = indexFields.description;
  if (basePath) config.basePath = basePath.replace(/\/$/, '');
  if (math) config.math = true;
  if (footerText) config.footer = { text: footerText };
  const seenNavbarHrefs = new Set<string>();
  const navbarLinks = folderMetaLinks
    .flatMap((entry) => entry.links)
    .filter((link) => {
      if (seenNavbarHrefs.has(link.href)) return false;
      seenNavbarHrefs.add(link.href);
      return true;
    });
  if (navbarLinks.length) config.navbar = { links: navbarLinks };
  if (logoImage) {
    const clean = logoImage.replace(/^\.?\//, '');
    if (assetSet.has(clean)) config.logo = { light: `docs/${clean}` };
    else
      note(
        report.warnings,
        themeName,
        `The logo file "${logoImage}" was not found in public/ or the pages folder, so it was not carried over.`,
      );
  }
  if (themeText) {
    for (const key of ['head', 'banner', 'navbar', 'sidebar', 'toc', 'search', 'darkMode', 'color', 'font'])
      if (new RegExp(`\\b${key}\\s*:`).test(themeText))
        note(
          report.skipped,
          themeName,
          `The "${key}" settings have no equivalent here and were not carried over.`,
        );
    if (/\bproject\s*:/.test(themeText))
      note(report.skipped, themeName, 'The project link was not carried over; add it as a navbar link.');
    if (/\blogo\s*:/.test(themeText) && !logoImage && !logoText)
      note(
        report.warnings,
        themeName,
        'The logo could not be read as text or a plain image, so it was not carried over.',
      );
  }

  write(path.join(out, 'docs.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  filesWritten.push('docs.config.json');

  // ---- redirects from next.config.js (plus any JSON file it imports)
  const redirects: string[] = [];
  const seenRedirects = new Set<string>();
  const segmentOf = (name: string): string =>
    name
      .replace(/^\d+[-_.](?=.)/, '')
      .replace(/\s+/g, '-')
      .replace(/[?#%]/g, '')
      .toLowerCase();
  const engineAddress = (file: string): string => {
    const parts = file.replace(PAGE, '').split('/').filter(Boolean).map(segmentOf);
    const last = parts.at(-1);
    if (last === 'index' || last === 'readme') parts.pop();
    return parts.length ? `/${parts.join('/')}` : '/';
  };
  const pushRedirect = (from: string, to: string) => {
    if (from === to || seenRedirects.has(from)) return;
    seenRedirects.add(from);
    redirects.push(`${from} ${to}`);
  };
  for (const page of convertedPages) {
    const oldRoute = routeOf(page.name.replace(/\.mdx$/i, '.md')).replace(/\/$/, '') || '/';
    const newRoute = engineAddress(page.name);
    if (oldRoute !== newRoute) pushRedirect(oldRoute, newRoute);
  }
  const addressTo = (value: string): string => {
    if (EXTERNAL.test(value)) return value;
    const cut = /^([^#?]*)(.*)$/.exec(value)!;
    const file = findAddress('index.md', cut[1]!);
    const route = file
      ? engineAddress(nameOf.get(file) ?? file)
      : `/${cut[1]!.replace(/^\.?\//, '').replace(/\/$/, '')}`;
    return `${route}${cut[2]!}`;
  };
  const knownRoutes = new Set(convertedPages.map((page) => engineAddress(page.name)));
  const rawRedirects = new Map<string, string>();
  const addRedirectPair = (source: string, destination: string) => {
    const from = EXTERNAL.test(source) ? source : `/${source.replace(/^\.?\//, '').replace(/\/$/, '')}`;
    rawRedirects.set(from, addressTo(destination));
  };
  if (nextText) {
    const inlineAt =
      /\bredirects\s*\(\)\s*(?::[^{]+)?\{\s*return\s*\[/.exec(nextText) ??
      /\bredirects\s*:\s*\[/.exec(nextText);
    const refMatch =
      !inlineAt && /\bredirects\s*\(\)\s*(?::[^{]+)?\{\s*return\s+([A-Za-z_$][\w$]*)/.exec(nextText);
    const bracket = inlineAt ? nextText.indexOf('[', inlineAt.index) : -1;
    const slice = bracket === -1 ? undefined : sliceBalanced(nextText, bracket, '[', ']');
    if (refMatch) {
      const varName = refMatch[1]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const importMatch = new RegExp(
        String.raw`(?:const|let|var)\s+${varName}\s*=\s*require\s*\(\s*['"]([^'"]+\.json)['"]\s*\)|import\s+${varName}\s+from\s+['"]([^'"]+\.json)['"]`,
      ).exec(nextText);
      const jsonRel = importMatch?.[1] ?? importMatch?.[2];
      const jsonPath = jsonRel ? path.resolve(root, jsonRel) : undefined;
      if (jsonPath && insideReal(root, jsonPath) && statSync(jsonPath).isFile()) {
        try {
          const list: unknown = JSON.parse(readFileSync(jsonPath, 'utf8'));
          if (Array.isArray(list)) {
            for (const entry of list) {
              if (
                isMapping(entry) &&
                typeof entry.source === 'string' &&
                typeof entry.destination === 'string'
              )
                addRedirectPair(entry.source, entry.destination);
            }
          }
        } catch {
          note(report.warnings, nextName, `The redirects file "${jsonRel}" could not be read.`);
        }
      }
    } else if (!slice) {
      if (/\bredirects\b/.test(nextText))
        note(
          report.warnings,
          nextName,
          'The redirects could not be read as a plain list, so none were written.',
        );
    } else {
      let entries = 0;
      const bodies: string[] = [];
      for (let at = slice.indexOf('{'); at !== -1; at = slice.indexOf('{', at)) {
        const entry = sliceBalanced(slice, at, '{', '}');
        if (!entry) break;
        bodies.push(entry.slice(1, -1));
        at += entry.length;
      }
      for (const body of bodies) {
        const source = /\bsource\s*:\s*['"]([^'"]+)['"]/.exec(body)?.[1];
        const destination = /\bdestination\s*:\s*['"]([^'"]+)['"]/.exec(body)?.[1];
        if (!source || !destination) {
          if (/\bsource\s*:|\bdestination\s*:/.test(body))
            note(
              report.warnings,
              nextName,
              'A redirect could not be read as plain text, so it was not written.',
            );
          continue;
        }
        if (/\bhas\s*:/.test(body))
          note(
            report.warnings,
            nextName,
            `The redirect from "${source}" depends on a header, cookie or query, which was not kept.`,
          );
        entries += 1;
        addRedirectPair(source, destination);
      }
      if (!entries && /\bredirects\b/.test(nextText))
        note(report.warnings, nextName, 'The redirects list was found, but no redirect in it could be read.');
    }
  }
  for (const [from, initial] of rawRedirects) {
    let to = initial;
    const seen = new Set([from]);
    while (!EXTERNAL.test(to) && !to.endsWith('/*') && rawRedirects.has(to.split(/[?#]/)[0]!)) {
      const next = rawRedirects.get(to.split(/[?#]/)[0]!)!;
      if (seen.has(next)) {
        to = '';
        break;
      }
      seen.add(next);
      to = next;
    }
    if (!to || from === to) continue;
    const base = to.split(/[?#]/)[0]!;
    if (!EXTERNAL.test(to) && !base.endsWith('*') && !knownRoutes.has(base)) continue;
    pushRedirect(from, to);
  }
  if (redirects.length) {
    write(path.join(out, 'redirects.txt'), `${redirects.join('\n')}\n`);
    filesWritten.push('redirects.txt');
    report.converted.redirects = redirects.length;
  }

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
