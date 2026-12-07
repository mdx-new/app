/**
 * The retrieval core: one way to read a published site, used by website search, the
 * reader assistant, the remote MCP server and the agent tools.
 *
 * It is built from a SiteView, which is already limited to one reader. That is the whole
 * safety argument: this module cannot widen what a reader may see, because it is only
 * ever handed the pages that reader may open (architecture/07-agents.md §1).
 */

import type { DocEntry, DocHit, DocMatch, DocPage, DocsSource, DocVersion } from '@mdxnew/mcp';
import { orderByNav, pathsFromNav } from '@mdxnew/mcp';
import { findLines } from '@mdxnew/mcp/grep';
import type { SiteView } from '../delivery/index.ts';

export function createRetrieval(view: SiteView, origin: string): DocsSource {
  const { manifest } = view;
  const base = manifest.basePath.replace(/\/$/, '');
  const site = origin.replace(/\/$/, '');

  const versionOf = (version?: string) =>
    version && manifest.versions.some((v) => v.id === version) ? version : manifest.defaultVersion;

  return {
    name: manifest.name,
    origin: `${site}${base}`,

    async versions(): Promise<DocVersion[]> {
      return manifest.versions.map((v) => ({
        id: v.id,
        label: v.label,
        default: v.id === manifest.defaultVersion,
        archived: v.archived ?? false,
      }));
    },

    async list(options = {}): Promise<DocEntry[]> {
      const version = versionOf(options.version);
      const nav = view.nav(version);
      const paths = pathsFromNav(nav);
      const pages = view.pages(version);
      const byRoute = new Map(pages.map((page) => [page.route, page]));
      return orderByNav(
        nav,
        pages.map((page) => page.route),
      ).map((route) => {
        const page = byRoute.get(route)!;
        return {
          route: page.route,
          title: page.title,
          description: page.description,
          path: paths.get(page.route) ?? [],
        };
      });
    },

    async read(route, options = {}): Promise<DocPage | null> {
      const version = versionOf(options.version);
      const page = view.page(route);
      if (!page || page.version !== version) return null;
      return {
        route: page.route,
        title: page.title,
        description: page.description,
        version: page.version,
        tags: [],
        markdown: await view.markdown(page),
      };
    },

    async search(query, options = {}): Promise<DocHit[]> {
      const version = versionOf(options.version);
      const found = await view.search(query, { version, limit: options.limit });
      return found.hits.map((hit) => ({
        route: hit.route,
        title: hit.title,
        heading: hit.heading,
        snippet: hit.snippet,
        version: hit.version,
        score: hit.score,
      }));
    },

    async grep(pattern, options = {}): Promise<DocMatch[]> {
      const version = versionOf(options.version);
      const limit = options.limit ?? 20;
      const matches: DocMatch[] = [];
      // Pages are read one at a time and the scan stops as soon as enough lines are
      // found, so a common word does not read the whole site.
      for (const page of view.pages(version)) {
        if (matches.length >= limit) break;
        const markdown = await view.markdown(page);
        for (const found of findLines(markdown, pattern, {
          ignoreCase: options.ignoreCase ?? true,
          limit: limit - matches.length,
        })) {
          matches.push({ route: page.route, title: page.title, line: found.line, text: found.text });
        }
      }
      return matches;
    },
  };
}
