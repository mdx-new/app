# 04 — Complete feature list, scored from the research

**179 features** across 22 areas. **169** are in the open-source core (self-hostable, free), **5** are paid Cloud operations and **5** are paid Enterprise assurances. Machine-readable copy: [`data/features.csv`](data/features.csv) (sortable, with every score).

How the list was built: every feature comes from the research ([`../research/`](../research/README.md)): the 30 opportunities, the 30 most-requested features with vote counts, the 45 quality-of-life items, the AI-agent findings, and the switching/pricing evidence. Nothing here was added because a competitor has it unless users also asked for it; a few "Explore" items are my inference and are labelled that way.

---

## 1. How features were prioritised

Each feature gets four **value** scores (0–3 each, so Value is 0–12) and one **effort** score.

| Column | Question it answers | 3 means | 0 means |
|---|---|---|---|
| **D — Demand** | How loudly do users ask for it? | Evidence grade A: 25+ reactions on a GitHub item, or three or more independent first-person sources | No user asked for it (strategic only) |
| **S — Switching/paywall** | Does its absence (or its price) make people leave or refuse to buy? | Cited repeatedly as a reason to switch or a paywalled basic | Never cited |
| **G — Gap** | How poorly do incumbents serve it today? | No one ships it free/open-source | Everyone has it (table stakes) |
| **F — Fit** | How much does it advance the seven promises (fast, beautiful, feature-rich, developer-friendly, agent-native, self-hostable, easy)? | Central to two or more promises | Unrelated |
| **Eff — Effort** | How much work for a small team, assuming we reuse mature open-source libraries? | XL = about 12 engineer-weeks | S = about 1 engineer-week |

* **Value** = D + S + G + F (0–12). **Score** = Value ÷ effort bucket (S=1, M=2, L=3, XL=4); a high score marks a cheap win.
* **Effort mid-points** used for planning: S = 1, M = 3, L = 6, XL = 12 engineer-weeks, including tests and docs. These are my estimates, not sourced; the first re-estimate happens at the end of Phase 0.
* **✓ = credibility floor.** Features users expect to exist (Markdown, search, dark mode, a link checker). They score low on Gap but a product without them is not taken seriously, so they ship early regardless of score.
* **Phase** is decided by Value, dependencies, and team capacity, not by score alone:
  * **Alpha**: the fast, beautiful docs-as-code core plus importers (static output, no server).
  * **Beta**: Server mode: versioning, private docs, AI assistant, MCP, OpenAPI. **Alpha + Beta = the MVP.**
  * **1.0**: the editor (Studio), Cloud, analytics, the rest of the migration and quality tooling. "Stable and complete".
  * **1.x**: depth after 1.0. **2.0** and **Explore**: ambitious or weakly evidenced.
* **Plan**: *Free* = in the MIT-licensed core, self-hostable. *Cloud* / *Ent* = paid, and only because it is operations or assurance (hosting, compliance, support), never a feature fence. See [08-free-vs-paid.md](08-free-vs-paid.md).

## 2. Totals

| Phase | Features | Engineer-weeks (planning estimate) |
|---|---:|---:|
| Alpha | 58 | 115 |
| Beta | 22 | 83 |
| **MVP (Alpha + Beta)** | **80** | **198** |
| 1.0 | 60 | 198 |
| 1.x | 30 | 112 |
| 2.0 | 3 | 24 |
| Explore | 6 | 33 |
| **All** | **179** | **565** |

The complete list is about **565 engineer-weeks**, roughly 3 years of work for a five-person team (at 70% effective capacity). That is why phasing matters; see [09-roadmap.md](09-roadmap.md) for calendar projections by team size.

## 3. Check: the 30 most-requested features from the research

Taken from [`../research/03-feature-demand-and-quality-of-life.md`](../research/03-feature-demand-and-quality-of-life.md) Part 1. **27 of the 30 ship in the MVP; the other 3 are in 1.0.**

| Rank | Requested feature (votes) | Feature ID | Phase |
|---:|---|---|---|
| 1 | Tailwind-based theme (163 👍) | THEME-02 | Alpha |
| 2 | Self-hostable docs-to-agent server (81) | AGT-03 | Beta |
| 3 | PDF download (79 👍) | EXP-01 | **1.0** |
| 4 | Faster, lighter builds (57 / 41) | PERF-01, PERF-02 | Alpha |
| 5 | Mermaid built in (47 ^) | CORE-07 | Alpha |
| 6 | Versioned docs (42 / 37 👍) | VER-01 | Beta |
| 7 | Rename auto-generated sidebar folders (38 ^) | NAV-01 | Alpha |
| 8 | llms.txt generation (36 / 12 👍) | AGT-02 | Alpha |
| 9 | Interactive OpenAPI docs (28 / 10 👍) | API-01 | Beta |
| 10 | Authentication / private pages (26 / 14 ^) | ACC-01, ACC-02, ACC-05, ACC-06 | Beta |
| 11 | Contributors per page (26 / 12) | CORE-14 | Alpha |
| 12 | Configurable navbar and icons (24 / 24 / 23 ^) | THEME-04, CORE-12 | Alpha |
| 13 | Serve under a custom subpath (23 / 21 ^) | NAV-05 | Alpha |
| 14 | Global code-wrap toggle (23 👍) | CORE-06 | Alpha |
| 15 | Table-of-contents control (23 👍) | CORE-15 | Alpha |
| 16 | Control over auto-generated sidebar (20 / 17 👍) | NAV-01 | Alpha |
| 17 | Searchable tags (20 👍) | SRCH-02 | Beta |
| 18 | Heading anchor links (21 ^) | CORE-09 | Alpha |
| 19 | Versioning for agents (15 👍) | VER-04 | Beta |
| 20 | Private documents for agents (15–17) | ACC-06 | Beta |
| 21 | Offline / air-gapped docs (20–30) | AGT-11 | Beta |
| 22 | Synced tab selection (14 👍) | CORE-04 | Alpha |
| 23 | Copy page for people and LLMs (14 👍) | AGT-06 | Alpha |
| 24 | Multi-instance / multi-product docs (14 ^) | NAV-04 | **1.0** |
| 25 | Shiki highlighting (18 👍) | CORE-05 | Alpha |
| 26 | Custom React components (12 👍) | CORE-13 | Alpha |
| 27 | Official Docker image (12 👍) | OPS-02 | Beta |
| 28 | Click-to-zoom images (11 👍) | CORE-08 | Alpha |
| 29 | Social cards (10 👍) | NAV-09 | **1.0** |
| 30 | Search quality: exclude pages, dynamic routes (12 ^ / 9) | SRCH-03 | Alpha |

