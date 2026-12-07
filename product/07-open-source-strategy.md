# 07 — Open-source strategy

The research gives three lessons that shape everything below:

1. **Trust is the product.** Users who left hosted vendors cite lock-in, surprise bills and breaches. Users of open-source tools worry about stalled releases (Nextra: no release in about 12 months), long-open requests (versioning since 2020), and "is this going to last?" about small clones. The open-source strategy is how we earn trust before we ask for money.
2. **Copying is cheap, credibility is not.** Mintlify look-alikes exist; the largest has 826 ★ against Fumadocs' 13.8k and Docusaurus' 66.9k. Open code alone is not a moat; **governance, longevity, and who maintains it** are.
3. **Votes are visible.** The strongest evidence in the research is public reactions on GitHub issues. We should run our own roadmap the same way, in the open.

---

## 1. What is open, and what is not

| Open source (Apache-2.0) | Not open source (kept small, and only operations) |
|---|---|
| Core (build engine, CLI, theme, components), Server, Studio, importers, MCP server, plugin API, templates, our own docs, benchmarks and the benchmark harness, threat model, policies | Cloud operations code only: multi-tenant orchestration, billing, abuse and fraud tooling, internal runbooks, and SOC 2 evidence tooling |

**The fence rule:** *if a customer could build it by running our open-source code on their own servers, it is open-source and free.* Cloud code exists only for things a self-hoster does not need (running thousands of customers' sites safely and billing them). We publish this rule and the list of what is in the closed repo.

**Anti-rug-pull commitments (written into the repo's `GOVERNANCE.md`):**
* No relicensing of released versions to a more restrictive license.
* No moving a shipped self-hostable feature behind a paid plan. Features may be added to Cloud-only *operations*, never subtracted from the open core.
* No contributor license agreement that allows relicensing; use the **Developer Certificate of Origin (DCO)** sign-off instead.
* A plain-files export guarantee (EXP-02): your content is always MDX in your repo.
* Telemetry is opt-in and documented (OPS-09).

## 2. License decision

**Decided (2026-12-06, by the project owner): Apache-2.0.** This replaces the earlier MIT recommendation.

| Option | For | Against | Verdict |
|---|---|---|---|
| **Apache-2.0** | Express patent grant; says plainly that the name is not licensed; enterprise-friendly. | Longer than MIT; less usual among documentation tools. | **Chosen** |
| MIT | Matches the leaders (Docusaurus, Nextra, VitePress, Starlight, Fumadocs, Scalar are MIT). | No express patent grant. | Not chosen |
| AGPL / GPL | Prevents closed hosted forks. | The editor projects that chose GPL/AGPL (Gramax 633 ★, Gitwonk 579 ★) stayed in the hundreds of stars (weak signal, one data set); many companies ban AGPL. | Not recommended |
| Source-available (BSL, FSL, Elastic) | Protects the hosted business. | Not open source; contradicts "open-source alternative" and the trust promise; users in the research explicitly doubted "open source" claims (Context7 #824). | **Rejected** |

**Risk accepted:** with a permissive licence, a vendor can host our code. Our defence is not the licence but (a) the name, (b) being the best-run host with the most trusted brand, (c) shipping faster than a fork can, (d) the promise in [`GOVERNANCE.md`](../GOVERNANCE.md) that the self-hosted product is complete, so there is no "premium" to resell, and (e) community goodwill.

**Name and brand:** the licence covers the code, not the name. Whether to register a trademark and publish a naming policy is still open, and so is the name itself (see [09-roadmap.md](09-roadmap.md) Phase 0).

## 3. Governance

| Stage | Model | Triggers to move on |
|---|---|---|
| **Day 0 → Preview** | Founding maintainers decide (benevolent-dictator style) but **everything in public**: issues, PRs, roadmap, design docs. | Preview ships |
| **Alpha → 1.0** | **Maintainer council** (3–7 people, at least 2 not employed by the company), written decision rules, RFC process for anything that changes the content format, config, plugin API or CLI. Code of Conduct in force from day 1. | 10+ regular external contributors |
| **After 1.0** | Explore a neutral home (a foundation) if adoption supports it, and publish the criteria. Docusaurus, Nextra and Starlight are each tied to one company; a neutral home is a differentiator for risk-averse buyers. | Revenue and contributors diversify |

**RFC process:** a short template (problem, evidence, alternatives, impact on the seven promises, compatibility), a two-week comment period, decision recorded in the repo. Community members can vote with reactions; maintainers decide, with reasons.

**Contribution rules:** DCO sign-off; CODEOWNERS per package; required review; CI includes performance budgets, accessibility checks, link checks and tests so reviewers do not re-check basics.

## 4. Release and compatibility policy (from the "treadmill" evidence)

* **Semantic versioning** with a published list of what counts as public API: the content format, config schema, plugin API, CLI flags, theme tokens and slots.
* **LTS:** each major gets at least **18 months** of security and critical-bug fixes after the next major ships (proposed). Minor releases monthly, patches as needed.
* **Deprecation:** two minor releases of warnings plus a codemod (`docs upgrade`) before removal.
* **Do not couple to a host framework's release cycle.** The research found Nextra waiting on Next.js security updates and edge-runtime breakage in Fumadocs/Starlight. Our output is static HTML plus small islands; server pieces use thin adapters (OPS-06).
* **Dependency minimalism** and an SBOM (OPS-07) so security PR noise stays low (Docusaurus #12750).

## 5. Repository shape (conceptual, no code)

One public monorepo with independently versioned areas: **core** (build, CLI, content pipeline), **theme** (tokens, presets, components), **server** (auth, search API, assistant, MCP, analytics), **studio** (editor), **importers**, **plugins and adapters**, **templates**, **benchmarks**, and **docs** (our own site, built with the product). Separate repos only for things with a different release cadence (website, Cloud operations).

## 6. Growth plan: how an open-source project actually gets used

The channels below follow where the research found switchers and demand.

| Channel | Tactic | Research basis |
|---|---|---|
| **Migration-led** | "Leaving Mintlify / GitBook / MkDocs" landing pages with the importer, a checklist, and a real before/after; ride the Material for MkDocs end-of-life (2027-05-05) and the Zensical transition | Switching table; MkDocs EOL; clone ecosystem advertises compatibility |
| **Proof, not claims** | Public, reproducible benchmark dashboard against Docusaurus, Starlight, Fumadocs, VitePress, Zensical | Docusaurus build pain; vendor "alternatives" pages distrusted |
| **Dogfood** | Our docs, blog and changelog are built with the product; open the docs repo; show its bundle size and build time | Developers judge a product by its docs |
| **Honest comparison pages** | Sourced, dated, with an "errors? tell us" link; includes where competitors win | Research found competitor-written "alternatives" pages untrustworthy |
| **Agents as distribution** | Our docs expose MCP and one-click install buttons; templates include AGENTS.md; present at agent-tool communities | Context7's demand, HN doubts on `llms.txt` (measure and publish what works) |
| **Templates and showcase** | Starter templates for API product, SDK, open-source library, internal platform; a showcase of real sites | Easy-to-start promise |
| **Content** | "How we got 10,000 pages to build in under a minute", "Why docs MCP should work offline", security write-ups | Hacker News interest in engineering posts (Mintlify's 411-point post) |
| **Contributor funnel** | Label small quality-of-life items from the research (e.g., code-wrap toggle, heading anchors, click-to-zoom) as `good first issue` with the original request linked | 45 QoL items are naturally small |

**Disclose affiliation** on Reddit and Hacker News. The research flagged founder-promo replies as a source of distrust.

## 7. Security as a published practice

* `SECURITY.md`, a disclosure address, a coordinated disclosure timeline, and `security.txt` before Preview (SEC-04).
* **One public status page** and honest incident write-ups (the GitBook breach produced three inconsistent status pages and angry threads).
* Public threat model for MDX handling, Studio, Server, and MCP.
* Third-party audit before Cloud GA; results summarised publicly.
* Treat docs as an **injection surface for agents** (AGT-12): label provenance and sanitise tool output.

## 8. Funding and sustainability

Open source dies from maintainer burnout and unclear money. The plan:

1. **Cloud subscriptions** (flat per project) fund core development. Target: cover the core team's cost within about 12 months of Cloud GA.
2. **Support and LTS subscriptions** for self-hosting companies (CLD-10).
3. **Enterprise assurances** (SOC 2, SLA, residency) for companies that must buy them (CLD-05..07).
4. **Sponsorships** via GitHub Sponsors or Open Collective for contributors.
5. **Transparency:** a public page with revenue sources, headcount funded, and how decisions are made.

See [08-free-vs-paid.md](08-free-vs-paid.md) for pricing hypotheses.

## 9. Open-source health metrics (what we watch, instead of star counts)

| Metric | Why it matters |
|---|---|
| Median time to first response on issues and PRs | Users complained that feedback "is sent to developers" but they "do not believe it" |
| Share of merged PRs from outside the core team | Sign the project is not a one-company job |
| Release cadence vs promise (monthly minor, LTS honoured) | Nextra/VitePress stalls hurt trust |
| Issues closed vs opened per month; age of oldest top-voted issue | Docusaurus #2961 open since 2020 is the cautionary tale |
| Successful migrations (importer runs reported, opt-in) | Core to the wedge |
| Active docs sites (opt-in telemetry or public showcase) | Real adoption |

## 10. Risks specific to the open-source strategy

| Risk | Likelihood | Mitigation |
|---|---|---|
| A hosting company resells our code | Medium (MIT allows it) | Trademark, best operations, complete open core so no premium to resell, community |
| Maintainer burnout / bus factor | High for a small team | Council governance, contributor ladder, documented decisions, funding plan |
| Clone fragmentation (forks of ours) | Low–medium | Move fast, accept contributions, make the plugin API the extension point |
| Feature creep from contributors | Medium | RFC process and the three tests in 06 §5 |
| Legal trouble from compatibility work | Low | Clean-room, public-docs-only, no copying of code, templates or branding (IMP-07) |
| Naming conflict | Medium | Trademark and domain search in Phase 0 before any public launch |

## 11. Decisions that need the owner's confirmation

| # | Decision | Recommendation |
|---|---|---|
| D1 | License | MIT (Apache-2.0 acceptable) |
| D2 | Contribution model | DCO, no CLA |
| D3 | Product name and trademark | Run availability and trademark search in Phase 0 |
| D4 | Closed Cloud-ops repo scope | Only multi-tenant operations, billing and abuse tooling |
| D5 | LTS length | 18 months |
