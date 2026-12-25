/**
 * Imports a GitBook space: reads `.gitbook.yaml` (or a bare folder with `README.md` and
 * `SUMMARY.md`), converts every page, copies the other files, turns the summary into
 * `_meta.json` files, and writes a report of what could not be translated.
 *
 * GitBook pages are Markdown with template blocks (`{% hint %}`, `{% tabs %}`, `{% code %}`,
 * `{% include %}`, and so on). This turns the common ones into the MDX.new way and keeps
 * the content of the rest, so nothing is lost without saying so.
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

export interface GitbookOptions {
  /** The GitBook space: the folder with `.gitbook.yaml`, or with README.md and SUMMARY.md. */
  root: string;
  /** Where the MDX.new project is written. Must be empty, or missing. */
  out: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
  /** Optional enclosing repository root, used to detect HonKit's `book.js`/`book.json`. */
  repoRoot?: string;
}

const PAGE = /\.(md|markdown)$/i;
/** An address that is already complete: a scheme (https:) or protocol-relative (//). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
/** Snippets are included into pages, so they are neither pages nor assets of their own. */
const INCLUDE = /^(?:\.gitbook\/)?includes\//i;

/**
 * Every file under `folder`, as paths relative to it with forward slashes. `.git` and
 * `node_modules` are repository housekeeping, not documentation, so they are skipped; so
 * is the folder being written into. Hidden entries are kept, because `.gitbook/assets`
 * lives in one. A symlink is followed to what it points at, and a broken one is reported.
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

/** A plain YAML mapping, as opposed to a list, a string, a number or nothing. */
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

/** The first plain paragraph of a page, for a description that was written, not invented. */
function firstParagraph(text: string): string | undefined {
  const front = readFrontMatter(text);
  const lines = text.split(/\r?\n/).slice(front ? front.end + 1 : 0);
  const collected: string[] = [];
  let started = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (started) break;
      continue;
    }
    // A heading, a template, HTML, a list, a quote, a table or a fence is not a paragraph.
    if (/^(?:#{1,6}\s|\{%|<!--|<|!?\[|\*|-|\+|>|\||`{3,}|~{3,}|\d+\.\s)/.test(trimmed)) {
      if (started) break;
      continue;
    }
    started = true;
    collected.push(trimmed);
  }
  return collected.join(' ').trim() || undefined;
}

// ---- template blocks --------------------------------------------------------------------

interface ConvertContext {
  /** The page in the new project, for the report. */
  file: string;
  report: ImportReport;
  /** Reads an included file. Returns null when it is missing. */
  read: (relative: string) => string | null;
  /** False turns tab groups into labeled sections instead (a page that cannot be MDX). */
  tabs?: boolean;
  /** True inside a tab group, where a tab is a tab. */
  inTabs?: boolean;
  /** How deeply includes include one another, to stop a loop. */
  depth?: number;
}

/** GitBook hint styles, mapped to the five GitHub callout kinds this project reads. */
const HINTS: Record<string, string> = {
  info: 'NOTE',
  warning: 'WARNING',
  danger: 'CAUTION',
  success: 'TIP',
};

/** Blocks that are one line, with no closing tag. */
const SINGLE = new Set(['embed', 'file', 'include']);

const TEMPLATE = /^\s*\{%\s*([a-zA-Z][\w-]*)\s*((?:(?!%\}).)*?)\s*%\}\s*$/;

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
function findClose(lines: string[], start: number, name: string): number {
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
    const template = TEMPLATE.exec(line);
    if (!template) continue;
    if (template[1] === name) depth += 1;
    else if (template[1] === `end${name}`) {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  return -1;
}

/** The first quoted text of an attribute string, for `{% include "/includes/x.md" %}`. */
function firstQuoted(attrs: string): string | undefined {
  return /"([^"]*)"/.exec(attrs)?.[1] ?? /'([^']*)'/.exec(attrs)?.[1];
}

