# 06 — Future features (after the MVP)

Everything here is scored in [04-feature-list.md](04-feature-list.md). The order inside each release follows Value (demand + switching + gap + fit) and dependencies, not alphabetical or area order.

## 1. Release themes

| Release | Theme | Why this order | Engineer-weeks |
|---|---|---|---:|
| **1.0** | **"Everyone can edit; teams can buy."** Studio visual editor, Cloud, analytics and feedback, JWT/SAML, PDF, drift detection, provenance, remaining importers, i18n basics. | The editor is the highest-value feature (12/12) but needs a stable content format and component set. Cloud needs a stable product to host. | 198 |
| **1.x** | **Depth and polish.** Collaboration, AI translation, evaluation harness, anti-slop linting, code-sample runner, TypeDoc/SDK reference, enterprise assurances. | Valuable but each serves narrower groups or needs 1.0 plumbing. | 112 |
| **2.0** | **Ambitious.** Real-time collaboration, AsyncAPI/GraphQL/gRPC reference, bring-your-own-cloud managed deployments. | High effort, lower evidence. | 24 |
| **Explore** | **Bets to test, not commitments.** Agent task evals, in-product help SDK, desktop Studio, interactive tutorials, marketplace. | Weak or inferred evidence (grade C). Prototype only when a partner asks. | 33 |

## 2. What 1.0 adds, and the evidence behind it

* **Studio (STU-01 to STU-06, STU-08, STU-09, STU-11):** the opportunity the research ranked as the market's biggest structural gap: an open, Git-native visual editor that round-trips clean MDX. Design rule: restricted component vocabulary and exhaustive round-trip tests; never write anything a human would not write. Unlimited editors, no seat meter.
* **Cloud (CLD-01 to CLD-04, CLD-09):** hosted builds, CDN, custom domains, PR previews, one-click rollbacks, isolated per-tenant origins, managed AI at published prices, and migration help. See [08-free-vs-paid.md](08-free-vs-paid.md).
* **Analytics and feedback (ANL-01, 03, 04; SRCH-08; AIR-05; AGT-07):** cookieless first-party analytics, page feedback, zero-result search log, unanswered-question backlog, a weekly "what readers could not find" digest, and agent-vs-human traffic. All free and stored in your own database.
* **Access depth (ACC-03/04/07/08):** JWT handoff, SAML and SCIM, scoped tokens for private MCP, audit log.
* **Quality and trust (QLT-03/05/07/08; AUT-01/02/04):** Vale-compatible prose rules, OpenAPI parity checks, stale-page detection, accessibility and performance budgets in CI, page↔code mappings, a drift detector, and per-section provenance (AI-drafted / human-edited / human-verified).
* **API depth (API-02/03/04):** "try it" playground, auto-generated multi-language samples, webhooks and auth schemes.
* **Site shape (NAV-04/06/09; THEME-07; CORE-10):** multi-product workspaces with a product switcher, blog and changelog collections, landing blocks, social cards, snippets and variables.
* **Migration (IMP-03/09; IMP-07):** Docusaurus, ReadMe, Nextra, Fumadocs, VitePress and Starlight importers; Mintlify-compatible component names (clean-room, from public documentation).
* **Portability and ops (EXP-01/04; OPS-05/06; VER-03/06; I18N-01):** per-section PDF, RSS, `docs upgrade` with codemods, runtime-neutral adapters (Node, Bun, Deno, Workers), snapshot versioning option, persisted code variants, locale routing.

### 1.0 feature table

**Content and components**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CORE-10 | Reusable snippets and variables (nested folders, inside code blocks) | 7 | M | Mintlify docs#183; Nextra#2119 |
| CORE-11 | Include real source files into code blocks by region/line range, verified at build | 6 | M | Fumadocs#2737; VitePress#3349 |
| CORE-16 | Status badges in front matter (new, beta, deprecated) | 4 | S | Fumadocs#2902 |

