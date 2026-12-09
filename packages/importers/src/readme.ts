/**
 * Imports a ReadMe project, as `rdme` pulls it or a Git-synced repository holds it: converts
 * every page in `docs/`, translates ReadMe's block syntax (callouts, code, images, API
 * headers, parameter tables), copies the other files, turns `_order.yaml` into `_meta.json`
 * files, copies the OpenAPI specs from `reference/`, and writes a report of what could not be
 * translated.
 *
 * `readme.json` is read as data and NEVER executed. Unknown blocks are kept as their raw JSON
 * in a code block, so nothing is lost without saying so.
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
import { frontMatterSchema } from '@mdxnew/content-model';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { anchorMap, type LinkFixer, rewriteLinks, routeOf } from './links.ts';
import { closesFence, fenceOf } from './markdown.ts';
import type { ImportResult } from './mkdocs.ts';
import { inside } from './paths.ts';
import { type ImportReport, note, reportMarkdown } from './report.ts';

export interface ReadmeOptions {
  /** The ReadMe project: the folder with docs/ and optionally reference/ and readme.json. */
  root: string;
  /** Where the MDX.new project is written. Must be empty, or missing. */
  out: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
}

const PAGE = /\.(md|markdown)$/i;
/** An address that is already complete: a scheme (https:) or protocol-relative (//). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
/** A navigation file: `_order.yaml` at the root, or a per-folder `_order`. */
const ORDER = /^_order(?:\.(?:ya?ml|json))?$/i;
/** An OpenAPI spec, as reference/ holds them. */
const SPEC = /\.(ya?ml|json)$/i;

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

