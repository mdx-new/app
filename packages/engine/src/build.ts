/** Builds a project into a static website and the bundle the server publishes. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { canRead, PUBLIC_READER } from '@mdxnew/access-policy';
import {
  BUNDLE_FORMAT,
  type Diagnostic,
  type Manifest,
  type ManifestPage,
  type NavItem,
  type Theme,
} from '@mdxnew/content-model';
import {
  agentSkillsIndex,
  agentsMd,
  escapeHtml,
  fillChrome,
  hasIcon,
  type ImageInfo,
  llmsFullTxt,
  llmsTxt,
  type PageModel,
  renderDocument,
  type SiteModel,
  SLOT_NAMES,
  type Slots,
  sitemapXml,
  skillMd,
  skillName,
  visibleNav,
} from '@mdxnew/renderer';
import { buildIndex, type IndexedPage, type Partition } from '@mdxnew/search';
import { accentProblems, type FontRole, type FontUrls, PRESETS, themeCss } from '@mdxnew/theme';
import { type AssemblyEntry, readAssemblyCache } from './assembly.ts';
import { sanitizeSvg } from './assets.ts';
import { type CachedRecord, type Content, differsBetween, type PageEntry } from './content.ts';
import { runExamples } from './examples.ts';
import { dayOf } from './git.ts';
import { type OptimizedImage, optimizeImage } from './images.ts';
import { withBase } from './links.ts';
import { openContent } from './open.ts';
import { diskOutput, type Output } from './output.ts';
import {
  type PageRenderer,
  pageRenderer,
  type RenderedPage,
  type RenderedVariant,
  siteMapOf,
} from './pages.ts';
import { loadPlugins } from './plugins.ts';
import { printDocument, printOrder } from './print.ts';
import { isInside, loadProject, type Project, sha256 } from './project.ts';
import { loadComponent, type StaticComponent } from './repo-code.ts';
import { contentSecurityPolicy, file, type OutputFile, siteAssets } from './site-assets.ts';
import { TOOL_FINGERPRINT } from './tool.ts';

export interface BuildOptions {
  root: string;
  /** Where to write. Ignored when `output` is given. */
  outDir?: string;
  cacheDir?: string;
  output?: Output;
  /** Overrides the site's `basePath`, for a build that knows where it will be served. */
  basePath?: string;
  /** Whether components, layout replacements and plugins from the repository may run. */
  trusted?: boolean;
  /** "server" turns on the features only a running server can provide. */
  target?: 'static' | 'server';
  /** For writing: every audience is shown and scripts are left readable. */
  development?: boolean;
  /** Extra head scripts, used by the development server for live reload. */
  extraScripts?: OutputFile[];
  /** Used to download API descriptions given as web addresses. */
  fetch?: typeof fetch;
}

export interface BuildResult {
  manifest: Manifest;
  diagnostics: Diagnostic[];
  stats: { pages: number; rendered: number; reused: number; assembled: number; milliseconds: number };
}

/**
 * The moment this build counts as taking place.
 *
 * Normally that is the clock, and the manifest records when the build ran. Set
 * `SOURCE_DATE_EPOCH` (whole seconds since 1970, the reproducible-builds convention) to
 * pin it instead: the same source tree then writes byte-identical files, so a release
 * archive can be checked by rebuilding it and a build can be compared across machines.
 * Only the manifest's time, the `security.txt` expiry and the record of written files
 * depend on the clock; everything else follows the content.
 */
function buildTime(): number {
  const pinned = process.env.SOURCE_DATE_EPOCH;
  if (pinned === undefined) return Date.now();
  // Digits only: a stray space, a minus sign or a decimal would otherwise read as a number.
  if (!/^\d+$/.test(pinned)) {
    throw new Error(`SOURCE_DATE_EPOCH must be whole seconds since 1970, as in 1700000000, not "${pinned}".`);
  }
  return Number(pinned) * 1000;
}

