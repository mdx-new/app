/**
 * Images and files used by pages. A file is as private as the most open page that
 * uses it: used on one public page, it is public; used only on staff pages, only
 * staff can fetch it.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { sha256 } from './project.ts';

export const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  pdf: 'application/pdf',
  zip: 'application/zip',
  gz: 'application/gzip',
  tar: 'application/x-tar',
  // Documents people link as downloads.
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  epub: 'application/epub+zip',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
  yaml: 'application/yaml; charset=utf-8',
  yml: 'application/yaml; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  woff2: 'font/woff2',
};

const MAX_BYTES = 25 * 1024 * 1024;

export const extensionOf = (file: string) => path.extname(file).slice(1).toLowerCase();

export interface Asset {
  /** Address on the site, which changes when the contents change. */
  route: string;
  hash: string;
  type: string;
  content: Buffer;
  /** Empty means everyone. */
  access: string[];
}

export interface Reference {
  file: string;
  restriction: string[];
}

export class AssetRegistry {
  private readonly bySource = new Map<string, Asset>();
  private journal: Reference[] | null = null;

  /** Runs `work` and also returns which files it referred to, so a cached page can repeat them. */
  track<T>(work: () => T): { result: T; references: Reference[] } {
    const references: Reference[] = [];
    this.journal = references;
    try {
      return { result: work(), references };
    } finally {
      this.journal = null;
    }
  }

  /** `restriction` is who may see the page (or block) that refers to the file. */
  add(file: string, restriction: string[]): Asset {
    this.journal?.push({ file, restriction });
    const existing = this.bySource.get(file);
    if (existing) {
      if (existing.access.length > 0)
        existing.access =
          restriction.length === 0 ? [] : [...new Set([...existing.access, ...restriction])].sort();
      return existing;
    }
    if (statSync(file).size > MAX_BYTES) throw new Error('This file is larger than 25 MB.');
    const extension = extensionOf(file);
    let content = readFileSync(file);
    if (extension === 'svg') content = Buffer.from(sanitizeSvg(content.toString('utf8')));
    const hash = sha256(content);
    const name = path.basename(file).replace(/[^A-Za-z0-9._-]+/g, '-');
    const asset: Asset = {
      route: `/_assets/${hash.slice(0, 12)}/${name}`,
      hash,
      type: CONTENT_TYPES[extension] ?? 'application/octet-stream',
      content,
      access: [...restriction].sort(),
    };
    this.bySource.set(file, asset);
    return asset;
  }

  all(): Asset[] {
    // Two source files with identical contents and name share one address.
    const byRoute = new Map<string, Asset>();
    for (const asset of this.bySource.values()) {
      const same = byRoute.get(asset.route);
      if (!same) byRoute.set(asset.route, { ...asset });
      else if (same.access.length > 0)
        same.access = asset.access.length === 0 ? [] : [...new Set([...same.access, ...asset.access])].sort();
    }
    return [...byRoute.values()];
  }
}

/**
 * An SVG file is a document that can carry scripts. Remove everything active; the
 * server additionally serves SVG files in a sandbox.
 */
export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, '')
    .replace(/<(script|foreignObject|iframe|embed|object)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|foreignObject|iframe|embed|object)\b[^>]*\/?>/gi, '')
    .replace(/[\s/]on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /((?:xlink:)?href)\s*=\s*("\s*(?:javascript|data:text)[^"]*"|'\s*(?:javascript|data:text)[^']*')/gi,
      '$1="#"',
    );
}
