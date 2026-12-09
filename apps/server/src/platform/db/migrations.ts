/**
 * Forward-only database changes. Add new migrations at the end; never edit one that has
 * shipped. Column types are limited to text, integer and bigint so SQLite and PostgreSQL
 * behave the same.
 */
import type { Kysely } from 'kysely';
import { type Migration, Migrator } from 'kysely/migration';

type AnyDb = Kysely<unknown>;

const initial: Migration = {
  async up(db: AnyDb) {
    const create = (name: string) => db.schema.createTable(name);

    await create('organization')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('slug', 'text', (c) => c.notNull().unique())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await create('org_member')
      .addColumn('org_id', 'text', (c) => c.notNull().references('organization.id').onDelete('cascade'))
      .addColumn('user_id', 'text', (c) => c.notNull())
      .addColumn('role', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('org_member_pk', ['org_id', 'user_id'])
      .execute();

    await create('invitation')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('org_id', 'text', (c) => c.notNull().references('organization.id').onDelete('cascade'))
      .addColumn('email', 'text', (c) => c.notNull())
      .addColumn('role', 'text', (c) => c.notNull())
      .addColumn('invited_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('expires_at', 'bigint', (c) => c.notNull())
      .addColumn('accepted_at', 'bigint')
      .addUniqueConstraint('invitation_unique', ['org_id', 'email'])
      .execute();

    await create('setup_token')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('token_hash', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('used_at', 'bigint')
      .execute();

    await create('project')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('org_id', 'text', (c) => c.notNull().references('organization.id').onDelete('cascade'))
      .addColumn('slug', 'text', (c) => c.notNull().unique())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('domain', 'text', (c) => c.unique())
      .addColumn('settings', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .execute();

    const owned = (name: string) =>
      create(name).addColumn('project_id', 'text', (c) =>
        c.notNull().references('project.id').onDelete('cascade'),
      );

    await owned('audience_grant')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('audience', 'text', (c) => c.notNull())
      .addColumn('match_kind', 'text', (c) => c.notNull())
      .addColumn('match_value', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addUniqueConstraint('audience_grant_unique', ['project_id', 'audience', 'match_kind', 'match_value'])
      .execute();

    await create('site_password')
      .addColumn('project_id', 'text', (c) => c.primaryKey().references('project.id').onDelete('cascade'))
      .addColumn('hash', 'text', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .execute();

    await owned('api_token')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('token_hash', 'text', (c) => c.notNull().unique())
      .addColumn('token_prefix', 'text', (c) => c.notNull())
      .addColumn('audiences', 'text', (c) => c.notNull())
      .addColumn('created_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('expires_at', 'bigint')
      .addColumn('last_used_at', 'bigint')
      .addColumn('revoked_at', 'bigint')
      .execute();

    await owned('secret')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('purpose', 'text', (c) => c.notNull())
      .addColumn('ciphertext', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await create('repository')
      .addColumn('project_id', 'text', (c) => c.primaryKey().references('project.id').onDelete('cascade'))
      .addColumn('provider', 'text', (c) => c.notNull())
      .addColumn('remote', 'text', (c) => c.notNull())
      .addColumn('branch', 'text', (c) => c.notNull())
      .addColumn('docs_root', 'text', (c) => c.notNull())
      .addColumn('installation_id', 'text')
      .addColumn('secret_id', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await create('webhook_delivery')
      .addColumn('provider', 'text', (c) => c.notNull())
      .addColumn('delivery_id', 'text', (c) => c.notNull())
      .addColumn('received_at', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('webhook_delivery_pk', ['provider', 'delivery_id'])
      .execute();

    await owned('release')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('commit_sha', 'text', (c) => c.notNull())
      .addColumn('branch', 'text', (c) => c.notNull())
      .addColumn('source', 'text', (c) => c.notNull())
      .addColumn('manifest_blob', 'text', (c) => c.notNull())
      .addColumn('bundle_format', 'integer', (c) => c.notNull())
      .addColumn('page_count', 'integer', (c) => c.notNull())
      .addColumn('created_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await owned('environment')
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('release_id', 'text')
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('environment_pk', ['project_id', 'name'])
      .execute();

    await owned('environment_event')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('environment', 'text', (c) => c.notNull())
      .addColumn('release_id', 'text', (c) => c.notNull())
      .addColumn('action', 'text', (c) => c.notNull())
      .addColumn('actor', 'text', (c) => c.notNull())
      .addColumn('message', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await owned('build')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('commit_sha', 'text', (c) => c.notNull())
      .addColumn('branch', 'text', (c) => c.notNull())
      .addColumn('environment', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('log', 'text', (c) => c.notNull())
      .addColumn('checks', 'text', (c) => c.notNull())
      .addColumn('release_id', 'text')
      .addColumn('created_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('finished_at', 'bigint')
      .execute();

    await create('release_page')
      .addColumn('release_id', 'text', (c) => c.notNull().references('release.id').onDelete('cascade'))
      .addColumn('route', 'text', (c) => c.notNull())
      .addColumn('source_path', 'text', (c) => c.notNull())
      .addColumn('version', 'text', (c) => c.notNull())
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('audiences', 'text', (c) => c.notNull())
      .addPrimaryKeyConstraint('release_page_pk', ['release_id', 'route'])
      .execute();

    await owned('ingest_upload')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('environment', 'text', (c) => c.notNull())
      .addColumn('manifest', 'text', (c) => c.notNull())
      .addColumn('meta', 'text', (c) => c.notNull())
      .addColumn('created_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await create('model_provider')
      .addColumn('project_id', 'text', (c) => c.primaryKey().references('project.id').onDelete('cascade'))
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('base_url', 'text')
      .addColumn('model', 'text', (c) => c.notNull())
      .addColumn('secret_id', 'text')
      .addColumn('enabled', 'integer', (c) => c.notNull())
      .addColumn('store_conversations', 'integer', (c) => c.notNull())
      .addColumn('monthly_cap_micros', 'bigint')
      .addColumn('input_price_micros', 'bigint', (c) => c.notNull())
      .addColumn('output_price_micros', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .execute();

    await owned('usage_ledger')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('input_tokens', 'integer', (c) => c.notNull())
      .addColumn('output_tokens', 'integer', (c) => c.notNull())
      .addColumn('cost_micros', 'bigint', (c) => c.notNull())
      .addColumn('outcome', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();

    await owned('conversation')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('question', 'text', (c) => c.notNull())
      .addColumn('answer', 'text', (c) => c.notNull())
      .addColumn('citations', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('delete_after', 'bigint', (c) => c.notNull())
      .execute();

    await create('job')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('payload', 'text', (c) => c.notNull())
      .addColumn('unique_key', 'text', (c) => c.unique())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('attempts', 'integer', (c) => c.notNull())
      .addColumn('max_attempts', 'integer', (c) => c.notNull())
      .addColumn('run_at', 'bigint', (c) => c.notNull())
      .addColumn('lease_until', 'bigint')
      .addColumn('last_error', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema.createIndex('job_claim').on('job').columns(['status', 'run_at']).execute();

    await create('rate_limit')
      .addColumn('key', 'text', (c) => c.primaryKey())
      .addColumn('window_start', 'bigint', (c) => c.notNull())
      .addColumn('count', 'integer', (c) => c.notNull())
      .execute();
  },
};

/**
 * Agent tokens, the changes agents propose, and the record of what they did.
 *
 * A change is stored as the operations it contains, not as the files it would write, so a
 * proposal stays reviewable after the folder has moved on. Applying it re-checks it against
 * the folder as it is then, which is why a stale proposal is refused rather than applied
 * blindly.
 */
const agents: Migration = {
  async up(db: AnyDb) {
    const create = (name: string) => db.schema.createTable(name);
    const owned = (name: string) =>
      create(name)
        .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
        .addColumn('id', 'text', (c) => c.primaryKey());

    await owned('agent_token')
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('token_hash', 'text', (c) => c.notNull().unique())
      .addColumn('token_prefix', 'text', (c) => c.notNull())
      .addColumn('scopes', 'text', (c) => c.notNull())
      .addColumn('created_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('expires_at', 'bigint')
      .addColumn('last_used_at', 'bigint')
      .addColumn('revoked_at', 'bigint')
      .execute();

    await owned('agent_change')
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('summary', 'text', (c) => c.notNull())
      .addColumn('operations', 'text', (c) => c.notNull())
      .addColumn('notes', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('actor', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('decided_at', 'bigint')
      .addColumn('decided_by', 'text')
      .addColumn('applied_at', 'bigint')
      .addColumn('pull_request_url', 'text')
      .addColumn('pull_request_number', 'integer')
      .execute();
    await db.schema
      .createIndex('agent_change_waiting')
      .on('agent_change')
      .columns(['project_id', 'status', 'created_at'])
      .execute();

    await owned('agent_audit')
      .addColumn('actor', 'text', (c) => c.notNull())
      .addColumn('action', 'text', (c) => c.notNull())
      .addColumn('subject', 'text')
      .addColumn('detail', 'text', (c) => c.notNull())
      .addColumn('outcome', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('agent_audit_recent')
      .on('agent_audit')
      .columns(['project_id', 'created_at'])
      .execute();
  },
};

/**
 * The community feedback board: requests, votes, comments, the roadmap, changelogs and the
 * record of why each decision was made.
 *
 * Two things are stored that a simpler design would compute instead. A post keeps a
 * `votes` count beside the vote rows, because the board sorts by it on every visit and
 * counting rows each time would make the busiest page the slowest. And every status or
 * roadmap change writes an event, because "why is this planned?" is a question about the
 * past that a current status cannot answer.
 */
const feedback: Migration = {
  async up(db: AnyDb) {
    const create = (name: string) => db.schema.createTable(name);
    const owned = (name: string) =>
      create(name)
        .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
        .addColumn('id', 'text', (c) => c.primaryKey());

    await create('feedback_settings')
      .addColumn('project_id', 'text', (c) => c.primaryKey().references('project.id').onDelete('cascade'))
      .addColumn('enabled', 'integer', (c) => c.notNull())
      .addColumn('allow_anonymous', 'integer', (c) => c.notNull())
      .addColumn('moderation', 'integer', (c) => c.notNull())
      .addColumn('roadmap_columns', 'text', (c) => c.notNull())
      .addColumn('github_issues', 'integer', (c) => c.notNull())
      .addColumn('labels', 'text', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .execute();

    await owned('feedback_post')
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('body', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('roadmap', 'text')
      .addColumn('visible', 'integer', (c) => c.notNull())
      .addColumn('author', 'text', (c) => c.notNull())
      .addColumn('author_name', 'text', (c) => c.notNull())
      .addColumn('author_email', 'text')
      .addColumn('votes', 'integer', (c) => c.notNull())
      .addColumn('comment_count', 'integer', (c) => c.notNull())
      .addColumn('issue_number', 'integer')
      .addColumn('issue_url', 'text')
      .addColumn('duplicate_of', 'text')
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .addColumn('decided_at', 'bigint')
      .addColumn('decided_by', 'text')
      .addColumn('decision_note', 'text')
      .execute();
    await db.schema
      .createIndex('feedback_post_board')
      .on('feedback_post')
      .columns(['project_id', 'status', 'created_at'])
      .execute();
    await db.schema
      .createIndex('feedback_post_ranked')
      .on('feedback_post')
      .columns(['project_id', 'votes'])
      .execute();

    // One vote per person per request, enforced by the key rather than by a check.
    await create('feedback_vote')
      .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
      .addColumn('post_id', 'text', (c) => c.notNull().references('feedback_post.id').onDelete('cascade'))
      .addColumn('voter', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('feedback_vote_pk', ['post_id', 'voter'])
      .execute();

    await owned('feedback_comment')
      .addColumn('post_id', 'text', (c) => c.notNull().references('feedback_post.id').onDelete('cascade'))
      .addColumn('author', 'text', (c) => c.notNull())
      .addColumn('author_name', 'text', (c) => c.notNull())
      .addColumn('body', 'text', (c) => c.notNull())
      .addColumn('internal', 'integer', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('feedback_comment_thread')
      .on('feedback_comment')
      .columns(['post_id', 'created_at'])
      .execute();

    await owned('feedback_event')
      .addColumn('post_id', 'text')
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('actor', 'text', (c) => c.notNull())
      .addColumn('detail', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('feedback_event_recent')
      .on('feedback_event')
      .columns(['project_id', 'created_at'])
      .execute();

    // One row per project per day, written by a job. Keeping the numbers means a chart of
    // last month still works after old votes are deleted with their requests.
    await create('feedback_metric')
      .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
      .addColumn('day', 'text', (c) => c.notNull())
      .addColumn('posts', 'integer', (c) => c.notNull())
      .addColumn('votes', 'integer', (c) => c.notNull())
      .addColumn('comments', 'integer', (c) => c.notNull())
      .addColumn('shipped', 'integer', (c) => c.notNull())
      .addColumn('open', 'integer', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('feedback_metric_pk', ['project_id', 'day'])
      .execute();

    await owned('changelog_entry')
      .addColumn('title', 'text', (c) => c.notNull())
      .addColumn('body', 'text', (c) => c.notNull())
      .addColumn('version', 'text')
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('post_ids', 'text', (c) => c.notNull())
      .addColumn('published_at', 'bigint')
      .addColumn('created_by', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .addColumn('updated_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('changelog_recent')
      .on('changelog_entry')
      .columns(['project_id', 'status', 'created_at'])
      .execute();
  },
};

/**
 * Questions the assistant could not answer, as a to-do list for the writers.
 *
 * One row per distinct question, not per asking: the count and the last time are updated in
 * place, because "asked eleven times" is the useful fact and eleven identical rows are not.
 * The question is stored already redacted, so the table never holds an address or a key.
 */
const questions: Migration = {
  async up(db: AnyDb) {
    await db.schema
      .createTable('unanswered_question')
      .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('question', 'text', (c) => c.notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('asks', 'integer', (c) => c.notNull())
      .addColumn('first_asked_at', 'bigint', (c) => c.notNull())
      .addColumn('last_asked_at', 'bigint', (c) => c.notNull())
      .addColumn('delete_after', 'bigint', (c) => c.notNull())
      .addUniqueConstraint('unanswered_question_unique', ['project_id', 'question'])
      .execute();
    await db.schema
      .createIndex('unanswered_question_recent')
      .on('unanswered_question')
      .columns(['project_id', 'last_asked_at'])
      .execute();
  },
};

/**
 * What agents read through the remote MCP server, one row per tool call.
 *
 * A row keeps only what a project member needs to answer "what have agents been doing
 * with my docs?": the tool, who called (a kind, or an agent token id, never a person),
 * the routes the call returned, the redacted words it asked, and whether it failed. It
 * is a log, so rows are pruned after 90 days rather than edited.
 */
const agentCalls: Migration = {
  async up(db: AnyDb) {
    await db.schema
      .createTable('agent_call')
      .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('tool', 'text', (c) => c.notNull())
      .addColumn('caller', 'text', (c) => c.notNull())
      .addColumn('token_id', 'text')
      .addColumn('pages', 'text', (c) => c.notNull())
      .addColumn('question', 'text')
      .addColumn('failed', 'integer', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    // The report reads a project's rows newest first, and pruning deletes by age.
    await db.schema
      .createIndex('agent_call_recent')
      .on('agent_call')
      .columns(['project_id', 'created_at'])
      .execute();
  },
};

/**
 * The conversation on a proposed change.
 *
 * A comment belongs to one change, and a change belongs to one project, so both ids are
 * kept: a thread is read by change, and a change named under another project is never
 * found. The index is the order a thread is read in.
 */
const changeComments: Migration = {
  async up(db: AnyDb) {
    await db.schema
      .createTable('agent_change_comment')
      .addColumn('project_id', 'text', (c) => c.notNull().references('project.id').onDelete('cascade'))
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('change_id', 'text', (c) => c.notNull().references('agent_change.id').onDelete('cascade'))
      .addColumn('author', 'text', (c) => c.notNull())
      .addColumn('body', 'text', (c) => c.notNull())
      .addColumn('created_at', 'bigint', (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex('agent_change_comment_thread')
      .on('agent_change_comment')
      .columns(['change_id', 'created_at'])
      .execute();
  },
};

const migrations: Record<string, Migration> = {
  '0001_initial': initial,
  '0002_agents': agents,
  '0003_feedback': feedback,
  '0004_questions': questions,
  '0005_agent_calls': agentCalls,
  '0006_change_comments': changeComments,
};

export async function migrate(db: AnyDb): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } });
  const { error } = await migrator.migrateToLatest();
  if (error) throw error;
}
