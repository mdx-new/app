# 05 — MVP definition

**MVP = Alpha + Beta = 80 features, about 198 engineer-weeks.** It is delivered in three public steps: **Preview** (21 features, about 57 engineer-weeks), **Alpha** (all 58 Alpha features, about 115 engineer-weeks, cumulative), then **Beta** (22 more, about 83 engineer-weeks). Every feature below is scored in [04-feature-list.md](04-feature-list.md); the evidence for each is in [`../research/`](../research/README.md).

---

## 1. What the MVP must prove

An MVP is a bet. These are the bets, each with a pass/fail test so the team knows when to continue and when to rethink.

| # | Hypothesis | Evidence it is plausible | How we test it | Pass |
|---|---|---|---|---|
| H1 | Teams will move off Mintlify/GitBook/MkDocs if migration is one command and the result is faster and cheaper. | Switching table; clone ecosystem advertising compatibility | 10 real migrations by design partners | ≥ 7 of 10 complete in under one day, with the import report listing under 10% manual work |
| H2 | "Extremely fast" is achievable and visible. | Docusaurus build threads; Zensical's 4–5× claim | Public benchmark at 1k and 10k pages; Lighthouse in CI | Meets the targets in [01-vision](01-vision-and-principles.md) §5 on the reference machines |
| H3 | Free private docs with real access control is a reason to choose us. | Nextra #444, Starlight #1348, ReadMe/Redocly threads | Design partners that need gated docs adopt Beta | ≥ 3 of 5 gated-docs partners go live in production |
| H4 | Agent-readiness (Markdown, MCP, versions, offline) gets used. | Context7's vote counts | Agent-traffic analytics on partner sites (AGT-07 ships in 1.0; until then, server logs) | MCP/`.md` requests are ≥ 10% of page traffic on at least half of partner sites |
| H5 | Bring-your-own-key AI is acceptable, not an obstacle, for dev-led teams. | r/webdev "AI-gatekeeping"; Doccupine | Partner onboarding observation | ≥ 70% of partners that enable the assistant do it without help |
| H6 | The default design is good enough to keep. | Complaints about "generic" and "does not look good" | Ask partners: would you switch if the design were identical to your current site? Count customisation requests | ≥ 80% keep the default preset's structure with only token changes |

If H1 or H2 fail, stop and re-plan: they are the foundation of the pitch.

## 2. The MVP in one paragraph

A developer runs one command in their repo (or imports a Mintlify, GitBook or MkDocs site), gets a beautiful, very fast docs site with folder-driven navigation, versions that do not duplicate files, search that just works, an OpenAPI reference, and Mermaid/tabs/code that behave. They deploy it as static files anywhere, or run one container to turn on private docs with login, an "Ask AI" assistant that uses their own model key and says "I don't know" instead of guessing, and a docs MCP server so coding agents can search the right version of their docs. There is no meter anywhere.

## 3. The ten-minute demo (acceptance test for the whole MVP)

1. `docs init` creates a good-looking site in under 5 minutes (IMP-01).
2. Import a real Mintlify site; read the import report; old URLs redirect (IMP-02, 06, 08).
3. Edit one page; the browser updates in under 200 ms (PERF-03).
4. Build a 10,000-page site; show time and memory against Docusaurus (PERF-01, 02, 07).
5. Add `v2` of the docs without copying files; switch versions; search is version-aware (VER-01, 02, 04).
6. Turn on Server mode (one Docker command); a customer logs in with Google/OIDC and sees private pages; a logged-out visitor, the search box, the assistant and the MCP endpoint all fail to see them (ACC-*, SRCH-05, OPS-02).
7. Ask the assistant a question it can answer (with citations) and one it cannot ("I don't know" plus suggested pages) (AIR-*).
8. In Cursor or Claude Code, click "Add to Cursor", ask a version-specific question, and watch the MCP tool call return the right page (AGT-03, 08).
9. Run the link checker and schema validator; see a clear error with file and line (QLT-01, 02).
10. Unplug the network: the offline bundle still answers (AGT-11).

## 4. Scope, step by step

### Step 1 — Preview (target: about 16 weeks with 5 people; ≈ 57 engineer-weeks)

Goal: a fast, good-looking static docs site that a team can try on a real repo. Used to dogfood (our own docs run on it from day one) and to recruit design partners.

