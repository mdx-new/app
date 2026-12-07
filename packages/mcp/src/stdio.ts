/**
 * Serving the documentation MCP server over stdio, for `docs mcp`.
 *
 * This is the offline path: an editor starts the command, the command reads the
 * repository or a built bundle from disk, and no network is involved at all.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

export type DocsServerFactory = () => McpServer | Promise<McpServer>;

export interface StdioOptions {
  onerror?: (error: Error) => void;
}

export function serveDocsStdio(factory: DocsServerFactory, options: StdioOptions = {}) {
  return serveStdio(() => factory(), options.onerror ? { onerror: options.onerror } : {});
}
