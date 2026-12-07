# 10 · Validation, open issues and sources

## 1. Answers to the open technical questions

From [product/10](../product/10-technical-direction.md) §4.

| # | Question | Proposed answer | Still needs |
|---|---|---|---|
| T1 | Engine language | TypeScript pipeline, native Rust compiler (Sätteri) | Spike S1, S2 |
| T2 | Component model | React at build time; React islands only when used; plain scripts for built-ins | Measure Preact |
| T3 | Versioning | Overlay chain plus `since`/`until`; snapshot source later | Prototype with 3 versions and renames |
| T4 | Access rules | `audience` in folder meta, front matter and `<Audience>`; narrow-only | Test with 5 design partners |
| T5 | Ranking | BM25 with typo tolerance; embeddings optional | Spike S3, evaluation set |
| T6 | Editor model | ProseMirror with source-preserving save | Round-trip tests (1.0) |
| T7 | Server storage | SQLite default, PostgreSQL optional | Load figures from Beta pilot |
| T8 | Sandboxing | No execution by default; OS-level isolation when enabled | External security review |
| T9 | Assistant stack | AI SDK 7 behind a port | Test local models |
| T10 | MCP transport | stdio and Streamable HTTP, spec 2026-07-28 | Test against Claude Code, Cursor, VS Code |

## 2. Phase 0 tests, with pass marks

Run these before writing product code. Pass marks are proposals.