**Why PDF (rank 3) waits for 1.0:** it is highly requested, but it needs a print-quality layout engine and a headless-browser dependency, which would work against "tiny, fast, easy to self-host" in the MVP. A print stylesheet ships in Alpha as a stop-gap (part of THEME-01); full per-section PDF is EXP-01.

## 4. The features that did **not** make the MVP despite high value, and why

| Feature | Value | Why it waits |
|---|:-:|---|
| STU-01 Visual editor | 12 | Highest value but XL effort, and its fidelity depends on a stable content format and component set that Alpha and Beta create. Shipping an editor that corrupts MDX would destroy trust faster than not shipping one. Until 1.0 we integrate with Git web editors and offer suggest-edit. |
| STU-02 / STU-06 / STU-08 | 10 | Depend on the editor and on Cloud/GitHub-app plumbing. Previews for every PR ship as CI recipes in Alpha (OPS-03); one-click comes with Cloud. |
| IMP-03 Docusaurus importer | 10 | Docusaurus users are not paying anyone; the Mintlify, GitBook and MkDocs importers address people with a price or deadline pain first. |
| EXP-01 PDF export | 10 | See above. |
| API-02 "Try it" playground, ACC-03 JWT handoff, ANL-01 analytics, AIR-05 gap report | 9 | Need Server mode to be stable first; they are the first things built on it after Beta. |

---

## 5. The full list

Legend: **D S G F** = demand, switching, gap, fit (0–3). **Eff** = S/M/L/XL. **✓** = credibility floor. Evidence strings give the source in the research; **O#** refers to the opportunity number in [`../research/05-top-30-opportunities.md`](../research/05-top-30-opportunities.md); issue references are `Project#number` (vote counts as of 2026-12-05).

### Content and components

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| CORE-01 | Markdown + MDX pages with front matter ✓ | All tools; table stakes | 3 | 0 | 0 | 3 | M | 6 | 3.0 | Alpha | Free |
| CORE-02 | Built-in component set: callouts, tabs, steps, cards, accordions, columns, badges, file tree, param fields, tooltips ✓ | Mintlify parity; O6, O8 | 3 | 2 | 1 | 3 | L | 9 | 3.0 | Alpha | Free |
| CORE-03 | GitHub-style admonitions (`> [!NOTE]`) | Docusaurus#7471 | 2 | 0 | 1 | 2 | S | 5 | 5.0 | Alpha | Free |
| CORE-04 | Tabs/code groups that sync site-wide (npm/pnpm, language) | VitePress#2954 (14 👍); HN praise | 2 | 1 | 2 | 2 | S | 7 | 7.0 | Alpha | Free |
| CORE-05 | Code blocks: Shiki highlighting, line highlight/diff/focus, titles, copy button ✓ | Docusaurus#9122 (18 👍) | 2 | 0 | 1 | 2 | S | 5 | 5.0 | Alpha | Free |
| CORE-06 | Global code-wrap toggle | Docusaurus#7875 (23 👍) | 2 | 0 | 2 | 1 | S | 5 | 5.0 | Alpha | Free |
| CORE-07 | Mermaid diagrams built in (no plugin) | Starlight#1259 (47 ^) | 3 | 0 | 2 | 2 | S | 7 | 7.0 | Alpha | Free |
| CORE-08 | Click-to-zoom images; light/dark image variants | VitePress#854 (11 👍); dev.to Mintlify review | 2 | 0 | 2 | 2 | S | 6 | 6.0 | Alpha | Free |
| CORE-09 | Heading anchors with copy-link | Starlight#1239 (21 ^) | 2 | 0 | 1 | 1 | S | 4 | 4.0 | Alpha | Free |
| CORE-10 | Reusable snippets and variables (nested folders, inside code blocks) | Mintlify docs#183; Nextra#2119 | 2 | 1 | 2 | 2 | M | 7 | 3.5 | 1.0 | Free |
| CORE-11 | Include real source files into code blocks by region/line range, verified at build | Fumadocs#2737; VitePress#3349 | 2 | 0 | 2 | 2 | M | 6 | 3.0 | 1.0 | Free |
| CORE-12 | Icons: built-in set plus any icon set or own SVG | Starlight#2159 (23 ^), #967 (24 ^) | 2 | 0 | 2 | 2 | S | 6 | 6.0 | Alpha | Free |
| CORE-13 | Custom React components from your repo (trusted, build-time only) | Mintlify docs#88 (12 👍) | 2 | 1 | 1 | 3 | M | 7 | 3.5 | Alpha | Free |
| CORE-14 | Git-derived last-updated, contributor avatars, reading time | Docusaurus#6218 (26 👍); VitePress#2212 (12 ^) | 3 | 0 | 2 | 2 | S | 7 | 7.0 | Alpha | Free |
| CORE-15 | Breadcrumbs, prev/next, on-this-page TOC with fine control ✓ | Docusaurus#6201 (23 👍), #6953 | 2 | 0 | 1 | 2 | S | 5 | 5.0 | Alpha | Free |
| CORE-16 | Status badges in front matter (new, beta, deprecated) | Fumadocs#2902 | 1 | 0 | 2 | 1 | S | 4 | 4.0 | 1.0 | Free |
| CORE-17 | Hover link previews | VitePress#3263 | 1 | 0 | 2 | 1 | S | 4 | 4.0 | 1.x | Free |
| CORE-18 | Runnable code playground (Sandpack-class) | Nextra live editor | 1 | 0 | 2 | 2 | L | 5 | 1.7 | 1.x | Free |
| CORE-19 | Math (KaTeX), footnotes, glossary terms | Starlight/Nextra extras | 1 | 0 | 1 | 1 | S | 3 | 3.0 | 1.x | Free |

