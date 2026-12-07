/** The stylesheet, scripts and fonts every page of a site uses. */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEARCH_SCRIPT, SITE_SCRIPT, THEME_INIT_SCRIPT } from '@mdxnew/client';
import type { Config, Theme } from '@mdxnew/content-model';
import { type FontUrls, fontFiles, preloadFont, siteCss } from '@mdxnew/theme';
import { build } from 'esbuild';
import { sha256 } from './project.ts';
import { utilityCss } from './styles.ts';

const require = createRequire(import.meta.url);

export interface OutputFile {
  path: string;
  content: Buffer;
  type: string;
  access: string[];
}

export const file = (
  route: string,
  content: string | Buffer,
  type: string,
  access: string[] = [],
): OutputFile => ({
  path: route,
  content: Buffer.from(content),
  type,
  access,
});

const named = (name: string, extension: string, content: Buffer | string) =>
  `/_docs/${name}.${sha256(content).slice(0, 10)}.${extension}`;

const scripts = new Map<string, Promise<string>>();

function bundle(entry: URL, minify: boolean): Promise<string> {
  const key = `${entry.href}:${minify}`;
  let made = scripts.get(key);
  if (!made) {
    made = build({
      entryPoints: [fileURLToPath(entry)],
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      target: 'es2022',
      minify,
      logLevel: 'silent',
    }).then((result) => result.outputFiles[0]!.text);
    scripts.set(key, made);
  }
  return made;
}

let mermaid: { entry: string; files: OutputFile[] } | undefined;

/**
 * The diagram library in its split form: a small entry that then fetches only what one kind
 * of diagram needs, about a seventh of the whole. Its files are renamed to .js so that
 * every web host serves them as scripts.
 */
function mermaidLibrary(): { entry: string; files: OutputFile[] } {
  if (mermaid) return mermaid;
  const manifest = require.resolve('mermaid/package.json');
  const dist = path.join(path.dirname(manifest), 'dist');
  const base = `/_docs/mermaid-${(require(manifest) as { version: string }).version}`;
  const script = (name: string) =>
    file(
      `${base}/${name.replace(/\.mjs$/, '.js')}`,
      readFileSync(path.join(dist, name), 'utf8').replaceAll('.mjs"', '.js"'),
      'text/javascript; charset=utf-8',
    );
  const chunks = 'chunks/mermaid.esm.min';
  mermaid = {
    entry: `${base}/mermaid.esm.min.js`,
    files: [
      script('mermaid.esm.min.mjs'),
      ...readdirSync(path.join(dist, chunks))
        .filter((name) => name.endsWith('.mjs'))
        .map((name) => script(`${chunks}/${name}`)),
    ],
  };
  return mermaid;
}

export interface SiteAssets {
  files: OutputFile[];
  css: string;
  js: string;
  themeInit: string;
  search: string;
  mermaid: string;
  /** The font to fetch early, if the theme has one. */
  preload?: string;
}

export async function siteAssets(options: {
  theme: Theme;
  fonts?: FontUrls;
  classes: Iterable<string>;
  mermaid: boolean;
  minify: boolean;
}): Promise<SiteAssets> {
  const css = siteCss(options.theme, options.fonts) + (await utilityCss(options.classes));
  const js = await bundle(SITE_SCRIPT, options.minify);
  const themeInit = await bundle(THEME_INIT_SCRIPT, options.minify);
  const search = await bundle(SEARCH_SCRIPT, options.minify);
  const paths = {
    search: named('search', 'js', search),
    css: named('site', 'css', css),
    js: named('site', 'js', js),
    themeInit: named('theme', 'js', themeInit),
    mermaid: '',
  };
  const files = [
    file(paths.css, css, 'text/css; charset=utf-8'),
    file(paths.js, js, 'text/javascript; charset=utf-8'),
    file(paths.themeInit, themeInit, 'text/javascript; charset=utf-8'),
    file(paths.search, search, 'text/javascript; charset=utf-8'),
    ...fontFiles(options.theme).map((font) =>
      file(
        `/_docs/fonts/${font.name}`,
        readFileSync(font.path),
        font.name.endsWith('woff2') ? 'font/woff2' : 'text/plain; charset=utf-8',
      ),
    ),
  ];
  if (options.mermaid) {
    const library = mermaidLibrary();
    paths.mermaid = library.entry;
    files.push(...library.files);
  }
  const preload = preloadFont(options.theme);
  return { files, ...paths, preload: preload && `/_docs/fonts/${preload}` };
}

/** What a page may load. Scripts come only from the site itself and named analytics tools. */
export function contentSecurityPolicy(analytics: Config['analytics']): string {
  const scripts: string[] = [];
  const connect: string[] = [];
  const origin = (url: string) => new URL(url).origin;
  if (analytics.plausible) {
    const host = origin(analytics.plausible.src ?? 'https://plausible.io/js/script.js');
    scripts.push(host);
    connect.push(host);
  }
  if (analytics.ga4) {
    scripts.push('https://www.googletagmanager.com');
    connect.push('https://*.google-analytics.com', 'https://*.analytics.google.com');
  }
  if (analytics.posthog) {
    const host = origin(analytics.posthog.host);
    scripts.push(host, host.replace('.i.posthog.com', '-assets.i.posthog.com'));
    connect.push(host);
  }
  if (analytics.segment) {
    scripts.push('https://cdn.segment.com');
    connect.push('https://api.segment.io', 'https://cdn.segment.com');
  }
  const list = (values: string[]) => [...new Set(values)].join(' ');
  return [
    "default-src 'self'",
    `script-src ${list(["'self'", ...scripts])}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data:",
    "media-src 'self' https:",
    "font-src 'self'",
    'frame-src https:',
    `connect-src ${list(["'self'", ...connect])}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
