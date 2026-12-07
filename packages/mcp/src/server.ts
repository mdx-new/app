/**
 * The documentation MCP server: five tools over a DocsSource.
 *
 * The same factory serves the remote server (one HTTP request at a time, in
 * ./http.ts) and the local one (`docs mcp`, over stdio, in ./stdio.ts). Defining the
 * tools once means the two can never drift apart.
 */
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { DocsSource } from './source.ts';
import { grepDocs, listPages, listVersions, readPage, searchDocs, type ToolResult } from './tools.ts';

export interface DocsServerOptions {
  /** The name an MCP client shows. Defaults to the site's name. */
  name?: string;
  version?: string;
}

const versionField = z
  .string()
  .optional()
  .describe('A version id from list_versions. Leave empty for the default version.');

export function createDocsServer(source: DocsSource, options: DocsServerOptions = {}): McpServer {
  const server = new McpServer(
    { name: options.name ?? source.name, version: options.version ?? '1.0.0' },
    { capabilities: { tools: {} } },
  );
  registerReadTools(server, source);
  return server;
}

/**
 * The five reading tools, registered on any server.
 *
 * The authoring server in ./authoring.ts adds writing and analysis on top of the same
 * five, so an agent that can edit still reads with the tools it already knows.
 */
export function registerReadTools(server: McpServer, source: DocsSource): void {
  const answer = (result: ToolResult) => ({
    content: [{ type: 'text' as const, text: result.text }],
    ...(result.isError ? { isError: true } : {}),
  });

  server.registerTool(
    'list_pages',
    {
      title: 'List pages',
      description: `List every page of ${source.name}, in sidebar order, with its route. Start here when you do not know what exists.`,
      inputSchema: { version: versionField },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ version }) => answer(await listPages(source, { version })),
  );

  server.registerTool(
    'read_page',
    {
      title: 'Read a page',
      description: `Read one page of ${source.name} as Markdown. Accepts a route such as /guide/install, a full address, or a route ending in .md.`,
      inputSchema: {
        route: z.string().min(1).describe('The page route, for example /guide/install.'),
        version: versionField,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ route, version }) => answer(await readPage(source, { route, version })),
  );

  server.registerTool(
    'search_docs',
    {
      title: 'Search',
      description: `Search ${source.name} by keyword. Returns the sections that match, with their routes. Use this before read_page when you only have a question.`,
      inputSchema: {
        query: z.string().min(1).describe('Words to look for, as a person would type them.'),
        version: versionField,
        limit: z.number().int().min(1).max(25).optional().describe('How many results to return. Default 8.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, version, limit }) => answer(await searchDocs(source, { query, version, limit })),
  );

  server.registerTool(
    'grep_docs',
    {
      title: 'Grep',
      description: `Find a regular expression in the text of every page of ${source.name}. Returns the page, the line number and the line. Useful for exact names, flags and error messages.`,
      inputSchema: {
        pattern: z.string().min(1).describe('A regular expression, for example "API_KEY|token".'),
        version: versionField,
        limit: z.number().int().min(1).max(100).optional().describe('How many lines to return. Default 20.'),
        ignoreCase: z.boolean().optional().describe('Ignore letter case. Default true.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ pattern, version, limit, ignoreCase }) =>
      answer(await grepDocs(source, { pattern, version, limit, ignoreCase })),
  );

  server.registerTool(
    'list_versions',
    {
      title: 'List versions',
      description: `List the documentation versions of ${source.name}. Pass one of these ids as "version" to the other tools.`,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => answer(await listVersions(source)),
  );
}
