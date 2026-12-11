# 08 — Free vs paid

**Status:** every price below is a **hypothesis to validate**, not a decision. The structure (what is free and why) is a decision; the numbers are placeholders anchored to the competitor prices in the research.

---

## 1. The rule

> **Free: anything you could run yourself. Paid: running it for you, and promises we make about it.**

A feature is paid only if it is **operations** (we host, scale, secure and monitor it for you) or **assurance** (a report, a contract, a person). It is never paid because we chose to fence a feature. This is the direct answer to the complaint heard across the research: "they charge extra for things that cost them almost nothing" (analytics, previews, feedback, PDF export, private docs).

## 2. Why people refuse to pay today, and how this model answers each

From [`../research/02-pain-points-switching-and-pricing.md`](../research/02-pain-points-switching-and-pricing.md) Part 3:

| Reason people won't pay | Our answer |
|---|---|
| "It's just static pages; hosting should cost nothing." | Static output deploys anywhere free (GitHub Pages, Cloudflare, Netlify). Cloud is optional convenience. |
| Multiple meters; unpredictable bill (per site + per user + per credit) | **One flat price per project**; unlimited editors and readers; fair-use limits published. |
| AI is billed twice (they already pay for an LLM) | Bring your own key or local model, free. Managed AI is optional and priced in **dollars per answer**, shown on the pricing page, no credit abstraction. |
| Basics paywalled (analytics, feedback, previews, PDF, rollbacks) | All free in the open-source core. |
| Seat limits punish collaboration | No seat prices anywhere. |
| Enterprise cliff for access control ("Contact us"; $12k → $40k jump) | Private docs, OIDC, SAML, JWT, audit log are free in the core. Enterprise price **has a published starting point and named drivers**. |
| Vendor-survival worry | Open source, plain files, Apache-2.0, pledge, LTS. Leaving is cheap, so staying is a choice. |
| Free OSS is good enough for developer-audience docs | It is, and stays so. We charge people who do not want to run it, or must have assurances. |

## 3. What is free (the open-source core, self-hosted)

Everything in [04-feature-list.md](04-feature-list.md) with Plan = **Free**: **169 of 179 features.** Highlights that competitors charge for:

| Competitors gate it | We include it free |
|---|---|
| Password-protected docs (Mintlify Pro), SSO/JWT (Mintlify Enterprise), Ultimate-tier access (GitBook), Enterprise (ReadMe) | Private docs, OIDC, SAML, JWT handoff, roles/audiences, audit log (ACC-*) |
| Analytics, reader feedback (Mintlify Pro), 7-day analytics on ReadMe starter, GitBook insights | First-party analytics, feedback, zero-result search, unanswered-question backlog (ANL-*, SRCH-08, AIR-05) |
| Preview deployments (Mintlify Pro), rollbacks and PDF export (Mintlify Enterprise), search filters (Mintlify Enterprise) | PR previews via CI recipes, Git-based rollback, PDF export, search filters (STU-08/11, EXP-01, SRCH-02) |
| AI assistant by credit (Mintlify), credit bundles (GitBook), $150 add-on (ReadMe) | Assistant with your own model, spend caps, no meter (AIR-*) |
| Seats and editors (GitBook per user; ReadMe extra admins) | Unlimited editors with roles (STU-06) |
| Agent features, partially gated or hosted-only | Per-page Markdown, llms.txt, MCP server (local and remote, private-capable, offline) (AGT-*) |

## 4. What is paid

### 4.1 Cloud: we run it for you (operations)

| Item | Feature ID | Why it is fair to charge |
|---|---|---|
| Hosted builds, global CDN, custom domains, PR preview hosting, one-click rollback, one honest status page | CLD-01 | Real infrastructure and on-call work |
| Managed AI inference at published prices | CLD-02 | Real model costs; optional |
| Per-tenant isolated origins and hardened multi-tenant runtime | CLD-03 | Real security engineering for running many customers |
| Org console: workspaces, billing, usage, audit-log retention | CLD-04 | Multi-tenant administration |
| Paid migration services | CLD-09 | People's time |

### 4.2 Enterprise: assurances and people

| Item | Feature ID | Why it is fair to charge |
|---|---|---|
| SOC 2 report, security questionnaire pack, DPA | CLD-05 | Audit cost and ongoing compliance |
| SLA, priority support, named success manager | CLD-06 | People; the research shows buyers value "the success team behind it" |
| Data-residency regions | CLD-07 | Dedicated infrastructure (a Redocly user saw $12k → $40k when it was added) |
| Bring-your-own-cloud managed deployment (2.0) | CLD-08 | Operating software inside the customer's cloud |
| Support and LTS-backport subscription for self-hosters | CLD-10 | Maintainer time on older versions |

### 4.3 Not charged, even on Cloud (so the story stays clean)

Editors and seats, readers, pages (within fair use), versions, locales, products, analytics, feedback, private docs, SSO/SAML, assistant with your own key, MCP, API reference, PDF, importers. If a self-hoster gets it free, a Cloud customer gets it free.

