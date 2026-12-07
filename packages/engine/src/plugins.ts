/**
 * The plugin API, version 1. A plugin is a module listed under "plugins" in
 * docs.config.json. It works on the document tree, so what it changes appears on the
 * website, in Markdown copies, in search and for agents alike.
 */
import path from 'node:path';
import type { Diagnostic, Root } from '@mdxnew/content-model';
import type { GeneratedPage } from './content.ts';
import { isInside, type Project, sha256 } from './project.ts';
import { importRepoModule } from './repo-code.ts';

export interface PageInfo {
  route: string;
  version: string;
  source: string;
  title: string;
}

export interface DocsPlugin {
  name: string;
  apiVersion: 1;
  /** Change a page's content. Return the new tree. */
  transformPage?(tree: Root, page: PageInfo): Root | Promise<Root>;
  /** Add pages that are not files, for example from another system. */
  pages?(context: { root: string }): GeneratedPage[] | Promise<GeneratedPage[]>;
  /** Add files to the site, such as a feed. Paths start with "/". */
  files?(context: { pages: PageInfo[] }): { path: string; content: string; type: string }[];
}

export interface LoadedPlugins {
  plugins: DocsPlugin[];
  /** Changes when any plugin changes, so cached pages are rebuilt. */
  fingerprint: string;
}

export async function loadPlugins(
  project: Project,
  cacheDir: string,
  trusted: boolean,
  diagnostics: Diagnostic[],
): Promise<LoadedPlugins> {
  const plugins: DocsPlugin[] = [];
  const hashes: string[] = [];
  const report = (message: string, severity: Diagnostic['severity'] = 'error') =>
    diagnostics.push({ severity, code: 'plugin', file: 'docs.config.json', message });

  if (!trusted && project.config.plugins.length) {
    report('Plugins are code, so they are not run in this build.', 'warning');
    return { plugins, fingerprint: '' };
  }
  for (const name of project.config.plugins) {
    const file = path.resolve(project.root, name);
    if (!name.startsWith('.') || !isInside(project.root, file)) {
      report(`"${name}": plugins are files inside the project, such as "./plugins/feed.ts".`);
      continue;
    }
    try {
      const { module, hash } = await importRepoModule(file, cacheDir);
      const plugin = (module as { default?: DocsPlugin }).default;
      if (!plugin?.name || plugin.apiVersion !== 1)
        throw new Error('It must export an object with a name and apiVersion: 1.');
      plugins.push(plugin);
      hashes.push(hash);
    } catch (error) {
      report(`"${name}" could not be loaded: ${(error as Error).message}`);
    }
  }
  return { plugins, fingerprint: sha256(hashes.join()) };
}
