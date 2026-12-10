/**
 * What the management API sends back, written down once. The server declares these as its
 * return types and the dashboard reads them, so a change on one side that the other does
 * not expect fails the type check instead of breaking a screen.
 *
 * Types only: this package contains no code that runs. Times are milliseconds since 1970.
 */
import type { Role } from '@mdxnew/access-policy';

export type { Role };

/** Every refused request answers in this shape (RFC 9457 "problem details"). */
export interface ProblemBody {
  status: number;
  code: string;
  detail: string;
  /** Which form field was wrong, when one was. */
  field?: string;
  /** For `access_would_widen`: the pages more people would see. */
  pages?: Exposure[];
}

export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
  image: string | null;
}

export interface SignInProvider {
  id: string;
  label: string;
  social: boolean;
}

export interface Organization {
  id: string;
  slug: string;
  name: string;
}

export interface SessionInfo {
  user: User | null;
  organizations: (Organization & { role: Role })[];
  canCreateOrganization: boolean;
  needsSetup: boolean;
  signIn: { magicLink: boolean; providers: SignInProvider[] };
  docsUrl: string;
  adminUrl: string;
}

export interface Member {
  userId: string;
  role: Role;
  email: string;
  name: string;
  image: string | null;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  createdAt: number;
  expiresAt: number;
}

export interface MemberList {
  members: Member[];
  invitations: Invitation[];
  /** False when the server has no mail settings, so people must be told by hand. */
  canSendMail: boolean;
}

export interface Project {
  id: string;
  orgId: string;
  slug: string;
  name: string;
  domain: string | null;
  createdAt: number;
}

/** A named place readers can visit: "production", or a preview of a branch. */
export interface Environment {
  name: string;
  releaseId: string | null;
  updatedAt: number;
  commit: string | null;
  branch: string | null;
  pageCount: number | null;
}

export interface ProjectDetail {
  project: Project;
  role: Role;
  environments: (Environment & { url: string })[];
  siteUrl: string;
}

export interface Release {
  id: string;
  commit: string;
  branch: string;
  source: 'ci' | 'server';
  pageCount: number;
  createdBy: string;
  createdAt: number;
}

export interface HistoryEvent {
  id: string;
  releaseId: string;
  action: 'publish' | 'rollback';
  actor: string;
  message: string | null;
  createdAt: number;
  commit: string | null;
  branch: string | null;
  pageCount: number | null;
}

export interface ReleaseList {
  releases: (Release & { createdByName: string })[];
  environments: Environment[];
  history: (HistoryEvent & { actorName: string })[];
}

/** A page that more readers would be able to see after restoring an older release. */
export interface Exposure {
  route: string;
  title: string;
  from: string;
  to: string;
}

export interface PageInfo {
  route: string;
  source: string;
  version: string;
  title: string;
  audiences: string[];
}

export interface PageList {
  pages: PageInfo[];
  /** The path the site lives under, such as "/" or "/docs/". */
  basePath: string;
}

export type GrantKind = 'email' | 'email_domain' | 'idp' | 'password';

export interface Grant {
  id: string;
  audience: string;
  kind: GrantKind;
  value: string;
}

export interface AccessSettings {
  /** The audiences named by the pages that are live now. */
  audiences: string[];
  grants: Grant[];
  hasPassword: boolean;
}

export type TokenKind = 'deploy' | 'read';

export interface ApiToken {
  id: string;
  name: string;
  kind: TokenKind;
  /** The first characters of the secret, enough to tell tokens apart. */
  prefix: string;
  audiences: string[];
  createdAt: number;
  expiresAt: number | null;
  lastUsedAt: number | null;
}

/** The only time the secret value of a token is ever sent. */
export interface NewToken {
  id: string;
  token: string;
}

export type RepositoryProvider = 'github' | 'generic';

/** The repository a project is built from, when the server does the building. */
export interface Repository {
  provider: RepositoryProvider;
  /** "owner/name" on GitHub, otherwise the https address. */
  remote: string;
  branch: string;
  /** The folder holding docs.config.json; empty for the top of the repository. */
  docsRoot: string;
  installationId: string | null;
  /** Whether an access token is stored. The token itself is never sent back. */
  hasToken: boolean;
}

export interface RepositorySettings {
  repository: Repository | null;
  github: {
    /** The server has a GitHub App set up. */
    configured: boolean;
    /** This organization may use it. */
    allowed: boolean;
    webhookUrl: string;
  };
}

