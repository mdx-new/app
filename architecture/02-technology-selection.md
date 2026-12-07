# 02 · Technology selection

**How to read this.** Each area lists what was considered, what was chosen, why, the risk, and how hard it is to change later. Versions and licences were read from the npm registry on 2026-12-06. Other facts are linked in [10 §6](10-validation-and-open-issues.md). Judgements are mine and are not benchmarked.

**Selection rules, in order:** (1) works when self-hosted with nothing external, (2) permissive licence, (3) meets the performance budgets, (4) small dependency surface, (5) replaceable behind a port if it is young or owned by a single vendor.

---

## 1. Frontend

There are two different frontends with opposite needs.

### 1.1 Published documentation

| Option | Verdict |
|---|---|
| **Our own static renderer: server-side React at build time, no React in the browser by default** | **Chosen** |
| Next.js (as Fumadocs, Nextra) | Rejected: ships a framework runtime; ties us to its release cycle (a stated principle and a researched complaint) |
| Astro / Starlight | Rejected as a base: excellent output, but our incremental cache, access variants and bundle format would be built around someone else's build. Its compiler work (Sätteri) is reused |
| VitePress | Rejected: Vue; the target ecosystem and Mintlify-style MDX are React |
| Web components for everything | Rejected for authoring: users and importers expect React components |

* **Built-in interactivity** (tabs, copy, theme switch, mobile menu, code wrap, zoom) is small hand-written script enhancing plain HTML, loaded only if the page uses it. `design/js/ds.js` already shows the pattern works without a framework.
* **Custom repository components** (CORE-13) are rendered to HTML at build time. They ship React to the browser **only** if marked interactive, and only on pages that use them. Such a page will exceed 30 KB; that cost is visible in the build report.
* **Slots** (THEME-04): replace navbar, sidebar, footer, TOC or search by adding one file such as `theme/Footer.tsx`.
* **Heavy features load lazily:** Mermaid and the search dialog load only when needed.
* **Preact** as a smaller island runtime is a Phase 0 measurement, not a commitment.

### 1.2 The app (dashboard, editor, settings, publishing, agent workspace)

**Chosen:** React 19 single-page app, built with Vite 8, using TanStack Router and TanStack Query, served as static files by the Server.

* A logged-in tool gains nothing from server rendering, and a plain SPA adds no second server runtime.
* **Styling:** the `ds-` classes and tokens in `design/` are the component styles. React components are thin wrappers over them. Tailwind v4 for layout utilities.
* **Headless primitives:** native elements first (`<dialog>` already works in the prototypes); add Base UI only where native falls short.
* **Follow-up found:** `design/tools/build-tokens.py` emits a Tailwind **v3-style** preset (`tailwind.preset.cjs`). It should also emit a v4 `@theme` stylesheet.

**Reversibility:** docs renderer, hard (it is the product). App framework, moderate.

---

## 2. Backend

| Option | Verdict |
|---|---|
| **Node.js + TypeScript + Hono** | **Chosen** |
| Fastify | Strong second. Hono wins on web-standard `Request`/`Response`, which is what runtime adapters (OPS-06) and the MCP SDK use |
| NestJS | Rejected: heavy abstraction for a small team; boundaries are enforced by lint instead |
| Go or Rust server | Rejected: would split the codebase in two and duplicate search, access and content logic |
| Bun or Deno as primary runtime | Not primary. Supported later through adapters |

* **Runtime:** Node 26 is the active LTS since 2026-10-28; Node 24 is in maintenance until 2028-04-30. Require ≥ 24, test both, ship Docker on 26.
* **Validation:** Zod 4 at every boundary. The same schemas produce the OpenAPI document and the typed client.
* **Streaming:** server-sent events. No WebSockets until real-time collaboration (2.0).
* **Logging:** structured (pino); optional OpenTelemetry.

**Risk:** CPU-heavy work (builds) blocking requests. **Answer:** builds run in worker processes, never on the request loop.

---

## 3. Database

| Option | Verdict |
|---|---|
| **SQLite (default) and PostgreSQL (optional)** | **Chosen**, as product direction T7 |
| PostgreSQL only | Simplest code, but adds a second container to every install |
| libSQL / Turso | Not needed; can be added as a dialect |
| MySQL, MongoDB | No demand |