export async function build(options: BuildOptions): Promise<BuildResult> {
  const started = Date.now();
  const builtAt = buildTime();
  const project = loadProject(options.root, { basePath: options.basePath });
  const { config } = project;
  const cacheDir = options.cacheDir ?? path.join(project.root, '.docs-cache');
  mkdirSync(cacheDir, { recursive: true });
  const output = options.output ?? diskOutput(options.outDir ?? path.join(project.root, 'dist'));
  const trusted = options.trusted ?? true;
  const diagnostics: Diagnostic[] = [];

  const plugins = await loadPlugins(project, cacheDir, trusted, diagnostics);
  const records = readRecordCache(cacheDir);
  const generated = (
    await Promise.all(plugins.plugins.map((p) => p.pages?.({ root: project.root }) ?? []))
  ).flat();
  const content = await openContent(project, { cache: records.cache, generated, fetch: options.fetch });
  records.save();
  diagnostics.push(...content.diagnostics);
  // Only when the project asks for it, and never for a server build.
  diagnostics.push(...(await runExamples(content, { target: options.target, untrusted: !trusted })));

  const custom = await loadRepoComponents(project, cacheDir, trusted, diagnostics);
  const slots = await loadSlots(project, cacheDir, trusted, diagnostics);
  const icons = loadIcons(project);
  applyNavIcons(content, icons, diagnostics);

  // ---- 1. draw page bodies -------------------------------------------------------------

  const images = new Map<string, OptimizedImage>();
  const prepare = async () => {
    for (const asset of content.assets.all()) {
      const url = withBase(project, asset.route);
      if (images.has(url)) continue;
      const optimized = await optimizeImage(asset, cacheDir, (route) => withBase(project, route));
      images.set(url, optimized ?? { info: { width: 0, height: 0, sources: [] }, copies: [] });
    }
  };
  // Everything that changes how a page's content comes out. The page cache and the
  // assembly cache both key on it.
  const renderFingerprint = sha256(
    JSON.stringify([
      TOOL_FINGERPRINT,
      project.fingerprint,
      plugins.fingerprint,
      custom.fingerprint,
      trusted,
      [...icons],
    ]),
  );
  const render = pageRenderer({
    content,
    plugins,
    cacheDir,
    icons,
    fingerprint: renderFingerprint,
    prepare,
    renderOptions: {
      image: (url): ImageInfo | undefined => {
        const info = images.get(url)?.info;
        return info?.width ? info : undefined;
      },
      custom: (name, props, childrenHtml) => {
        const component = custom.components.get(name);
        if (!component) return undefined;
        try {
          return component({ ...props, childrenHtml });
        } catch (error) {
          diagnostics.push({
            severity: 'error',
            code: 'component',
            file: `components/${name}`,
            message: `<${name}> failed while drawing: ${(error as Error).message}`,
          });
          return '';
        }
      },
    },
  });

  const manifestPages: ManifestPage[] = [];
  const publicPages: { page: PageEntry; markdown: string }[] = [];
  // The print copy: one section per public page, kept as each page is drawn so that
  // nothing is drawn twice. It is joined once, after the loop.
  const printSections = new Map<string, { title: string; body: string }>();
  const indexed: IndexedPage[] = [];
  const { summary: summaries, drawn } = await drawPages(
    content,
    render,
    { development: options.development ?? false, print: config.print },
    diagnostics,
    indexed,
    publicPages,
    printSections,
  );

  // ---- 2. files shared by every page -------------------------------------------------

  const branding = brandFiles(project, content, diagnostics);
  for (const message of accentProblems(project.theme))
    diagnostics.push({ severity: 'warning', code: 'low-contrast', file: 'theme.json', message });
  const shared = await siteAssets({
    theme: project.theme,
    fonts: branding.fonts.urls,
    classes: [...summaries.classes, ...custom.classes, ...slots.classes],
    mermaid: summaries.mermaid,
    minify: !options.development,
  });
  const server = options.target === 'server';
  const csp = contentSecurityPolicy(config.analytics);
  const site: SiteModel = {
    name: config.name,
    description: config.description,
    language: config.language,
    basePath: config.basePath,
    url: config.url,
    logo: branding.logo,
    favicon: branding.favicon,
    social: branding.social,
    navbar: config.navbar,
    footer: config.footer,
    appearance: project.theme.appearance,
    features: {
      search: true,
      assistant: server && config.assistant,
      copyPage: config.agents.copyPage,
      openIn: config.agents.openIn,
      // Both agent addresses sit at the root of the documentation host, not under the
      // base path, because the server registers them before it knows which project it is
      // serving. A base path would make the address in the page wrong.
      mcpUrl: config.agents.mcpUrl ?? (server ? '/_mcp' : undefined),
      askUrl: server && config.assistant ? '/_ask' : undefined,
    },
    analytics: config.analytics,
    assets: {
      css: [withBase(project, shared.css), ...branding.css.map((f) => withBase(project, f.path))],
      themeInit: withBase(project, shared.themeInit),
      preload: shared.preload.map((font) => withBase(project, font)),
      js: withBase(project, shared.js),
      mermaid: shared.mermaid ? withBase(project, shared.mermaid) : '',
      scripts: [...branding.js, ...(options.extraScripts ?? [])].map((f) => withBase(project, f.path)),
      // A running server answers searches itself; a static site searches in the browser.
      search: withBase(project, server ? '/_search' : '/_docs/search/index.json'),
      searchOnServer: server,
      searchScript: withBase(project, shared.search),
    },
    csp,
  };

  // ---- 3. assemble pages ---------------------------------------------------------------

  const restricted =
    content.pages.some((p) => p.access.length > 0) ||
    summaries.blockRestricted ||
    content.assets.all().some((a) => a.access.length > 0);
  const visible = (items: NavItem[]) =>
    options.development ? items : visibleNav(items, (access) => canRead(access, PUBLIC_READER));
  const publicNav = Object.fromEntries(content.versions.map((v) => [v.id, visible(content.nav[v.id]!)]));
  // A page's sidebar comes from its own language's tree.
  const navOf = (page: PageEntry): NavItem[] =>
    page.language === content.defaultLanguage
      ? content.nav[page.version]!
      : (content.languageNav[page.language]?.[page.version] ?? []);
  const publicNavOf = (page: PageEntry): NavItem[] =>
    page.language === content.defaultLanguage
      ? publicNav[page.version]!
      : visible(content.languageNav[page.language]?.[page.version] ?? []);

  const siteMap = siteMapOf(content);
  // The same for every page, so it is serialised once rather than once per page.
  const siteJson = JSON.stringify(site);
  // The navigations and the site model are large and the same for many pages, so each
  // is hashed once per language and version instead of once per page.
  const siteHash = sha256(siteJson);
  const navHash = new Map<string, string>();
  const publicNavHash = new Map<string, string>();
  for (const page of content.pages) {
    const key = `${page.language}\0${page.version}`;
    if (navHash.has(key)) continue;
    navHash.set(key, sha256(JSON.stringify(navOf(page))));
    publicNavHash.set(key, sha256(JSON.stringify(publicNavOf(page))));
  }
  // Layout replacements are functions without a fingerprint, so a build using them
  // cannot prove a finished page is unchanged: it assembles every page again. While
  // writing for the development server the output is held in memory, so nothing can be
  // skipped and the cache would only cost time.
  const assemblies =
    options.development || Object.keys(slots.slots).length ? null : readAssemblyCache(cacheDir);
  let assembled = 0;

  // Pages whose look differs from the site's share one small stylesheet per look, so a
  // section with its own colours never repeats the whole theme on every page.
  const baseThemeCss = themeCss(project.theme, branding.fonts.urls);
  const themeFiles = new Map<string, OutputFile>();
  const themeHrefs = new Map<string, string | undefined>();
  const themeHref = (page: PageEntry): string | undefined => {
    if (themeHrefs.has(page.themeKey)) return themeHrefs.get(page.themeKey);
    const css = pageThemeCss(project.theme, page.theme, baseThemeCss, branding.fonts.urls);
    let href: string | undefined;
    if (css) {
      const path = `/_docs/theme-${sha256(css).slice(0, 10)}.css`;
      if (!themeFiles.has(path)) themeFiles.set(path, file(path, css, 'text/css; charset=utf-8'));
      href = withBase(project, path);
    }
    themeHrefs.set(page.themeKey, href);
    return href;
  };

  // A blob's address is its content, so once one is known to be on disk there is no need
  // to ask again for every page that shares it.
  const checkedBlobs = new Set<string>();

  for (const item of drawn) {
    const page = item.page;
    // Worked out even when the page is reused, so its stylesheet is still written.
    const themeLink = themeHref(page);
    const variants: ManifestPage['variants'] = {};
    const shownStatically = options.development || page.access.length === 0;
    // The static site shows what everyone may see; while writing, it shows everything.
    const staticLabel = options.development ? item.labels.at(-1)! : 'public';

    const key = assemblyKeyOf({
      renderFingerprint,
      page,
      content,
      siteHash,
      siteMap,
      navHash: navHash.get(`${page.language}\0${page.version}`)!,
      publicNavHash: publicNavHash.get(`${page.language}\0${page.version}`)!,
      // The files the page uses: their stamps catch an image or include that changed
      // while the page's own source did not.
      references: item.references.map((r) => [r.file, r.restriction, r.stamp]),
      restricted,
      development: options.development ?? false,
      shownStatically,
      staticLabel,
    });
    const saved = reusableAssembly(
      assemblies?.get(page, key),
      item.labels,
      shownStatically,
      output,
      page,
      checkedBlobs,
    );

    if (saved) {
      assembled++;
      Object.assign(variants, saved.variants);
    } else {
      // Nothing could be reused, so this page is drawn again; its page cache answers
      // unless it changed too, in which case only this page is drawn from source.
      const { rendered } = await render(page);
      const staticVariant = shownStatically
        ? rendered.variants.find((v) => v.label === staticLabel)
        : undefined;
      const entry: AssemblyEntry = { key, variants: {} };
      for (const variant of rendered.variants) {
        const model = pageModel(content, page, variant, themeLink);
        const html = renderDocument(site, model, slots.slots);
        const chrome = { route: page.route, basePath: config.basePath };
        // With private content the server fills in navigation for each reader.
        const bundled = restricted ? html : fillChrome(html, { ...chrome, nav: navOf(page) });
        entry.variants[variant.label] = { html: output.blob(bundled), md: output.blob(variant.markdown) };
        variants[variant.label] = entry.variants[variant.label]!;

        if (variant === staticVariant) {
          // With no private content the two navigations are usually the same tree,
          // and filling the frame twice for every page would be wasted work.
          const navKey = `${page.language}\0${page.version}`;
          const publicHtml =
            !restricted && publicNavHash.get(navKey) === navHash.get(navKey)
              ? bundled
              : fillChrome(html, { ...chrome, nav: publicNavOf(page) });
          entry.static = {
            html: output.site(htmlPath(page.route), publicHtml),
            md: output.site(markdownPath(page.route), variant.markdown),
          };
        }
      }
      assemblies?.set(page, entry);
    }

    manifestPages.push({
      route: page.route,
      source: page.source,
      version: page.version,
      title: page.title,
      description: page.description,
      access: page.access,
      blockAudiences: item.blockAudiences,
      variants,
    });
  }
  assemblies?.save();

  // ---- 4. the other files ----------------------------------------------------------------

  const assetFiles: OutputFile[] = content.assets.all().flatMap((asset) => {
    const optimized = images.get(withBase(project, asset.route));
    return [asset, ...(optimized?.copies ?? [])].map((f) => file(f.route, f.content, f.type, asset.access));
  });
  const rootFiles = [
    ...agentFiles(project, content, publicNav, publicPages),
    ...discoveryFiles(project, content, publicPages, builtAt),
    ...(config.print
      ? [
          file(
            '/print.html',
            printCopy(site, printSections, content.versions, publicNav),
            'text/html; charset=utf-8',
          ),
        ]
      : []),
    ...plugins.plugins.flatMap((plugin) =>
      (plugin.files?.({ pages: publicPages.map((p) => pageInfo(p.page)) }) ?? []).map((f) =>
        file(f.path, f.content, f.type),
      ),
    ),
  ];
  const files = [
    ...shared.files,
    ...themeFiles.values(),
    ...branding.css,
    ...branding.js,
    ...branding.fonts.files,
    ...(options.extraScripts ?? []),
    ...assetFiles,
    ...rootFiles,
  ];

  const manifestFiles = files.map((f) => {
    if (options.development || f.access.length === 0) output.site(f.path, f.content);
    return { path: f.path, hash: output.blob(f.content), type: f.type, access: f.access };
  });

  const missing = notFoundPage(project, content, site);
  const chrome = { route: '/404', basePath: site.basePath };
  const filledMissing = fillChrome(missing, { ...chrome, nav: publicNav[content.defaultVersion]! });
  output.site('/404.html', filledMissing);
  // With private content the server fills in the navigation for each reader.
  manifestFiles.push({
    path: '/404.html',
    hash: output.blob(restricted ? missing : filledMissing),
    type: 'text/html; charset=utf-8',
    access: [],
  });

  const search = writeSearch(output, buildIndex(indexed, config.language), options.development ?? false);

  writeStaticExtras(output, project, content, csp);

  const manifest: Manifest = {
    format: BUNDLE_FORMAT,
    name: config.name,
    description: config.description,
    basePath: config.basePath,
    url: config.url ?? null,
    commit: content.git.commit,
    branch: content.git.branch,
    builtAt,
    audiences: config.audiences,
    restricted,
    defaultVersion: content.defaultVersion,
    versions: content.versions.map(({ id, label, status, archived }) => ({ id, label, status, archived })),
    nav: content.nav,
    pages: manifestPages,
    files: manifestFiles,
    redirects: content.redirects,
    search,
    csp,
    features: { assistant: server && config.assistant },
    language: config.language,
  };
  output.finish(manifest);

  return {
    manifest,
    diagnostics: unique(diagnostics),
    stats: {
      pages: content.pages.length,
      rendered: summaries.rendered,
      reused: content.pages.length - summaries.rendered,
      assembled,
      milliseconds: Date.now() - started,
    },
  };
}

