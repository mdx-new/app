/**
 * Shared HTML shell, navigation, footer, and SEO metadata for the MDX.new marketing site.
 * Produces clean, framework-free static HTML with sub-second loads and full crawler readability.
 */

export interface PageMeta {
  /** Route path starting with "/", e.g. "/" or "/compare/mintlify". */
  path: string;
  /** Document title (suffix " — MDX.new" added automatically unless home). */
  title: string;
  /** Concise meta description for search engines and social cards. */
  description: string;
  /** Section highlight in the top nav. */
  section?: 'playground' | 'features' | 'templates' | 'compare' | 'migrate' | 'security' | 'pricing';
  /** Extra scripts loaded at the end of <body>. */
  scripts?: string[];
  /** Optional JSON-LD structured data object(s). */
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
  /** Short plain-text summary included in /llms.txt. */
  llmsSummary?: string;
}

/**
 * The absolute address stamped into canonical links, Open Graph tags, `sitemap.xml`
 * and `llms.txt`. A deploy sets `SITE_ORIGIN` to its own domain; the trailing slash is
 * dropped so `${SITE_ORIGIN}${path}` never doubles it.
 */
export const SITE_ORIGIN = process.env.SITE_ORIGIN?.replace(/\/$/, '') || 'https://mdx.new';

/**
 * Escapes text for HTML. Every value that is not a fixed string (titles, descriptions,
 * commands, addresses) goes through it before it is put in a page, so a quote or a
 * `<` in content can never break the markup or start a tag.
 */
export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The broken-ring logo, inline so it costs no request and inherits `currentColor`.
 * `aria-hidden` and `focusable="false"` keep it out of the accessibility tree: the
 * "MDX.new" text beside it is the name a reader (or screen reader) needs.
 */
export const BRAND_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-420 -420 840 840" aria-hidden="true" focusable="false"><path d="M7.3 -419.9A420 420 0 0 1 374.2 -190.7L267.3 -136.2A300 300 0 0 0 5.2 -300.0ZM419.9 7.3A420 420 0 0 1 190.7 374.2L136.2 267.3A300 300 0 0 0 300.0 5.2ZM-7.3 419.9A420 420 0 0 1 -374.2 190.7L-267.3 136.2A300 300 0 0 0 -5.2 300.0ZM-419.9 -7.3A420 420 0 0 1 -190.7 -374.2L-136.2 -267.3A300 300 0 0 0 -300.0 -5.2ZM-173.2 -100.0A200 200 0 0 1 58.5 -191.3L26.3 -86.1A90 90 0 0 0 -77.9 -45.0ZM173.2 -100.0A200 200 0 0 1 136.4 146.3L61.4 65.8A90 90 0 0 0 77.9 -45.0ZM0.0 200.0A200 200 0 0 1 -194.9 45.0L-87.7 20.2A90 90 0 0 0 0.0 90.0Z"/></svg>`;

/**
 * Sets the color mode before the page paints, from the reader's saved choice or
 * their system preference. It runs inline in <head> (not deferred) because the
 * point is to avoid a flash of the wrong theme; a failure (storage disabled) just
 * leaves the default.
 */
const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('mdxnew-web-theme');var m=s||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=m;}catch(e){}})();`;

/**
 * Wraps one page's body in the shared document: metadata, canonical address,
 * social tags, the font preloads, the navigation and the footer. Every route goes
 * through it, so the site stays consistent and each page file only writes content.
 */
export function renderPage(meta: PageMeta, bodyHtml: string): string {
  const fullTitle = meta.path === '/' ? meta.title : `${meta.title} — MDX.new`;
  const canonical = `${SITE_ORIGIN}${meta.path === '/' ? '/' : meta.path}`;
  const navLink = (href: string, label: string, key: PageMeta['section']) =>
    `<a href="${href}"${meta.section === key ? ' aria-current="page"' : ''}>${label}</a>`;

  // The same six links feed the desktop bar and the phone menu, so they cannot drift apart.
  const links = [
    navLink('/features', 'Features', 'features'),
    navLink('/templates', 'Templates', 'templates'),
    navLink('/compare', 'Compare', 'compare'),
    navLink('/migrate', 'Migrate', 'migrate'),
    navLink('/security', 'Security', 'security'),
    navLink('/pricing', 'Pricing', 'pricing'),
  ].join('\n        ');

  // "<" is escaped as < inside the JSON so a title containing "</script>"
  // cannot end the script element early.
  const ldScripts = (Array.isArray(meta.jsonLd) ? meta.jsonLd : meta.jsonLd ? [meta.jsonLd] : [])
    .map(
      (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`,
    )
    .join('\n  ');

  const extraScripts = (meta.scripts ?? [])
    .map((src) => `<script src="${esc(src)}" defer></script>`)
    .join('\n  ');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(fullTitle)}</title>
  <meta name="description" content="${esc(meta.description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:title" content="${esc(fullTitle)}">
  <meta property="og:description" content="${esc(meta.description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(SITE_ORIGIN)}/assets/og.png">
  <meta property="og:image:width" content="1280">
  <meta property="og:image:height" content="640">
  <meta property="og:image:alt" content="MDX.new: documentation that stays in your repository">
  <meta property="og:site_name" content="MDX.new">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${esc(SITE_ORIGIN)}/assets/og.png">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/assets/fonts/GeistSerif-Latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/Geist-Latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/styles.css">
  <script>${THEME_INIT_SCRIPT}</script>
  ${ldScripts}
