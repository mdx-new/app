# 05 · Database schema

## 1. What the database is for

People, permissions, activity and records of builds. **Never the only copy of a page.** Losing the database loses accounts, history and analytics; your documentation is untouched in Git, and one build restores the live site.

Static mode has no database at all.

## 2. Conventions (so one schema works on SQLite and PostgreSQL)

| Topic | Rule |
|---|---|
| IDs | UUIDv7 stored as `text` (sortable by creation time) |
| Times | `bigint`, milliseconds since 1970, UTC |
| True/false | `integer` 0 or 1 |
| JSON | `text`, read and written as whole documents, validated by schema in code |
| Enumerations | `text` with a `CHECK` constraint |
| Money | `bigint` in millionths of a US dollar |
| Tenancy | Every project-owned row has `project_id`; every repository function requires it |
| Secrets and tokens | Tokens stored only as hashes; secrets encrypted ([08 §7](08-permissions-and-security.md)) |
| Migrations | Forward-only Kysely migrations; add first, remove in a later release |

The SQL below is a **specification**, not a migration script. Defaults and most indexes are omitted.

## 3. Identity (module `identity`) — Beta

Better Auth owns four tables with its own shape: `user`, `session`, `account`, `verification`. We add:

```sql
CREATE TABLE api_token (
  id            text PRIMARY KEY,
  project_id    text NOT NULL REFERENCES project(id),
  name          text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('deploy','read','agent')),
  token_hash    text NOT NULL UNIQUE,
  token_prefix  text NOT NULL,              -- shown in lists to tell tokens apart
  scopes        text NOT NULL,              -- JSON array
  audiences     text NOT NULL,              -- JSON array: what a read token may see
  created_by    text NOT NULL,
  created_at    bigint NOT NULL,
  expires_at    bigint,
  last_used_at  bigint,
  revoked_at    bigint
);
```

OAuth client, consent and token tables for MCP come from the Better Auth OAuth provider.

## 4. Projects and access — Beta

```sql
CREATE TABLE organization (id text PRIMARY KEY, slug text NOT NULL UNIQUE, name text NOT NULL, created_at bigint NOT NULL);

CREATE TABLE project (
  id          text PRIMARY KEY,
  org_id      text NOT NULL REFERENCES organization(id),
  slug        text NOT NULL,
  name        text NOT NULL,                -- cached from docs.config.json
  settings    text NOT NULL,                -- JSON: server-only settings, not content
  created_at  bigint NOT NULL,
  deleted_at  bigint,
  UNIQUE (org_id, slug)
);

CREATE TABLE membership (
  project_id  text NOT NULL REFERENCES project(id),
  user_id     text NOT NULL,
  role        text NOT NULL CHECK (role IN ('owner','admin','reviewer','editor','viewer')),
  created_at  bigint NOT NULL,
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE invitation (
  id text PRIMARY KEY, project_id text NOT NULL, email text NOT NULL, role text NOT NULL,
  token_hash text NOT NULL UNIQUE, invited_by text NOT NULL, expires_at bigint NOT NULL, accepted_at bigint
);

-- Which signed-in readers belong to which audience. Audience NAMES come from the repository.
CREATE TABLE audience_grant (
  id          text PRIMARY KEY,
  project_id  text NOT NULL REFERENCES project(id),
  audience    text NOT NULL,
  match_kind  text NOT NULL CHECK (match_kind IN ('email','email_domain','idp_group','idp','password')),
  match_value text NOT NULL,
  created_at  bigint NOT NULL,
  UNIQUE (project_id, audience, match_kind, match_value)
);

CREATE TABLE site_password (project_id text PRIMARY KEY REFERENCES project(id), hash text NOT NULL, updated_at bigint NOT NULL);
```

## 5. Git and publishing — Beta

