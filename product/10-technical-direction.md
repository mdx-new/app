# 10 — Technical direction (principles and decisions, no code)

This is a **direction**, not a design. It records the technical choices the product definition forces, the budgets the promises imply, and the questions Phase 0 must settle. No application code has been written.

---

## 1. Architecture in one picture

```
                 ┌───────────────────────── your Git repo (source of truth) ─────────────────────────┐
                 │  MDX/MD files · folder meta · versions overlay · access rules · openapi specs ·   │
                 │  snippets · assets · docs.config                                                  │
                 └───────────────┬───────────────────────────────────────────────┬───────────────────┘
                                 │ read/write (files)                              │ read/write via Git
                                 ▼                                                 ▼
        ┌─────────────────────────────────────────┐                  ┌───────────────────────────┐
        │ CORE  (CLI + incremental build engine)   │                  │ STUDIO (visual editor)    │
        │ parse → validate → index → render        │                  │ block editor ⇄ MDX AST    │
        └───────┬──────────────────────┬──────────┘                  └───────────────────────────┘
                │ static output         │ content index + manifest
                ▼                       ▼
   ┌────────────────────┐   ┌──────────────────────────────────────────┐
   │ STATIC SITE         │   │ SERVER (optional, one container)           │
   │ HTML + small JS     │   │ auth · access rules · search API ·        │
   │ + .md + llms.txt    │   │ retrieval core · assistant · MCP ·       │
   │ + local search idx  │   │ analytics · feedback · jobs              │
   └────────────────────┘   └──────────────────────────────────────────┘
        any static host         SQLite (default) or Postgres; no vendor DB
```

**Two deployment modes, one codebase:**
* **Static mode:** zero servers. Everything public (site, search index, `.md`, llms.txt, local MCP via CLI). Deploys to S3, GitHub Pages, Cloudflare, Netlify, Vercel.
* **Server mode:** one container adds what a static site cannot do: login, private pages, assistant, remote MCP, analytics, feedback. The static output is still the content source; the server never becomes the place content lives.

## 2. Principles that constrain every technical choice

1. **Files are the database for content.** Derived state (analytics, feedback, assistant logs, sessions) lives in SQLite or Postgres. Content never lives only in a database.
2. **Static output with islands.** Pages ship HTML; JavaScript is loaded only for interactive parts (search, tabs, assistant, playground). A page that uses none ships almost none.
3. **No framework treadmill.** We do not inherit a host framework's release cycle (Nextra waiting on Next.js security updates; Fumadocs and Starlight edge-runtime breakage). Our runtime is thin and ours. Interactive components can still be React-compatible so the ecosystem is usable (CORE-13), but the build and server are not a Next.js app.
4. **One retrieval core.** Site search, assistant and MCP share one index and one set of access rules (AGT-04, ACC-06). This is what makes "private docs" safe: there is no second place to forget a rule.
5. **Untrusted content is data, not code.** MDX from the web editor, a Cloud tenant, or an agent is never evaluated on a server. Trusted repo components compile at build time inside a sandbox (SEC-01).
6. **Performance is a test.** Budgets in §3 are CI checks; a pull request that breaks one cannot merge.
7. **Standards first.** Markdown/MDX, OpenAPI, OIDC/SAML/JWT, MCP, Open Graph, hreflang. Novel formats only where there is no standard (version overlays, folder meta, access rules), and those are documented as specs.
8. **Small plugin surface.** A plugin API that we can keep stable for years beats a large one that changes (OPS-04, ECO-01).

## 3. Non-functional budgets (proposed; Phase 0 sets the real numbers)

| Area | Budget | Why this number (research basis) |
|---|---|---|
| Cold build, 1,000 pages | under 5 s | Interactive feel for small sites |
| Cold build, 10,000 pages | under 60 s, under 2 GB RAM | Docusaurus CI OOM near 14,000 files; Hugo as the reference |
| Incremental rebuild, 1 page changed (dev) | under 200 ms to browser | "Instant" threshold; Zensical claims 4–5× faster rebuilds as a selling point |
| Incremental rebuild, 1 page changed (production, 10,000 pages) | under 3 s | CI cost and PR preview turnaround |
| JavaScript on a content page | under 30 KB gzipped without search/assistant | "sites are loading way too slow" complaints |
| Search index loaded on demand | under 100 KB initial; typo-tolerant result under 50 ms | Local-first search expectations |
| Lighthouse (default theme, mobile) | performance 98+, accessibility 100 | Beautiful *and* fast |
| Time to first page (`docs init` to running) | under 5 minutes, under 60 s of that is install | "easy to use" promise |
| MCP tool call latency (search/read) | under 300 ms p95 locally | Agents run many calls per task |
| Assistant first token | under 1.5 s with a typical hosted model | Reader patience |
| Server footprint | under 256 MB RAM idle, one container | Self-hosting must be cheap |
| Availability target (Cloud Business) | 99.9% | Matches what buyers expect |

**Benchmarks are public and reproducible.** The benchmark suite (PERF-07) runs the same content through each tool on the same machine in CI and publishes the numbers, including where we lose.

## 4. Key technical questions, and what decides them

