/**
 * Serving the documentation MCP server over HTTP.
 *
 * The handler is web-standard (`{ fetch }`), so the same code works behind Hono, Express
 * or a Cloudflare Worker. It is stateless: every request builds a fresh server from the
 * factory, which is what lets the caller bind one reader's access scope to one request.
 */
import { createMcpHandler, type McpHttpHandler, type McpServer } from '@modelcontextprotocol/server';

export type DocsServerFactory = () => McpServer | Promise<McpServer>;

export interface DocsHandlerOptions {
  /** Called for errors that happen outside a request, such as a malformed body. */
  onerror?: (error: Error) => void;
  /** Largest request body accepted, in bytes. Default 1 MB: our tools take small inputs. */
  maxRequestBodySize?: number;
}

export function createDocsHandler(
  factory: DocsServerFactory,
  options: DocsHandlerOptions = {},
): McpHttpHandler {
  return createMcpHandler(() => factory(), {
    legacy: 'stateless',
    maxRequestBodySize: options.maxRequestBodySize ?? 1024 * 1024,
    ...(options.onerror ? { onerror: options.onerror } : {}),
  });
}
