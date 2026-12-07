# 03 · Monorepo structure

One public repository, as the open-source strategy asks ([product/07](../product/07-open-source-strategy.md) §5). The names use a placeholder scope `@mdxnew/` until the product has a name; renaming is cheap before Preview and expensive after.

## 1. Layout

```
mdxnew/
├─ apps/
│  ├─ cli/                 the `docs` command (published to npm)
│  ├─ server/              the modular monolith; builds the Docker image
│  │  └─ src/
│  │     ├─ main.ts        wires modules together; role = web | worker | all
│  │     ├─ http/          delivery, api, mcp routes
│  │     ├─ modules/
│  │     │  ├─ identity/     index.ts (public)  service.ts  repo.ts  migrations/
│  │     │  ├─ access/
│  │     │  ├─ projects/
│  │     │  ├─ git/
│  │     │  ├─ publishing/
│  │     │  ├─ retrieval/
│  │     │  ├─ assistant/
│  │     │  ├─ agents/
│  │     │  ├─ studio/        (1.0)
│  │     │  ├─ insights/      (1.0)
│  │     │  └─ audit/         (1.0)
│  │     └─ platform/        db, jobs, storage, secrets, config, logging, limits
│  ├─ studio/              React app: dashboard, editor, settings, publishing, agent workspace
│  └─ docs/                our own documentation, built with the product
├─ packages/
│  ├─ content-model/       document tree types; schemas for config, front matter, meta, access, provenance
│  ├─ compiler/            MarkdownCompiler port; satteri and unified adapters
│  ├─ engine/              build pipeline, cache, versions, variants, bundle writer, checks
│  ├─ renderer/            tree → HTML and tree → Markdown; layout slots
│  ├─ theme/               tokens, presets, CSS (graduates from design/)
│  ├─ components/          built-in components: schema + render + optional enhance script
│  ├─ client/              small browser scripts: search dialog, tabs, ask, copy
│  ├─ search/              index format, indexer, query engine (runs in browser and Node)
│  ├─ access-policy/       pure decision functions, no input or output
│  ├─ mcp/                 MCP tools over a DocsSource interface
│  ├─ agent-core/          model port, run loop, budgets, citation checks (no database)
│  ├─ git/                 GitProvider port; local and GitHub adapters
│  ├─ openapi/             OpenAPI → document tree
│  ├─ editor/              source-preserving MDX ↔ ProseMirror            (1.0)
│  ├─ importers/           mintlify, mkdocs, gitbook, … one folder each
│  ├─ plugin-api/          the public, semver-stable types for plugins
│  └─ api-contract/        request and response schemas; generated OpenAPI and client
├─ templates/              starters used by `docs init`
├─ benchmarks/             public speed comparison suite
├─ deploy/                 Dockerfile, compose, reverse-proxy recipes, CI templates
├─ specs/                  content format, config, access rules, bundle format
└─ tooling/                shared TypeScript, lint and test settings
```

## 2. Dependency direction

```
apps/*          may use packages/*              packages never import apps
renderer        content-model, components, theme
engine          content-model, compiler, renderer, search, openapi, access-policy, plugin-api
mcp             content-model, search
agent-core      content-model
search          content-model                    no Node-only APIs: it runs in browsers
access-policy   content-model                    pure functions
content-model   nothing of ours
cli             engine, mcp, search, git, importers
server          anything above, plus its own modules
studio          api-contract, editor, theme      never imports server code
```

Two rules are absolute and checked by a test that fails the build:
1. `engine` and `cli` never import server code. Static mode must stay complete on its own.
2. `agent-core`, `modules/agents` and `modules/assistant` never import `modules/publishing`.

## 3. What gets published

| Published | Audience | Compatibility promise |
|---|---|---|
| `docs` CLI package | Everyone | Commands and flags |
| `@mdxnew/plugin-api` | Plugin authors | Semantic versioning |
| `@mdxnew/theme`, `components` | Theme authors | Token names and slot names |
| Docker image | Self-hosters | Config variables, database migrations |
| Specs in `specs/` | Tool builders, importers | Content format version |

Everything else is internal and may change freely. This keeps the stable surface small (principle 8 in [product/10](../product/10-technical-direction.md)).

**Versioning:** published packages move together in one release line, which is easier to support under the LTS promise than a matrix of versions.

## 4. Build, test and CI

| Gate | Runs on | Fails when |
|---|---|---|
| Types, lint, boundaries | every pull request | a module reaches into another |
| Unit and integration | every pull request, against SQLite **and** PostgreSQL | any difference in behaviour |
| **Access propagation** | every pull request | a private fixture page appears in any output ([08 §5](08-permissions-and-security.md)) |
| Round-trip | changes to compiler or editor | an untouched byte changes |
| Performance budgets | pull requests touching engine, renderer, client, search | a budget in [01 §7](01-system-overview.md) is broken |
| Accessibility | theme, renderer, studio | axe reports a violation |
| Retrieval quality | search and assistant | the evaluation score drops |
| OS and Node matrix | nightly | Windows, macOS, Linux × Node 24 and 26 |

Releases add: a software bill of materials, signed Docker images and npm provenance.

## 5. The closed repository

Cloud operations live in a separate private repository that **installs the published packages** and adds only tenant provisioning, billing, abuse tooling and runbooks. If a feature would need a change inside the open Server that only Cloud uses, that is a sign it belongs behind a port, or in the open product.

## 6. Moving from today's folder

This folder holds `research/`, `product/`, `design/` and `architecture/` and is not yet a Git repository. When the owner approves implementation: initialise the repository, move these four into `planning/` (or keep them at the root), promote `design/tokens` and `design/css` into `packages/theme`, and keep `design/screens` as the visual reference.
