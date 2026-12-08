/**
 * Remembers what each page's finished files are, by fingerprint rather than by text.
 *
 * A rebuild after a one-page change otherwise re-fills the frame of every page and
 * re-hashes every file, even though only one page's output can differ. An entry holds
 * the fingerprints of a page's files; when the key still matches and the files are
 * still on disk, the build writes the manifest entry without drawing or hashing them.
 *
 * The key covers everything the finished page depends on (see `assemblyKeyOf` in
 * build.ts), so a changed page, navigation, theme, version, audience or setting misses
 * the cache. One cache file is kept, like `records.json`, and pruned to the pages that
 * still exist.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PageEntry } from './content.ts';

export interface AssemblyEntry {
  /** The fingerprint of everything the finished files depend on. */
  key: string;
  /** The bundle's copy of each audience variant: content fingerprints, not text. */
  variants: Record<string, { html: string; md: string }>;
  /** The static site's copy of the page, when one is written. */
  static?: { html: string; md: string };
}

export interface AssemblyCache {
  /** The entry for this page when it was built from exactly the same inputs. */
  get(page: PageEntry, key: string): AssemblyEntry | undefined;
  set(page: PageEntry, entry: AssemblyEntry): void;
  save(): void;
}

const FILE = 'assembled.json';
/** Bump when the shape of an entry changes, so old entries are simply ignored. */
const FORMAT = 1;

export function readAssemblyCache(cacheDir: string): AssemblyCache {
  const location = path.join(cacheDir, FILE);
  let entries: Record<string, AssemblyEntry> = {};
  try {
    const parsed = JSON.parse(readFileSync(location, 'utf8')) as {
      format?: number;
      entries?: Record<string, AssemblyEntry>;
    };
    if (parsed.format === FORMAT && parsed.entries) entries = parsed.entries;
  } catch {
    // No cache yet, or an unreadable one: every page is simply assembled again.
  }

  const id = (page: PageEntry) => `${page.version}\0${page.route}`;
  const seen = new Set<string>();
  return {
    get(page, key) {
      seen.add(id(page));
      const entry = entries[id(page)];
      return entry?.key === key ? entry : undefined;
    },
    set(page, entry) {
      seen.add(id(page));
      entries[id(page)] = entry;
    },
    save() {
      for (const key of Object.keys(entries)) if (!seen.has(key)) delete entries[key];
      writeFileSync(location, JSON.stringify({ format: FORMAT, entries }));
    },
  };
}
