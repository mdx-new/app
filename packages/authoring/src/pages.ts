/**
 * Turning a page's address into a file, and a file back into an address.
 *
 * The rules are the ones the build already uses: `index` is the folder's own page, a
 * folder under `_versions/<id>/` belongs to that version, and a file whose name starts
 * with `_` is not a page. An agent that creates a page has to land on the same address a
 * reader will see, so this is the only place that decides it.
 */
import { readFrontMatter, writeFrontMatter } from './frontmatter.ts';

export interface PageOptions {
  /** The documentation folder, such as `docs`. */
  contentDir: string;
  /** The version a page belongs to when it is not under `_versions/`. */
  defaultVersion: string;
  /** What a new page is called. `.mdx` unless the project says otherwise. */
  extension?: string;
}

export interface PageLocation {
  /** Path relative to the project root, such as `docs/guide/install.mdx`. */
  path: string;
  /** The address a reader sees, such as `/guide/install`. */
  route: string;
  version: string;
}

const PAGE_FILE = /\.(md|mdx)$/i;

/** The address and version of a file, or null when the file is not a page. */
export function locatePage(file: string, options: PageOptions): PageLocation | null {
  const prefix = `${options.contentDir.replace(/\/$/, '')}/`;
  if (!file.startsWith(prefix)) return null;
  let rest = file.slice(prefix.length);
  if (!PAGE_FILE.test(rest)) return null;

  let version = options.defaultVersion;
  const versioned = /^_versions\/([^/]+)\/(.+)$/.exec(rest);
  if (versioned) {
    version = versioned[1]!;
    rest = versioned[2]!;
  } else if (rest.split('/').some((part) => part.startsWith('_'))) {
    // `_assets`, `_meta.json` and anything else starting with `_` is not a page.
    return null;
  }

  const withoutExtension = rest.replace(PAGE_FILE, '');
  const parts = withoutExtension.split('/').filter(Boolean);
  if (parts.at(-1) === 'index') parts.pop();
  const own = `/${parts.join('/')}`.replace(/\/+$/, '') || '/';
  // A page in another version lives under that version's address, so a reader can tell
  // which one they are reading from the address alone.
  const route = version === options.defaultVersion ? own : `/${version}${own === '/' ? '' : own}`;
  return { path: file, route, version };
}

/** The file a new page at this address should be written to. */
export function pagePath(route: string, version: string, options: PageOptions): string {
  const extension = options.extension ?? '.mdx';
  let clean = `/${route.replace(/^\/+|\/+$/g, '')}`;
  let prefix = '';
  if (version !== options.defaultVersion) {
    const at = `/${version}`;
    if (clean === at) clean = '/';
    else if (clean.startsWith(`${at}/`)) clean = clean.slice(at.length);
    else throw new Error(`A page in ${version} needs an address starting with ${at}.`);
    prefix = `_versions/${version}/`;
  }
  const rest = clean === '/' ? 'index' : clean.slice(1);
  return `${options.contentDir.replace(/\/$/, '')}/${prefix}${rest}${extension}`;
}

export interface PageText {
  /** The front matter keys, as written. */
  data: Record<string, unknown>;
  /** The page's Markdown, without the front matter block. */
  body: string;
}

export function readPage(text: string): PageText {
  const { data, body } = readFrontMatter(text);
  return { data, body };
}

export interface NewPage {
  title: string;
  description?: string;
  body: string;
  /** Extra front matter keys, such as `tags` or `sources`. */
  frontMatter?: Record<string, unknown>;
}

/** A whole page file: the settings block, then the text. */
export function renderPage(page: NewPage): string {
  const data: Record<string, unknown> = { title: page.title };
  if (page.description) data.description = page.description;
  for (const [key, value] of Object.entries(page.frontMatter ?? {})) {
    if (key === 'title' || key === 'description') continue;
    if (value !== undefined) data[key] = value;
  }
  return writeFrontMatter(data, page.body);
}

/** The title a page shows: its front matter, else its first heading, else its address. */
export function titleOf(page: PageText, route: string): string {
  const title = page.data.title;
  if (typeof title === 'string' && title.trim()) return title.trim();
  const heading = /^#{1,6}[ \t]+(.+)$/m.exec(page.body);
  if (heading?.[1]) return heading[1].trim();
  return route === '/' ? 'Home' : (route.split('/').filter(Boolean).at(-1) ?? route);
}

/** The first heading of a page, so a new page can be checked for one. */
export function firstHeading(body: string): string | null {
  const match = /^#{1,6}[ \t]+(.+)$/m.exec(body);
  return match?.[1]?.trim() ?? null;
}