| # | Question | Options | Decided by |
|---|---|---|---|
| T1 | Build engine language and shape | Pure TypeScript pipeline; TypeScript with a native (Rust/Go) hot path for parse, compile and indexing; fully native | **Phase 0 performance spike**: pick the simplest option that meets §3 |
| T2 | Interactive component model | React-compatible islands; framework-agnostic web components; both via adapters | Compatibility with Mintlify-style MDX and React ecosystem vs bundle size; spike with the 10 core components |
| T3 | How versioning is represented | Overlay files per version (diffs against a base) with `since/until/deprecated` markers; optional snapshots | Prototype on real data: a docs set with 3 versions and renamed pages |
| T4 | Access-rule syntax | Front matter keys; folder meta; central policy file; or a mix | Usability with 5 design partners; must be statically analysable so we can prove no leaks |
| T5 | Search ranking | BM25 with typo tolerance first; optional embeddings | Evaluation on real doc sets (including "known item" and natural-language questions) |
| T6 | Studio editor model | Block editor on a rich-text framework with an MDX AST round-trip; code-view fallback | Round-trip property tests on 10,000 real pages; zero semantic diffs on untouched content |
| T7 | Server storage | SQLite default (single container), Postgres for scale | Concurrency and backup needs measured in the Beta pilot |
| T8 | Sandboxing for repo components | Build in isolated container / WASM / Node permissions | Security review, performance cost |
| T9 | Assistant stack | Provider-agnostic adapter over OpenAI-compatible APIs plus native SDKs; streaming; tool use for retrieval | Local-model support (Ollama/vLLM) and evaluation quality |
| T10 | MCP transport | stdio (local, reads repo/build), streamable HTTP (remote) | Client compatibility across Claude Code, Cursor, VS Code |

## 5. Security model (summary of SEC-01 to SEC-04, CLD-03)

* **MDX is a code-execution format.** Mintlify's five CVEs (Dec 2025) came from server-side MDX evaluation, cross-tenant XSS and a token leak. Our rules:
  * Never evaluate untrusted MDX expressions on a server.
  * Web-authored content (Studio, Cloud) uses a **component allowlist** with declarative props only.
  * Repo-authored custom components are trusted by the repo owner and compiled at build time in a sandboxed build.
* **Origin isolation:** on Cloud each tenant gets its own origin; docs never share cookies with a customer's app. Self-hosters get a documented recipe for subpath mounting that avoids sharing cookies (NAV-05).
* **Headers:** strict Content-Security-Policy by default; sanitised SVG and HTML; no inline scripts without nonces.
* **Git access:** fine-grained app tokens with least privilege and rotation (SEC-03).
* **Agent safety:** docs are an injection surface. AGT-12 labels provenance, strips hidden instructions in an optional mode, and sanitises tool output.
* **Disclosure and audit:** public threat model, `security.txt`, coordinated disclosure, third-party audit before Cloud GA.

## 6. Data model (conceptual)

| Data | Where it lives | Notes |
|---|---|---|
| Pages, nav, versions, access rules, snippets, specs, assets | Git repo (files) | Always exportable; the plain-files guarantee (EXP-02) |
| Search and retrieval index | Build artifact (static) plus server cache | Rebuilt per version/audience; never contains pages the viewer may not see |
| Users, sessions, roles | Server DB | OIDC/SAML identity is the source of truth; no passwords unless password gate is enabled |
| Analytics events, feedback, zero-result queries | Server DB (SQLite/Postgres) | Cookieless, first-party, exportable |
| Assistant conversations | Off by default (AIR-06); opt-in with redaction | Privacy by default |
| Provenance (AI-drafted/human-verified, verified commit) | Front matter or sidecar files in Git | Reviewable in PRs (AUT-04) |

## 7. API and extension surface (public, versioned)

1. **Content format:** MDX/Markdown conventions, front matter schema, folder meta schema, version overlay syntax, access-rule syntax. Published as specs with a validator (QLT-02).
2. **Config:** one file with typed schema and good errors.
3. **Plugin API:** build hooks, remark/rehype, routes, components, adapters (ECO-01).
4. **Theme API:** design tokens, slots, copy-in components (THEME-01..04).
5. **Server API:** search, retrieval, assistant, MCP, analytics, feedback, webhooks (documented, OpenAPI described).
6. **Importer interface:** so the community can add importers (a stated route for contributions).

Everything in this list is covered by the semver and LTS policy (OPS-04).

## 8. Quality engineering

* **Tests that encode promises:** performance budgets, accessibility (axe), link/anchor/image checks on our own docs, round-trip tests for Studio, access-propagation tests (a private page must never appear in search, assistant, MCP, llms.txt or `.md`), importer golden tests on real public repos.
* **Dogfooding:** our docs, blog and changelog use the product at every milestone.
* **Evaluation:** a retrieval/assistant evaluation set built from our own docs and design-partner docs (AIR-08), run on every release.
* **Compatibility matrix:** published for Node versions, operating systems (the research found Windows and latest-Node preview bugs in Mintlify's tool), hosting providers and Git providers.

## 9. What we will not decide yet

* Whether Studio ships as a web app only, or also as a desktop shell (EXPL-03).
* Whether to offer a hosted AI gateway beyond cost-plus managed inference.
* Whether to run our own CDN or build on a major provider (Cloud-phase decision after Beta).
