/**
 * The parts of a page that depend on who is reading: sidebar, breadcrumbs and the
 * previous/next links. Public sites get them at build time. For sites with private
 * pages the server calls the same functions with the reader's own view of the
 * navigation, so a private title never appears to someone who may not see it.
 */
import type { NavItem } from '@mdxnew/content-model';
import { attributes, escapeHtml } from './escape.ts';
import { iconSvg } from './icons.ts';

export const CHROME_MARKERS = {
  sidebar: '<!--docs:sidebar-->',
  breadcrumbs: '<!--docs:breadcrumbs-->',
  pager: '<!--docs:pager-->',
} as const;

/** Above this many entries, sections other than the current one are shown as single links. */
const LARGE_NAVIGATION = 150;

export interface ChromeInput {
  nav: NavItem[];
  route: string;
  basePath: string;
}

const link = (basePath: string, route: string) => {
  const base = basePath.replace(/\/$/, '');
  return route === '/' ? base || '/' : base + route;
};

/** Drops what a reader may not see, and folders that end up empty. */
export function visibleNav(items: NavItem[], canSee: (access: string[]) => boolean): NavItem[] {
  return items.flatMap((item) => {
    if (!item.children) return canSee(item.access) ? [item] : [];
    const children = visibleNav(item.children, canSee);
    const route = item.route && canSee(item.access) ? item.route : undefined;
    return route || children.length ? [{ ...item, route, children }] : [];
  });
}

/**
 * Facts about a navigation tree that every page needs. They are worked out once per tree:
 * doing it again for each page would make large sites slower than their size suggests.
 */
interface NavIndex {
  order: NavItem[];
  /** Position in reading order, by address. */
  position: Map<string, number>;
  /** The folders leading to each page, ending with the page itself. */
  trails: Map<string, NavItem[]>;
  /** Where a folder without its own page leads. */
  firstRoute: Map<NavItem, string>;
  /** Sidebar links already written, so each is written once rather than once per page. */
  links: Map<NavItem, string>;
}

const indexes = new WeakMap<NavItem[], NavIndex>();

function indexOf(nav: NavItem[]): NavIndex {
  const known = indexes.get(nav);
  if (known) return known;
  const index: NavIndex = {
    order: [],
    position: new Map(),
    trails: new Map(),
    firstRoute: new Map(),
    links: new Map(),
  };
  const visit = (items: NavItem[], above: NavItem[]) => {
    for (const item of items) {
      const trail = [...above, item];
      const start = index.order.length;
      if (item.route) {
        index.position.set(item.route, index.order.length);
        index.trails.set(item.route, trail);
        index.order.push(item);
      }
      if (item.children) visit(item.children, trail);
      const first = index.order[start]?.route;
      if (first) index.firstRoute.set(item, first);
    }
  };
  visit(nav, []);
  indexes.set(nav, index);
  return index;
}

/** Every page in reading order. */
export const readingOrder = (nav: NavItem[]): NavItem[] => indexOf(nav).order;

/** The folders leading to a page, ending with the page itself. */
export const trailTo = (nav: NavItem[], route: string): NavItem[] | null =>
  indexOf(nav).trails.get(route) ?? null;

