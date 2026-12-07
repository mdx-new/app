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
  /** Writes one file of the static website. */
  site(route: string, content: Buffer | string): void;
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
    site: (route, content) => void files.set(route, Buffer.from(content)),
    finish: () => {},
  };
}

const RECORD = '.docs-output.json';

export function diskOutput(directory: string): Output {
  const written = new Set<string>();
  const previous: string[] = existsSync(path.join(directory, RECORD))
    ? (JSON.parse(readFileSync(path.join(directory, RECORD), 'utf8')) as string[])
    : [];

  const write = (relative: string, content: Buffer | string) => {
    const target = path.join(directory, relative);
    if (path.relative(directory, target).startsWith('..')) throw new Error(`Unsafe output path: ${relative}`);
    written.add(relative);
    const data = Buffer.from(content);
    // Leaving an unchanged file alone keeps its date, which helps upload tools.
    if (existsSync(target) && readFileSync(target).equals(data)) return;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, data);
  };

  return {
    blob(content) {
      const hash = sha256(content);
      write(`bundle/blobs/${hash}`, content);
      return hash;
    },
    site: (route, content) => write(`site${route}`, content),
    finish(manifest) {
      write('bundle/manifest.json', JSON.stringify(manifest));
      for (const old of previous) {
        const target = path.join(directory, old);
        if (!written.has(old) && !path.relative(directory, target).startsWith('..'))
          rmSync(target, { force: true });
      }
      writeFileSync(path.join(directory, RECORD), JSON.stringify([...written].sort()));
    },
  };
}
