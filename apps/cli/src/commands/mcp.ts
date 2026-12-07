/**
 * `docs mcp`: the documentation MCP server over stdin and stdout.
 *
 * An editor or agent starts this command and talks to it directly. Nothing is sent over
 * the network: the pages are read from the folder, so this works on a plane and inside a
 * network that allows no outbound connections.
 *
 * With `--write` the server also offers the authoring tools: create, update, delete and
 * move pages, set the sidebar order, and propose several files at once. Those tools never
 * write on their own. They store a proposal in `.docs-changes/`, and `docs changes apply`
 * writes it, so an agent cannot change the documentation without a person agreeing.
 *
 * Standard output belongs to the protocol, so every message for a person goes to standard
 * error instead.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileChangeStore, fileWorkspace } from '@mdxnew/authoring';
import { loadProject, openContent } from '@mdxnew/engine';
import { createAuthoringServer, createDocsServer } from '@mdxnew/mcp';
import { serveDocsStdio } from '@mdxnew/mcp/stdio';
import { bundleSource, type OfflineBundle, repoSource } from '../source.ts';

export interface McpCommandOptions {
  root: string;
  /** A file written by `docs bundle`, used instead of the folder. */
  bundle?: string;
  /** Offer the tools that propose changes, not only the ones that read. */
  write?: boolean;
  /** Write proposals straight away instead of waiting for `docs changes apply`. */
  apply?: boolean;
  /** Where proposals wait. Defaults to `.docs-changes` in the project. */
  changes?: string;
}

export async function mcpCommand(options: McpCommandOptions): Promise<void> {
  const source = options.bundle
    ? bundleSource(JSON.parse(readFileSync(options.bundle, 'utf8')) as OfflineBundle)
    : await repoSource({ root: options.root });

  if (!options.write) {
    console.error(`Serving ${source.name} over MCP on stdin/stdout. Press Ctrl-C to stop.`);
    serveDocsStdio(() => createDocsServer(source), {
      onerror: (error) => console.error(`MCP: ${error.message}`),
    });
    return;
  }

  // The authoring tools need the folder, so a bundle cannot be edited: it is a copy of a
  // site, not a project.
  if (options.bundle) {
    throw new Error('--write needs the project folder, not a bundle. Leave out --bundle.');
  }
  const project = loadProject(options.root);
  const content = await openContent(project);
  const contentDir = path.relative(project.root, project.contentDir).split(path.sep).join('/');
  const workspace = fileWorkspace(project.root, contentDir || '.');
  const store = fileChangeStore(workspace, {
    dir: options.changes
      ? path.resolve(options.root, options.changes)
      : path.join(project.root, '.docs-changes'),
    autoApply: options.apply ?? false,
  });

  console.error(
    `Serving ${source.name} over MCP on stdin/stdout, with the authoring tools. ${
      options.apply ? 'Changes are written at once.' : 'Changes are proposed for review.'
    } Press Ctrl-C to stop.`,
  );
  serveDocsStdio(
    () =>
      createAuthoringServer({
        source,
        workspace,
        options: { contentDir: contentDir || '.', defaultVersion: content.defaultVersion },
        store,
        canWrite: true,
        canApply: options.apply ?? false,
        name: source.name,
      }),
    { onerror: (error) => console.error(`MCP: ${error.message}`) },
  );
}