export interface GitHubChoices {
  /** Where to install the App on another account. */
  installUrl: string;
  installations: {
    id: string;
    account: string;
    repositories: { fullName: string; defaultBranch: string }[];
  }[];
}

export type BuildStatus = 'queued' | 'running' | 'passed' | 'failed' | 'skipped';

export interface Build {
  id: string;
  commit: string;
  branch: string;
  environment: string;
  status: BuildStatus;
  errors: number;
  warnings: number;
  releaseId: string | null;
  createdByName: string;
  createdAt: number;
  finishedAt: number | null;
}

export interface BuildDetail extends Build {
  log: string;
}

/** Which model company answers readers' questions. Named explicitly, never guessed. */
export type ModelProviderKind = 'anthropic' | 'openai' | 'google' | 'openai-compatible';

/**
 * The reader assistant's settings for one project. The key itself is never sent back;
 * `hasKey` says whether one is stored.
 */
export interface AssistantSettings {
  enabled: boolean;
  provider: ModelProviderKind;
  model: string;
  /** Set for a proxy, a gateway, or a model running on your own machine. */
  baseUrl: string | null;
  hasKey: boolean;
  /** Off by default: questions are not kept unless the operator asks for it. */
  storeConversations: boolean;
  /** Spend ceiling for a calendar month, in millionths of a currency unit. */
  monthlyCapMicros: number | null;
  /** Price per million input tokens, in the same unit. */
  inputPriceMicros: number;
  /** Price per million output tokens, in the same unit. */
  outputPriceMicros: number;
  updatedAt: number;
}

/** What the assistant has cost this month, and how close that is to the cap. */
export interface AssistantUsage {
  /** The calendar month being counted, as "2026-02". */
  month: string;
  questions: number;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  capMicros: number | null;
  /** Cost divided by cap, from 0 to 1. Null when no cap is set. */
  share: number | null;
}

/** One page the assistant used, as the reader sees it. */
export interface AssistantSource {
  number: number;
  title: string;
  heading: string;
  url: string;
}

/** The events the assistant streams to the browser, one per server-sent event. */
export type AssistantEvent =
  | { type: 'sources'; sources: AssistantSource[] }
  | { type: 'text'; text: string }
  | { type: 'abstain'; message: string; suggested: AssistantSource[] }
  | {
      type: 'done';
      outcome: 'answered' | 'abstained' | 'failed';
      provider: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      answer?: string;
      reason?: string;
    }
  | { type: 'error'; message: string };

/** What an agent token is allowed to do. `apply` implies `write`, and `write` implies `read`. */
export type AgentTokenScope = 'read' | 'write' | 'apply' | 'pull_request';