/** A plain mapping, as opposed to a list, a string, a number or nothing. */
function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(report: ImportReport, name: string): void {
  report.converted[name] = (report.converted[name] ?? 0) + 1;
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

// ---- ReadMe blocks --------------------------------------------------------------------------

interface ConvertContext {
  /** The page in the new project, for the report. */
  file: string;
  report: ImportReport;
}

/**
 * ReadMe callout types, mapped to the five GitHub callout kinds this project reads.
 * `default` is ReadMe's plain callout, and `success` is the green one.
 */
const CALLOUTS: Record<string, string> = {
  info: 'NOTE',
  warning: 'WARNING',
  danger: 'CAUTION',
  error: 'CAUTION',
  success: 'TIP',
  default: 'NOTE',
};

/**
 * A fence the code cannot close: one backtick longer than the longest run inside it.
 * Code that itself shows a code block would otherwise end its own fence early.
 */
function fenceFor(code: string): string {
  const longest = (code.match(/`+/g) ?? []).reduce((most, run) => Math.max(most, run.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

/** `[block:callout]` as a callout, its body converted in turn (it can hold code). */
function calloutBlock(payload: Record<string, unknown>, context: ConvertContext): string[] {
  count(context.report, 'callouts');
  const type = typeof payload.type === 'string' ? payload.type.toLowerCase() : 'default';
  const kind = CALLOUTS[type];
  if (!kind) note(context.report.warnings, context.file, `The callout type "${type}" became a note.`);
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body : '';
  const lines: string[] = [`> [!${kind ?? 'NOTE'}]`];
  if (title) lines.push(`> **${title}**`, '>');
  for (const line of convertBlocks(body.split(/\r?\n/), context)) lines.push(line ? `> ${line}` : '>');
  return [...lines, ''];
}

/** `[block:code]` as fenced code, one fence per entry, keeping each language and name. */
function codeBlock(payload: Record<string, unknown>, context: ConvertContext): string[] {
  const entries: unknown[] = Array.isArray(payload.codes) ? payload.codes : [payload];
  const lines: string[] = [];
  let written = 0;
  for (const entry of entries) {
    if (!isMapping(entry)) continue;
    const code = typeof entry.code === 'string' ? entry.code.replace(/\r?\n$/, '') : '';
    const language = typeof entry.language === 'string' ? entry.language.trim().toLowerCase() : '';
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    // Several codes are ReadMe's tab group; each is kept, named when it has a name.
    if (entries.length > 1 && name) lines.push(`**${name}**`, '');
    const fence = fenceFor(code);
    lines.push(`${fence}${language}`, ...code.split('\n'), fence, '');
    written += 1;
  }
  if (written) count(context.report, 'code blocks');
  else note(context.report.warnings, context.file, 'A code block held no code, so it was left out.');
  return lines;
}

/** `[block:image]` as Markdown images, each with its caption. */
function imageBlock(payload: Record<string, unknown>, context: ConvertContext): string[] {
  const images: unknown[] = Array.isArray(payload.images) ? payload.images : [];
  const lines: string[] = [];
  let written = 0;
  for (const entry of images) {
    if (!isMapping(entry)) continue;
    const pair: unknown[] = Array.isArray(entry.image) ? entry.image : [entry.image];
    const url = typeof pair[0] === 'string' ? pair[0].trim() : '';
    if (!url) continue;
    const alt = typeof pair[1] === 'string' ? pair[1].replace(/[[\]]/g, '') : '';
    lines.push(`![${alt}](${url})`);
    if (typeof entry.caption === 'string' && entry.caption.trim())
      lines.push('', `*${entry.caption.trim()}*`);
    lines.push('');
    written += 1;
  }
  if (written) count(context.report, 'images');
  else note(context.report.warnings, context.file, 'An image block held no image, so it was left out.');
  return lines;
}

/** `[block:api-header]` as a level-2 heading. */
function apiHeaderBlock(payload: Record<string, unknown>, context: ConvertContext): string[] {
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!title) return [];
  count(context.report, 'api headers');
  return [`## ${title}`, ''];
}

/**
 * `[block:parameters]` as a plain Markdown table. ReadMe's payload holds a header per column
 * ("h-0") and a cell per row and column ("0-1"); its styling does not survive.
 */
function parametersBlock(payload: Record<string, unknown>, context: ConvertContext): string[] {
  count(context.report, 'parameter tables');
  const data = isMapping(payload.data) ? payload.data : {};
  const headers = Object.keys(data).filter((key) => /^h-\d+$/.test(key)).length;
  const rowIndexes = Object.keys(data)
    .filter((key) => /^\d+-\d+$/.test(key))
    .map((key) => Number(key.split('-')[0]));
  const cols = typeof payload.cols === 'number' && payload.cols > 0 ? payload.cols : headers || 3;
  const rows =
    typeof payload.rows === 'number' && payload.rows >= 0
      ? payload.rows
      : rowIndexes.length
        ? Math.max(...rowIndexes) + 1
        : 0;
  const cell = (key: string): string =>
    String(data[key] ?? '')
      .trim()
      .replace(/\r?\n/g, '<br>')
      .replace(/\|/g, '\\|');
  const header = Array.from(
    { length: cols },
    (_, at) => cell(`h-${at}`) || ['Name', 'Type', 'Description'][at] || '',
  );
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...Array.from(
      { length: rows },
      (_, row) => `| ${Array.from({ length: cols }, (_, at) => cell(`${row}-${at}`)).join(' | ')} |`,
    ),
    '',
  ];
  note(
    context.report.warnings,
    context.file,
    "A parameters block became a plain table; ReadMe's parameter styling is gone.",
  );
  return lines;
}

/** `[block:embed]` as a plain link: the embedded content itself cannot be shown here. */
function embedBlock(payload: Record<string, unknown>, context: ConvertContext): string[] {
  const url = typeof payload.url === 'string' ? payload.url.trim() : '';
  if (!url) {
    note(context.report.skipped, context.file, 'An embed without an address was left out.');
    return [];
  }
  count(context.report, 'embeds');
  note(
    context.report.warnings,
    context.file,
    'An embed became a plain link; the embedded content itself is not shown.',
  );
  const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : url;
  return [`[${title.replace(/[[\]]/g, '')}](${url})`, ''];
}

/** A block this project has no equivalent for: its JSON is kept, so nothing is lost. */
function unknownBlock(name: string, payload: unknown, context: ConvertContext): string[] {
  note(
    context.report.warnings,
    context.file,
    `The ReadMe block "${name}" has no equivalent here, so its JSON was kept in a code block.`,
  );
  const json = JSON.stringify(payload, null, 2) ?? 'null';
  return ['```json', ...json.split('\n'), '```', ''];
}

/** ReadMe's inline embed references, `@embed(…)` and `@embedUrl(…)`, as plain links. */
function convertInline(line: string, context: ConvertContext): string {
  return line.replace(/@(?:embedUrl|embed)\(\s*([^)\s]+)\s*\)/g, (_whole, url: string) => {
    count(context.report, 'embeds');
    note(
      context.report.warnings,
      context.file,
      'An @embed reference became a plain link; the embedded content itself is not shown.',
    );
    return `[${url}](${url})`;
  });
}

/**
 * Translates the ReadMe blocks of a page, in order. A block is `[block:name]` and its JSON
 * payload, closed by `[/block]`, on one line or several. Code blocks are left alone, and a
 * block whose payload is not JSON is kept as it was written.
 */
function convertBlocks(lines: string[], context: ConvertContext): string[] {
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

    const open = /^\s*\[block:([\w-]+)\]\s*(.*)$/.exec(line);
    if (!open) {
      out.push(convertInline(line, context));
      at += 1;
      continue;
    }

    const name = open[1]!;
    const rest = open[2]!;
    const raw = [line];
    let payloadText: string;
    let trailing = '';
    let next: number;
    const inlineEnd = rest.indexOf('[/block]');
    if (inlineEnd !== -1) {
      payloadText = rest.slice(0, inlineEnd);
      trailing = rest.slice(inlineEnd + '[/block]'.length);
      next = at + 1;
    } else {
      payloadText = rest;
      let end = at + 1;
      while (end < lines.length && !lines[end]!.includes('[/block]')) {
        payloadText += `\n${lines[end]!}`;
        raw.push(lines[end]!);
        end += 1;
      }
      if (end >= lines.length) {
        note(
          context.report.warnings,
          context.file,
          `The ReadMe block "${name}" is never closed, so it was kept as text.`,
        );
        out.push(line);
        at += 1;
        continue;
      }
      const closing = lines[end]!;
      const closeAt = closing.indexOf('[/block]');
      payloadText += `\n${closing.slice(0, closeAt)}`;
      trailing = closing.slice(closeAt + '[/block]'.length);
      raw.push(closing);
      next = end + 1;
    }

    let payload: unknown;
    let parsed = true;
    try {
      payload = payloadText.trim() === '' ? {} : JSON.parse(payloadText);
    } catch {
      parsed = false;
      payload = undefined;
    }
    if (!parsed) {
      note(
        context.report.warnings,
        context.file,
        `The ReadMe block "${name}" could not be read (its payload is not JSON), so it was kept as text.`,
      );
      out.push(...raw);
    } else if (!isMapping(payload)) {
      out.push(...unknownBlock(name, payload, context));
    } else {
      switch (name) {
        case 'callout':
          out.push(...calloutBlock(payload, context));
          break;
        case 'code':
          out.push(...codeBlock(payload, context));
          break;
        case 'image':
          out.push(...imageBlock(payload, context));
          break;
        case 'api-header':
          out.push(...apiHeaderBlock(payload, context));
          break;
        case 'parameters':
          out.push(...parametersBlock(payload, context));
          break;
        case 'embed':
          out.push(...embedBlock(payload, context));
          break;
        default:
          out.push(...unknownBlock(name, payload, context));
      }
    }

    if (trailing.trim()) out.push(convertInline(trailing, context));
    at = next;
  }
  return out;
}

