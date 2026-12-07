# 06 · API

Four public surfaces: the HTTP API, the command line, the MCP tools and the plugin API. All four are covered by the semantic-versioning promise.

## 1. HTTP conventions

| Topic | Rule |
|---|---|
| Style | REST with JSON under `/api/v1`; streaming with server-sent events |
| Description | OpenAPI generated from the same schemas that validate requests |
| Errors | RFC 9457 `application/problem+json`, with a stable `code` and a plain sentence saying what to do |
| Not allowed to see | **404**, not 403, so existence is not confirmed |
| Lists | Cursor pagination: `?limit=50&cursor=…` |
| Retries | `Idempotency-Key` header on anything that creates or publishes |
| Limits | `429` with `Retry-After` |
| Auth | Browser: session cookie with CSRF protection. Machines: `Authorization: Bearer` |
| Policy | Every route declares who may call it; a test fails if one does not |

## 2. Reader routes (the published site)

| Route | Purpose |
|---|---|
| `GET /{path}` | Page HTML. With `Accept: text/markdown`, Markdown |
| `GET /{path}.md` | Page Markdown |
| `GET /llms.txt`, `/llms-full.txt` | Index and full text, filtered to the caller |
| `GET /sitemap.xml`, `/robots.txt` | Public pages only |
| `GET /_assets/{fingerprint}` | Images and files, access-checked unless public |
| `GET /_search?q=&version=&tag=` | Server search (`version=all` for every version). No product filter yet |
| `POST /_ask` | Assistant; streams events `sources`, `text`, `done`, or `abstain` |
| `POST /_ask/{id}/feedback` | Thumbs on an answer (1.0) |
| `POST /_feedback` | Page feedback (1.0) |
| `POST /_events` | Cookieless page analytics (1.0) |
| `POST /mcp` | MCP endpoint |
| `GET /.well-known/oauth-protected-resource` | Tells MCP clients how to sign in |
| `/_auth/*` | Sign in and out, magic link, OIDC callback |
| `GET /healthz`, `/readyz` | Process alive; database and storage reachable |

Underscore-prefixed paths cannot collide with page names: the build rejects pages starting with `_`.

## 3. Management API (`/api/v1`)

| Group | Routes | Who |
|---|---|---|
| Setup | `POST /setup` (needs the one-time setup token) | First owner |
| Projects | `GET, POST /projects` · `GET, PATCH, DELETE /projects/{id}` | Admin, owner |
| Members | `/projects/{id}/members`, `/invitations` | Admin |
| Reader access | `/projects/{id}/audience-grants`, `/site-password` | Admin |
| Tokens | `GET, POST /projects/{id}/tokens` · `DELETE …/{tokenId}` | Admin |
| Repository | `GET, PUT, DELETE /projects/{id}/repository` (connecting checks the branch) · `GET /organizations/{id}/github` (what the GitHub App can see) | Read: viewer+; change: admin |
| Model | `GET, PUT /projects/{id}/model` · `POST …/model/test` | Admin |
| **Ingest** | `POST /projects/{id}/ingest` → `{ uploadId, missing[] }` · `PUT /ingest/{uploadId}/blobs/{fingerprint}` · `POST /ingest/{uploadId}/commit` | Deploy token |
| Builds | `GET, POST /projects/{id}/builds` · `GET …/builds/{buildId}` (with log). The dashboard polls; live events are not built | Read: viewer+; start: reviewer+ |
| Releases | `GET /projects/{id}/releases` | Viewer+ |
| Publish | `POST /projects/{id}/environments/{env}/publish` `{ releaseId }` or `{ branch, paths[] }` | **Person, reviewer+** |
| Rollback | `POST …/environments/{env}/rollback` `{ releaseId, confirmAccessChanges }` | **Person, reviewer+** |
| Pages | `GET /projects/{id}/pages?state=ai\|stale` (dashboard queue) | Viewer+ |
| Studio (1.0) | `GET /tree` · `GET, PUT /files/{path}` · `/drafts` · `POST /branches` · `POST /pull-requests` · `POST /blocks/{id}/verify` | Editor+; verify: reviewer+ |
| Agent (1.x) | `POST /agent/tasks` · `GET …/{taskId}` · `GET …/events` · `POST …/messages` · `POST /agent/proposals/{id}/accept` and `/reject` · `POST /agent/tasks/{id}/apply` | Editor+ |
| Insights (1.0) | `/insights/views`, `/search-gaps`, `/feedback`, `/agent-traffic` | Viewer+ |
| Audit (1.0) | `GET /audit` | Admin |
| Export | `GET /projects/{id}/export` (all server-held data) | Owner |

