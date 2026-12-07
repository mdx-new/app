/**
 * `docs check`: every problem in the project, without building it. Also notices pages
 * that moved, and edits that will change older versions too.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Diagnostic } from '@mdxnew/content-model';
import { type Content, loadProject, matchRedirect, openContent } from '@mdxnew/engine';
import { printDiagnostics, summary } from '../report.ts';

export async function check(options: { root: string; strict: boolean; json?: boolean }): Promise<number> {
  const project = loadProject(options.root);
  const content = await openContent(project);
  const diagnostics: Diagnostic[] = [...content.diagnostics];
  for (const page of content.pages) diagnostics.push(...content.resolve(page).diagnostics);
  diagnostics.push(...movedPages(content), ...sharedWithOlderVersions(content));
  const unique = [
    ...new Map(diagnostics.map((d) => [`${d.file}\0${d.line}\0${d.code}\0${d.message}`, d])).values(),
  ];

  if (options.json) {
    console.log(JSON.stringify(unique, null, 2));
  } else {
    const { errors, warnings } = printDiagnostics(unique);
    console.log(`Checked ${content.pages.length} pages. ${summary(errors, warnings)}`);
  }
  const failed = unique.some((d) => d.severity === 'error') || (options.strict && unique.length > 0);
  return failed ? 1 : 0;
}

type Routes = Record<string, { title: string; fingerprint: string }>;
const routesFile = (root: string) => path.join(root, '.docs-cache', 'routes.json');

/** Remembers which addresses exist, so a later check can spot a page that moved. */
export function rememberRoutes(
  root: string,
  pages: { route: string; title: string; fingerprint: string }[],
): void {
  mkdirSync(path.dirname(routesFile(root)), { recursive: true });
  const routes: Routes = Object.fromEntries(
    pages.map((p) => [p.route, { title: p.title, fingerprint: p.fingerprint }]),
  );
  writeFileSync(routesFile(root), JSON.stringify(routes));
}

function movedPages(content: Content): Diagnostic[] {
  const file = routesFile(content.project.root);
  if (!existsSync(file)) return [];
  const before = JSON.parse(readFileSync(file, 'utf8')) as Routes;
  const now = new Set(content.pages.map((p) => p.route));

  return Object.entries(before)
    .filter(([route]) => !now.has(route) && !matchRedirect(content.redirects, route))
    .map(([route, old]) => {
      const added = content.pages.filter((p) => !before[p.route]);
      const target =
        added.find((p) => p.fingerprint === old.fingerprint) ?? added.find((p) => p.title === old.title);
      return {
        severity: 'warning',
        code: 'moved-page',
        file: 'redirects.txt',
        message: `The page at ${route} is gone, so old links to it will break.`,
        hint: target ? `Add this line to redirects.txt:  ${route} ${target.route}` : 'Add a redirect for it.',
      };
    });
}

/** A page with no overlay is shared, so editing it changes older versions as well. */
function sharedWithOlderVersions(content: Content): Diagnostic[] {
  if (content.versions.length < 2) return [];
  let changed: Set<string>;
  try {
    const output = execFileSync(
      'git',
      ['-C', content.project.root, 'diff', '--name-only', '--relative', 'HEAD'],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
    changed = new Set(output.split('\n').filter(Boolean));
  } catch {
    return [];
  }
  const affected = new Map<string, string[]>();
  for (const page of content.pages) {
    if (page.version === content.defaultVersion || !changed.has(page.source)) continue;
    affected.set(page.source, [...(affected.get(page.source) ?? []), page.version]);
  }
  return [...affected].map(([source, versions]) => ({
    severity: 'warning',
    code: 'affects-older-versions',
    file: source,
    message: `Your change also affects ${versions.join(', ')}.`,
    hint: `To keep the old text there: docs version pin ${versions[0]} ${source}`,
  }));
}