* SQLite runs in WAL mode with `foreign_keys=ON` and a busy timeout. Driver: `better-sqlite3`.
* **`node:sqlite`** (built into Node, no native module) is attractive but its documentation still marks it *release candidate* in Node 26. Revisit when stable; the swap is one file.
* **When to move to Postgres:** more than one web container, or sustained write load (analytics). The Server refuses to start a second instance against the same SQLite file.
* **The CLI uses no database.** Its cache is plain files, so installing it compiles nothing database-related.

**Search does not use the database** (see §10), so the two databases never need different search code.

---

## 4. ORM

| Option | Latest | Verdict |
|---|---|---|
| **Kysely** (typed query builder) | 0.29.9, MIT | **Chosen** |
| Drizzle | stable 0.45.4; 1.0 in release candidate with breaking changes in rc.6 | Rejected: schemas are declared per dialect, so supporting two databases means two schema definitions and two migration sets |
| Prisma | 8.0 release candidate | Rejected: major rewrite still settling |
| Hand-written SQL | n/a | Rejected: no type safety |

This is a deliberate choice of **query builder over ORM**: we write explicit queries, one set for both databases, with one set of migrations. Better Auth uses Kysely internally, so identity shares the same connection. Each module keeps its queries in a repository file so nothing else touches SQL.

**Risk:** Kysely is pre-1.0. **Reversibility:** moderate.

---

## 5. Authentication

| Option | Verdict |
|---|---|
| **Better Auth, behind our `identity` module** | **Chosen** |
| `openid-client` + our own sessions | Smaller surface, but we would write magic link, sessions, account linking and an OAuth server ourselves |
| Auth.js | Now maintained by the Better Auth team; less complete |
| Lucia, Arctic | Deprecated on npm |
| Keycloak / Authentik sidecar | Rejected: a second heavy service. Still usable as an external OIDC provider |
| Hosted (Clerk, Auth0, WorkOS) | Rejected: breaks self-hosting |

**Used for:** sessions, magic link, OIDC and social sign-in (core generic OAuth, with PKCE), and OAuth for MCP clients (`@better-auth/mcp`, which supports the 2026-07-28 profile).

**Honest concerns, and what we do about them.**
* Its SSO plugin had **several security advisories in 2026**, including an account-takeover fixed in 1.7.3. 
* The company **joined Vercel** in July 2026; the library is still MIT.
* So: providers are defined **by the operator in configuration**, never registered by end users at runtime; implicit account linking is **off**; versions are pinned and upgraded deliberately; sign-in paths have their own tests; nothing outside `identity` imports it.
* **SAML and SCIM (1.0) are not decided.** Choose between `@better-auth/sso` and `@node-saml/node-saml` after a security review at that time.
* The **shared site password** (ACC-01) is ours: a salted `scrypt` hash and a signed cookie.

---

## 6. Content engine

The engine is the pipeline: discover → parse → resolve → validate → render → index → write.

| Option (product question T1) | Verdict |
|---|---|
| **TypeScript pipeline with a native parser** | **Chosen** |
| Pure TypeScript | Fallback if the native compiler fails fidelity tests; likely misses the 10k budget |
| Write our own Rust or Go engine | Rejected for now: months of work before the first feature |
| Build on Vite content plugins | Rejected: a module graph over 10,000 pages is the Docusaurus memory problem |
| Hugo or Zensical as the core | Rejected: no React components, no plugin story in TypeScript |

Vite is used only for what it is good at: bundling repository components and driving hot reload. Ordinary pages never enter its module graph.

---

## 7. Markdown and MDX

