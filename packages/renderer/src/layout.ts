/** Assembles a whole documentation page around its rendered content. */
import type { Config, Theme } from '@mdxnew/content-model';
import { CHROME_MARKERS } from './chrome.ts';
import { attributes, escapeHtml, safeUrl } from './escape.ts';
import { API_LAYOUT, type Heading } from './html.ts';
import { iconSvg } from './icons.ts';

/** What is the same on every page. */
export interface SiteModel {
  name: string;
  description: string;
  language: string;
  basePath: string;
  url?: string;
  logo?: { light: string; dark?: string };
  favicon?: string;
  /** Absolute address of the picture a shared link shows. Set only when the site has one. */
  social?: string;
  navbar: Config['navbar'];
  footer: Config['footer'];
  appearance: Theme['appearance'];
  features: {
    search: boolean;
    assistant: boolean;
    copyPage: boolean;
    openIn: boolean;
    mcpUrl?: string;
    /** Where the reader assistant answers. Only set when it is turned on. */
    askUrl?: string;
  };
  analytics: Config['analytics'];
  /** Addresses of the stylesheet and scripts. */
  assets: {
    css: string[];
    themeInit: string;
    /** Font files to start downloading at once. */
    preload?: string[];
    js: string;
    mermaid: string;
    scripts: string[];
    search: string;
    /** True when `search` is a server address that takes a question, not an index file. */
    searchOnServer: boolean;
    /** The part of the page script that is loaded when search is first opened. */
    searchScript: string;
  };
  /** The security policy written into each page. */
  csp: string;
}

export interface VersionLink {
  id: string;
  label: string;
  href: string;
  current: boolean;
  status?: string;
  latest: boolean;
}

/** A language the reader can switch to, and where it leads. */
export interface LanguageLink {
  id: string;
  label: string;
  /** BCP 47 tag, for hreflang. */
  hreflang: string;
  href: string;
  current: boolean;
  /** False when this page is not written in that language, so the link leads to its home. */
  exists: boolean;
}

/** One <link rel="alternate" hreflang> entry. */
export interface AlternateLink {
  hreflang: string;
  href: string;
}

export interface PageModel {
  route: string;
  version: string;
  /** The language of this page, as its id. */
  language?: string;
  /** The BCP 47 tag for <html lang>, when it differs from the site's. */
  lang?: string;
  /** Every language of the site, for the switcher. Empty when there is only one. */
  languages?: LanguageLink[];
  /** This page in its other languages, for search engines. */
  alternates?: AlternateLink[];
  title: string;
  description: string;
  body: string;
  headings: Heading[];
  toc: { min: number; max: number } | null;
  layout: 'docs' | 'wide' | 'plain';
  updatedAt?: number;
  authors: { name: string; avatar?: string }[];
  /** Who said the page was right, on which day, and whether it changed since. */
  checked?: { by: string; at: string; stale: boolean };
  words: number;
  editUrl?: string;
  versions: VersionLink[];
  banners: { tone: 'info' | 'warning'; html: string }[];
  canonical?: string;
  markdownUrl: string;
  mermaid: boolean;
  noindex?: boolean;
  /** False for pages with nothing to copy or share, such as "Page not found". */
  actions?: boolean;
  /** The look this page starts in, when it differs from the site's. */
  appearance?: Theme['appearance'];
  /** A stylesheet with this page's own theme, when it has one. */
  themeHref?: string;
}

export const SLOT_NAMES = ['Navbar', 'Sidebar', 'Toc', 'Footer', 'Search'] as const;
export type SlotName = (typeof SLOT_NAMES)[number];

export interface SlotProps {
  site: SiteModel;
  page: PageModel;
}
/** A replacement for one part of the layout; returns HTML. */
export type Slots = Partial<Record<SlotName, (props: SlotProps) => string>>;

