/**
 * Imports one original project and builds the result, the way `docs import` and `docs build`
 * do, and writes down what the scorer needs to know: the pages, the sidebar, the redirects
 * and every problem the build reported. Run by trial.ts, one process for each site.
 *
 *   tsx build-site.ts <tool> <project folder> <output folder> <cache folder>
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build, loadProject, openContent } from '../../packages/engine/src/index.ts';
import {
  importDocusaurus,
  importGitbook,
  importMintlify,
  importMkdocs,
  importNextra,
} from '../../packages/importers/src/index.ts';

const IMPORTERS = {
  mkdocs: importMkdocs,
  mintlify: importMintlify,
  gitbook: importGitbook,
  docusaurus: importDocusaurus,
  nextra: importNextra,
};

async function main() {
  const [tool, root, out, cacheDir, repoRoot] = process.argv.slice(2) as [
    keyof typeof IMPORTERS,
    string,
    string,
    string,
    string | undefined,
  ];
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Smaller copies of pictures are slow to make and are named by their content, so they are
  // kept from one run to the next. Everything else is built from nothing every time.
  mkdirSync(cacheDir, { recursive: true });
  for (const name of readdirSync(cacheDir))
    if (name !== 'images') rmSync(path.join(cacheDir, name), { recursive: true, force: true });
  try {
    const started = performance.now();
    IMPORTERS[tool]({
      root,
      out: path.join(out, 'project'),
      ...(repoRoot && (tool === 'docusaurus' || tool === 'gitbook' || tool === 'mkdocs') ? { repoRoot } : {}),
    });
    const imported = performance.now();
    const result = await build({
      root: path.join(out, 'project'),
      outDir: path.join(out, 'dist'),
      trusted: false,
      cacheDir,
    });
    const content = await openContent(loadProject(path.join(out, 'project')));
    const contentDir = `${content.project.config.contentDir}/`;
    writeFileSync(
      path.join(out, 'build.json'),
      JSON.stringify({
        importSeconds: (imported - started) / 1000,
        buildSeconds: (performance.now() - imported) / 1000,
        basePath: content.project.config.basePath,
        pages: content.pages.map((page) => ({
          route: page.route,
          source: page.source,
          file: page.source.startsWith(contentDir) ? page.source.slice(contentDir.length) : page.source,
        })),
        nav: content.nav[content.defaultVersion],
        redirects: content.redirects,
        diagnostics: result.diagnostics,
      }),
    );
  } catch (error) {
    writeFileSync(path.join(out, 'failed.txt'), error instanceof Error ? error.message : String(error));
  }
}

void main();
