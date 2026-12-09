/**
 * Opens the built sample site in real browsers: Chromium, Firefox and WebKit (the engine
 * inside Safari). Before this, every browser check was a throwaway script; now it runs in
 * `pnpm test`.
 *
 * It looks for the things a person would notice: a console error, a page that scrolls
 * sideways on a phone, search that does not answer, a theme choice that does not apply, tabs
 * that do not switch, and a page that needs JavaScript to be read at all.
 *
 * The browsers are not part of the repository. Install them once with:
 *   pnpm exec playwright install chromium firefox webkit
 * Without them the tests are reported as skipped, not passed.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Browser, type BrowserType, chromium, firefox, webkit } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from '../packages/engine/src/index.ts';

const root = path.resolve(import.meta.dirname, '..');
const example = path.join(root, 'examples/kestrel');

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

/** Serves a built site the way a plain static host does. */
function serve(folder: string): Promise<{ origin: string; close: () => Promise<void> }> {
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    let file = path.join(folder, pathname);
    if (!file.startsWith(folder)) {
      response.writeHead(403).end();
      return;
    }
    try {
      if (statSync(file).isDirectory()) file = path.join(file, 'index.html');
    } catch {
      // Not a folder; try it as a file.
    }
    if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
    if (!existsSync(file)) {
      response.writeHead(404, { 'content-type': TYPES['.html']! });
      response.end(readFileSync(path.join(folder, '404.html')));
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        origin: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

let origin = '';
let closeServer = async () => {};
// A copy of the sample site, so this test cannot collide with another build of the same folder.
let work = '';

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'docs-browser-'));
  cpSync(example, work, {
    recursive: true,
    filter: (source) => !source.includes('.docs-cache') && !source.includes(`${path.sep}dist`),
  });
  await build({ root: work });
  const served = await serve(path.join(work, 'dist/site'));
  origin = served.origin;
  closeServer = served.close;
}, 120_000);

afterAll(async () => {
  await closeServer();
  if (work) rmSync(work, { recursive: true, force: true });
});

interface Visit {
  width: number;
  height: number;
  colorScheme: 'light' | 'dark';
}

const PHONE: Visit = { width: 390, height: 844, colorScheme: 'light' };
const DESKTOP: Visit = { width: 1440, height: 900, colorScheme: 'light' };
const VISITS: Visit[] = [
  PHONE,
  { ...PHONE, colorScheme: 'dark' },
  DESKTOP,
  { ...DESKTOP, colorScheme: 'dark' },
];

const ENGINES: [string, BrowserType][] = [
  ['Chromium', chromium],
  ['Firefox', firefox],
  ['WebKit', webkit],
];

const REASON = 'browser not installed: run pnpm exec playwright install chromium firefox webkit';

for (const [engineName, engine] of ENGINES) {
  describe(`${engineName}`, () => {
    let browser: Browser | null = null;

    beforeAll(async () => {
      // existsSync keeps a missing download from being reported as a broken page.
      if (!existsSync(engine.executablePath())) return;
      browser = await engine.launch();
    }, 60_000);

    afterAll(async () => {
      await browser?.close();
    });

    it('opens the home page at a phone and a desktop width, light and dark, with no errors or sideways scrolling', async (context) => {
      if (!browser) return context.skip(REASON);
      for (const visit of VISITS) {
        const page = await browser.newPage({ viewport: visit, colorScheme: visit.colorScheme });
        const errors: string[] = [];
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });
        page.on('pageerror', (error) => errors.push(error.message));

        const response = await page.goto(`${origin}/`, { waitUntil: 'load' });
        expect(response?.status(), JSON.stringify(visit)).toBe(200);
        expect(await page.title()).toContain('Kestrel');
        expect(await page.locator('main#main').isVisible()).toBe(true);
        expect(await page.locator('main#main').textContent()).not.toBe('');

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `sideways scrolling at ${JSON.stringify(visit)}`).toBeLessThanOrEqual(1);
        expect(errors, `console errors at ${JSON.stringify(visit)}`).toEqual([]);
        await page.close();
      }
    }, 120_000);

    it('opens a deep page with tabs, and switching a tab changes the panel', async (context) => {
      if (!browser) return context.skip(REASON);
      const page = await browser.newPage({ viewport: DESKTOP });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${origin}/webhooks/signatures`, { waitUntil: 'load' });
      const tabs = page.locator('[role="tab"]');
      expect(await tabs.count()).toBeGreaterThan(1);
      const second = tabs.nth(1);
      await second.click();
      expect(await second.getAttribute('aria-selected')).toBe('true');
      expect(await page.locator('[role="tabpanel"]:not([hidden])').count()).toBe(1);
      expect(errors).toEqual([]);
      await page.close();
    }, 60_000);

    it('finds a page with search and opens the result', async (context) => {
      if (!browser) return context.skip(REASON);
      const page = await browser.newPage({ viewport: DESKTOP });
      await page.goto(`${origin}/`, { waitUntil: 'load' });
      // "/" is the shortcut; the button is the same action.
      await page.keyboard.press('/');
      const dialog = page.locator('#search');
      // Generous timeouts: on a busy machine a browser can take many seconds to paint.
      await dialog.waitFor({ state: 'visible', timeout: 30_000 });
      await dialog.locator('input').fill('retries');
      const results = dialog.locator('#search-results a[role="option"]');
      // The dialog lists recent pages before the typed words filter them, so the first
      // option is only the right one once its address says so.
      await expect.poll(() => results.first().getAttribute('href'), { timeout: 30_000 }).toContain('retries');
      expect(await results.count()).toBeGreaterThan(0);
      await results.first().click();
      await page.waitForURL(/retries/, { timeout: 30_000 });
      expect(page.url()).toContain('retries');
      await page.close();
    }, 120_000);

    it('applies a theme choice, and remembers it on the next page', async (context) => {
      if (!browser) return context.skip(REASON);
      const page = await browser.newPage({ viewport: DESKTOP });
      await page.goto(`${origin}/`, { waitUntil: 'load' });
      await page.locator('summary[aria-label="Aa: reading settings"]').click();
      await page.locator('label', { hasText: 'Dark' }).click();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
      // The colour eases in, so wait for it to settle: near-black in the dark theme, not
      // the light canvas.
      await expect
        .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor), {
          timeout: 5_000,
        })
        .not.toBe('rgb(246, 247, 248)');
      await page.goto(`${origin}/get-started/authentication`, { waitUntil: 'load' });
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
      await page.close();
    }, 60_000);

    it('reads a page with JavaScript turned off', async (context) => {
      if (!browser) return context.skip(REASON);
      const page = await browser.newPage({ viewport: PHONE, javaScriptEnabled: false });
      await page.goto(`${origin}/webhooks/retries`, { waitUntil: 'load' });
      const text = (await page.locator('main#main').textContent()) ?? '';
      expect(text.length).toBeGreaterThan(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
      await page.close();
    }, 60_000);
  });
}