**Navigation, structure and site shape**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| NAV-02 | Nav groups: tabs, dropdowns, sections; scales past 1,000 pages without becoming unusable | 8 | M | HN GitBook→Docusaurus (nav unusable >100 pages) |
| NAV-04 | Multi-product workspace: product switcher, shared snippets, one repo many products | 8 | L | Starlight#956 (14 ^); Nextra#4051; O25 |
| NAV-06 | Blog, changelog and plain-page collections sharing the docs layout | 7 | M | HN Starlight marketing pain; O24 |
| NAV-09 | Generated social cards (Open Graph images) | 4 | S | Docusaurus#2968 |

**Design, theming and customization**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| THEME-06 | Layout modes: docs, API 3-pane, wide, no-sidebar, custom | 5 | M | Mintlify/Starlight layouts |
| THEME-07 | Landing/splash blocks: hero, feature grid, logo wall, CTA | 6 | M | Starlight splash; O24 |

**Speed and build performance**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| PERF-06 | Prefetch and instant navigation | 4 | S | Inference |

**Search**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SRCH-06 | Optional embeddings / hybrid ranking with your own embedding model | 6 | L | O13; HN 'don't overindex' |
| SRCH-08 | Zero-result search log and report | 8 | S | O26; G2 'Unanswered Questions' praise |

**Versioning and variants**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| VER-03 | Optional snapshot versioning (frozen copies) for teams that prefer it | 5 | M | HN Redis author: backward-compatible products prefer since-notes |
| VER-06 | Persistent reader preferences for code variants (language, package manager, OS) | 7 | M | HN comment praising site-wide code settings |

**API and code reference**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| API-02 | Interactive 'try it' playground: auth, server picker, optional CORS proxy | 9 | L | ReadMe value; r/indiehackers; O19 |
| API-03 | Auto-generated multi-language request samples | 7 | M | ReadMe/Mintlify parity |
| API-04 | Webhooks, callbacks, auth schemes, examples; spec-quality warnings | 6 | M | Inference from API-docs threads |

**Internationalization**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| I18N-01 | Locale routing, hreflang, per-locale nav and search, language switcher with fallback | 8 | L | HN GitBook 'not SEO friendly'; Docusaurus#4542; O28 |

**Access control and private docs**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ACC-03 | JWT handoff: customers sign in through your product and land in gated docs | 9 | M | Mintlify JWT Enterprise-only |
| ACC-04 | SAML SSO and SCIM provisioning | 8 | L | Enterprise tier on every hosted platform |
| ACC-07 | Scoped, revocable API tokens for private MCP and agent access | 9 | M | Context7#34 |
| ACC-08 | Access audit log | 5 | M | Enterprise ask |

**Reader-facing AI assistant**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AIR-05 | Unanswered-questions backlog and weekly gap report | 9 | M | GitBook AI insights (Ultimate); G2; O16 |
| AIR-07 | Answer feedback (thumbs) feeding analytics | 3 | S | Inference |
| AIR-09 | 'Ask about this page' and suggested questions | 3 | S | r/webdev |

**Agent-native docs (agents as readers)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AGT-07 | Agent-traffic analytics: which agents fetch what, .md vs HTML, MCP tool calls | 8 | M | Mintlify Pro agent analytics; O11 |
| AGT-12 | Prompt-injection-safe mode: strip hidden instructions, label provenance, sanitize tool output | 6 | M | Context7#240 (4) |
| AGT-13 | Structured JSON export of pages, sections and link graph for custom RAG | 5 | S | Inference |