/** What the assembly pass still needs from a drawn page, without its drawn text. */
interface DrawnPage {
  page: PageEntry;
  /** Labels of the audience variants, in drawing order. */
  labels: string[];
  blockAudiences: string[];
  /** The files the page used, with their stamps: part of the assembly key. */
  references: RenderedPage['references'];
}

/**
 * Draws every page once and keeps only what the later passes need from each: the labels
 * of its variants, its references, its search sections and the two texts that go into the
 * print copy and the agent files. The drawn HTML is not kept, so a large site never holds
 * every rendered page in memory; when assembly cannot reuse a page it draws that one page
 * again (which reads its page cache, not its source). It also fills the search list, the
 * public page list and the print sections, so nothing is drawn twice for them.
 */
async function drawPages(
  content: Content,
  render: PageRenderer,
  options: { development: boolean; print: boolean },
  diagnostics: Diagnostic[],
  indexed: IndexedPage[],
  publicPages: { page: PageEntry; markdown: string }[],
  printSections: Map<string, { title: string; body: string }>,
) {
  const summary = { classes: new Set<string>(), mermaid: false, blockRestricted: false, rendered: 0 };
  const drawn: DrawnPage[] = [];
  for (const page of content.pages) {
    const { rendered, reused } = await render(page);
    if (!reused) summary.rendered++;
    diagnostics.push(...rendered.diagnostics);
    summary.blockRestricted ||= rendered.blockAudiences.length > 0;
    for (const variant of rendered.variants) {
      summary.mermaid ||= variant.mermaid;
      for (const name of variant.classes) summary.classes.add(name);
    }

    // The static site shows what everyone may see; while writing, it shows everything.
    const shownStatically = options.development || page.access.length === 0;
    const staticLabel = options.development ? rendered.variants.at(-1)!.label : 'public';
    const staticVariant = shownStatically
      ? rendered.variants.find((v) => v.label === staticLabel)
      : undefined;
    if (staticVariant && page.access.length === 0 && !page.hidden)
      publicPages.push({ page, markdown: staticVariant.markdown });
    // The print copy is a public document: only pages everyone may read, and only the
    // copy of them that leaves out blocks for other audiences.
    const publicVariant = rendered.variants.find((v) => v.label === 'public');
    if (options.print && publicVariant && page.access.length === 0 && !page.hidden)
      printSections.set(page.route, { title: page.title, body: publicVariant.body });

    const { version, language, route, title, description, tags, access } = page;
    indexed.push({
      version,
      language,
      route,
      title,
      description,
      tags,
      access,
      sections: rendered.sections,
    });
    drawn.push({
      page,
      labels: rendered.variants.map((v) => v.label),
      blockAudiences: rendered.blockAudiences,
      references: rendered.references,
    });
  }
  return { summary, drawn };
}