### Navigation, structure and site shape

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| NAV-01 | Filesystem-driven navigation: folders are nav; per-folder meta for order/labels/icons; no central sidebar file | Starlight#972 (38 ^); Docusaurus#5689 (20); VitePress#1297 (17); O10 | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Alpha | Free |
| NAV-02 | Nav groups: tabs, dropdowns, sections; scales past 1,000 pages without becoming unusable | HN GitBook→Docusaurus (nav unusable >100 pages) | 2 | 2 | 2 | 2 | M | 8 | 4.0 | 1.0 | Free |
| NAV-03 | Sidebar scroll/expand memory, active-item highlight, full mobile menu parity | Starlight#971 (19 ^), #977; VitePress#2257 | 2 | 0 | 2 | 2 | S | 6 | 6.0 | Alpha | Free |
| NAV-04 | Multi-product workspace: product switcher, shared snippets, one repo many products | Starlight#956 (14 ^); Nextra#4051; O25 | 2 | 2 | 2 | 2 | L | 8 | 2.7 | 1.0 | Free |
| NAV-05 | Mount under a subpath / beside an existing site, with recipes that keep docs on a separate origin | Starlight#966 (23 ^); Nextra#93 (21 ^); O24 | 3 | 1 | 2 | 2 | M | 8 | 4.0 | Alpha | Free |
| NAV-06 | Blog, changelog and plain-page collections sharing the docs layout | HN Starlight marketing pain; O24 | 2 | 1 | 2 | 2 | M | 7 | 3.5 | 1.0 | Free |
| NAV-07 | Redirects as files, with moved-page detection and build-time validation | GitBook paid redirects | 2 | 2 | 2 | 2 | S | 8 | 8.0 | Alpha | Free |
| NAV-08 | Correct sitemap, robots, canonical, hreflang, Open Graph by default ✓ | Nextra#4274 | 2 | 0 | 1 | 2 | S | 5 | 5.0 | Alpha | Free |
| NAV-09 | Generated social cards (Open Graph images) | Docusaurus#2968 | 1 | 0 | 2 | 1 | S | 4 | 4.0 | 1.0 | Free |

### Design, theming and customization

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| THEME-01 | Design tokens (CSS variables) for color, type, radius, spacing, motion; light and dark; print stylesheet ✓ | Docusaurus#2961 (163 👍); O8 | 3 | 2 | 2 | 3 | M | 10 | 5.0 | Alpha | Free |
| THEME-02 | Tailwind-native: Tailwind utilities in MDX/components; theme extends via tokens | Docusaurus#2961 (163 👍) | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Alpha | Free |
| THEME-03 | Beautiful default with 2-3 distinct presets that do not look 'generic' ✓ | Fumadocs 'generic'; Agenta; Starlight redesign (27 ^) | 3 | 2 | 2 | 3 | L | 10 | 3.3 | Alpha | Free |
| THEME-04 | Component slots and eject: replace navbar, sidebar, footer, TOC, search; shadcn-style copy-in | Starlight#963 (24 ^), #967 (24 ^) | 3 | 1 | 3 | 3 | M | 10 | 5.0 | Alpha | Free |
| THEME-05 | Brand basics: fonts, light/dark logo, favicon, colors, custom CSS/JS ✓ | Table stakes | 2 | 1 | 0 | 2 | S | 5 | 5.0 | Alpha | Free |
| THEME-06 | Layout modes: docs, API 3-pane, wide, no-sidebar, custom | Mintlify/Starlight layouts | 2 | 0 | 1 | 2 | M | 5 | 2.5 | 1.0 | Free |
| THEME-07 | Landing/splash blocks: hero, feature grid, logo wall, CTA | Starlight splash; O24 | 2 | 0 | 2 | 2 | M | 6 | 3.0 | 1.0 | Free |
| THEME-08 | Accessibility baseline: WCAG 2.2 AA defaults, keyboard, focus, reduced motion ✓ | Inference (C) | 1 | 0 | 1 | 2 | M | 4 | 2.0 | Alpha | Free |
| THEME-09 | Community theme and component registry | Ecosystem | 1 | 0 | 2 | 1 | L | 4 | 1.3 | 1.x | Free |

### Speed and build performance

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| PERF-01 | Incremental, cache-aware builds: change one page, rebuild one page | Docusaurus#4765 (41 👍), #10556 (57); Zensical 4-5x | 3 | 2 | 3 | 3 | XL | 11 | 2.8 | Alpha | Free |
| PERF-02 | 10,000+ pages inside a CI-safe memory budget with streaming output | Docusaurus CI OOM at ~14k files; Hugo benchmark | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Alpha | Free |
| PERF-03 | Instant dev server: hot reload in under 200 ms | Zensical rebuild claims; O20 | 2 | 0 | 2 | 3 | S | 7 | 7.0 | Alpha | Free |
| PERF-04 | Static HTML with islands: content pages ship near-zero framework JS | 'sites are loading way too slow'; Vercel agent guide | 2 | 1 | 2 | 3 | L | 8 | 2.7 | Alpha | Free |
| PERF-05 | Image optimization: responsive, AVIF/WebP, lazy, no layout shift | Inference | 1 | 0 | 1 | 2 | S | 4 | 4.0 | Alpha | Free |
| PERF-06 | Prefetch and instant navigation | Inference | 1 | 0 | 1 | 2 | S | 4 | 4.0 | 1.0 | Free |
| PERF-07 | Public benchmark suite vs Docusaurus, Starlight, Fumadocs, Zensical, run in CI | Trust; O20 | 1 | 0 | 3 | 2 | S | 6 | 6.0 | Alpha | Free |

