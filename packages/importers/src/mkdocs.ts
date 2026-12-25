/**
 * Imports a MkDocs or Material for MkDocs project: reads `mkdocs.yml`, converts every page,
 * copies the other files, turns the navigation into `_meta.json` files, and writes a report
 * of what could not be translated.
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
import { closesFence, fenceOf, needsMdx, toMdx } from './markdown.ts';
import { inside, insideReal } from './paths.ts';
import { convertPythonMarkdown, expandIncludes } from './python-markdown.ts';
import { type ImportReport, note, reportMarkdown } from './report.ts';

export interface MkdocsOptions {
  /** The MkDocs project: the folder with mkdocs.yml. */
  root: string;
  /** Optional wider folder (e.g. the git checkout) that includes like `../../docs_src/` may read from. */
  repoRoot?: string;
  /** Where the MDX.new project is written. Must be empty, or missing. */
  out: string;
  /** Write into a folder that already has files in it. */
  force?: boolean;
}

export interface ImportResult {
  report: ImportReport;
  /** Files written, relative to the target folder. */
  files: string[];
}

const PAGE = /\.(md|markdown)$/i;
/** An address that is already complete: a scheme (https:) or protocol-relative (//). */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Every file under `folder`, as paths relative to it with forward slashes. Hidden files are
 * included, as MkDocs copies them too, and a symlink is followed to what it points at,
 * but only while that stays inside the project: a link to the rest of the machine is
 * reported, not read. A broken link, or one that loops back, is reported or skipped.
 */
function walk(folder: string, report: ImportReport): string[] {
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
      const full = path.join(current, entry.name);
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

// ---- settings -------------------------------------------------------------------------

function mergeSettings(
  base: Record<string, unknown>,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const prev = out[key];
    out[key] = isMapping(prev) && isMapping(value) ? mergeSettings(prev, value) : value;
  }
  return out;
}

/** Reads mkdocs.yml without executing custom tags, resolving INHERIT inside `allowedRoot`. */
function readSettings(
  file: string,
  allowedRoot: string,
  seen = new Set<string>(),
): { data: Record<string, unknown>; rawText: string } {
  const resolved = path.resolve(file);
  if (seen.has(resolved)) return { data: {}, rawText: '' };
  seen.add(resolved);
  const rawText = readFileSync(resolved, 'utf8');
  const parsed = parseYaml(rawText, { logLevel: 'silent' });
  const data = isMapping(parsed) ? { ...parsed } : {};
  if (typeof data.INHERIT === 'string') {
    const parent = path.resolve(path.dirname(resolved), data.INHERIT);
    delete data.INHERIT;
    if (insideReal(allowedRoot, parent) && statSync(parent).isFile()) {
      const inherited = readSettings(parent, allowedRoot, seen);
      return {
        data: mergeSettings(inherited.data, data),
        rawText: `${inherited.rawText}\n${rawText}`,
      };
    }
  }
  return { data, rawText };
}

/** A plugin or extension list in either MkDocs spelling, as [name, options] pairs. */
function namedEntries(raw: unknown): [string, Record<string, unknown>][] {
  if (isMapping(raw)) return Object.entries(raw).map(([name, opts]) => [name, isMapping(opts) ? opts : {}]);
  if (!Array.isArray(raw)) return [];
  const out: [string, Record<string, unknown>][] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') out.push([entry, {}]);
    else if (isMapping(entry)) {
      const first = Object.entries(entry)[0];
      if (first) out.push([first[0], isMapping(first[1]) ? first[1] : {}]);
    }
  }
  return out;
}

/** Matches `packages/engine/src/files.ts` so nav keys and uppercase redirects line up. */
function segmentOf(name: string): string {
  return name
    .replace(/^\d+[-_.](?=.)/, '')
    .replace(/\s+/g, '-')
    .replace(/[?#%]/g, '')
    .toLowerCase();
}

function addressFromFile(file: string): string {
  const parts = file.replace(PAGE, '').split('/').filter(Boolean).map(segmentOf);
  const last = parts.at(-1);
  if (last === 'index' || last === 'readme') parts.pop();
  return parts.length ? `/${parts.join('/')}` : '/';
}

function cleanLabel(text: string): string {
  return text
    .replace(/[ \t]*\{:?[^{}]*\}[ \t]*$/, '')
    .replace(/:(?:material|fontawesome|octicons|simple|custom)-[a-z0-9-]+:/g, '')
    .trim();
}

function plainHeading(text: string): string {
  return cleanLabel(text)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]|(?<!\w)_|_(?!\w)|<[^>]+>/g, '')
    .trim();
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
    if (heading) return { text: plainHeading(heading[1]!), at };
  }
  return null;
}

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
 * and closes with `---` or `...` at column 0; the same two endings the rest of the
 * importer understands. A delimiter inside a code fence, or an indented one inside a
 * YAML block scalar, does not close it.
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
      return {
        end: at,
        value: undefined,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  return null;
}

