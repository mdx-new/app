/**
 * Imports a MkDocs or Material for MkDocs project: reads `mkdocs.yml`, converts every page,
 * copies the other files, turns the navigation into `_meta.json` files, and writes a report
 * of what could not be translated.
 *
 * Nothing in the source folder is changed or deleted. The result is a new MDX.new project
 * in another folder, which a person can read, edit and publish.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parsePage } from '@mdxnew/compiler';
import { frontMatterSchema } from '@mdxnew/content-model';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { anchorMap, type LinkFixer, rewriteLinks, routeOf } from './links.ts';
import { closesFence, convertMarkdown, fenceOf, needsMdx, toMdx } from './markdown.ts';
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

/** Every file under `folder`, as paths relative to it with forward slashes. */
function walk(folder: string): string[] {
  const found: string[] = [];
  const visit = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) found.push(path.relative(folder, full).split(path.sep).join('/'));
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

/** The first level-1 heading outside a code block, with its line number. */
function firstHeading(lines: string[]): { text: string; at: number } | null {
  let fence: string | null = null;
  for (const [at, line] of lines.entries()) {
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

/** Adds or replaces fields in a page's front matter, keeping the rest that has a meaning here. */
function setFrontMatter(
  text: string,
  fields: Record<string, string>,
  dropped?: (key: string) => void,
): string {
  const lines = text.split('\n');
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((line, at) => at > 0 && line.trim() === '---');
    if (end !== -1) {
      const existing = (parseYaml(lines.slice(1, end).join('\n')) ?? {}) as Record<string, unknown>;
      const kept: Record<string, unknown> = {};
      let changed = false;
      for (const [key, value] of Object.entries(existing)) {
        // A key this project does not know would stop the build, so it is dropped and named.
        if (key in frontMatterSchema.shape) kept[key] = value;
        else {
          dropped?.(key);
          changed = true;
        }
      }
      const merged = { ...kept, ...fields };
      if (!changed && JSON.stringify(merged) === JSON.stringify(existing)) return text;
      return ['---', stringifyYaml(merged).trimEnd(), '---', ...lines.slice(end + 1)].join('\n');
    }
  }
  if (!Object.keys(fields).length) return text;
  return ['---', stringifyYaml(fields).trimEnd(), '---', '', ...lines].join('\n');
}

function frontMatterTitle(text: string): string | undefined {
  const lines = text.split('\n');
  if (lines[0]?.trim() !== '---') return undefined;
  const end = lines.findIndex((line, at) => at > 0 && line.trim() === '---');
  if (end === -1) return undefined;
  const parsed = parseYaml(lines.slice(1, end).join('\n')) as { title?: unknown } | null;
  return typeof parsed?.title === 'string' ? parsed.title : undefined;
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
  const files = walk(docsDir);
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
    if (title) navTitles.set(clean, title);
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
      }
    }
  };
  if (Array.isArray(settings.nav)) walkNav(settings.nav);

  // ---- pages and other files
  const outDocs = path.join(out, 'docs');
  // Pages are converted first and written after, because a link can point at a page that
  // comes later, and its heading ids are only known once every page has been read.
  const convertedPages: { file: string; name: string; text: string }[] = [];
  const anchors = new Map<string, Map<string, string>>();
  const assets = new Set(files.filter((file) => !PAGE.test(file)));

  for (const file of files) {
    const source = path.join(docsDir, file);
    if (!PAGE.test(file)) {
      write(path.join(outDocs, file), readFileSync(source));
      report.assets += 1;
      filesWritten.push(`docs/${file}`);
      continue;
    }

    const text = readFileSync(source, 'utf8');
    anchors.set(file, anchorMap(text));
    const lines = text.split(/\r?\n/);
    const heading = firstHeading(lines);
    const navTitle = navTitles.get(file);
    const existing = frontMatterTitle(text);
    const title = navTitle ?? heading?.text ?? existing;
    if (navTitle && existing && navTitle !== existing)
      note(
        report.warnings,
        file,
        `The navigation calls this page "${navTitle}", but its front matter says "${existing}". The navigation title was used.`,
      );

    let body = text;
    // A leading H1 is the page's title in MkDocs, and this project draws the title from the
    // front matter, so keeping it would show the title twice.
    if (heading && title) {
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
    let converted = convertMarkdown(body, { file, read, report });
    let name = file;
    if (needsMdx(converted)) {
      const mdx = toMdx(converted);
      const parsed = parsePage(mdx, { file, format: 'mdx' });
      if (parsed.diagnostics.some((entry) => entry.severity === 'error')) {
        // The page is not valid MDX even after cleaning (unusual HTML, a stray <…>), so
        // keep it as Markdown and turn its tabs into labelled sections.
        converted = convertMarkdown(body, { file, read, report, tabs: false });
        note(report.warnings, file, 'Tabs became labelled sections: the page would not parse as MDX.');
      } else {
        converted = mdx;
        name = file.replace(PAGE, '.mdx');
      }
    }
    converted = setFrontMatter(converted, title ? { title } : {}, (key) =>
      note(report.warnings, file, `The front matter key "${key}" has no meaning here and was dropped.`),
    );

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
  };
  for (const page of convertedPages) {
    const text = rewriteLinks(page.text, page.file, fixer, anchors);
    write(path.join(outDocs, page.name), text);
    report.pages += 1;
    filesWritten.push(`docs/${page.name}`);
  }

  for (const [key, meta] of folders) {
    if (!meta.title && !meta.order.length) continue;
    const data: Record<string, unknown> = {};
    if (key && meta.title) data.title = meta.title;
    if (meta.order.length) data.order = meta.order;
    write(path.join(outDocs, key, '_meta.json'), `${JSON.stringify(data, null, 2)}\n`);
    filesWritten.push(path.posix.join('docs', key, '_meta.json').replace(/^\//, ''));
  }

  // ---- settings
  const config: Record<string, unknown> = {
    name: typeof settings.site_name === 'string' ? settings.site_name : 'Documentation',
  };
  if (typeof settings.site_description === 'string' && settings.site_description)
    config.description = settings.site_description;
  if (typeof settings.site_url === 'string' && settings.site_url) {
    const url = new URL(settings.site_url);
    config.url = url.origin;
    if (url.pathname && url.pathname !== '/') config.basePath = url.pathname.replace(/\/$/, '');
  }
  if (typeof settings.copyright === 'string') config.footer = { text: settings.copyright };
  if (navbarLinks.length) config.navbar = { links: navbarLinks };

  const theme =
    typeof settings.theme === 'object' && settings.theme !== null
      ? (settings.theme as Record<string, unknown>)
      : {};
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
    if (list.length) config[key] = list.map((entry) => `docs/${entry.replace(/^\.?\//, '')}`);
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
  if (settings.use_directory_urls === false) {
    for (const page of pages) {
      const route = `/${page.replace(PAGE, '')}`;
      if (/\/index$/i.test(page.replace(PAGE, ''))) pushRedirect(`/${page.replace(PAGE, '')}.html`, '/');
      else pushRedirect(`${route}.html`, `${route}/`);
    }
    note(
      report.warnings,
      'mkdocs.yml',
      'The site was built with use_directory_urls: false, so every old .html address got a redirect. Check them after deploying.',
    );
  }
  const plugins = Array.isArray(settings.plugins) ? settings.plugins : [];
  for (const plugin of plugins) {
    if (!plugin || typeof plugin !== 'object') continue;
    const redirectsSetting = (plugin as Record<string, unknown>).redirects as
      | { redirect_maps?: Record<string, string> }
      | undefined;
    for (const [from, to] of Object.entries(redirectsSetting?.redirect_maps ?? {})) {
      const fromUrl = from.replace(PAGE, '').replace(/\/$/, '');
      const toUrl = to.replace(PAGE, '').replace(/\/$/, '');
      pushRedirect(
        from.startsWith('http') ? from : `${fromUrl.startsWith('/') ? '' : '/'}${fromUrl}`,
        to.startsWith('http') ? to : `${toUrl.startsWith('/') ? '' : '/'}${toUrl}`,
      );
    }
  }
  if (redirects.length) {
    write(path.join(out, 'redirects.txt'), `${redirects.join('\n')}\n`);
    filesWritten.push('redirects.txt');
    report.converted.redirects = redirects.length;
  }

  // ---- what was not translated
  const extensions = Array.isArray(settings.markdown_extensions) ? settings.markdown_extensions : [];
  for (const extension of extensions) {
    const name = typeof extension === 'string' ? extension : Object.keys(extension as object)[0];
    if (name && /mkdocstrings|macros|mike|git-authors|git-committers|minify|social|tags/.test(name))
      note(
        report.skipped,
        'mkdocs.yml',
        `The "${name}" extension or plugin has no equivalent; its output is not in the imported pages.`,
      );
  }
  for (const plugin of plugins) {
    const name = typeof plugin === 'string' ? plugin : Object.keys(plugin as object)[0];
    if (name && /mkdocstrings|macros|mike|git-authors|git-committers|minify|social|tags/.test(name))
      note(
        report.skipped,
        'mkdocs.yml',
        `The "${name}" plugin has no equivalent; its output is not in the imported pages.`,
      );
  }
  if (theme.name && theme.name !== 'material')
    note(
      report.warnings,
      'mkdocs.yml',
      `The theme "${String(theme.name)}" was not Material; only the content is imported, not the look.`,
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