export function renderDocument(site: SiteModel, page: PageModel, slots: Slots = {}): string {
  const props = { site, page };
  const slot = (name: SlotName, fallback: () => string) => slots[name]?.(props) ?? fallback();
  const headings = page.toc
    ? page.headings.filter((h) => h.depth >= page.toc!.min && h.depth <= page.toc!.max)
    : [];
  const toc = headings.length > 1 ? headings : [];
  // Examples take the column where "On this page" would otherwise be.
  const layout = page.layout === 'docs' && page.body.startsWith(API_LAYOUT) ? 'api' : page.layout;

  const languageLinks = page.languages ?? [];
  const clientConfig = {
    name: site.name,
    basePath: site.basePath,
    version: page.version,
    markdownUrl: page.markdownUrl,
    searchUrl: site.assets.search,
    searchOnServer: site.assets.searchOnServer,
    searchScript: site.assets.searchScript,
    versions: page.versions.map(({ id, label }) => ({ id, label })),
    // Only a multilingual site needs them; a single-language page is unchanged.
    ...(languageLinks.length
      ? {
          language: page.language,
          languages: languageLinks.map(({ id, label, exists, current }) => ({
            id,
            label,
            exists,
            current,
          })),
        }
      : {}),
    mermaidUrl: page.mermaid ? site.assets.mermaid : undefined,
    mcpUrl: site.features.mcpUrl,
    askUrl: site.features.askUrl,
    assistant: site.features.assistant,
    analytics: site.analytics,
  };

  const appearance = page.appearance ?? site.appearance;
  return (
    `<!doctype html>\n<html lang="${escapeHtml(page.lang ?? site.language)}" class="no-js"${
      appearance && appearance !== 'system' ? ` data-default-theme="${appearance}"` : ''
    }>\n` +
    head(site, page) +
    '<body data-drawer="closed">\n' +
    '<a class="docs-skip" href="#main">Skip to content</a>\n' +
    '<div class="dx">' +
    slot('Navbar', () =>
      navbar(
        site,
        page,
        slot('Search', () => searchButton(site)),
      ),
    ) +
    '<div class="app-scrim" data-drawer-close></div>' +
    `<div class="dx-grid dx-grid--${layout}">` +
    // Plain pages hide this on wide screens; on small screens it is the menu.
    `<nav class="dx-side" id="sidebar" aria-label="Documentation">${mobileLinks(site)}${slot('Sidebar', () => CHROME_MARKERS.sidebar)}</nav>` +
    '<main class="dx-main" id="main">' +
    bar(site, page) +
    page.banners
      .map(
        (b) =>
          `<div class="ds-callout ds-callout--${b.tone} dx-banner">${iconSvg(b.tone === 'warning' ? 'alert' : 'info')}<div><p>${b.html}</p></div></div>`,
      )
      .join('') +
    (toc.length
      ? `<details class="dx-toc-inline"><summary><b>On this page</b><span data-toc-current></span>${iconSvg('chevron-down', { class: 'ds-icon--sm' })}</summary><nav class="dx-toc-links" aria-label="On this page">${tocLinks(toc)}</nav></details>`
      : '') +
    '<article class="dx-article">' +
    `<header class="ds-prose dx-head${page.route === '/' ? ' dx-head--home' : ''}"><h1>${escapeHtml(page.title)}</h1>` +
    (page.description ? `<p class="lede">${escapeHtml(page.description)}</p>` : '') +
    (page.actions === false ? '' : byline(page)) +
    '</header>' +
    `<div class="ds-prose dx-body">${page.body}</div>` +
    '</article>' +
    updated(site, page) +
    (page.layout === 'plain' ? '' : CHROME_MARKERS.pager) +
    '</main>' +
    (layout === 'docs'
      ? slot('Toc', () =>
          toc.length
            ? `<aside class="dx-toc" aria-label="On this page"><p class="dx-toc-title">On this page</p><div class="dx-toc-links">${tocLinks(toc)}</div>${tocFoot(page)}</aside>`
            : '<div></div>',
        )
      : '') +
    '</div>' +
    slot('Footer', () => footer(site)) +
    '</div>\n' +
    dialogs(site) +
    `<div class="ds-toast-region" aria-live="polite"></div>\n` +
    `<script type="application/json" id="docs-config">${JSON.stringify(clientConfig).replace(/</g, '\\u003c')}</script>\n` +
    `<script src="${escapeHtml(site.assets.js)}" defer></script>\n` +
    site.assets.scripts.map((src) => `<script src="${escapeHtml(src)}" defer></script>\n`).join('') +
    '</body>\n</html>\n'
  );
}