| # | Test | Pass | If it fails |
|---|---|---|---|
| **S1** | Pipeline prototype at 1k and 10k pages | ≥ 5× faster than Docusaurus on incremental 10k (the roadmap's gate); cold under 60 s and 2 GB | Profile; if under 2×, rethink the engine |
| **S2** | Sätteri against 2,000 real MDX pages | No unexplained differences from `@mdx-js/mdx`; correct source positions; Windows and WASM work | Use the unified compiler and revisit the speed targets |
| **S3** | Search index at 10k pages | Under 100 KB initial, under 50 ms per query after load, typo cases found, ranking at least as good as Pagefind on a fixed question set | Pagefind (static) + FTS5 (Server) |
| **S4** | Access variants and partitions on a fixture | Secret-word test finds nothing on any surface | Fix before any private feature |
| **S5** | MCP v2 server with current clients | Claude Code, Cursor and VS Code connect over both transports | Add compatibility handling |
| **S6** | Isolated build of a repository with custom components | No network, no secrets, limits enforced | Server builds stay data-mode only |

An editor round-trip spike is worth one week in Phase 0 too: it is a 1.0 feature, but it constrains the content format that freezes much earlier.

## 3. Conflicts found between existing documents

The architecture follows the product definition. The design prototypes should be updated, or the product decision changed on purpose.

| # | Design says | Product says | Followed |
|---|---|---|---|
| C1 | Settings: "A version is a Git tag or branch, not a copy of the pages" | VER-01: one tree with overlays and `since`/`until`; snapshots are optional and later (VER-03) | Product |
| C2 | Navigation editor writes overrides to one `nav.json` | NAV-01: per-folder meta, **no central sidebar file** (to avoid merge conflicts) | Product: `_meta.json` per folder |
| C3 | Settings: "Everything here is saved as plain files in your repository, except secrets" | Users and roles live in the server database ([product/10](../product/10-technical-direction.md) §6) | Product. Copy should say members and access grants are stored on the server |
| C4 | Settings: custom domain "HTTPS is set up automatically" | Self-hosting uses your own proxy | Cloud-only copy |
| C5 | Vision: one-page dev rebuild under 300 ms | Technical direction and PERF-03: under 200 ms | 200 ms |

Also: the agent workspace and the dashboard show features scheduled for 1.0 and 1.x (authoring agent, analytics). Fine for a design, but Beta screens will look emptier.

## 4. Roadmap effects

| # | Finding | Suggested change |
|---|---|---|
| R1 | **Private MCP is in Beta** (AGT-03, ACC-06) but scoped tokens (ACC-07) are 1.0. Many agent clients need a token | Move a minimal read token into Beta (about 1 week, my estimate) |
| R2 | Local search ships in **Preview**, so the shared index format (part of AGT-04, listed in Beta) is needed from the start | Design the format in Preview |
| R3 | The roadmap estimate for SRCH-01 (3 engineer-weeks) assumes reusing a "Pagefind-class" library. Writing our own index is likely more | Re-estimate after S3 |
| R4 | Rendering OpenAPI ourselves is more than embedding a renderer | Keep scope lever 5 available |
| R5 | Provenance (AUT-04) is 1.0, but the file format affects the content spec | Specify the format in Phase 0, build later |
| R6 | A self-hosted Server with private docs needs the access tests from its first day | Count that test suite in the OPS-10 estimate |

Effort totals have **not** been re-estimated here.

## 5. Biggest risks and decisions for the owner

| Risk | Likelihood | Response |
|---|---|---|
| Own search quality disappoints | Medium | S3 gate and the fallback |
| Sätteri changes or stalls (0.x, small team) | Medium | Compiler port; unified fallback |
| An access leak | Low, very costly | One decision function, secret-word tests, external review |
| Auth library vulnerability | Medium (2026 history) | Narrow configuration, pinned versions, fast upgrades |
| Two databases double the bugs | Medium | One query layer; CI on both |
| Scope exceeds the team | High (already in the roadmap) | The module list is the cut list: Studio, agents, insights can wait |

**Decisions needed:**
1. Approve or change the two bets (compiler, own search).
2. Fix C1 to C3 in the design or the product definition.
3. Pull a minimal token into Beta (R1)?
4. Still open from the roadmap: team size, licence, name.

## 6. Sources

Checked 2026-12-06. Versions and licences of libraries named in these documents came from the npm registry (`https://registry.npmjs.org/<package>`).

**Read in full or in the relevant part**

| Claim | Source |
|---|---|
| MCP 2026-07-28 removed sessions and the handshake; deprecates older features | https://modelcontextprotocol.io/specification/2026-07-28/changelog |
| MCP TypeScript SDK v2 serves 2025-era clients by default | https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients |
| Pagefind has no spellcheck; typo-tolerance request closed as duplicate of it | https://github.com/Pagefind/pagefind/issues/2 · https://github.com/Pagefind/pagefind/issues/756 |
| Better Auth 1.7: MCP authorisation package, SSO and SCIM changes | https://better-auth.com/blog/1-7 |
| AI SDK 7 features | https://vercel.com/blog/ai-sdk-7 |
| AI SDK string model IDs default to Vercel AI Gateway | https://ai-sdk.dev/docs/ai-sdk-core/provider-management |
| Sätteri: Rust parser with MDX, mdast/hast plugins, MIT | https://github.com/bruits/satteri · https://satteri.bruits.org/docs/plugins/ |
| Node release schedule | https://github.com/nodejs/Release |
| `node:sqlite` marked release candidate (page shows v26.13.0) | https://nodejs.org/docs/latest-v26.x/api/sqlite.html |

**Search-result snippets only (page not opened): verify before relying on them publicly**

| Claim | Source |
|---|---|
| Sätteri is the default in Astro 7 | https://docs.astro.build/en/guides/markdown-content |
| Better Auth joined Vercel (July 2026) | https://better-auth.com/blog |
| `@better-auth/sso` account takeover fixed in 1.7.3 | https://github.com/better-auth/better-auth/security/advisories/GHSA-mx9r-x6ww-qjw9 |
| Drizzle team joined PlanetScale; 1.0 still a release candidate | https://planetscale.com/blog/drizzle-joins-planetscale · https://orm.drizzle.team/docs/latest-releases |
| Node permission model does not protect against malicious code | https://nodejs.org/api/permissions.html |
| TypeScript 7.0 shipped without a stable programmatic API | https://devblogs.microsoft.com/typescript/announcing-typescript-7-0 |
| GitHub signs commits made with `createCommitOnBranch` (third-party summary) | https://zylos.ai/research/2026-09-02-github-apps-machine-identity-ai-agent-git-workflows |
| Better Auth took over maintenance of Auth.js (September 2025; third-party summary) | https://startwithidentity.com/vendors/open-source/better-auth |

**Not verified at all:** every performance expectation, memory figure and effort comment in this folder is judgement. Nothing was prototyped.
