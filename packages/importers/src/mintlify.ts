/**
 * Imports a Mintlify project: reads `docs.json` (or the older `mint.json`), converts every
 * page, copies the other files, turns the navigation into `_meta.json` files, copies the
 * OpenAPI specs, and writes a report of what could not be translated.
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
import { closesFence, fenceOf, toMdx } from './markdown.ts';
import type { ImportResult } from './mkdocs.ts';
import { inside, insideReal } from './paths.ts';
import { type ImportReport, note, reportMarkdown } from './report.ts';

export interface MintlifyOptions {
  /** The Mintlify project: the folder with docs.json (or mint.json). */
  root: string;
  /** Where the MDX.new project is written. Must be empty, or missing. */
  out: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
}

const PAGE = /\.(md|mdx|markdown)$/i;
/** An address that is already complete: a scheme (https:) or protocol-relative (//). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
/** Snippets are included into pages, so they are neither pages nor assets of their own. */
const SNIPPET = /^snippets\//i;

/**
 * Every file under `folder`, as paths relative to it with forward slashes. Hidden entries
 * (`.git`, `.github`) and `node_modules` are repository housekeeping, not documentation,
 * so they are skipped; so is the folder being written into. A symlink is followed to what
 * it points at, and a broken one is reported.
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
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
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

/** A plain JSON object, as opposed to a list, a string, a number or nothing. */
function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function count(report: ImportReport, name: string): void {
  report.converted[name] = (report.converted[name] ?? 0) + 1;
}

// ---- module lines -----------------------------------------------------------------------

/**
 * An import or export line, in the ESM shapes a Mintlify page uses. Prose or example code
 * that merely starts with the word ("import requests") is not one.
 */
const MODULE_LINE =
  /^[ \t]*(?:import\b[^;\n]*\bfrom\b[^;\n]*;?|import\s+["'][^"']+["'];?|export\s+(?:const|let|var|function|async|class|default|\{))/;

/**
 * The last line of the block that starts at `start`, counting brackets outside strings.
 * A function or object written over several lines ends where its brackets balance. Null
 * when they never do (or not within a sensible number of lines), so nothing is lost.
 */
function blockEnd(lines: string[], start: number): number | null {
  let depth = 0;
  let quote: string | null = null;
  for (let at = start; at < lines.length && at - start < 500; at += 1) {
    const line = lines[at]!;
    for (let index = 0; index < line.length; index += 1) {
      const character = line[index]!;
      if (quote) {
        if (character === '\\') index += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === '"' || character === "'" || character === '`') {
        quote = character;
        continue;
      }
      if (character === '{' || character === '(' || character === '[') depth += 1;
      else if (character === '}' || character === ')' || character === ']') depth -= 1;
    }
    if (depth <= 0) return at;
    // An unbalanced quote would swallow every later line, so it ends with its line.
    quote = null;
  }
  return null;
}

/**
 * Removes attributes whose value is an element written as code (`icon={<svg … />}`), which
 * a page cannot run. Braces are matched across lines and around strings, so a long icon goes
 * whole. Removing them before the components are read also lets a tag they broke pair up
 * again. Code blocks are left alone.
 */
function dropCodeAttributes(text: string, context: ConvertContext): string {
  const lines = text.split('\n');
  const starts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    starts.push(offset);
    offset += line.length + 1;
  }
  const code = new Set<number>();
  let fence: string | null = null;
  lines.forEach((line, at) => {
    const marker = fenceOf(line);
    if (fence) {
      code.add(at);
      if (closesFence(marker, fence)) fence = null;
    } else if (marker) {
      fence = marker;
      code.add(at);
    }
  });
  const lineAt = (position: number): number => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (starts[middle]! <= position) low = middle;
      else high = middle - 1;
    }
    return low;
  };

  const spans: { start: number; end: number }[] = [];
  const expression = /(\s[A-Za-z][\w-]*)\s*=\s*\{/g;
  for (let found = expression.exec(text); found; found = expression.exec(text)) {
    if (code.has(lineAt(found.index))) continue;
    const open = found.index + found[0].length - 1;
    let depth = 0;
    let quote: string | null = null;
    let end = -1;
    for (let at = open; at < text.length; at += 1) {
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
      if (character === '{') depth += 1;
      else if (character === '}') {
        depth -= 1;
        if (depth === 0) {
          end = at;
          break;
        }
      }
    }
    if (end === -1) continue;
    // A plain value (`cols={2}`) is not code; an element is.
    if (!/<[A-Za-z/]/.test(text.slice(open + 1, end))) continue;
    spans.push({ start: found.index, end: end + 1 });
    expression.lastIndex = end + 1;
  }
  if (!spans.length) return text;
  note(
    context.report.warnings,
    context.file,
    `${spans.length === 1 ? 'One attribute holds' : `${spans.length} attributes hold`} code (a JSX element), so ${spans.length === 1 ? 'it was' : 'they were'} left out: a page does not run code.`,
  );
  let out = text;
  for (const span of spans.reverse()) out = out.slice(0, span.start) + out.slice(span.end);
  return out;
}

