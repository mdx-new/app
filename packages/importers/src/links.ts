/**
 * MkDocs resolves a relative link against the page's address, not its file: from
 * `async.md`, served at `/async/`, `../advanced/transports` means `/advanced/transports`.
 * MDX.new resolves it against the file's folder, so the same link can point outside the
 * project. This rewrites every internal link to the address it will really be served at.
 *
 * It also fixes anchors. Python-Markdown and this project make heading ids differently
 * (accented letters, repeated headings, odd punctuation), so a link that worked in MkDocs
 * can miss here. Each heading is matched to the new id and the link is pointed at it.
 */
import path from 'node:path';
import { createSlugger } from '@mdxnew/compiler';
import { closesFence, fenceOf } from './markdown.ts';

const PAGE = /\.(md|markdown)$/i;
/** Links that leave the site, or that have nothing to resolve. */
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

export interface LinkFixer {
  /** Every source page, as a path from the docs folder ("guide/start.md"). */
  pages: Set<string>;
  /** Every other source file ("assets/logo.png"). */
  files: Set<string>;
  /** Where a page is served: "guide/start.md" → "/guide/start/". */
  route: (file: string) => string;
  /** Called when a link points at a page or file that was not imported. */
  missing: (from: string, target: string) => void;
  /** Called when an anchor had to be renamed. */
  renamed: (from: string, target: string, before: string, after: string) => void;
  /** Called when a line was commented out because its link needs a template. */
  templated?: (from: string, line: string) => void;
}

/**
 * Heading ids for one page, as Python-Markdown makes them, mapped to the ids this project
 * will make. Read from the source page, so an explicit `{ #id }` is known too.
 */
export function anchorMap(source: string): Map<string, string> {
  const python = new Map<string, string>(); // id -> ours, filled below
  const usedPython = new Map<string, number>();
  const ours = createSlugger();
  let fence: string | null = null;

  for (const line of source.split(/\r?\n/)) {
    const marker = fenceOf(line);
    if (fence) {
      if (closesFence(marker, fence)) fence = null;
      continue;
    }
    if (marker) {
      fence = marker;
      continue;
    }
    const heading = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (!heading) continue;
    const explicit = /\{[^}]*#([^\s}.]+)[^}]*\}\s*$/.exec(heading[1]!)?.[1];
    const text = heading[1]!.replace(/\s*\{[^}]*\}\s*$/, '');
    const our = ours(text);

    // Python-Markdown's table of contents slug, then its uniqueness suffix (_1, _2).
    const base = text
      .normalize('NFKD')
      .replace(/[^\p{ASCII}]/gu, '')
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const seen = usedPython.get(base) ?? 0;
    usedPython.set(base, seen + 1);
    const pythonId = seen === 0 ? base : `${base}_${seen}`;
    python.set(pythonId, our);
    if (explicit) python.set(explicit, our);
  }
  return python;
}

/** The address of a page, used to resolve its links. */
export function routeOf(file: string): string {
  const withoutExtension = file.replace(PAGE, '');
  if (withoutExtension === 'index') return '/';
  if (withoutExtension.endsWith('/index')) return `/${withoutExtension.slice(0, -'index'.length)}`;
  return `/${withoutExtension}/`;
}

/**
 * Rewrites the internal links of one page. `anchors` holds the anchor map of every page,
 * keyed by source file.
 */
