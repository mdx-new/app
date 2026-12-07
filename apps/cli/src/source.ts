/**
 * Reading a documentation project straight from its folder, with no server and no network.
 *
 * This is what `docs search`, `docs read`, `docs list` and `docs mcp` use. It builds the
 * same search index the website builds and answers with the same ranking, so an agent
 * working offline gets the same answers a reader would get online.
 */

import { loadProject, openContent } from '@mdxnew/engine';
import type { DocEntry, DocHit, DocMatch, DocPage, DocsSource, DocVersion } from '@mdxnew/mcp';
import { orderByNav, pathsFromNav } from '@mdxnew/mcp';
import { findLines } from '@mdxnew/mcp/grep';
import { toMarkdown } from '@mdxnew/renderer';
import { buildIndex, type IndexedPage, type PartitionSource, search, sectionsOf } from '@mdxnew/search';

/**
 * Everything an offline copy needs: the pages as Markdown, the search index and the files
 * an agent looks for. Only pages anyone may read are included, because a bundle is meant
 * to be copied and carried around.
 */
export interface OfflineBundle {
  format: 1;
  name: string;
  description: string;
  origin: string;
  builtAt: number;
  versions: DocVersion[];
  pages: DocPage[];
  /** The search index, one part per version. */
  search: { version: string; files: Record<string, string> }[];
  /** skill.md, AGENTS.md, llms.txt and the rest, by path. */
  files: Record<string, string>;
}

export interface RepoSourceOptions {
  /** The folder holding docs.config.json. */
  root: string;
  /** The address to use in links. Defaults to the site's own url, or a placeholder. */
  origin?: string;
}

export async function offlineBundle(options: RepoSourceOptions): Promise<OfflineBundle> {
  const project = loadProject(options.root);
  const content = await openContent(project);
  const origin = (options.origin ?? project.config.url ?? 'http://localhost:3000').replace(/\/$/, '');
  const base = project.config.basePath.replace(/\/$/, '');
  const readable = content.pages.filter((page) => page.access.length === 0);
  // Sidebar order, so a bundle lists pages the way the website does.
  const order = new Map<string, number>();
  for (const version of content.versions) {
    for (const [index, route] of orderByNav(
      content.nav[version.id] ?? [],
      readable.filter((page) => page.version === version.id).map((page) => page.route),
    ).entries()) {
      order.set(`${version.id}:${route}`, index);
    }
  }
  const publicPages = [...readable].sort(
    (a, b) => (order.get(`${a.version}:${a.route}`) ?? 0) - (order.get(`${b.version}:${b.route}`) ?? 0),
  );

  const pages: DocPage[] = publicPages.map((page) => {
    // The copy with no restricted blocks in it, whatever order the variants come in.
    const resolved = content.resolve(page);
    const variant = resolved.variants.find((v) => v.label === 'public') ?? resolved.variants[0];
    return {
      route: page.route,
      title: page.title,
      description: page.description,
      version: page.version,
      tags: page.tags,
      markdown: variant ? toMarkdown(variant.tree, page.title) : '',
    };
  });

  const indexed: IndexedPage[] = publicPages
    .filter((page) => page.search && !page.hidden)
    .map((page) => ({
      route: page.route,
      version: page.version,
      title: page.title,
      description: page.description,
      tags: page.tags,
      access: [],
      // Only text anyone may read: a section inside an <Audience> block is left out, so
      // its words cannot be found in an offline copy.
      sections: sectionsOf(content.resolve(page).whole).filter((section) => section.requires.length === 0),
    }));

  return {
    format: 1,
    name: project.config.name,
    description: project.config.description,
    origin: `${origin}${base}`,
    builtAt: Date.now(),
    versions: content.versions.map((v) => ({
      id: v.id,
      label: v.label,
      default: v.id === content.defaultVersion,
      archived: v.archived ?? false,
    })),
    pages,
    search: buildIndex(indexed, project.config.language).map((partition) => ({
      version: partition.version,
      files: partition.files,
    })),
    files: {},
  };
}

