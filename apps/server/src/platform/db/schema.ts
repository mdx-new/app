/**
 * The database tables as TypeScript types. The same shape serves SQLite and PostgreSQL
 * (architecture/05-database.md). Times are milliseconds since 1970; true/false is 0/1.
 * Better Auth owns the user, session, account and verification tables.
 */
import type { Role } from '@mdxnew/access-policy';

export type { Role };

export interface Database {
  user: { id: string; email: string; name: string; image: string | null; emailVerified: number };

  organization: { id: string; slug: string; name: string; created_at: number };
  org_member: { org_id: string; user_id: string; role: Role; created_at: number };
  invitation: {
    id: string;
    org_id: string;
    email: string;
    role: Role;
    invited_by: string;
    created_at: number;
    expires_at: number;
    accepted_at: number | null;
  };
  setup_token: { id: string; token_hash: string; created_at: number; used_at: number | null };

  project: {
    id: string;
    org_id: string;
    slug: string;
    name: string;
    domain: string | null;
    settings: string;
    created_at: number;
    updated_at: number;
  };
  audience_grant: {
    id: string;
    project_id: string;
    audience: string;
    match_kind: 'email' | 'email_domain' | 'idp' | 'password';
    match_value: string;
    created_at: number;
  };
  site_password: { project_id: string; hash: string; updated_at: number };
  api_token: {
    id: string;
    project_id: string;
    name: string;
    kind: 'deploy' | 'read';
    token_hash: string;
    token_prefix: string;
    audiences: string;
    created_by: string;
    created_at: number;
    expires_at: number | null;
    last_used_at: number | null;
    revoked_at: number | null;
  };
  secret: { id: string; project_id: string; purpose: string; ciphertext: string; created_at: number };

  repository: {
    project_id: string;
    provider: 'github' | 'generic' | 'local';
    remote: string;
    branch: string;
    docs_root: string;
    installation_id: string | null;
    secret_id: string | null;
    created_at: number;
  };
  webhook_delivery: { provider: string; delivery_id: string; received_at: number };

  release: {
    id: string;
    project_id: string;
    commit_sha: string;
    branch: string;
    source: 'ci' | 'server';
    manifest_blob: string;
    bundle_format: number;
    page_count: number;
    created_by: string;
    created_at: number;
  };
  environment: {
    project_id: string;
    name: string;
    release_id: string | null;
    updated_at: number;
  };
  environment_event: {
    id: string;
    project_id: string;
    environment: string;
    release_id: string;
    action: 'publish' | 'rollback';
    actor: string;
    message: string | null;
    created_at: number;
  };
  build: {
    id: string;
    project_id: string;
    commit_sha: string;
    branch: string;
    environment: string;
    status: 'queued' | 'running' | 'passed' | 'failed' | 'skipped';
    log: string;
    checks: string;
    release_id: string | null;
    created_by: string;
    created_at: number;
    finished_at: number | null;
  };
  release_page: {
    release_id: string;
    route: string;
    source_path: string;
    version: string;
    title: string;
    audiences: string;
  };
  ingest_upload: {
    id: string;
    project_id: string;
    environment: string;
    manifest: string;
    meta: string;
    created_by: string;
    created_at: number;
  };

  agent_token: {
    id: string;
    project_id: string;
    name: string;
    token_hash: string;
    token_prefix: string;
    /** A JSON array of 'read' | 'write' | 'apply' | 'pull_request'. */
    scopes: string;
    created_by: string;
    created_at: number;
    expires_at: number | null;
    last_used_at: number | null;
    revoked_at: number | null;
  };
  agent_change: {
    id: string;
    project_id: string;
    title: string;
    summary: string;
    /** A JSON array of the operations, as the authoring package defines them. */
    operations: string;
    notes: string;
    status: 'proposed' | 'applied' | 'rejected';
    actor: string;
    created_at: number;
    decided_at: number | null;
    decided_by: string | null;
    applied_at: number | null;
    pull_request_url: string | null;
    pull_request_number: number | null;
  };
  agent_audit: {
    id: string;
    project_id: string;
    actor: string;
    action: string;
    subject: string | null;
    detail: string;
    outcome: 'ok' | 'refused' | 'failed';
    created_at: number;
  };
  /** One message in the conversation on a proposed change. */
  agent_change_comment: {
    id: string;
    project_id: string;
    change_id: string;
    /** The member who wrote it, as a user id. */
    author: string;
    body: string;
    created_at: number;
  };
  /** One tool call made against a site through the remote MCP server. */
  agent_call: {
    id: string;
    project_id: string;
    /** The MCP tool, such as `read_page` or `search_docs`. */
    tool: string;
    /** Who called: a reader, a member or an agent token. Never an address. */
    caller: 'anonymous' | 'member' | 'agent';
    /** The agent token, when one was used. Null for people. */
    token_id: string | null;
    /** A JSON array of the routes the call actually returned. */
    pages: string;
    /** The redacted query, pattern or attempted route, when there was one. */
    question: string | null;
    failed: number;
    created_at: number;
  };