/**
 * Removes import and export lines, which this project never runs in a page. The names they
 * bring in are still handled by name: a known component is converted, and an unknown one is
 * removed with its content kept. A line inside a code fence is an example and stays.
 */
function dropModuleLines(lines: string[], context: ConvertContext): string[] {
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
    if (!MODULE_LINE.test(line)) {
      out.push(line);
      at += 1;
      continue;
    }
    const end = blockEnd(lines, at);
    const kind = /^[ \t]*(\w+)/.exec(line)?.[1] ?? 'module';
    note(
      context.report.skipped,
      context.file,
      `An ${kind} line was left out: this project does not run code in pages.`,
    );
    // Without a known end, only the line itself goes, so the rest of the page survives.
    at = end === null ? at + 1 : end + 1;
  }
  return out;
}

// ---- front matter -----------------------------------------------------------------------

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
  fields: Record<string, string>,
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

function frontMatterTitle(text: string): string | undefined {
  const block = readFrontMatter(text);
  if (!block || !isMapping(block.value)) return undefined;
  return typeof block.value.title === 'string' ? block.value.title : undefined;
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
    if (heading) return { text: heading[1]!, at };
  }
  return null;
}

// ---- components -------------------------------------------------------------------------

interface ConvertContext {
  /** The page in the new project, for the report. */
  file: string;
  report: ImportReport;
  /** Reads a file for a `<Snippet>`. Returns null when it is missing. */
  read: (relative: string) => string | null;
  /** True inside a `<CodeGroup>`, where `<Code>` is a tab. */
  codeGroup?: boolean;
  /** True inside `<Steps>`, where `<Step>` is one numbered section. */
  steps?: boolean;
  /** How deeply snippets include one another, to stop a loop. */
  depth?: number;
}

