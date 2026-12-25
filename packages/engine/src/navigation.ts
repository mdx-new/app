/** Builds the sidebar from the folder structure. `_meta.json` records only the differences. */
import { closest, type Diagnostic, type Meta, type NavEntry, type NavItem } from '@mdxnew/content-model';
import { keyOf, toSegment } from './files.ts';

export interface NavPage {
  key: string;
  route: string;
  /** File name, which sets the default order. */
  sortName: string;
  title: string;
  sidebarTitle?: string;
  icon?: string;
  access: string[];
  hidden: boolean;
  deprecated: boolean;
  method?: string;
}

interface Folder {
  segment: string;
  key: string;
  page?: NavPage;
  folders: Map<string, Folder>;
  pages: Map<string, NavPage>;
}

export interface NavInput {
  pages: NavPage[];
  metas: Map<string, Meta>;
  /** Effective audiences of a folder, from its own and its parents' settings. */
  folderAccess(key: string): string[];
  diagnostics: Diagnostic[];
}

export function buildNavigation({ pages, metas, folderAccess, diagnostics }: NavInput): NavItem[] {
  const root: Folder = { segment: '', key: '', folders: new Map(), pages: new Map() };
  const folderAt = (segments: string[]) => {
    let folder = root;
    for (const segment of segments) {
      let next = folder.folders.get(segment);
      if (!next) {
        const key = folder.key ? `${folder.key}/${segment}` : segment;
        next = { segment, key, folders: new Map(), pages: new Map() };
        folder.folders.set(segment, next);
      }
      folder = next;
    }
    return folder;
  };

  const byKey = new Map(pages.map((page) => [page.key, page]));
  const isFolder = new Set<string>();
  for (const page of pages) {
    const segments = page.key.split('/');
    for (let i = 1; i < segments.length; i++) isFolder.add(segments.slice(0, i).join('/'));
  }
  for (const page of pages) {
    if (page.key === '') root.page = page;
    else if (isFolder.has(page.key)) folderAt(page.key.split('/')).page = page;
    else {
      const segments = page.key.split('/');
      const name = segments.pop()!;
      folderAt(segments).pages.set(name, page);
    }
  }

  const itemsOf = (folder: Folder): NavItem[] => {
    const meta = metas.get(folder.key);
    const entries = new Map<string, { sortName: string; item: () => NavItem | null }>();

    for (const [segment, page] of folder.pages) {
      entries.set(segment, {
        sortName: page.sortName,
        item: () => (page.hidden ? null : pageItem(page, meta?.labels?.[segment])),
      });
    }
    for (const [segment, child] of folder.folders) {
      entries.set(segment, {
        sortName: child.page?.sortName ?? segment,
        item: () => folderItem(child, meta?.labels?.[segment]),
      });
    }

    const known = [...entries.keys()];
    const listed = (meta?.order ?? []).map(toSegment);
    const hidden = new Set((meta?.hidden ?? []).map(toSegment));
    for (const name of [...listed, ...hidden]) {
      if (entries.has(name) || name === 'index') continue;
      const suggestion = closest(name, known);
      diagnostics.push({
        severity: 'warning',
        code: 'unknown-nav-entry',
        file: `${folder.key ? `${folder.key}/` : ''}_meta.json`,
        message: `"${name}" is listed but there is no page or folder with that name.`,
        hint: suggestion ? `Did you mean "${suggestion}"?` : undefined,
      });
    }

    const rank = new Map(listed.map((name, index) => [name, index]));
    return [...entries]
      .filter(([name]) => !hidden.has(name))
      .sort(([a, x], [b, y]) => {
        const difference =
          (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER);
        return difference || x.sortName.localeCompare(y.sortName, 'en', { numeric: true });
      })
      .flatMap(([, entry]) => entry.item() ?? []);
  };

  const pageItem = (page: NavPage, label?: string): NavItem => ({
    title: label ?? page.sidebarTitle ?? page.title,
    route: page.route,
    icon: page.icon,
    access: page.access,
    deprecated: page.deprecated || undefined,
    method: page.method,
  });

  /** The sidebar as `nav` in the top _meta.json writes it, instead of the folder structure. */
  const writtenItems = (entries: NavEntry[]): NavItem[] => entries.flatMap(writtenItem);

  const writtenItem = (entry: NavEntry): NavItem[] => {
    const { title, page: name, icon, collapsed, items } = typeof entry === 'string' ? { page: entry } : entry;
    const key = name === undefined ? undefined : keyOf(name);
    const page = key === undefined ? undefined : byKey.get(key);
    const folder = key && !page && isFolder.has(key) ? folderAt(key.split('/')) : undefined;
    if (name !== undefined && !page && !folder) {
      const suggestion = closest(key!, [...byKey.keys()]);
      diagnostics.push({
        severity: 'warning',
        code: 'unknown-nav-entry',
        file: '_meta.json',
        message: `"${name}" is listed in "nav" but there is no page or folder with that name.`,
        hint: suggestion ? `Did you mean "${suggestion}"?` : undefined,
      });
    }
    const shown = page && !page.hidden ? page : undefined;
    if (!items) {
      const item = shown ? pageItem(shown, title) : folder ? folderItem(folder, title) : null;
      return item ? [{ ...item, icon: icon ?? item.icon }] : [];
    }
    const children = [
      ...(folder ? [folderItem(folder)].filter((item) => item !== null) : []),
      ...writtenItems(items),
    ];
    if (!shown && !children.length) return [];
    // A section without a page of its own has nothing to protect: it disappears for a reader
    // who may see none of the pages in it.
    return [
      {
        title: title ?? shown?.title ?? '',
        route: shown?.route,
        icon: icon ?? shown?.icon,
        access: shown?.access ?? [],
        collapsed,
        children,
      },
    ];
  };

  const folderItem = (folder: Folder, label?: string): NavItem | null => {
    const meta = metas.get(folder.key);
    const children = itemsOf(folder);
    const page = folder.page && !folder.page.hidden ? folder.page : undefined;
    if (!page && children.length === 0) return null;
    return {
      title: label ?? meta?.title ?? page?.sidebarTitle ?? page?.title ?? titleFromName(folder.segment),
      route: page?.route,
      icon: meta?.icon ?? page?.icon,
      access: folderAccess(folder.key),
      collapsed: meta?.collapsed,
      children,
    };
  };

  for (const [key, meta] of metas)
    if (key && meta.nav)
      diagnostics.push({
        severity: 'warning',
        code: 'unknown-nav-entry',
        file: `${key}/_meta.json`,
        message: '"nav" only works in the _meta.json of the top folder, so it was ignored here.',
      });
  const written = metas.get('')?.nav;
  if (written) return writtenItems(written);

  const top = itemsOf(root);
  if (root.page && !root.page.hidden) top.unshift(pageItem(root.page, metas.get('')?.labels?.index));
  return top;
}

export function titleFromName(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
