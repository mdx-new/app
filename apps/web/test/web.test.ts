/**
 * Checks the marketing site as output, not as source: it builds the site into a
 * temporary folder and reads the files, so what is checked is what would be
 * deployed.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildMarketingSite, normalizeBase, withBasePath } from '../src/build.ts';
import { esc } from '../src/layout.ts';

// A fresh folder per run, so a stale page from an earlier build cannot make a
// check pass; it is removed when the file finishes.
const tempDir = mkdtempSync(path.join(tmpdir(), 'mdxnew-web-test-'));

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe('MDX.new marketing site (apps/web)', () => {
  const { pages } = buildMarketingSite(tempDir);

  it('builds all expected routes including playground, 6 comparisons, 6 migrations, templates, 7 features, pricing, and security', () => {
    // Listed one by one on purpose: a data file that stops producing a page is
    // a real loss, and a count alone would not say which page went missing.
    const routes = new Set(pages.map((p) => p.path));
    const expected = [
      '/',
      '/playground',
      '/templates',
      '/pricing',
      '/security',
      '/compare',
      '/compare/mintlify',
      '/compare/gitbook',
      '/compare/mkdocs',
      '/compare/readme',
      '/compare/docusaurus',
      '/compare/fumadocs',
      '/migrate',
      '/migrate/mkdocs',
      '/migrate/mintlify',
      '/migrate/gitbook',
      '/migrate/docusaurus',
      '/migrate/nextra',
      '/migrate/readme',
      '/features',
      '/features/visual-editor',
      '/features/theme-customization',
      '/features/reader-ai-mcp',
      '/features/documentation-agent',
      '/features/private-docs',
      '/features/api-reference',
      '/features/feedback-changelog',
    ];
    for (const route of expected) {
      expect(routes.has(route)).toBe(true);
      const file =
        route === '/' ? path.join(tempDir, 'index.html') : path.join(tempDir, route.slice(1), 'index.html');
      expect(existsSync(file)).toBe(true);
    }
  });

  it('has zero broken internal links across all generated HTML pages', () => {
    // A link is valid if it is a built page or one of the generated files;
    // asset links are checked on disk because they point at real files.
    const validTargets = new Set([...pages.map((p) => p.path), '/llms.txt', '/sitemap.xml', '/robots.txt']);
    const broken: string[] = [];
    for (const page of pages) {
      for (const match of page.html.matchAll(/href="(\/[^"#?]*)"/g)) {
        const href = match[1]!;
        if (href.startsWith('/assets/')) {
          if (!existsSync(path.join(tempDir, href.slice(1)))) broken.push(`${page.path} -> ${href}`);
        } else if (!validTargets.has(href)) {
          broken.push(`${page.path} -> ${href}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it('generates llms.txt, sitemap.xml, robots.txt, and home JSON-LD', () => {
    const llms = readFileSync(path.join(tempDir, 'llms.txt'), 'utf8');
    const sitemap = readFileSync(path.join(tempDir, 'sitemap.xml'), 'utf8');
    const robots = readFileSync(path.join(tempDir, 'robots.txt'), 'utf8');
    const home = readFileSync(path.join(tempDir, 'index.html'), 'utf8');

    expect(llms).toContain('# MDX.new');
    expect(llms).toContain('/compare/mkdocs');
    expect(llms).toContain('/playground');
    expect(sitemap).toContain('<urlset');
    expect(sitemap).toContain('/security');
    expect(robots).toContain('Sitemap:');
    expect(home).toContain('application/ld+json');
    expect(home).toContain('SoftwareApplication');
  });

  // The budgets are the project's own promise (PLAN.md §5): the marketing site
  // should be lighter than the product, so these limits are stricter than its.
  it('stays well under strict zero-bloat asset budgets', () => {
    const cssBytes = statSync(path.join(tempDir, 'assets/styles.css')).size;
    const webJsBytes = statSync(path.join(tempDir, 'assets/web.js')).size;
    const pgJsBytes = statSync(path.join(tempDir, 'assets/playground.js')).size;
    expect(cssBytes).toBeLessThan(20_000);
    expect(webJsBytes).toBeLessThan(10_000);
    expect(pgJsBytes).toBeLessThan(20_000);
  });

  // A repository site on GitHub Pages lives in a folder, so every root address needs the
  // folder in front of it or the page loads with no styles and dead links.
  it('puts a base folder in front of root addresses, and leaves other addresses alone', () => {
    expect(normalizeBase(undefined)).toBe('');
    expect(normalizeBase('/app/')).toBe('/app');
    expect(normalizeBase('app')).toBe('/app');
    const html =
      '<a href="/pricing">x</a><img src="/assets/a.png"><a href="//cdn.test/x">y</a><a href="https://a.test/">z</a>';
    expect(withBasePath(html, '/app')).toBe(
      '<a href="/app/pricing">x</a><img src="/app/assets/a.png"><a href="//cdn.test/x">y</a><a href="https://a.test/">z</a>',
    );
    expect(withBasePath("src:url('/assets/f.woff2')", '/app')).toBe("src:url('/app/assets/f.woff2')");
    expect(withBasePath(html, '')).toBe(html);
  });

  it('escapes HTML safely in esc()', () => {
    expect(esc(`<script>alert("x")</script>`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  });
});