**Content and components**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CORE-01 | Markdown + MDX pages with front matter | 6 | M | All tools; table stakes |
| CORE-02 | Built-in component set: callouts, tabs, steps, cards, accordions, columns, badges, file tree, param fields, tooltips | 9 | L | Mintlify parity; O6, O8 |
| CORE-05 | Code blocks: Shiki highlighting, line highlight/diff/focus, titles, copy button | 5 | S | Docusaurus#9122 (18 👍) |
| CORE-15 | Breadcrumbs, prev/next, on-this-page TOC with fine control | 5 | S | Docusaurus#6201 (23 👍), #6953 |

**Navigation, structure and site shape**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| NAV-01 | Filesystem-driven navigation: folders are nav; per-folder meta for order/labels/icons; no central sidebar file | 11 | M | Starlight#972 (38 ^); Docusaurus#5689 (20); VitePress#1297 (17); O10 |
| NAV-08 | Correct sitemap, robots, canonical, hreflang, Open Graph by default | 5 | S | Nextra#4274 |

**Design, theming and customization**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| THEME-01 | Design tokens (CSS variables) for color, type, radius, spacing, motion; light and dark; print stylesheet | 10 | M | Docusaurus#2961 (163 👍); O8 |
| THEME-02 | Tailwind-native: Tailwind utilities in MDX/components; theme extends via tokens | 11 | M | Docusaurus#2961 (163 👍) |
| THEME-03 | Beautiful default with 2-3 distinct presets that do not look 'generic' | 10 | L | Fumadocs 'generic'; Agenta; Starlight redesign (27 ^) |
| THEME-05 | Brand basics: fonts, light/dark logo, favicon, colors, custom CSS/JS | 5 | S | Table stakes |

**Speed and build performance**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| PERF-01 | Incremental, cache-aware builds: change one page, rebuild one page | 11 | XL | Docusaurus#4765 (41 👍), #10556 (57); Zensical 4-5x |
| PERF-04 | Static HTML with islands: content pages ship near-zero framework JS | 8 | L | 'sites are loading way too slow'; Vercel agent guide |

**Search**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SRCH-01 | Local-first full-text search out of the box: typo-tolerant, static index, no external service | 8 | M | Pagefind praised; Nextra/VitePress gaps; O22 |
| SRCH-04 | Command palette search (Cmd-K) with keyboard navigation and recents | 4 | S | Table stakes |

**Agent-native docs (agents as readers)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AGT-01 | Clean Markdown for every page at `<url>.md` and via `Accept: text/markdown` | 8 | S | GitBook ships; Docusaurus#10899 (36), VitePress#4590 (12) |
| AGT-02 | llms.txt and llms-full.txt, per version/product/audience (with measurement, see AGT-07) | 6 | S | Docusaurus#10899; HN doubts |

**Onboarding and migration**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| IMP-01 | `docs init`: working, good-looking site in under 5 minutes, with templates | 5 | S | Goal 'easy to use'; r/SaaS |

**Docs quality and trust tooling**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| QLT-01 | Reliable broken link/anchor/image checker in dev, build and CI | 8 | S | Mintlify docs#178; Docusaurus praised for this |

**Deployment, self-hosting and longevity**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| OPS-01 | Static export that runs anywhere (S3, GitHub Pages, Cloudflare, Netlify, Vercel) with recipes | 8 | S | O21 |
| OPS-04 | Documented semver, LTS releases and a stable plugin API | 10 | S | Nextra/VitePress stalls; O30 |

**Export and portability**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| EXP-02 | Plain-files guarantee: content is MDX in Git, with documented eject/export | 10 | S | O30; Retype lock-in criticism |

### Step 2 — Alpha complete (cumulative ≈ 115 engineer-weeks)

Adds the rest of the Alpha features: the quality-of-life pack, the importers that matter most, slots for customization, agent output, and the security baseline. Still no server needed.

**Content and components**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CORE-03 | GitHub-style admonitions (`> [!NOTE]`) | 5 | S | Docusaurus#7471 |
| CORE-04 | Tabs/code groups that sync site-wide (npm/pnpm, language) | 7 | S | VitePress#2954 (14 👍); HN praise |
| CORE-06 | Global code-wrap toggle | 5 | S | Docusaurus#7875 (23 👍) |
| CORE-07 | Mermaid diagrams built in (no plugin) | 7 | S | Starlight#1259 (47 ^) |
| CORE-08 | Click-to-zoom images; light/dark image variants | 6 | S | VitePress#854 (11 👍); dev.to Mintlify review |
| CORE-09 | Heading anchors with copy-link | 4 | S | Starlight#1239 (21 ^) |
| CORE-12 | Icons: built-in set plus any icon set or own SVG | 6 | S | Starlight#2159 (23 ^), #967 (24 ^) |
| CORE-13 | Custom React components from your repo (trusted, build-time only) | 7 | M | Mintlify docs#88 (12 👍) |
| CORE-14 | Git-derived last-updated, contributor avatars, reading time | 7 | S | Docusaurus#6218 (26 👍); VitePress#2212 (12 ^) |