const htmlPath = (route: string) => (route === '/' ? '/index.html' : `${route}/index.html`);
const markdownPath = (route: string) => (route === '/' ? '/index.md' : `${route}.md`);

function pageInfo(page: PageEntry) {
  return { route: page.route, version: page.version, source: page.source, title: page.title };
}

/**
 * The stylesheet that changes a page's look from the site's, or '' when it does not
 * change. It holds the page's whole theme, but it is written once per distinct look, not
 * once per page, and only pages that need it load it.
 */
function pageThemeCss(base: Theme, theme: Theme, baseCss: string, fonts: FontUrls): string {
  const css = themeCss(theme, fonts);
  // The same stylesheet covers a page that only changes appearance, which is an attribute.
  if (css === baseCss) return '';
  // "geist" leaves headings alone, but the site's stylesheet may already have given them
  // the preset's serif. Choosing a font makes it the heading font too.
  if (theme.font === 'geist' && !base.font && PRESETS[base.preset].headingFont)
    return `${css}\n:root { --font-heading: var(--font-sans); }`;
  return css;
}

function pageModel(
  content: Content,
  page: PageEntry,
  variant: RenderedVariant,
  themeHref?: string,
): PageModel {
  const { project, versions, defaultVersion } = content;
  const { config } = project;
  const href = (route: string) => withBase(project, route);
  const current = versions.find((v) => v.id === page.version)!;
  const inVersion = (id: string) => content.find(id, page.key, page.language);

  // With one language none of this is written, so the page is exactly as before.
  const multilingual = content.languages.length > 1;
  const language = content.languages.find((l) => l.id === page.language) ?? content.languages[0]!;
  const defaultLanguage = content.languages.find((l) => l.default) ?? content.languages[0]!;
  const absolute = (route: string) =>
    config.url ? `${config.url.replace(/\/$/, '')}${href(route)}` : href(route);
  const languages: PageModel['languages'] = multilingual
    ? content.languages.map((entry) => {
        const other = content.find(page.version, page.key, entry.id);
        return {
          id: entry.id,
          label: entry.label,
          hreflang: entry.code,
          href: href(other?.route ?? content.home(entry.id, page.version)),
          current: entry.id === page.language,
          exists: Boolean(other),
        };
      })
    : [];
  const alternates: PageModel['alternates'] = multilingual
    ? [
        ...content.languages.flatMap((entry) => {
          const other = content.find(page.version, page.key, entry.id);
          return other ? [{ hreflang: entry.code, href: absolute(other.route) }] : [];
        }),
        ...(() => {
          const fallback =
            content.find(page.version, page.key, defaultLanguage.id) ??
            content.find(page.version, '', defaultLanguage.id);
          return fallback ? [{ hreflang: 'x-default', href: absolute(fallback.route) }] : [];
        })(),
      ]
    : [];

  const banners: PageModel['banners'] = [];
  const latest = inVersion(defaultVersion) ?? content.find(defaultVersion, '', page.language);
  if (page.version !== defaultVersion) {
    const link = latest ? ` <a href="${escapeHtml(href(latest.route))}">Read the latest version</a>.` : '';
    banners.push({
      tone: 'warning',
      html: `You are reading ${escapeHtml(current.label)}${current.archived ? ', which is archived' : ''}.${link}`,
    });
  } else {
    const different = versions
      .slice(1)
      .filter((v) => !v.archived)
      .flatMap((v) => {
        const other = inVersion(v.id);
        return other && differsBetween(versions, page, other)
          ? [`<a href="${escapeHtml(href(other.route))}">${escapeHtml(v.label)}</a>`]
          : [];
      });
    if (different.length)
      banners.push({ tone: 'info', html: `This page is different in ${different.join(', ')}.` });
  }
  if (page.deprecated) banners.push({ tone: 'warning', html: 'This page is deprecated.' });

  const canonicalRoute =
    page.version !== defaultVersion && inVersion(defaultVersion) ? latest!.route : page.route;
  const editUrl =
    config.editUrl && /\.mdx?$/.test(page.source)
      ? config.editUrl.includes('{path}')
        ? config.editUrl.replace('{path}', page.source)
        : `${config.editUrl.replace(/\/$/, '')}/${page.source}`
      : undefined;

  // A check is only shown against real history: without it the claim could not be judged.
  const check = page.record.frontMatter.checked;
  const updatedAt = page.history?.updatedAt;
  const checked =
    check && updatedAt !== undefined
      ? { by: check.by, at: check.at, stale: dayOf(updatedAt) > check.at }
      : undefined;

  return {
    route: page.route,
    version: page.version,
    title: page.title,
    description: page.description,
    body: variant.body,
    headings: variant.headings,
    toc: page.toc,
    layout: page.layout,
    updatedAt,
    authors: page.history?.authors ?? [],
    checked,
    words: page.words,
    editUrl,
    versions:
      versions.length > 1
        ? versions.map((v, index) => ({
            id: v.id,
            label: v.label,
            status: v.status ?? (v.archived ? 'Archived' : undefined),
            current: v.id === page.version,
            latest: index === 0,
            href: href((inVersion(v.id) ?? content.find(v.id, '', page.language))?.route ?? page.route),
          }))
        : [],
    language: page.language,
    lang: multilingual ? language.code : undefined,
    languages,
    alternates,
    banners,
    canonical: config.url ? `${config.url.replace(/\/$/, '')}${href(canonicalRoute)}` : undefined,
    markdownUrl: href(markdownPath(page.route)),
    mermaid: variant.mermaid,
    noindex: current.archived || page.hidden || page.access.length > 0,
    appearance: page.theme.appearance,
    themeHref,
  };
}