function head(site: SiteModel, page: PageModel): string {
  const title = page.route === '/' && page.title === site.name ? site.name : `${page.title} · ${site.name}`;
  const description = page.description || site.description;
  const meta = (name: string, content: string | undefined, key = 'name') =>
    content ? `<meta ${key}="${name}" content="${escapeHtml(content)}">\n` : '';
  return (
    '<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(site.csp)}">\n` +
    `<title>${escapeHtml(title)}</title>\n` +
    meta('description', description) +
    meta('robots', page.noindex ? 'noindex' : undefined) +
    (page.canonical ? `<link rel="canonical" href="${escapeHtml(page.canonical)}">\n` : '') +
    (page.alternates ?? [])
      .map(
        (alt) =>
          `<link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}">\n`,
      )
      .join('') +
    meta('og:type', 'article', 'property') +
    meta('og:title', page.title, 'property') +
    meta('og:description', description, 'property') +
    meta('og:site_name', site.name, 'property') +
    meta('og:url', page.canonical, 'property') +
    (site.social
      ? meta('og:image', site.social, 'property') +
        meta('og:image:alt', site.name, 'property') +
        meta('twitter:image', site.social) +
        meta('twitter:card', 'summary_large_image')
      : meta('twitter:card', 'summary')) +
    `<link rel="alternate" type="text/markdown" href="${escapeHtml(page.markdownUrl)}">\n` +
    (site.favicon
      ? `<link rel="icon" href="${escapeHtml(site.favicon)}">\n`
      : '<link rel="icon" href="data:,">\n') +
    (site.assets.preload ?? [])
      .map(
        (font) => `<link rel="preload" href="${escapeHtml(font)}" as="font" type="font/woff2" crossorigin>\n`,
      )
      .join('') +
    `<script src="${escapeHtml(site.assets.themeInit)}"></script>\n` +
    site.assets.css.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">\n`).join('') +
    (page.themeHref ? `<link rel="stylesheet" href="${escapeHtml(page.themeHref)}">\n` : '') +
    '</head>\n'
  );
}

function brand(site: SiteModel): string {
  const image = (src: string, className: string) =>
    `<img class="dx-logo ${className}" src="${escapeHtml(src)}" alt="${escapeHtml(site.name)}">`;
  const content = site.logo
    ? site.logo.dark
      ? image(site.logo.light, 'docs-only-light') + image(site.logo.dark, 'docs-only-dark')
      : image(site.logo.light, '')
    : `<span class="dx-mark" aria-hidden="true">${escapeHtml(site.name.charAt(0).toUpperCase())}</span><span>${escapeHtml(site.name)}</span>`;
  return `<a class="dx-brand" href="${escapeHtml(site.basePath)}">${content}</a>`;
}

function versionMenu(page: PageModel): string {
  if (page.versions.length < 2) return '';
  const current = page.versions.find((v) => v.current);
  const items = page.versions
    .map(
      (v) =>
        `<a class="ds-menu-item" href="${escapeHtml(v.href)}"${v.current ? ' aria-current="true"' : ''}>` +
        `<span>${escapeHtml(v.label)}</span>` +
        (v.latest ? '<span class="ds-badge ds-badge--info">Latest</span>' : '') +
        (v.status ? `<span class="t-meta">${escapeHtml(v.status)}</span>` : '') +
        '</a>',
    )
    .join('');
  return (
    `<details class="dx-menu dx-version"><summary class="ds-btn ds-btn--ghost ds-btn--sm" aria-label="Version: ${escapeHtml(current?.label ?? '')}">${escapeHtml(current?.label ?? '')}${iconSvg('chevron-down', { class: 'ds-icon--sm' })}</summary>` +
    `<div class="ds-menu" data-open="true"><p class="ds-menu-label">Version</p>${items}</div></details>`
  );
}

/**
 * The language switcher: plain links in a menu that opens without JavaScript, like the
 * version menu. It leads to the same page in the chosen language, or to that language's
 * home when the page is not written in it.
 */
