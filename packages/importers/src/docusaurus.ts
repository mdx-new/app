/**
 * Imports a Docusaurus project: reads `docusaurus.config.js` as text, converts every page in
 * `docs/`, copies `static/` and the other files, turns the sidebar into `_meta.json` files,
 * and writes a report of what could not be translated.
 *
 * A Docusaurus settings file is JavaScript, and this importer NEVER runs it. Fields are read
 * by pattern, or from the exported object when it is a plain literal; anything that needs a
 * function or a variable is reported as not read instead of guessed at. The sidebar is read
 * the same way, and when it is not a simple literal the pages are ordered by their
 * `sidebar_position` and folder order instead.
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
import { frontMatterSchema, type NavEntry } from '@mdxnew/content-model';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { anchorMap, type LinkFixer, rewriteLinks, routeOf } from './links.ts';
import { closesFence, fenceOf, outsideCode, toMdx } from './markdown.ts';
import type { ImportResult } from './mkdocs.ts';
import { inside, insideReal } from './paths.ts';
import { type ImportReport, note, reportMarkdown } from './report.ts';

export interface DocusaurusOptions {
  /** The Docusaurus project: the folder with docusaurus.config.js. */
  root: string;
  /** Where the MDX.new project is written. Must be empty, or missing. */
  out: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
  /**
   * Optional enclosing repository root when a monorepo places `docs/` beside the site
   * folder (for example `website/` with `docs.path: "../docs"`). Defaults to `root`.
   */
  repoRoot?: string;
}

const PAGE = /\.(md|mdx|markdown)$/i;
/** An address that is already complete: a scheme (https:) or protocol-relative (//). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
/** The names a Docusaurus settings file can have. All of them are JavaScript. */
const CONFIG_FILES = [
  'docusaurus.config.js',
  'docusaurus.config.ts',
  'docusaurus.config.mjs',
  'docusaurus.config.cjs',
  'docusaurus.config.mts',
  'docusaurus.config.cts',
];
const SIDEBAR_FILES = ['sidebars.js', 'sidebars.ts', 'sidebars.mjs', 'sidebars.cjs'];

/**
 * Every file under `folder`, as paths relative to it with forward slashes. `.git` and
 * `node_modules` are repository housekeeping, not documentation, so they are skipped; so
 * is the folder being written into. A symlink is followed to what it points at, and a
 * broken one is reported.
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
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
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
        const name = /^[A-Za-z_$][\w$]*/.exec(text.slice(at));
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
 * `export default {…}` are read directly; `export default sidebars` is followed to
 * `const sidebars = {…}`. Anything else returns undefined.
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
  const value = readLiteral(after, 0);
  return value?.value;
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

/** One quoted setting from a JavaScript file, read as text. */
function quotedSetting(text: string, key: string): string | undefined {
  const found = new RegExp(
    `\\b${key}\\s*:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)"|\`([^\`$]*)\`)`,
  ).exec(text);
  if (!found) return undefined;
  const value = found[1] ?? found[2] ?? found[3];
  return value === undefined ? undefined : value.replace(/\\(.)/g, '$1');
}

