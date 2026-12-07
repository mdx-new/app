/**
 * Checking a documentation folder without building it.
 *
 * This is the same work `docs check` does, exposed to an agent so it can find out whether
 * its own edit is sound before proposing it. The build and the agent therefore agree: one
 * set of rules, one set of messages.
 */
import type { Diagnostic } from '@mdxnew/content-model';
import { loadProject, openContent } from '@mdxnew/engine';

export interface BrokenLink {
  /** The page the link is on, as a route. */
  route: string;
  /** The file the link is on, for an editor to open. */
  file: string;
  line?: number;
  /** What the link points at, as written. */
  target: string;
  kind: 'page' | 'anchor' | 'file';
  message: string;
  hint?: string;
}

export interface ValidationReport {
  pages: number;
  errors: Diagnostic[];
  warnings: Diagnostic[];
  brokenLinks: BrokenLink[];
}

const LINK_CODES: Record<string, BrokenLink['kind']> = {
  'broken-link': 'page',
  'broken-anchor': 'anchor',
  'broken-file': 'file',
};

/** The target of a broken link, taken from the message the compiler wrote. */
function targetOf(message: string): string {
  const quoted = /"([^"]+)"/.exec(message);
  return quoted?.[1] ?? message;
}

export async function validateWorkspace(root: string): Promise<ValidationReport> {
  const project = loadProject(root);
  const content = await openContent(project);
  const diagnostics: Diagnostic[] = [...project.diagnostics, ...content.diagnostics];
  const routeOf = new Map(content.pages.map((page) => [page.source, page.route]));

  for (const page of content.pages) {
    diagnostics.push(...content.resolve(page).diagnostics);
  }

  const unique = [
    ...new Map(diagnostics.map((d) => [`${d.file}\0${d.line}\0${d.code}\0${d.message}`, d])).values(),
  ];

  const brokenLinks: BrokenLink[] = unique
    .filter((d) => LINK_CODES[d.code])
    .map((d) => ({
      route: routeOf.get(d.file) ?? d.file,
      file: d.file,
      ...(d.line === undefined ? {} : { line: d.line }),
      target: targetOf(d.message),
      kind: LINK_CODES[d.code]!,
      message: d.message,
      ...(d.hint ? { hint: d.hint } : {}),
    }));

  return {
    pages: content.pages.length,
    errors: unique.filter((d) => d.severity === 'error'),
    warnings: unique.filter((d) => d.severity === 'warning'),
    brokenLinks,
  };
}
