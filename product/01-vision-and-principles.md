# 01 — Product vision and principles

**Working name:** MDX.new (a placeholder; no trademark or domain check has been done).
**Status:** product definition, December 2026. Built from the research in [`../research/`](../research/README.md). No application code exists yet.

---

## 1. The one-sentence vision

> **The documentation platform you can own: as fast as a static site, as polished as the best hosted tools, readable by people and AI agents alike, with no meters, no paywalled basics, and no lock-in.**

## 2. What we are building, in plain language

A documentation platform made of four parts that share one open-source codebase:

| Part | What it is (plain language) | Who touches it |
|---|---|---|
| **Core** | The command-line tool and build engine that turns a folder of Markdown/MDX files into a very fast, good-looking docs site, with search, versions, API reference, and agent-readable output. | Developers |
| **Server** | An optional small program (one container) that adds things a static site cannot do: log-in for private docs, the "Ask AI" assistant, the live docs MCP endpoint, analytics and feedback. | Developers, IT |
| **Studio** | A visual editor for non-developers that saves clean MDX into Git, so product managers, support staff and writers can edit without learning Git. | Everyone on the docs team |
| **Cloud** | A paid, hosted version of all of the above that we run for you. Everything it does can also be self-hosted for free. | Teams that do not want to run servers |

The content always lives as **plain files in your own Git repository**. If you leave us, you take your docs with you and they still make sense.

## 3. The problem, in the users' own words

These come from the research (file numbers in brackets):