// ---- the import -------------------------------------------------------------------------

/** Tolerant reading of `readme.json`: the keys ReadMe projects are seen to use. */
interface ProjectSettings {
  name?: string;
  description?: string;
  logo?: string;
  favicon?: string;
  colour?: string;
  links: { label: string; href: string }[];
}

/** The first value that is a non-empty string. */
function firstString(values: unknown[]): string | undefined {
  for (const value of values) if (typeof value === 'string' && value.trim()) return value.trim();
  return undefined;
}

/** A list of links, each as an address with a label. */
function linkList(value: unknown): { label: string; href: string }[] {
  if (!Array.isArray(value)) return [];
  const links: { label: string; href: string }[] = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      links.push({ label: entry, href: entry });
      continue;
    }
    if (!isMapping(entry)) continue;
    const href = firstString([entry.href, entry.url, entry.link]);
    if (!href) continue;
    links.push({ label: firstString([entry.label, entry.name, entry.title]) ?? href, href });
  }
  return links;
}

/**
 * Reads `readme.json` (or `.readme.json`) as data. It is JSON, so it is parsed and never
 * run; one that cannot be read is reported and the import goes on without it.
 */
function readProjectSettings(
  root: string,
  report: ImportReport,
): { settings: ProjectSettings; file: string } {
  const settings: ProjectSettings = { links: [] };
  const file = ['readme.json', '.readme.json']
    .map((name) => path.join(root, name))
    .find((candidate) => existsSync(candidate));
  if (!file) return { settings, file: 'readme.json' };
  const name = path.basename(file);
  let value: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!isMapping(parsed)) throw new Error('the top level is not an object');
    value = parsed;
  } catch (error) {
    note(
      report.warnings,
      name,
      `The file could not be read as JSON (${error instanceof Error ? error.message : String(error)}), so its settings were not used.`,
    );
    return { settings, file: name };
  }
  settings.name = firstString([value.name, value.title, value.project]);
  settings.description = firstString([value.description, value.tagline, value.summary]);
  settings.logo = firstString([
    value.logo,
    isMapping(value.logo) ? value.logo.light : undefined,
    value.logoUrl,
  ]);
  settings.favicon = firstString([value.favicon]);
  const colors = isMapping(value.colors) ? value.colors : {};
  settings.colour = firstString([colors.primary, colors.brand, value.color, value.brand]);
  settings.links = [
    ...linkList(value.links),
    ...linkList(isMapping(value.navbar) ? value.navbar.links : undefined),
    ...linkList(value.headerLinks),
  ];
  return { settings, file: name };
}

