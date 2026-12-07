/**
 * The sidebar order, which lives in `_meta.json` files next to the pages.
 *
 * A page that exists but is missing from `order` still appears, at the end. So navigation
 * is a set of small preferences, not a second copy of the tree: an agent that adds a page
 * only has to say where it goes, and an agent that removes one only has to take its name
 * out of the list.
 */
import type { Workspace } from './workspace.ts';

export interface Meta {
  $schema?: string;
  title?: string;
  icon?: string;
  /** File and folder names, without extension, in the order they should appear. */
  order?: string[];
  hidden?: string[];
  labels?: Record<string, string>;
  collapsed?: boolean;
  audience?: string[];
}

export interface NavOptions {
  contentDir: string;
  defaultVersion: string;
}

/** The `_meta.json` file for a folder, given the folder's path inside the documentation. */
export function metaPath(folder: string, version: string, options: NavOptions): string {
  const clean = folder.replace(/^\/+|\/+$/g, '');
  const prefix = version === options.defaultVersion ? '' : `_versions/${version}/`;
  const base = `${options.contentDir.replace(/\/$/, '')}/${prefix}`;
  return clean ? `${base}${clean}/_meta.json` : `${base}_meta.json`;
}

export async function readMeta(
  workspace: Workspace,
  folder: string,
  version: string,
  options: NavOptions,
): Promise<Meta> {
  const text = await workspace.read(metaPath(folder, version, options));
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Meta) : {};
  } catch {
    // A broken file is reported by the build. An edit replaces it with a valid one.
    return {};
  }
}

export function renderMeta(meta: Meta): string {
  return `${JSON.stringify(meta, null, 2)}\n`;
}

/** The same settings with a new order. An empty list removes the key entirely. */
export function withOrder(meta: Meta, order: string[]): Meta {
  const next = { ...meta };
  if (order.length === 0) delete next.order;
  else next.order = order;
  return next;
}

/** The same settings with one name taken out of the order. */
export function withoutEntry(meta: Meta, name: string): Meta {
  if (!meta.order?.includes(name)) return meta;
  return withOrder(
    meta,
    meta.order.filter((entry) => entry !== name),
  );
}

/** The same settings with one name replaced, keeping its place. */
export function renamedEntry(meta: Meta, from: string, to: string): Meta {
  if (!meta.order?.includes(from)) return meta;
  return withOrder(
    meta,
    meta.order.map((entry) => (entry === from ? to : entry)),
  );
}

/** The name a page or folder has inside `order`: its file name without the extension. */
export function navName(file: string): string {
  const name = file.split('/').filter(Boolean).at(-1) ?? file;
  return name.replace(/\.(md|mdx)$/i, '');
}
