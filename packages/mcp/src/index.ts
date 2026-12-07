export type { McpHttpHandler } from '@modelcontextprotocol/server';
export {
  type AuthoringServerOptions,
  createAuthoringServer,
  pageExists,
} from './authoring.ts';
export { compilePattern, findLines, isValidPattern, type LineMatch } from './grep.ts';
export { createDocsHandler, type DocsHandlerOptions, type DocsServerFactory } from './http.ts';
export { orderByNav, pathsFromNav } from './nav.ts';
export { createDocsServer, type DocsServerOptions, registerReadTools } from './server.ts';
export {
  authoringAgentsSection,
  authoringSkill,
  type SkillOptions,
  skillSlug,
} from './skill.ts';
export {
  type DocEntry,
  type DocHit,
  type DocMatch,
  type DocPage,
  type DocsSource,
  type DocVersion,
  defaultVersion,
  normalizeRoute,
} from './source.ts';
export {
  grepDocs,
  listPages,
  listVersions,
  pageUrl,
  readPage,
  searchDocs,
  type ToolResult,
} from './tools.ts';