## 5. Cloud plan hypotheses (to validate; anchored to research)

**Rule (2026-12-06, from the project owner): no feature restrictions between self-hosted and Cloud.** Every plan below has every feature, including SSO, private docs, previews, rollbacks and custom domains. Plans differ only in capacity, support and assurances. (An earlier draft kept some features for higher plans, which contradicted §4.3.)

| Plan | Price hypothesis (per project) | Intended for | What differs (every plan has every feature) |
|---|---|---|---|
| **Self-host** | **$0** | Anyone | You run it |
| **Cloud Free** | **$0** | Open-source projects, trials | 1 project; community support; smaller fair-use limits on builds and bandwidth; managed AI **off** (bring your own key still works) |
| **Team** | **$49 / month** (two months free if billed yearly) | Startups and small teams | Larger limits, status page, standard support; managed AI budget of about $10/month in dollars (not credits) |
| **Business** | **$199 / month** | Growing companies | 99.9% uptime target, audit-log retention of 1 year, bigger managed AI budget (about $50), priority email support |
| **Enterprise** | **From $1,500 / month, published**; named price drivers (data residency, volume, SLA) | Security-reviewed organizations | SOC 2 report and DPA, 99.95% SLA, residency regions, dedicated support, BYOC (when available) |
| **Support for self-hosters** | **From $500 / month** | Companies that self-host and want a throat to choke | Priority support, LTS backports, architecture review |

**Why these numbers (anchors from the research):**
* Mintlify Pro: $450/mo billed annually or $540 monthly. ReadMe: $250/mo plus $150/mo for AI. GitBook: Ultimate $249/site/mo; one Ultimate site with one user is $3,132/year. Mintlify clones undercut at roughly $100–$200/mo. A product-launch line from a competitor: "We don't think every early stage startup should need to pay $300-$500 a month for beautiful docs." The $49 and $199 points are placed below the hosted incumbents and in line with the cheapest clones, with more included.
* A **project** is one docs workspace including its products, versions and locales (NAV-04), so multi-product companies are not charged per site as with GitBook.
* **Published limits** on page counts, bandwidth and builds (fair use) so there is no hidden meter; the numbers are set after measuring real costs in Phase 3.

### 5.1 Managed AI pricing rule
* Quote **dollars per answer** (for example "$0.0x per answer, we show the arithmetic"), not "credits".
* **Price = provider cost + a fixed, published margin**; shown by model.
* The reference to beat is Mintlify's 25 credits = $0.25 per assistant answer and 250 credits = $2.50 per Autopilot update. We will not publish our price until we have measured real token costs.
* A hard monthly cap with an email at 80% so there are never surprises. Unanswered questions are free, as an incentive to abstain rather than guess.

## 6. Does the money work? (illustrative arithmetic, not a forecast)

The question is how many paying projects it takes to fund the core team. The team cost is an **assumption** for illustration only.

| Assumed annual cost of the core team and hosting | Average revenue per paying project / month | Paying projects needed |
|---:|---:|---:|
| $1.0 M | $100 | about 833 |
| $1.0 M | $150 | about 556 |
| $2.0 M | $150 | about 1,111 |

Open-source projects usually convert only a small fraction of users to paid plans, so the number of free users must be many times larger. This is why growth channels (migration tools, benchmark proof, agent distribution) matter as much as pricing, and why the research points to **price-pressured startups and MkDocs refugees** as the first paying segments.

## 7. How we will test pricing before launch

1. **Willingness-to-pay interviews** (15–20, see [02-target-users.md](02-target-users.md) §8) using a price-sensitivity question and, separately, "what would you pay for?" to reveal what people value (hosting, SSO, assurances, AI).
2. **Fake-door pricing page** with the table above, variants A/B (flat vs "from"), measuring clicks to "Start".
3. **Design-partner pricing:** free Cloud during Beta in exchange for feedback; ask for a letter of intent at the proposed Team/Business prices.
4. **Unit-cost measurement:** hosting, bandwidth, builds, AI tokens per project from the Alpha hosted pilot, to set fair-use limits.

## 8. Revenue risks and mitigations

| Risk | Mitigation |
|---|---|
| Free self-host cannibalises Cloud | Cloud sells *not running it*; research shows convenience and assurance are what people pay for ("we're not trying to become documentation engineers") |
| Price too low to fund the team | Business and Enterprise tiers; support subscriptions; partnerships; measure early; the lean MVP keeps burn down |
| A large host resells the OSS code | Trademark, best operations, complete core so no "premium" to resell |
| Managed AI margins are thin or cause surprise bills | Hard caps, dollar pricing, optional; BYO key remains free |
| Enterprise buyers need features we give away | They pay for SOC 2, SLA, residency, and support, which they must buy from someone |

## 9. What we will never do

* Meter seats, sites or editors.
* Paywall a feature that runs on the customer's own server.
* Sell credits for AI answers.
* Hide enterprise pricing behind "Contact us" with no starting number.
* Move a shipped open-source feature behind a paid plan (see the pledge in [07-open-source-strategy.md](07-open-source-strategy.md)).