**Authoring and collaboration (Studio)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| STU-01 | Block-based visual editor that writes clean, diff-friendly MDX (restricted vocabulary, round-trip tested) | 12 | XL | O5; r/SaaS; HN; Fumadocs 'misses a visual editor' |
| STU-02 | Git-native workflow: branch, commit, open PR from Studio (GitHub and GitLab first) | 10 | L | O5; r/technicalwriting |
| STU-03 | Local mode: Studio runs against a folder on your machine, offline | 9 | M | O5; dev-friendly |
| STU-04 | Drag-and-drop nav editor that writes the meta files | 8 | M | NAV-01 |
| STU-05 | Media library that reuses repo images; relative paths just work; alt-text prompts | 7 | M | r/SaaS; Mintlify docs#175 |
| STU-06 | Editor roles, unlimited editors, no seat meter | 10 | M | Pricing threads; O1 |
| STU-08 | Preview deployments for every PR on every plan (self-host recipe in MVP; one-click on Cloud) | 10 | M | Mintlify Pro-only; ReadMe 'no staging' |
| STU-09 | Reader 'suggest an edit' without a Git account (bot opens the PR) | 8 | M | Docusaurus#13023; Mintlify#99 |
| STU-11 | Instant rollback (Git revert + redeploy) | 8 | S | Mintlify Enterprise-only |

**Onboarding and migration**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| IMP-03 | Docusaurus importer (sidebars, versions, admonitions, MDX) | 10 | M | Switching table |
| IMP-07 | Compatible component names for the Mintlify public-docs subset (legal-safe, clean-room) | 8 | M | O6 risk note |
| IMP-09 | ReadMe, Nextra, Fumadocs, VitePress and Starlight importers | 8 | L | Switching table |

**Docs quality and trust tooling**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| QLT-03 | Prose lint with Vale-compatible rules | 6 | M | r/technicalwriting advice |
| QLT-05 | OpenAPI-to-prose parity and example validation | 7 | M | r/technicalwriting; O17 |
| QLT-07 | Stale-page detector (age vs code churn) with freshness metadata | 7 | M | O14 |
| QLT-08 | Accessibility, SEO and performance budgets in CI | 5 | M | Inference |

**AI authoring and drift (propose, never auto-publish)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AUT-01 | Page-to-code mappings in front matter, visible and reviewable | 7 | S | HN technical-writer comment; O14 |
| AUT-02 | Drift detector (GitHub Action): flags pages possibly stale after a code change | 7 | L | O14; HN Promptless thread |
| AUT-04 | Provenance metadata (AI-drafted / human-edited / human-verified at commit) with reader badges | 7 | M | r/ExperiencedDevs; O15 (inferred) |

**Analytics and feedback**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ANL-01 | First-party, cookieless analytics stored in your own database | 9 | M | Mintlify Pro; ReadMe 7-day on free; O26 |
| ANL-03 | Page feedback widget (thumbs plus comment) into your DB or a webhook | 8 | S | VitePress#5295; Mintlify Pro |
| ANL-04 | Weekly gap digest (Slack/email): zero-result searches, thumbs-down pages, unanswered questions | 8 | M | O26; O16 |

**Deployment, self-hosting and longevity**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| OPS-05 | `docs upgrade` with codemods; migration guides per major | 7 | M | Fumadocs#2537 |
| OPS-06 | Runtime-neutral server adapters (Node, Bun, Deno, Cloudflare Workers) | 7 | L | Fumadocs#2910; Starlight#4194 |

**Security by default**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SEC-03 | Least-privilege Git access (fine-grained app tokens), rotation | 8 | M | Mintlify 2024 token leak |

**Export and portability**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| EXP-01 | PDF export per page, section and whole site | 10 | L | Docusaurus#969 (79 👍); Mintlify PDF Enterprise-only |
| EXP-04 | RSS/Atom for blog and changelog | 3 | S | Inference |

**Paid: running it for you, and assurances**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CLD-01 | Managed Cloud: hosted builds, global CDN, custom domains, PR previews, rollbacks, one status page | 8 | L | GitBook/Mintlify 'we pay to not run it'; O1 |
| CLD-02 | Managed AI inference at published per-answer prices (no credit abstraction) | 6 | M | O3; Mintlify $0.25/answer |
| CLD-03 | Per-tenant isolated origins and hardened multi-tenant runtime | 9 | M | Mintlify XSS; O23 |
| CLD-04 | Org console: workspaces, billing, usage, audit-log retention | 2 | M | Inference |
| CLD-09 | Paid migration services | 3 | S | Switching stories |

