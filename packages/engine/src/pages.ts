/**
 * Draws the content of one page (every audience copy of it). This is the slow part of
 * a build, so the result is remembered and reused until something it depends on changes.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type Diagnostic, type Json, type Root, walk } from '@mdxnew/content-model';
import { type Heading, hasIcon, type RenderOptions, renderBody, toMarkdown } from '@mdxnew/renderer';
import { type Section, sectionsOf } from '@mdxnew/search';
import type { Reference } from './assets.ts';
import type { Content, PageEntry } from './content.ts';
import type { LoadedPlugins } from './plugins.ts';
import { sha256 } from './project.ts';

export interface RenderedVariant {
  label: string;
  body: string;
  markdown: string;
  headings: Heading[];
  mermaid: boolean;
  classes: string[];
}

export interface RenderedPage {
  blockAudiences: string[];
  variants: RenderedVariant[];
  diagnostics: Diagnostic[];
  references: (Reference & { stamp: string })[];
  /** What search finds on this page; empty for pages kept out of search. */
  sections: Section[];
}

export type PageRenderer = (page: PageEntry) => Promise<{ rendered: RenderedPage; reused: boolean }>;

const stampOf = (file: string) => {
  if (!existsSync(file)) return '';
  // The change time is in it as well: a tool that restores a file's date (cp -p, a build
  // cache) still leaves a new one behind on every write, so a replaced file is noticed.
  const { size, mtimeMs, ctimeMs } = statSync(file);
  return `${size}:${mtimeMs}:${ctimeMs}`;
};

export interface PageRendererOptions {
  content: Content;
  plugins: LoadedPlugins;
  /** Anything else that changes how pages come out. */
  fingerprint: string;
  cacheDir: string;
  /** Called for every file a page refers to, before drawing it. */
  prepare(references: Reference[]): Promise<void>;
  renderOptions: RenderOptions;
  /** Custom icons from the project's icons/ folder. */
  icons: Map<string, string>;
}

/**
 * Fingerprint of the site's addresses and anchors. A link is only as good as the page
 * it points to, so a page that links elsewhere changes when any address or anchor does.
 */
export function siteMapOf(content: Content): string {
  return sha256(
    JSON.stringify([
      content.versions,
      content.pages.map((p) => [p.version, p.key, p.route, p.record.anchors]),
    ]),
  );
}

export function pageRenderer(options: PageRendererOptions): PageRenderer {
  const { content, plugins, cacheDir, icons } = options;
  const folder = path.join(cacheDir, 'pages');
  mkdirSync(folder, { recursive: true });

  const siteMap = siteMapOf(content);

  return async (page) => {
    const key = sha256(
      JSON.stringify([page.fingerprint, page.version, page.route, page.access, siteMap, options.fingerprint]),
    );
    const cached = path.join(folder, `${key}.json`);
    if (existsSync(cached)) {
      const rendered = JSON.parse(readFileSync(cached, 'utf8')) as RenderedPage;
      if (rendered.references.every((r) => stampOf(r.file) === r.stamp)) {
        for (const reference of rendered.references)
          content.assets.add(reference.file, reference.restriction);
        await options.prepare(rendered.references);
        return { rendered, reused: true };
      }
    }

    const { result: resolved, references } = content.assets.track(() => content.resolve(page));
    await options.prepare(references);
    const diagnostics = [...resolved.diagnostics];

    const info = { route: page.route, version: page.version, source: page.source, title: page.title };
    const applyPlugins = async (input: Root) => {
      let tree = input;
      for (const plugin of plugins.plugins) {
        if (plugin.transformPage) tree = await plugin.transformPage(tree, info);
      }
      return tree;
    };

    const variants: RenderedVariant[] = [];
    for (const variant of resolved.variants) {
      const tree = await applyPlugins(variant.tree);
      applyIcons(tree, icons, variants.length === 0 ? diagnostics : [], page.source);
      const body = await renderBody(tree, options.renderOptions);
      walk(tree, (node) => {
        if (node.type !== 'html') return;
        for (const match of node.value.matchAll(/\bclass\s*=\s*["']([^"']*)["']/g))
          for (const name of match[1]!.split(/\s+/)) body.classes.add(name);
      });
      variants.push({
        label: variant.label,
        body: body.html,
        markdown: toMarkdown(tree, page.title),
        headings: body.headings,
        mermaid: body.mermaid,
        classes: [...body.classes],
      });
    }

    const searchable = page.search && !page.hidden;
    const rendered: RenderedPage = {
      sections: searchable ? sectionsOf(await applyPlugins(resolved.whole)) : [],
      blockAudiences: resolved.blockAudiences,
      variants,
      diagnostics,
      references: references.map((r) => ({ ...r, stamp: stampOf(r.file) })),
    };
    writeFileSync(cached, JSON.stringify(rendered));
    return { rendered, reused: false };
  };
}

/** Swaps the names of the project's own icons for their pictures, and reports unknown names. */
function applyIcons(tree: Root, icons: Map<string, string>, diagnostics: Diagnostic[], file: string): void {
  walk(tree, (node) => {
    if (node.type !== 'component') return;
    const key = node.name === 'Icon' ? 'name' : 'icon';
    if (!/^[A-Z]/.test(node.name)) return;
    const name: Json | undefined = node.props[key];
    if (typeof name !== 'string' || name.startsWith('data:')) return;
    const own = icons.get(name);
    if (own) node.props = { ...node.props, [key]: own };
    else if (!hasIcon(name))
      diagnostics.push({
        severity: 'warning',
        code: 'unknown-icon',
        file,
        line: node.line,
        message: `There is no icon called "${name}".`,
        hint: 'Use a Lucide icon name, or add the file to the icons/ folder.',
      });
  });
}