export interface AgentToken {
  id: string;
  name: string;
  /** The first characters of the secret, enough to tell tokens apart. */
  prefix: string;
  scopes: AgentTokenScope[];
  createdAt: number;
  expiresAt: number | null;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

/** One file a change would touch, as a reviewer reads it. */
export interface ChangeFile {
  path: string;
  operation: 'create' | 'update' | 'delete' | 'move';
  additions: number;
  deletions: number;
  diff: string;
}

export type ChangeStatus = 'proposed' | 'applied' | 'rejected';

/** A change an agent proposed, waiting for a person. */
export interface AgentChange {
  id: string;
  title: string;
  summary: string;
  status: ChangeStatus;
  /** Who proposed it: `agent:<token id>`, `user:<id>` or `cli`. */
  actor: string;
  notes: string[];
  files: ChangeFile[];
  additions: number;
  deletions: number;
  createdAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
  appliedAt: number | null;
  pullRequestUrl: string | null;
  pullRequestNumber: number | null;
}

/** One message in the conversation on a proposed change. */
export interface ChangeComment {
  id: string;
  /** The member who wrote it, as a user id. The dashboard turns it into a name. */
  author: string;
  body: string;
  createdAt: number;
}

/** The file behind a page, as it is in the repository. */
export interface PageSource {
  /** Path inside the project, such as `docs/guide/install.mdx`. */
  path: string;
  route: string;
  version: string;
  content: string;
  branch: string;
  commit: string;
}

/** An unsaved page drawn with the project's theme. */
export interface PagePreview {
  /** A whole HTML page, to show in a frame that runs no scripts. */
  document: string;
  diagnostics: { severity: 'error' | 'warning'; message: string; line?: number; hint?: string }[];
}

export type PageTemplateKind =
  | 'quickstart'
  | 'api-endpoint'
  | 'how-to'
  | 'tutorial'
  | 'reference'
  | 'explanation'
  | 'migration'
  | 'troubleshooting'
  | 'changelog'
  | 'blank';

/** Granular light or dark colour overrides for a site theme. */
export interface ThemePaletteOverrides {
  bg?: string;
  bgInset?: string;
  surface?: string;
  text?: string;
  textMuted?: string;
  border?: string;
  ink?: string;
  accent?: string;
  codeBg?: string;
}

/** The visual theme settings stored in theme.json. */
export interface ThemeSettings {
  preset: 'proof' | 'minimal' | 'graphite' | 'meadow' | 'editorial';
  brand?: string;
  temperature?: 'warm' | 'neutral' | 'cool';
  surface?: 'paper' | 'flat' | 'tinted';
  colors?: {
    light?: ThemePaletteOverrides;
    dark?: ThemePaletteOverrides;
  };
  accent?: { light: string; dark?: string };
  font?: 'clear' | 'editorial' | 'geist' | 'system' | 'serif' | 'mono';
  fontFamily?: { body?: string; heading?: string; mono?: string };
  fonts?: { body?: string; heading?: string; mono?: string };
  fontSize?: number;
  lineHeight?: number;
  codeFontSize?: number;
  headingWeight?: number;
  radius?: 'square' | 'soft' | 'round';
  radiusPx?: number;
  readingWidth?: number;
  fullWidth?: boolean;
  sidebarWidth?: number;
  callouts?: 'tinted' | 'bar' | 'outline';
  sidebar?: boolean;
  toc?: boolean;
  density?: 'compact' | 'comfortable' | 'airy';
  numbering?: boolean;
  appearance?: 'system' | 'light' | 'dark';
  customCss?: string;
}

/** A project's theme settings and sample pages, read for the visual theme editor. */
export interface ThemeSource {
  theme: ThemeSettings;
  exists: boolean;
  branch: string;
  commit: string;
  warnings: string[];
  sampleRoute: string | null;
  routes: string[];
}

/** A live preview of unsaved theme settings, plus contrast warnings and an optional auto-fix. */
export interface ThemePreview {
  document: string;
  warnings: string[];
  fixedTheme?: ThemeSettings;
}

/** One entry (page or subfolder) inside a folder's sidebar navigation. */
export interface NavigationEntry {
  slug: string;
  label: string;
  kind: 'page' | 'folder';
  route?: string;
}

/** One folder's _meta.json configuration and discovered items for the visual Navigation editor. */
export interface NavigationFolder {
  /** Folder path relative to contentDir ("" for top level). */
  folder: string;
  /** File path relative to repo root, e.g. "docs/_meta.json". */
  metaPath: string;
  title: string;
  collapsed: boolean;
  order: string[];
  entries: NavigationEntry[];
}

/** The project's full sidebar structure for the visual Navigation editor. */
export interface NavigationSource {
  branch: string;
  commit: string;
  folders: NavigationFolder[];
}

/** One thing an agent did, kept so a person can see what happened and when. */
export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  subject: string | null;
  detail: Record<string, unknown>;
  outcome: 'ok' | 'refused' | 'failed';
  createdAt: number;
}

/** The events the built-in documentation agent streams, one per server-sent event. */
export type AgentRunEvent =
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; status: 'start' | 'ok' | 'error' | 'refused'; result?: string }
  | {
      type: 'done';
      outcome: 'answered' | 'stopped' | 'failed';
      steps: number;
      inputTokens: number;
      outputTokens: number;
      answer: string;
      reason?: string;
      /** The changes the run proposed, so the dashboard can link to them. */
      changes: { id: string; title: string }[];
    }
  /** The run stopped with an error (a model that failed, a stream that broke). */
  | { type: 'error'; message: string };

/** One MCP tool, counted over the report's window. */
export interface AgentReportTool {
  /** The tool name an agent called, such as `read_page`. */
  tool: string;
  calls: number;
  failed: number;
}

/** A page an agent read or searched, and how many calls returned it. */
export interface AgentReportPage {
  route: string;
  reads: number;
}

/** One call worth looking at: one that failed, or one that asked something. */
export interface AgentReportCall {
  id: string;
  tool: string;
  /** How the caller identified itself. Never an address or a person. */
  caller: 'anonymous' | 'member' | 'agent';
  /** The agent token used, when one was. A token id, never a person. */
  tokenId: string | null;
  /** The routes the call actually returned. Empty when it failed. */
  pages: string[];
  /** The redacted query, pattern or attempted route, when there was one. */
  question: string | null;
  failed: boolean;
  createdAt: number;
}

