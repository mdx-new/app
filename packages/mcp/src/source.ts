/**
 * The one way to read documentation, whatever is asking.
 *
 * Website search, the reader assistant, the remote MCP server, the local MCP server and
 * the `docs` command all speak to this interface. A source is always created for one
 * reader, so it can only ever return what that reader may see: there is no second path
 * where an access rule could be forgotten (architecture/07-agents.md §1).
 *
 * Nothing here knows about HTTP, databases or models. That is what makes it testable and
 * what lets the same code run in a browser-less CLI and inside the server.
 */

/** One page, as Markdown, with only the blocks this reader may see. */
export interface DocPage {
  route: string;
  title: string;
  description: string;
  version: string;
  tags: string[];
  /** The page's text. Never HTML: agents read Markdown better and it is smaller. */
  markdown: string;
}

/** One search result: a section of a page, not the whole page. */
export interface DocHit {
  route: string;
  title: string;
  /** The heading of the section that matched; empty for the part above the first heading. */
  heading: string;
  snippet: string;
  version: string;
  score: number;
}

/** One line of a page that matched a pattern. */
export interface DocMatch {
  route: string;
  title: string;
  /** 1-based, so it matches what an editor shows. */
  line: number;
  text: string;
}

export interface DocVersion {
  id: string;
  label: string;
  /** True for the version a reader lands on when they do not choose one. */
  default: boolean;
  archived: boolean;
}

export interface DocEntry {
  route: string;
  title: string;
  description: string;
  /** Folder titles from the sidebar, outermost first. Empty for a page at the top. */
  path: string[];
}

export interface DocsSource {
  /** The site's name, used in tool descriptions and in the label on every answer. */
  name: string;
  /** The address readers use, without a trailing slash. Used to build links. */
  origin: string;
  versions(): Promise<DocVersion[]>;
  /** Every page this reader may open, in sidebar order. */
  list(options?: { version?: string }): Promise<DocEntry[]>;
  read(route: string, options?: { version?: string }): Promise<DocPage | null>;
  search(query: string, options?: { version?: string; limit?: number }): Promise<DocHit[]>;
  grep(
    pattern: string,
    options?: { version?: string; limit?: number; ignoreCase?: boolean },
  ): Promise<DocMatch[]>;
}

/** The version to use when a caller does not name one. */
export async function defaultVersion(source: DocsSource): Promise<string> {
  const versions = await source.versions();
  return versions.find((v) => v.default)?.id ?? versions[0]?.id ?? 'latest';
}

/**
 * Accepts what an agent is likely to paste: a full address, a route with or without a
 * trailing slash or `.md`, or a bare page name. Returns a route the source understands.
 */
export function normalizeRoute(input: string): string {
  let value = input.trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      value = new URL(value).pathname;
    } catch {
      // Not a real address; fall through and treat it as a route.
    }
  }
  value = value.split(/[?#]/)[0] ?? '';
  value = value.replace(/\.md$/i, '');
  value = value.replace(/\/index$/i, '/');
  if (!value.startsWith('/')) value = `/${value}`;
  value = value.replace(/\/{2,}/g, '/');
  if (value.length > 1) value = value.replace(/\/+$/, '');
  return value || '/';
}