* "It starts at 300 bucks. Seriously?" and a ReadMe quote of $36k for two sites. Pricing is split across seats, sites and AI credits, so nobody can predict the bill. [02]
* One Mintlify assistant answer is 25 credits, or $0.25. The $450/month plan covers only about 400 answers. [01, 02]
* "We need to keep docs behind a login for customers so Docusaurus was a no go." Free tools cannot do private docs; hosted tools gate it behind their top tiers. [03, 05 #4]
* The market is split into "has an editor but locks you in" (GitBook) and "Git-native but no editor" (Fumadocs, Docusaurus). [05 #5]
* "For each new version you have to manually duplicate every markdown file." Versioning is the most-requested missing feature across open-source tools (37 and 42 👍, open since 2020). [03]
* The most-voted open request in the whole sample is a Tailwind theme (163 👍). Default looks are called "generic". [03]
* Builds choke on big sites (41 👍, 131 comments; CI runs out of memory at about 14,000 files). [03]
* The most-wanted features for AI-reading-docs are self-hosting (81), offline use (30), private docs (17), versioning (15). Cloud-only tools do not serve them. [04]
* Developers distrust AI-written docs: "walls and walls of words… at least a couple of lies, but you don't know where." [04]
* Both market leaders have had public security failures (Mintlify: 5 CVEs; GitBook: a breach in November 2026). [01, 05 #23]

## 4. Who wins if we succeed

* **A startup** stops choosing between "pay $450+ a month" and "become documentation engineers".
* **A docs engineer** gets fast builds, versions that do not duplicate files, and an API reference that works with local specs.
* **A security-conscious company** can run its docs privately, with login, without a six-figure enterprise contract.
* **A non-technical teammate** can fix a typo or write a page without touching Git.
* **A coding agent** (Claude Code, Cursor and others) can read, search and cite the right version of the docs, locally or remotely.

## 5. The seven promises, and how we will know we kept them

You asked for the product to be fast, beautiful, feature-rich, developer-friendly, agent-native, self-hostable and easy to use. Each promise below has a **measurable target**. The numbers are my proposals, not facts; Phase 0 of the roadmap measures today's tools to set the real thresholds.

| Promise | What it means for users | How we will measure it (proposed targets) | Main features |
|---|---|---|---|
| **Extremely fast** | Fast for readers, authors and CI. | 10,000-page site builds in under 60 s cold and within 2 GB RAM; changing one page rebuilds in under 300 ms (dev) ; content pages ship under 30 KB of JavaScript; Lighthouse performance 98+ on the default theme. Targets are checked in a public benchmark against Docusaurus, Starlight, Fumadocs, VitePress and Zensical. | PERF-01 to PERF-07, SRCH-01 |
| **Beautiful and customizable** | Looks designed out of the box; changeable without forking. | Two distinct presets; every colour, font, radius and spacing value is a token; any layout part (navbar, sidebar, footer, TOC, search) can be replaced by dropping in one file; works with Tailwind. | THEME-01 to THEME-07 |
| **Feature-rich** | The things people leave other tools to get are already here. | Covers the 30 most-requested features in the research (see 04-feature-list). Rule: features cost nothing when unused (opt-in bundles, no JavaScript for features a page does not use). | All 179 features, phased |
| **Developer-friendly** | Feels like a normal repo, not a product you must fight. | Plain MDX in Git; one config file; clear errors with file and line; a stable, small plugin API with documented semver and LTS; `docs init` to a good-looking site in under 5 minutes. | CORE-01, ECO-01, QLT-01/02, OPS-04, IMP-01 |
| **Agent-native** | AI agents are first-class readers, locally and remotely. | Every page available as clean Markdown; a docs MCP server (local and remote) that respects the same access rules as the website; version-aware; works offline; agent traffic is measured so we can see whether it helps. | AGT-01 to AGT-13, ACC-06, VER-04 |
| **Self-hostable** | You can run everything yourself, for free, including the "enterprise" bits. | One Docker image; static-only mode with zero servers; no feature exists only on Cloud except operations (hosting, compliance reports, support). | OPS-01/02/10, ACC-*, AIR-*, ANL-* |
| **Easy to use** | A newcomer succeeds without reading a manual; a non-developer can publish. | Time to first live page under 5 minutes; migration from Mintlify/GitBook/MkDocs by one command with a clear report; a non-technical user can publish a page through Studio without Git knowledge. | IMP-*, STU-*, IMP-06 |

## 6. Product principles (the rules that settle arguments)

Each principle exists because the research showed a competitor breaking it.

1. **Files first.** Content is plain MDX in Git. No proprietary database is the source of truth, and the editor never writes anything a human would not write. *(Retype lock-in criticism; GitBook editor lock-in; Fumadocs praised for staying in files.)*
2. **Free what is cheap to run; charge for what is costly to guarantee.** Analytics, feedback, previews, rollbacks, PDF export, SSO, private docs and AI with your own key are all free. We charge for hosting, compliance, support and managed AI. *(Mintlify/GitBook/ReadMe paywalls.)*
3. **No meters in the core.** No per-seat, per-site or per-credit prices on the open-source product. Cloud pricing is flat per project with published limits. *(Pricing threads in 02.)*
4. **Fast by construction, not by tuning.** Static HTML with small islands; performance budgets are tests that fail the build. *(Docusaurus build threads.)*
5. **Beautiful by default, replaceable by design.** One great default; every piece swappable by dropping in a file. *(Docusaurus #2961, Starlight #963/#967.)*
6. **Agents are readers, not an add-on.** Every feature (search, versions, access control) must work identically for a person, an assistant and an MCP client. *(Context7 demand.)*
7. **Propose, never auto-publish.** AI may draft and suggest; a named human approves; provenance is visible. *(r/ExperiencedDevs.)*
8. **Secure by default.** Untrusted MDX is never evaluated on a server; docs are served from isolated origins; we publish our threat model. *(Mintlify CVEs, GitBook breach.)*
9. **Features cost nothing when unused.** "Feature-rich" must never make a plain page slow or a simple site hard to configure. This rule resolves the tension between "feature-rich" and "extremely fast / easy".
10. **Boring where it should be boring.** Standard Markdown, standard OpenAPI, standard OIDC/SAML, standard MCP. Novelty only where it is the product.

## 7. What we are deliberately *not* building (non-goals)

* **A general wiki or internal knowledge base** (Notion, Confluence territory). We build documentation sites and developer docs.
* **A customer-support help centre** with ticketing and chat (Zendesk, Intercom territory). We offer hand-off webhooks, not a helpdesk.
* **A general-purpose CMS or website builder.** Pages, blog and changelog collections are included; page-builder ambitions are not.
* **Our own language model or vector database.** Bring your own model; retrieval is keyword-first with optional embeddings.
* **An API gateway or developer-portal key manager** (key issuing, usage billing). We document APIs; we do not run them.
* **An auto-publishing AI writer.** Drafting help is opt-in and always goes through human review.

## 8. How this document relates to the others

| Question | Read |
|---|---|
| Who is it for? | [02-target-users.md](02-target-users.md) |
| Why would they pick us over Mintlify, GitBook, Docusaurus…? | [03-differentiation.md](03-differentiation.md) |
| Everything we could build, scored by evidence | [04-feature-list.md](04-feature-list.md) |
| What ships first | [05-mvp.md](05-mvp.md) |
| What comes after | [06-future-features.md](06-future-features.md) |
| License, governance, community | [07-open-source-strategy.md](07-open-source-strategy.md) |
| What is free and what is paid | [08-free-vs-paid.md](08-free-vs-paid.md) |
| Sequence, timeline, risks | [09-roadmap.md](09-roadmap.md) |
| Technical direction (no code) | [10-technical-direction.md](10-technical-direction.md) |
