/**
 * `docs search`, `docs read` and `docs list`: the same answers the MCP server gives, for
 * an agent that has a terminal but no MCP client, and for a person checking what an agent
 * would see. Everything is read from the folder, so it works with no network at all.
 */
import { readFileSync } from 'node:fs';
import { type DocsSource, grepDocs, listPages, listVersions, readPage, searchDocs } from '@mdxnew/mcp';
import { bold, dim, red } from '../report.ts';
import { bundleSource, type OfflineBundle, repoSource } from '../source.ts';

export interface AgentCommandOptions {
  root: string;
  json: boolean;
  version?: string;
  limit?: number;
  /** A file written by `docs bundle`, used instead of the folder. */
  bundle?: string;
}

/** The pages come from a bundle when one is given, and from the folder otherwise. */
async function openSource(options: AgentCommandOptions): Promise<DocsSource> {
  if (!options.bundle) return repoSource({ root: options.root });
  const text = readFileSync(options.bundle, 'utf8');
  return bundleSource(JSON.parse(text) as OfflineBundle);
}

export async function searchCommand(query: string, options: AgentCommandOptions): Promise<number> {
  if (!query.trim()) {
    console.error(red('Give something to search for: docs search "install"'));
    return 1;
  }
  const source = await openSource(options);
  const result = await searchDocs(source, { query, version: options.version, limit: options.limit });
  if (options.json) {
    const hits = await source.search(query, { version: options.version, limit: options.limit });
    console.log(JSON.stringify(hits, null, 2));
    return hits.length ? 0 : 1;
  }
  console.log(result.text);
  return result.text.includes('Nothing matched') ? 1 : 0;
}

export async function readCommand(route: string, options: AgentCommandOptions): Promise<number> {
  if (!route) {
    console.error(red('Give a page: docs read /guide/install'));
    return 1;
  }
  const source = await openSource(options);
  const result = await readPage(source, { route, version: options.version });
  if (options.json) {
    const page = await source.read(route, { version: options.version });
    console.log(JSON.stringify(page, null, 2));
    return page ? 0 : 1;
  }
  console.log(result.text);
  return result.isError ? 1 : 0;
}

export async function listCommand(options: AgentCommandOptions): Promise<number> {
  const source = await openSource(options);
  if (options.json) {
    const entries = await source.list({ version: options.version });
    console.log(JSON.stringify(entries, null, 2));
    return 0;
  }
  console.log((await listPages(source, { version: options.version })).text);
  return 0;
}

export async function versionsCommand(options: AgentCommandOptions): Promise<number> {
  const source = await openSource(options);
  if (options.json) {
    console.log(JSON.stringify(await source.versions(), null, 2));
    return 0;
  }
  console.log((await listVersions(source)).text);
  return 0;
}

/** `docs grep`: the same pattern search the MCP server offers, for a terminal. */
export async function grepCommand(pattern: string, options: AgentCommandOptions): Promise<number> {
  if (!pattern) {
    console.error(red('Give a pattern: docs grep "API_KEY"'));
    return 1;
  }
  const source = await openSource(options);
  const result = await grepDocs(source, { pattern, version: options.version, limit: options.limit });
  if (options.json) {
    const matches = await source.grep(pattern, { version: options.version, limit: options.limit });
    console.log(JSON.stringify(matches, null, 2));
    return matches.length ? 0 : 1;
  }
  console.log(result.text);
  return result.isError ? 1 : 0;
}

/** Printed by `docs help` so the commands are discoverable. */
export const AGENT_HELP = `${bold('For agents')}
  docs search <words>             find pages by keyword        --json --version --limit
  docs read <route>               print one page as Markdown   --json --version
  docs list                       every page, in sidebar order --json --version
  docs grep <pattern>             find a regular expression    --json --version --limit
  docs versions                   which versions exist         --json
  docs mcp                        serve these docs over MCP on stdin/stdout
                                  add --write to offer the authoring tools
${dim('All of these read the folder directly, so they work with no network.')}`;
