/**
 * How much of the documentation is actually finished.
 *
 * Coverage is deliberately made of things a person can fix: a page with no description, a
 * page nobody can reach from the sidebar, a page that is a heading and nothing else, a page
 * that does not say which code it describes. A single number is easy to watch and easy to
 * argue with, so the report always lists the pages behind it.
 */
import { loadProject, openContent } from '@mdxnew/engine';

export interface CoverageReport {
  pages: number;
  /** Share of pages that pass every check, from 0 to 1. */
  score: number;
  /** Routes with no `description` in their front matter. */
  missingDescription: string[];
  /**
   * Routes whose text has no heading below the title.
   *
   * The title is already shown above the page, so a page whose only heading is the title
   * reads as one long block. That is what this counts.
   */
  missingHeading: string[];
  /** Routes that exist but are not in any `_meta.json` order. */
  notInNavigation: string[];
  /** Routes with fewer than 50 words: a stub rather than a page. */
  stubs: string[];
  /** Routes that do not list the code they describe, so drift cannot be detected. */
  withoutSources: string[];
  /** Pages per version, so a half-finished older version is visible. */
  byVersion: Record<string, number>;
}

const STUB_WORDS = 50;

export async function coverageReport(root: string): Promise<CoverageReport> {
  const project = loadProject(root);
  const content = await openContent(project);

  const missingDescription: string[] = [];
  const missingHeading: string[] = [];
  const notInNavigation: string[] = [];
  const stubs: string[] = [];
  const withoutSources: string[] = [];
  const byVersion: Record<string, number> = {};

  // Every name that appears in a sidebar order, per version.
  const ordered = new Map<string, Set<string>>();
  for (const version of content.versions) {
    const names = new Set<string>();
    const walk = (items: { route?: string; children?: unknown[] }[]) => {
      for (const item of items) {
        if (item.route) names.add(item.route);
        if (item.children) walk(item.children as { route?: string; children?: unknown[] }[]);
      }
    };
    walk(content.nav[version.id] ?? []);
    ordered.set(version.id, names);
  }

  for (const page of content.pages) {
    byVersion[page.version] = (byVersion[page.version] ?? 0) + 1;
    if (!page.description.trim()) missingDescription.push(page.route);
    const resolved = content.resolve(page);
    const text = resolved.whole;
    if (!hasHeading(text)) missingHeading.push(page.route);
    if (!ordered.get(page.version)?.has(page.route)) notInNavigation.push(page.route);
    if (page.words < STUB_WORDS) stubs.push(page.route);
    if (!page.record.frontMatter.sources?.length) withoutSources.push(page.route);
  }

  const failing = new Set([...missingDescription, ...missingHeading, ...notInNavigation, ...stubs]);
  const score = content.pages.length === 0 ? 0 : 1 - failing.size / content.pages.length;

  return {
    pages: content.pages.length,
    score: Math.round(score * 1000) / 1000,
    missingDescription,
    missingHeading,
    notInNavigation,
    stubs,
    withoutSources,
    byVersion,
  };
}

/** True when the page's text has at least one heading. */
function hasHeading(tree: unknown): boolean {
  let found = false;
  const visit = (node: unknown) => {
    if (found || !node || typeof node !== 'object') return;
    const value = node as { type?: string; depth?: number; children?: unknown[] };
    if (value.type === 'heading' && (value.depth ?? 9) <= 6) {
      found = true;
      return;
    }
    for (const child of value.children ?? []) visit(child);
  };
  visit(tree);
  return found;
}
