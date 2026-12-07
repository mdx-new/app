/**
 * `docs bundle`: one folder that works with no network.
 *
 * It holds the static site (open `site/index.html` in a browser), the same pages as
 * Markdown with a search index (`docs-offline.json`), and the files an agent looks for.
 * An agent can then run `docs mcp --bundle docs-offline.json` on a machine that has never
 * seen the repository.
 *
 * Only pages anyone may read are included: a bundle is meant to be copied and carried.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from '@mdxnew/engine';
import { bold, dim, printDiagnostics, shortPath, summary } from '../report.ts';
import { offlineBundle } from '../source.ts';

export interface BundleCommandOptions {
  root: string;
  outDir: string;
  strict: boolean;
  untrusted: boolean;
}

/** Files an agent looks for, read back from the built site so the two cannot disagree. */
const AGENT_FILES = [
  '/skill.md',
  '/AGENTS.md',
  '/llms.txt',
  '/llms-full.txt',
  '/.well-known/agent-skills/index.json',
];

export async function bundleCommand(options: BundleCommandOptions): Promise<number> {
  const folder = path.join(options.outDir, 'offline');
  const siteDir = path.join(folder, 'site');
  mkdirSync(folder, { recursive: true });

  // The build writes both a static site and a server bundle. An offline copy only needs
  // the site, so the bundle it just wrote is removed rather than carried around.
  const result = await build({
    root: options.root,
    outDir: folder,
    target: 'static',
    trusted: !options.untrusted,
  });
  rmSync(path.join(folder, 'bundle'), { recursive: true, force: true });
  const { errors, warnings } = printDiagnostics(result.diagnostics);

  const bundle = await offlineBundle({ root: options.root });
  for (const file of AGENT_FILES) {
    const onDisk = path.join(siteDir, file);
    if (existsSync(onDisk)) bundle.files[file] = readFileSync(onDisk, 'utf8');
  }

  const json = path.join(folder, 'docs-offline.json');
  writeFileSync(json, JSON.stringify(bundle));

  writeFileSync(
    path.join(folder, 'README.txt'),
    [
      `${bundle.name}: an offline copy of the documentation.`,
      '',
      'Read it in a browser:',
      '  open site/index.html',
      '',
      'Give it to a coding agent (no network, no repository needed):',
      `  npx docs mcp --bundle ${path.basename(json)}`,
      `  npx docs search "words" --bundle ${path.basename(json)}`,
      `  npx docs read /some/page --bundle ${path.basename(json)}`,
      '',
      `Pages: ${bundle.pages.length}. Versions: ${bundle.versions.map((v) => v.id).join(', ')}.`,
      'Only pages anyone may read are included.',
      '',
    ].join('\n'),
  );

  const size = (JSON.stringify(bundle).length / 1024).toFixed(0);
  console.log(
    `${bold('Bundled')} ${bundle.pages.length} pages for offline use  ${summary(errors, warnings)}`,
  );
  console.log(`  Folder  ${shortPath(folder)}`);
  console.log(`  Pages   ${shortPath(json)} ${dim(`(${size} KB)`)}`);
  console.log(dim('  Open site/index.html, or point an agent at the JSON with --bundle.'));
  return errors > 0 || (options.strict && warnings > 0) ? 1 : 0;
}
