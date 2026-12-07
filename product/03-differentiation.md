# 03 — Differentiation

## 1. Positioning statement

> **For developer-led teams who publish technical docs, [product] is the open-source documentation platform that is as polished as Mintlify and as collaborative as GitBook, but has no meters, no paywalled basics and no lock-in, and it serves AI agents as first-class readers. Unlike hosted tools, you can run all of it yourself; unlike open-source site generators, it includes private docs, an editor, AI and analytics.**

Short version for a homepage: **"Docs you own. Fast for people. Readable by agents."**

## 2. The gap in one picture

The research found the market split along two axes that nobody covers at once:

```
                       HOSTED, CLOSED                        OPEN-SOURCE, SELF-HOSTED
                  ┌───────────────────────────┐        ┌───────────────────────────────┐
 Has editor,      │ GitBook, ReadMe, Mintlify │        │  (empty: Gramax 633★ GPL,      │
 private docs,    │ - polished, collaborative │        │   Gitwonk 579★ AGPL attempt)   │
 AI, analytics    │ - metered, gated, locked  │        │                               │
                  └───────────────────────────┘        └───────────────────────────────┘
 Files + Git,     ┌───────────────────────────┐        ┌───────────────────────────────┐
 fast, free       │ (Mintlify's Git mode)     │        │ Docusaurus, Nextra, VitePress, │
 but DIY          │                           │        │ Starlight, Fumadocs            │
                  └───────────────────────────┘        │ - free, fast-ish, no editor/   │
                                                       │   auth/AI/analytics built in   │
                                                       └───────────────────────────────┘
```
*(Sources: research files 01, 05, and the "gaps no one is filling" list in `03-feature-demand…`.)* The top-right quadrant, an open-source product that has the hosted tools' features, is where we play.

## 3. Eight differentiators, each tied to evidence