### Search

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| SRCH-01 | Local-first full-text search out of the box: typo-tolerant, static index, no external service ✓ | Pagefind praised; Nextra/VitePress gaps; O22 | 3 | 1 | 1 | 3 | M | 8 | 4.0 | Alpha | Free |
| SRCH-02 | Filters and facets: version, product, tags, audience | VitePress#3254 (20 👍); Mintlify filters Enterprise-only | 3 | 2 | 2 | 2 | M | 9 | 4.5 | Beta | Free |
| SRCH-03 | Exclude pages from search; index generated/dynamic routes | Nextra#1347 (12 ^); VitePress#2939 (9 👍) | 2 | 0 | 2 | 1 | S | 5 | 5.0 | Alpha | Free |
| SRCH-04 | Command palette search (Cmd-K) with keyboard navigation and recents ✓ | Table stakes | 2 | 0 | 0 | 2 | S | 4 | 4.0 | Alpha | Free |
| SRCH-05 | Server-mode search that enforces access rules (private pages never leak via the index) | O4; Mintlify/GitBook gate | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Beta | Free |
| SRCH-06 | Optional embeddings / hybrid ranking with your own embedding model | O13; HN 'don't overindex' | 2 | 0 | 2 | 2 | L | 6 | 2.0 | 1.0 | Free |
| SRCH-07 | Adapters for Algolia, Meilisearch, Typesense | Docusaurus ecosystem | 1 | 0 | 0 | 1 | M | 2 | 1.0 | 1.x | Free |
| SRCH-08 | Zero-result search log and report | O26; G2 'Unanswered Questions' praise | 2 | 1 | 3 | 2 | S | 8 | 8.0 | 1.0 | Free |

### Versioning and variants

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| VER-01 | Single-source versioning: one tree, per-version overlays, since/until/deprecated markers | VitePress#109 (37 👍); Nextra#20 (42 👍); O9 | 3 | 3 | 3 | 3 | XL | 12 | 3.0 | Beta | Free |
| VER-02 | Version switcher, 'newer version' and 'differs in vX' banners, archived versions | O9; HN versioning debate | 3 | 2 | 2 | 2 | M | 9 | 4.5 | Beta | Free |
| VER-03 | Optional snapshot versioning (frozen copies) for teams that prefer it | HN Redis author: backward-compatible products prefer since-notes | 2 | 1 | 1 | 1 | M | 5 | 2.5 | 1.0 | Free |
| VER-04 | Version-aware search, assistant, MCP and llms.txt | Context7#45 (15 👍) | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Beta | Free |
| VER-05 | Cross-version redirects and rename tracking | Inference | 1 | 1 | 2 | 1 | M | 5 | 2.5 | 1.x | Free |
| VER-06 | Persistent reader preferences for code variants (language, package manager, OS) | HN comment praising site-wide code settings | 2 | 1 | 2 | 2 | M | 7 | 3.5 | 1.0 | Free |

### API and code reference

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| API-01 | OpenAPI 3.0/3.1 reference built on a mature MIT renderer (Scalar-class): local files or URLs, multiple specs, multi-file $ref, themed to match | Nextra#1380 (28 👍); Mintlify#617 (10 👍); O19 | 3 | 3 | 2 | 3 | L | 11 | 3.7 | Beta | Free |
| API-02 | Interactive 'try it' playground: auth, server picker, optional CORS proxy | ReadMe value; r/indiehackers; O19 | 3 | 2 | 2 | 2 | L | 9 | 3.0 | 1.0 | Free |
| API-03 | Auto-generated multi-language request samples | ReadMe/Mintlify parity | 2 | 1 | 2 | 2 | M | 7 | 3.5 | 1.0 | Free |
| API-04 | Webhooks, callbacks, auth schemes, examples; spec-quality warnings | Inference from API-docs threads | 2 | 0 | 2 | 2 | M | 6 | 3.0 | 1.0 | Free |
| API-05 | 'What changed' changelog between spec versions | Inference (C) | 1 | 0 | 3 | 1 | M | 5 | 2.5 | 1.x | Free |
| API-06 | SDK/code reference: TypeDoc first, then Python and Go | Fumadocs TypeDoc (8); O19 | 2 | 1 | 2 | 2 | L | 7 | 2.3 | 1.x | Free |
| API-07 | AsyncAPI, GraphQL and gRPC reference | Inference | 1 | 0 | 2 | 1 | L | 4 | 1.3 | 2.0 | Free |

### Internationalization

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| I18N-01 | Locale routing, hreflang, per-locale nav and search, language switcher with fallback | HN GitBook 'not SEO friendly'; Docusaurus#4542; O28 | 2 | 2 | 2 | 2 | L | 8 | 2.7 | 1.0 | Free |
| I18N-02 | AI translation delivered as reviewed PRs, glossary-aware, BYO model | O28; Mintlify AI translations (Pro) | 2 | 1 | 2 | 2 | L | 7 | 2.3 | 1.x | Free |
| I18N-03 | Translation drift banners ('N commits behind') and report | O28 (B) | 1 | 0 | 3 | 1 | M | 5 | 2.5 | 1.x | Free |