## 3. 1.x: depth (summary)

* **Collaboration:** comments, suggestions and change requests stored in Git (STU-07); drafts and scheduled publishing (STU-12).
* **AI that earns trust:** the docs-update PR bot (AUT-03, always human-gated, never auto-merge, bring your own model), reviewer-gate CI rule (AUT-05), secret scrubber (AUT-06), opt-in AI drafting inside Studio (AUT-07), evaluation harness with a question set generated from your docs (AIR-08), hand-off to humans (AIR-10).
* **Content intelligence:** anti-slop linter (QLT-04) and code-sample runner (QLT-06).
* **Reference depth:** TypeDoc then Python and Go reference (API-06), spec-change changelog (API-05).
* **Global:** AI translation delivered as reviewed PRs (I18N-02) and drift banners (I18N-03).
* **Enterprise assurance (paid):** SOC 2 report and questionnaire pack (CLD-05), SLA and success manager (CLD-06), data-residency regions (CLD-07), support/LTS-backport subscription for self-hosters (CLD-10).

### 1.x feature table

**Content and components**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CORE-17 | Hover link previews | 4 | S | VitePress#3263 |
| CORE-18 | Runnable code playground (Sandpack-class) | 5 | L | Nextra live editor |
| CORE-19 | Math (KaTeX), footnotes, glossary terms | 3 | S | Starlight/Nextra extras |

**Design, theming and customization**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| THEME-09 | Community theme and component registry | 4 | L | Ecosystem |

**Search**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| SRCH-07 | Adapters for Algolia, Meilisearch, Typesense | 2 | M | Docusaurus ecosystem |

**Versioning and variants**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| VER-05 | Cross-version redirects and rename tracking | 5 | M | Inference |

**API and code reference**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| API-05 | 'What changed' changelog between spec versions | 5 | M | Inference (C) |
| API-06 | SDK/code reference: TypeDoc first, then Python and Go | 7 | L | Fumadocs TypeDoc (8); O19 |

**Internationalization**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| I18N-02 | AI translation delivered as reviewed PRs, glossary-aware, BYO model | 7 | L | O28; Mintlify AI translations (Pro) |
| I18N-03 | Translation drift banners ('N commits behind') and report | 5 | M | O28 (B) |

**Access control and private docs**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ACC-09 | IP allowlist / private-network mode | 4 | S | Enterprise ask |

**Reader-facing AI assistant**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AIR-08 | Evaluation harness: question set generated from your docs, regression score per release | 6 | L | O16 (B) |
| AIR-10 | Hand-off to humans (email, Slack, Zendesk webhook) | 3 | M | Inference |

**Authoring and collaboration (Studio)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| STU-07 | Comments, suggestions, change requests and review states, stored in Git | 8 | L | GitBook strength; r/technicalwriting |
| STU-12 | Drafts and scheduled publishing | 3 | M | Inference |

**Docs quality and trust tooling**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| QLT-04 | Anti-slop linter: length, redundancy, missing audience, restating code | 7 | M | r/ExperiencedDevs; O18 |
| QLT-06 | Run marked code samples in a sandbox and fail the build when they break | 6 | XL | O17 (C); r/buildinpublic |

**AI authoring and drift (propose, never auto-publish)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| AUT-03 | Docs-update PR bot: BYO model, human-gated, never auto-merges | 8 | L | Mintlify Autopilot $2.50/update; O14 |
| AUT-05 | CI rule: AI-drafted text cannot publish without a named reviewer | 6 | S | O15 |
| AUT-06 | Secret and private-data scrubber for generated text | 4 | M | HN Promptless thread |
| AUT-07 | Opt-in AI drafting/rewrite in Studio, diff-first, BYO model | 3 | M | r/SaaS 'strongarming AI into the editor' |

**Analytics and feedback**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ANL-05 | Export API and warehouse webhooks | 4 | S | Inference |