/**
 * An earlier assembly of this page, if everything it was made from is unchanged and
 * every file it names is still on disk. Asking the output marks those files as written,
 * so the cleanup step keeps them.
 */
function reusableAssembly(
  saved: AssemblyEntry | undefined,
  labels: string[],
  staticWanted: boolean,
  output: Output,
  page: PageEntry,
  checkedBlobs: Set<string>,
): AssemblyEntry | undefined {
  if (!saved || Object.keys(saved.variants).length !== labels.length) return undefined;
  for (const label of labels) {
    const file = saved.variants[label];
    if (!file) return undefined;
    for (const hash of [file.html, file.md]) {
      if (checkedBlobs.has(hash)) continue;
      if (!output.hasBlob(hash)) return undefined;
      checkedBlobs.add(hash);
    }
  }
  if (staticWanted) {
    if (!saved.static) return undefined;
    if (!output.hasSite(htmlPath(page.route), saved.static.html)) return undefined;
    if (!output.hasSite(markdownPath(page.route), saved.static.md)) return undefined;
  }
  return saved;
}

interface AssemblyKeyInput {
  renderFingerprint: string;
  page: PageEntry;
  content: Content;
  /** Fingerprints of the site model and both navigations, worked out once per build. */
  siteHash: string;
  siteMap: string;
  navHash: string;
  publicNavHash: string;
  /** The files the page uses, with their stamps: changing one changes what it draws. */
  references: (string | string[])[][];
  restricted: boolean;
  development: boolean;
  shownStatically: boolean;
  staticLabel: string;
}

/**
 * Everything a page's finished files depend on: the page and every version of it, the
 * site settings and shared assets, both navigations, and how private content is shown.
 * Missing one input would keep an old page after a rebuild, so this errs on the side of
 * changing too often rather than too rarely.
 */
function assemblyKeyOf(input: AssemblyKeyInput): string {
  const { page, content } = input;
  // The language switcher and the hreflang links depend on which translations exist,
  // so a page is assembled again when one is added, removed or moved.
  const translations = content.languages.map((language) => [
    language.id,
    content.find(page.version, page.key, language.id)?.route ?? content.home(language.id, page.version),
  ]);
  const versions = content.versions.map((version) => {
    const other = content.find(version.id, page.key, page.language);
    return [
      version.id,
      version.label,
      version.status ?? null,
      version.archived ?? false,
      other?.route ?? null,
      other?.fingerprint ?? null,
      content.find(version.id, '', page.language)?.route ?? null,
    ];
  });
  return sha256(
    JSON.stringify([
      input.renderFingerprint,
      page.fingerprint,
      page.themeKey,
      page.version,
      page.route,
      page.access,
      page.history ?? null,
      content.defaultVersion,
      translations,
      versions,
      input.siteMap,
      input.siteHash,
      input.navHash,
      input.publicNavHash,
      input.references,
      input.restricted,
      input.development,
      input.shownStatically,
      input.staticLabel,
    ]),
  );
}