  feedback_settings: {
    project_id: string;
    enabled: number;
    allow_anonymous: number;
    moderation: number;
    /** A JSON array of roadmap column ids, in the order they are shown. */
    roadmap_columns: string;
    github_issues: number;
    /** A JSON object of the labels put on issues: `{ feature, bug }`. */
    labels: string;
    updated_at: number;
  };
  feedback_post: {
    id: string;
    project_id: string;
    kind: 'feature' | 'bug';
    title: string;
    body: string;
    status: 'open' | 'planned' | 'in_progress' | 'shipped' | 'declined' | 'duplicate';
    /** Which roadmap column it sits in, or null when it is not on the roadmap. */
    roadmap: 'now' | 'next' | 'later' | null;
    /** 0 while a moderated request waits for a person to approve it. */
    visible: number;
    /** `user:<id>`, `reader:<voter id>`, `agent:<token id>` or `cli`. */
    author: string;
    author_name: string;
    author_email: string | null;
    /** A count kept beside the vote rows, because the board sorts by it. */
    votes: number;
    comment_count: number;
    issue_number: number | null;
    issue_url: string | null;
    duplicate_of: string | null;
    created_at: number;
    updated_at: number;
    decided_at: number | null;
    decided_by: string | null;
    decision_note: string | null;
  };
  feedback_vote: { project_id: string; post_id: string; voter: string; created_at: number };
  feedback_comment: {
    id: string;
    project_id: string;
    post_id: string;
    author: string;
    author_name: string;
    body: string;
    /** 1 for a note only the team sees. */
    internal: number;
    created_at: number;
  };
  feedback_event: {
    id: string;
    project_id: string;
    post_id: string | null;
    /** `created`, `status`, `roadmap`, `merged`, `issue`, `changelog`, `approved`. */
    kind: string;
    actor: string;
    detail: string;
    created_at: number;
  };
  feedback_metric: {
    project_id: string;
    /** The day counted, as "2026-12-06". */
    day: string;
    posts: number;
    votes: number;
    comments: number;
    shipped: number;
    open: number;
    created_at: number;
  };
  changelog_entry: {
    id: string;
    project_id: string;
    title: string;
    body: string;
    version: string | null;
    status: 'draft' | 'published';
    /** A JSON array of the request ids this entry answers. */
    post_ids: string;
    published_at: number | null;
    created_by: string;
    created_at: number;
    updated_at: number;
  };

  model_provider: {
    project_id: string;
    kind: 'anthropic' | 'openai' | 'google' | 'openai_compatible';
    base_url: string | null;
    model: string;
    secret_id: string | null;
    enabled: number;
    store_conversations: number;
    monthly_cap_micros: number | null;
    input_price_micros: number;
    output_price_micros: number;
    updated_at: number;
  };
  usage_ledger: {
    id: string;
    project_id: string;
    input_tokens: number;
    output_tokens: number;
    cost_micros: number;
    outcome: 'answered' | 'abstained' | 'error';
    created_at: number;
  };
  conversation: {
    id: string;
    project_id: string;
    question: string;
    answer: string;
    citations: string;
    created_at: number;
    delete_after: number;
  };
  /** A question the assistant could not answer, kept as one row per distinct question. */
  unanswered_question: {
    id: string;
    project_id: string;
    question: string;
    /** Why it went unanswered: nothing was found, the answer was refused, or the run broke. */
    kind: 'no-pages' | 'abstained' | 'failed';
    /** How many times this same question has been asked. */
    asks: number;
    first_asked_at: number;
    last_asked_at: number;
    delete_after: number;
  };

  job: {
    id: string;
    kind: string;
    payload: string;
    unique_key: string | null;
    status: 'ready' | 'running' | 'done' | 'dead';
    attempts: number;
    max_attempts: number;
    run_at: number;
    lease_until: number | null;
    last_error: string | null;
    created_at: number;
  };
  rate_limit: { key: string; window_start: number; count: number };
}