/**
 * What agents read through the remote MCP server of a site, over one window.
 * Kept rows are deleted after 90 days, so no window can be longer than that.
 */
export interface AgentReport {
  /** The start of the window, in milliseconds. */
  since: number;
  calls: number;
  totals: AgentReportTool[];
  pages: AgentReportPage[];
  recent: AgentReportCall[];
}

// ---- the community feedback board -------------------------------------------------------

export type FeedbackKind = 'feature' | 'bug';

/**
 * Where a request stands. `duplicate` is a decision, not a stage: the request was merged
 * into another one and its votes moved there.
 */
export type FeedbackStatus = 'open' | 'planned' | 'in_progress' | 'shipped' | 'declined' | 'duplicate';

/** Which column of the public roadmap a request sits in. */
export type RoadmapColumn = 'now' | 'next' | 'later';

/** One request or bug report, as the dashboard and the public board both read it. */
export interface FeedbackPost {
  id: string;
  kind: FeedbackKind;
  title: string;
  body: string;
  status: FeedbackStatus;
  roadmap: RoadmapColumn | null;
  /** False while a moderated request waits for the team to approve it. */
  visible: boolean;
  /** Who wrote it: `user:<id>`, `reader:<id>`, `agent:<token id>` or `cli`. */
  author: string;
  authorName: string;
  votes: number;
  comments: number;
  /** Whether the person asking has voted for it. */
  voted: boolean;
  issue: { number: number; url: string } | null;
  duplicateOf: string | null;
  createdAt: number;
  updatedAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
  decisionNote: string | null;
}

export interface FeedbackComment {
  id: string;
  author: string;
  authorName: string;
  body: string;
  /** A note only the team sees. */
  internal: boolean;
  createdAt: number;
}

/** One thing that happened to a request, kept so a decision can be explained later. */
export interface FeedbackEvent {
  id: string;
  kind: string;
  actor: string;
  detail: Record<string, unknown>;
  createdAt: number;
}

export interface FeedbackSettings {
  /** The board is on. Off by default, so a project opts in. */
  enabled: boolean;
  /** Readers who are not signed in may post and vote. */
  allowAnonymous: boolean;
  /** New requests wait for the team before anyone else sees them. */
  moderation: boolean;
  roadmapColumns: RoadmapColumn[];
  /** Open a GitHub issue for each new request. */
  githubIssues: boolean;
  labels: { feature: string; bug: string };
}

export interface FeedbackBoard {
  posts: FeedbackPost[];
  settings: FeedbackSettings;
  counts: {
    feature: number;
    bug: number;
    open: number;
    planned: number;
    inProgress: number;
    shipped: number;
    declined: number;
    /** Requests waiting for approval, which only the team sees. */
    waiting: number;
  };
}

export interface RoadmapColumnView {
  id: RoadmapColumn;
  title: string;
  posts: FeedbackPost[];
}

export interface RoadmapView {
  columns: RoadmapColumnView[];
  /** Shipped requests, newest first: what the roadmap already delivered. */
  shipped: FeedbackPost[];
}

export interface ChangelogEntry {
  id: string;
  title: string;
  body: string;
  version: string | null;
  status: 'draft' | 'published';
  /** The requests this entry answers, so a reader can see their idea shipped. */
  posts: { id: string; title: string }[];
  publishedAt: number | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

/** A request that looks like the one being written. */
export interface DuplicateCandidate {
  post: FeedbackPost;
  /** 0 to 1: how much of the wording the two share. */
  score: number;
  /** The words they have in common, so the reason is visible rather than a number. */
  shared: string[];
}

/** One day of saved numbers, so a chart survives the requests it counted. */
export interface FeedbackMetric {
  day: string;
  posts: number;
  votes: number;
  comments: number;
  shipped: number;
  open: number;
}

export interface FeedbackAnalytics {
  totals: { posts: number; votes: number; comments: number; shipped: number; open: number };
  byKind: { feature: number; bug: number };
  byStatus: Record<FeedbackStatus, number>;
  /** Votes cast in the last 30 days, which is what "growing" means here. */
  votesLast30Days: number;
  /** The requests with the most votes, which is the prioritisation signal. */
  topRequests: FeedbackPost[];
  /** Days from a request being written to a decision being made. Null when none yet. */
  medianDecisionDays: number | null;
  /** Saved daily numbers, oldest first. */
  metrics: FeedbackMetric[];
}