/** A plain YAML mapping, as opposed to a list, a string, a number or nothing. */
function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
      // A known key with a value this project does not understand (Material's
      // `search: { exclude: … }` object beside our `search: true`) would stop it too.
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
    // Nothing to add and nothing to drop: the page keeps its front matter byte for byte,
    // comments and all.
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

/** Strips Python-Markdown's bare `Key: value` header lines when the `meta` extension is on. */
function readBareMeta(lines: string[]): { end: number; title?: string } | null {
  let at = 0;
  let key: string | null = null;
  let title: string | undefined;
  let sawAny = false;
  while (at < lines.length) {
    const line = lines[at]!;
    const pair = /^[ ]{0,3}([A-Za-z0-9_-]+):(?:[ \t]+(.*)|[ \t]*)$/.exec(line);
    const more = /^[ ]{4,}(.+)/.exec(line);
    if (pair) {
      key = pair[1]!.toLowerCase();
      const value = (pair[2] ?? '').trim();
      if (key === 'title' && value) title = value;
      sawAny = true;
    } else if (more && key) {
      if (key === 'title') title = title ? `${title} ${more[1]!.trim()}` : more[1]!.trim();
    } else break;
    at += 1;
  }
  if (!sawAny) return null;
  if (at < lines.length && lines[at]!.trim() !== '') return null;
  return { end: at, title };
}

// ---- the import -------------------------------------------------------------------------

