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
/** A link that runs code in the reader's browser. The engine refuses these, so they go. */
const UNSAFE = /^javascript:/i;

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
  /** Called when an element was commented out because its link needs a template. */
  templated?: (from: string, element: string) => void;
  /** Called when a link ran JavaScript and was removed: this project never allows it. */
  unsafe?: (from: string, target: string) => void;
  /** Called when a link points at an anchor the target page does not have. */
  unknownAnchor?: (from: string, target: string, fragment: string) => void;
  /** Called when two pages are served at the same address. */
  routeCollision?: (route: string, first: string, second: string) => void;
}

/**
 * Heading ids for one page, as Python-Markdown makes them, mapped to the ids this project
 * will make. Read from the source page, so an explicit `{ #id }` is known too.
 */
export function anchorMap(source: string, options: { keepExplicitIds?: boolean } = {}): Map<string, string> {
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
    const validExplicit =
      options.keepExplicitIds && explicit && /^[\p{L}\p{N}_.-]+$/u.test(explicit) ? explicit : undefined;
    const text = heading[1]!.replace(/\s*\{[^}]*\}\s*$/, '');
    const our = ours(text, validExplicit);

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
  for (const page of fixer.pages) {
    const route = normalizeRoute(fixer.route(page));
    const other = byRoute.get(route);
    // Two pages can be served at the same address (`foo.md` and `foo/index.md`), and then a
    // link to that address has no single right answer. Keep the last page, as before, but
    // say so instead of quietly pointing links at the wrong one.
    if (other !== undefined && other !== page) fixer.routeCollision?.(route, other, page);
    byRoute.set(route, page);
  }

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
    // A query belongs before the fragment. It is kept when a page link is rewritten, as
    // it already is for assets; a query after the `#` is part of the fragment instead.
    const query =
      queryAt !== -1 && (hashAt === -1 || queryAt < hashAt)
        ? clean.slice(queryAt, hashAt === -1 ? clean.length : hashAt)
        : '';

    if (pathname === '') {
      // A link inside the same page.
      const ids = anchors.get(page);
      const renamed = ids?.get(fragment);
      if (fragment && renamed && renamed !== fragment) {
        fixer.renamed(page, page, fragment, renamed);
        return `#${renamed}`;
      }
      if (fragment && !hasAnchor(ids, fragment)) fixer.unknownAnchor?.(page, page, fragment);
      return target;
    }

    const found = locate(page, pathname);
    if (found.page) {
      let next = fixer.route(found.page) + query;
      if (fragment) {
        const ids = anchors.get(found.page);
        const renamed = ids?.get(fragment);
        if (renamed && renamed !== fragment) {
          fixer.renamed(page, found.page, fragment, renamed);
          next += `#${renamed}`;
        } else {
          next += `#${fragment}`;
        }
        if (!hasAnchor(ids, fragment)) fixer.unknownAnchor?.(page, found.page, fragment);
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
          // A target may hold one level of parentheses: `…/Foo_(bar)` or `javascript:x(0)`.
          /(!?)\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)((?:\s+["'(][^)]*)?)\)/g,
          (whole, bang: string, label: string, target: string, title: string) => {
            if (UNSAFE.test(target)) {
              fixer.unsafe?.(file, target);
              return bang ? '' : label;
            }
            if (EXTERNAL.test(target)) return whole;
            return `${bang}[${label}](${fix(target, file)}${title})`;
          },
        )
        // Raw HTML links and images get the same treatment: a browser resolves them
        // against the page address too.
        .replace(/(\s(?:href|src)=)(["'])(.*?)\2/g, (whole, start: string, quote: string, target: string) => {
          if (UNSAFE.test(target)) {
            fixer.unsafe?.(file, target);
            return '';
          }
          return EXTERNAL.test(target) ? whole : `${start}${quote}${fix(target, file)}${quote}`;
        });
      out = restore(out);
      // Reference-style definitions: [label]: target. A definition can sit in a
      // blockquote ("> [label]: …"), which is how Material's prose sometimes writes one.
      out = out.replace(
        /^((?:[ \t]*>[ \t]?)*[ \t]*\[[^\]]+\]:[ \t]*)(\S+)/,
        (whole, start: string, target: string) => {
          // A footnote definition ("[^1]: text") is not a link: the text after the colon
          // is the note itself, not an address.
          if (/\[\^[^\]]*\]/.test(start)) return whole;
          if (UNSAFE.test(target)) {
            fixer.unsafe?.(file, target);
            return '';
          }
          return EXTERNAL.test(target) ? whole : `${start}${fix(target, file)}`;
        },
      );
      // A link whose address comes from a template cannot be checked or followed. Only the
      // element that needs the template is commented out, so text around it survives.
      const commented = commentTemplated(out);
      for (const element of commented.elements) fixer.templated?.(file, element);
      return commented.text;
    })
    .join('\n');
}

function normalizeRoute(route: string): string {
  const clean = `/${route.replace(/^\/+|\/+$/g, '')}`;
  return clean === '/' ? '/' : `${clean}/`;
}

/** Whether an anchor map knows a fragment, as a Python id or as one of our ids. */
function hasAnchor(ids: Map<string, string> | undefined, fragment: string): boolean {
  if (!ids) return false;
  if (ids.has(fragment)) return true;
  for (const ours of ids.values()) if (ours === fragment) return true;
  return false;
}

/** Elements that never have a closing tag. */
const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/**
 * Comments out each raw HTML element whose `href` or `src` comes from a template, leaving
 * the rest of the line alone. A void or self-closing tag is commented by itself; a paired
 * tag is commented with its closing tag when that is on the same line, and by itself
 * otherwise, so no visible text is lost either way.
 */
function commentTemplated(line: string): { text: string; elements: string[] } {
  if (/^\s*<!--/.test(line)) return { text: line, elements: [] };
  // Tags are matched with their quoted attributes, so a `>` inside one does not end them.
  const tag = /<!--[\s\S]*?-->|<([a-zA-Z][a-zA-Z0-9:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g;
  const elements: string[] = [];
  let out = '';
  let last = 0;
  for (const match of line.matchAll(tag)) {
    if (match.index! < last) continue; // inside an element that was already commented out
    const whole = match[0]!;
    const name = match[1]?.toLowerCase();
    if (!name) continue; // an HTML comment: what is inside it is not an element of its own
    if (!/\b(?:href|src)\s*=\s*["'][^"']*\{\{/.test(whole)) continue;
    const start = match.index!;
    let stop = start + whole.length;
    if (!VOID_ELEMENTS.has(name) && !/\/>$/.test(whole)) {
      const close = closingTagEnd(line, name, stop);
      if (close !== -1) stop = close;
    }
    const element = line.slice(start, stop);
    out += `${line.slice(last, start)}<!-- template: ${element} -->`;
    last = stop;
    elements.push(element);
  }
  out += line.slice(last);
  return { text: out, elements };
}

/** The end of the closing tag matching `<name>` opened before `from`, or -1. */
function closingTagEnd(line: string, name: string, from: number): number {
  const tag = new RegExp(`<(/?)${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi');
  let depth = 1;
  for (const match of line.slice(from).matchAll(tag)) {
    if (match[1] === '/') {
      depth -= 1;
      if (depth === 0) return from + match.index! + match[0]!.length;
    } else if (!/\/>$/.test(match[0]!)) {
      depth += 1;
    }
  }
  return -1;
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