```sql
CREATE TABLE repository (
  project_id        text PRIMARY KEY REFERENCES project(id),
  provider          text NOT NULL CHECK (provider IN ('github','gitlab','generic','local')),
  remote            text NOT NULL,
  installation_id   text,
  secret_id         text REFERENCES secret(id),
  production_branch text NOT NULL,
  docs_root         text NOT NULL,
  allow_repo_code   integer NOT NULL          -- 0 = server builds use data mode only
);

CREATE TABLE webhook_delivery (provider text NOT NULL, delivery_id text NOT NULL, received_at bigint NOT NULL,
  PRIMARY KEY (provider, delivery_id));       -- ignore repeats

CREATE TABLE release (
  id              text PRIMARY KEY,
  project_id      text NOT NULL REFERENCES project(id),
  commit_sha      text NOT NULL,
  branch          text NOT NULL,
  source          text NOT NULL CHECK (source IN ('ci','server')),
  manifest_blob   text NOT NULL,             -- fingerprint of manifest.json
  bundle_format   integer NOT NULL,
  access_digest   text NOT NULL,             -- lets rollback detect access changes
  created_by      text NOT NULL,
  created_at      bigint NOT NULL
);

CREATE TABLE environment (                     -- "production", "pr-471", …
  project_id  text NOT NULL REFERENCES project(id),
  name        text NOT NULL,
  release_id  text REFERENCES release(id),
  visibility  text NOT NULL CHECK (visibility IN ('as_content','members_only')),
  updated_at  bigint NOT NULL,
  PRIMARY KEY (project_id, name)
);

CREATE TABLE environment_event (               -- the History list; rollback adds a row
  id text PRIMARY KEY, project_id text NOT NULL, environment text NOT NULL,
  release_id text NOT NULL, action text NOT NULL CHECK (action IN ('publish','rollback')),
  actor_id text NOT NULL, message text, created_at bigint NOT NULL
);

CREATE TABLE build (
  id text PRIMARY KEY, project_id text NOT NULL, commit_sha text NOT NULL, environment text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','running','passed','failed','cancelled')),
  checks text NOT NULL,                        -- JSON: links, schema, accessibility…
  log_blob text, release_id text, started_at bigint, finished_at bigint
);

-- Derived from each release so the dashboard can query pages. Safe to delete and rebuild.
CREATE TABLE release_page (
  release_id text NOT NULL REFERENCES release(id),
  route text NOT NULL, source_path text NOT NULL, version text NOT NULL, locale text NOT NULL,
  title text NOT NULL, access_label text NOT NULL, content_hash text NOT NULL,
  provenance text NOT NULL,                    -- JSON counts: ai, edited, verified, stale
  PRIMARY KEY (release_id, route)
);
```

## 6. Assistant and agents — assistant Beta, agent tasks 1.x

```sql
CREATE TABLE model_provider (
  project_id text PRIMARY KEY REFERENCES project(id),
  kind text NOT NULL CHECK (kind IN ('anthropic','openai','google','openai_compatible')),
  base_url text, model text NOT NULL, embedding_model text, secret_id text REFERENCES secret(id),
  monthly_cap_micros bigint, updated_at bigint NOT NULL
);

CREATE TABLE usage_ledger (
  id text PRIMARY KEY, project_id text NOT NULL, purpose text NOT NULL,   -- assistant | agent | embedding
  input_tokens bigint NOT NULL, output_tokens bigint NOT NULL,
  cost_micros bigint,                           -- null when the price is unknown (local models)
  outcome text NOT NULL,                        -- answered | abstained | error
  created_at bigint NOT NULL
);

-- Empty unless the operator turns conversation storage on (AIR-06).
CREATE TABLE conversation (id text PRIMARY KEY, project_id text NOT NULL, release_id text, user_id text, created_at bigint NOT NULL, delete_after bigint NOT NULL);
CREATE TABLE conversation_message (
  id text PRIMARY KEY, conversation_id text NOT NULL REFERENCES conversation(id),
  role text NOT NULL, content_redacted text NOT NULL, citations text NOT NULL, created_at bigint NOT NULL
);

CREATE TABLE agent_task (
  id text PRIMARY KEY, project_id text NOT NULL, requested_by text NOT NULL,
  title text NOT NULL, status text NOT NULL CHECK (status IN ('queued','running','waiting_for_person','done','failed','cancelled')),
  base_commit text NOT NULL, branch text, reading_audiences text NOT NULL,
  token_budget bigint NOT NULL, created_at bigint NOT NULL, finished_at bigint
);

CREATE TABLE agent_event (                      -- messages and steps, in order; replayed to the screen
  task_id text NOT NULL REFERENCES agent_task(id), seq integer NOT NULL,
  kind text NOT NULL, body text NOT NULL, created_at bigint NOT NULL,
  PRIMARY KEY (task_id, seq)
);

CREATE TABLE change_proposal (
  id text PRIMARY KEY, task_id text NOT NULL REFERENCES agent_task(id),
  file_path text NOT NULL, base_blob_sha text NOT NULL,
  hunk text NOT NULL,                           -- JSON: old text, new text, position
  source_labels text NOT NULL,                  -- access labels of material the agent used
  status text NOT NULL CHECK (status IN ('proposed','accepted','rejected','applied','outdated')),
  decided_by text, decided_at bigint, applied_commit text
);
```

