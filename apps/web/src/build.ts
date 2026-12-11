/**
 * Builds the MDX.new marketing site into static HTML, CSS, JS, fonts, llms.txt,
 * sitemap.xml, and robots.txt with zero framework runtime.
 *
 * The output is the deployable artifact: any static host serves it as it is, and
 * the site's own test reads `dist/` rather than the source, so what is checked is
 * exactly what would be published.
 */
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { COMPARISONS } from './data/comparisons.ts';
import { FEATURES } from './data/features.ts';
import { MIGRATIONS } from './data/migrations.ts';
import { esc, SITE_ORIGIN } from './layout.ts';
import {
  type BuiltPage,
  buildCompareIndexPage,
  buildComparisonPage,
  buildFeaturePage,
  buildFeaturesIndexPage,
  buildMigrateIndexPage,
  buildMigrationPage,
} from './pages/collections.ts';
import { buildHomePage } from './pages/home.ts';
import { buildPlaygroundPage } from './pages/playground.ts';
import { buildPricingPage, buildSecurityPage } from './pages/pricing-security.ts';
import { buildTemplatesPage } from './pages/templates.ts';

const appRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(appRoot, '../..');

/**
 * Every page of the site, in the order they are written. The single-page builders
 * come first and the collections follow from their data, so a new comparison,
 * migration or feature is one data entry and no change here.
 */
export function collectPages(): BuiltPage[] {
  return [
    buildHomePage(),
    buildPlaygroundPage(),
    buildTemplatesPage(),
    buildPricingPage(),
    buildSecurityPage(),
    buildCompareIndexPage(),
    ...COMPARISONS.map(buildComparisonPage),
    buildMigrateIndexPage(),
    ...MIGRATIONS.map(buildMigrationPage),
    buildFeaturesIndexPage(),
    ...FEATURES.map(buildFeaturePage),
  ];
}

/**
 * Writes the whole site. The output folder is removed first so a route that was
 * renamed or deleted cannot survive as a stale page in the next deploy.
 */
/**
 * Removes comments and extra whitespace from plain CSS. It only handles what this
 * stylesheet uses (no strings containing braces or comment markers), which keeps
 * it short and predictable.
 */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ?([{};,>]) ?/g, '$1')
    .replace(/: /g, ':')
    .replace(/([^\d])0\.(\d)/g, '$1.$2')
    .replace(/;}/g, '}')
    .trim();
}

/**
 * Some hosts serve the site under a folder instead of the root. GitHub Pages does this for a
 * repository site: https://<owner>.github.io/<repository>/. Every link and file address in
 * the pages starts with "/", which would then point at the host's root and find nothing.
 *
 * `SITE_BASE` (for example "/app") is that folder. This puts it in front of every address
 * that begins with "/" in HTML attributes and in stylesheet `url(...)` references. Leave it
 * unset for a site that lives at the root of its domain.
 */
export function normalizeBase(base: string | undefined): string {
  const trimmed = (base ?? '').trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}` : '';
}

export function withBasePath(text: string, base: string): string {
  if (!base) return text;
  return (
    text
      // href="/x", src="/x", action="/x", but not protocol-relative "//host".
      .replace(/\b(href|src|action)="\/(?!\/)/g, `$1="${base}/`)
      // url('/assets/...') inside the stylesheet.
      .replace(/url\((['"]?)\/(?!\/)/g, `url($1${base}/`)
  );
}

export function buildMarketingSite(outDir = path.join(appRoot, 'dist')): {
  pages: BuiltPage[];
  outDir: string;
} {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  // Copy static assets (CSS, JS) and the Geist fonts from @mdxnew/theme, so the
  // marketing site and the product show exactly the same typefaces.
  const assetsOut = path.join(outDir, 'assets');
  const fontsOut = path.join(assetsOut, 'fonts');
  mkdirSync(fontsOut, { recursive: true });
  cpSync(path.join(appRoot, 'assets'), assetsOut, { recursive: true });
  // The stylesheet is written with comments and spacing for people to read. The copy
  // that ships has them removed, so visitors download only what the browser needs.
  const base = normalizeBase(process.env.SITE_BASE);
  const cssOut = path.join(assetsOut, 'styles.css');
  writeFileSync(cssOut, withBasePath(minifyCss(readFileSync(cssOut, 'utf8')), base));

  const themeFontsDir = path.join(repoRoot, 'packages/theme/assets/fonts');
  for (const fontFile of ['GeistSerif-Latin.woff2', 'Geist-Latin.woff2', 'GeistMono-Latin.woff2']) {
    copyFileSync(path.join(themeFontsDir, fontFile), path.join(fontsOut, fontFile));
  }

  // Every route becomes <path>/index.html: the "/compare/mintlify" address works
  // without an extension and without host-specific rewrite rules.
  const pages = collectPages();
  for (const page of pages) {
    const filePath =
      page.path === '/'
        ? path.join(outDir, 'index.html')
        : path.join(outDir, page.path.replace(/^\//, ''), 'index.html');
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, withBasePath(page.html, base), 'utf8');
  }

  // Emit /llms.txt for AI agents & crawlers
  const llmsLines = [
    '# MDX.new',
    '',
    '> Open-source documentation platform (Apache-2.0) built on plain Markdown files in Git. Static HTML output (under 50 KB of JavaScript), a visual editor (Studio), a theme engine with WCAG 2.2 AA contrast checks, OpenAPI Try-it, reader answers with your own model, a self-hosted MCP server, and a Cmd+J docs agent that only proposes changes.',
    '',
    '## Pages',
    ...pages.map((p) => `- [${p.title}](${SITE_ORIGIN}${p.path}): ${p.llmsSummary}`),
    '',
  ];
  writeFileSync(path.join(outDir, 'llms.txt'), llmsLines.join('\n'), 'utf8');

  // Emit /sitemap.xml
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${esc(`${SITE_ORIGIN}${p.path}`)}</loc></url>`).join('\n')}
</urlset>
`;
  writeFileSync(path.join(outDir, 'sitemap.xml'), sitemapXml, 'utf8');

  // Emit /robots.txt
  writeFileSync(
    path.join(outDir, 'robots.txt'),
    `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`,
    'utf8',
  );

  return { pages, outDir };
}

// Run only when executed as a script; importing the module (from the test, or
// from serve.ts) must not rebuild the site as a side effect.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { pages, outDir } = buildMarketingSite();
  console.log(`Built ${pages.length} marketing pages into ${path.relative(repoRoot, outDir)}`);
}
