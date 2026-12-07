/**
 * A published site as one particular reader may see it.
 *
 * Everything that shows content to a reader (web pages, Markdown, search, the
 * assistant, agent tools) goes through this view. That way the access rules are
 * applied in exactly one place, and a new feature cannot forget them.
 */
import { accessLabel, canRead, type Reader } from '@mdxnew/access-policy';
import type { Manifest, ManifestFile, ManifestPage, NavItem } from '@mdxnew/content-model';
import { llmsFullTxt, llmsTxt, visibleNav } from '@mdxnew/renderer';
import { type Hit, type PartitionMeta, type PartitionSource, search } from '@mdxnew/search';
import type { Platform } from '../../platform/index.ts';
import type { Publishing } from '../publishing/index.ts';

export interface SiteView {
  releaseId: string;
  manifest: Manifest;
  reader: Reader;
  /** The page at an address, only if this reader may open it. */
  page(route: string): ManifestPage | undefined;
  /** Every page this reader may open, optionally of one version. */
  pages(version?: string): ManifestPage[];
  /** The rendering of a page that contains only the blocks this reader may see. */
  html(page: ManifestPage): Promise<string>;
  markdown(page: ManifestPage): Promise<string>;
  file(path: string): ManifestFile | undefined;
  read(hash: string): Promise<Buffer>;
  nav(version: string): NavItem[];
  llms(version: string, origin: string): string;
  llmsFull(version: string, origin: string): Promise<string>;
  /** Searches only what this reader may read. `version` "all" searches every version. */
  search(
    query: string,
    options?: { version?: string; tag?: string; limit?: number },
  ): Promise<{ hits: Hit[]; tags: string[] }>;
}

const KEPT_INDEX_FILES = 400;

interface Index {
  pages: Map<string, ManifestPage>;
  files: Map<string, ManifestFile>;
}

export function createReading(platform: Platform, publishing: Publishing) {
  const indexes = new WeakMap<Manifest, Index>();

  function indexOf(manifest: Manifest): Index {
    let index = indexes.get(manifest);
    if (!index) {
      index = {
        pages: new Map(manifest.pages.map((p) => [p.route, p])),
        files: new Map(manifest.files.map((f) => [f.path, f])),
      };
      indexes.set(manifest, index);
    }
    return index;
  }

  async function read(hash: string): Promise<Buffer> {
    const content = await platform.blobs.get(hash);
    if (!content) throw new Error(`A published file is missing from storage: ${hash}`);
    return content;
  }

  // Index files never change once published (they are named by their fingerprint), so
  // the most recently used ones are kept ready instead of being read for every question.
  const parsed = new Map<string, Promise<unknown>>();
  function indexFile(hash: string): Promise<unknown> {
    let file = parsed.get(hash);
    if (file) parsed.delete(hash);
    else {
      file = read(hash).then((content) => JSON.parse(content.toString('utf8')) as unknown);
      file.catch(() => parsed.delete(hash));
    }
    parsed.set(hash, file);
    if (parsed.size > KEPT_INDEX_FILES) parsed.delete(parsed.keys().next().value!);
    return file;
  }

  return async function view(
    projectId: string,
    environment: string,
    reader: Reader,
  ): Promise<SiteView | null> {
    const live = await publishing.current(projectId, environment);
    if (!live) return null;
    const { manifest, releaseId } = live;
    const index = indexOf(manifest);
    const allowed = (access: string[]) => canRead(access, reader);

    /** Which copy of a page holds exactly the restricted blocks this reader may see. */
    const variant = (page: ManifestPage) => {
      const held = page.blockAudiences.filter((a) => reader.all || reader.audiences.includes(a));
      // If there is ever no exact copy, the public one is the safe choice.
      return page.variants[accessLabel(held)] ?? page.variants.public!;
    };
    const markdown = async (page: ManifestPage) => (await read(variant(page).md)).toString('utf8');

    const pages = (version?: string) =>
      manifest.pages.filter((p) => allowed(p.access) && (!version || p.version === version));

    const absolute = (origin: string, route: string) =>
      `${origin}${manifest.basePath.replace(/\/$/, '')}${route}`;

    return {
      releaseId,
      manifest,
      reader,
      page: (route) => {
        const page = index.pages.get(route);
        return page && allowed(page.access) ? page : undefined;
      },
      pages,
      html: async (page) => (await read(variant(page).html)).toString('utf8'),
      markdown,
      file: (path) => {
        const file = index.files.get(path);
        return file && allowed(file.access) ? file : undefined;
      },
      read,
      nav: (version) => visibleNav(manifest.nav[version] ?? [], allowed),
      llms(version, origin) {
        const label = manifest.versions.find((v) => v.id === version)?.label ?? version;
        return llmsTxt({
          name: version === manifest.defaultVersion ? manifest.name : `${manifest.name} (${label})`,
          description: manifest.description,
          markdownUrl: (route) => absolute(origin, route === '/' ? '/index.md' : `${route}.md`),
          nav: visibleNav(manifest.nav[version] ?? [], allowed),
          pages: pages(version),
        });
      },
      async llmsFull(version, origin) {
        const documents = await Promise.all(
          pages(version).map(async (page) => ({
            url: absolute(origin, page.route),
            markdown: await markdown(page),
          })),
        );
        return llmsFullTxt(documents);
      },
      async search(query, { version = manifest.defaultVersion, tag, limit } = {}) {
        // Parts the reader may not see are never opened, so their words cannot appear in
        // results, spelling corrections or filters.
        const sources: PartitionSource[] = manifest.search
          .filter((part) => part.requires.every((anyOf) => allowed(anyOf)))
          .filter((part) => version === 'all' || part.version === version)
          .map((part) => ({
            version: part.version,
            read: (name) => {
              const hash = part.files[name];
              if (!hash) throw new Error(`The search index has no file called ${name}.`);
              return indexFile(hash);
            },
          }));
        const metas = await Promise.all(sources.map((s) => s.read('meta') as Promise<PartitionMeta>));
        const hits = await search(sources, query, { tag, limit });
        return {
          // A second check against the page list, in case an index was built wrongly.
          hits: hits.filter((hit) => {
            const page = index.pages.get(hit.route);
            return page !== undefined && allowed(page.access);
          }),
          tags: [...new Set(metas.flatMap((m) => m.tags))].sort(),
        };
      },
    };
  };
}
export type Reading = ReturnType<typeof createReading>;