### Access control and private docs

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| ACC-01 | Private docs with password or magic-link gate, enforced on the server | Nextra#444 (26 ^); Starlight#1348 (14 ^); O4 | 3 | 3 | 3 | 3 | M | 12 | 6.0 | Beta | Free |
| ACC-02 | OIDC login (Google, Okta, Entra ID, GitHub, generic) | Mintlify/GitBook/ReadMe tier gates; O4 | 3 | 3 | 3 | 3 | M | 12 | 6.0 | Beta | Free |
| ACC-03 | JWT handoff: customers sign in through your product and land in gated docs | Mintlify JWT Enterprise-only | 2 | 2 | 3 | 2 | M | 9 | 4.5 | 1.0 | Free |
| ACC-04 | SAML SSO and SCIM provisioning | Enterprise tier on every hosted platform | 2 | 2 | 2 | 2 | L | 8 | 2.7 | 1.0 | Free |
| ACC-05 | Audiences and roles per page/section/folder (public, customer, partner, staff) | O4; ReadMe thread (login-gated docs) | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Beta | Free |
| ACC-06 | Access rules propagate to search, assistant, MCP, llms.txt and per-page .md | Context7#34 (17); O4, O12 | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Beta | Free |
| ACC-07 | Scoped, revocable API tokens for private MCP and agent access | Context7#34 | 2 | 1 | 3 | 3 | M | 9 | 4.5 | 1.0 | Free |
| ACC-08 | Access audit log | Enterprise ask | 1 | 1 | 2 | 1 | M | 5 | 2.5 | 1.0 | Free |
| ACC-09 | IP allowlist / private-network mode | Enterprise ask | 1 | 1 | 1 | 1 | S | 4 | 4.0 | 1.x | Free |

### Reader-facing AI assistant

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| AIR-01 | Ask-AI assistant: streaming, deep-link citations, scoped to page/section/version | G2/Reddit; HN 'cited sources' | 3 | 2 | 1 | 3 | M | 9 | 4.5 | Beta | Free |
| AIR-02 | Bring your own model: OpenAI, Anthropic, Google, OpenAI-compatible, local (Ollama/vLLM) | O3; Doccupine; r/webdev 'AI-gatekeeping' | 2 | 3 | 3 | 3 | M | 11 | 5.5 | Beta | Free |
| AIR-03 | No credit meter: spend caps, rate limits, bot/abuse protection | Mintlify 25 credits = $0.25/answer; O3 | 2 | 2 | 3 | 2 | M | 9 | 4.5 | Beta | Free |
| AIR-04 | Abstention: answers must cite sources, else 'I don't know' plus suggested pages | r/webdev; O16 | 2 | 2 | 3 | 3 | M | 10 | 5.0 | Beta | Free |
| AIR-05 | Unanswered-questions backlog and weekly gap report | GitBook AI insights (Ultimate); G2; O16 | 2 | 2 | 3 | 2 | M | 9 | 4.5 | 1.0 | Free |
| AIR-06 | Privacy defaults: no conversation storage unless enabled; redaction when on | Inference (C) | 1 | 0 | 2 | 2 | S | 5 | 5.0 | Beta | Free |
| AIR-07 | Answer feedback (thumbs) feeding analytics | Inference | 1 | 0 | 1 | 1 | S | 3 | 3.0 | 1.0 | Free |
| AIR-08 | Evaluation harness: question set generated from your docs, regression score per release | O16 (B) | 1 | 0 | 3 | 2 | L | 6 | 2.0 | 1.x | Free |
| AIR-09 | 'Ask about this page' and suggested questions | r/webdev | 1 | 0 | 1 | 1 | S | 3 | 3.0 | 1.0 | Free |
| AIR-10 | Hand-off to humans (email, Slack, Zendesk webhook) | Inference | 1 | 0 | 1 | 1 | M | 3 | 1.5 | 1.x | Free |

### Agent-native docs (agents as readers)

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| AGT-01 | Clean Markdown for every page at `<url>.md` and via `Accept: text/markdown` | GitBook ships; Docusaurus#10899 (36), VitePress#4590 (12) | 3 | 1 | 1 | 3 | S | 8 | 8.0 | Alpha | Free |
| AGT-02 | llms.txt and llms-full.txt, per version/product/audience (with measurement, see AGT-07) | Docusaurus#10899; HN doubts | 3 | 0 | 1 | 2 | S | 6 | 6.0 | Alpha | Free |
| AGT-03 | Docs MCP server: local stdio (reads repo/build) plus remote HTTP; tools list, read, search, grep; version and product parameters | Context7#59 (81), #45 (15); O12 | 3 | 2 | 3 | 3 | L | 11 | 3.7 | Beta | Free |
| AGT-04 | Retrieval core: file tree + keyword/BM25 + grep first, embeddings optional; one core for site search, assistant and MCP | HN 411 pts; O13 | 3 | 1 | 3 | 3 | L | 10 | 3.3 | Beta | Free |
| AGT-05 | Generators for skill.md, AGENTS.md and `.well-known/agent-skills` for the product being documented | HN skill.md threads; Vercel guide | 2 | 0 | 2 | 3 | S | 7 | 7.0 | Alpha | Free |
| AGT-06 | Copy page as Markdown; 'Open in Claude / ChatGPT / Cursor' buttons | Docusaurus#11333 (14 👍) | 2 | 0 | 1 | 2 | S | 5 | 5.0 | Alpha | Free |
| AGT-07 | Agent-traffic analytics: which agents fetch what, .md vs HTML, MCP tool calls | Mintlify Pro agent analytics; O11 | 2 | 1 | 3 | 2 | M | 8 | 4.0 | 1.0 | Free |
| AGT-08 | 'Add to Cursor / VS Code / Claude' one-click MCP install buttons | Inference from MCP demand | 2 | 0 | 2 | 2 | S | 6 | 6.0 | Beta | Free |
| AGT-09 | Docs CLI for agents: `docs search/read` that works offline without MCP | HN 'ripgrep across a corpus' | 2 | 0 | 2 | 2 | S | 6 | 6.0 | Alpha | Free |
| AGT-10 | Agent-friendly docs repo: AGENTS.md for contributors, schemas so coding agents write valid pages | Inference (C); fits AGT-05 | 2 | 0 | 3 | 3 | S | 8 | 8.0 | Alpha | Free |
| AGT-11 | Offline/air-gapped bundle: docs, index and MCP server in one artifact | Context7#320 (30) | 3 | 1 | 3 | 3 | M | 10 | 5.0 | Beta | Free |
| AGT-12 | Prompt-injection-safe mode: strip hidden instructions, label provenance, sanitize tool output | Context7#240 (4) | 1 | 0 | 3 | 2 | M | 6 | 3.0 | 1.0 | Free |
| AGT-13 | Structured JSON export of pages, sections and link graph for custom RAG | Inference | 1 | 0 | 2 | 2 | S | 5 | 5.0 | 1.0 | Free |