**Navigation, structure and site shape**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| NAV-03 | Sidebar scroll/expand memory, active-item highlight, full mobile menu parity | 6 | S | Starlight#971 (19 ^), #977; VitePress#2257 |
| NAV-05 | Mount under a subpath / beside an existing site, with recipes that keep docs on a separate origin | 8 | M | Starlight#966 (23 ^); Nextra#93 (21 ^); O24 |
| NAV-07 | Redirects as files, with moved-page detection and build-time validation | 8 | S | GitBook paid redirects |

**Design, theming and customization**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| THEME-04 | Component slots and eject: replace navbar, sidebar, footer, TOC, search; shadcn-style copy-in | 10 | M | Starlight#963 (24 ^), #967 (24 ^) |
| THEME-08 | Accessibility baseline: WCAG 2.2 AA defaults, keyboard, focus, reduced motion | 4 | M | Inference (C) |

**Speed and build performance**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| PERF-02 | 10,000+ pages inside a CI-safe memory budget with streaming output | 11 | M | Docusaurus CI OOM at ~14k files; Hugo benchmark |
| PERF-03 | Instant dev server: hot reload in under 200 ms | 7 | S | Zensical rebuild claims; O20 |
| PERF-05 | Image optimization: responsive, AVIF/WebP, lazy, no layout shift | 4 | S | Inference |
| PERF-07 | Public benchmark suite vs Docusaurus, Starlight, Fumadocs, Zensical, run in CI | 6 | S | Trust; O20 |

**Search**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SRCH-03 | Exclude pages from search; index generated/dynamic routes | 5 | S | Nextra#1347 (12 ^); VitePress#2939 (9 👍) |

**Agent-native docs (agents as readers)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AGT-05 | Generators for skill.md, AGENTS.md and `.well-known/agent-skills` for the product being documented | 7 | S | HN skill.md threads; Vercel guide |
| AGT-06 | Copy page as Markdown; 'Open in Claude / ChatGPT / Cursor' buttons | 5 | S | Docusaurus#11333 (14 👍) |
| AGT-09 | Docs CLI for agents: `docs search/read` that works offline without MCP | 6 | S | HN 'ripgrep across a corpus' |
| AGT-10 | Agent-friendly docs repo: AGENTS.md for contributors, schemas so coding agents write valid pages | 8 | S | Inference (C); fits AGT-05 |

**Authoring and collaboration (Studio)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| STU-10 | Page-type templates (tutorial, how-to, reference, explanation) and starters | 6 | S | O18 |

**Onboarding and migration**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| IMP-02 | Mintlify importer (docs.json/mint.json, components, snippets, OpenAPI) | 12 | L | O6; holocron 826 ★; unmint |
| IMP-04 | MkDocs / Material for MkDocs importer, ready before the 2027-05-05 end of life | 12 | M | O7 |
| IMP-06 | Import report: what converted, what needs a human, with codemods | 9 | S | O6 |
| IMP-08 | Redirect generation from old URLs during import | 8 | S | Switching stories |

**Docs quality and trust tooling**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| QLT-02 | Front-matter and schema validation with file/line errors and fix hints | 8 | S | Inference |

**Analytics and feedback**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ANL-02 | Integrations: GA4, Plausible, PostHog, Segment and others | 3 | S | Table stakes |

**Deployment, self-hosting and longevity**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| OPS-03 | CI templates: build, check, preview, deploy (GitHub Actions, GitLab CI) | 6 | S | Inference |
| OPS-07 | Minimal dependency surface; SBOM; reproducible builds | 5 | S | Docusaurus#12750; Nextra#5003 |
| OPS-09 | Opt-in, transparent telemetry only | 3 | S | Trust |

