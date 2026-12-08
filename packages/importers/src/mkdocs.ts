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
import { frontMatterSchema } from '@mdxnew/content-model';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { anchorMap, type LinkFixer, rewriteLinks, routeOf } from './links.ts';
import { closesFence, convertMarkdown, fenceOf, needsMdx, toMdx } from './markdown.ts';
import { inside } from './paths.ts';
import { type ImportReport, note, reportMarkdown } from './report.ts';

export interface MkdocsOptions {
  /** The MkDocs project: the folder with mkdocs.yml. */
  root: string;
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

// ---- navigation -------------------------------------------------------------------------

/** What one folder's _meta.json will say. */
interface FolderMeta {
  title?: string;
  order: string[];
}

/** The page paths under a nav entry, in order. */
function navPages(item: unknown): string[] {
  if (typeof item === 'string') return /^https?:/i.test(item) ? [] : [item];
  if (Array.isArray(item)) return item.flatMap(navPages);
  if (item && typeof item === 'object') return Object.values(item).flatMap(navPages);
  return [];
}

// ---- pages -----------------------------------------------------------------------------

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

// ---- the import -------------------------------------------------------------------------

export function importMkdocs(options: MkdocsOptions): ImportResult {
  const root = path.resolve(options.root);
  const out = path.resolve(options.out);
  const configFile = ['mkdocs.yml', 'mkdocs.yaml']
    .map((name) => path.join(root, name))
    .find((file) => existsSync(file));
  if (!configFile) throw new Error(`There is no mkdocs.yml in ${root}.`);
  if (existsSync(out) && readdirSync(out).length && !options.force)
    throw new Error(`The folder ${out} is not empty. Choose an empty folder, or pass --force.`);

  const settings = (parseYaml(readFileSync(configFile, 'utf8')) ?? {}) as Record<string, unknown>;
  const docsDir = path.resolve(root, typeof settings.docs_dir === 'string' ? settings.docs_dir : 'docs');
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

  // ---- navigation, before the pages, because a nav title is the page's title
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

  const addPath = (file: string, title?: string) => {
    const clean = file.replace(/^\.?\//, '');
    if (!pageSet.has(clean)) {
      note(report.warnings, 'mkdocs.yml', `The navigation lists "${file}", but there is no such page.`);
      return;
    }
    if (title) {
      const before = navTitles.get(clean);
      if (before !== undefined && before !== title)
        note(
          report.warnings,
          'mkdocs.yml',
          `The navigation lists "${clean}" more than once, as "${before}" and "${title}"; "${title}" was used.`,
        );
      navTitles.set(clean, title);
    }
    const segments = clean.split('/');
    if (/^index\.(md|markdown)$/i.test(segments.at(-1)!)) segments.pop();
    else segments[segments.length - 1] = segments.at(-1)!.replace(PAGE, '');
    for (let at = 0; at < segments.length; at++) {
      const meta = folder(segments.slice(0, at).join('/'));
      const name = segments[at]!;
      if (!meta.order.includes(name)) meta.order.push(name);
    }
  };

  const walkNav = (items: unknown[]): void => {
    for (const item of items) {
      if (typeof item === 'string') addPath(item);
      else if (Array.isArray(item)) walkNav(item);
      else if (item && typeof item === 'object') {
        for (const [title, value] of Object.entries(item)) {
          if (typeof value === 'string') {
            if (/^https?:/i.test(value)) navbarLinks.push({ label: title, href: value });
            else addPath(value, title);
          } else if (Array.isArray(value)) {
            const below = navPages(value);
            const parents = new Set(below.map((page) => path.posix.dirname(page.replace(/^\.?\//, ''))));
            const owner = parents.size === 1 ? [...parents][0]!.replace(/^\.$/, '') : null;
            if (owner === '') {
              // The root folder has no sidebar entry to name, so a section there is only
              // a grouping in mkdocs.yml; nothing is lost by not keeping it.
            } else if (owner !== null) {
              const meta = folder(owner);
              if (!meta.title) meta.title = title;
              else if (meta.title !== title)
                note(
                  report.warnings,
                  `${owner}/_meta.json`,
                  `The section "${title}" was not kept: the folder is already called "${meta.title}".`,
                );
            } else if (below.length) {
              note(
                report.warnings,
                'mkdocs.yml',
                `The navigation section "${title}" groups pages from several folders, so it cannot be kept as a group. Its pages keep their order inside their own folders.`,
              );
            }
            walkNav(value);
          }
        }
      } else
        note(
          report.warnings,
          'mkdocs.yml',
          `The navigation entry ${JSON.stringify(item)} is not a page, a section or a link, so it was ignored.`,
        );
    }
  };
  if (Array.isArray(settings.nav)) walkNav(settings.nav);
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
    const text = readFileSync(source, 'utf8');
    anchors.set(file, anchorMap(text));
    const lines = text.split(/\r?\n/);
    // The front matter is not page content: its `#` lines are YAML comments, not headings.
    const front = readFrontMatter(text);
    const keepsFrontMatter = Boolean(front && (front.error !== undefined || !isMapping(front.value)));
    const heading = firstHeading(lines, front ? front.end + 1 : 0);
    const navTitle = navTitles.get(file);
    const existing = frontMatterTitle(text);
    // MkDocs uses the front-matter title before the navigation and the heading.
    const title = existing ?? navTitle ?? heading?.text;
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
      for (const base of [path.dirname(source), docsDir]) {
        const candidate = path.resolve(base, relative);
        if (existsSync(candidate) && statSync(candidate).isFile()) return readFileSync(candidate, 'utf8');
      }
      return null;
    };
    // The first pass may be thrown away when the page falls back to Markdown, so its
    // counts are kept aside: one tab group must not be reported as two.
    const counts = { ...report.converted };
    let converted = convertMarkdown(body, { file, read, report });
    let name = file;
    if (needsMdx(converted)) {
      const mdx = toMdx(converted);
      const parsed = parsePage(mdx, { file, format: 'mdx' });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        // The page is not valid MDX even after cleaning (unusual HTML, a stray <…>), so
        // keep it as Markdown and turn its tabs into labelled sections.
        report.converted = counts;
        converted = convertMarkdown(body, { file, read, report, tabs: false });
        note(report.warnings, file, 'Tabs became labelled sections: the page would not parse as MDX.');
      } else {
        converted = mdx;
        name = file.replace(PAGE, '.mdx');
      }
    }
    converted = setFrontMatter(converted, title ? { title } : {}, {
      dropped: (key) =>
        note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
      warn: (message) => note(report.warnings, file, message),
    });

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

  for (const [key, meta] of folders) {
    if (!meta.title && !meta.order.length) continue;
    const data: Record<string, unknown> = {};
    if (key && meta.title) data.title = meta.title;
    if (meta.order.length) data.order = meta.order;
    const output = path.posix.join('docs', key, '_meta.json');
    if (!claim(output, 'mkdocs.yml (navigation)')) continue;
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

  // `theme: readthedocs` is written as a plain string, and is just as much a theme as
  // the `theme: { name: … }` mapping.
  const theme = isMapping(settings.theme) ? settings.theme : {};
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
  const pushRedirect = (from: string, to: string) => redirects.push(`${from} ${to}`);
  // A page address as the engine writes routes: no trailing slash ("/guide", "/").
  const addressOf = (file: string): string => routeOf(file).replace(/\/$/, '') || '/';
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
  }
  const plugins = Array.isArray(settings.plugins) ? settings.plugins : [];
  for (const plugin of plugins) {
    if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin)) continue;
    const redirectsSetting = (plugin as Record<string, unknown>).redirects as
      | { redirect_maps?: unknown }
      | undefined;
    const maps = redirectsSetting?.redirect_maps;
    if (!maps || typeof maps !== 'object' || Array.isArray(maps)) continue;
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
  // One entry can be a name ("search") or a name with settings ({ redirects: … }), and an
  // empty entry (`-`) is null; none of them may stop the import.
  const entryName = (entry: unknown): string | undefined => {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) return Object.keys(entry)[0];
    return undefined;
  };
  const extensions = Array.isArray(settings.markdown_extensions) ? settings.markdown_extensions : [];
  for (const extension of extensions) {
    const name = entryName(extension);
    if (name && /mkdocstrings|macros|mike|git-authors|git-committers|minify|social|tags/.test(name))
      note(
        report.skipped,
        'mkdocs.yml',
        `The "${name}" extension or plugin has no equivalent; its output is not in the imported pages.`,
      );
  }
  for (const plugin of plugins) {
    const name = entryName(plugin);
    if (name && /mkdocstrings|macros|mike|git-authors|git-committers|minify|social|tags/.test(name))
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
      'The Material palette (named colours) was not carried over. Set a brand colour in theme.json instead.',
    );

  write(path.join(out, 'IMPORT-REPORT.md'), reportMarkdown(report));
  filesWritten.push('IMPORT-REPORT.md');

  return { report, files: filesWritten };
}