function languageMenu(page: PageModel): string {
  const languages = page.languages ?? [];
  if (languages.length < 2) return '';
  const current = languages.find((l) => l.current);
  const items = languages
    .map(
      (l) =>
        `<a class="ds-menu-item" href="${escapeHtml(l.href)}" hreflang="${escapeHtml(l.hreflang)}"${l.current ? ' aria-current="true"' : ''}>` +
        `<span>${escapeHtml(l.label)}</span>` +
        (l.exists ? '' : '<span class="t-meta">Home</span>') +
        '</a>',
    )
    .join('');
  return (
    `<details class="dx-menu dx-language"><summary class="ds-btn ds-btn--ghost ds-btn--sm" aria-label="Language: ${escapeHtml(current?.label ?? '')}">${escapeHtml(current?.label ?? '')}${iconSvg('chevron-down', { class: 'ds-icon--sm' })}</summary>` +
    `<div class="ds-menu" data-open="true"><p class="ds-menu-label">Language</p>${items}</div></details>`
  );
}

function searchButton(site: SiteModel): string {
  if (!site.features.search) return '';
  return (
    `<button type="button" class="ds-btn ds-btn--secondary ds-btn--sm dx-search-btn" data-search-open aria-keyshortcuts="Meta+K Control+K /">` +
    `<span class="dx-search-text">${iconSvg('search', { class: 'ds-icon--sm' })}<span class="dx-search-label">Search</span></span><kbd class="ds-kbd" aria-hidden="true">⌘K</kbd></button>`
  );
}

function navbar(site: SiteModel, page: PageModel, search: string): string {
  const links = site.navbar.links
    .map((l) => `<a href="${escapeHtml(safeUrl(l.href))}">${escapeHtml(l.label)}</a>`)
    .join('');
  const primary = site.navbar.primary
    ? `<a class="ds-btn ds-btn--primary ds-btn--sm dx-primary" href="${escapeHtml(safeUrl(site.navbar.primary.href))}">${escapeHtml(site.navbar.primary.label)}</a>`
    : '';
  const ask = site.features.assistant
    ? `<button type="button" class="ds-btn ds-btn--secondary ds-btn--sm" data-ask-open>${iconSvg('message', { class: 'ds-icon--sm' })}<span class="dx-search-label">Ask</span></button>`
    : '';
  return (
    '<header class="dx-top"><div class="dx-top-in">' +
    `<button type="button" class="ds-btn ds-btn--ghost ds-btn--icon dx-menu-btn" data-drawer-toggle aria-controls="sidebar" aria-expanded="false" aria-label="Open navigation">${iconSvg('menu')}</button>` +
    brand(site) +
    versionMenu(page) +
    languageMenu(page) +
    (links ? `<nav class="dx-links" aria-label="Site">${links}</nav>` : '') +
    '<span class="ds-spacer"></span>' +
    search +
    ask +
    primary +
    readingSettings() +
    '</div></header>'
  );
}

/** On small screens the top bar's links move into the menu, so nothing is lost. */
function mobileLinks(site: SiteModel): string {
  const links = [...site.navbar.links, ...(site.navbar.primary ? [site.navbar.primary] : [])];
  if (!links.length) return '';
  return `<div class="dx-nav-group dx-mobile-links">${links
    .map((l) => `<a class="dx-nav-link" href="${escapeHtml(safeUrl(l.href))}">${escapeHtml(l.label)}</a>`)
    .join('')}</div>`;
}

/** Choices a reader makes once and keeps on this device. */
function readingSettings(): string {
  const group = (label: string, name: string, options: [string, string][]) =>
    `<fieldset><legend>${label}</legend><div class="ds-segmented">${options
      .map(
        ([value, text]) =>
          `<label><input type="radio" name="${name}" value="${value}"><span>${text}</span></label>`,
      )
      .join('')}</div></fieldset>`;
  return (
    '<details class="dx-menu dx-settings"><summary class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon" aria-label="Aa: reading settings" title="Reading settings"><span class="dx-aa">Aa</span></summary>' +
    '<div class="ds-menu" data-open="true" data-align="right">' +
    group('Theme', 'docs-theme', [
      ['light', 'Light'],
      ['system', 'System'],
      ['dark', 'Dark'],
    ]) +
    group('Text size', 'docs-text', [
      ['small', 'Small'],
      ['normal', 'Default'],
      ['large', 'Large'],
    ]) +
    group('Line spacing', 'docs-leading', [
      ['normal', 'Default'],
      ['relaxed', 'Relaxed'],
    ]) +
    '</div></details>'
  );
}