**"Person" means a human session.** Token and agent principals are refused for publish and rollback whatever their scopes.

**Incoming webhooks:** `POST /_webhooks/github` (later `/_webhooks/gitlab`; the underscore keeps it from colliding with a documentation page), signature verified, repeats ignored.

**Outgoing webhooks:** `release.published`, `build.failed`, `feedback.created`, `agent.task.waiting`. Signed, retried, and sent only to addresses an admin entered.

## 4. Command line

| Command | Does | Phase |
|---|---|---|
| `docs init` | New site from a template | Preview |
| `docs dev` | Local preview with instant reload | Preview |
| `docs build` | Produce `dist/` | Preview |
| `docs check` | Links, anchors, images, schemas, access, version effects | Preview |
| `docs search <q>`, `docs read <path>` | Offline lookup for people and agents | Alpha |
| `docs import <mintlify\|mkdocs\|gitbook> <path>` | Convert, with a report and redirects | Alpha, Beta |
| `docs mcp` | MCP over stdio | Beta |
| `docs deploy` | Upload a bundle to a Server | Beta |
| `docs serve` | Run the Server | Beta |
| `docs bundle --offline` | One folder with docs, index and MCP server | Beta |
| `docs studio` | Editor against a local folder | 1.0 |
| `docs upgrade` | Codemods for new versions | 1.0 |
| `docs eject <part>` | Copy a layout part into your repo | Alpha |

Every command: `--json` for machines, meaningful exit codes, errors with file and line, and no prompts when not attached to a terminal.

## 5. MCP tools

Read-only, listed in a fixed order, identical over stdio and HTTP.

| Tool | Input | Returns |
|---|---|---|
| `list` | `path?`, `version?`, `product?`, `depth?` | Tree of titles and addresses |
| `read` | `page` (path or URL), `section?`, `version?` | Markdown, address, version, verification state |
| `search` | `query`, `version?`, `product?`, `limit?` | Sections with snippet and deep link |
| `grep` | `pattern`, `path?`, `version?`, `limit?` | Matching lines with deep links |

* Results include the **version** and a stable address, so an agent can cite what it read.
* `grep` accepts patterns through a **linear-time** engine (`re2js`) with size and time limits, so a hostile pattern cannot stall the Server.
* Results for signed-in callers are marked `cacheScope: "private"` so no shared cache keeps them.
* Long results are paged with a cursor passed back as an ordinary argument.
* Text is returned as quoted documentation, with invisible and hidden content removed in safe mode (AGT-12, 1.0).

## 6. Plugin API

Small on purpose. A plugin is a name plus any of:

| Hook | May |
|---|---|
| `config` | Add defaults and validate its own settings |
| `transformPage` | Change a page's document tree |
| `routes` | Add generated pages (they join search and access rules like any page) |
| `components` | Register components, with a schema and a Markdown form |
| `emit` | Write extra output files |
| `adapters` (Server) | Provide storage, Git, search or model implementations |

Plugins are **trusted code**: they run only in trusted builds and in a Server whose operator installed them. They cannot change access decisions; the access module offers no hook.

## 7. Importer interface

`detect(folder)` → confidence; `convert(folder)` → files, redirects and a report of *converted / needs a person / dropped*. Importers read public formats only (clean-room) and never execute the source project's code.

## 8. Compatibility policy

Additive changes within `/api/v1`. A breaking change means `/api/v2` with both served for a deprecation period. The bundle format, content format and plugin API each carry their own version number.