### Authoring and collaboration (Studio)

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| STU-01 | Block-based visual editor that writes clean, diff-friendly MDX (restricted vocabulary, round-trip tested) | O5; r/SaaS; HN; Fumadocs 'misses a visual editor' | 3 | 3 | 3 | 3 | XL | 12 | 3.0 | 1.0 | Free |
| STU-02 | Git-native workflow: branch, commit, open PR from Studio (GitHub and GitLab first) | O5; r/technicalwriting | 3 | 2 | 2 | 3 | L | 10 | 3.3 | 1.0 | Free |
| STU-03 | Local mode: Studio runs against a folder on your machine, offline | O5; dev-friendly | 2 | 1 | 3 | 3 | M | 9 | 4.5 | 1.0 | Free |
| STU-04 | Drag-and-drop nav editor that writes the meta files | NAV-01 | 2 | 1 | 3 | 2 | M | 8 | 4.0 | 1.0 | Free |
| STU-05 | Media library that reuses repo images; relative paths just work; alt-text prompts | r/SaaS; Mintlify docs#175 | 2 | 1 | 2 | 2 | M | 7 | 3.5 | 1.0 | Free |
| STU-06 | Editor roles, unlimited editors, no seat meter | Pricing threads; O1 | 3 | 3 | 2 | 2 | M | 10 | 5.0 | 1.0 | Free |
| STU-07 | Comments, suggestions, change requests and review states, stored in Git | GitBook strength; r/technicalwriting | 2 | 2 | 2 | 2 | L | 8 | 2.7 | 1.x | Free |
| STU-08 | Preview deployments for every PR on every plan (self-host recipe in MVP; one-click on Cloud) | Mintlify Pro-only; ReadMe 'no staging' | 3 | 3 | 2 | 2 | M | 10 | 5.0 | 1.0 | Free |
| STU-09 | Reader 'suggest an edit' without a Git account (bot opens the PR) | Docusaurus#13023; Mintlify#99 | 2 | 1 | 3 | 2 | M | 8 | 4.0 | 1.0 | Free |
| STU-10 | Page-type templates (tutorial, how-to, reference, explanation) and starters | O18 | 2 | 0 | 2 | 2 | S | 6 | 6.0 | Alpha | Free |
| STU-11 | Instant rollback (Git revert + redeploy) | Mintlify Enterprise-only | 2 | 2 | 2 | 2 | S | 8 | 8.0 | 1.0 | Free |
| STU-12 | Drafts and scheduled publishing | Inference | 1 | 0 | 1 | 1 | M | 3 | 1.5 | 1.x | Free |
| STU-13 | Real-time collaborative editing | GitBook strength | 2 | 1 | 1 | 1 | XL | 5 | 1.2 | 2.0 | Free |

### Onboarding and migration

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| IMP-01 | `docs init`: working, good-looking site in under 5 minutes, with templates ✓ | Goal 'easy to use'; r/SaaS | 2 | 0 | 0 | 3 | S | 5 | 5.0 | Alpha | Free |
| IMP-02 | Mintlify importer (docs.json/mint.json, components, snippets, OpenAPI) | O6; holocron 826 ★; unmint | 3 | 3 | 3 | 3 | L | 12 | 4.0 | Alpha | Free |
| IMP-03 | Docusaurus importer (sidebars, versions, admonitions, MDX) | Switching table | 3 | 2 | 2 | 3 | M | 10 | 5.0 | 1.0 | Free |
| IMP-04 | MkDocs / Material for MkDocs importer, ready before the 2027-05-05 end of life | O7 | 3 | 3 | 3 | 3 | M | 12 | 6.0 | Alpha | Free |
| IMP-05 | GitBook importer (Git Sync repos and exports) | r/KnowledgeBaseSoftware; HN GitBook leavers | 3 | 3 | 3 | 3 | M | 12 | 6.0 | Beta | Free |
| IMP-06 | Import report: what converted, what needs a human, with codemods | O6 | 2 | 2 | 3 | 2 | S | 9 | 9.0 | Alpha | Free |
| IMP-07 | Compatible component names for the Mintlify public-docs subset (legal-safe, clean-room) | O6 risk note | 2 | 2 | 2 | 2 | M | 8 | 4.0 | 1.0 | Free |
| IMP-08 | Redirect generation from old URLs during import | Switching stories | 2 | 2 | 2 | 2 | S | 8 | 8.0 | Alpha | Free |
| IMP-09 | ReadMe, Nextra, Fumadocs, VitePress and Starlight importers | Switching table | 2 | 2 | 2 | 2 | L | 8 | 2.7 | 1.0 | Free |

