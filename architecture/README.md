# Technical architecture

**Date:** 2026-12-06. **Status:** design only. No application code exists, and nothing here has been prototyped or benchmarked yet. Built from [`../product/`](../product/README.md), [`../research/`](../research/README.md) and [`../design/`](../design/README.md).

## The architecture in plain words

* Your documentation is **ordinary files in your Git repository**. Nothing else is the master copy.
* A **build engine** turns those files into a finished bundle: web pages, Markdown copies for AI tools, and a search index. This work happens ahead of time, not while a reader waits.
* You can put the public part of that bundle on any static web host, with no server at all.
* If you need login, private pages, "Ask AI", a live MCP endpoint or the visual editor, you run **one program** (the Server). It is a *modular monolith*: one thing to install and run, divided inside into parts with strict boundaries.
* The Server **never runs your content as code**. It hands out pages that were already built, after checking who is asking.

```
 your Git repo  ──►  build engine  ──►  bundle ──►  any static host      (public pages)
 (source of truth)   (CLI, CI, or            │
                      Server job)            └──►  Server (one process)  (login, private pages,
                                                     SQLite or Postgres   search, assistant, MCP,
                                                     files or S3          Studio, publishing)
```

## What was chosen

| Area | Choice | One-line reason |
|---|---|---|
| Frontend: published docs | Static HTML rendered at build time; small hand-written scripts; React only for interactive components a page actually uses | Meets the 30 KB JavaScript budget |
| Frontend: app (Studio, dashboard) | React 19 + Vite + TanStack Router and Query, on the existing `ds-` CSS | No host-framework release cycle to inherit |
| Backend | Node.js (26 LTS, 24 supported) + Hono, modular monolith | One language across CLI, build, server and browser |
| Database | SQLite by default, PostgreSQL optional | One container with no database to run |
| ORM | **Kysely** (a typed query builder, not a full ORM) | One schema and one set of queries for both databases |
| Authentication | Better Auth, wrapped behind our own identity module | Self-contained, MIT, covers magic link, OIDC and MCP OAuth |
| Content engine | Our own incremental pipeline in TypeScript around a pluggable compiler | The speed promise needs control of caching |
| Markdown/MDX | Sätteri (Rust, used by Astro 7), unified/remark as a compatibility option | Fast; **confirm in Phase 0** |
| Editor | Tiptap (ProseMirror) + CodeMirror, with source-preserving save | Untouched text stays byte-for-byte identical |
| Git integration | `git` command line for local and generic hosts; GitHub App through its API | Least privilege, short-lived tokens |
| Search | Our own sharded static index with BM25 and typo tolerance | One engine for browser, server, CLI, assistant and MCP; **confirm in Phase 0** |
| MCP | Official TypeScript SDK v2, spec 2026-07-28, stdio and HTTP | Current spec, still serves older clients |
| Agent runtime | Vercel AI SDK 7 for model calls, inside our own small run loop | Bring any model, including local |
| Background jobs | A queue table in the same database | No Redis |
| Storage | Content-addressed files: local disk by default, any S3-compatible store | Rollback is just a pointer change |
| Deployment | Static anywhere; one Docker image; Postgres + S3 when you outgrow it | Self-host first |

Full comparisons, rejected options and risks: [02-technology-selection.md](02-technology-selection.md).

## Documents

| File | What it answers |
|---|---|
| [01-system-overview.md](01-system-overview.md) | The parts, the module boundaries, and how requests flow |
| [02-technology-selection.md](02-technology-selection.md) | What was evaluated, what was chosen, why, and what could go wrong |
| [03-monorepo.md](03-monorepo.md) | Repository layout, dependency rules, tooling, releases |
| [04-content-architecture.md](04-content-architecture.md) | File formats, the build pipeline, versioning, search index, editor round-trip |
| [05-database.md](05-database.md) | Database schema |
| [06-api.md](06-api.md) | HTTP API, CLI, MCP tools, plugin API |
| [07-agents.md](07-agents.md) | Reader assistant, authoring agent, MCP, provenance, safety |
| [08-permissions-and-security.md](08-permissions-and-security.md) | Who can do what, how private stays private, threat model |
| [09-self-hosting.md](09-self-hosting.md) | Installing, configuring, backing up, upgrading, scaling |
| [10-validation-and-open-issues.md](10-validation-and-open-issues.md) | Phase 0 tests, conflicts found in existing documents, decisions needed, sources |

## Read these before building

1. **Two choices are bets** that Phase 0 must confirm: the Markdown compiler and writing our own search index. Each has a named fallback.
2. **The design screens contradict the product definition** in three places (how versions work, where navigation overrides live, what is stored in the repo). The architecture follows the product definition. See [10 §3](10-validation-and-open-issues.md).
3. **The roadmap has a gap:** private MCP ships in Beta, but the scoped tokens it needs are listed for 1.0. See [10 §4](10-validation-and-open-issues.md).

## Words used throughout

| Word | Meaning |
|---|---|
| **Bundle** | The finished output of one build: pages, Markdown copies, search index and a manifest listing them |
| **Release** | A bundle the Server has received and can serve. Publishing points readers at a release |
| **Audience** | A named group of readers, such as `customer` or `staff` |
| **Member** | A person who works on the docs (editor, reviewer, admin) |
| **Principal** | Whoever is asking: a visitor, a signed-in reader, a member, an API token or an agent |
| **Module** | A part of the Server with its own folder, tables and public interface |
| **Port / adapter** | A small interface our code talks to, with swappable implementations behind it (for example "storage": disk or S3) |