## 7. Platform — Beta

```sql
CREATE TABLE secret (
  id text PRIMARY KEY, project_id text, purpose text NOT NULL,
  ciphertext text NOT NULL, key_version integer NOT NULL, created_at bigint NOT NULL
);

CREATE TABLE job (
  id text PRIMARY KEY, queue text NOT NULL, kind text NOT NULL, payload text NOT NULL,
  unique_key text UNIQUE,                       -- e.g. "build:project:commit"
  status text NOT NULL CHECK (status IN ('ready','running','done','dead')),
  attempts integer NOT NULL, max_attempts integer NOT NULL,
  run_at bigint NOT NULL, lease_until bigint, last_error text, created_at bigint NOT NULL
);
CREATE INDEX job_claim ON job (status, queue, run_at);

CREATE TABLE blob_ref (                         -- which releases and builds still need a stored file
  blob text NOT NULL, owner_kind text NOT NULL, owner_id text NOT NULL,
  PRIMARY KEY (blob, owner_kind, owner_id)
);

CREATE TABLE rate_limit (key text PRIMARY KEY, window_start bigint NOT NULL, count integer NOT NULL);
```

## 8. Insights and audit — 1.0

```sql
CREATE TABLE event_raw (                        -- short retention; no cookies, no IP stored
  id text PRIMARY KEY, project_id text NOT NULL, kind text NOT NULL,  -- view | search | mcp_call | md_fetch
  route text, version text, agent_family text, visitor_hash text,      -- salted, salt rotated daily
  props text NOT NULL, created_at bigint NOT NULL
);
CREATE TABLE event_daily (project_id text NOT NULL, day text NOT NULL, kind text NOT NULL, route text NOT NULL,
  audience_kind text NOT NULL, count bigint NOT NULL, PRIMARY KEY (project_id, day, kind, route, audience_kind));
CREATE TABLE search_gap (project_id text NOT NULL, query text NOT NULL, version text NOT NULL,
  source text NOT NULL,                          -- search | assistant
  count bigint NOT NULL, last_seen_at bigint NOT NULL, PRIMARY KEY (project_id, query, version, source));
CREATE TABLE feedback (id text PRIMARY KEY, project_id text NOT NULL, release_id text, route text NOT NULL,
  helpful integer NOT NULL, comment text, created_at bigint NOT NULL);

CREATE TABLE audit_log (                        -- append only
  id text PRIMARY KEY, project_id text, actor_kind text NOT NULL, actor_id text NOT NULL,
  action text NOT NULL, target text NOT NULL, detail text NOT NULL, created_at bigint NOT NULL
);

CREATE TABLE studio_draft (                     -- unsaved editor work; committed to a branch on save
  id text PRIMARY KEY, project_id text NOT NULL, user_id text NOT NULL,
  branch text NOT NULL, file_path text NOT NULL, base_blob_sha text NOT NULL,
  content text NOT NULL, updated_at bigint NOT NULL,
  UNIQUE (project_id, user_id, branch, file_path)
);
```

`studio_draft` is the one place content exists outside Git, and only until it is saved. The editor shows "unsaved" while it does.

## 9. Not in the database, on purpose

| Item | Where it lives |
|---|---|
| Pages, navigation, access rules, redirects, theme | Git |
| Provenance records | Git (`.docs/provenance/`) |
| Review comments (STU-07, 1.x) | Git, per the product definition |
| Built pages, search index, assets | Blob storage |

## 10. Retention defaults (proposed)

Raw events 30 days; daily totals kept; conversations off, or 30 days when on; build logs 30 days; releases: the last 20 plus any an environment points to.