/** What one folder's _meta.json will say. */
interface FolderMeta {
  title?: string;
  order: string[];
}

export function importReadme(options: ReadmeOptions): ImportResult {
  const root = path.resolve(options.root);
  const out = path.resolve(options.out);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const docsDir = path.join(root, 'docs');
  if (!existsSync(docsDir) || !statSync(docsDir).isDirectory())
    throw new Error(`There is no documentation folder at ${docsDir}. ReadMe keeps its pages in docs/.`);

  const report: ImportReport = {
    tool: 'ReadMe',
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

  const { settings, file: settingsName } = readProjectSettings(root, report);

  // ---- the files
  const files = walk(docsDir, out, report);
  const pages = files.filter((file) => PAGE.test(file));
  const pageSet = new Set(pages);
  const orderFiles = files.filter((file) => ORDER.test(path.posix.basename(file)));
  const orderSet = new Set(orderFiles);
  const assets = files.filter((file) => !pageSet.has(file) && !orderSet.has(file));
  const assetSet = new Set(assets);

  // ---- OpenAPI specs, which are copied but not rendered
  const specs = new Map<string, string>(); // name in openapi/ -> file on disk
  const referenceDir = path.join(root, 'reference');
  if (existsSync(referenceDir) && statSync(referenceDir).isDirectory()) {
    for (const file of walk(referenceDir, out, report)) {
      if (SPEC.test(file)) specs.set(file, path.join(referenceDir, file));
      else
        note(
          report.skipped,
          `reference/${file}`,
          'Only the OpenAPI specs in reference/ were imported; this file was not.',
        );
    }
  } else {
    for (const name of ['openapi.yaml', 'openapi.yml', 'openapi.json']) {
      const file = path.join(root, name);
      if (existsSync(file) && statSync(file).isFile()) specs.set(name, file);
    }
  }

  // ---- navigation from _order files, before the pages, because a section title is a folder's title
  const folders = new Map<string, FolderMeta>();
  const folder = (key: string): FolderMeta => {
    let meta = folders.get(key);
    if (!meta) {
      meta = { order: [] };
      folders.set(key, meta);
    }
    return meta;
  };

  const addPage = (file: string) => {
    const segments = file.split('/');
    if (/^index\.(md|markdown)$/i.test(segments.at(-1)!)) segments.pop();
    else segments[segments.length - 1] = segments.at(-1)!.replace(PAGE, '');
    for (let at = 0; at < segments.length; at++) {
      const meta = folder(segments.slice(0, at).join('/'));
      const name = segments[at]!;
      if (!meta.order.includes(name)) meta.order.push(name);
    }
  };

  /** The page an _order entry names, read from the folder the order file is in. */
  const resolvePage = (from: string, entry: string): string | undefined => {
    const clean = entry
      .trim()
      .replace(/^\.?\//, '')
      .replace(/[?#].*$/, '')
      .replace(/\/$/, '');
    if (!clean) return undefined;
    const base = path.posix.dirname(from);
    const joined = path.posix.normalize(path.posix.join(base === '.' ? '' : base, clean));
    if (joined.startsWith('..')) return undefined;
    for (const candidate of [
      joined,
      `${joined}.md`,
      `${joined}.markdown`,
      `${joined}/index.md`,
      `${joined}/index.markdown`,
    ])
      if (pageSet.has(candidate)) return candidate;
    // ReadMe writes a slug, which can differ from the file name by hyphens or underscores.
    const wanted = path.posix.basename(joined).replace(/-/g, '_');
    for (const page of pageSet)
      if (
        path.posix.dirname(page) === path.posix.dirname(joined) &&
        path.posix.basename(page).replace(PAGE, '').replace(/-/g, '_') === wanted
      )
        return page;
    return undefined;
  };

  const pagesBelow = (item: unknown, from: string): string[] => {
    if (typeof item === 'string') {
      const page = resolvePage(from, item);
      return page ? [page] : [];
    }
    if (Array.isArray(item)) return item.flatMap((one) => pagesBelow(one, from));
    if (isMapping(item)) return Object.values(item).flatMap((one) => pagesBelow(one, from));
    return [];
  };

  /** Gives a section's title to the one folder its pages live in, when there is one. */
  const nameFolder = (title: string, below: string[], from: string): void => {
    const parents = new Set(below.map((page) => path.posix.dirname(page)));
    const owner = parents.size === 1 ? [...parents][0]! : null;
    if (owner === null) {
      if (below.length)
        note(
          report.warnings,
          from,
          `The section "${title}" groups pages from several folders, so it cannot be kept as a group. Its pages keep their order inside their own folders.`,
        );
      return;
    }
    // The root folder has no sidebar entry to name, so a section there is only a grouping.
    if (owner === '') return;
    const meta = folder(owner);
    if (!meta.title) meta.title = title;
    else if (meta.title !== title)
      note(
        report.warnings,
        `${owner}/_meta.json`,
        `The section "${title}" was not kept: the folder is already called "${meta.title}".`,
      );
  };

  const walkOrder = (item: unknown, from: string, section?: string): void => {
    if (typeof item === 'string') {
      const page = resolvePage(from, item);
      if (!page) {
        note(report.warnings, from, `The order file lists "${item}", but there is no such page.`);
        return;
      }
      addPage(page);
      return;
    }
    if (Array.isArray(item)) {
      if (section) nameFolder(section, pagesBelow(item, from), from);
      for (const one of item) walkOrder(one, from);
      return;
    }
    if (isMapping(item)) {
      for (const [title, value] of Object.entries(item)) {
        if (Array.isArray(value) || isMapping(value)) walkOrder(value, from, title);
        else if (typeof value === 'string') {
          const page = resolvePage(from, value);
          if (page) {
            addPage(page);
            nameFolder(title, [page], from);
          } else note(report.warnings, from, `The order file lists "${value}", but there is no such page.`);
        } else
          note(
            report.warnings,
            from,
            `The order entry "${title}" is not a page or a list, so it was ignored.`,
          );
      }
      return;
    }
    note(
      report.warnings,
      from,
      `The order entry ${JSON.stringify(item)} is not a page or a section, so it was ignored.`,
    );
  };

  for (const file of orderFiles) {
    const text = readFileSync(path.join(docsDir, file), 'utf8');
    let value: unknown;
    try {
      value = /\.json$/i.test(file) ? JSON.parse(text) : parseYaml(text);
    } catch (error) {
      note(
        report.warnings,
        file,
        `The order file could not be read (${error instanceof Error ? error.message : String(error)}), so its order was not used.`,
      );
      continue;
    }
    walkOrder(value, file);
  }

  // ---- pages, converted
  const convertedPages: { file: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();

  for (const file of pages) {
    const text = readFileSync(path.join(docsDir, file), 'utf8');
    anchors.set(file, anchorMap(text));
    const lines = text.split(/\r?\n/);
    // The front matter is not page content: its `#` lines are YAML comments, not headings.
    const front = readFrontMatter(text);
    const keepsFrontMatter = Boolean(front && (front.error !== undefined || !isMapping(front.value)));
    const heading = firstHeading(lines, front ? front.end + 1 : 0);
    const existing = frontMatterTitle(text);
    const title = existing ?? heading?.text;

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

    let converted = convertBlocks(body.split('\n'), { file, report }).join('\n');
    converted = setFrontMatter(converted, title ? { title } : {}, {
      dropped: (key) =>
        note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
      warn: (message) => note(report.warnings, file, message),
    });
    convertedPages.push({ file, text: converted });
  }

  const fixer: LinkFixer = {
    pages: pageSet,
    files: assetSet,
    route: routeOf,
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

  // Two sources can want the same output name. The first keeps the name; the second is
  // reported, never silently overwritten.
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
    const text = rewriteLinks(page.text, page.file, fixer, anchors);
    const output = path.posix.join('docs', page.file);
    if (!claim(output, page.file)) continue;
    write(path.join(outDocs, page.file), text);
    report.pages += 1;
    filesWritten.push(output);
  }

  for (const [key, meta] of folders) {
    if (!meta.title && !meta.order.length) continue;
    const data: Record<string, unknown> = {};
    if (key && meta.title) data.title = meta.title;
    if (meta.order.length) data.order = meta.order;
    const output = path.posix.join('docs', key, '_meta.json');
    if (!claim(output, '_order (navigation)')) continue;
    write(path.join(outDocs, key, '_meta.json'), `${JSON.stringify(data, null, 2)}\n`);
    filesWritten.push(output);
  }

  for (const file of assets) {
    const output = path.posix.join('docs', file);
    if (!claim(output, file)) continue;
    write(path.join(outDocs, file), readFileSync(path.join(docsDir, file)));
    report.assets += 1;
    filesWritten.push(output);
  }

  for (const [name, source] of specs) {
    const output = path.posix.join('openapi', name);
    write(path.join(out, 'openapi', name), readFileSync(source));
    filesWritten.push(output);
  }
  if (specs.size) report.converted['OpenAPI specs'] = specs.size;

  // ---- settings
  const config: Record<string, unknown> = { name: settings.name ?? 'Documentation' };
  if (settings.description) config.description = settings.description;
  const uniqueLinks = settings.links.filter(
    (link, at) =>
      settings.links.findIndex((one) => one.href === link.href && one.label === link.label) === at,
  );
  if (uniqueLinks.length) config.navbar = { links: uniqueLinks };

  const assetPath = (name: string): string | undefined => {
    if (EXTERNAL.test(name)) return name;
    const clean = name.replace(/^\.?\//, '');
    if (assetSet.has(clean)) return `docs/${clean}`;
    note(
      report.warnings,
      settingsName,
      `The file "${name}" was not found among the imported files, so it was not carried over.`,
    );
    return undefined;
  };
  const logo = settings.logo ? assetPath(settings.logo) : undefined;
  if (logo) config.logo = { light: logo };
  const favicon = settings.favicon ? assetPath(settings.favicon) : undefined;
  if (favicon) config.favicon = favicon;

  // A colour is a theme setting, not a site setting: theme.json holds it.
  let brand: string | undefined;
  if (settings.colour) {
    const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(settings.colour);
    if (hex) {
      const value = hex[1]!;
      brand = `#${value.length === 3 ? [...value].map((part) => part + part).join('') : value}`;
    } else {
      note(
        report.warnings,
        settingsName,
        `The primary colour "${settings.colour}" is not a hex colour, so it was not carried over.`,
      );
    }
  }
  if (brand) {
    write(path.join(out, 'theme.json'), `${JSON.stringify({ brand }, null, 2)}\n`);
    filesWritten.push('theme.json');
  }

  write(path.join(out, 'docs.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  filesWritten.push('docs.config.json');

  // ---- what was not translated
  if (existsSync(referenceDir) && !specs.size)
    note(
      report.skipped,
      'reference/',
      'No OpenAPI specs were found in reference/, so nothing from it was imported.',
    );

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