| Option | Speed | Maturity | Plugins | Verdict |
|---|---|---|---|---|
| **Sätteri** (Rust parser with MDX, JavaScript plugins), 0.11.x, MIT | High (project's claim) | Young; default in Astro 7 | Its own visitor API over mdast/hast | **Chosen, subject to Phase 0** |
| `@mdx-js/mdx` + unified (remark/rehype), 3.1 | Moderate | Very mature | Huge ecosystem | Compatibility option |
| mdxjs-rs directly | High | Low-level | Little | Rejected |
| markdown-it, marked | High | Mature | No real MDX | Rejected |
| Markdoc | Moderate | Mature | Not MDX | Rejected: importers need MDX |

* The compiler sits behind a `MarkdownCompiler` port that returns **our own document tree**. Nothing downstream knows which compiler ran.
* A project that needs existing remark/rehype plugins sets `compiler: "unified"` and accepts slower builds. It is **one compiler per project**, never mixed, so the same text cannot parse two ways.
* The plugin API we promise to keep stable (ECO-01) is **ours**, over our tree, so a compiler change does not break plugins.
* **Phase 0 must check:** MDX conformance against real Mintlify and Fumadocs content, accurate source positions (the editor depends on them), Windows binaries, and the browser (WASM) build.

**Code highlighting:** Shiki 4. **OpenAPI:** `@scalar/openapi-parser` reads specs; we render them into the same document tree so the API reference gets search, `.md`, versions and access rules for free. This is more work than embedding Scalar's renderer (the product's scope lever 5), which remains the fallback.

---

## 8. Editor (Studio, 1.0)

| Option | Verdict |
|---|---|
| **Tiptap 3 (ProseMirror), CodeMirror 6 for source view** | **Chosen** |
| ProseMirror directly | Viable; Tiptap saves menu, suggestion and React plumbing |
| Lexical | Pre-1.0; weaker Markdown round-trip story |
| Plate (Slate) | Larger and faster-moving |
| Milkdown | Markdown-first, but its serialiser rewrites whole documents |
| BlockNote | Its own block model, not MDX-shaped |

The editor library is the easy part. **The fidelity rule is the architecture:** the file's text is the truth, and the editor patches only the blocks you changed ([04 §10](04-content-architecture.md)). We do **not** use Tiptap's Markdown serialiser to rewrite files.

ProseMirror keeps real-time collaboration (2.0, via Yjs) possible without a rewrite.

---

## 9. Git integration

| Option | Verdict |
|---|---|
| **A `GitProvider` port with: system `git` (local, any host) and a GitHub App (API)** | **Chosen** |
| isomorphic-git | Pure JavaScript but slower and incomplete on large repositories |
| nodegit | Native bindings, poorly maintained |
| `simple-git` | Not needed; a thin wrapper passing argument arrays is smaller |
| Provider APIs only | Breaks local mode and generic hosts |

* **GitHub App:** short-lived installation tokens, chosen repositories only, webhooks verified by signature; commits through `createCommitOnBranch`, which GitHub can sign.
* **GitLab** follows (product decision D9).
* Commits are attributed to the **person** who accepted the change; agent involvement is a commit trailer.
* Writes pass the **expected head commit**, so two people cannot silently overwrite each other.
* Server clones run with hooks disabled, submodules off, and dangerous protocols blocked.

---

## 10. Search

Requirements: local with no external service, **typo-tolerant**, under 100 KB at first load for large sites, access-aware, version-aware, and the same core for assistant and MCP.