### Docs quality and trust tooling

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| QLT-01 | Reliable broken link/anchor/image checker in dev, build and CI ✓ | Mintlify docs#178; Docusaurus praised for this | 3 | 1 | 2 | 2 | S | 8 | 8.0 | Alpha | Free |
| QLT-02 | Front-matter and schema validation with file/line errors and fix hints | Inference | 2 | 1 | 2 | 3 | S | 8 | 8.0 | Alpha | Free |
| QLT-03 | Prose lint with Vale-compatible rules | r/technicalwriting advice | 2 | 0 | 2 | 2 | M | 6 | 3.0 | 1.0 | Free |
| QLT-04 | Anti-slop linter: length, redundancy, missing audience, restating code | r/ExperiencedDevs; O18 | 2 | 0 | 3 | 2 | M | 7 | 3.5 | 1.x | Free |
| QLT-05 | OpenAPI-to-prose parity and example validation | r/technicalwriting; O17 | 2 | 0 | 3 | 2 | M | 7 | 3.5 | 1.0 | Free |
| QLT-06 | Run marked code samples in a sandbox and fail the build when they break | O17 (C); r/buildinpublic | 1 | 0 | 3 | 2 | XL | 6 | 1.5 | 1.x | Free |
| QLT-07 | Stale-page detector (age vs code churn) with freshness metadata | O14 | 2 | 0 | 3 | 2 | M | 7 | 3.5 | 1.0 | Free |
| QLT-08 | Accessibility, SEO and performance budgets in CI | Inference | 1 | 0 | 2 | 2 | M | 5 | 2.5 | 1.0 | Free |

### AI authoring and drift (propose, never auto-publish)

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| AUT-01 | Page-to-code mappings in front matter, visible and reviewable | HN technical-writer comment; O14 | 2 | 0 | 3 | 2 | S | 7 | 7.0 | 1.0 | Free |
| AUT-02 | Drift detector (GitHub Action): flags pages possibly stale after a code change | O14; HN Promptless thread | 2 | 0 | 3 | 2 | L | 7 | 2.3 | 1.0 | Free |
| AUT-03 | Docs-update PR bot: BYO model, human-gated, never auto-merges | Mintlify Autopilot $2.50/update; O14 | 2 | 2 | 2 | 2 | L | 8 | 2.7 | 1.x | Free |
| AUT-04 | Provenance metadata (AI-drafted / human-edited / human-verified at commit) with reader badges | r/ExperiencedDevs; O15 (inferred) | 2 | 0 | 3 | 2 | M | 7 | 3.5 | 1.0 | Free |
| AUT-05 | CI rule: AI-drafted text cannot publish without a named reviewer | O15 | 1 | 0 | 3 | 2 | S | 6 | 6.0 | 1.x | Free |
| AUT-06 | Secret and private-data scrubber for generated text | HN Promptless thread | 1 | 0 | 2 | 1 | M | 4 | 2.0 | 1.x | Free |
| AUT-07 | Opt-in AI drafting/rewrite in Studio, diff-first, BYO model | r/SaaS 'strongarming AI into the editor' | 1 | 0 | 1 | 1 | M | 3 | 1.5 | 1.x | Free |

### Analytics and feedback

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| ANL-01 | First-party, cookieless analytics stored in your own database | Mintlify Pro; ReadMe 7-day on free; O26 | 3 | 2 | 2 | 2 | M | 9 | 4.5 | 1.0 | Free |
| ANL-02 | Integrations: GA4, Plausible, PostHog, Segment and others ✓ | Table stakes | 2 | 0 | 0 | 1 | S | 3 | 3.0 | Alpha | Free |
| ANL-03 | Page feedback widget (thumbs plus comment) into your DB or a webhook | VitePress#5295; Mintlify Pro | 2 | 2 | 2 | 2 | S | 8 | 8.0 | 1.0 | Free |
| ANL-04 | Weekly gap digest (Slack/email): zero-result searches, thumbs-down pages, unanswered questions | O26; O16 | 2 | 1 | 3 | 2 | M | 8 | 4.0 | 1.0 | Free |
| ANL-05 | Export API and warehouse webhooks | Inference | 1 | 0 | 2 | 1 | S | 4 | 4.0 | 1.x | Free |

### Deployment, self-hosting and longevity

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| OPS-01 | Static export that runs anywhere (S3, GitHub Pages, Cloudflare, Netlify, Vercel) with recipes ✓ | O21 | 3 | 1 | 1 | 3 | S | 8 | 8.0 | Alpha | Free |
| OPS-02 | Official Docker image; single-container Server mode (SQLite default, Postgres optional) | Context7#214 (12 👍); O21 | 3 | 2 | 3 | 3 | M | 11 | 5.5 | Beta | Free |
| OPS-10 | Server-mode runtime foundation: config, sessions, storage adapter (SQLite/Postgres), job runner, health checks | Needed by ACC, AIR, ANL, MCP remote (found missing in capacity check) | 2 | 1 | 2 | 3 | L | 8 | 2.7 | Beta | Free |
| OPS-03 | CI templates: build, check, preview, deploy (GitHub Actions, GitLab CI) | Inference | 2 | 1 | 1 | 2 | S | 6 | 6.0 | Alpha | Free |
| OPS-04 | Documented semver, LTS releases and a stable plugin API ✓ | Nextra/VitePress stalls; O30 | 2 | 2 | 3 | 3 | S | 10 | 10.0 | Alpha | Free |
| OPS-05 | `docs upgrade` with codemods; migration guides per major | Fumadocs#2537 | 2 | 1 | 2 | 2 | M | 7 | 3.5 | 1.0 | Free |
| OPS-06 | Runtime-neutral server adapters (Node, Bun, Deno, Cloudflare Workers) | Fumadocs#2910; Starlight#4194 | 2 | 1 | 2 | 2 | L | 7 | 2.3 | 1.0 | Free |
| OPS-07 | Minimal dependency surface; SBOM; reproducible builds | Docusaurus#12750; Nextra#5003 | 1 | 0 | 2 | 2 | S | 5 | 5.0 | Alpha | Free |
| OPS-08 | Helm chart and Terraform examples | Self-host demand | 1 | 1 | 1 | 1 | M | 4 | 2.0 | 1.x | Free |
| OPS-09 | Opt-in, transparent telemetry only | Trust | 1 | 0 | 1 | 1 | S | 3 | 3.0 | Alpha | Free |

