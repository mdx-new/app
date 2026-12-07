/**
 * The edits an agent actually asks for, each turned into a change set.
 *
 * These are the verbs: create a page, change one, remove one, move one, set the sidebar
 * order. Every one of them returns a change set rather than writing, so the same code
 * serves a person at a terminal, an agent over MCP, and a server that needs a person to
 * approve the result first.
 */
import path from 'node:path';
import { type ChangeOperation, type ChangeSet, changeSet } from './changeset.ts';
import { metaPath, navName, readMeta, renamedEntry, renderMeta, withOrder, withoutEntry } from './nav.ts';
import {
  firstHeading,
  locatePage,
  type PageOptions,
  pagePath,
  readPage,
  renderPage,
  titleOf,
} from './pages.ts';
import type { Workspace } from './workspace.ts';

export interface AuthoringOptions extends PageOptions {
  /** The version a page belongs to when the caller does not say. */
  defaultVersion: string;
}

/** The file a page lives in, whatever extension it was written with. */
export async function findPage(
  workspace: Workspace,
  options: AuthoringOptions,
  route: string,
  version?: string,
): Promise<{ path: string; route: string; version: string } | null> {
  const wanted = route.replace(/\/+$/, '') || '/';
  for (const file of await workspace.list()) {
    const found = locatePage(file, options);
    if (!found) continue;
    if (found.route !== wanted) continue;
    if (version && found.version !== version) continue;
    return found;
  }
  return null;
}

/**
 * The operation that writes a `_meta.json`, creating it when the folder has none yet.
 *
 * A folder with no `_meta.json` is normal: it means "alphabetical". The first time an agent
 * sets an order there, the file has to be created rather than edited, or the change would
 * be refused for editing something that does not exist.
 */
async function metaChange(workspace: Workspace, file: string, content: string): Promise<ChangeOperation> {
  const kind = (await workspace.exists(file)) ? 'update' : 'create';
  return { kind, path: file, content };
}

/** The folder a page sits in, as a path inside the documentation folder. */
function folderOf(file: string, options: AuthoringOptions): string {
  const prefix = `${options.contentDir.replace(/\/$/, '')}/`;
  const rest = file.startsWith(prefix) ? file.slice(prefix.length) : file;
  const parts = rest.split('/');
  parts.pop();
  return parts.join('/');
}

/** Every page whose text links to a route, so a move can warn about what it breaks. */
export async function pagesLinkingTo(
  workspace: Workspace,
  options: AuthoringOptions,
  route: string,
): Promise<string[]> {
  const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`\\(${escaped}(?:[)#?]|$)|href=["']${escaped}(?:[#"']|$)`, 'm');
  const found: string[] = [];
  for (const file of await workspace.list()) {
    const page = locatePage(file, options);
    if (!page) continue;
    const text = await workspace.read(file);
    if (text && pattern.test(text)) found.push(page.route);
  }
  return found;
}

export interface CreatePageInput {
  route: string;
  title: string;
  description?: string;
  body: string;
  version?: string;
  /** Put the page after this name in the sidebar order. */
  after?: string;
  frontMatter?: Record<string, unknown>;
}

export async function createPageChange(
  workspace: Workspace,
  options: AuthoringOptions,
  input: CreatePageInput,
): Promise<ChangeSet> {
  const version = input.version ?? options.defaultVersion;
  const route = input.route.startsWith('/') ? input.route : `/${input.route}`;
  const existing = await findPage(workspace, options, route, version);
  if (existing) throw new Error(`A page already exists at ${route}. Use update_page to change it.`);

  const path = pagePath(route, version, options);
  const content = renderPage({
    title: input.title,
    ...(input.description ? { description: input.description } : {}),
    body: input.body,
    ...(input.frontMatter ? { frontMatter: input.frontMatter } : {}),
  });

  const operations: ChangeOperation[] = [{ kind: 'create', path, content }];
  const notes: string[] = [];
  if (!firstHeading(input.body)) {
    notes.push('The page has no heading. Readers see the title from the front matter, but a heading helps.');
  }

  if (input.after) {
    const folder = folderOf(path, options);
    const meta = await readMeta(workspace, folder, version, options);
    const name = navName(path);
    const order = [...(meta.order ?? [])];
    const at = order.indexOf(input.after);
    if (at >= 0) order.splice(at + 1, 0, name);
    else order.push(name);
    operations.push(
      await metaChange(workspace, metaPath(folder, version, options), renderMeta(withOrder(meta, order))),
    );
  }

  return changeSet({
    title: `Create ${route}`,
    summary: input.description ?? `Adds a page called ${input.title}.`,
    operations,
    notes,
  });
}

export interface UpdatePageInput {
  route: string;
  version?: string;
  /** The new text. Left out, the text is kept. */
  body?: string;
  title?: string;
  description?: string;
  frontMatter?: Record<string, unknown>;
}

