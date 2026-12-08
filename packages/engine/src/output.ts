/**
 * Where a build puts its results. On disk, files are written as they are produced, so
 * a large site never sits in memory, and only files an earlier build wrote are ever
 * removed.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Manifest } from '@mdxnew/content-model';
import { sha256 } from './project.ts';

export interface Output {
  /** Stores a file of the bundle and returns its fingerprint. */
  blob(content: Buffer | string): string;
  /** Writes one file of the static website and returns its fingerprint. */
  site(route: string, content: Buffer | string): string;
  /**
   * Whether the bundle already holds this blob, so it need not be built and stored
   * again. Marks it as written when it does.
   */
  hasBlob(hash: string): boolean;
  /**
   * Whether the site already holds this file, so it need not be built and written
   * again. Marks it as written when it does.
   */
  hasSite(route: string, hash: string): boolean;
  finish(manifest: Manifest): void;
}

export interface MemoryOutput extends Output {
  blobs: Map<string, Buffer>;
  files: Map<string, Buffer>;
}

export function memoryOutput(): MemoryOutput {
  const blobs = new Map<string, Buffer>();
  const files = new Map<string, Buffer>();
  return {
    blobs,
    files,
    blob(content) {
      const hash = sha256(content);
      blobs.set(hash, Buffer.from(content));
      return hash;
    },
    site(route, content) {
      const hash = sha256(content);
      files.set(route, Buffer.from(content));
      return hash;
    },
    // Nothing outlives a build in memory, so nothing can be skipped.
    hasBlob: () => false,
    hasSite: () => false,
    finish: () => {},
  };
}

const RECORD = '.docs-output.json';

/** What an earlier build left behind: the files it wrote, and the fingerprint of each. */
interface OutputRecord {
  paths: string[];
  hashes: Record<string, string>;
}

function readRecord(directory: string): OutputRecord {
  const location = path.join(directory, RECORD);
  if (!existsSync(location)) return { paths: [], hashes: {} };
  try {
    const parsed = JSON.parse(readFileSync(location, 'utf8')) as string[] | OutputRecord;
    // Older builds kept only the list of paths.
    if (Array.isArray(parsed)) return { paths: parsed, hashes: {} };
    return { paths: parsed.paths ?? [], hashes: parsed.hashes ?? {} };
  } catch {
    return { paths: [], hashes: {} };
  }
}

export function diskOutput(directory: string): Output {
  const written = new Set<string>();
  const previous = readRecord(directory);
  const hashes: Record<string, string> = { ...previous.hashes };
  const location = (relative: string) => path.join(directory, relative);
  const safe = (relative: string) => {
    const target = location(relative);
    if (path.relative(directory, target).startsWith('..')) throw new Error(`Unsafe output path: ${relative}`);
    return target;
  };

  const write = (relative: string, content: Buffer | string, known?: string): string => {
    const target = safe(relative);
    written.add(relative);
    const data = Buffer.from(content);
    const hash = known ?? sha256(data);
    // Leaving an unchanged file alone keeps its date, which helps upload tools. The
    // fingerprint recorded by the last build settles that without reading it back.
    if (hashes[relative] === hash && existsSync(target)) return hash;
    if (existsSync(target) && readFileSync(target).equals(data)) {
      hashes[relative] = hash;
      return hash;
    }
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, data);
    hashes[relative] = hash;
    return hash;
  };

  return {
    blob(content) {
      const hash = sha256(content);
      write(`bundle/blobs/${hash}`, content, hash);
      return hash;
    },
    site: (route, content) => write(`site${route}`, content),
    hasBlob(hash) {
      // A blob's address is its fingerprint, so its presence proves its content.
      const relative = `bundle/blobs/${hash}`;
      if (!existsSync(safe(relative))) return false;
      written.add(relative);
      return true;
    },
    hasSite(route, hash) {
      const relative = `site${route}`;
      if (hashes[relative] !== hash || !existsSync(safe(relative))) return false;
      written.add(relative);
      return true;
    },
    finish(manifest) {
      write('bundle/manifest.json', JSON.stringify(manifest));
      for (const old of previous.paths) {
        const target = path.join(directory, old);
        if (!written.has(old) && !path.relative(directory, target).startsWith('..'))
          rmSync(target, { force: true });
      }
      for (const relative of Object.keys(hashes)) if (!written.has(relative)) delete hashes[relative];
      const record: OutputRecord = { paths: [...written].sort(), hashes };
      writeFileSync(path.join(directory, RECORD), JSON.stringify(record));
    },
  };
}