export function importMkdocs(options: MkdocsOptions): ImportResult {
  const root = path.resolve(options.root);
  const allowedRoot = options.repoRoot ? path.resolve(options.repoRoot) : root;
  const out = path.resolve(options.out);
  const configFile = ['mkdocs.yml', 'mkdocs.yaml']
    .map((name) => path.join(root, name))
    .find((file) => existsSync(file));
  if (!configFile) throw new Error(`There is no mkdocs.yml in ${root}.`);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const { data: settings, rawText: rawConfigText } = readSettings(configFile, allowedRoot);
  const unicodeSlugs = /slugify:\s*!!python\/name:[^\n]*(?:uslugify|unicode)/.test(rawConfigText);
  const docsDir = path.resolve(root, typeof settings.docs_dir === 'string' ? settings.docs_dir : 'docs');
  if (!inside(allowedRoot, docsDir) || (existsSync(docsDir) && !insideReal(allowedRoot, docsDir)))
    throw new Error(`The docs_dir "${docsDir}" is outside the project, so it was not read.`);
  if (!existsSync(docsDir) || !statSync(docsDir).isDirectory())
    throw new Error(`There is no documentation folder at ${docsDir} (docs_dir).`);

  const report: ImportReport = {
    tool: 'MkDocs',
    source: root,
    target: out,
    pages: 0,
    assets: 0,
    converted: {},
    skipped: [],
    warnings: [],
  };
  const files = walk(docsDir, report);
  const pages = files.filter((file) => PAGE.test(file));
  const pageSet = new Set(pages);
  const filesWritten: string[] = [];

  // ---- extensions and plugins
  const pluginEntries = namedEntries(settings.plugins);
  const pluginMap = new Map(pluginEntries);
  const extensionEntries = namedEntries(settings.markdown_extensions);
  const extensions = new Set<string>();
  const snippetBases: string[] = [];
  let dedentSubsections = false;
  const EXTRA = ['abbr', 'attr_list', 'def_list', 'fenced_code', 'footnotes', 'md_in_html', 'tables'];
  for (const [rawName, opts] of extensionEntries) {
    const name = rawName.replace(/^markdown\.extensions\./, '');
    extensions.add(name);
    if (name === 'extra') for (const sub of EXTRA) extensions.add(sub);
    else if (name === 'pymdownx.extra') {
      for (const sub of EXTRA) extensions.add(sub);
      extensions.add('pymdownx.superfences');
      extensions.add('pymdownx.betterem');
    } else if (name === 'pymdownx.snippets') {
      if (opts.dedent_subsections === true) dedentSubsections = true;
      const rawBase = opts.base_path;
      const bases = typeof rawBase === 'string' ? [rawBase] : Array.isArray(rawBase) ? rawBase : [];
      for (const base of bases) {
        if (typeof base !== 'string') continue;
        const resolved = path.resolve(root, base);
        if (inside(allowedRoot, resolved)) snippetBases.push(resolved);
      }
    }
  }
  const math = extensions.has('pymdownx.arithmatex');
  const hasMeta = extensions.has('meta');
  const theme = isMapping(settings.theme) ? settings.theme : {};
  const annotateAll = Array.isArray(theme.features) && theme.features.includes('content.code.annotate');
  const literate = pluginMap.get('literate-nav');
  const realAllowedRoot = realpathSync(allowedRoot);

  // ---- navigation, before the pages, because a nav entry can name a page that has no heading
  const navTitles = new Map<string, string>();
  const navbarLinks: { label: string; href: string }[] = [];
  const listedInNav = new Set<string>();

  const toPageKey = (clean: string): string => clean.replace(PAGE, '');

  const recordNavPage = (file: string, title?: string): NavEntry | null => {
    const clean = path.posix.normalize(file.replace(/^\.?\//, ''));
    if (!pageSet.has(clean)) {
      note(report.warnings, 'mkdocs.yml', `The navigation lists "${file}", but there is no such page.`);
      return null;
    }
    listedInNav.add(clean);
    const cleaned = title === undefined ? undefined : cleanLabel(title) || title.trim();
    if (cleaned) {
      const before = navTitles.get(clean);
      if (before !== undefined && before !== cleaned)
        note(
          report.warnings,
          'mkdocs.yml',
          `The navigation lists "${clean}" more than once, as "${before}" and "${cleaned}"; "${cleaned}" was used.`,
        );
      navTitles.set(clean, cleaned);
    }
    const pageKey = toPageKey(clean);
    return cleaned ? { title: cleaned, page: pageKey } : pageKey;
  };

  const folderNav = (folder: string): unknown[] => {
    if (!literate) return [];
    const navFile = typeof literate.nav_file === 'string' ? literate.nav_file : 'SUMMARY.md';
    const summary = path.resolve(docsDir, folder, navFile);
    const items: unknown[] = [];
    const indexPath = path.posix.join(folder, 'index.md');
    if (literate.implicit_index && pageSet.has(indexPath)) items.push(indexPath);
    if (insideReal(docsDir, summary) && statSync(summary).isFile()) {
      const lines = readFileSync(summary, 'utf8').split(/\r?\n/);
      const parsed: { label: string; target: string }[] = [];
      for (const line of lines) {
        const match = /^\s*[*+-]\s*\[([^\]]+)\]\(([^)]+)\)/.exec(line);
        if (match) parsed.push({ label: match[1]!, target: match[2]! });
      }
      for (const { label, target } of parsed) {
        if (EXTERNAL.test(target)) continue;
        items.push({ [label]: path.posix.normalize(path.posix.join(folder, target)) });
      }
      if (items.length > 1 || !literate.implicit_index) return items;
    }
    const dir = folder.replace(/\/$/, '');
    const rest = pages.filter(
      (page) =>
        path.posix.dirname(page) === (dir || '.') && !/(^|\/)(index|README)\.(md|markdown)$/i.test(page),
    );
    return items.length
      ? [...items, ...rest]
      : pages.filter((page) => path.posix.dirname(page) === (dir || '.'));
  };

  const buildNav = (items: unknown[], topLevel: boolean): NavEntry[] => {
    const out: NavEntry[] = [];
    for (const item of items) {
      if (typeof item === 'string') {
        if (literate && item.endsWith('/')) out.push(...buildNav(folderNav(item), false));
        else if (literate && item.includes('*')) {
          const pattern = new RegExp(
            `^${item
              .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
              .replace(/\*\*/g, '.*')
              .replace(/\*/g, '[^/]*')}$`,
          );
          for (const page of pages) {
            if (pattern.test(page) && !listedInNav.has(page)) {
              const entry = recordNavPage(page);
              if (entry) out.push(entry);
            }
          }
        } else {
          const entry = recordNavPage(item);
          if (entry) out.push(entry);
        }
      } else if (Array.isArray(item)) {
        out.push(...buildNav(item, false));
      } else if (isMapping(item)) {
        for (const [rawTitle, value] of Object.entries(item)) {
          const title = cleanLabel(rawTitle) || rawTitle.trim();
          if (typeof value === 'string') {
            if (/^https?:/i.test(value)) {
              if (topLevel && title) navbarLinks.push({ label: title, href: value });
            } else if (literate && value.endsWith('/')) {
              const children = buildNav(folderNav(value), false);
              if (title && children.length) out.push({ title, items: children });
              else out.push(...children);
            } else {
              const entry = recordNavPage(value, title);
              if (entry) out.push(entry);
            }
          } else if (Array.isArray(value)) {
            const children = buildNav(value, false);
            if (title && children.length) out.push({ title, items: children });
            else out.push(...children);
          }
        }
      } else {
        note(
          report.warnings,
          'mkdocs.yml',
          `The navigation entry ${JSON.stringify(item)} is not a page, a section or a link, so it was ignored.`,
        );
      }
    }
    return out;
  };

  let navEntries: NavEntry[] | undefined;
  if (Array.isArray(settings.nav)) navEntries = buildNav(settings.nav, true);
  else if (settings.nav !== undefined && settings.nav !== null)
    note(
      report.warnings,
      'mkdocs.yml',
      'The navigation is not a list of pages, so it was not used. A list is what MkDocs expects.',
    );

  // ---- pages and other files
  const outDocs = path.join(out, 'docs');
  // Pages are converted first and written after, because a link can point at a page that
  // comes later, and its heading ids are only known once every page has been read.
  const convertedPages: { file: string; name: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();
  const assets = new Set(files.filter((file) => !PAGE.test(file)));

  for (const file of files) {
    if (!PAGE.test(file)) continue; // other files are written after the pages

    const source = path.join(docsDir, file);
    const read = (relative: string): string | null => {
      for (const base of [...snippetBases, path.dirname(source), docsDir, root]) {
        const candidate = path.resolve(base, relative);
        if (!inside(allowedRoot, candidate) || !existsSync(candidate)) continue;
        try {
          if (!statSync(candidate).isFile()) continue;
          if (!inside(realAllowedRoot, realpathSync(candidate))) continue;
          return readFileSync(candidate, 'utf8');
        } catch {
          // A broken symlink or unreadable file is treated as missing.
        }
      }
      return null;
    };

    const rawText = readFileSync(source, 'utf8');
    const rawLines = rawText.split(/\r?\n/);
    // The front matter is not page content: its `#` lines are YAML comments, not headings.
    const front = readFrontMatter(rawText);
    const bareMeta = !front && hasMeta ? readBareMeta(rawLines) : null;
    const keepsFrontMatter = Boolean(front && (front.error !== undefined || !isMapping(front.value)));
    const frontLines = front ? rawLines.slice(0, front.end + 1) : [];
    const bodyLines = front
      ? rawLines.slice(front.end + 1)
      : bareMeta
        ? rawLines.slice(bareMeta.end)
        : rawLines;

    // Expand file includes in the body before looking for the title heading and anchors.
    const expandedBody = expandIncludes(bodyLines.join('\n'), {
      file,
      read,
      report,
      extensions,
      annotateAll,
      dedentSubsections,
      unicodeSlugs,
    });
    const expandedLines = expandedBody.split('\n');
    const text = front ? [...frontLines, expandedBody].join('\n') : expandedBody;
    anchors.set(file, anchorMap(text, { keepExplicitIds: true }));

    const heading = firstHeading(expandedLines, 0);
    const navTitle = navTitles.get(file);
    const existing = frontMatterTitle(rawText) ?? bareMeta?.title;
    // MkDocs uses the front-matter title, then the page's own H1, then the navigation label.
    const title = existing ?? (heading?.text || undefined) ?? navTitle;
    if (navTitle && existing && navTitle !== existing)
      note(
        report.warnings,
        file,
        `The navigation calls this page "${navTitle}", but its front matter says "${existing}". The front matter title was used.`,
      );

    let body = text;
    // A leading H1 is the page's title in MkDocs, and this project draws the title from the
    // front matter, so keeping it would show the title twice. A front matter that cannot be
    // rewritten is kept as it is, heading and all, so the page does not lose its title.
    if (heading && title && !keepsFrontMatter) {
      const copy = [...expandedLines];
      copy.splice(heading.at, 1);
      body = front ? [...frontLines, copy.join('\n')].join('\n') : copy.join('\n');
      if (heading.text !== title)
        note(
          report.warnings,
          file,
          `The page's heading "${heading.text}" was dropped: the title is "${title}".`,
        );
    }

    // Clean front matter before checking MDX so unknown MkDocs keys (e.g. `status`, `icon`)
    // do not cause a false MDX error that strips tabs, callouts and accordions.
    const cleanBody = setFrontMatter(body, title ? { title } : {}, {
      dropped: (key) =>
        note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
      warn: (message) => note(report.warnings, file, message),
    });

    // The first pass may be thrown away when the page falls back to Markdown, so its
    // counts are kept aside: one tab group must not be reported as two.
    const counts = { ...report.converted };
    let converted = convertPythonMarkdown(cleanBody, {
      file,
      read,
      report,
      extensions,
      annotateAll,
      dedentSubsections,
      unicodeSlugs,
      components: true,
    });
    let name = file;
    if (needsMdx(converted)) {
      const mdx = toMdx(converted, { math });
      const parsed = parsePage(mdx, { file, format: 'mdx', math });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        // The page is not valid MDX even after cleaning (unusual HTML, a stray <…>), so
        // keep it as Markdown and fall back to plain callouts, <details> and labeled tabs.
        report.converted = counts;
        converted = convertPythonMarkdown(cleanBody, {
          file,
          read,
          report,
          extensions,
          annotateAll,
          dedentSubsections,
          unicodeSlugs,
          components: false,
        });
        note(
          report.warnings,
          file,
          'Components became plain Markdown or HTML: the page would not parse as MDX.',
        );
      } else {
        converted = mdx;
        name = file.replace(PAGE, '.mdx');
      }
    }

    convertedPages.push({ file, name, text: converted });
  }

  const fixer: LinkFixer = {
    pages: pageSet,
    files: assets,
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
  // Two sources can want the same output name (a page that gained Tabs beside a copied
  // .mdx file, or two page extensions that both become .mdx). The first keeps the name;
  // the second is reported, never silently overwritten.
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
    const output = path.posix.join('docs', page.name);
    if (!claim(output, page.file)) continue;
    write(path.join(outDocs, page.name), text);
    report.pages += 1;
    filesWritten.push(output);
  }

  if (navEntries?.length) {
    const output = path.posix.join('docs', '_meta.json');
    if (claim(output, 'mkdocs.yml (navigation)')) {
      write(path.join(outDocs, '_meta.json'), `${JSON.stringify({ nav: navEntries }, null, 2)}\n`);
      filesWritten.push(output);
    }
  }

  for (const file of assets) {
    const output = path.posix.join('docs', file);
    if (!claim(output, file)) continue;
    write(path.join(outDocs, file), readFileSync(path.join(docsDir, file)));
    report.assets += 1;
    filesWritten.push(output);
  }

  // ---- settings
  const config: Record<string, unknown> = {
    name: typeof settings.site_name === 'string' ? settings.site_name : 'Documentation',
  };
  if (typeof settings.site_description === 'string' && settings.site_description)
    config.description = settings.site_description;
  if (typeof settings.site_url === 'string' && settings.site_url) {
    try {
      const url = new URL(settings.site_url);
      config.url = url.origin;
      if (url.pathname && url.pathname !== '/') config.basePath = url.pathname.replace(/\/$/, '');
    } catch {
      note(
        report.warnings,
        'mkdocs.yml',
        `The site_url "${settings.site_url}" is not a full URL (it needs https:// or similar), so it was not carried over.`,
      );
    }
  }
  if (typeof settings.copyright === 'string') config.footer = { text: settings.copyright };
  if (navbarLinks.length) config.navbar = { links: navbarLinks };
  if (math) config.math = true;

  // `theme: readthedocs` is written as a plain string, and is just as much a theme as
  // the `theme: { name: … }` mapping.
  const themeName = typeof settings.theme === 'string' ? settings.theme : theme.name;
  const copyAsset = (name: unknown, target: string): void => {
    if (typeof name !== 'string') return;
    const from = path.join(docsDir, name);
    if (!existsSync(from) || !statSync(from).isFile()) {
      note(
        report.warnings,
        'mkdocs.yml',
        `The ${target} file "${name}" was not found in ${path.basename(docsDir)}/.`,
      );
      return;
    }
    if (target === 'logo') config.logo = { light: `docs/${name}` };
    else config[target] = `docs/${name}`;
  };
  copyAsset(theme.logo, 'logo');
  copyAsset(theme.favicon, 'favicon');

  const extraFiles = (value: unknown, key: 'css' | 'js'): void => {
    if (!Array.isArray(value)) return;
    const list = value
      .map((entry) => (typeof entry === 'string' ? entry : (entry as { path?: string })?.path))
      .filter((entry): entry is string => typeof entry === 'string');
    if (!list.length) return;
    config[key] = list.map((entry) => {
      // A CDN address is already an address; only a file in docs/ gets the prefix.
      if (EXTERNAL.test(entry)) return entry;
      const local = entry.replace(/^\.?\//, '');
      if (!existsSync(path.join(docsDir, local)))
        note(
          report.warnings,
          'mkdocs.yml',
          `The extra ${key === 'css' ? 'CSS' : 'JavaScript'} file "${entry}" was not found in ${path.basename(docsDir)}/.`,
        );
      return `docs/${local}`;
    });
  };
  extraFiles(settings.extra_css, 'css');
  extraFiles(settings.extra_javascript, 'js');

  if (typeof settings.repo_url === 'string' && settings.repo_url) {
    const edit = typeof settings.edit_uri === 'string' ? settings.edit_uri : '';
    config.editUrl = `${settings.repo_url.replace(/\/$/, '')}/${edit.replace(/^\//, '')}{path}`;
  }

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
  // A page address as the engine writes routes: lowercased, no trailing slash ("/guide", "/").
  const addressOf = (file: string): string => addressFromFile(file);
  if (settings.use_directory_urls === false) {
    for (const page of pages) {
      const without = page.replace(PAGE, '');
      // An index page is served at its folder's address: guide/index.html → /guide,
      // and the root index.html → /. Anything else → /guide/start.
      pushRedirect(`/${without}.html`, addressOf(page));
    }
    note(
      report.warnings,
      'mkdocs.yml',
      'The site was built with use_directory_urls: false, so every old .html address got a redirect. Check them after deploying.',
    );
  } else {
    // MkDocs keeps uppercase letters, spaces and number prefixes in routes; MDX.new folds them.
    for (const page of pages) {
      const old = routeOf(page).replace(/\/$/, '') || '/';
      const next = addressOf(page);
      if (old !== next) pushRedirect(old, next);
    }
  }
  const redirectsSetting = pluginMap.get('redirects');
  const maps = redirectsSetting?.redirect_maps;
  if (isMapping(maps)) {
    for (const [from, to] of Object.entries(maps)) {
      if (typeof to !== 'string') {
        note(
          report.warnings,
          'mkdocs.yml',
          `The redirect from "${from}" has no target page, so it was not written.`,
        );
        continue;
      }
      // The old side stays as it was written (an old address is not a page here), but the
      // new side is a page address: index.md is its folder's address, and the `.md` before
      // an anchor has to go too, or the redirect points at a file that is never served.
      const target = (value: string): string => {
        if (EXTERNAL.test(value)) return value;
        const hash = value.indexOf('#');
        const file = (hash === -1 ? value : value.slice(0, hash)).replace(/^\.?\//, '').replace(/\/$/, '');
        const anchor = hash === -1 ? '' : value.slice(hash);
        if (PAGE.test(file)) return `${addressOf(file)}${anchor}`;
        return `${value.startsWith('/') ? '' : '/'}${value}`;
      };
      const fromUrl = from.replace(PAGE, '').replace(/^\/|\/$/g, '');
      pushRedirect(EXTERNAL.test(from) ? from : `/${fromUrl}`, target(to));
    }
  }
  if (redirects.length) {
    write(path.join(out, 'redirects.txt'), `${redirects.join('\n')}\n`);
    filesWritten.push('redirects.txt');
    report.converted.redirects = redirects.length;
  }

  // ---- what was not translated
  for (const [name] of extensionEntries) {
    if (/mkdocstrings|macros|mike|git-authors|git-committers|minify|social|tags/.test(name))
      note(
        report.skipped,
        'mkdocs.yml',
        `The "${name}" extension or plugin has no equivalent; its output is not in the imported pages.`,
      );
  }
  for (const [name] of pluginEntries) {
    if (/mkdocstrings|macros|mike|git-authors|git-committers|minify|social|tags/.test(name))
      note(
        report.skipped,
        'mkdocs.yml',
        `The "${name}" plugin has no equivalent; its output is not in the imported pages.`,
      );
  }
  if (themeName && themeName !== 'material')
    note(
      report.warnings,
      'mkdocs.yml',
      `The theme "${String(themeName)}" was not Material; only the content is imported, not the look.`,
    );
  if (Array.isArray(theme.palette) && theme.palette.length)
    note(
      report.warnings,
      'mkdocs.yml',
      'The Material palette (named colors) was not carried over. Set a brand color in theme.json instead.',
    );

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