| # | Differentiator | Why it is real (evidence) | Features |
|---|---|---|---|
| **D1** | **No meters.** Flat or free; unlimited editors and readers; no per-seat, per-site or per-credit prices. | Pricing is the loudest complaint; GitBook sells per site **and** user **and** credit; ReadMe quotes up to $36k; Mintlify $0.25/answer. (research 02) | AIR-03, STU-06, CLD-01 |
| **D2** | **Everything included in the self-hosted product.** Analytics, feedback, previews, rollbacks, PDF, private docs, SSO, audit log. | Mintlify gates analytics/feedback/previews to Pro and PDF/rollbacks to Enterprise; ReadMe Starter keeps 7 days of analytics. (research 02 §3.1 #4) | ANL-*, STU-08/11, EXP-01, ACC-* |
| **D3** | **Private docs that are actually private.** Server-enforced; the same rules apply to search, assistant, MCP, llms.txt, and `.md` endpoints. | Nextra #444 (26 ^), Starlight #1348 (14 ^); Context7 #34 (17); "we need to keep docs behind a login… Docusaurus was a no go". | ACC-01..08, SRCH-05 |
| **D4** | **Agent-native, including self-hosted, versioned, offline MCP.** | Context7: self-host 81 reactions, offline 30, private 17, versioning 15; HN 411-point post on filesystem retrieval. | AGT-01..13, VER-04 |
| **D5** | **Single-source versioning.** | VitePress #109 (37 👍), Nextra #20 (42 👍); Docusaurus "manually duplicate every markdown file". | VER-01..06 |
| **D6** | **Beautiful and re-themeable without a fork.** Tokens, Tailwind, replace any part with one file. | Docusaurus #2961 (163 👍, the top item in the sample); Starlight 24/24/23/27 ^; "generic" (Fumadocs). | THEME-01..07 |
| **D7** | **A Git-native visual editor in the open.** | "Fumadocs misses… a Visual Editor"; GitBook/Mintlify keep editors as the paid differentiator; OSS attempts are GPL/AGPL and small. | STU-01..11 |
| **D8** | **Trust: secure by design, plain files, honest about AI.** No server-side untrusted MDX, isolated origins, provenance for AI text, human-gated updates. | Mintlify 5 CVEs; GitBook breach and three status pages; r/ExperiencedDevs distrust of AI docs. | SEC-*, AUT-*, EXP-02 |

**Supporting differentiators (credibility, not headline):** importers for Mintlify/GitBook/MkDocs (IMP-*), speed proof (PERF-07), the QoL pack (CORE-*, NAV-*), a documented LTS and semver policy (OPS-04).

## 4. Comparison (as of the research, December 2026)

Summarised from the research files; verify before quoting publicly. "—" means the research did not establish it.

| Capability | Mintlify | GitBook | ReadMe | Docusaurus · Nextra · VitePress · Starlight | Fumadocs | **Us (target)** |
|---|---|---|---|---|---|---|
| Open source | No | No (renderer is) | No | **Yes (MIT)** | **Yes** | **Yes (Apache-2.0)** |
| Self-host everything | No | No | No | Yes (static only) | Yes (Next.js app) | **Yes, incl. server features** |
| Price meters | Plan + AI credits; Pro $450–$540/mo | Per site + per user + AI credits; Ultimate $249/site | $250 plan + $150 AI add-on + extra admins | None | None | **None in core; flat Cloud** |
| Private docs / SSO | Password: Pro; SSO/JWT: Enterprise | Higher tiers (Ultimate/Enterprise) | Enterprise | DIY (static tools cannot log in) | DIY | **Built in, free** |
| Visual editor on top of Git | Yes (regressions reported) | Yes (Git Sync) | Web editor; "no review branches" reported | None | None (asked for) | **Studio (1.0)** |
| Versioning | Available; limits reported | Available; merge data-loss snippet | Available | Duplicate files (Docusaurus) or missing (VitePress, Nextra) | — | **Single-source** |
| Reader AI assistant | Credits (25 credits ≈ $0.25/answer) | Credit bundles | $150/mo add-on | DIY | DIY | **Bring your own key, no meter** |
| Agent output (.md, llms.txt, MCP) | Yes, on free tier | Yes | Yes | Requested (Docusaurus 36 👍, VitePress 12 👍) | Partial | **Yes + self-hosted, versioned, private MCP** |
| OpenAPI reference | Yes | Yes, "limited customization" (HN) | Strong (core strength) | Missing/plugins (Nextra top request, 28 👍) | Plugin | **Built in (Beta)** |
| Analytics and feedback | Pro | Paid tiers | 7-day on starter | DIY | DIY | **Built in, free** |
| Default look | Polished (praised) | Fine | Fine | "Does not look good" (Docusaurus) | "Generic" | **Designed, token-driven** |
| Build at 10k+ pages | n/a (hosted) | n/a | n/a | Docusaurus slow (41 👍, 131 comments) | — | **Targeted ≥ 5× faster; proven in public benchmark** |
| Security record | 5 CVEs, 2024 token leak | Nov 2026 breach | — | n/a | n/a | **Secure-by-design, public threat model** |

## 5. "Why not just use X?" (honest answers)

| Alternative | When it is the right choice | Where we win | Where we do **not** (yet) |
|---|---|---|---|
| **Mintlify** | You want it now, polished, with a team that will run it, and cost is not a concern. | Price structure, AI meters, private docs, self-hosting, security record. | Polish and component depth until Alpha/Beta land; their managed hosting maturity. |
| **GitBook** | Mostly non-technical authors who want a wiki-like editor and never touch Git. | Price, Git-native, self-host, versions, developer experience. | Real-time collaboration (2.0), editor maturity until 1.0. |
| **ReadMe** | API-first company needing personalised API docs and metrics. | Price, OSS, agent readiness. | Deep API-key personalisation, usage metrics (Explore list). |
| **Docusaurus** | You like React, need huge plugin ecosystem, accept maintenance. | Speed, theming (Tailwind), versioning, built-in auth/AI/search, editor. | Ecosystem size and years of battle-testing. |
| **Fumadocs / Nextra** | You live in Next.js and want to keep it. | Not coupled to a framework treadmill; private docs, editor, AI included. | Deep Next.js integration. |
| **VitePress / Starlight** | Vue/Astro shops wanting a light static site. | Versioning, auth, AI, editor, import. | Tiny minimal footprint for very small sites (we must keep small sites small). |
| **Material for MkDocs → Zensical** | You want the same product from the same maintainers. | Importer, modern stack, features beyond static. | Their Python ecosystem familiarity. |

## 6. What is a moat, and what is not

**Not moats (copyable in months):** the look, the component set, `llms.txt`, an MCP endpoint, an AI chat widget, importers. Mintlify clones prove how fast copying happens (largest 826 ★).

**Real moats we can build:**
1. **Trust and longevity:** license, LTS, plain-files guarantee, governance, funding transparency. Hard for venture-funded, closed competitors to copy credibly.
2. **Self-hostable everything:** closed vendors will not give away analytics, private docs and AI in an OSS core.
3. **Compounding agent infrastructure:** one retrieval core serving search, assistant and MCP with access control; measured agent traffic gives data no one else publishes.
4. **Switching-cost reduction as a product:** best-in-class importers and a public compatibility list make us the default landing place when anyone leaves a vendor.
5. **Community and ecosystem:** plugins, themes, templates, translations, importers contributed by people who would otherwise fork a clone.

## 7. Messaging rules (so claims stay honest)

* **Say what is measured.** Performance claims link to a reproducible benchmark. No "10× faster" without the repo to prove it.
* **Do not oversell AI.** `llms.txt` is unproven; say we support it **and** measure agent traffic. Never claim AI answers are always right; show citations and "I don't know".
* **Be transparent about maturity.** Public feature status per release; Studio is "1.0", not "available".
* **Compare on the record.** Publish the comparison table with sources and dates, and invite corrections; avoid the "alternatives" SEO pages the research found so untrustworthy.
* **Disclose affiliation** when participating in Reddit/HN threads (the research found founder-promo replies undermining trust).
* **Respect trademarks.** "Compatible with Mintlify-style components" is fine; copying their brand, code or templates is not.