/**
 * The print copy of the site: the public pages in navigation order, then any
 * public page the navigation does not list. Sections were kept as each page was
 * drawn, so this only arranges and joins them.
 */
function printCopy(
  site: SiteModel,
  sections: Map<string, { title: string; body: string }>,
  versions: { id: string }[],
  nav: Record<string, NavItem[]>,
): string {
  const ordered: { title: string; body: string }[] = [];
  const listed = new Set<string>();
  for (const route of printOrder(nav, versions)) {
    const section = sections.get(route);
    if (!section) continue;
    listed.add(route);
    ordered.push(section);
  }
  for (const [route, section] of sections) if (!listed.has(route)) ordered.push(section);
  return printDocument(site, ordered);
}

/** llms.txt, llms-full.txt and the agent skill files, holding only public pages. */
function agentFiles(
  project: Project,
  content: Content,
  nav: Record<string, NavItem[]>,
  pages: { page: PageEntry; markdown: string }[],
): OutputFile[] {
  const { config } = project;
  const absolute = (route: string) => `${config.url?.replace(/\/$/, '') ?? ''}${withBase(project, route)}`;
  const skillFiles = agentSkillFiles(project, content, nav, pages);
  return [
    ...skillFiles,
    ...content.versions.flatMap((version) => {
      const own = pages.filter((p) => p.page.version === version.id);
      if (!own.length) return [];
      const prefix = version.id === content.defaultVersion ? '' : `/${version.id}`;
      const index = llmsTxt({
        name: prefix ? `${config.name} (${version.label})` : config.name,
        description: config.description,
        markdownUrl: (route) => absolute(markdownPath(route)),
        nav: nav[version.id]!,
        pages: own.map(({ page }) => ({
          route: page.route,
          title: page.title,
          description: page.description,
        })),
      });
      const full = llmsFullTxt(own.map(({ page, markdown }) => ({ url: absolute(page.route), markdown })));
      return [
        file(`${prefix}/llms.txt`, index, 'text/plain; charset=utf-8'),
        file(`${prefix}/llms-full.txt`, full, 'text/plain; charset=utf-8'),
      ];
    }),
  ];
}

/**
 * skill.md, AGENTS.md and the `.well-known/agent-skills` folder: three places an agent
 * looks for "what is this documentation and how do I read it".
 *
 * A page may already own one of these addresses (a page called AGENTS, for example), so
 * each file is only written when no page has claimed it.
 */
function agentSkillFiles(
  project: Project,
  content: Content,
  nav: Record<string, NavItem[]>,
  pages: { page: PageEntry }[],
): OutputFile[] {
  const { config } = project;
  const url = config.url?.replace(/\/$/, '') ?? '';
  const version = content.defaultVersion;
  const own = pages.filter(({ page }) => page.version === version);
  if (!own.length) return [];

  const input = {
    name: config.name,
    description: config.description,
    url: url ? `${url}${withBase(project, '/').replace(/\/$/, '')}` : '',
    mcpUrl: config.agents.mcpUrl,
    nav: nav[version] ?? [],
    pages: own.map(({ page }) => ({
      route: page.route,
      title: page.title,
      description: page.description,
    })),
    versions: content.versions.map((v) => ({
      id: v.id,
      label: v.label,
      default: v.id === content.defaultVersion,
    })),
  };

  const claimed = new Set(own.map(({ page }) => markdownPath(page.route)));
  const skill = skillMd(input);
  const name = skillName(config.name);
  const files: OutputFile[] = [];
  const add = (path: string, body: string, type: string) => {
    if (claimed.has(path)) return;
    files.push(file(path, body, type));
  };
  add('/skill.md', skill, 'text/markdown; charset=utf-8');
  add('/AGENTS.md', agentsMd(input), 'text/markdown; charset=utf-8');
  add('/.well-known/agent-skills/index.json', agentSkillsIndex(input), 'application/json; charset=utf-8');
  add(`/.well-known/agent-skills/${name}/SKILL.md`, skill, 'text/markdown; charset=utf-8');
  return files;
}

/** Files for search engines and security researchers. */
function discoveryFiles(
  project: Project,
  content: Content,
  pages: { page: PageEntry }[],
  builtAt: number,
): OutputFile[] {
  const { config } = project;
  const base = config.url?.replace(/\/$/, '');
  const files: OutputFile[] = [];
  if (base) {
    // Older versions point their canonical address at the newest, so only that is listed.
    const entries = pages
      .filter(
        ({ page }) =>
          page.version === content.defaultVersion ||
          !content.find(content.defaultVersion, page.key, page.language),
      )
      .map(({ page }) => ({ url: base + withBase(project, page.route), updatedAt: page.history?.updatedAt }));
    files.push(file('/sitemap.xml', sitemapXml(entries), 'application/xml; charset=utf-8'));
  }
  const sitemap = base ? `\nSitemap: ${base}${withBase(project, '/sitemap.xml')}` : '';
  files.push(file('/robots.txt', `User-agent: *\nAllow: /${sitemap}\n`, 'text/plain; charset=utf-8'));
  if (config.security.contact) {
    const contact = /^(https?|mailto):/.test(config.security.contact)
      ? config.security.contact
      : `mailto:${config.security.contact}`;
    // Measured from the build's own time, so a pinned build writes the same expiry date.
    const expires = new Date(builtAt + 365 * 86_400_000).toISOString().slice(0, 10);
    files.push(
      file(
        '/.well-known/security.txt',
        `Contact: ${contact}\nExpires: ${expires}T00:00:00Z\nPreferred-Languages: ${config.language}\n`,
        'text/plain; charset=utf-8',
      ),
    );
  }
  return files;
}

