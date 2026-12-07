/**
 * Speed budgets for published pages. Readers on a phone pay for every kilobyte before they
 * can read, so the build fails here if a change makes the sample site heavier than allowed.
 * Sizes are as sent over the network: scripts and styles compressed, fonts as they are.
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from '../src/index.ts';

const KB = 1024;
const folder = mkdtempSync(path.join(tmpdir(), 'docs-budgets-'));
const site = path.join(folder, 'dist', 'site');

beforeAll(async () => {
  await build({
    root: path.resolve(import.meta.dirname, '../../../examples/kestrel'),
    outDir: path.join(folder, 'dist'),
    cacheDir: path.join(folder, 'cache'),
  });
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

const file = (url: string) => path.join(site, url);
const compressed = (url: string) => gzipSync(readFileSync(file(url))).length;

/** The files a browser asks for before the page is complete. */
function loadedBy(route: string) {
  const html = readFileSync(path.join(site, route, 'index.html'), 'utf8');
  const found = (pattern: RegExp) => [...html.matchAll(pattern)].map((match) => match[1]!);
  return {
    scripts: found(/<script src="([^"]+)"/g),
    styles: found(/<link rel="stylesheet" href="([^"]+)"/g),
    fonts: found(/<link rel="preload" href="([^"]+\.woff2)"/g),
  };
}

describe('speed budgets', () => {
  const total = (urls: string[], size: (url: string) => number) =>
    urls.reduce((sum, url) => sum + size(url), 0);

  it.each(['', 'get-started/quickstart', 'webhooks/signatures'])('keeps /%s light', (route) => {
    const { scripts, styles, fonts } = loadedBy(route);
    expect(scripts.length).toBeGreaterThan(0);
    expect(styles.length).toBeGreaterThan(0);
    expect(total(scripts, compressed)).toBeLessThanOrEqual(50 * KB);
    expect(total(styles, compressed)).toBeLessThanOrEqual(35 * KB);
    expect(fonts.length).toBeLessThanOrEqual(2);
    expect(total(fonts, (url) => statSync(file(url)).size)).toBeLessThanOrEqual(120 * KB);
  });
});
