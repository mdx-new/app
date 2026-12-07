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

/** Turns a glob into a regular expression. `**` crosses folders, `*` and `?` do not. */
export function globToRegExp(pattern: string): RegExp {
  let out = '';
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]!;
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        // `**/` also matches no folder at all, so `src/**/a.ts` matches `src/a.ts`.
        if (pattern[index + 2] === '/') {
          out += '(?:.*/)?';
          index += 2;
        } else {
          out += '.*';
          index += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (char === '?') {
      out += '[^/]';
    } else if ('\\^$.|+()[]{}'.includes(char)) {
      out += `\\${char}`;
    } else {
      out += char;
    }
  }
  return new RegExp(`^${out}$`);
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