**Security by default**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SEC-01 | Never evaluate untrusted MDX on a server; component allowlist for web-authored content; sandboxed builds | 10 | M | Mintlify CVE-2025-67842..46; eva.ac; O23 |
| SEC-02 | Strict CSP, sanitized SVG/HTML, no inline scripts by default | 8 | S | Mintlify XSS |
| SEC-04 | Public threat model, security.txt, disclosure policy; third-party audit before Cloud GA | 8 | S | HN GitBook breach; O23 |

**Extensibility**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ECO-01 | Small, stable plugin API: build hooks, remark/rehype, components, routes, adapters | 7 | M | Developer-friendly goal; framework treadmill pain |

### Step 3 — Beta = MVP complete (cumulative ≈ 198 engineer-weeks)

Adds everything that needs the optional Server: versioning, private docs, the assistant, the MCP endpoint, filters, OpenAPI, and the GitBook importer.

**Search**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SRCH-02 | Filters and facets: version, product, tags, audience | 9 | M | VitePress#3254 (20 👍); Mintlify filters Enterprise-only |
| SRCH-05 | Server-mode search that enforces access rules (private pages never leak via the index) | 11 | M | O4; Mintlify/GitBook gate |

**Versioning and variants**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| VER-01 | Single-source versioning: one tree, per-version overlays, since/until/deprecated markers | 12 | XL | VitePress#109 (37 👍); Nextra#20 (42 👍); O9 |
| VER-02 | Version switcher, 'newer version' and 'differs in vX' banners, archived versions | 9 | M | O9; HN versioning debate |
| VER-04 | Version-aware search, assistant, MCP and llms.txt | 11 | M | Context7#45 (15 👍) |

**API and code reference**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| API-01 | OpenAPI 3.0/3.1 reference built on a mature MIT renderer (Scalar-class): local files or URLs, multiple specs, multi-file $ref, themed to match | 11 | L | Nextra#1380 (28 👍); Mintlify#617 (10 👍); O19 |

**Access control and private docs**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ACC-01 | Private docs with password or magic-link gate, enforced on the server | 12 | M | Nextra#444 (26 ^); Starlight#1348 (14 ^); O4 |
| ACC-02 | OIDC login (Google, Okta, Entra ID, GitHub, generic) | 12 | M | Mintlify/GitBook/ReadMe tier gates; O4 |
| ACC-05 | Audiences and roles per page/section/folder (public, customer, partner, staff) | 11 | M | O4; ReadMe thread (login-gated docs) |
| ACC-06 | Access rules propagate to search, assistant, MCP, llms.txt and per-page .md | 11 | M | Context7#34 (17); O4, O12 |

**Reader-facing AI assistant**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AIR-01 | Ask-AI assistant: streaming, deep-link citations, scoped to page/section/version | 9 | M | G2/Reddit; HN 'cited sources' |
| AIR-02 | Bring your own model: OpenAI, Anthropic, Google, OpenAI-compatible, local (Ollama/vLLM) | 11 | M | O3; Doccupine; r/webdev 'AI-gatekeeping' |
| AIR-03 | No credit meter: spend caps, rate limits, bot/abuse protection | 9 | M | Mintlify 25 credits = $0.25/answer; O3 |
| AIR-04 | Abstention: answers must cite sources, else 'I don't know' plus suggested pages | 10 | M | r/webdev; O16 |
| AIR-06 | Privacy defaults: no conversation storage unless enabled; redaction when on | 5 | S | Inference (C) |

**Agent-native docs (agents as readers)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AGT-03 | Docs MCP server: local stdio (reads repo/build) plus remote HTTP; tools list, read, search, grep; version and product parameters | 11 | L | Context7#59 (81), #45 (15); O12 |
| AGT-04 | Retrieval core: file tree + keyword/BM25 + grep first, embeddings optional; one core for site search, assistant and MCP | 10 | L | HN 411 pts; O13 |
| AGT-08 | 'Add to Cursor / VS Code / Claude' one-click MCP install buttons | 6 | S | Inference from MCP demand |
| AGT-11 | Offline/air-gapped bundle: docs, index and MCP server in one artifact | 10 | M | Context7#320 (30) |

**Onboarding and migration**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| IMP-05 | GitBook importer (Git Sync repos and exports) | 12 | M | r/KnowledgeBaseSoftware; HN GitBook leavers |

**Deployment, self-hosting and longevity**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| OPS-02 | Official Docker image; single-container Server mode (SQLite default, Postgres optional) | 11 | M | Context7#214 (12 👍); O21 |
| OPS-10 | Server-mode runtime foundation: config, sessions, storage adapter (SQLite/Postgres), job runner, health checks | 8 | L | Needed by ACC, AIR, ANL, MCP remote (found missing in capacity check) |