/** Reads a bundle written by `docs bundle`, so an agent can work with no folder at all. */
export function bundleSource(bundle: OfflineBundle): DocsSource {
  const versionOf = (version?: string) =>
    version && bundle.versions.some((v) => v.id === version)
      ? version
      : (bundle.versions.find((v) => v.default)?.id ?? bundle.versions[0]?.id ?? 'latest');

  const sources: PartitionSource[] = bundle.search.map((part) => ({
    version: part.version,
    read: async (name: string) => {
      const file = part.files[name];
      if (file === undefined) throw new Error(`The bundle has no index file called ${name}.`);
      return JSON.parse(file) as unknown;
    },
  }));

  return {
    name: bundle.name,
    origin: bundle.origin,

    async versions() {
      return bundle.versions;
    },

    async list(options = {}) {
      const version = versionOf(options.version);
      return bundle.pages
        .filter((page) => page.version === version)
        .map((page) => ({
          route: page.route,
          title: page.title,
          description: page.description,
          path: [],
        }));
    },

    async read(route, options = {}) {
      const version = versionOf(options.version);
      return bundle.pages.find((page) => page.route === route && page.version === version) ?? null;
    },

    async search(query, options = {}) {
      const version = versionOf(options.version);
      const hits = await search(
        sources.filter((source) => source.version === version),
        query,
        { limit: options.limit },
      );
      return hits.map((hit) => ({
        route: hit.route,
        title: hit.title,
        heading: hit.heading,
        snippet: hit.snippet,
        version: hit.version,
        score: hit.score,
      }));
    },

    async grep(pattern, options = {}) {
      const version = versionOf(options.version);
      const limit = options.limit ?? 20;
      const matches: DocMatch[] = [];
      for (const page of bundle.pages.filter((p) => p.version === version)) {
        if (matches.length >= limit) break;
        for (const found of findLines(page.markdown, pattern, {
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

export async function repoSource(options: RepoSourceOptions): Promise<DocsSource> {
  const project = loadProject(options.root);
  const content = await openContent(project);
  const origin = (options.origin ?? project.config.url ?? 'http://localhost:3000').replace(/\/$/, '');
  const base = project.config.basePath.replace(/\/$/, '');

  // Pages are turned into Markdown once, when first asked for.
  const markdown = new Map<string, Promise<string>>();
  const markdownOf = (key: string, page: (typeof content.pages)[number]) => {
    let text = markdown.get(key);
    if (!text) {
      text = Promise.resolve().then(() => {
        const resolved = content.resolve(page);
        const variant = resolved.variants[0];
        return variant ? toMarkdown(variant.tree, page.title) : '';
      });
      markdown.set(key, text);
    }
    return text;
  };

  // The index is built on first use: `docs read` should not pay for it.
  let index: Promise<PartitionSource[]> | undefined;
  const indexOf = () => {
    index ??= Promise.resolve().then(() => {
      const pages: IndexedPage[] = content.pages
        .filter((page) => page.search && !page.hidden)
        .map((page) => ({
          route: page.route,
          version: page.version,
          title: page.title,
          description: page.description,
          tags: page.tags,
          access: page.access,
          sections: sectionsOf(content.resolve(page).whole),
        }));
      return buildIndex(pages, project.config.language).map((partition) => ({
        version: partition.version,
        read: async (name: string) => {
          const file = partition.files[name];
          if (file === undefined) throw new Error(`The search index has no file called ${name}.`);
          return JSON.parse(file) as unknown;
        },
      }));
    });
    return index;
  };

  const versionOf = (version?: string) =>
    version && content.versions.some((v) => v.id === version) ? version : content.defaultVersion;

  const pageAt = (route: string, version: string) =>
    content.pages.find((page) => page.route === route && page.version === version);

  return {
    name: project.config.name,
    origin: `${origin}${base}`,

    async versions(): Promise<DocVersion[]> {
      return content.versions.map((v) => ({
        id: v.id,
        label: v.label,
        default: v.id === content.defaultVersion,
        archived: v.archived ?? false,
      }));
    },

    async list(options = {}): Promise<DocEntry[]> {
      const version = versionOf(options.version);
      const nav = content.nav[version] ?? [];
      const paths = pathsFromNav(nav);
      const pages = content.pages.filter((page) => page.version === version);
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
      const page = pageAt(route, version);
      if (!page) return null;
      return {
        route: page.route,
        title: page.title,
        description: page.description,
        version: page.version,
        tags: page.tags,
        markdown: await markdownOf(`${page.version}:${page.key}`, page),
      };
    },

    async search(query, options = {}): Promise<DocHit[]> {
      const version = versionOf(options.version);
      const sources = (await indexOf()).filter((source) => source.version === version);
      const hits = await search(sources, query, { limit: options.limit });
      return hits.map((hit) => ({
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
      for (const page of content.pages.filter((p) => p.version === version)) {
        if (matches.length >= limit) break;
        const text = await markdownOf(`${page.version}:${page.key}`, page);
        for (const found of findLines(text, pattern, {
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
