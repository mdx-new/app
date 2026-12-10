/**
 * Editing documentation as data: change sets, page files, navigation, checks and reports.
 *
 * Nothing in this package knows about HTTP, databases, people or models. That is what lets
 * the same code serve the command line, an MCP server and the built-in agent, and what
 * makes every rule testable on its own.
 */
export {
  applyChanges,
  type ChangeOperation,
  type ChangePreview,
  type ChangeSet,
  ChangeSetError,
  changeSet,
  checkChanges,
  diffLines,
  type FileChange,
  previewChanges,
  touchedPaths,
} from './changeset.ts';
export {
  type CoverageReport,
  coverageReport,
} from './coverage.ts';
export {
  globToRegExp,
  matchesGlob,
  type StalePage,
  stalePages,
  undocumentedCode,
} from './drift.ts';
export { type FrontMatter, readFrontMatter, writeFrontMatter } from './frontmatter.ts';
export {
  type AccessLayers,
  addedText,
  audienceFolders,
  effectiveAudiences,
  isLeakNote,
  LEAK_LINE,
  LEAK_NOTE_START,
  type LeakCheck,
  type LeakSource,
  leakNote,
  leakSources,
  normaliseLine,
  pageAudiences,
  type ReadMaterial,
} from './leaks.ts';
export {
  type Meta,
  metaPath,
  type NavOptions,
  navName,
  readMeta,
  renamedEntry,
  renderMeta,
  withOrder,
  withoutEntry,
} from './nav.ts';
export {
  type AuthoringOptions,
  type CreatePageInput,
  createPageChange,
  deletePageChange,
  findPage,
  movePageChange,
  pagesLinkingTo,
  setNavigationChange,
  type UpdatePageInput,
  updatePageChange,
} from './operations.ts';
export {
  firstHeading,
  locatePage,
  type NewPage,
  type PageLocation,
  type PageOptions,
  type PageText,
  pagePath,
  readPage,
  renderPage,
  titleOf,
} from './pages.ts';
export {
  branchName,
  type OpenedPullRequest,
  openChangePullRequest,
  type PullRequestFile,
  type PullRequestOptions,
  type PullRequestPlan,
  type PullRequestPort,
  planPullRequest,
} from './pull-request.ts';
export { type SecretFinding, scanSecrets } from './secrets.ts';
export {
  type ChangeStatus,
  type ChangeStore,
  ChangeStoreError,
  changePreview,
  describeChange,
  fileChangeStore,
  type StoredChange,
} from './store.ts';
export { sanitizeSvg } from './svg.ts';
export { type BrokenLink, type ValidationReport, validateWorkspace } from './validate.ts';
export {
  fileWorkspace,
  memoryWorkspace,
  safePath,
  type Workspace,
  WorkspaceError,
} from './workspace.ts';
