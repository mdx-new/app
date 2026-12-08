/**
 * The whole public site as one document, for printing or saving as a PDF.
 * It is made from page bodies the build has already drawn, joined once, so no
 * page is drawn twice and no page's HTML is held in two forms.
 */
import type { NavItem } from '@mdxnew/content-model';
import { escapeHtml, type SiteModel } from '@mdxnew/renderer';

export interface PrintSection {
  title: string;
  body: string;
}

/**
 * The reading order of the print copy: each version's navigation, newest first,
 * with a page listed once even when the navigation reaches it twice.
 */
export function printOrder(nav: Record<string, NavItem[]>, versions: { id: string }[]): string[] {
  const routes: string[] = [];
  const seen = new Set<string>();
  const visit = (items: NavItem[]) => {
    for (const item of items) {
      if (item.route && !seen.has(item.route)) {
        seen.add(item.route);
        routes.push(item.route);
      }
      if (item.children) visit(item.children);
    }
  };
  for (const version of versions) visit(nav[version.id] ?? []);
  return routes;
}

/**
 * One document holding every public page, each with its title and body, with no
 * navigation, search, scripts or toolbar. The string is grown a page at a time
 * rather than assembled from a second copy of every page.
 */
export function printDocument(site: SiteModel, sections: PrintSection[]): string {
  let html =
    '<!doctype html>\n' +
    `<html lang="${escapeHtml(site.language)}">\n` +
    '<head>\n' +
    '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<title>${escapeHtml(site.name)} · Print</title>\n` +
    (site.favicon ? `<link rel="icon" href="${escapeHtml(site.favicon)}">\n` : '') +
    site.assets.css.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">\n`).join('') +
    '</head>\n' +
    '<body class="print-copy">\n' +
    '<main class="print-doc">\n';
  for (const { title, body } of sections)
    html += `<article class="print-page ds-prose">\n<h1>${escapeHtml(title)}</h1>\n<div class="dx-body">${body}</div>\n</article>\n`;
  return `${html}</main>\n</body>\n</html>\n`;
}