### Security by default

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| SEC-01 | Never evaluate untrusted MDX on a server; component allowlist for web-authored content; sandboxed builds | Mintlify CVE-2025-67842..46; eva.ac; O23 | 2 | 2 | 3 | 3 | M | 10 | 5.0 | Alpha | Free |
| SEC-02 | Strict CSP, sanitized SVG/HTML, no inline scripts by default | Mintlify XSS | 2 | 1 | 3 | 2 | S | 8 | 8.0 | Alpha | Free |
| SEC-03 | Least-privilege Git access (fine-grained app tokens), rotation | Mintlify 2024 token leak | 2 | 1 | 3 | 2 | M | 8 | 4.0 | 1.0 | Free |
| SEC-04 | Public threat model, security.txt, disclosure policy; third-party audit before Cloud GA | HN GitBook breach; O23 | 2 | 1 | 3 | 2 | S | 8 | 8.0 | Alpha | Free |

### Export and portability

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| EXP-01 | PDF export per page, section and whole site | Docusaurus#969 (79 👍); Mintlify PDF Enterprise-only | 3 | 2 | 3 | 2 | L | 10 | 3.3 | 1.0 | Free |
| EXP-02 | Plain-files guarantee: content is MDX in Git, with documented eject/export | O30; Retype lock-in criticism | 2 | 2 | 3 | 3 | S | 10 | 10.0 | Alpha | Free |
| EXP-03 | Offline HTML/ZIP and EPUB bundles | Context7#320; Nextra | 1 | 0 | 2 | 1 | M | 4 | 2.0 | 1.x | Free |
| EXP-04 | RSS/Atom for blog and changelog | Inference | 1 | 0 | 1 | 1 | S | 3 | 3.0 | 1.0 | Free |

### Extensibility

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| ECO-01 | Small, stable plugin API: build hooks, remark/rehype, components, routes, adapters ✓ | Developer-friendly goal; framework treadmill pain | 2 | 1 | 1 | 3 | M | 7 | 3.5 | Alpha | Free |
| ECO-02 | Integrations: Slack, Discord, GitHub, Linear, Intercom, Zendesk | Inference | 1 | 0 | 0 | 1 | M | 2 | 1.0 | 1.x | Free |
| ECO-03 | Personalised docs: show the signed-in customer's keys/org in examples | ReadMe-style personalization (C) | 1 | 1 | 2 | 1 | M | 5 | 2.5 | 1.x | Free |

### Paid: running it for you, and assurances

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| CLD-01 | Managed Cloud: hosted builds, global CDN, custom domains, PR previews, rollbacks, one status page | GitBook/Mintlify 'we pay to not run it'; O1 | 3 | 2 | 1 | 2 | L | 8 | 2.7 | 1.0 | Cloud |
| CLD-02 | Managed AI inference at published per-answer prices (no credit abstraction) | O3; Mintlify $0.25/answer | 2 | 1 | 1 | 2 | M | 6 | 3.0 | 1.0 | Cloud |
| CLD-03 | Per-tenant isolated origins and hardened multi-tenant runtime | Mintlify XSS; O23 | 2 | 1 | 3 | 3 | M | 9 | 4.5 | 1.0 | Cloud |
| CLD-04 | Org console: workspaces, billing, usage, audit-log retention | Inference | 1 | 0 | 0 | 1 | M | 2 | 1.0 | 1.0 | Cloud |
| CLD-05 | SOC 2 report, security questionnaire pack, DPA | ReadMe/Redocly security-team thread | 2 | 1 | 1 | 1 | L | 5 | 1.7 | 1.x | Ent |
| CLD-06 | SLA, priority support, named success manager | Gartner Peer Insights; G2 praise for success team | 2 | 1 | 0 | 1 | S | 4 | 4.0 | 1.x | Ent |
| CLD-07 | Data residency regions (EU/US) | Redocly $12k to $40k story | 2 | 2 | 1 | 1 | L | 6 | 2.0 | 1.x | Ent |
| CLD-08 | Bring-your-own-cloud managed deployment | Enterprise self-host demand | 1 | 1 | 2 | 1 | L | 5 | 1.7 | 2.0 | Ent |
| CLD-09 | Paid migration services | Switching stories | 1 | 1 | 0 | 1 | S | 3 | 3.0 | 1.0 | Cloud |
| CLD-10 | Support and LTS-backport subscription for self-hosters | OSS business model | 1 | 0 | 0 | 1 | S | 2 | 2.0 | 1.x | Ent |

### Explore (high-upside, weak evidence)

| ID | Feature | Evidence | D | S | G | F | Eff | Value | Score | Phase | Plan |
|---|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| EXPL-01 | Agent task evals: can a coding agent finish your quickstart using only these docs? | Inference from Context7 reliability complaints (C) | 1 | 0 | 3 | 3 | L | 7 | 2.3 | Explore | Free |
| EXPL-02 | In-product help widget/SDK embedding docs search and assistant in your app | Inference (C) | 1 | 0 | 1 | 1 | L | 3 | 1.0 | Explore | Free |
| EXPL-03 | Desktop Studio app | Inference (C) | 1 | 0 | 1 | 1 | L | 3 | 1.0 | Explore | Free |
| EXPL-04 | Release-notes and changelog drafting from merged PRs | Inference (C) | 1 | 0 | 1 | 1 | M | 3 | 1.5 | Explore | Free |
| EXPL-05 | Interactive tutorials, quizzes, learning paths | Starlight extras request (C) | 1 | 0 | 1 | 1 | L | 3 | 1.0 | Explore | Free |
| EXPL-06 | Paid marketplace for premium themes/templates | Ecosystem (C) | 0 | 0 | 1 | 1 | L | 2 | 0.7 | Explore | Free |