/** What a reader sees at an address that has no page. */
function notFoundPage(project: Project, content: Content, site: SiteModel): string {
  const home = escapeHtml(site.basePath);
  return renderDocument(site, {
    route: '/404',
    version: content.defaultVersion,
    title: 'Page not found',
    description: 'There is no page at this address.',
    body: `<p><a href="${home}">Go to the home page</a>, or search the docs.</p>`,
    headings: [],
    toc: null,
    layout: 'plain',
    authors: [],
    words: 0,
    versions: [],
    banners: [],
    markdownUrl: withBase(project, '/index.md'),
    mermaid: false,
    noindex: true,
    actions: false,
  });
}

/**
 * Stores the search index in the bundle, and writes the part everyone may see (or, while
 * writing, all of it) into the static site.
 */
function writeSearch(output: Output, partitions: Partition[], everything: boolean): Manifest['search'] {
  // The public index adds the language, so the browser can keep to the reader's own.
  // The manifest keeps its older shape, which the server reads.
  const listed: { version: string; language?: string; files: Record<string, string> }[] = [];
  const bundled = partitions.map(({ version, language, requires, files }) => {
    const shown = everything || requires.length === 0;
    const hashes: Record<string, string> = {};
    const names: Record<string, string> = {};
    for (const [name, content] of Object.entries(files)) {
      hashes[name] = output.blob(content);
      if (!shown) continue;
      names[name] = `${hashes[name].slice(0, 16)}.json`;
      output.site(`/_docs/search/${names[name]}`, content);
    }
    if (shown) listed.push({ version, language, files: names });
    return { version, requires, files: hashes };
  });
  output.site('/_docs/search/index.json', JSON.stringify({ partitions: listed }));
  return bundled;
}

/** Things only a plain static host needs: redirects and headers. */
function writeStaticExtras(output: Output, project: Project, content: Content, csp: string): void {
  const routes = new Set(content.pages.map((p) => p.route));
  const lines: string[] = [];
  for (const { from, to } of content.redirects) {
    const target = to.startsWith('/') ? withBase(project, to) : to;
    lines.push(`${withBase(project, from.replace(/\*$/, '*'))} ${target.replace(/\*$/, ':splat')} 301`);
    if (from.includes('*') || routes.has(from)) continue;
    const safe = escapeHtml(target);
    output.site(
      htmlPath(from),
      `<!doctype html><meta charset="utf-8"><title>Moved</title><meta http-equiv="refresh" content="0; url=${safe}"><link rel="canonical" href="${safe}"><p>This page moved to <a href="${safe}">${safe}</a>.</p>\n`,
    );
  }
  if (lines.length) output.site('/_redirects', `${lines.join('\n')}\n`);
  // GitHub Pages runs Jekyll unless this file exists, and Jekyll hides every folder whose
  // name starts with an underscore, which would drop the styles, scripts and search index.
  output.site('/.nojekyll', '');
  output.site(
    '/_headers',
    `/*\n  Content-Security-Policy: ${csp}; frame-ancestors 'self'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`,
  );
}

// ---- repository extras ----------------------------------------------------------------

async function loadRepoComponents(
  project: Project,
  cacheDir: string,
  trusted: boolean,
  diagnostics: Diagnostic[],
) {
  const components = new Map<string, StaticComponent>();
  const hashes: string[] = [];
  const classes: string[] = [];
  for (const [name, source] of project.components) {
    classes.push(...classCandidates(source));
    if (!trusted) {
      diagnostics.push({
        severity: 'warning',
        code: 'component',
        file: `components/${path.basename(source)}`,
        message: `<${name}> is code, so it is shown as a placeholder in this build.`,
      });
      continue;
    }
    try {
      const loaded = await loadComponent(source, cacheDir);
      components.set(name, loaded.render);
      hashes.push(loaded.hash);
    } catch (error) {
      diagnostics.push({
        severity: 'error',
        code: 'component',
        file: `components/${path.basename(source)}`,
        message: (error as Error).message,
      });
    }
  }
  return { components, fingerprint: hashes.join(), classes };
}

/** Files in theme/ named after a part of the layout replace that part. */
async function loadSlots(project: Project, cacheDir: string, trusted: boolean, diagnostics: Diagnostic[]) {
  const slots: Slots = {};
  const classes: string[] = [];
  const folder = path.join(project.root, 'theme');
  if (!existsSync(folder) || !isInside(project.root, folder)) return { slots, classes };
  for (const entry of readdirSync(folder)) {
    const match = /^(\w+)\.(tsx|jsx)$/.exec(entry);
    const name = SLOT_NAMES.find((slot) => slot === match?.[1]);
    const source = path.join(folder, entry);
    if (!match) continue;
    if (!name) {
      diagnostics.push({
        severity: 'warning',
        code: 'slot',
        file: `theme/${entry}`,
        message: `This does not replace anything. The parts are: ${SLOT_NAMES.join(', ')}.`,
      });
      continue;
    }
    if (!trusted) continue;
    classes.push(...classCandidates(source));
    try {
      const { render } = await loadComponent(source, cacheDir);
      slots[name] = (props) => render(props as unknown as Record<string, unknown>);
    } catch (error) {
      diagnostics.push({
        severity: 'error',
        code: 'slot',
        file: `theme/${entry}`,
        message: (error as Error).message,
      });
    }
  }
  return { slots, classes };
}

