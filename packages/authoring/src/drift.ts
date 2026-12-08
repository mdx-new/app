/**
 * Which pages a code change has made out of date.
 *
 * A page says which code it describes in its front matter:
 *
 *     sources: ["src/webhooks/*.ts", "packages/sdk/retry.ts"]
 *
 * When those files change, the page is probably stale. This is deliberately not a model
 * and not a guess: it compares two lists of paths, so the answer is the same every time
 * and a person can check it by hand. Drafting the fix is a separate, optional step.
 */
import { loadProject, openContent } from '@mdxnew/engine';

export interface StalePage {
  route: string;
  /** The page's file, for an editor to open. */
  file: string;
  /** The patterns the page listed. */
  sources: string[];
  /** The changed files that matched one of those patterns. */
  changed: string[];
}

/** Matches one path segment against one glob segment: `*` is any run, `?` is one character. */
function segmentMatches(glob: string, segment: string): boolean {
  let at = 0;
  let text = 0;
  // Where the last `*` was, and how much of the segment it has taken so far. When a
  // later character fails, the match backs up to that star and gives it one more
  // character, which is the usual wildcard walk and never branches exponentially.
  let star = -1;
  let mark = 0;
  while (text < segment.length) {
    if (at < glob.length && (glob[at] === '?' || glob[at] === segment[text])) {
      at += 1;
      text += 1;
    } else if (at < glob.length && glob[at] === '*') {
      star = at;
      mark = text;
      at += 1;
    } else if (star !== -1) {
      at = star + 1;
      mark += 1;
      text = mark;
    } else {
      return false;
    }
  }
  while (at < glob.length && glob[at] === '*') at += 1;
  return at === glob.length;
}

/**
 * Matches a path against a glob, one segment at a time. `**` matches any number of
 * segments, so the work grows with the pattern and the path, never exponentially.
 */
function segmentsMatch(glob: string[], path: string[]): boolean {
  // `previous[at]` is true when the glob so far matches the first `at` path segments.
  let previous = new Array<boolean>(path.length + 1).fill(false);
  previous[0] = true;
  for (const segment of glob) {
    const current = new Array<boolean>(path.length + 1).fill(false);
    if (segment === '**') {
      // Any number of segments, including none: stay put, or take one more.
      current[0] = previous[0]!;
      for (let at = 1; at <= path.length; at++) current[at] = previous[at]! || current[at - 1]!;
    } else {
      for (let at = 1; at <= path.length; at++) {
        current[at] = previous[at - 1]! && segmentMatches(segment, path[at - 1]!);
      }
    }
    previous = current;
  }
  return previous[path.length] ?? false;
}

/** A glob turned into a matcher: call it with a path, or use `.test` as before. */
export interface GlobMatcher {
  (path: string): boolean;
  test(path: string): boolean;
}

/**
 * Turns a glob into a matcher. `**` crosses folders, `*` and `?` do not.
 *
 * The name is kept for callers. This used to return a RegExp, and each `**` folder
 * wildcard became an optional any-prefix group; several of those nested into exponential
 * backtracking, so a page could hang the worker for seconds just by listing such a pattern
 * in its `sources`.
 */
export function globToRegExp(pattern: string): GlobMatcher {
  const segments = pattern.split('/');
  const matcher = ((path: string) => segmentsMatch(segments, path.split('/'))) as GlobMatcher;
  matcher.test = matcher;
  return matcher;
}

export function matchesGlob(pattern: string, file: string): boolean {
  const clean = file.replace(/^\.\//, '').replace(/\\/g, '/');
  return globToRegExp(pattern.replace(/^\.\//, '')).test(clean);
}

/** Every page whose `sources` match at least one changed file. */
export async function stalePages(root: string, changedFiles: string[]): Promise<StalePage[]> {
  const project = loadProject(root);
  const content = await openContent(project);
  const changed = changedFiles.map((file) => file.replace(/^\.\//, '').replace(/\\/g, '/'));
  const stale: StalePage[] = [];

  for (const page of content.pages) {
    const sources = page.record.frontMatter.sources ?? [];
    if (sources.length === 0) continue;
    const hits = changed.filter((file) => sources.some((pattern) => matchesGlob(pattern, file)));
    if (hits.length > 0) {
      stale.push({ route: page.route, file: page.source, sources, changed: hits });
    }
  }
  return stale;
}

/** Every code file that no page claims to describe. */
export async function undocumentedCode(root: string, codeFiles: string[]): Promise<{ file: string }[]> {
  const project = loadProject(root);
  const content = await openContent(project);
  const patterns = content.pages.flatMap((page) => page.record.frontMatter.sources ?? []);
  return codeFiles
    .map((file) => file.replace(/^\.\//, '').replace(/\\/g, '/'))
    .filter((file) => !patterns.some((pattern) => matchesGlob(pattern, file)))
    .map((file) => ({ file }));
}