export function renderSidebar({ nav, route, basePath }: ChromeInput): string {
  const { order, firstRoute, links } = indexOf(nav);
  const large = order.length > LARGE_NAVIGATION;
  const active = new Set(trailTo(nav, route) ?? []);

  const write = (item: NavItem, target: string, label: string): string => {
    const icon = item.icon ? iconSvg(item.icon, { class: 'ds-icon--sm' }) : '';
    const method = item.method
      ? `<span class="dx-method" data-method="${escapeHtml(item.method)}">${escapeHtml(item.method === 'delete' ? 'del' : item.method)}</span>`
      : '';
    const badge = item.deprecated ? '<span class="ds-badge ds-badge--warning">Deprecated</span>' : '';
    return `<a${attributes({
      class: 'dx-nav-link',
      href: link(basePath, target),
      'aria-current': target === route ? 'page' : null,
    })}>${method}${icon}<span>${escapeHtml(label)}</span>${badge}</a>`;
  };
  /** The current page's link differs, so it is the one link never taken from the cache. */
  const entry = (item: NavItem, target = item.route!, label = item.title): string => {
    if (target === route || label !== item.title) return write(item, target, label);
    let html = links.get(item);
    if (html === undefined) {
      html = write(item, target, label);
      links.set(item, html);
    }
    return html;
  };

  const folder = (item: NavItem, depth: number): string => {
    if (!item.children) return entry(item);
    if (large && !active.has(item)) {
      const first = firstRoute.get(item);
      return first ? entry(item, first) : '';
    }
    const body = [
      item.route ? entry(item, item.route, 'Overview') : '',
      ...item.children.map((c) => folder(c, depth + 1)),
    ].join('');
    if (depth === 0)
      return `<div class="dx-nav-group"><p class="dx-nav-title">${escapeHtml(item.title)}</p>${body}</div>`;
    const open = active.has(item) || item.collapsed === false || (!item.collapsed && depth < 2);
    return (
      `<details class="dx-nav-folder" data-folder="${escapeHtml(item.title)}"${open ? ' open' : ''}>` +
      `<summary class="dx-nav-link">${iconSvg('chevron-right', { class: 'ds-icon--sm docs-chevron' })}<span>${escapeHtml(item.title)}</span></summary>` +
      `<div class="dx-nav-children">${body}</div></details>`
    );
  };

  // Loose pages are gathered together between the titled groups.
  const parts: string[] = [];
  let loose: string[] = [];
  const flush = () => {
    if (loose.length) parts.push(`<div class="dx-nav-group">${loose.join('')}</div>`);
    loose = [];
  };
  for (const item of nav) {
    if (item.children && !(large && !active.has(item))) {
      flush();
      parts.push(folder(item, 0));
    } else loose.push(folder(item, 0));
  }
  flush();
  return parts.join('');
}

export function renderBreadcrumbs({ nav, route, basePath }: ChromeInput): string {
  const trail = trailTo(nav, route);
  if (!trail || trail.length < 2) return '';
  const parts = trail.map((item, index) => {
    if (index === trail.length - 1) return `<span aria-current="page">${escapeHtml(item.title)}</span>`;
    return item.route
      ? `<a href="${escapeHtml(link(basePath, item.route))}">${escapeHtml(item.title)}</a>`
      : `<span>${escapeHtml(item.title)}</span>`;
  });
  return `<nav class="ds-crumbs dx-crumbs" aria-label="Breadcrumb">${parts.join(iconSvg('chevron-right'))}</nav>`;
}

export function renderPager({ nav, route, basePath }: ChromeInput): string {
  const { order, position } = indexOf(nav);
  const index = position.get(route);
  if (index === undefined) return '';
  // Each neighbour is named with its section, and has a key: [ for back, ] for forward.
  const side = (item: NavItem | undefined, label: string, rel: string, key: string) => {
    if (!item) return '';
    const section = trailTo(nav, item.route!)?.at(-2)?.title;
    const where = section ? `${label} · ${section}` : label;
    return `<a rel="${rel}" aria-keyshortcuts="${key}" title="Press ${key}" href="${escapeHtml(link(basePath, item.route!))}"><span class="dx-pager-label">${escapeHtml(where)}</span><b>${escapeHtml(item.title)}</b></a>`;
  };
  const previous = order[index - 1];
  const next = order[index + 1];
  if (!previous && !next) return '';
  return `<nav class="dx-pager" aria-label="Pagination">${side(previous, 'Previous', 'prev', '[')}${side(next, 'Next', 'next', ']')}</nav>`;
}

export function fillChrome(html: string, input: ChromeInput): string {
  // Functions as replacements, so "$" in a title is not treated specially.
  return html
    .replace(CHROME_MARKERS.sidebar, () => renderSidebar(input))
    .replace(CHROME_MARKERS.breadcrumbs, () => renderBreadcrumbs(input))
    .replace(CHROME_MARKERS.pager, () => renderPager(input));
}