</head>
<body>
  <header class="nav-wrap">
    <nav class="nav" aria-label="Primary">
      <a class="brand" href="/">
        ${BRAND_MARK_SVG}
        <span>MDX.new</span>
      </a>
      <div class="nav-links">
        ${links}
      </div>
      <div class="nav-actions">
        <button id="theme-toggle" class="btn btn-icon" type="button" aria-label="Switch to dark mode"><span class="icon-moon"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1Z"/></svg></span><span class="icon-sun"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="2.75"/><path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9"/></svg></span></button>
        <a class="btn btn-primary btn-sm nav-cta" href="/playground">Try the playground</a>
        <!-- On phones the links collapse into this menu. A <details> works without JavaScript. -->
        <details class="nav-menu">
          <summary class="btn btn-icon" aria-label="Menu"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/></svg></summary>
          <div class="nav-menu-panel">
            ${links}
            <a href="/playground">Try the playground</a>
          </div>
        </details>
      </div>
    </nav>
  </header>

  <main>
    ${bodyHtml}
  </main>

  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <a class="brand" href="/" style="margin-bottom:10px;">
            ${BRAND_MARK_SVG}
            <span>MDX.new</span>
          </a>
          <p class="muted" style="margin:0 0 12px;max-width:260px;">
            Open-source documentation platform. Your pages stay plain Markdown files in your Git repository.
          </p>
          <p class="subtle" style="margin:0;">Every feature is in the open-source build.</p>
        </div>
        <div>
          <h4>Product</h4>
          <ul>
            <li><a href="/playground">Live playground</a></li>
            <li><a href="/features">All features</a></li>
            <li><a href="/templates">Themes and templates</a></li>
            <li><a href="/pricing">Pricing</a></li>
            <li><a href="/security">Security</a></li>
          </ul>
        </div>
        <div>
          <h4>Capabilities</h4>
          <ul>
            <li><a href="/features/visual-editor">Visual editor</a></li>
            <li><a href="/features/theme-customization">Theme engine</a></li>
            <li><a href="/features/reader-ai-mcp">Reader answers and MCP</a></li>
            <li><a href="/features/documentation-agent">Docs agent</a></li>
            <li><a href="/features/api-reference">OpenAPI and Try it</a></li>
          </ul>
        </div>
        <div>
          <h4>Compare</h4>
          <ul>
            <li><a href="/compare">Comparison overview</a></li>
            <li><a href="/compare/mintlify">vs Mintlify</a></li>
            <li><a href="/compare/gitbook">vs GitBook</a></li>
            <li><a href="/compare/mkdocs">vs MkDocs</a></li>
            <li><a href="/compare/readme">vs ReadMe</a></li>
            <li><a href="/compare/docusaurus">vs Docusaurus</a></li>
            <li><a href="/compare/fumadocs">vs Fumadocs</a></li>
          </ul>
        </div>
        <div>
          <h4>Migrate</h4>
          <ul>
            <li><a href="/migrate/mkdocs">From MkDocs</a></li>
            <li><a href="/migrate/mintlify">From Mintlify</a></li>
            <li><a href="/migrate/gitbook">From GitBook</a></li>
            <li><a href="/migrate/docusaurus">From Docusaurus</a></li>
            <li><a href="/migrate/nextra">From Nextra</a></li>
            <li><a href="/migrate/readme">From ReadMe</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>Apache-2.0 &middot; Plain files in Git &middot; Themes checked for WCAG 2.2 AA contrast</span>
        <span><a href="/sitemap.xml">Sitemap</a> &middot; <a href="/llms.txt">llms.txt</a></span>
      </div>
    </div>
  </footer>

  <script src="/assets/web.js" defer></script>
  ${extraScripts}
</body>
</html>
`;
}

/**
 * A copyable one-line command. The command is repeated in `data-copy` so the
 * script copies the exact text even when the visible span is styled or wrapped.
 */
export function cliPill(command: string): string {
  return `<div class="cli-pill"><span class="prompt">$</span><span>${esc(command)}</span><button class="cli-copy" type="button" data-copy="${esc(command)}">Copy</button></div>`;
}
