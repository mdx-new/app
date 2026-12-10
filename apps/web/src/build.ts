/**
 * Builds the MDX.new marketing site into static HTML, CSS, JS, fonts, llms.txt,
 * sitemap.xml, and robots.txt with zero framework runtime.
 */
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

export function buildMarketingSite(outDir = path.join(appRoot, 'dist')): {
  pages: BuiltPage[];
  outDir: string;
} {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  // Copy static assets (CSS, JS) and self-hosted Geist fonts from @mdxnew/theme
  const assetsOut = path.join(outDir, 'assets');
  const fontsOut = path.join(assetsOut, 'fonts');
  mkdirSync(fontsOut, { recursive: true });
  cpSync(path.join(appRoot, 'assets'), assetsOut, { recursive: true });

  const themeFontsDir = path.join(repoRoot, 'packages/theme/assets/fonts');
  for (const fontFile of ['GeistSerif-Latin.woff2', 'Geist-Latin.woff2', 'GeistMono-Latin.woff2']) {
    copyFileSync(path.join(themeFontsDir, fontFile), path.join(fontsOut, fontFile));
  }

  // Emit all HTML routes
  const pages = collectPages();
  for (const page of pages) {
    const filePath =
      page.path === '/'
        ? path.join(outDir, 'index.html')
        : path.join(outDir, page.path.replace(/^\//, ''), 'index.html');
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, page.html, 'utf8');
  }

  // Emit /llms.txt for AI agents & crawlers
  const llmsLines = [
    '# MDX.new',
    '',
    '> Open-source documentation platform (Apache-2.0) built on plain Markdown files in Git. Static HTML output (< 50 KB JS), Visual Studio, WCAG 2.2 AA theme engine, OpenAPI Try-it, BYOM Reader AI, self-hosted MCP, and safe proposal-only Cmd+J Agent.',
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { pages, outDir } = buildMarketingSite();
  console.log(`Built ${pages.length} marketing pages into ${path.relative(repoRoot, outDir)}`);
}