export async function updatePageChange(
  workspace: Workspace,
  options: AuthoringOptions,
  input: UpdatePageInput,
): Promise<ChangeSet> {
  const version = input.version ?? options.defaultVersion;
  const found = await findPage(workspace, options, input.route, version);
  if (!found) throw new Error(`There is no page at ${input.route}.`);

  const text = (await workspace.read(found.path)) ?? '';
  const page = readPage(text);
  const data: Record<string, unknown> = { ...page.data };
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  for (const [key, value] of Object.entries(input.frontMatter ?? {})) {
    if (value === undefined) delete data[key];
    else data[key] = value;
  }
  const body = input.body ?? page.body;
  const content = renderPage({
    title: String(data.title ?? titleOf(page, found.route)),
    ...(typeof data.description === 'string' && data.description ? { description: data.description } : {}),
    body,
    frontMatter: data,
  });

  if (content === text) throw new Error('That change would leave the page exactly as it is.');

  return changeSet({
    title: `Update ${found.route}`,
    summary: input.description ?? `Changes the page at ${found.route}.`,
    operations: [{ kind: 'update', path: found.path, content }],
  });
}

export async function deletePageChange(
  workspace: Workspace,
  options: AuthoringOptions,
  input: { route: string; version?: string },
): Promise<ChangeSet> {
  const version = input.version ?? options.defaultVersion;
  const found = await findPage(workspace, options, input.route, version);
  if (!found) throw new Error(`There is no page at ${input.route}.`);

  const operations: ChangeOperation[] = [{ kind: 'delete', path: found.path }];
  const folder = folderOf(found.path, options);
  const meta = await readMeta(workspace, folder, version, options);
  const name = navName(found.path);
  if (meta.order?.includes(name)) {
    operations.push(
      await metaChange(workspace, metaPath(folder, version, options), renderMeta(withoutEntry(meta, name))),
    );
  }

  const linking = await pagesLinkingTo(workspace, options, found.route);
  return changeSet({
    title: `Delete ${found.route}`,
    summary: `Removes the page at ${found.route}.`,
    operations,
    notes: linking.length
      ? [
          `${linking.length} page(s) link to ${found.route} and will report a broken link: ${linking.join(', ')}.`,
        ]
      : [],
  });
}

export async function movePageChange(
  workspace: Workspace,
  options: AuthoringOptions,
  input: { from: string; to: string; version?: string },
): Promise<ChangeSet> {
  const version = input.version ?? options.defaultVersion;
  const found = await findPage(workspace, options, input.from, version);
  if (!found) throw new Error(`There is no page at ${input.from}.`);
  const to = input.to.startsWith('/') ? input.to : `/${input.to}`;
  if (await findPage(workspace, options, to, version)) {
    throw new Error(`A page already exists at ${to}.`);
  }

  // The file keeps the extension it already had: a move changes where a page lives, not
  // what kind of file it is.
  const extension = path.extname(found.path);
  const target = pagePath(to, version, options).replace(/\.mdx?$/i, extension);
  const operations: ChangeOperation[] = [{ kind: 'move', from: found.path, to: target }];

  const fromFolder = folderOf(found.path, options);
  const toFolder = folderOf(target, options);
  const fromMeta = await readMeta(workspace, fromFolder, version, options);
  const fromName = navName(found.path);
  const toName = navName(target);

  if (fromFolder === toFolder) {
    if (fromMeta.order?.includes(fromName)) {
      operations.push(
        await metaChange(
          workspace,
          metaPath(fromFolder, version, options),
          renderMeta(renamedEntry(fromMeta, fromName, toName)),
        ),
      );
    }
  } else {
    if (fromMeta.order?.includes(fromName)) {
      operations.push(
        await metaChange(
          workspace,
          metaPath(fromFolder, version, options),
          renderMeta(withoutEntry(fromMeta, fromName)),
        ),
      );
    }
    const toMeta = await readMeta(workspace, toFolder, version, options);
    operations.push(
      await metaChange(
        workspace,
        metaPath(toFolder, version, options),
        renderMeta(withOrder(toMeta, [...(toMeta.order ?? []), toName])),
      ),
    );
  }

  const linking = await pagesLinkingTo(workspace, options, found.route);
  return changeSet({
    title: `Move ${found.route} to ${to}`,
    summary: `Moves the page from ${found.route} to ${to}.`,
    operations,
    notes: linking.length
      ? [`${linking.length} page(s) link to ${found.route} and will need updating: ${linking.join(', ')}.`]
      : [],
  });
}

export async function setNavigationChange(
  workspace: Workspace,
  options: AuthoringOptions,
  input: { folder?: string; order: string[]; version?: string },
): Promise<ChangeSet> {
  const version = input.version ?? options.defaultVersion;
  const folder = (input.folder ?? '').replace(/^\/+|\/+$/g, '');
  const meta = await readMeta(workspace, folder, version, options);
  const names = new Set(input.order);
  if (names.size !== input.order.length) throw new Error('The order lists the same name twice.');

  const notes: string[] = [];
  const prefix = `${options.contentDir.replace(/\/$/, '')}/${
    version === options.defaultVersion ? '' : `_versions/${version}/`
  }${folder ? `${folder}/` : ''}`;
  const files = await workspace.list();
  const known = new Set(
    files
      .filter((file) => file.startsWith(prefix))
      .map((file) => file.slice(prefix.length).split('/')[0]!)
      .map((name) => name.replace(/\.(md|mdx)$/i, '')),
  );
  for (const name of input.order) {
    if (!known.has(name)) notes.push(`"${name}" is not a page or folder in ${folder || 'the top level'}.`);
  }

  return changeSet({
    title: `Set the order of ${folder || 'the top level'}`,
    summary: `Puts ${input.order.length} item(s) in order.`,
    operations: [
      await metaChange(
        workspace,
        metaPath(folder, version, options),
        renderMeta(withOrder(meta, input.order)),
      ),
    ],
    notes,
  });
}