/** True when a key is written in a file at all, read or not (`key:` or the shorthand `key,`). */
function mentions(text: string, key: string): boolean {
  return new RegExp(`\\b${key}\\s*[:,]`).test(text);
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
      const cleaned = heading[1]!
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[`*]|<[^>]+>/g, '')
        .trim();
      return { text: cleaned || heading[1]!, at };
    }
  }
  return null;
}

// ---- components and admonitions -----------------------------------------------------------

interface ConvertContext {
  /** The page in the new project, for the report. */
  file: string;
  report: ImportReport;
  /** False turns tab groups into labeled sections instead (a page that cannot be MDX). */
  tabs?: boolean;
  /** True inside a tab group, where a tab is a tab. */
  inTabs?: boolean;
}

/** Docusaurus admonition types, mapped to the five GitHub callout kinds this project reads. */
const ADMONITIONS: Record<string, string> = {
  note: 'NOTE',
  tip: 'TIP',
  info: 'NOTE',
  warning: 'WARNING',
  danger: 'CAUTION',
  caution: 'WARNING',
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

const ATTRS = String.raw`((?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?)`;
const OPEN_SELF = new RegExp(`^([ \\t]*)<([A-Z][A-Za-z0-9]*)${ATTRS}\\/>\\s*$`);
const OPEN = new RegExp(`^([ \\t]*)<([A-Z][A-Za-z0-9]*)${ATTRS}>\\s*$`);
const CLOSE = /^([ \t]*)<\/([A-Z][A-Za-z0-9]*)>\s*$/;
const PAIRED = new RegExp(`^([ \\t]*)<([A-Z][A-Za-z0-9]*)${ATTRS}>(.*)<\\/\\2>\\s*$`);
const INLINE = new RegExp(
  String.raw`<([A-Z][A-Za-z0-9]*)${ATTRS}\/>|<([A-Z][A-Za-z0-9]*)${ATTRS}>([\s\S]*?)<\/\3>`,
  'g',
);

/** An `import` line, with the module it imports from. */
const IMPORT = /^\s*import\s+(?:(?:[\w$*{}\s,]+)\s+from\s+)?['"]([^'"]+)['"]\s*;?\s*$/;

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

/** Translates one component with a block body into the lines that replace it. */
function render(tag: string, attrs: string, body: string[], context: ConvertContext): string[] {
  const { report, file } = context;

  switch (tag) {
    case 'Tabs': {
      count(report, 'tab groups');
      const inner = convertBody(dedent(body), { ...context, inTabs: true });
      // A page that cannot be MDX keeps the tab bodies as labeled sections.
      if (context.tabs === false) return inner;
      return ['<Tabs>', '', ...inner, '', '</Tabs>'];
    }
    case 'TabItem': {
      const label = attribute(attrs, 'label') ?? attribute(attrs, 'value') ?? 'Tab';
      const inner = convertBody(dedent(body), context);
      if (context.tabs === false || !context.inTabs) {
        if (context.tabs !== false && !context.inTabs)
          note(report.warnings, file, 'A tab outside a tab group became a section.');
        return [`**${label}**`, '', ...inner, ''];
      }
      return [`<Tab title="${escapeAttribute(label)}">`, '', ...inner, '', '</Tab>'];
    }
    case 'DocCardList':
      note(
        report.skipped,
        file,
        'The list of child pages (<DocCardList />) was not generated; add links to them if they matter.',
      );
      return [];
    case 'CodeBlock': {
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
  if (tag === 'DocCardList') {
    note(
      context.report.skipped,
      context.file,
      'The list of child pages (<DocCardList />) was not generated; add links to them if they matter.',
    );
    return '';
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

const ADMONITION = /^([ \t]*)(:{3,})[ \t]*([A-Za-z][\w-]*)(.*)$/;

/**
 * The line closing the admonition opened before `start`: a bare `:::` run at least as long
 * as the opener's. Nested admonitions, opened with more colons, are counted too, and a
 * `:::` inside a code block is only an example.
 */
function findAdmonitionEnd(lines: string[], start: number, colons: number): number {
  const stack = [colons];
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
    const close = /^[ \t]*(:{3,})[ \t]*$/.exec(line);
    if (close) {
      if (close[1]!.length >= stack.at(-1)!) {
        stack.pop();
        if (!stack.length) return at;
      }
      continue;
    }
    const open = /^[ \t]*(:{3,})[ \t]*[A-Za-z]/.exec(line);
    if (open) stack.push(open[1]!.length);
  }
  return -1;
}

/** One admonition as a callout, with its body converted in turn. */
function admonition(
  indent: string,
  type: string,
  rest: string,
  body: string[],
  context: ConvertContext,
): string[] {
  const { report, file } = context;
  const kind = ADMONITIONS[type.toLowerCase()];
  if (!kind) note(report.warnings, file, `The admonition type "${type}" became a note.`);
  count(report, 'admonitions');
  let title = rest.trim();
  if (title.startsWith('[') && title.endsWith(']')) title = title.slice(1, -1).trim();
  const lowered = type.toLowerCase();
  const callout: string[] = [`> [!${kind ?? 'NOTE'}]`];
  const label = title || (lowered === 'info' ? 'Info' : lowered === 'danger' ? 'Danger' : '');
  if (label) callout.push(`> **${label}**`, '>');
  for (const line of convertBody(body, context)) callout.push(line ? `> ${line}` : '>');
  return callout.map((line) => `${indent}${line}`);
}

/**
 * Translates the admonitions and components of a page, line by line. An admonition or a
 * component on lines of its own is paired with its closing tag (same-name tags nest) and its
 * body is converted in turn; a component written inside a line is translated in place.
 * Code blocks are left alone.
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
      if (from === '@theme/Tabs' || from === '@theme/TabItem') count(context.report, 'imports');
      else if (from.startsWith('@theme/'))
        note(
          context.report.warnings,
          context.file,
          `The import from "${from}" was removed; MDX.new may not have that component.`,
        );
      else
        note(
          context.report.skipped,
          context.file,
          `The import from "${from}" was removed; the component's content was kept where it was used.`,
        );
      at += 1;
      continue;
    }
    if (/^\s*export\s+/.test(line)) {
      note(
        context.report.warnings,
        context.file,
        'An export line was removed; anything it defined is not available to this page.',
      );
      at += 1;
      continue;
    }

    const admonitionLine = ADMONITION.exec(line);
    if (admonitionLine) {
      const [, indent = '', colons = '', type = '', rest = ''] = admonitionLine;
      const close = findAdmonitionEnd(lines, at + 1, colons.length);
      if (close === -1) {
        note(
          context.report.warnings,
          context.file,
          `The admonition ":::${type}" is never closed, so it was kept as text.`,
        );
        out.push(line);
        at += 1;
        continue;
      }
      out.push(...admonition(indent, type, rest, lines.slice(at + 1, close), context));
      at = close + 1;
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
      /<(Tabs|Tab|Frame|Tooltip|Icon|Badge|Columns|Column|ParamField|ResponseField|RequestExample|ResponseExample)\b/.test(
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

// ---- the import ---------------------------------------------------------------------------

interface PageInfo {
  /** The page in the source, relative to the docs folder. */
  file: string;
  text: string;
  front: FrontMatterBlock | null;
  /** The front matter as a mapping (empty when there is none). */
  fields: Record<string, unknown>;
  /** The id the sidebar uses: the path, or the last part replaced by `id`. */
  id: string;
  slug?: string;
  label?: string;
  position?: number;
  heading: { text: string; at: number } | null;
  /** Where the page goes in the new project, before any component is found. */
  name: string;
}

/** The page a sidebar id names, following Docusaurus's id rules. */
function idOf(file: string, fields: Record<string, unknown>): string {
  const base = file.replace(PAGE, '');
  const own = typeof fields.id === 'string' ? fields.id : undefined;
  return own ? path.posix.join(path.posix.dirname(base), own) : base;
}

/**
 * Where a page with `slug` is served, as a path in the new project. A slug replaces the
 * page's address: an absolute one starts at the docs root, a relative one at the page's
 * folder. A slug ending in `/` is a folder, which becomes its index page.
 */
function slugName(file: string, slug: string, report: ImportReport): string {
  const clean = slug.trim().replace(/[?#].*$/, '');
  if (!clean) return file;
  if (/[{}]/.test(clean)) {
    note(
      report.warnings,
      file,
      `The slug "${slug}" is built by a template, so it could not be followed; the page keeps its file path.`,
    );
    return file;
  }
  const extension = /\.mdx$/i.test(file) ? '.mdx' : /\.markdown$/i.test(file) ? '.markdown' : '.md';
  const parent = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file);
  const base = clean.startsWith('/') ? '' : parent;
  let joined = path.posix.normalize(path.posix.join(base, clean));
  if (joined.startsWith('..')) {
    note(
      report.warnings,
      file,
      `The slug "${slug}" points outside the docs folder, so it could not be followed; the page keeps its file path.`,
    );
    return file;
  }
  // An absolute slug is normalized with its leading slash kept; the file path has none.
  joined = joined.replace(/^\/+/, '');
  if (clean.endsWith('/')) joined = path.posix.join(joined, 'index');
  if (PAGE.test(joined)) return joined.replace(PAGE, extension);
  return `${joined}${extension}`;
}

/** One entry of a sidebar, after it has been read. */
type NavNode =
  | { kind: 'page'; file: string; label?: string }
  | { kind: 'category'; label: string; items: NavNode[] }
  | { kind: 'link'; label: string; href: string };

/** What one folder's _meta.json will say. */
interface FolderMeta {
  title?: string;
  order: string[];
}

/** What a `_category_.json` file says about a folder. */
interface CategoryInfo {
  label?: string;
  position?: number;
}

export function importDocusaurus(options: DocusaurusOptions): ImportResult {
  const root = path.resolve(options.root);
  const allowedRoot = options.repoRoot ? path.resolve(options.repoRoot) : root;
  const out = path.resolve(options.out);
  const configFile = CONFIG_FILES.map((name) => path.join(root, name)).find((file) => existsSync(file));
  if (!configFile) throw new Error(`There is no docusaurus.config.js (or .ts, .mjs) in ${root}.`);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const configName = path.basename(configFile);
  const configText = readFileSync(configFile, 'utf8');
  // The settings file is JavaScript and is never run. Its exported object is read when it is
  // a plain literal; otherwise each field is found by pattern, and the rest is reported.
  const settings = exportedLiteral(configText);

  const report: ImportReport = {
    tool: 'Docusaurus',
    source: root,
    target: out,
    pages: 0,
    assets: 0,
    converted: {},
    skipped: [],
    warnings: [],
  };

  const setting = (key: string): unknown => (isMapping(settings) ? settings[key] : undefined);
  const text = (key: string): string | undefined => {
    const value = setting(key);
    if (typeof value === 'string') return value;
    const found = quotedSetting(configText, key);
    if (found !== undefined) return found;
    if (value === undefined && mentions(configText, key))
      note(
        report.warnings,
        configName,
        `The "${key}" setting could not be read as plain text, so it was not carried over.`,
      );
    return undefined;
  };
  const flag = (key: string): boolean | undefined => {
    const value = setting(key);
    if (typeof value === 'boolean') return value;
    if (new RegExp(`\\b${key}\\s*:\\s*true\\b`).test(configText)) return true;
    if (new RegExp(`\\b${key}\\s*:\\s*false\\b`).test(configText)) return false;
    return undefined;
  };

  const title = text('title');
  const tagline = text('tagline');
  const siteUrl = text('url');
  const baseUrl = text('baseUrl');

  const docsSetting = setting('docs');
  let docsPath = 'docs';
  if (isMapping(docsSetting) && typeof docsSetting.path === 'string') docsPath = docsSetting.path;
  else {
    const found = /\bdocs\s*:\s*\{[^}]*\bpath\s*:\s*['"]([^'"]+)['"]/s.exec(configText);
    if (found) docsPath = found[1]!;
  }
  let routeBasePath = 'docs';
  if (isMapping(docsSetting) && typeof docsSetting.routeBasePath === 'string')
    routeBasePath = docsSetting.routeBasePath;
  else {
    const found = /\bdocs\s*:\s*\{[^}]*\brouteBasePath\s*:\s*['"]([^'"]+)['"]/s.exec(configText);
    if (found) routeBasePath = found[1]!;
  }
  const docsDir = path.resolve(root, docsPath);
  // The path comes from the repository's own config, so it is not trusted to stay inside.
  if (!inside(allowedRoot, docsDir) || (existsSync(docsDir) && !insideReal(allowedRoot, docsDir)))
    throw new Error(`The docs path "${docsPath}" is outside the project, so it was not read.`);
  if (!existsSync(docsDir) || !statSync(docsDir).isDirectory())
    throw new Error(`There is no documentation folder at ${docsDir} (docs.path).`);

  // The blog is a Docusaurus feature MDX.new has no place for, so it is left out on purpose.
  const blogSetting = setting('blog');
  const blogOff = blogSetting === false || flag('blog') === false;
  let blogPath = 'blog';
  if (isMapping(blogSetting) && typeof blogSetting.path === 'string') blogPath = blogSetting.path;
  if (!blogOff && existsSync(path.resolve(root, blogPath)))
    note(
      report.skipped,
      `${blogPath}/ (blog)`,
      'The blog was not imported: MDX.new has no blog. Its posts and images were left where they are.',
    );
  if (existsSync(path.join(root, 'src')))
    note(
      report.skipped,
      'src/',
      'The custom pages, components and theme overrides in src/ were not imported.',
    );
  if (existsSync(path.join(root, 'versioned_docs')))
    note(
      report.skipped,
      'versioned_docs/',
      'Versioned documentation was not imported; only the current docs folder was.',
    );
  if (existsSync(path.join(root, 'i18n')))
    note(report.skipped, 'i18n/', 'Translations were not imported; only the default language was.');

  // ---- pages, read once so the sidebar can name them
  const files = walk(docsDir, out, report);
  const pages: PageInfo[] = files
    .filter((file) => PAGE.test(file))
    .map((file) => {
      const pageText = readFileSync(path.join(docsDir, file), 'utf8');
      const front = readFrontMatter(pageText);
      const fields = front && isMapping(front.value) ? front.value : {};
      const rawPosition = fields.sidebar_position;
      const position =
        typeof rawPosition === 'number'
          ? rawPosition
          : typeof rawPosition === 'string' &&
              rawPosition.trim() !== '' &&
              Number.isFinite(Number(rawPosition))
            ? Number(rawPosition)
            : undefined;
      return {
        file,
        text: pageText,
        front,
        fields,
        id: idOf(file, fields),
        slug: typeof fields.slug === 'string' ? fields.slug : undefined,
        label: typeof fields.sidebar_label === 'string' ? fields.sidebar_label : undefined,
        position,
        heading: firstHeading(pageText.split(/\r?\n/), front ? front.end + 1 : 0),
        name: file,
      };
    });
  const pageSet = new Set(pages.map((page) => page.file));
  const byId = new Map<string, string>();
  for (const page of pages) {
    const base = page.file.replace(PAGE, '');
    // The real id wins; the path itself is an alias, as people write either in a sidebar.
    if (!byId.has(page.id)) byId.set(page.id, page.file);
    if (!byId.has(base)) byId.set(base, page.file);
    if (/\/index$|^index$/.test(base)) {
      const owner = path.posix.dirname(base).replace(/^\.$/, '');
      if (owner && !byId.has(owner)) byId.set(owner, page.file);
    }
  }
  for (const page of pages) if (page.slug !== undefined) page.name = slugName(page.file, page.slug, report);
  const plannedNames = new Map(pages.map((page) => [page.file, page.name] as const));

  // ---- category metadata (loaded before sidebar so autogenerated entries inherit labels and order)
  const categories = new Map<string, CategoryInfo>();
  const categoryFolders = new Set<string>();
  for (const page of pages) {
    let dir = path.posix.dirname(page.file);
    while (dir !== '.') {
      categoryFolders.add(dir);
      dir = path.posix.dirname(dir);
    }
    categoryFolders.add('');
  }
  for (const dir of categoryFolders) {
    for (const name of ['_category_.json', '_category_.yml', '_category_.yaml']) {
      const file = path.join(docsDir, dir, name);
      if (!insideReal(docsDir, file) || !statSync(file).isFile()) continue;
      try {
        const value: unknown = name.endsWith('.json')
          ? JSON.parse(readFileSync(file, 'utf8'))
          : parseYaml(readFileSync(file, 'utf8'));
        if (isMapping(value))
          categories.set(dir, {
            label: typeof value.label === 'string' ? value.label : undefined,
            position: typeof value.position === 'number' ? value.position : undefined,
          });
      } catch (error) {
        note(
          report.warnings,
          path.posix.join(dir, name),
          `The category file could not be read (${error instanceof Error ? error.message : String(error)}).`,
        );
      }
      break;
    }
  }

  // ---- navigation
  const folders = new Map<string, FolderMeta>();
  const folder = (key: string): FolderMeta => {
    let meta = folders.get(key);
    if (!meta) {
      meta = { order: [] };
      folders.set(key, meta);
    }
    return meta;
  };
  const navTitles = new Map<string, string>();
  const navbarLinks: { label: string; href: string }[] = [];
  const pageByFile = new Map(pages.map((page) => [page.file, page] as const));

  const pageLabel = (file: string): string | undefined => {
    const info = pageByFile.get(file);
    if (!info) return undefined;
    return (
      info.label ??
      (typeof info.fields.title === 'string' ? info.fields.title : undefined) ??
      (info.heading?.text || undefined)
    );
  };
  const orderNumber = (name: string): number | undefined => {
    if (/^\d{1,4}[-.]\d{1,2}/.test(name)) return undefined;
    const match = /^(\d+)\s*[-_.]+/.exec(name);
    return match ? Number(match[1]) : undefined;
  };
  const stripOrder = (name: string): string =>
    name
      .replace(/^\d+[-_.](?=.)/, '')
      .replace(/[-_]+/g, ' ')
      .trim() || name;

  const autogenerate = (rawDir: string, omitIndex?: string): NavNode[] => {
    const dir = rawDir.replace(/^\.?\//, '').replace(/\/+$/, '');
    const under = !dir || dir === '.' ? '' : `${dir}/`;
    const direct: { name: string; page: PageInfo; position?: number }[] = [];
    const subdirs = new Set<string>();
    for (const page of pages) {
      if (!page.file.startsWith(under)) continue;
      const rest = page.file.slice(under.length).split('/');
      if (rest.length > 1) subdirs.add(rest[0]!);
      else if (page.file !== omitIndex)
        direct.push({
          name: rest[0]!,
          page,
          position: page.position ?? orderNumber(rest[0]!),
        });
    }
    const entries: {
      name: string;
      position?: number;
      node: NavNode;
    }[] = [
      ...direct.map((entry) => ({
        name: entry.name,
        position: entry.position,
        node: {
          kind: 'page' as const,
          file: entry.page.file,
          ...(entry.page.label ? { label: entry.page.label } : {}),
        },
      })),
      ...[...subdirs].map((name) => {
        const subDir = `${under}${name}`;
        const info = categories.get(subDir);
        const indexPage = pages.find(
          (page) =>
            path.posix.dirname(page.file) === subDir &&
            /^index\.(md|mdx|markdown)$/i.test(path.posix.basename(page.file)),
        );
        const label = info?.label ?? (indexPage ? pageLabel(indexPage.file) : undefined) ?? stripOrder(name);
        const children = autogenerate(subDir, indexPage?.file);
        const items: NavNode[] = indexPage
          ? [{ kind: 'page', file: indexPage.file, label }, ...children]
          : children;
        return {
          name,
          position: info?.position ?? indexPage?.position ?? orderNumber(name),
          node: { kind: 'category' as const, label, items },
        };
      }),
    ];
    entries.sort(
      (a, b) =>
        (a.position ?? Number.POSITIVE_INFINITY) - (b.position ?? Number.POSITIVE_INFINITY) ||
        a.name.localeCompare(b.name),
    );
    return entries.map((entry) => entry.node);
  };

  const addPath = (file: string, title?: string) => {
    if (title) {
      const before = navTitles.get(file);
      if (before !== undefined && before !== title)
        note(
          report.warnings,
          'sidebar',
          `The sidebar lists "${file}" more than once, as "${before}" and "${title}"; "${title}" was used.`,
        );
      navTitles.set(file, title);
    }
    const segments = plannedNames.get(file)!.split('/');
    if (/^index\.(md|mdx|markdown)$/i.test(segments.at(-1)!)) segments.pop();
    else segments[segments.length - 1] = segments.at(-1)!.replace(PAGE, '');
    for (let at = 0; at < segments.length; at++) {
      const meta = folder(segments.slice(0, at).join('/'));
      const name = segments[at]!;
      if (!meta.order.includes(name)) meta.order.push(name);
    }
  };

  const namesBelow = (items: NavNode[]): string[] =>
    items.flatMap((item) =>
      item.kind === 'page'
        ? [plannedNames.get(item.file)!]
        : item.kind === 'category'
          ? namesBelow(item.items)
          : [],
    );

  /** Gives a section's title to the one folder its pages live in, when there is one. */
  const nameFolder = (label: string, names: string[]): void => {
    const parents = new Set(names.map((name) => path.posix.dirname(name)).filter((parent) => parent !== '.'));
    const owner = parents.size === 1 ? [...parents][0]! : null;
    if (owner === null) {
      if (names.length)
        note(
          report.warnings,
          'sidebar',
          `The section "${label}" groups pages from several folders, so it cannot be kept as a group. Its pages keep their order inside their own folders.`,
        );
      return;
    }
    const meta = folder(owner);
    if (!meta.title) meta.title = label;
    else if (meta.title !== label)
      note(
        report.warnings,
        `${owner}/_meta.json`,
        `The section "${label}" was not kept: the folder is already called "${meta.title}".`,
      );
  };

  const walkNode = (node: NavNode): void => {
    if (node.kind === 'page') addPath(node.file, node.label);
    else if (node.kind === 'category') {
      nameFolder(node.label, namesBelow(node.items));
      for (const item of node.items) walkNode(item);
    } else navbarLinks.push({ label: node.label, href: node.href });
  };

  const resolveId = (id: string): string | undefined => {
    const clean = id.replace(/^\.?\//, '').replace(/[?#].*$/, '');
    return byId.get(clean) ?? byId.get(clean.replace(/\/$/, ''));
  };
  const buildNodes = (value: JsValue | undefined): NavNode[] => {
    if (typeof value === 'string') {
      const file = resolveId(value);
      if (!file) note(report.warnings, 'sidebar', `The sidebar lists "${value}", but there is no such page.`);
      return file ? [{ kind: 'page', file }] : [];
    }
    if (Array.isArray(value)) return value.flatMap((item) => buildNodes(item));
    if (!isMapping(value)) return [];
    const type = typeof value.type === 'string' ? value.type : undefined;
    if (type === 'doc' || type === 'ref' || (type === undefined && typeof value.id === 'string')) {
      const id = typeof value.id === 'string' ? value.id : undefined;
      if (!id) return [];
      const file = resolveId(id);
      if (!file) {
        note(report.warnings, 'sidebar', `The sidebar lists "${id}", but there is no such page.`);
        return [];
      }
      const label = typeof value.label === 'string' ? value.label : undefined;
      return [{ kind: 'page', file, ...(label ? { label } : {}) }];
    }
    if (type === 'category') {
      const label = typeof value.label === 'string' ? value.label : 'Section';
      const items = buildNodes(value.items as JsValue | undefined);
      const link = isMapping(value.link) ? value.link : undefined;
      if (link?.type === 'doc' && typeof link.id === 'string') {
        const linked = resolveId(link.id);
        if (linked) items.unshift({ kind: 'page', file: linked, label });
      }
      return [{ kind: 'category', label, items }];
    }
    if (type === 'link') {
      const href = typeof value.href === 'string' ? value.href : undefined;
      if (!href) return [];
      return [{ kind: 'link', label: typeof value.label === 'string' ? value.label : href, href }];
    }
    if (type === 'html') {
      note(report.skipped, 'sidebar', 'A raw HTML sidebar entry was left out.');
      return [];
    }
    if (type === 'autogenerated') {
      const dir = typeof value.dirName === 'string' ? value.dirName : '.';
      return autogenerate(dir);
    }
    if (type === undefined) {
      // Shorthand category mapping: `{ Introduction: ['intro', ...], Guides: { ... } }`.
      const out: NavNode[] = [];
      for (const [label, children] of Object.entries(value)) {
        const items = buildNodes(children as JsValue | undefined);
        if (items.length) out.push({ kind: 'category', label, items });
      }
      if (out.length) return out;
    }
    note(
      report.warnings,
      'sidebar',
      `The sidebar entry ${JSON.stringify(value)} could not be read, so it was ignored.`,
    );
    return [];
  };

  // The sidebar is JavaScript too: it is read as a literal, or not at all.
  const sidebarFile = SIDEBAR_FILES.map((name) => path.join(root, name)).find((file) => existsSync(file));
  let sidebarText: string | undefined;
  let sidebarName = 'sidebar';
  if (sidebarFile) {
    sidebarText = readFileSync(sidebarFile, 'utf8');
    sidebarName = path.basename(sidebarFile);
  } else {
    const referenced = /\bsidebarPath\s*:\s*(?:require\.resolve\()?\s*['"]([^'"]+)['"]/.exec(configText);
    const referencedPath = referenced ? path.resolve(root, referenced[1]!) : null;
    if (
      referencedPath &&
      (!inside(root, referencedPath) || (existsSync(referencedPath) && !insideReal(root, referencedPath)))
    )
      note(
        report.warnings,
        'docusaurus.config',
        `The sidebar file "${referenced![1]}" is outside the project, so it was not read.`,
      );
    else if (referencedPath && insideReal(root, referencedPath) && statSync(referencedPath).isFile()) {
      sidebarText = readFileSync(referencedPath, 'utf8');
      sidebarName = referenced![1]!;
    }
  }
  let sidebarValue: JsValue | undefined;
  if (sidebarText) sidebarValue = exportedLiteral(sidebarText);
  else if (isMapping(settings)) sidebarValue = settings.sidebar ?? settings.sidebars;

  const navToEntry = (node: NavNode): NavEntry | null => {
    if (node.kind === 'page') {
      const key = plannedNames.get(node.file)!.replace(PAGE, '');
      return node.label ? { title: node.label, page: key } : key;
    }
    if (node.kind === 'category') {
      const items = node.items.map(navToEntry).filter((item): item is NavEntry => item !== null);
      return items.length ? { title: node.label, items } : null;
    }
    return null;
  };
  const navEntries: NavEntry[] = [];
  let usedSidebar = false;
  if (sidebarValue !== undefined) {
    const entries = Array.isArray(sidebarValue)
      ? [sidebarValue]
      : isMapping(sidebarValue)
        ? Object.values(sidebarValue)
        : [];
    if (entries.length) {
      const names = isMapping(sidebarValue) ? Object.keys(sidebarValue) : [];
      if (names.length > 1)
        note(
          report.warnings,
          sidebarName,
          `The project has ${names.length} sidebars (${names.join(', ')}); their pages were merged in this order.`,
        );
      usedSidebar = true;
      for (const entry of entries) {
        for (const node of buildNodes(entry)) {
          walkNode(node);
          const built = navToEntry(node);
          if (built) navEntries.push(built);
        }
      }
    }
  }
  if (!usedSidebar)
    note(
      report.warnings,
      sidebarName,
      'The sidebar is not a simple list written in the file (it may be built by code), so it was not read. Pages are ordered by sidebar_position and folder order instead.',
    );

  // ---- the fallback order, and any folder the sidebar did not fill
  const directPages = new Map<string, { name: string; position?: number }[]>();
  const childFolders = new Map<string, Set<string>>();
  for (const page of pages) {
    const parts = plannedNames.get(page.file)!.split('/');
    const base = parts.pop()!;
    const isIndex = /^index\.(md|mdx|markdown)$/i.test(base);
    if (!isIndex) {
      const key = parts.join('/');
      const list = directPages.get(key) ?? [];
      list.push({ name: base.replace(PAGE, ''), position: page.position });
      directPages.set(key, list);
    }
    for (let at = 1; at <= parts.length; at++) {
      const parent = parts.slice(0, at - 1).join('/');
      const list = childFolders.get(parent) ?? new Set<string>();
      list.add(parts[at - 1]!);
      childFolders.set(parent, list);
    }
  }
  const allFolders = new Set([...directPages.keys(), ...childFolders.keys()]);
  for (const key of folders.keys()) allFolders.add(key);
  for (const key of allFolders) {
    const meta = folder(key);
    // The sidebar's order wins; a folder it did not mention is filled from the folder itself.
    if (meta.order.length) continue;
    const entries: { name: string; position?: number }[] = [
      ...[...(childFolders.get(key) ?? [])].map((name) => ({
        name,
        position: categories.get(key ? `${key}/${name}` : name)?.position,
      })),
      ...(directPages.get(key) ?? []),
    ];
    entries.sort(
      (a, b) =>
        (a.position ?? Number.POSITIVE_INFINITY) - (b.position ?? Number.POSITIVE_INFINITY) ||
        a.name.localeCompare(b.name),
    );
    meta.order.push(...entries.map((entry) => entry.name));
  }
  for (const [key, info] of categories) {
    if (!info.label) continue;
    const meta = folder(key);
    if (!meta.title) meta.title = info.label;
  }

  // ---- which page an address names, for links and redirects
  const addresses = new Map<string, string>();
  const remember = (address: string, file: string) => {
    const clean = address.replace(/^\.?\//, '').replace(/\/+$/, '');
    if (!clean) return; // the root page is '/', which the link fixer knows
    if (!addresses.has(clean)) addresses.set(clean, file);
  };
  const basePath = baseUrl && baseUrl !== '/' ? baseUrl.replace(/\/$/, '') : '';
  for (const page of pages) {
    // Both the path the file came from and the one it is written to: a slug moves the
    // page, and links in other pages already use the moved address.
    for (const name of new Set([page.file, page.name])) {
      const noExt = name.replace(PAGE, '');
      const route = routeOf(name.replace(/\.mdx$/i, '.md')).replace(/^\/|\/$/g, '');
      remember(name, page.file);
      remember(noExt, page.file);
      remember(route, page.file);
      if (/\/index$|^index$/.test(noExt)) remember(path.posix.dirname(noExt).replace(/^\.$/, ''), page.file);
      if (routeBasePath && routeBasePath !== '.') remember(`${routeBasePath}/${route}`, page.file);
      if (basePath && routeBasePath) remember(`${basePath}/${routeBasePath}/${route}`, page.file);
    }
    remember(page.id, page.file);
  }
  // The docs root ("/docs") is the index page, whose own route is empty.
  const rootIndex = pages.find((page) => /^index\.(md|mdx|markdown)$/i.test(page.name))?.file;
  if (rootIndex && !addresses.has('')) addresses.set('', rootIndex);

  const findAddress = (from: string, pathname: string): string | undefined => {
    const clean = pathname.replace(/^\.?\//, '').replace(/\/+$/, '');
    const candidates = [clean];
    if (!pathname.startsWith('/'))
      candidates.unshift(
        path.posix.normalize(path.posix.join(path.posix.dirname(from), clean)).replace(/^\.\//, ''),
      );
    else {
      for (const prefix of [basePath, `${basePath}/${routeBasePath}`, routeBasePath]) {
        const trimmed = prefix.replace(/^\/|\/$/g, '');
        if (trimmed && (clean === trimmed || clean.startsWith(`${trimmed}/`)))
          candidates.push(clean.slice(trimmed.length).replace(/^\//, ''));
      }
      // "docs" is Docusaurus's default route base, and the config is code that may not
      // have been read correctly, so it is tried even when the prefix was missed.
      if (clean === 'docs' || clean.startsWith('docs/'))
        candidates.push(clean.slice('docs'.length).replace(/^\//, ''));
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

  // A link may name a page that a slug moved, so it is pointed at the page by its old name
  // first; the link fixer then turns it into the new address.
  const remapLinks = (value: string, from: string): string =>
    outsideFences(value, (line) =>
      line
        .replace(/\]\(((?:[^()\s]|\([^()\s]*\))+)([^)]*)\)/g, (whole, target: string, _suffix: string) => {
          if (EXTERNAL.test(target) || target.startsWith('#')) return whole;
          const cut = /^([^#?]*)(.*)$/.exec(target)!;
          const found = findAddress(from, cut[1]!);
          return found ? `](/${found}${cut[2]!})` : whole;
        })
        .replace(
          /((?:href|src)=(["']))([^"']*)\2/g,
          (whole, start: string, quote: string, target: string) => {
            if (EXTERNAL.test(target) || target.startsWith('#')) return whole;
            const cut = /^([^#?]*)(.*)$/.exec(target)!;
            const found = findAddress(from, cut[1]!);
            // `start` already holds the opening quote: href=" /found " .
            return found ? `${start}/${found}${cut[2]!}${quote}` : whole;
          },
        ),
    );

  // ---- pages, converted
  const convertedPages: { file: string; name: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();

  for (const page of pages) {
    const { file, text, front, fields, heading } = page;
    const keepsFrontMatter = Boolean(front && (front.error !== undefined || !isMapping(front.value)));
    const navTitle = navTitles.get(file);
    const existing = typeof fields.title === 'string' ? fields.title : undefined;
    const title =
      existing ?? (heading?.text || undefined) ?? navTitle ?? page.label ?? path.posix.basename(page.id);
    if (navTitle && existing && navTitle !== existing)
      note(
        report.warnings,
        file,
        `The sidebar calls this page "${navTitle}", but its front matter says "${existing}". The front matter title was used.`,
      );
    if (fields.draft === true)
      note(
        report.warnings,
        file,
        'This page is marked "draft": Docusaurus only shows drafts in development, but it was imported like any other page.',
      );

    let body = text;
    // A leading H1 is the page's title, and this project draws the title from the front
    // matter, so keeping it would show the title twice.
    if (heading && title && !keepsFrontMatter) {
      const copy = text.split(/\r?\n/);
      copy.splice(heading.at, 1);
      body = copy.join('\n');
      if (heading.text !== title)
        note(
          report.warnings,
          file,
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
                : typeof tag === 'number'
                  ? String(tag)
                  : undefined,
          )
          .filter((tag): tag is string => tag !== undefined)
      : undefined;
    const own: Record<string, unknown> = {
      ...(title ? { title } : {}),
      ...(tags?.length ? { tags } : {}),
    };

    const convert = (tabs: boolean): string =>
      setFrontMatter(normaliseProps(convertBody(body.split('\n'), { file, report, tabs }).join('\n')), own, {
        dropped: (key) =>
          note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
        warn: (message) => note(report.warnings, file, message),
      });

    // The first pass may be thrown away when the page falls back to Markdown, so its
    // counts are kept aside: one tab group must not be reported as two.
    const counts = { ...report.converted };
    let converted = convert(true);
    let name = page.name;
    if (/\.mdx$/i.test(file) || hasComponents(converted)) {
      const mdx = toMdx(converted);
      const parsed = parsePage(mdx, { file, format: 'mdx' });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        if (hasComponents(converted)) {
          // The page is not valid MDX even after cleaning (unusual HTML, a stray <…>), so
          // keep it as Markdown and turn its tabs into labeled sections.
          report.converted = counts;
          converted = convert(false);
          note(report.warnings, file, 'Tabs became labeled sections: the page would not parse as MDX.');
        } else
          note(
            report.warnings,
            file,
            'The page could not be read as MDX, so it was saved as Markdown; its components may not render.',
          );
        name = name.replace(/\.mdx$/i, '.md');
      } else {
        converted = mdx;
        name = name.replace(PAGE, '.mdx');
      }
    }
    if (name.toLowerCase().endsWith('.md')) {
      // MDX comments ({/* ... */}) are invisible in MDX, but plain Markdown prints them as text.
      let fence: string | null = null;
      let inComment = false;
      converted = converted
        .split('\n')
        .map((line) => {
          const marker = fenceOf(line);
          if (fence) {
            if (closesFence(marker, fence)) fence = null;
            return line;
          }
          if (marker && !inComment) {
            fence = marker;
            return line;
          }
          return outsideCode(line, (chunk) => {
            let rest = chunk;
            let out = '';
            while (rest) {
              if (inComment) {
                const close = rest.indexOf('*/}');
                if (close === -1) return out;
                rest = rest.slice(close + 3);
                inComment = false;
                continue;
              }
              const open = rest.indexOf('{/*');
              if (open === -1) return out + rest;
              out += rest.slice(0, open);
              const close = rest.indexOf('*/}', open + 3);
              if (close === -1) {
                inComment = true;
                return out;
              }
              rest = rest.slice(close + 3);
            }
            return out;
          });
        })
        .join('\n');
    }
    anchors.set(file, anchorMap(text));
    convertedPages.push({ file, name, text: converted });
  }

  const nameOf = new Map(convertedPages.map((page) => [page.file, page.name] as const));
  const fixer: LinkFixer = {
    pages: pageSet,
    files: new Set<string>(), // filled below, once the copied files are known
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

  // ---- other files: the docs folder's own files, and everything in static/
  const categoryFile = /(^|\/)_category_\.(json|ya?ml)$/i;
  const staticPaths: string[] = [];
  const staticSetting = setting('staticDirectories');
  const staticDirs = Array.isArray(staticSetting)
    ? staticSetting.filter((entry): entry is string => typeof entry === 'string')
    : ['static'];
  for (const dir of staticDirs) {
    const full = path.resolve(root, dir);
    if (!inside(root, full)) {
      note(
        report.warnings,
        'docusaurus.config',
        `The static folder "${dir}" is outside the project, so it was not copied.`,
      );
      continue;
    }
    if (!existsSync(full) || !statSync(full).isDirectory()) continue;
    for (const file of walk(full, out, report)) staticPaths.push(`${dir.replace(/\/$/, '')}/${file}`);
  }
  const docsAssets = files.filter((file) => !PAGE.test(file) && !categoryFile.test(file));
  const staticAssets = staticPaths.map((file) => ({
    source: path.join(root, file),
    target: file.replace(/^[^/]+\//, ''), // static/foo.png is served at /foo.png
  }));
  const assets = new Set([...docsAssets, ...staticAssets.map((asset) => asset.target)]);
  for (const file of assets) fixer.files.add(file);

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

  const filesWritten: string[] = [];
  const outDocs = path.join(out, 'docs');
  for (const page of convertedPages) {
    const value = rewriteLinks(remapLinks(page.text, page.file), page.file, fixer, anchors);
    const output = path.posix.join('docs', page.name);
    if (!claim(output, page.file)) continue;
    write(path.join(outDocs, page.name), value);
    report.pages += 1;
    filesWritten.push(output);
  }

  if (usedSidebar && navEntries.length) {
    const output = path.posix.join('docs', '_meta.json');
    if (claim(output, `${sidebarName} (sidebar)`)) {
      write(path.join(outDocs, '_meta.json'), `${JSON.stringify({ nav: navEntries }, null, 2)}\n`);
      filesWritten.push(output);
    }
  } else {
    for (const [key, meta] of folders) {
      if (!meta.title && !meta.order.length) continue;
      const data: Record<string, unknown> = {};
      if (key && meta.title) data.title = meta.title;
      if (meta.order.length) data.order = meta.order;
      const output = path.posix.join('docs', key, '_meta.json');
      if (!claim(output, `${sidebarName} (sidebar)`)) continue;
      write(path.join(outDocs, key, '_meta.json'), `${JSON.stringify(data, null, 2)}\n`);
      filesWritten.push(output);
    }
  }

  for (const file of docsAssets) {
    const output = path.posix.join('docs', file);
    if (!claim(output, file)) continue;
    write(path.join(outDocs, file), readFileSync(path.join(docsDir, file)));
    report.assets += 1;
    filesWritten.push(output);
  }
  for (const asset of staticAssets) {
    const output = path.posix.join('docs', asset.target);
    if (!claim(output, asset.source)) continue;
    write(path.join(outDocs, asset.target), readFileSync(asset.source));
    report.assets += 1;
    filesWritten.push(output);
  }

  // ---- settings
  const config: Record<string, unknown> = { name: title ?? 'Documentation' };
  if (tagline) config.description = tagline;
  if (siteUrl) {
    try {
      config.url = new URL(siteUrl).origin;
    } catch {
      note(
        report.warnings,
        configName,
        `The url "${siteUrl}" is not a full URL (it needs https:// or similar), so it was not carried over.`,
      );
    }
  }
  if (basePath) config.basePath = basePath;
  if (navbarLinks.length) config.navbar = { links: navbarLinks };

  write(path.join(out, 'docs.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  filesWritten.push('docs.config.json');

  // ---- redirects from @docusaurus/plugin-client-redirects
  const redirects: string[] = [];
  let redirectList: JsValue | undefined;
  if (isMapping(settings) && Array.isArray(settings.plugins)) {
    for (const plugin of settings.plugins) {
      if (!Array.isArray(plugin)) continue;
      const settingsOf = plugin[1];
      if (isMapping(settingsOf) && settingsOf.redirects !== undefined) redirectList = settingsOf.redirects;
    }
  }
  if (redirectList === undefined) {
    const at = /\bredirects\s*:\s*\[/.exec(configText);
    const slice = at ? sliceBalanced(configText, at.index + at[0]!.length - 1, '[', ']') : undefined;
    if (slice) redirectList = readLiteral(slice, 0)?.value ?? undefined;
    if (at && redirectList === undefined)
      note(
        report.warnings,
        configName,
        'The redirects could not be read as a plain list, so none were written.',
      );
  }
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
  const seenRedirects = new Set<string>();
  const pushRedirect = (from: string, to: string) => {
    if (from === to || seenRedirects.has(from)) return;
    seenRedirects.add(from);
    redirects.push(`${from} ${to}`);
  };
  const knownEngineRoutes = new Set(convertedPages.map((page) => engineAddress(page.name)));
  for (const page of convertedPages) {
    const oldRoute = routeOf(page.name.replace(/\.mdx$/i, '.md')).replace(/\/$/, '') || '/';
    const newRoute = engineAddress(page.name);
    if (oldRoute !== newRoute) pushRedirect(oldRoute, newRoute);
    const info = pageByFile.get(page.file);
    if (info && typeof info.fields.id === 'string') {
      const idRoute = `/${info.id.replace(/^\/|\/$/g, '')}`;
      if (idRoute !== '/' && idRoute !== newRoute && !knownEngineRoutes.has(idRoute))
        pushRedirect(idRoute, newRoute);
    }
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
  if (Array.isArray(redirectList)) {
    for (const entry of redirectList) {
      if (!isMapping(entry)) continue;
      const from = typeof entry.from === 'string' ? entry.from : undefined;
      const to = typeof entry.to === 'string' ? entry.to : undefined;
      if (!from || !to) {
        note(report.warnings, configName, 'A redirect without both a source and a target was not written.');
        continue;
      }
      pushRedirect(`${EXTERNAL.test(from) ? from : `/${from.replace(/^\.?\//, '')}`}`, addressTo(to));
    }
    if (/\bcreateRedirects\b/.test(configText))
      note(
        report.warnings,
        configName,
        'The redirects made by createRedirects are code, so they could not be read; only the plain list was written.',
      );
  }
  if (redirects.length) {
    write(path.join(out, 'redirects.txt'), `${redirects.join('\n')}\n`);
    filesWritten.push('redirects.txt');
    report.converted.redirects = redirects.length;
  }

  // ---- what was not translated
  if (isMapping(settings)) {
    for (const key of ['themeConfig', 'presets', 'plugins', 'i18n', 'onBrokenLinks'])
      if (settings[key] !== undefined && key !== 'plugins')
        note(
          report.skipped,
          configName,
          `The "${key}" settings have no equivalent here and were not carried over.`,
        );
  }
  if (mentions(configText, 'themes'))
    note(
      report.skipped,
      configName,
      'The "themes" settings have no equivalent here and were not carried over.',
    );

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