## 5. What is deliberately **not** in the MVP

| Not in MVP | Why | Interim answer for users | Lands in |
|---|---|---|---|
| Visual editor (Studio) | XL effort; fidelity depends on a stable content format | Edit in any editor or GitHub's web editor; `docs init` templates; suggest-edit arrives in 1.0 | 1.0 |
| Docusaurus, ReadMe, Nextra, Fumadocs, VitePress, Starlight importers | Segment 1–2 pain (price, deadline) comes first | Docusaurus content is already MDX; sidebar mapping docs published | 1.0 |
| PDF export | Needs print-quality engine | Print stylesheet (ships in Alpha) | 1.0 |
| First-party analytics, feedback widget | Needs stable Server mode first | GA4/Plausible/PostHog integrations (ANL-02) | 1.0 |
| Interactive "try it" API playground, SDK code samples | Reference first; playground second | Link to the renderer's hosted try-it or your tool of choice | 1.0 |
| i18n and AI translation | Large; fewer first adopters | Folder-per-locale content works; routing/hreflang basics arrive in 1.0 | 1.0 / 1.x |
| JWT handoff, SAML/SCIM, audit log | Needs OIDC and Server mode proven | OIDC and passwords cover most teams | 1.0 |
| AI authoring (drift detector, update PR bot, provenance) | Developers distrust AI writing; earn trust with reading first | Link/schema checks and AGENTS.md help *your* coding agent update docs | 1.0 / 1.x |
| Cloud (hosted) | A product of its own; needs the MVP to be stable | Self-host, or any static host | 1.0 |
| Real-time collaboration | XL, weak differentiator | Git branches and PRs | 2.0 |

## 6. Scope levers: what to cut first if the schedule slips

Ordered from "cut first" to "never cut". Weeks are from the planning estimate.

| Order | Cut | Saves | What we lose |
|---|---|---:|---|
| 1 | AGT-11 offline bundle (stdio MCP still works offline against the repo) | 3 | A convenient packaged artifact; keeps the capability |
| 2 | IMP-05 GitBook importer (docs can be exported to Markdown manually) | 3 | One of three importer headlines |
| 3 | VER-02 banners and archived versions (keep the switcher) | 2 | Polish, not capability |
| 4 | All AIR-* (reader assistant) except AIR-06 privacy defaults; MCP and `.md` remain | 12 | A Mintlify-parity headline feature; moves to 1.0 |
| 5 | API-01 native reference → documented recipe that embeds a standalone OSS renderer | 6 | Theme integration and navigation sync |
| **Never cut** | PERF-01/02/04, VER-01, ACC-01/05/06, SRCH-05, AGT-01/02/03/04, IMP-02/04, SEC-01/02/04, EXP-02, OPS-01/04 | | These are the reasons to switch. Cutting any breaks a promise. |

Cutting 1–5 gives a **lean MVP of about 172 engineer-weeks** (−26).

## 7. Exit criteria

**Preview is done when:**
* Our own docs are built with it and deployed (dogfood).
* The benchmark harness exists and runs in CI against Docusaurus, Starlight and Fumadocs at 1k and 10k pages.
* Phase 0 gates (see [09-roadmap.md](09-roadmap.md)) are passed.
* At least 5 design partners have agreed to try Alpha.

**Alpha is done when:**
* The Mintlify and MkDocs importers pass on 10 real public repos with a documented conversion rate.
* Performance targets are met on the reference machines and enforced as tests.
* Accessibility audit with no critical failures; security checklist (SEC-01/02/04) complete; threat model published.
* A plugin API and semver/LTS policy are published (OPS-04).

**Beta (MVP) is done when:**
* The ten-minute demo runs end to end on a clean machine from the documentation alone.
* Hypotheses H1–H6 have data from design partners.
* An external security review of Server mode has no unresolved high findings.
* Upgrade path from Alpha is documented with codemods or a migration guide.

## 8. Design-partner program

Recruit **5–10 teams** before Alpha, from segments 1–4 in [02-target-users.md](02-target-users.md): at least 3 on Mintlify/GitBook, 2 on MkDocs/Material, 2 needing gated docs, 1 open-source project. Offer: free Cloud when it exists, direct maintainer access, and their roadmap requests prioritised. Ask: a real migration, weekly feedback, permission to cite results.