const classCandidates = (source: string) => readFileSync(source, 'utf8').split(/[\s"'`<>=,;()]+/);

/** SVG files in icons/ can be used by name, like built-in icons. */
function loadIcons(project: Project): Map<string, string> {
  const icons = new Map<string, string>();
  const folder = path.join(project.root, 'icons');
  if (!existsSync(folder) || !isInside(project.root, folder)) return icons;
  for (const entry of readdirSync(folder).sort()) {
    if (!entry.endsWith('.svg') || !isInside(project.root, path.join(folder, entry))) continue;
    const svg = sanitizeSvg(readFileSync(path.join(folder, entry), 'utf8'));
    icons.set(entry.slice(0, -4), `data:image/svg+xml,${encodeURIComponent(svg)}`);
  }
  return icons;
}

function applyNavIcons(content: Content, icons: Map<string, string>, diagnostics: Diagnostic[]): void {
  const reported = new Set<string>();
  const apply = (items: NavItem[]) => {
    for (const item of items) {
      if (item.icon && !item.icon.startsWith('data:')) {
        const own = icons.get(item.icon);
        if (own) item.icon = own;
        else if (!hasIcon(item.icon) && !reported.has(item.icon)) {
          reported.add(item.icon);
          diagnostics.push({
            severity: 'warning',
            code: 'unknown-icon',
            file: item.route ?? item.title,
            message: `There is no icon called "${item.icon}".`,
            hint: 'Use a Lucide icon name, or add the file to the icons/ folder.',
          });
        }
      }
      if (item.children) apply(item.children);
    }
  };
  for (const items of Object.values(content.nav)) apply(items);
  for (const byVersion of Object.values(content.languageNav))
    for (const items of Object.values(byVersion)) apply(items);
}

/** Logo, favicon, fonts and the project's own CSS and JavaScript. */
function brandFiles(project: Project, content: Content, diagnostics: Diagnostic[]) {
  const find = (setting: string, from = 'docs.config.json'): string | null => {
    const name = setting.replace(/^\//, '');
    for (const base of [project.root, project.contentDir, path.join(project.root, 'public')]) {
      const candidate = path.resolve(base, name);
      if (
        existsSync(candidate) &&
        isInside(project.root, candidate) &&
        !name.split('/').some((p) => p.startsWith('.'))
      )
        return candidate;
    }
    diagnostics.push({
      severity: 'error',
      code: 'broken-file',
      file: from,
      message: `The file "${setting}" does not exist.`,
    });
    return null;
  };
  const image = (setting: string | undefined): string | undefined => {
    if (!setting) return undefined;
    if (/^https:\/\//.test(setting)) return setting;
    const found = find(setting);
    return found ? withBase(project, content.assets.add(found, []).route) : undefined;
  };
  const code = (settings: string[], extension: 'css' | 'js', type: string): OutputFile[] =>
    settings.flatMap((setting) => {
      const found = find(setting);
      if (!found) return [];
      const source = readFileSync(found);
      return [file(`/_docs/custom.${sha256(source).slice(0, 10)}.${extension}`, source, type)];
    });

  // Font files named in theme.json, stored next to the stylesheet.
  const fonts = { urls: {} as FontUrls, files: [] as OutputFile[] };
  for (const [role, setting] of Object.entries(project.theme.fonts ?? {}) as [FontRole, string][]) {
    const found = find(setting, 'theme.json');
    if (!found) continue;
    const source = readFileSync(found);
    const extension = path.extname(found).slice(1).toLowerCase();
    const name = `fonts/${role}.${sha256(source).slice(0, 10)}.${extension}`;
    fonts.urls[role] = name;
    fonts.files.push(file(`/_docs/${name}`, source, `font/${extension}`));
  }

  const { config } = project;
  const light = image(config.logo?.light);
  // The picture a link to a page shows when it is shared. Scrapers want an absolute
  // address, so a site without `url` gets none, and is told why rather than left wondering.
  const social = image(config.socialImage);
  if (social && !/^https?:\/\//.test(social) && !config.url) {
    diagnostics.push({
      severity: 'warning',
      code: 'missing-url',
      file: 'docs.config.json',
      message: 'The share picture is left out because the site has no "url".',
      hint: 'A scraper only accepts an absolute address, as in "url": "https://docs.example.com".',
    });
  }
  return {
    fonts,
    logo: light ? { light, dark: image(config.logo?.dark) } : undefined,
    favicon: image(config.favicon),
    social: socialUrl(config.url, social),
    css: code(config.css, 'css', 'text/css; charset=utf-8'),
    js: code(config.js, 'js', 'text/javascript; charset=utf-8'),
  };
}

/** The share picture as an absolute address, which is what a scraper needs. */
function socialUrl(siteUrl: string | undefined, image: string | undefined): string | undefined {
  if (!image) return undefined;
  if (/^https?:\/\//.test(image)) return image;
  if (!siteUrl) return undefined;
  return `${siteUrl.replace(/\/$/, '')}${image}`;
}

// ---- the record cache ------------------------------------------------------------------

/**
 * Reads records.json: one record for each source file, keyed by its path. The key and the
 * failure mode are described at `readRecord` in content.ts. Entries for files that no
 * longer exist are dropped when it is saved, so it never grows without bound.
 */
function readRecordCache(cacheDir: string) {
  const location = path.join(cacheDir, 'records.json');
  let entries: Record<string, CachedRecord> = {};
  try {
    entries = JSON.parse(readFileSync(location, 'utf8')) as Record<string, CachedRecord>;
  } catch {
    // No cache yet, or an unreadable one: everything is simply read again.
  }
  const cache = new Map(Object.entries(entries));
  // Files looked up or written this build: anything else is gone from the project.
  const used = new Set<string>();
  let changed = false;
  return {
    cache: {
      get: (file: string) => {
        used.add(file);
        return cache.get(file);
      },
      set: (file: string, value: CachedRecord) => {
        used.add(file);
        changed = true;
        cache.set(file, value);
      },
    },
    save: () => {
      for (const file of [...cache.keys()])
        if (!used.has(file)) {
          cache.delete(file);
          changed = true;
        }
      if (changed) writeFileSync(location, JSON.stringify(Object.fromEntries(cache)));
    },
  };
}

function unique(diagnostics: Diagnostic[]): Diagnostic[] {
  const seen = new Map(diagnostics.map((d) => [`${d.file}\0${d.line}\0${d.code}\0${d.message}`, d]));
  return [...seen.values()];
}