| Option | Typo tolerance | Large sites | One core everywhere | Verdict |
|---|---|---|---|---|
| **Own sharded BM25 index** | Yes (we build it) | Yes (shards) | **Yes** | **Chosen, subject to Phase 0** |
| Pagefind 1.6 | **No** ([spellcheck request open since 2022](https://github.com/Pagefind/pagefind/issues/2)) | Excellent | No (its own ranking and format) | Fallback for static sites |
| Orama, MiniSearch, FlexSearch | Varies | Loads the whole index into memory | Partly | Rejected: breaks the load budget |
| SQLite FTS5 + Postgres full text | Weak, and differs | Server only | No: two engines | Fallback for the Server |
| Meilisearch, Typesense, Algolia | Yes | Yes | No: external service | Optional adapters (SRCH-07) |

**Why build it:** nothing found satisfies typo tolerance *and* lazy loading *and* one ranking everywhere. **What it costs:** search quality becomes our job, and the product estimate (SRCH-01 at about 3 engineer-weeks) may be low.

**Fallback, decided in advance:** if the Phase 0 spike misses its targets, use Pagefind for static sites and SQLite FTS5 in the Server behind the same `retrieval` interface, and drop the typo-tolerance claim until fixed.

**Embeddings** (SRCH-06, 1.0) are optional, from the operator's own model, stored beside the index and compared in memory; `pgvector` only if size demands it.

---

## 11. MCP

* **SDK:** `@modelcontextprotocol/server` 2.4 (Apache-2.0).
* **Spec:** 2026-07-28. It removed the handshake and sessions, so any request can go to any server instance. This suits us. The SDK's default also serves 2025-era clients statelessly.
* **Transports:** stdio (`docs mcp`, reads the repository or a bundle, works offline) and Streamable HTTP (`/mcp`). The old SSE transport is deprecated and not offered.
* **Tools:** `list`, `read`, `search`, `grep`. Read-only.
* **Authorisation (remote, private):** OAuth, or a scoped bearer token.
* The tool definitions live in one package used by both transports.

---

## 12. Agent runtime

| Option | Verdict |
|---|---|
| **AI SDK 7 for providers, streaming and tool calls, inside our own run loop** | **Chosen** |
| Claude Agent SDK | Rejected as the base: one model vendor, and not under a standard open-source licence; users bring their own model |
| Mastra, LangChain/LangGraph | Rejected: a framework's concepts for two narrow agents |
| Hand-written provider clients | Rejected: ongoing maintenance of every provider's API |
| AI SDK `WorkflowAgent` | Not used: our job queue already gives resumability |

**One rule that matters for privacy.** In the AI SDK, a model given as a plain string (`"provider/model"`) is **routed through Vercel's AI Gateway by default**. We always pass an explicit provider object, forbid string model IDs with a lint rule, and test that no request leaves for any host the operator did not configure.

---

## 13. Background jobs

| Option | Verdict |
|---|---|
| **A `jobs` table plus an in-process worker** | **Chosen** |
| BullMQ | Needs Redis |
| graphile-worker, pg-boss | Good, but PostgreSQL only |
| Temporal, Inngest, Trigger.dev | A second system to run |

A few hundred lines: claim with a lease, retry with backoff, dead-letter, unique keys, schedules. PostgreSQL claims with `FOR UPDATE SKIP LOCKED`; SQLite with a single `UPDATE … RETURNING`. If we ever require PostgreSQL, switch to graphile-worker.

---

## 14. Storage

A `BlobStore` port with two adapters: **local filesystem** (default) and **S3-compatible** (AWS S3, Cloudflare R2, MinIO and others).

Files are named by the **fingerprint of their contents** (SHA-256). A release is a small list of fingerprints. This one idea gives:
* uploads that send only what changed,
* previews and versions that share identical files,
* rollback by pointing at an older list,
* safe permanent caching of public assets.

A cleanup job deletes files no kept release refers to.

---

## 15. Deployment

| Shape | What runs | For whom |
|---|---|---|
| **Static** | Nothing; files on any host | Open-source projects, public docs |
| **Single container** | Server + SQLite + local files on one volume | Most self-hosters |
| **Scaled** | Several web containers + worker + PostgreSQL + S3 | Large or highly available |

Not serverless-first: SQLite, long builds and streaming fit a long-running process. Runtime adapters (Workers, Deno, Bun) arrive in 1.0 for the stateless request paths. Details: [09-self-hosting.md](09-self-hosting.md).

---

## 16. Supporting tools

| Need | Choice | Note |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Vite+ was considered; too new to bet the build on |
| Language | TypeScript 7 for type checking | 7.0 has no stable programmatic API (7.1 restores it); tools that need the API stay on TypeScript 6 meanwhile |
| Library builds | tsdown | |
| Tests | Vitest, Playwright, axe | |
| Releases | Changesets | |
| Boundary checks | dependency-cruiser | |
| Styling | Tailwind 4 + design tokens | |
| Images | sharp | AVIF/WebP |

## 17. Vendor concentration

Two chosen libraries (AI SDK, Better Auth) are Vercel's. Both are permissively licensed, can be forked, and sit behind our own interfaces. We do **not** use Next.js, Vercel Workflow or the AI Gateway.
