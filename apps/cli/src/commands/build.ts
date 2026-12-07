/** `docs build`: writes the static site and the server bundle to dist/. */
import { build, loadProject, openContent } from '@mdxnew/engine';
import { bold, dim, printDiagnostics, shortPath, summary } from '../report.ts';
import { rememberRoutes } from './check.ts';

export interface BuildCommandOptions {
  root: string;
  outDir: string;
  basePath?: string;
  server: boolean;
  strict: boolean;
  untrusted: boolean;
}

export async function buildCommand(options: BuildCommandOptions): Promise<number> {
  const result = await build({
    root: options.root,
    outDir: options.outDir,
    basePath: options.basePath,
    target: options.server ? 'server' : 'static',
    trusted: !options.untrusted,
  });
  const { errors, warnings } = printDiagnostics(result.diagnostics);
  const { pages, rendered, reused, milliseconds } = result.stats;
  console.log(
    `${bold('Built')} ${pages} pages in ${milliseconds} ms ${dim(`(${rendered} drawn, ${reused} reused)`)}  ${summary(errors, warnings)}`,
  );
  console.log(`  Static site  ${shortPath(options.outDir)}/site`);
  console.log(`  Server bundle  ${shortPath(options.outDir)}/bundle`);
  if (result.manifest.restricted)
    console.log(dim('  Private pages are only in the server bundle; the static site leaves them out.'));

  const content = await openContent(loadProject(options.root));
  rememberRoutes(options.root, content.pages);
  return errors > 0 || (options.strict && warnings > 0) ? 1 : 0;
}