export function rewriteLinks(
  text: string,
  file: string,
  fixer: LinkFixer,
  anchors: Map<string, Map<string, string>>,
): string {
  const byRoute = new Map<string, string>();
  for (const page of fixer.pages) byRoute.set(normalizeRoute(fixer.route(page)), page);

  const locate = (from: string, pathname: string): { page?: string; asset?: string } => {
    if (pathname.startsWith('/')) {
      const asFile = pathname.replace(/^\//, '');
      if (fixer.pages.has(asFile)) return { page: asFile };
      if (fixer.files.has(asFile)) return { asset: asFile };
      const folded = `${asFile.replace(/\/$/, '')}/index.md`;
      if (fixer.pages.has(folded)) return { page: folded };
      return { page: byRoute.get(normalizeRoute(pathname)) };
    }

    // MkDocs reads a Markdown link from the page's file (`../guide/page.md`), while a
    // browser reads raw HTML from the page's address (`../img/logo.png`). Real projects
    // mix both, so both are tried, file first.
    const candidates = [
      path.posix.normalize(path.posix.join(path.posix.dirname(from), pathname)),
      path.posix.normalize(path.posix.join(fixer.route(from), pathname)).replace(/^\//, ''),
    ];
    for (const candidate of candidates) {
      if (candidate.startsWith('..')) continue;
      if (PAGE.test(candidate)) {
        const page = candidate.replace(PAGE, '');
        const found = byRoute.get(normalizeRoute(page === 'index' ? '/' : page));
        if (found) return { page: found };
        continue;
      }
      const page = byRoute.get(normalizeRoute(candidate));
      if (page) return { page };
      if (fixer.files.has(candidate)) return { asset: candidate };
      const folded = `${candidate.replace(/\/$/, '')}/index.md`;
      if (fixer.pages.has(folded)) return { page: folded };
    }
    return {};
  };

  const fix = (target: string, page: string): string => {
    // A template target is not an address yet; the Jinja warning covers it.
    if (/\{\{|\{%/.test(target)) return target;
    // `/page.md/#anchor` is the same page as `/page.md#anchor`.
    const clean = target.replace(/(\.(?:md|markdown))\/+(?=[#?]|$)/i, '$1');
    const hashAt = clean.indexOf('#');
    const queryAt = clean.indexOf('?');
    const cut = [hashAt, queryAt].filter((at) => at !== -1).sort((a, b) => a - b)[0] ?? clean.length;
    const pathname = clean.slice(0, cut);
    const suffix = clean.slice(cut);
    const fragment = hashAt === -1 ? '' : clean.slice(hashAt + 1).split('?')[0]!;

    if (pathname === '') {
      // A link inside the same page.
      const renamed = anchors.get(page)?.get(fragment);
      if (fragment && renamed && renamed !== fragment) {
        fixer.renamed(page, page, fragment, renamed);
        return `#${renamed}`;
      }
      return target;
    }

    const found = locate(page, pathname);
    if (found.page) {
      let next = fixer.route(found.page);
      if (fragment) {
        const renamed = anchors.get(found.page)?.get(fragment);
        if (renamed && renamed !== fragment) {
          fixer.renamed(page, found.page, fragment, renamed);
          next += `#${renamed}`;
        } else {
          next += `#${fragment}`;
        }
      }
      return next;
    }
    if (found.asset) return `/${found.asset}${suffix}`;
    fixer.missing(page, target);
    return target;
  };

  const lines = text.split('\n');
  let fence: string | null = null;
  return lines
    .map((line) => {
      const marker = fenceOf(line);
      if (fence) {
        if (closesFence(marker, fence)) fence = null;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      let out = line;
      // Code spans are put aside, so a link whose label contains `code` is still one link.
      const { masked, restore } = maskCode(out);
      out = masked
        .replace(
          /(!?)\[([^\]]*)\]\(([^)\s]+)((?:\s+["'(][^)]*)?)\)/g,
          (whole, bang: string, label: string, target: string, title: string) => {
            if (EXTERNAL.test(target)) return whole;
            return `${bang}[${label}](${fix(target, file)}${title})`;
          },
        )
        // Raw HTML links and images get the same treatment: a browser resolves them
        // against the page address too.
        .replace(/(\s(?:href|src)=)(["'])(.*?)\2/g, (whole, start: string, quote: string, target: string) =>
          EXTERNAL.test(target) ? whole : `${start}${quote}${fix(target, file)}${quote}`,
        );
      out = restore(out);
      // Reference-style definitions: [label]: target
      out = out.replace(/^(\s*\[[^\]]+\]:\s*)(\S+)/, (whole, start: string, target: string) =>
        EXTERNAL.test(target) ? whole : `${start}${fix(target, file)}`,
      );
      // A link whose address comes from a template cannot be checked or followed. The line
      // is kept as a comment so nothing is lost, but the page stays valid.
      if (/(?:href|src)=["'][^"']*\{\{/.test(out) && !/^\s*<!--/.test(out)) {
        fixer.templated?.(file, out.trim());
        out = `<!-- template: ${out.trim()} -->`;
      }
      return out;
    })
    .join('\n');
}

function normalizeRoute(route: string): string {
  const clean = `/${route.replace(/^\/+|\/+$/g, '')}`;
  return clean === '/' ? '/' : `${clean}/`;
}

/**
 * Replaces each code span with a placeholder, so a rule can work on a whole line without
 * touching code, and puts them back afterwards.
 */
function maskCode(line: string): { masked: string; restore: (text: string) => string } {
  const spans: string[] = [];
  let masked = '';
  let last = 0;
  let open: string | null = null;
  let start = 0;
  for (const match of line.matchAll(/(`+)/g)) {
    const ticks = match[1]!;
    const at = match.index!;
    if (open === null) {
      masked += line.slice(last, at);
      open = ticks;
      start = at;
    } else if (ticks === open) {
      spans.push(line.slice(start, at + ticks.length));
      masked += `\uE000${spans.length - 1}\uE000`;
      open = null;
      last = at + ticks.length;
    }
  }
  if (open === null) {
    masked += line.slice(last);
  } else {
    // An unclosed run means the rest of the line is code.
    spans.push(line.slice(start));
    masked += `\uE000${spans.length - 1}\uE000`;
  }
  return {
    masked,
    restore: (text) => text.replace(/\uE000(\d+)\uE000/g, (_, at: string) => spans[Number(at)]!),
  };
}
