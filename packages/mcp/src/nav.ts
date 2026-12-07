/**
 * Turning a sidebar into the order and the folder names an agent sees.
 *
 * Both the server and the command-line tool read the same sidebar, so this lives here
 * rather than being written twice.
 */
import type { NavItem } from '@mdxnew/content-model';

/** The folder titles above each route. A page at the top has none. */
export function pathsFromNav(nav: NavItem[]): Map<string, string[]> {
  const paths = new Map<string, string[]>();
  const walk = (items: NavItem[], trail: string[]) => {
    for (const item of items) {
      if (item.route) paths.set(item.route, trail);
      if (item.children) walk(item.children, [...trail, item.title]);
    }
  };
  walk(nav, []);
  return paths;
}

/**
 * The routes in sidebar order. A page the sidebar does not mention (a hidden page, or one
 * added by a plugin) keeps its place at the end rather than disappearing.
 */
export function orderByNav(nav: NavItem[], routes: string[]): string[] {
  const inSidebar: string[] = [];
  const walk = (items: NavItem[]) => {
    for (const item of items) {
      if (item.route) inSidebar.push(item.route);
      if (item.children) walk(item.children);
    }
  };
  walk(nav);

  const known = new Set(routes);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const route of inSidebar) {
    if (known.has(route) && !seen.has(route)) {
      ordered.push(route);
      seen.add(route);
    }
  }
  for (const route of routes) if (!seen.has(route)) ordered.push(route);
  return ordered;
}