/** Above the title: where you are, and one button for everything you can do with the page. */
function bar(site: SiteModel, page: PageModel): string {
  const crumbs = page.layout === 'plain' ? '' : CHROME_MARKERS.breadcrumbs;
  return `<div class="dx-bar">${crumbs}${page.actions === false ? '' : actions(site, page)}</div>`;
}

function actions(site: SiteModel, page: PageModel): string {
  const items: string[] = [];
  if (site.features.openIn) {
    items.push(`<a class="ds-menu-item" href="${escapeHtml(page.markdownUrl)}">View as Markdown</a>`);
    for (const [id, label] of [
      ['claude', 'Claude'],
      ['chatgpt', 'ChatGPT'],
      ['cursor', 'Cursor'],
    ])
      items.push(`<button type="button" class="ds-menu-item" data-open-in="${id}">Open in ${label}</button>`);
  }
  if (site.features.mcpUrl)
    items.push(
      '<button type="button" class="ds-menu-item" data-dialog-open="connect">Connect an agent</button>',
    );
  if (page.editUrl)
    items.push(`<a class="ds-menu-item" href="${escapeHtml(safeUrl(page.editUrl))}">Edit this page</a>`);

  const copy = site.features.copyPage
    ? `<button type="button" class="ds-btn ds-btn--secondary ds-btn--sm" data-copy-page>${iconSvg('copy', { class: 'ds-icon--sm' })}<span>Copy page</span></button>`
    : '';
  const menu = items.length
    ? `<details class="dx-menu"><summary class="ds-btn ds-btn--secondary ds-btn--sm${copy ? ' ds-btn--icon' : ''}"${copy ? ' aria-label="More page actions"' : ''}>${copy ? '' : 'Page actions'}${iconSvg('chevron-down', { class: 'ds-icon--sm' })}</summary>` +
      `<div class="ds-menu" data-open="true" data-align="right">${items.join('')}</div></details>`
    : '';
  return copy || menu ? `<div class="dx-actions ds-btn-group">${copy}${menu}</div>` : '';
}

const shortDate = (date: Date) =>
  date.toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Under the title: how fresh the page is and how long it takes to read. */
function byline(page: PageModel): string {
  const minutes = Math.max(1, Math.round(page.words / 220));
  const date = page.updatedAt ? new Date(page.updatedAt) : null;
  const updated = date
    ? `<span>Updated <time datetime="${date.toISOString()}">${shortDate(date)}</time></span>`
    : '';
  return `<p class="dx-byline">${updated}${checkMark(page.checked)}<span>${minutes} min read</span></p>`;
}

/** A pip for a page's check: solid with a tick when it still holds, a warning ring when not. */
function checkMark(checked: PageModel['checked']): string {
  if (!checked) return '';
  const day = shortDate(new Date(`${checked.at}T00:00:00Z`));
  const label = checked.stale
    ? `Not checked since it changed. Last checked by ${checked.by} on ${day}.`
    : `Checked by ${checked.by} on ${day}.`;
  const pip = checked.stale ? 'stale' : 'verified';
  const short = checked.stale ? 'Needs re-check' : 'Checked';
  return (
    `<span class="dx-check" title="${escapeHtml(label)}">` +
    `<span class="ds-pip ds-pip--${pip}" aria-hidden="true"></span>` +
    `<span aria-hidden="true">${short}</span>` +
    `<span class="ds-sr-only">${escapeHtml(label)}</span>` +
    '</span>'
  );
}

const tocLinks = (headings: Heading[]) => {
  const top = Math.min(...headings.map((h) => h.depth));
  return headings
    .map(
      (h) =>
        `<a${attributes({ href: `#${h.id}`, class: h.depth > top ? 'sub' : null })}>${escapeHtml(h.text)}</a>`,
    )
    .join('');
};

function tocFoot(page: PageModel): string {
  const edit = page.editUrl
    ? `<a href="${escapeHtml(safeUrl(page.editUrl))}">${iconSvg('pencil', { class: 'ds-icon--sm' })}Edit this page</a>`
    : '';
  return `<div class="dx-toc-foot">${edit}<a href="#main">Back to top</a></div>`;
}

