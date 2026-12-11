# 01 · System overview

## 1. Rules that shape everything

These come from the product principles. Each one removes whole classes of design option.

| Rule | What it forces |
|---|---|
| Files are the source of truth | The database holds people, activity and derived data. Never the only copy of a page |
| Fast by construction | Pages are built ahead of time; the Server does not render on request |
| Untrusted content is data | A default content mode that cannot execute code (see [04 §3](04-content-architecture.md)) |
| One retrieval core | Search, assistant, MCP and CLI read the same index through the same access check |
| Agents propose, people publish | The agent code has no route to publishing at all |
| Free if you can run it | Every module is in the open repository; only multi-tenant operations and billing are closed |
| No framework treadmill | The build and the Server do not sit on Next.js, Astro or Nuxt |

## 2. The four product parts mapped to software

| Product part | Software | Needs a server? |
|---|---|---|
| **Core** | `docs` CLI: build engine, dev server, checks, importers, local search, local MCP | No |
| **Server** | One Node.js process with modules; same image can run as web, worker or both | It is the server |
| **Studio** | A browser app served by the Server (`docs studio` also runs it locally) | Yes, or local |
| **Cloud** | The same Server run by us, plus a separate closed repository for tenant orchestration and billing | Ours |

## 3. Why a modular monolith

**Chosen:** one deployable program, strictly divided inside.

* A self-hoster runs one container, not eight.
* The access rules are one function called in-process, so there is no network hop where a rule can be forgotten.
* A team of five can build it. Microservices would spend engineer-weeks on plumbing the roadmap does not have.

**The one thing deliberately kept apart:** running **repository code** during a build (custom components, plugins). That runs in a separate, locked-down process or container, never inside the Server process. This is a security boundary, not a microservice.

**When we would split something out:** only if measurements show one part starving the others. The likely first candidate is builds, which already run as jobs and can move to a separate worker container with no code change.

## 4. Server modules

```
                    HTTP  (Hono)                      Jobs (queue worker)
        ┌──────────────┴───────────────────────────────────┴─────────────┐
        │  delivery     serves released pages, .md, llms.txt, assets     │
        │  api          management API, Studio API, ingest, webhooks     │
        │  mcp          docs MCP endpoint                                │
        ├────────────────────────────────────────────────────────────────┤
        │  identity     users, sessions, SSO, API tokens                 │
        │  access       the single authorize() decision                  │
        │  projects     organizations, projects, members, settings       │
        │  git          repository connections, branches, commits, PRs   │
        │  publishing   builds, releases, environments, checks, rollback │
        │  retrieval    list / read / search / grep over a release       │
        │  assistant    reader "Ask AI"                                  │
        │  agents       authoring tasks and change proposals             │
        │  studio       drafts and editor sessions              (1.0)    │
        │  insights     analytics, feedback, search gaps        (1.0)    │
        │  audit        who did what                            (1.0)    │
        ├────────────────────────────────────────────────────────────────┤
        │  platform     database, jobs, blob storage, secrets, config,   │
        │               logging, rate limits                             │
        └────────────────────────────────────────────────────────────────┘
```

### Boundary rules (checked in CI, not just agreed)

1. A module is a folder. Other modules may import **only its `index.ts`**.
2. A module **owns its tables**. No other module queries them.
3. Modules talk by calling each other's public functions. Work that may happen later goes through a job.
4. `platform` imports no module.
5. `agents` and `assistant` **must not import** `publishing`, and receive Git abilities only as narrow "propose" functions handed to them.
6. `retrieval` accepts only a **reading scope** produced by `access`. Callers cannot construct their own list of audiences.

| Module | Allowed to depend on |
|---|---|
| `identity` | platform |
| `projects` | identity, platform |
| `access` | identity, projects, platform |
| `git` | projects, platform |
| `publishing` | projects, access, git, platform |
| `retrieval` | access, platform (reads releases through storage) |
| `assistant` | retrieval, access, platform |
| `agents` | retrieval, access, git, platform |
| `studio` | access, git, agents, platform |
| `insights`, `audit` | access, platform |
| `delivery`, `api`, `mcp` | any module's public interface |

## 5. Main flows

### 5.1 Publish through CI (recommended, simplest, safest)

```
push to main ─► CI runs `docs build` ─► `docs deploy`
                                          │  1. send manifest (list of file fingerprints)
                                          │  2. Server replies with the fingerprints it lacks
                                          │  3. upload only those
                                          └► 4. Server records a release and points production at it
```

The Server never runs repository code and needs **no Git credentials** in this mode.

### 5.2 Publish through the Server (needed for Studio)

```
Git webhook or "Publish" button ─► job ─► fetch commit ─► build in a sandbox ─► release ─► point environment
```

Repository code (custom components, plugins) is **off by default** here and turned on by the operator per project.

### 5.3 A reader opens a private page

```
GET /guides/billing
  ─► identity: who is this?            (session cookie, token, or anonymous)
  ─► access: may they read it, and which variant?
  ─► delivery: stream the pre-built HTML for that variant
     not allowed and signed out ─► sign-in page
     not allowed and signed in  ─► 404 (we do not confirm the page exists)
```

### 5.4 Ask AI

```
question ─► rate and spend limits ─► reading scope ─► retrieval ─► enough evidence?
                                                                    no  ─► "I can't answer that from these docs" + suggested pages (no model call)
                                                                    yes ─► model answers, naming its sources ─► check sources were retrieved ─► stream
```

### 5.5 Agent drafts a change

```
member asks ─► job: agent reads repo, pull request and docs ─► proposes hunks (stored, not applied)
member accepts some ─► git: commit to a branch, mark blocks as agent-drafted ─► pull request
reviewer verifies ─► publish (a person, always)
```

## 6. Static mode and Server mode: what works where

| Capability | Static host only | With Server |
|---|:-:|:-:|
| Pages, themes, navigation, versions, API reference | ✓ | ✓ |
| Local search | ✓ (public pages) | ✓ |
| `.md` copies, `llms.txt`, agent files | ✓ | ✓ |
| `Accept: text/markdown` negotiation | only if the host supports it | ✓ |
| MCP | local only (`docs mcp`) | local and remote |
| Private pages and login | **no** | ✓ |
| Ask AI, feedback, analytics, Studio | no | ✓ |

If a project has any non-public page, a static build **fails with an explanation** unless you pass a flag that omits those pages. Silently publishing a private page is the worst outcome in this product.

## 7. Performance budgets and where they are met

Budgets are from [product/10](../product/10-technical-direction.md) §3 and are still unmeasured targets.

| Budget | Mechanism |
|---|---|
| 10,000 pages cold under 60 s, under 2 GB | Native compiler, worker threads, only small page records kept in memory ([04 §6](04-content-architecture.md)) |
| One page change under 200 ms (dev) | Dependency graph; re-render one page |
| One page change under 3 s (CI, 10k pages) | Persisted content-addressed cache; navigation designed so one title does not invalidate every page |
| Under 30 KB JavaScript per content page | No framework runtime; scripts load only for components present |
| Search under 100 KB initial, under 50 ms | Sharded index fetched on demand |
| MCP search/read under 300 ms | In-memory index for the active release |
| Server under 256 MB idle | One process; index partitions loaded when first used |
| Assistant first token under 1.5 s | Retrieval is local; the model call is the only slow step |