**Deployment, self-hosting and longevity**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| OPS-08 | Helm chart and Terraform examples | 4 | M | Self-host demand |

**Export and portability**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| EXP-03 | Offline HTML/ZIP and EPUB bundles | 4 | M | Context7#320; Nextra |

**Extensibility**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| ECO-02 | Integrations: Slack, Discord, GitHub, Linear, Intercom, Zendesk | 2 | M | Inference |
| ECO-03 | Personalised docs: show the signed-in customer's keys/org in examples | 5 | M | ReadMe-style personalization (C) |

**Paid: running it for you, and assurances**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CLD-05 | SOC 2 report, security questionnaire pack, DPA | 5 | L | ReadMe/Redocly security-team thread |
| CLD-06 | SLA, priority support, named success manager | 4 | S | Gartner Peer Insights; G2 praise for success team |
| CLD-07 | Data residency regions (EU/US) | 6 | L | Redocly $12k to $40k story |
| CLD-10 | Support and LTS-backport subscription for self-hosters | 2 | S | OSS business model |

## 4. 2.0 and Explore: how to treat them

These are **options, not promises.** They enter the roadmap only if design partners ask, or an experiment proves value.

* **Real-time collaborative editing (STU-13, 2.0):** a GitBook strength, but XL effort and weaker differentiation than Git-native review. Revisit when Studio has paying teams asking for it.
* **AsyncAPI, GraphQL and gRPC reference (API-07, 2.0):** add on demand through the plugin API; contributors can build these.
* **Bring-your-own-cloud managed deployment (CLD-08, 2.0):** enterprise demand likely; build with the first two enterprise customers.
* **Agent task evals (EXPL-01):** *the most interesting bet.* Run a coding agent against your docs and report whether it can complete the quickstart. No one ships this; it directly answers the "does llms.txt/MCP help?" doubt raised on Hacker News. Prototype once AGT-07 analytics exist.
* **In-product help SDK (EXPL-02), desktop Studio (EXPL-03), changelog drafting from PRs (EXPL-04), interactive tutorials (EXPL-05), marketplace (EXPL-06):** only on pull from partners.

### 2.0 and Explore table

**API and code reference**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| API-07 | AsyncAPI, GraphQL and gRPC reference | 4 | L | Inference |

**Authoring and collaboration (Studio)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| STU-13 | Real-time collaborative editing | 5 | XL | GitBook strength |

**Paid: running it for you, and assurances**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| CLD-08 | Bring-your-own-cloud managed deployment | 5 | L | Enterprise self-host demand |

**Explore (high-upside, weak evidence)**

| ID | Feature | Value | Effort | Why it is here |
|---|---|:-:|:-:|---|
| EXPL-01 | Agent task evals: can a coding agent finish your quickstart using only these docs? | 7 | L | Inference from Context7 reliability complaints (C) |
| EXPL-02 | In-product help widget/SDK embedding docs search and assistant in your app | 3 | L | Inference (C) |
| EXPL-03 | Desktop Studio app | 3 | L | Inference (C) |
| EXPL-04 | Release-notes and changelog drafting from merged PRs | 3 | M | Inference (C) |
| EXPL-05 | Interactive tutorials, quizzes, learning paths | 3 | L | Starlight extras request (C) |
| EXPL-06 | Paid marketplace for premium themes/templates | 2 | L | Ecosystem (C) |

## 5. Rules for adding anything new

A feature enters the roadmap only if it passes three tests:

1. **Evidence:** a linked source (issue with votes, thread, pricing page) or a design-partner request. "A competitor has it" alone is not enough.
2. **Promise fit:** it advances at least one of the seven promises without harming another (a feature that makes plain pages slower, or setup harder, fails).
3. **Free-core fence:** if it can be built by running more of our code on your own server, it is free. We only charge for operations and assurance.

Community proposals go through the RFC process in [07-open-source-strategy.md](07-open-source-strategy.md), voted with GitHub reactions, the same signal the research used to find what users want.