/** Mintlify callouts, mapped to the five GitHub callout kinds this project reads. */
const CALLOUTS: Record<string, string> = {
  Note: 'NOTE',
  Info: 'NOTE',
  Tip: 'TIP',
  Check: 'TIP',
  Warning: 'WARNING',
  Caution: 'WARNING',
  Danger: 'CAUTION',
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

// A component name may hold a dot (`<Tree.File>`), which is how Mintlify nests some.
const ATTRS = String.raw`((?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?)`;
const OPEN_SELF = new RegExp(`^([ \\t]*)<([A-Z][A-Za-z0-9.]*)${ATTRS}\\/>\\s*$`);
const OPEN = new RegExp(`^([ \\t]*)<([A-Z][A-Za-z0-9.]*)${ATTRS}>\\s*$`);
const CLOSE = /^([ \t]*)<\/([A-Z][A-Za-z0-9.]*)>\s*$/;
const PAIRED = new RegExp(`^([ \\t]*)<([A-Z][A-Za-z0-9.]*)${ATTRS}>(.*)<\\/\\2>\\s*$`);
const INLINE = new RegExp(
  String.raw`<([A-Z][A-Za-z0-9.]*)${ATTRS}\/>|<([A-Z][A-Za-z0-9.]*)${ATTRS}>([\s\S]*?)<\/\3>`,
  'g',
);

/** The value of one attribute, written as `name="text"`, `name='text'` or `name={literal}`. */
function attribute(attrs: string, name: string): string | undefined {
  const found = new RegExp(String.raw`(?:^|\s)${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^{}]*)\})`).exec(
    attrs,
  );
  return found ? (found[1] ?? found[2] ?? found[3]) : undefined;
}

/**
 * The value of one attribute, only when it is plain text: `name="text"`, `name='text'`, or
 * a literal inside braces (`{2}`, `{true}`, `{"text"}`). An attribute that holds code
 * (`href={href}`) has no value yet, so it is not an address.
 */
function textAttribute(attrs: string, name: string): string | undefined {
  const found = new RegExp(
    String.raw`(?:^|\s)${name}\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:"([^"]*)"|'([^']*)'|(-?\d+(?:\.\d+)?|true|false))\s*\})`,
  ).exec(attrs);
  if (!found) return undefined;
  return found[1] ?? found[2] ?? found[3] ?? found[4] ?? found[5];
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
  const title = attribute(attrs, 'title') ?? attribute(attrs, 'header');

  if (CALLOUTS[tag]) {
    count(report, 'callouts');
    const lines = [`> [!${CALLOUTS[tag]}]`];
    if (title) lines.push(`> **${title}**`, '>');
    for (const line of convertBody(dedent(body), context)) lines.push(line ? `> ${line}` : '>');
    return lines;
  }

  switch (tag) {
    case 'Tabs':
      count(report, 'tab groups');
      return ['<Tabs>', '', ...convertBody(dedent(body), context), '', '</Tabs>'];
    case 'Tab':
      return [
        `<Tab title="${escapeAttribute(title ?? 'Tab')}">`,
        '',
        ...convertBody(dedent(body), context),
        '',
        '</Tab>',
      ];
    case 'CodeGroup': {
      count(report, 'code groups');
      const inner = convertBody(dedent(body), { ...context, codeGroup: true });
      // With <Code> children the tabs are already written; without them the code is left
      // as it is, in order, rather than inventing tab names.
      if (inner.some((line) => line.startsWith('<Tab '))) return ['<Tabs>', '', ...inner, '', '</Tabs>'];
      note(report.warnings, file, 'A code group without named blocks was left as plain code blocks.');
      return inner;
    }
    case 'Code':
      if (!context.codeGroup) {
        note(report.warnings, file, 'A <Code> outside a code group was left as plain text.');
        return convertBody(dedent(body), context);
      }
      return [
        `<Tab title="${escapeAttribute(title ?? 'Code')}">`,
        '',
        ...convertBody(dedent(body), context),
        '',
        '</Tab>',
      ];
    case 'Accordion':
    case 'Expandable': {
      count(report, 'accordions');
      const open = /\bdefaultOpen(?:\s*=\s*(?:\{\s*true\s*\}|"true"|'true'))?(?=\s|$)/.test(attrs);
      const label = escapeAttribute(title ?? (tag === 'Expandable' ? 'Properties' : 'Details'));
      return [
        `<Accordion title="${label}"${open ? ' open' : ''}>`,
        '',
        ...convertBody(dedent(body), context),
        '',
        '</Accordion>',
      ];
    }
    case 'AccordionGroup':
      return convertBody(dedent(body), context);
    case 'Card': {
      count(report, 'cards');
      note(report.warnings, file, 'A card became a plain list entry; the card layout is gone.');
      const href = textAttribute(attrs, 'href');
      if (href === undefined && /\bhref\s*=/.test(attrs))
        note(report.warnings, file, 'A card link is code, not text, so the card became plain text.');
      const description = convertBody(dedent(body), context)
        .map((line) => line.trim())
        .filter(Boolean)
        .join(' ');
      const label = title ?? description ?? href ?? 'Card';
      const text = title && description ? `: ${description}` : '';
      return [href ? `- [${label}](${href})${text}` : `- **${label}**${text}`];
    }
    case 'CardGroup':
    case 'Cards':
      count(report, 'card groups');
      return convertBody(dedent(body), context);
    case 'Steps':
      return ['<Steps>', '', ...convertBody(dedent(body), { ...context, steps: true }), '', '</Steps>'];
    case 'Step': {
      count(report, 'steps');
      const inner = convertBody(dedent(body), context);
      if (context.steps)
        return [`<Step title="${escapeAttribute(title ?? 'Step')}">`, '', ...inner, '', '</Step>'];
      note(report.warnings, file, 'A step outside a steps group became a heading.');
      return [title ? `### ${title}` : '### Step', '', ...inner, ''];
    }
    case 'Snippet':
      return snippet(attrs, context);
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

/** An included snippet, read from the project root or the page's own folder. */
function snippet(attrs: string, context: ConvertContext): string[] {
  const target = attribute(attrs, 'file') ?? attribute(attrs, 'src');
  if (!target) {
    note(context.report.warnings, context.file, 'A snippet without a file was left out.');
    return [];
  }
  const content = context.read(target);
  if (content === null) {
    note(
      context.report.skipped,
      context.file,
      `A snippet include of "${target}" was left out: the file was not found.`,
    );
    return [`<!-- missing snippet: ${target} -->`];
  }
  count(context.report, 'snippets');
  const depth = context.depth ?? 0;
  if (depth >= 10) {
    note(
      context.report.warnings,
      context.file,
      `The snippet "${target}" was not included: snippets include one another too deeply (a loop?).`,
    );
    return [`<!-- snippet not included: ${target} -->`];
  }
  return convertBody(content.replace(/\r?\n$/, '').split('\n'), { ...context, depth: depth + 1 });
}

/** One component written inside a line of text rather than on lines of its own. */
function inline(
  tag: string,
  attrs: string,
  inner: string,
  selfClosing: boolean,
  context: ConvertContext,
): string {
  if (CALLOUTS[tag]) {
    count(context.report, 'callouts');
    note(context.report.warnings, context.file, `An inline <${tag}> became bold text instead of a callout.`);
    return `**${tag}:** ${inner}`;
  }
  if (tag === 'Snippet') return snippet(attrs, context).join('\n');
  if (tag === 'Icon') {
    const name = attribute(attrs, 'icon') ?? attribute(attrs, 'name');
    count(context.report, 'native components');
    return name ? `<Icon name="${escapeAttribute(name)}" />` : '';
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
      const body = lines.slice(at + 1, close);
      out.push(...indentLines(render(tag, attrs, body, context), indent));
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
    if (/<[A-Z][A-Za-z0-9.]*[\s/>]/.test(line)) return true;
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

// ---- the import -------------------------------------------------------------------------

export function importMintlify(options: MintlifyOptions): ImportResult {
  const root = path.resolve(options.root);
  const out = path.resolve(options.out);
  const configFile = ['docs.json', 'mint.json']
    .map((name) => path.join(root, name))
    .find((file) => existsSync(file));
  if (!configFile) throw new Error(`There is no docs.json or mint.json in ${root}.`);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const configName = path.basename(configFile);
  let settings: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(readFileSync(configFile, 'utf8'));
    if (!isMapping(parsed)) throw new Error('the top level is not an object');
    settings = parsed;
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`The file ${configName} could not be read as a Mintlify settings file: ${why}`);
  }

  const report: ImportReport = {
    tool: 'Mintlify',
    source: root,
    target: out,
    pages: 0,
    assets: 0,
    converted: {},
    skipped: [],
    warnings: [],
  };
  const files = walk(root, out, report);
  const pages = files.filter((file) => PAGE.test(file) && !SNIPPET.test(file));
  const pageSet = new Set(pages);
  const filesWritten: string[] = [];

  const resolvePage = (entry: string): string | undefined => {
    const clean = entry.replace(/^\.?\//, '').replace(/\/$/, '');
    if (pageSet.has(clean)) return clean;
    for (const candidate of [
      `${clean}.mdx`,
      `${clean}.md`,
      `${clean}.markdown`,
      `${clean}/index.mdx`,
      `${clean}/index.md`,
      `${clean}/index.markdown`,
    ])
      if (pageSet.has(candidate)) return candidate;
    return undefined;
  };

  // ---- navigation, before the pages, because a nav entry can label a page without a heading
  const navTitles = new Map<string, string>();
  const navbarLinks: { label: string; href: string }[] = [];

  const toPageKey = (file: string): string => file.replace(PAGE, '');

  const addPage = (entry: string, title?: string): NavEntry | null => {
    if (EXTERNAL.test(entry)) {
      navbarLinks.push({ label: title ?? entry, href: entry });
      return null;
    }
    const file = resolvePage(entry);
    if (!file) {
      note(report.warnings, configName, `The navigation lists "${entry}", but there is no such page.`);
      return null;
    }
    if (title) {
      const before = navTitles.get(file);
      if (before !== undefined && before !== title)
        note(
          report.warnings,
          configName,
          `The navigation lists "${file}" more than once, as "${before}" and "${title}"; "${title}" was used.`,
        );
      navTitles.set(file, title);
    }
    const key = toPageKey(file);
    return title ? { title, page: key } : key;
  };

  const realRoot = realpathSync(root);
  const buildNav = (item: unknown, depth = 0): NavEntry[] => {
    if (depth > 8) return [];
    if (typeof item === 'string') {
      const page = addPage(item);
      return page ? [page] : [];
    }
    if (Array.isArray(item)) return item.flatMap((one) => buildNav(one, depth));
    if (!item || typeof item !== 'object') {
      note(
        report.warnings,
        configName,
        `The navigation entry ${JSON.stringify(item)} is not a page, a section or a link, so it was ignored.`,
      );
      return [];
    }
    const entry = item as Record<string, unknown>;
    if (typeof entry.$ref === 'string') {
      const target = path.resolve(root, entry.$ref);
      if (!inside(root, target) || !existsSync(target)) {
        note(
          report.warnings,
          configName,
          `The navigation reference "${entry.$ref}" was not found or is outside the project, so it was ignored.`,
        );
        return [];
      }
      try {
        if (!statSync(target).isFile() || !inside(realRoot, realpathSync(target))) return [];
        const linked: unknown = JSON.parse(readFileSync(target, 'utf8'));
        const merged = Array.isArray(linked)
          ? linked
          : isMapping(linked)
            ? { ...entry, $ref: undefined, ...linked }
            : null;
        return merged ? buildNav(merged, depth + 1) : [];
      } catch {
        note(
          report.warnings,
          configName,
          `The navigation reference "${entry.$ref}" could not be read, so it was ignored.`,
        );
        return [];
      }
    }
    if (typeof entry.page === 'string') {
      const page = addPage(entry.page, typeof entry.title === 'string' ? entry.title : undefined);
      return page ? [page] : [];
    }
    const href =
      typeof entry.href === 'string' ? entry.href : typeof entry.url === 'string' ? entry.url : undefined;
    if (href) {
      const label = ['anchor', 'label', 'name', 'title', 'tab', 'group', 'dropdown']
        .map((key) => entry[key])
        .find((value) => typeof value === 'string') as string | undefined;
      navbarLinks.push({ label: label ?? href, href });
      return [];
    }
    const title = ['group', 'tab', 'dropdown', 'anchor', 'section']
      .map((key) => entry[key])
      .find((value) => typeof value === 'string') as string | undefined;
    const children: NavEntry[] = [];
    let walked = false;
    for (const key of ['versions', 'languages']) {
      const list = entry[key];
      if (!Array.isArray(list) || !list.length) continue;
      // Show only the default (or first) version/language so older trees don't leak into the sidebar.
      const picked = list.find((one) => isMapping(one) && one.default === true) ?? list[0];
      children.push(...buildNav(picked, depth));
      walked = true;
    }
    for (const key of [
      'pages',
      'groups',
      'tabs',
      'anchors',
      'dropdowns',
      'products',
      'items',
      'navigation',
      'global',
    ]) {
      if (entry[key] === undefined) continue;
      children.push(...buildNav(entry[key], depth));
      walked = true;
    }
    if (!walked) {
      // An older settings file may write a section as { "Title": [pages] }.
      const legacy: NavEntry[] = [];
      for (const [key, value] of Object.entries(entry)) {
        if (!Array.isArray(value)) continue;
        const items = buildNav(value, depth);
        if (items.length) legacy.push({ title: key, items });
        walked = true;
      }
      if (walked) return legacy;
    }
    if (!walked) {
      note(
        report.warnings,
        configName,
        `The navigation entry ${JSON.stringify(item)} could not be read, so it was ignored.`,
      );
      return [];
    }
    if (!children.length) return [];
    return title ? [{ title, items: children }] : children;
  };
  const navEntries = settings.navigation !== undefined ? buildNav(settings.navigation) : [];

  // ---- OpenAPI specs, which are copied but not rendered
  const specs: string[] = [];
  const collectSpecs = (value: unknown): void => {
    if (typeof value === 'string') {
      if (/\.(json|ya?ml)$/i.test(value)) specs.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const one of value) collectSpecs(one);
      return;
    }
    if (!isMapping(value)) return;
    for (const key of ['source', 'file', 'path', 'openapi', 'spec'])
      if (value[key] !== undefined) collectSpecs(value[key]);
  };
  collectSpecs(settings.openapi);
  if (isMapping(settings.api)) collectSpecs(settings.api.openapi);
  const specSet = new Set<string>();
  for (const raw of specs) {
    if (EXTERNAL.test(raw)) {
      note(report.skipped, configName, `The OpenAPI spec "${raw}" is a web address; it was not downloaded.`);
      continue;
    }
    // An absolute path is read where it says, a relative one under the project.
    const full = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(root, raw);
    // The path comes from the repository's config, so it is not trusted to stay inside.
    if (!inside(root, full)) {
      note(
        report.warnings,
        configName,
        `The OpenAPI spec "${raw}" is outside the project, so it was not copied.`,
      );
      continue;
    }
    if (!existsSync(full)) {
      note(report.warnings, configName, `The OpenAPI spec "${raw}" was not found, so it was not copied.`);
      continue;
    }
    if (!insideReal(root, full) || !statSync(full).isFile()) {
      note(
        report.warnings,
        configName,
        `The OpenAPI spec "${raw}" is outside the project, so it was not copied.`,
      );
      continue;
    }
    specSet.add(path.relative(root, full).split(path.sep).join('/'));
  }

  // ---- pages and other files
  const outDocs = path.join(out, 'docs');
  const convertedPages: { file: string; name: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();
  // Both settings file names are left out, so an older mint.json beside docs.json is not
  // copied into the new project as if it were a page asset.
  const settingsFiles = new Set(['docs.json', 'mint.json']);
  const assets = files.filter(
    (file) => !pageSet.has(file) && !settingsFiles.has(file) && !specSet.has(file) && !SNIPPET.test(file),
  );
  const assetSet = new Set(assets);

  for (const file of pages) {
    const source = path.join(root, file);
    const text = readFileSync(source, 'utf8');
    anchors.set(file, anchorMap(text));
    const lines = text.split(/\r?\n/);
    // The front matter is not page content: its `#` lines are YAML comments, not headings.
    const front = readFrontMatter(text);
    const keepsFrontMatter = Boolean(front && (front.error !== undefined || !isMapping(front.value)));
    const heading = firstHeading(lines, front ? front.end + 1 : 0);
    const navTitle = navTitles.get(file);
    const existing = frontMatterTitle(text);
    const title = existing ?? (heading?.text || undefined) ?? navTitle;
    if (navTitle && existing && navTitle !== existing)
      note(
        report.warnings,
        file,
        `The navigation calls this page "${navTitle}", but its front matter says "${existing}". The front matter title was used.`,
      );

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
          file,
          `The page's heading "${heading.text}" was dropped: the title is "${title}".`,
        );
    }

    const read = (relative: string): string | null => {
      const realRoot = realpathSync(root);
      for (const base of [root, path.dirname(source)]) {
        const candidate = path.resolve(base, relative);
        if (!inside(root, candidate) || !existsSync(candidate)) continue;
        try {
          if (!statSync(candidate).isFile()) continue;
          if (!inside(realRoot, realpathSync(candidate))) continue;
          return readFileSync(candidate, 'utf8');
        } catch {
          // A broken symlink or unreadable file is treated as missing.
        }
      }
      return null;
    };
    if (/<ParamField\b/.test(body))
      note(
        report.warnings,
        file,
        'ParamField is kept, but the OpenAPI reference it belongs to was only copied as a spec file. Check this page.',
      );

    const context: ConvertContext = { file, report, read };
    const modulesGone = dropModuleLines(body.split('\n'), context).join('\n');
    const codeGone = dropCodeAttributes(modulesGone, context);
    let converted = normaliseProps(convertBody(codeGone.split('\n'), context).join('\n'));
    // The front matter is cleaned before the page is checked as MDX, because a key this
    // project does not know is an error to the parser.
    converted = setFrontMatter(converted, title ? { title } : {}, {
      dropped: (key) =>
        note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
      warn: (message) => note(report.warnings, file, message),
    });
    let name = file;
    if (file.toLowerCase().endsWith('.mdx') || hasComponents(converted)) {
      const mdx = toMdx(converted);
      const parsed = parsePage(mdx, { file, format: 'mdx' });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        // Unusual JSX or HTML that was not translated: keep it as Markdown rather than
        // write a page the build will refuse.
        note(
          report.warnings,
          file,
          'The page could not be read as MDX, so it was saved as Markdown; its components may not render.',
        );
        name = file.replace(/\.mdx$/i, '.md');
      } else {
        converted = mdx;
        name = file.replace(/\.(md|markdown)$/i, '.mdx');
      }
    }

    convertedPages.push({ file, name, text: converted });
  }

  const fixer: LinkFixer = {
    pages: pageSet,
    files: assetSet,
    // routeOf knows .md pages only; a Mintlify page is often .mdx, served the same way.
    route: (file) => routeOf(file.replace(/\.mdx$/i, '.md')),
    missing: (from, target) =>
      note(report.warnings, from, `The link "${target}" points at a page or file that was not imported.`),
    renamed: (from, target, before, after) =>
      note(
        report.warnings,
        from,
        `The anchor "#${before}" became "#${after}"${target === from ? '' : ` on ${routeOf(target)}`}: the heading id changed in the move.`,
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

  // A link written as `page.mdx` is served at the page's address, which has no extension.
  const withoutMdxExtension = (text: string): string =>
    outsideFences(text, (line) =>
      line
        .replace(/(\]\()([^)\s]+?)\.mdx(?=[)#?\s]|$)/g, '$1$2')
        .replace(/((?:href|src)=(["']))([^"']+?)\.mdx(?=\2)/g, '$1$3'),
    );

  // ---- redirects (resolved before writing pages so internal links to moved pages stay working)
  const redirects: string[] = [];
  const segmentOf = (name: string): string =>
    name
      .replace(/^\d+[-_.](?=.)/, '')
      .replace(/\s+/g, '-')
      .replace(/[?#%]/g, '')
      .toLowerCase();
  // A page address as the engine writes routes: lowercased, ordering prefixes dropped, no trailing slash.
  const addressOf = (file: string): string => {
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
  for (const page of convertedPages) {
    const oldRoute = routeOf(page.file.replace(/\.mdx$/i, '.md')).replace(/\/$/, '') || '/';
    const newRoute = addressOf(page.file);
    if (oldRoute !== newRoute) pushRedirect(oldRoute, newRoute);
  }
  const redirectAddress = (value: string, target: boolean): string => {
    if (EXTERNAL.test(value)) return value;
    const cut = /^([^#?]*)(.*)$/.exec(value)!;
    let address = cut[1]!;
    const suffix = cut[2]!;
    const clean = address.replace(/^\.?\//, '').replace(/\/$/, '');
    // A destination may name the page with its file extension ("/guide/start.md"), which
    // is the page's address only after the extension is dropped.
    const file = target ? (resolvePage(clean) ?? resolvePage(clean.replace(PAGE, ''))) : undefined;
    if (file) address = addressOf(file);
    else address = clean ? `/${clean}` : '/';
    return `${address}${suffix}`;
  };
  // A settings file may keep its redirects in another file, as { "$ref": "./redirects.json" }.
  let redirectsSetting: unknown = settings.redirects;
  for (
    let hops = 0;
    hops < 5 && isMapping(redirectsSetting) && typeof redirectsSetting.$ref === 'string';
    hops += 1
  ) {
    const reference = redirectsSetting.$ref;
    const target = path.resolve(root, reference);
    if (!inside(root, target) || (existsSync(target) && !insideReal(root, target))) {
      note(
        report.warnings,
        configName,
        `The redirects file "${reference}" is outside the project, so no redirects were written.`,
      );
      redirectsSetting = undefined;
      break;
    }
    try {
      redirectsSetting = JSON.parse(readFileSync(target, 'utf8'));
    } catch {
      note(
        report.warnings,
        configName,
        `The redirects file "${reference}" could not be read, so no redirects were written.`,
      );
      redirectsSetting = undefined;
    }
  }
  const redirectPairs: { from: unknown; to: unknown }[] = [];
  if (Array.isArray(redirectsSetting)) {
    for (const entry of redirectsSetting) {
      if (Array.isArray(entry)) redirectPairs.push({ from: entry[0], to: entry[1] });
      else if (isMapping(entry))
        redirectPairs.push({
          from: entry.source ?? entry.from ?? entry.old,
          to: entry.destination ?? entry.to ?? entry.new,
        });
    }
  } else if (isMapping(redirectsSetting)) {
    for (const [from, to] of Object.entries(redirectsSetting)) redirectPairs.push({ from, to });
  }
  const rawRedirects = new Map<string, string>();
  const knownRoutes = new Set(convertedPages.map((page) => addressOf(page.file)));
  for (const { from: rawFrom, to: rawTo } of redirectPairs) {
    if (typeof rawFrom !== 'string' || typeof rawTo !== 'string') {
      note(report.warnings, configName, 'A redirect without both a source and a target was not written.');
      continue;
    }
    let from = rawFrom;
    let to = rawTo;
    // Mintlify writes a moving section as "/agent/workflows/:page" → "/automations/:page";
    // this project writes the same move as a trailing "*" on both sides.
    const placeholder = /\/:([\w-]+)$/;
    const fromName = placeholder.exec(from)?.[1];
    const toName = placeholder.exec(to)?.[1];
    if (fromName || toName) {
      if (fromName && fromName === toName) {
        from = from.replace(placeholder, '/*');
        to = to.replace(placeholder, '/*');
      } else {
        note(
          report.warnings,
          configName,
          `The redirect "${from}" to "${to}" uses a placeholder this project cannot write, so it was left out.`,
        );
        continue;
      }
    }
    rawRedirects.set(redirectAddress(from, false), redirectAddress(to, true));
  }
  const resolvedRedirects = new Map<string, string>();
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
    if (!EXTERNAL.test(to) && !base.endsWith('*') && !knownRoutes.has(base)) {
      note(
        report.warnings,
        configName,
        `The redirect from "${from}" to "${to}" was skipped: there is no page at "${base}".`,
      );
      continue;
    }
    pushRedirect(from, to);
    if (!from.endsWith('/*') && !to.endsWith('/*')) resolvedRedirects.set(from, to);
  }

  // Rewrite internal links that still point to a redirect source so they land on the live page.
  const applyRedirects = (value: string): string => {
    if (!resolvedRedirects.size) return value;
    const mapTarget = (target: string): string => {
      if (EXTERNAL.test(target) || target.startsWith('#')) return target;
      const cut = /^([^#?]*)(.*)$/.exec(target)!;
      const key = cut[1]!.replace(/\/$/, '') || '/';
      if (knownRoutes.has(key)) return target;
      const dest = resolvedRedirects.get(key) ?? resolvedRedirects.get(key.toLowerCase());
      if (!dest) return target;
      return cut[2] && !/[#?]/.test(dest) ? `${dest}${cut[2]}` : dest;
    };
    return outsideFences(value, (line) =>
      line
        .replace(/(\]\()([^)\s]+)(?=[)\s])/g, (whole, prefix: string, target: string) => {
          const next = mapTarget(target);
          return next === target ? whole : `${prefix}${next}`;
        })
        .replace(
          /((?:href|src)=(["']))([^"']+)(?=\2)/g,
          (whole, prefix: string, _quote: string, target: string) => {
            const next = mapTarget(target);
            return next === target ? whole : `${prefix}${next}`;
          },
        ),
    );
  };

  for (const page of convertedPages) {
    const text = rewriteLinks(applyRedirects(withoutMdxExtension(page.text)), page.file, fixer, anchors);
    const output = path.posix.join('docs', page.name);
    if (!claim(output, page.file)) continue;
    write(path.join(outDocs, page.name), text);
    report.pages += 1;
    filesWritten.push(output);
  }

  if (navEntries.length) {
    const output = path.posix.join('docs', '_meta.json');
    if (claim(output, `${configName} (navigation)`)) {
      write(path.join(outDocs, '_meta.json'), `${JSON.stringify({ nav: navEntries }, null, 2)}\n`);
      filesWritten.push(output);
    }
  }

  for (const file of assets) {
    const output = path.posix.join('docs', file);
    if (!claim(output, file)) continue;
    write(path.join(outDocs, file), readFileSync(path.join(root, file)));
    report.assets += 1;
    filesWritten.push(output);
  }

  for (const spec of specSet) {
    write(path.join(out, 'openapi', spec), readFileSync(path.join(root, spec)));
    filesWritten.push(path.posix.join('openapi', spec));
  }
  if (specSet.size) report.converted['OpenAPI specs'] = specSet.size;

  // ---- settings
  const config: Record<string, unknown> = {
    name: typeof settings.name === 'string' && settings.name ? settings.name : 'Documentation',
  };
  if (typeof settings.description === 'string' && settings.description)
    config.description = settings.description;

  const BRAND_LABELS: Record<string, string> = {
    github: 'GitHub',
    gitlab: 'GitLab',
    youtube: 'YouTube',
    linkedin: 'LinkedIn',
    x: 'X',
    twitter: 'X',
  };
  const fallbackLabel = (entry: Record<string, unknown>, href: string): string => {
    const raw =
      (typeof entry.icon === 'string' && entry.icon.trim()) ||
      (typeof entry.type === 'string' && entry.type.trim()) ||
      '';
    if (!raw) return href;
    const lower = raw.toLowerCase();
    return (
      BRAND_LABELS[lower] ??
      lower
        .split(/[-_\s]+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
    );
  };
  const linkList = (value: unknown, labelKey: string, hrefKey: string): { label: string; href: string }[] => {
    if (!Array.isArray(value)) return [];
    const links: { label: string; href: string }[] = [];
    for (const entry of value) {
      if (!isMapping(entry)) continue;
      const href = entry[hrefKey];
      if (typeof href !== 'string') continue;
      const rawLabel = typeof entry[labelKey] === 'string' ? entry[labelKey].trim() : '';
      links.push({ label: rawLabel || fallbackLabel(entry, href), href });
    }
    return links;
  };
  const navLinks = [...navbarLinks];
  if (isMapping(settings.navbar)) navLinks.push(...linkList(settings.navbar.links, 'label', 'href'));
  navLinks.push(...linkList(settings.topbarLinks, 'name', 'url'));
  const nonEmptyLinks = navLinks
    .map((entry) => ({ label: entry.label.trim() || entry.href, href: entry.href }))
    .filter((entry) => entry.label && entry.href);
  let primary: { label: string; href: string } | undefined;
  if (isMapping(settings.navbar) && isMapping(settings.navbar.primary)) {
    const button = settings.navbar.primary;
    if (typeof button.href === 'string') {
      const rawLabel = typeof button.label === 'string' ? button.label.trim() : '';
      primary = { label: rawLabel || fallbackLabel(button, button.href), href: button.href };
    }
  }
  if (isMapping(settings.topbarCtaButton)) {
    const button = settings.topbarCtaButton;
    if (typeof button.url === 'string')
      primary = { label: typeof button.name === 'string' ? button.name : button.url, href: button.url };
  }
  const uniqueLinks = nonEmptyLinks.filter(
    (link, at) => nonEmptyLinks.findIndex((one) => one.href === link.href && one.label === link.label) === at,
  );
  if (uniqueLinks.length || primary) config.navbar = { links: uniqueLinks, ...(primary ? { primary } : {}) };

  const footerLinks: { label: string; href: string }[] = [];
  const socials = isMapping(settings.footer) ? settings.footer.socials : settings.footerSocials;
  if (isMapping(socials))
    for (const [name, url] of Object.entries(socials))
      if (typeof url === 'string')
        footerLinks.push({ label: name.charAt(0).toUpperCase() + name.slice(1), href: url });
  if (isMapping(settings.footer)) footerLinks.push(...linkList(settings.footer.links, 'label', 'href'));
  const footerText =
    isMapping(settings.footer) && typeof settings.footer.text === 'string' ? settings.footer.text : undefined;
  if (footerText || footerLinks.length)
    config.footer = { ...(footerText ? { text: footerText } : {}), links: footerLinks };

  const assetPath = (name: string): string | undefined => {
    if (EXTERNAL.test(name)) return name;
    const clean = name.replace(/^\.?\//, '');
    if (!assetSet.has(clean)) {
      note(report.warnings, configName, `The file "${name}" was not found, so it was not carried over.`);
      return undefined;
    }
    return `docs/${clean}`;
  };
  const logo = settings.logo;
  const light =
    typeof logo === 'string'
      ? logo
      : isMapping(logo) && typeof logo.light === 'string'
        ? logo.light
        : undefined;
  const dark = isMapping(logo) && typeof logo.dark === 'string' ? logo.dark : undefined;
  if (light) {
    const lightPath = assetPath(light);
    const darkPath = dark ? assetPath(dark) : undefined;
    if (lightPath) config.logo = { light: lightPath, ...(darkPath ? { dark: darkPath } : {}) };
  }
  const faviconSetting = settings.favicon;
  const favicon =
    typeof faviconSetting === 'string'
      ? faviconSetting
      : isMapping(faviconSetting) && typeof faviconSetting.light === 'string'
        ? faviconSetting.light
        : undefined;
  if (favicon) {
    const faviconPath = assetPath(favicon);
    if (faviconPath) config.favicon = faviconPath;
  }

  // The primary color is a theme setting, not a site setting: theme.json holds it.
  let brand: string | undefined;
  const primaryColour = isMapping(settings.colors) ? settings.colors.primary : undefined;
  if (typeof primaryColour === 'string') {
    const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(primaryColour.trim());
    if (hex) {
      const value = hex[1]!;
      brand = `#${value.length === 3 ? [...value].map((part) => part + part).join('') : value}`;
    } else {
      note(
        report.warnings,
        configName,
        `The primary color "${primaryColour}" is not a hex color, so it was not carried over.`,
      );
    }
  }
  if (brand) {
    write(path.join(out, 'theme.json'), `${JSON.stringify({ brand }, null, 2)}\n`);
    filesWritten.push('theme.json');
  }

  write(path.join(out, 'docs.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  filesWritten.push('docs.config.json');

  if (redirects.length) {
    write(path.join(out, 'redirects.txt'), `${redirects.join('\n')}\n`);
    filesWritten.push('redirects.txt');
    report.converted.redirects = redirects.length;
  }

  // ---- what was not translated
  for (const key of [
    'analytics',
    'integrations',
    'styling',
    'style',
    'banner',
    'announcement',
    'fonts',
    'background',
    'chatbot',
    'assistant',
    'feedback',
    'search',
  ])
    if (settings[key] !== undefined)
      note(
        report.skipped,
        configName,
        `The "${key}" settings have no equivalent here and were not carried over.`,
      );

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
