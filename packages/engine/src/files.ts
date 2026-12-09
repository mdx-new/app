/** Finds the pages and folder settings of a project and works out each page's address. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type Diagnostic, type Meta, metaSchema } from '@mdxnew/content-model';
import { isInside, type Project, validate } from './project.ts';

export interface SourceFile {
  /** Path inside the content folder, with forward slashes: guides/01-install.mdx */
  path: string;
  absolute: string;
  /** The page's place in the site: guides/install. The home page is ''. */
  key: string;
  /** File name used for default ordering. */
  name: string;
  format: 'md' | 'mdx';
}

/** One content tree: the main one, or the overlay for an older version. */
export interface Layer {
  pages: Map<string, SourceFile>;
  /** Folder settings keyed by folder address ('' is the top). */
  metas: Map<string, Meta>;
}

export interface Discovered {
  main: Layer;
  /** Keyed by version id. */
  overlays: Map<string, Layer>;
  /** One tree for each language other than the default, keyed by its id. */
  languages: Map<string, Layer>;
}

/** "01-getting started" becomes "getting-started": ordering prefixes never show in addresses. */
export function toSegment(name: string): string {
  return name
    .replace(/^\d+[-_.](?=.)/, '')
    .replace(/\s+/g, '-')
    .replace(/[?#%]/g, '')
    .toLowerCase();
}

/** Address of a page file given by its path inside the content folder, without extension. */
export function keyOf(relative: string): string {
  const parts = relative
    .replace(/\.mdx?$/i, '')
    .split('/')
    .filter(Boolean)
    .map(toSegment);
  const last = parts.at(-1);
  if (last === 'index' || last === 'readme') parts.pop();
  return parts.join('/');
}

export function discover(
  project: Project,
  diagnostics: Diagnostic[],
  languageIds: string[] = [],
): Discovered {
  const main: Layer = { pages: new Map(), metas: new Map() };
  const overlays = new Map<string, Layer>();
  const languages = new Map<string, Layer>();
  const show = (absolute: string) => path.relative(project.root, absolute).split(path.sep).join('/');

  if (!existsSync(project.contentDir)) {
    diagnostics.push({
      severity: 'error',
      code: 'no-content',
      file: show(project.contentDir),
      message: 'The content folder does not exist.',
      hint: 'Create it with an index.mdx, or change "contentDir" in docs.config.json.',
    });
    return { main, overlays, languages };
  }

  /** `skip` names top-level folders that belong to another language and are walked apart. */
  const walk = (folder: string, layer: Layer, layerRoot: string, skip?: Set<string>) => {
    const entries = readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const absolute = path.join(folder, entry.name);
      const relative = path.relative(layerRoot, absolute).split(path.sep).join('/');
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      if (skip && folder === layerRoot && skip.has(entry.name)) continue;
      if (entry.isSymbolicLink() && !isInside(project.root, absolute)) {
        diagnostics.push({
          severity: 'warning',
          code: 'link-outside-project',
          file: show(absolute),
          message: 'This link points outside the project and was skipped.',
        });
        continue;
      }
      if (entry.isDirectory()) {
        // Folders starting with _ hold assets, snippets and version overlays, not pages.
        if (!entry.name.startsWith('_')) walk(absolute, layer, layerRoot, skip);
        continue;
      }
      if (entry.name === '_meta.json') {
        const folderKey = keyOf(`${path.posix.dirname(relative)}/index`.replace(/^\.\//, ''));
        const meta = validate(metaSchema, readFileSync(absolute, 'utf8'), show(absolute), diagnostics);
        if (meta) layer.metas.set(folderKey === '.' ? '' : folderKey, meta);
        continue;
      }
      if (entry.name.startsWith('_') || !/\.mdx?$/i.test(entry.name)) continue;
      const file: SourceFile = {
        path: relative,
        absolute,
        key: keyOf(relative),
        name: entry.name.replace(/\.mdx?$/i, ''),
        format: entry.name.toLowerCase().endsWith('.mdx') ? 'mdx' : 'md',
      };
      const existing = layer.pages.get(file.key);
      if (existing) {
        // A README beside an index is ordinary repository housekeeping, not a clash.
        if (file.name.toLowerCase() === 'readme') continue;
        if (existing.name.toLowerCase() !== 'readme') {
          diagnostics.push({
            severity: 'error',
            code: 'duplicate-address',
            file: show(absolute),
            message: `This page and ${show(existing.absolute)} would have the same address.`,
            hint: 'Rename or remove one of them.',
          });
          continue;
        }
      }
      layer.pages.set(file.key, file);
    }
  };

  const others = new Set(languageIds);
  walk(project.contentDir, main, project.contentDir, others);

  // Each other language is its own tree, with its own _meta.json files, read from the
  // folder that names it. Its pages are addressed under that name.
  for (const id of languageIds) {
    const folder = path.join(project.contentDir, id);
    if (!existsSync(folder) || !isInside(project.root, folder)) continue;
    const layer: Layer = { pages: new Map(), metas: new Map() };
    walk(folder, layer, folder);
    languages.set(id, layer);
  }

  const versionsFolder = path.join(project.contentDir, '_versions');
  if (existsSync(versionsFolder)) {
    const ids = project.config.versions.map((v) => v.id);
    for (const entry of readdirSync(versionsFolder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const folder = path.join(versionsFolder, entry.name);
      const index = ids.indexOf(entry.name);
      if (index <= 0) {
        diagnostics.push({
          severity: index === 0 ? 'warning' : 'error',
          code: 'unknown-version',
          file: show(folder),
          message:
            index === 0
              ? `"${entry.name}" is the newest version, so its pages belong in the main folder. This folder is ignored.`
              : `"${entry.name}" is not listed under "versions" in docs.config.json.`,
        });
        continue;
      }
      const layer: Layer = { pages: new Map(), metas: new Map() };
      walk(folder, layer, folder);
      overlays.set(entry.name, layer);
    }
  }

  return { main, overlays, languages };
}