/** Translates one template block into the lines that replace it. */
function render(name: string, attrs: string, body: string[], context: ConvertContext): string[] {
  const { report, file } = context;

  switch (name) {
    case 'hint': {
      const style = (attribute(attrs, 'style') ?? 'info').toLowerCase();
      const kind = HINTS[style];
      if (!kind) note(report.warnings, file, `The hint style "${style}" became a note.`);
      count(report, 'hints');
      const lines = [`> [!${kind ?? 'NOTE'}]`];
      for (const line of convertLines(body, context)) lines.push(line ? `> ${line}` : '>');
      return lines;
    }
    case 'tabs': {
      count(report, 'tab groups');
      const inner = convertLines(body, { ...context, inTabs: true });
      // A page that cannot be MDX keeps the tab bodies as labeled sections.
      if (context.tabs === false) return inner;
      return ['<Tabs>', '', ...inner, '', '</Tabs>'];
    }
    case 'tab': {
      const title = attribute(attrs, 'title') ?? 'Tab';
      const inner = convertLines(body, context);
      if (context.tabs === false || !context.inTabs) {
        if (!context.inTabs) note(report.warnings, file, 'A tab outside a tab group became a section.');
        return [`**${title}**`, '', ...inner, ''];
      }
      return [`<Tab title="${escapeAttribute(title)}">`, '', ...inner, '', '</Tab>'];
    }
    case 'code': {
      count(report, 'code blocks');
      const title = attribute(attrs, 'title');
      if (!title) return body;
      const escaped = title.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const out = [...body];
      const openAt = out.findIndex((line) => fenceOf(line) !== null);
      if (openAt !== -1) {
        const line = out[openAt]!;
        const match = /^([ \t]*)(`{3,}|~{3,})(.*)$/.exec(line);
        if (match) {
          const rest = match[3]!.trim();
          const hasLang = rest && !/^[a-z-]+=/.test(rest);
          const info = hasLang ? `${rest} title="${escaped}"` : `text title="${escaped}" ${rest}`.trim();
          out[openAt] = `${match[1]}${match[2]}${info}`;
          return out;
        }
      }
      return [`**${title}**`, '', ...body];
    }
    case 'content-ref': {
      count(report, 'content references');
      const url = attribute(attrs, 'url');
      const inner = body.join('\n').trim();
      // The body usually already holds [Title](url); anything else is made into a link.
      if (/\[[^\]]*\]\([^)]+\)/.test(inner)) return body;
      if (inner && url) return [`[${inner}](${url})`];
      if (url) return [`[${url}](${url})`];
      return body;
    }
    case 'embed': {
      const url = attribute(attrs, 'url');
      if (!url) {
        note(report.warnings, file, 'An embed without a url was left out.');
        return [];
      }
      count(report, 'embeds');
      return [`[${url}](${url})`];
    }
    case 'file': {
      const src = attribute(attrs, 'src');
      if (!src) {
        note(report.warnings, file, 'A file block without a src was left out.');
        return [];
      }
      count(report, 'file attachments');
      const label = body.join(' ').trim() || path.posix.basename(src);
      return [`[${label}](${src})`];
    }
    case 'include': {
      const target =
        attribute(attrs, 'file') ??
        attribute(attrs, 'path') ??
        firstQuoted(attrs) ??
        attrs.trim().split(/\s+/)[0];
      if (!target) {
        note(report.warnings, file, 'An include without a file was left out.');
        return [];
      }
      const content = context.read(target);
      if (content === null) {
        note(report.skipped, file, `An include of "${target}" was left out: the file was not found.`);
        return [`<!-- missing include: ${target} -->`];
      }
      const depth = context.depth ?? 0;
      if (depth >= 10) {
        note(
          report.warnings,
          file,
          `The include "${target}" was not included: includes include one another too deeply (a loop?).`,
        );
        return [`<!-- include not included: ${target} -->`];
      }
      count(report, 'includes');
      return convertLines(content.replace(/\r?\n$/, '').split('\n'), { ...context, depth: depth + 1 });
    }
    case 'raw':
      return body;
    default:
      break;
  }

  note(
    report.skipped,
    file,
    `The GitBook block "{% ${name} %}" has no equivalent, so it was removed and its content kept.`,
  );
  return convertLines(body, context);
}

/**
 * Translates the template blocks of a page, line by line. A block on lines of its own is
 * paired with its closing tag (same-name blocks nest) and its body is converted in turn;
 * a one-line block is handled where it stands. Code blocks are left alone.
 */
function convertLines(lines: string[], context: ConvertContext): string[] {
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

    const template = TEMPLATE.exec(line);
    if (!template) {
      out.push(line.replace(/\{%\s*(?:end)?raw\s*%\}/g, ''));
      at += 1;
      continue;
    }
    const name = template[1]!;
    const attrs = template[2] ?? '';

    if (name.startsWith('end')) {
      note(
        context.report.warnings,
        context.file,
        `The closing tag "{% ${name} %}" had no opening tag, so it was removed.`,
      );
      at += 1;
      continue;
    }
    if (SINGLE.has(name)) {
      out.push(...render(name, attrs, [], context));
      at += 1;
      continue;
    }
    const close = findClose(lines, at + 1, name);
    if (close === -1) {
      note(
        context.report.warnings,
        context.file,
        `The GitBook block "{% ${name} %}" is never closed, so it was kept as text.`,
      );
      out.push(line);
      at += 1;
      continue;
    }
    out.push(...render(name, attrs, lines.slice(at + 1, close), context));
    at = close + 1;
  }
  return out;
}

/** True when a page now holds a component, so it has to be saved as `.mdx`. */
function needsMdx(text: string): boolean {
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
    if (/<(Tabs|Tab)\b/.test(line)) return true;
  }
  return false;
}

// ---- the import -------------------------------------------------------------------------

export function importGitbook(options: GitbookOptions): ImportResult {
  const root = path.resolve(options.root);
  const out = path.resolve(options.out);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const settingsFile = path.join(root, '.gitbook.yaml');
  let settings: Record<string, unknown> = {};
  if (existsSync(settingsFile)) {
    const parsed: unknown = parseYaml(readFileSync(settingsFile, 'utf8'));
    if (isMapping(parsed)) settings = parsed;
  }
  const contentRoot = path.resolve(root, typeof settings.root === 'string' ? settings.root : '.');
  if (!inside(root, contentRoot) || (existsSync(contentRoot) && !insideReal(root, contentRoot)))
    throw new Error(
      `The root path "${settings.root}" in .gitbook.yaml is outside the project, so it was not read.`,
    );
  if (!existsSync(contentRoot) || !statSync(contentRoot).isDirectory())
    throw new Error(`There is no documentation folder at ${contentRoot} (root in .gitbook.yaml).`);

  const structure = isMapping(settings.structure) ? settings.structure : {};
  const readmeName = typeof structure.readme === 'string' ? structure.readme : 'README.md';
  const summaryName = typeof structure.summary === 'string' ? structure.summary : 'SUMMARY.md';
  // The readme file name is the folder index convention, and `.gitbook.yaml` may rename it.
  const readmeBase = path.posix.basename(readmeName.split(path.sep).join('/'));
  const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const readmeFile = path.resolve(contentRoot, readmeName);
  const summaryFile = path.resolve(contentRoot, summaryName);
  const summaryRel = path.relative(contentRoot, summaryFile).split(path.sep).join('/');
  const hasReadme = insideReal(contentRoot, readmeFile) && statSync(readmeFile).isFile();
  const hasSummary = insideReal(contentRoot, summaryFile) && statSync(summaryFile).isFile();
  if (!existsSync(settingsFile) && !hasReadme && !hasSummary)
    throw new Error(`There is no .gitbook.yaml, README.md or SUMMARY.md in ${root}.`);

  const report: ImportReport = {
    tool: 'GitBook',
    source: root,
    target: out,
    pages: 0,
    assets: 0,
    converted: {},
    skipped: [],
    warnings: [],
  };
  const files = walk(contentRoot, out, report);
  // The summary is navigation, not a page, and the settings file is not an asset.
  const settingsFiles = new Set([summaryRel, '.gitbook.yaml']);
  const pages = files.filter((file) => PAGE.test(file) && !INCLUDE.test(file) && !settingsFiles.has(file));
  const pageSet = new Set(pages);
  const filesWritten: string[] = [];

  const resolvePage = (entry: string): string | undefined => {
    const clean = entry
      .replace(/^\.?\//, '')
      .replace(/[?#].*$/, '')
      .replace(/\/$/, '');
    for (const candidate of [
      clean,
      `${clean}.md`,
      `${clean}.markdown`,
      `${clean}/${readmeBase}`,
      `${clean}/index.md`,
      `${clean}/index.markdown`,
    ])
      if (pageSet.has(candidate)) return candidate;
    return undefined;
  };

  // ---- navigation, before the pages, because a summary entry can label a page without a heading
  const navTitles = new Map<string, string>();
  const navbarLinks: { label: string; href: string }[] = [];
  const navEntries: NavEntry[] = [];

  const indexOf = (file: string): string =>
    file.replace(
      new RegExp(`(^|/)${escapeRegex(readmeBase)}$`, 'i'),
      (_whole, slash: string) => `${slash}index${path.posix.extname(readmeBase)}`,
    );

  const cleanSummaryLabel = (label: string): string => label.replace(/<[^>]+>/g, '').trim();

  const registerSummaryPage = (entry: string, rawTitle: string): NavEntry | null => {
    const title = cleanSummaryLabel(rawTitle);
    if (EXTERNAL.test(entry)) {
      navbarLinks.push({ label: title || entry, href: entry });
      return null;
    }
    const file = resolvePage(entry);
    if (!file) {
      note(report.warnings, summaryRel, `The summary lists "${entry}", but there is no such page.`);
      return null;
    }
    if (title) {
      const before = navTitles.get(file);
      if (before !== undefined && before !== title)
        note(
          report.warnings,
          summaryRel,
          `The summary lists "${file}" more than once, as "${before}" and "${title}"; "${title}" was used.`,
        );
      navTitles.set(file, title);
    }
    const pageKey = indexOf(file).replace(PAGE, '');
    return title ? { title, page: pageKey } : pageKey;
  };

  if (hasSummary) {
    let sectionItems: NavEntry[] = navEntries;
    const stack: { indent: number; entry: { title: string; page?: string; items: NavEntry[] } }[] = [];
    for (const line of readFileSync(summaryFile, 'utf8').split(/\r?\n/)) {
      const heading = /^#{2,6}\s+(.+?)\s*$/.exec(line);
      if (heading) {
        const title = cleanSummaryLabel(heading[1]!);
        stack.length = 0;
        if (title) {
          const group: { title: string; items: NavEntry[] } = { title, items: [] };
          navEntries.push(group);
          sectionItems = group.items;
        } else sectionItems = navEntries;
        continue;
      }
      const item = /^([ \t]*)[*+-]\s+\[([^\]]*)\]\(([^)]+)\)/.exec(line);
      if (!item) continue;
      const indent = item[1]!.replace(/\t/g, '    ').length;
      const added = registerSummaryPage(item[3]!, item[2]!);
      if (!added) continue;
      while (stack.length && stack.at(-1)!.indent >= indent) stack.pop();
      const target = stack.length ? stack.at(-1)!.entry.items : sectionItems;
      const asEntry = typeof added === 'string' ? { title: added, page: added } : added;
      const node: { title: string; page?: string; items: NavEntry[] } = { ...asEntry, items: [] };
      target.push(node);
      stack.push({ indent, entry: node });
    }
    const prune = (list: NavEntry[]): NavEntry[] =>
      list.map((one) => {
        if (typeof one === 'string') return one;
        if (!one.items?.length) {
          const { items: _, ...leaf } = one;
          return leaf.page ? leaf : one;
        }
        return { ...one, items: prune(one.items) };
      });
    const pruned = prune(navEntries);
    navEntries.length = 0;
    navEntries.push(...pruned);
  } else
    note(
      report.warnings,
      summaryRel,
      'There is no summary file, so the pages keep their own order and no navigation titles are set.',
    );

  // ---- pages and other files
  const outDocs = path.join(out, 'docs');
  const assetPath = (file: string): string => file.replace(/^\.gitbook\//, 'gitbook/');
  const route = (file: string): string => routeOf(file.replace(/\.mdx$/i, '.md'));
  const convertedPages: { file: string; name: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();
  const assets = new Set(
    files.filter((file) => !pageSet.has(file) && !INCLUDE.test(file) && !settingsFiles.has(file)),
  );
  const mappedAssets = new Set([...assets].map(assetPath));
  // Pre-scan all pages outside fenced code blocks so math parsing is consistent regardless of page order.
  const hasDisplayMath = (raw: string): boolean => {
    let fence: string | null = null;
    for (const line of raw.split(/\r?\n/)) {
      const marker = fenceOf(line);
      if (fence) {
        if (closesFence(marker, fence)) fence = null;
        continue;
      }
      if (marker) {
        fence = marker;
        continue;
      }
      if (/\$\$[^$\n]+\$\$|^[ \t]*\$\$[ \t]*$/.test(line)) return true;
    }
    return false;
  };
  const pageTexts = new Map(pages.map((file) => [file, readFileSync(path.join(contentRoot, file), 'utf8')]));
  const usesMath = [...pageTexts.values()].some(hasDisplayMath);

  for (const file of pages) {
    const text = pageTexts.get(file)!;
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
        `The summary calls this page "${navTitle}", but its front matter says "${existing}". The front matter title was used.`,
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

    const read = (relativePath: string): string | null => {
      const clean = relativePath.replace(/^\.?\//, '');
      for (const base of [contentRoot, path.join(contentRoot, '.gitbook')]) {
        const candidate = path.resolve(base, clean);
        if (insideReal(contentRoot, candidate) && statSync(candidate).isFile())
          return readFileSync(candidate, 'utf8');
      }
      return null;
    };
    // The first pass may be thrown away when the page falls back to Markdown, so its
    // counts are kept aside: one tab group must not be reported as two.
    const counts = { ...report.converted };
    let converted = convertLines(body.split('\n'), { file, report, read }).join('\n');
    let name = indexOf(file);
    if (needsMdx(converted)) {
      const mdx = toMdx(converted, { math: usesMath });
      const parsed = parsePage(mdx, { file, format: 'mdx', math: usesMath });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        // The page is not valid MDX even after cleaning (unusual HTML, a stray <…>), so
        // keep it as Markdown and turn its tabs into labeled sections.
        report.converted = counts;
        converted = convertLines(body.split('\n'), { file, report, read, tabs: false }).join('\n');
        note(report.warnings, file, 'Tabs became labeled sections: the page would not parse as MDX.');
      } else {
        converted = mdx;
        name = name.replace(PAGE, '.mdx');
      }
    }
    converted = setFrontMatter(converted, title ? { title } : {}, {
      dropped: (key) =>
        note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
      warn: (message) => note(report.warnings, file, message),
    });
    anchors.set(name, anchorMap(text));

    convertedPages.push({ file, name, text: converted });
  }

  const fixer: LinkFixer = {
    pages: new Set(convertedPages.map((page) => page.name)),
    files: mappedAssets,
    route,
    missing: (from, target) =>
      note(report.warnings, from, `The link "${target}" points at a page or file that was not imported.`),
    renamed: (from, target, before, after) =>
      note(
        report.warnings,
        from,
        `The anchor "#${before}" became "#${after}"${target === from ? '' : ` on ${route(target)}`}: the heading id changed in the move.`,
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
  // file, or a README beside an index page). The first keeps the name; the second is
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

  // A link written as README.md is a link to the folder, which is now its index page.
  // Pointing it at the folder address ("guide/", "./") lets the link fixer find the page.
  const folderOf = (dir: string): string => dir || './';
  const readmeLink = new RegExp(`(\\]\\()([^)\\s]*?)${escapeRegex(readmeBase)}(?=[)#?\\s]|$)`, 'gi');
  const readmeAttr = new RegExp(`((?:href|src)=(["']))([^"']*?)${escapeRegex(readmeBase)}(?=\\2)`, 'gi');
  const normaliseLinks = (text: string): string =>
    outsideFences(text, (line) =>
      line
        .replace(readmeLink, (_whole, start: string, dir: string) => `${start}${folderOf(dir)}`)
        .replace(
          readmeAttr,
          (_whole, start: string, quote: string, dir: string) => `${start}${quote}${folderOf(dir)}`,
        )
        // `.gitbook/assets/…` is written from the space root, whatever the page's folder,
        // and copied without the leading dot so the engine serves it.
        .replace(/(\]\()(?:\.\.?\/)*\.gitbook\//g, '$1/gitbook/')
        .replace(/((?:href|src)=(["']))(?:\.\.?\/)*\.gitbook\//g, '$1/gitbook/'),
    );

  for (const page of convertedPages) {
    const text = rewriteLinks(normaliseLinks(page.text), page.name, fixer, anchors);
    const output = path.posix.join('docs', page.name);
    if (!claim(output, page.file)) continue;
    write(path.join(outDocs, page.name), text);
    report.pages += 1;
    filesWritten.push(output);
  }

  if (navEntries.length) {
    const output = path.posix.join('docs', '_meta.json');
    if (claim(output, `${summaryRel} (summary)`)) {
      write(path.join(outDocs, '_meta.json'), `${JSON.stringify({ nav: navEntries }, null, 2)}\n`);
      filesWritten.push(output);
    }
  }

  for (const file of assets) {
    const target = assetPath(file);
    const output = path.posix.join('docs', target);
    if (!claim(output, file)) continue;
    write(path.join(outDocs, target), readFileSync(path.join(contentRoot, file)));
    report.assets += 1;
    filesWritten.push(output);
  }

  // ---- settings
  const readme = hasReadme ? readFileSync(readmeFile, 'utf8') : '';
  const readmeFront = readme ? readFrontMatter(readme) : null;
  const readmeLines = readme.split(/\r?\n/);
  const readmeHeading = readme ? firstHeading(readmeLines, readmeFront ? readmeFront.end + 1 : 0) : null;
  const name =
    (typeof settings.title === 'string' && settings.title) ||
    frontMatterTitle(readme) ||
    readmeHeading?.text ||
    path.basename(contentRoot);
  const description =
    (readmeFront && isMapping(readmeFront.value) && typeof readmeFront.value.description === 'string'
      ? readmeFront.value.description
      : undefined) ?? (readme ? firstParagraph(readme) : undefined);
  const config: Record<string, unknown> = { name };
  if (description) config.description = description;
  if (navbarLinks.length) config.navbar = { links: navbarLinks };
  if (usesMath) config.math = true;

  write(path.join(out, 'docs.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  filesWritten.push('docs.config.json');

  // ---- redirects
  const redirects: string[] = [];
  const seenRedirects = new Set<string>();
  const pushRedirect = (from: string, to: string) => {
    if (from === to || seenRedirects.has(from)) return;
    seenRedirects.add(from);
    redirects.push(`${from} ${to}`);
  };
  const honkitRoots = [root, contentRoot, ...(options.repoRoot ? [path.resolve(options.repoRoot)] : [])];
  const hasBookConfig = honkitRoots.some(
    (dir) => existsSync(path.join(dir, 'book.json')) || existsSync(path.join(dir, 'book.js')),
  );
  if (hasBookConfig) {
    // HonKit and legacy GitBook publish each page as a .html file.
    for (const page of pages) {
      const target = route(indexOf(page)).replace(/\/$/, '') || '/';
      pushRedirect(`/${page.replace(PAGE, '')}.html`, target);
    }
  }
  const addressOf = (value: string, target: boolean): string => {
    if (EXTERNAL.test(value)) return value;
    const hashAt = value.indexOf('#');
    const address = hashAt === -1 ? value : value.slice(0, hashAt);
    const anchor = hashAt === -1 ? '' : value.slice(hashAt);
    const clean = address.replace(/^\.?\//, '').replace(/\/$/, '');
    const file = target ? resolvePage(clean) : undefined;
    const routeAddress = file ? route(indexOf(file)).replace(/\/$/, '') || '/' : clean ? `/${clean}` : '/';
    return `${routeAddress}${anchor}`;
  };
  const pairs: { from: unknown; to: unknown }[] = [];
  const redirectsSetting = settings.redirects;
  if (isMapping(redirectsSetting)) {
    for (const [from, to] of Object.entries(redirectsSetting)) pairs.push({ from, to });
  } else if (Array.isArray(redirectsSetting)) {
    for (const entry of redirectsSetting) {
      if (isMapping(entry))
        pairs.push({
          from: entry.from ?? entry.source ?? entry.old,
          to: entry.to ?? entry.destination ?? entry.new,
        });
      else if (Array.isArray(entry)) pairs.push({ from: entry[0], to: entry[1] });
    }
  }
  for (const { from, to } of pairs) {
    if (typeof from !== 'string' || typeof to !== 'string') {
      note(
        report.warnings,
        '.gitbook.yaml',
        'A redirect without both a source and a target was not written.',
      );
      continue;
    }
    pushRedirect(addressOf(from, false), addressOf(to, true));
  }
  if (redirects.length) {
    write(path.join(out, 'redirects.txt'), `${redirects.join('\n')}\n`);
    filesWritten.push('redirects.txt');
    report.converted.redirects = redirects.length;
  }

  // ---- what was not translated
  for (const key of ['integrations', 'styles', 'design', 'variables', 'themes', 'customization'])
    if (settings[key] !== undefined)
      note(
        report.skipped,
        '.gitbook.yaml',
        `The "${key}" settings have no equivalent here and were not carried over.`,
      );

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
