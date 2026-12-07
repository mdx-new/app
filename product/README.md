# Product definition: the open-source documentation platform

**Working name:** MDX.new (placeholder; trademark and domain not checked).
**Date:** 2026-12-05. **Built from:** [`../research/`](../research/README.md) (Reddit, Hacker News, GitHub issues and discussions, review snippets, live pricing pages). No application code has been written.

## The product in 60 seconds

**Vision:** the documentation platform you can own: as fast as a static site, as polished as the best hosted tools, readable by people and AI agents alike, with no meters, no paywalled basics, and no lock-in.

**What it is:** four parts from one Apache-2.0 codebase: **Core** (CLI and very fast build engine), **Server** (optional one-container add-on for login, private docs, the AI assistant, MCP and analytics), **Studio** (a visual editor that writes clean MDX into Git), and **Cloud** (our paid hosted version of all of it).

**Who it is for first:** developer-led teams on Mintlify, GitBook, ReadMe or MkDocs who are squeezed by price, paywalled basics, or end-of-life, plus open-source maintainers and companies that need private or self-hosted docs.

**Why it wins (the 8 differentiators):**
1. No meters (flat or free; unlimited editors).
2. Everything included when self-hosted (analytics, previews, rollbacks, PDF, private docs, SSO).
3. Private docs that are actually private, across search, assistant and MCP.
4. Agent-native: per-page Markdown, llms.txt, and a self-hostable, versioned, offline-capable docs MCP.
5. Single-source versioning (no file duplication).
6. Beautiful and re-themeable without forking (tokens, Tailwind, replace any part with one file).
7. An open, Git-native visual editor.
8. Trust: secure by design, plain files, human-gated AI with provenance.

**The business:** free to self-host everything; pay for hosting (Cloud, flat per project: hypotheses $49 Team / $199 Business), assurances (SOC 2, SLA, data residency, from $1,500) and support. Prices are untested hypotheses.

## The numbers

| | Features | Engineer-weeks (estimate) |
|---|---:|---:|
| Preview (first public slice) | 21 | 57 |
| Alpha (includes Preview) | 58 | 115 |
| Beta (Server, versioning, private docs, AI, MCP, OpenAPI) | 22 | 83 |
| **MVP = Alpha + Beta** | **80** | **198** |
| 1.0 (Studio, Cloud, analytics, drift, rest of importers) | 60 | 198 |
| 1.x, 2.0, Explore | 39 | 169 |
| **Everything** | **179** | **565** |

At 5 people: Preview ≈ month 5, Alpha ≈ month 9, **MVP ≈ month 14.5**, 1.0 ≈ month 27.5. At 8 people: MVP ≈ month 9.6. **Team size is the biggest open decision** ([09-roadmap.md](09-roadmap.md) §1).

## Documents

| File | What it answers |
|---|---|
| [01-vision-and-principles.md](01-vision-and-principles.md) | Vision, the four parts, the seven promises with measurable targets, principles, non-goals |
| [02-target-users.md](02-target-users.md) | Beachhead segments, personas, jobs to be done, triggers, objections, how to validate |
| [03-differentiation.md](03-differentiation.md) | Positioning, 8 differentiators with evidence, competitor comparison, moats, honest "why not X" |
| [04-feature-list.md](04-feature-list.md) | **Complete feature list (179)**, scored on demand, switching, gap, fit and effort; check against the 30 most-requested features |
| [05-mvp.md](05-mvp.md) | MVP scope in three steps, hypotheses and pass criteria, the ten-minute demo, what is excluded, scope levers |
| [06-future-features.md](06-future-features.md) | 1.0, 1.x, 2.0 and Explore, with rules for adding features |
| [07-open-source-strategy.md](07-open-source-strategy.md) | License, pledge, governance, releases/LTS, growth plan, funding, risks |
| [08-free-vs-paid.md](08-free-vs-paid.md) | The free/paid fence, plan hypotheses, managed-AI pricing rule, validation plan |
| [09-roadmap.md](09-roadmap.md) | Phases, calendar by team size, dependencies, metrics, risk register, decisions |
| [10-technical-direction.md](10-technical-direction.md) | Architecture direction, performance budgets, security model, open technical questions |
| [data/features.csv](data/features.csv) | All 179 features with scores, for sorting and filtering |

## Decisions that need the owner

1. **Team size and funding** (drives the calendar more than anything).
2. License: **decided, Apache-2.0** (2026-12-06). **DCO, no CLA** is in the contribution guide.
3. **Name, trademark and domains.**
4. **Whether to proceed after Phase 0 gates** (performance spike, customer interviews).
5. **Cloud timing** (after Beta, if the hypotheses hold).

Full list: [09-roadmap.md](09-roadmap.md) §8 and [07-open-source-strategy.md](07-open-source-strategy.md) §11.

## What this definition does not yet have (be skeptical of these)

* **No primary research.** Everything rests on public posts, issue votes and pricing pages; willingness to pay is untested.
* **Prices are hypotheses**, and **effort estimates and performance budgets are mine**, not measured.
* **Review-site evidence is snippet-only** (G2 and Capterra blocked automated access).
* **Competitor facts are as of December 2026** and change; re-check before public claims.
* The feature scores (0–3) are judgments applied consistently to the research; the CSV lets anyone re-weight them.