/** At the foot: who wrote the page and where to change it. */
function updated(site: SiteModel, page: PageModel): string {
  // A build served by the server can take a suggestion itself, at /_suggest; the one sign
  // of such a build in the page model is that search runs on the server. A static site has
  // nowhere to send it, so it links to the repository when one is configured.
  const suggest = site.assets.searchOnServer
    ? `/_suggest?path=${encodeURIComponent(page.route)}`
    : page.editUrl
      ? safeUrl(page.editUrl)
      : undefined;
  if (page.actions === false || (!page.authors.length && !suggest)) return '';
  const edit = suggest
    ? `<a href="${escapeHtml(suggest)}">Suggest a change to this page</a>`
    : '<span></span>';
  const people = page.authors
    .map((a) =>
      a.avatar
        ? `<img class="ds-avatar" src="${escapeHtml(a.avatar)}" alt="${escapeHtml(a.name)}" title="${escapeHtml(a.name)}" width="22" height="22" loading="lazy">`
        : `<span class="ds-avatar" role="img" aria-label="${escapeHtml(a.name)}" title="${escapeHtml(a.name)}">${escapeHtml(initials(a.name))}</span>`,
    )
    .join('');
  return `<div class="dx-updated">${edit}<span class="ds-avatars">${people}</span></div>`;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join('')
    .toUpperCase();

function footer(site: SiteModel): string {
  if (!site.footer.text && !site.footer.links.length) return '';
  const links = site.footer.links
    .map((l) => `<a href="${escapeHtml(safeUrl(l.href))}">${escapeHtml(l.label)}</a>`)
    .join('');
  return `<footer class="dx-footer"><span>${escapeHtml(site.footer.text ?? '')}</span><nav aria-label="Footer">${links}</nav></footer>`;
}

function dialogs(site: SiteModel): string {
  const close = `<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon" data-dialog-close aria-label="Close">${iconSvg('x')}</button>`;
  let out = '';
  if (site.features.search)
    out +=
      `<dialog class="ds-dialog ds-cmd" id="search" aria-label="Search the docs">` +
      `<div class="ds-cmd-input">${iconSvg('search')}<input type="text" role="combobox" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off" spellcheck="false">${close}</div>` +
      `<div class="docs-search-filters" hidden></div>` +
      `<div class="ds-cmd-list" id="search-results" role="listbox" aria-label="Results"></div>` +
      `<div class="ds-cmd-foot"><span><kbd class="ds-kbd">↑</kbd> <kbd class="ds-kbd">↓</kbd> to move</span><span><kbd class="ds-kbd">↵</kbd> to open</span><span><kbd class="ds-kbd">Esc</kbd> to close</span></div></dialog>\n`;
  if (site.features.assistant)
    out +=
      `<dialog class="ds-dialog ds-dialog--wide" id="ask" aria-labelledby="ask-title">` +
      `<div class="ds-dialog-head ds-row"><h2 class="t-h4" id="ask-title">Ask the docs</h2><span class="ds-spacer"></span>${close}</div>` +
      `<div class="docs-ask-body" aria-live="polite"><p class="ds-muted">Answers come only from this documentation, with links to the source. If it is not covered, you will be told.</p></div>` +
      `<form class="docs-ask-form"><label class="ds-sr-only" for="ask-input">Your question</label><input id="ask-input" class="ds-input" placeholder="Ask a question" autocomplete="off" maxlength="2000" required><button class="ds-btn ds-btn--primary" type="submit">Ask</button></form></dialog>\n`;
  if (site.features.mcpUrl)
    out +=
      `<dialog class="ds-dialog ds-dialog--wide" id="connect" aria-labelledby="connect-title">` +
      `<div class="ds-dialog-head ds-row"><h2 class="t-h4" id="connect-title">Connect an agent</h2><span class="ds-spacer"></span>${close}</div>` +
      `<div class="ds-dialog-body docs-connect"><p>These docs are available to coding agents over MCP, at <code class="ds-inline-code">${escapeHtml(site.features.mcpUrl)}</code>.</p>` +
      `<p class="ds-row"><a class="ds-btn ds-btn--secondary" data-install="cursor">Add to Cursor</a><a class="ds-btn ds-btn--secondary" data-install="vscode">Add to VS Code</a></p>` +
      `<p>Claude Code:</p><pre class="docs-command" data-install="claude"></pre></div></dialog>\n`;
  return out;
}
