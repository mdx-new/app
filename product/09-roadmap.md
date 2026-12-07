# 09 — Development roadmap

The roadmap is built from the scored feature list ([04](04-feature-list.md)), the MVP scope ([05](05-mvp.md)) and future releases ([06](06-future-features.md)). Effort numbers are planning estimates from the feature data; calendar dates are projections that depend on team size, which is the biggest unknown.

---

## 1. The honest headline

The **MVP is about 198 engineer-weeks**. How long that takes depends almost entirely on how many people build it:

| Milestone | Cumulative engineer-weeks | **3 people** | **5 people** | **8 people** |
|---|---:|---:|---:|---:|
| Phase 0 done (foundations) | n/a (6 weeks) | month 1.4 | month 1.4 | month 1.4 |
| **Preview** (fast, beautiful static core, dogfooded) | 57 | month 7.7 | **month 5.1** | month 3.7 |
| **Alpha** (all Alpha features, importers, QoL pack) | 115 | month 14.0 | **month 9.0** | month 6.1 |
| **Beta = MVP** (Server, versioning, private docs, AI, MCP, OpenAPI) | 198 | month 23.2 | **month 14.5** | month 9.6 |
| **1.0** (Studio, Cloud, analytics, drift, remaining importers) | 396 | month 44.9 | **month 27.5** | month 17.7 |
| **1.x** (depth, enterprise assurance) | 508 | month 57.3 | month 34.9 | month 22.3 |

*Assumptions:* 70% of each person's time is productive engineering (the rest is review, support, meetings, interviews); Phase 0 adds 6 weeks before building; months are 4.33 weeks; effort buckets S=1, M=3, L=6, XL=12 engineer-weeks assume reuse of mature open-source libraries (Shiki, Pagefind-class search, a Scalar-class OpenAPI renderer, standard OIDC/SAML libraries, Mermaid, remark/rehype). Not counted as upside: AI-assisted engineering, which could meaningfully shorten some tasks, and outside contributors, who should take many of the small quality-of-life items.

**What this implies for decisions:**
* A **3-person team** cannot reach the MVP in under two years. Do not attempt the full list with fewer than 5 people; or accept a lean path (below).
* **5 people** reach a usable public Preview in about five months and the MVP in about fourteen. This is the baseline plan.
* **8 people** (or 5 plus funded contributors) reach the MVP in about ten months and are the only configuration that makes the **MkDocs end-of-life window (2027-05-05)** realistic for a Preview with the MkDocs importer.
* The **lean MVP** in [05-mvp.md](05-mvp.md) §6 saves 26 engineer-weeks (about 7–8 weeks for 5 people).

## 2. Recommended team (for the baseline plan)

| Role | Owns | Phase focus |
|---|---|---|
| **Tech lead / build engine** | Content pipeline, incremental build, plugin API | Phase 0–2 |
| **Performance / compiler engineer** | MDX compile, islands, memory, benchmarks | Phase 0–2 |
| **Design engineer** | Theme, tokens, components, accessibility | Phase 1–3 (plus a part-time product designer) |
| **Full-stack engineer (server)** | Server mode, auth, search API, assistant, MCP, retrieval core | Phase 3 onward |
| **Developer-experience and migration engineer** | CLI, importers, templates, docs, community, benchmarks harness | All phases |
| *Later:* 2 engineers for **Studio**, 1 for **Cloud/infra**, a part-time **security** reviewer | | From Beta |

## 3. Phases

### Phase 0 — Foundations and validation (6 weeks)
Goal: remove the biggest uncertainties **before** writing product code. This is the only phase that is not feature work.

| Workstream | Output | Gate (continue / change course) |
|---|---|---|
| **Performance spike** | Baseline benchmarks of Docusaurus, Starlight, Fumadocs, VitePress and Zensical at 1k and 10k pages (cold build, incremental rebuild, memory, page weight); a prototype pipeline | Prototype is ≥ 5× faster than Docusaurus on 10k-page incremental builds. If under 2×, rethink the engine before continuing. |
| **Security model spike** | Written rules for MDX handling (no server-side evaluation of untrusted content), origin isolation plan, token scopes | Reviewed by an external security engineer |
| **Content-format and config spec** | MDX conventions, front matter schema, folder-meta schema, versioning model, access-rule syntax | Spec is stable enough to import a real Mintlify site and a real MkDocs site on paper |
| **Customer discovery** | 15–20 interviews, fake-door page, 5 migration dry-runs (see [02](02-target-users.md) §8) | At least half of segment 1–2 interviewees say flat pricing, private docs and agent-readiness would change their choice |
| **Decisions** | License, name and trademark search, domains, governance docs (D1–D10 below) | All recorded in the repo |
| **Design language** | Two preset directions, token naming, component list | Design partners react positively to a prototype |
| **Repo and CI** | Monorepo, CI with benchmark and accessibility gates, contribution docs | CI green on the empty skeleton |

### Phase 1 — Preview (57 engineer-weeks)
Scope: the 21 features in [05-mvp.md](05-mvp.md) Step 1 (core content, tokens, Tailwind, default design, folder navigation, incremental builds, static islands, local search, `.md` and llms.txt output, link checker, init command, plain-files guarantee, LTS policy).
**Public moment:** announce the Preview, publish the benchmark, open the repo, start the design-partner program. Our own docs run on it.
**Exit:** see [05-mvp.md](05-mvp.md) §7. **Stretch for the MkDocs window:** add IMP-04 (3 weeks) to Preview if staffing allows.

### Phase 2 — Alpha (58 more engineer-weeks; 115 cumulative)
Scope: the rest of the Alpha features: quality-of-life pack, slots/eject, Mintlify and MkDocs importers with report and redirects, agent files (skill.md, AGENTS.md, copy-for-LLM, offline CLI), security baseline, plugin API.
**Public moment:** "Migrate from Mintlify / MkDocs in one command" campaign with case studies from design partners.
**Gate:** importers pass on 10 public repos; performance targets met on reference machines.

### Phase 3 — Beta = MVP (83 more; 198 cumulative)
Scope: Server mode runtime, private docs (password, magic link, OIDC, audiences, access propagation to search/assistant/MCP/llms.txt), single-source versioning, OpenAPI reference, assistant with bring-your-own model, MCP (local + remote), offline bundle, GitBook importer.
**Public moment:** the ten-minute demo ([05](05-mvp.md) §3); security review published.
**Gate:** hypotheses H1–H6 evaluated; decide whether to start Cloud or deepen the core.

### Phase 4 — 1.0 (198 more; 396 cumulative) in four blocks

| Block | Scope | Engineer-weeks | Order |
|---|---|---:|---|
| **4a Studio** | Visual editor with Git round-trip, local mode, nav editor, media library, roles, preview deployments, rollback, suggest-edit | 37 | First, with the content format frozen |
| **4b Cloud and access** | Managed Cloud (hosting, previews, rollbacks, isolated origins, managed AI), JWT, SAML/SCIM, scoped tokens, audit log, least-privilege Git access | 34 | Parallel with 4a if staffed |
| **4c Insight and quality** | Analytics, feedback, weekly gap digest, zero-result log, agent traffic, prose/API-parity/stale-page checks, drift detector, provenance, accessibility and performance budgets | 42 | After Cloud pilot |
| **4d Reach and polish** | Multi-product workspaces, blog/changelog, landing blocks, "try it" playground, code samples, i18n basics, PDF, remaining importers, runtime adapters, snippets, social cards, upgrade command | 85 | Ongoing, community-assisted |

**1.0 gate:** stable content format and plugin API; external security audit completed; Cloud paying customers; public roadmap and funding page live.

### Phase 5 — 1.x and beyond (112 + 24 + 33)
Collaboration, AI translation, evaluation harness, anti-slop linter, code-sample runner, SDK reference, enterprise assurances, then 2.0 and Explore items on pull from partners.

## 4. Timeline at a glance (baseline: 5 people)

```
Month  0    3    6    9    12   15   18   21   24   27   30
       |----|----|----|----|----|----|----|----|----|----|
P0     ██
P1       ██████ Preview ★                                    (month ~5)
P2             █████████ Alpha ★                             (month ~9)
P3                       ███████████████ Beta/MVP ★          (month ~14.5)
P4a                                      █████ Studio
P4b                                           █████ Cloud + access
P4c                                                ██████ insight/quality
P4d                                                      ████████████ reach  → 1.0 ★ (~27.5)
```
★ = public milestone. With 8 people every bar is roughly 40% shorter.

## 5. Dependencies and the critical path

1. **Content format spec** → build pipeline → theme → importers → Studio (the editor needs a frozen format).
2. **Retrieval core (AGT-04)** → site search in Server mode → assistant → MCP → offline bundle. One core serves all four.
3. **Server runtime (OPS-10)** → auth (ACC-01/02) → **access propagation (ACC-05/06, SRCH-05)** → private MCP and assistant. Do not ship any private-content feature before access propagation: a leak through search or AI is the worst-case failure.
4. **Single-source versioning (VER-01)** → version-aware search, assistant, MCP, llms.txt (VER-04) → snapshot option, cross-version redirects.
5. **Plugin API (ECO-01)** and **semver/LTS policy (OPS-04)** gate the community ecosystem and must be stable before external plugins are encouraged.
6. **Studio** also depends on Git integration and a restricted component vocabulary (STU-01/02).

## 6. Success metrics by phase

| Phase | Metric | Target (proposed) |
|---|---|---|
| Phase 0 | Interview signal; spike result | Gates in §3 |
| Preview | Design partners signed; repo stars are *not* a metric | 5+ partners; benchmark published and independently reproduced once |
| Alpha | Real sites migrated; time to first page | 10 migrations; median under 30 minutes for a Mintlify or MkDocs site |
| Beta | Production sites using Server mode; MCP/`.md` share of traffic; assistant "I don't know" rate | ≥ 10 production sites; ≥ 10% agent-origin requests on half of partner sites |
| 1.0 | Paying Cloud projects; Studio weekly editors; external contributor share | Funding the core team within 12 months of Cloud GA; ≥ 25% of merged PRs from outside the team |
| Always | Median first-response time; issue age; release cadence | Per [07](07-open-source-strategy.md) §9 |

## 7. Risk register

| # | Risk | Likelihood | Impact | Mitigation | Early warning |
|---|---|---|---|---|---|
| R1 | Scope exceeds capacity (179 features, 565 engineer-weeks) | **High** | High | Phase gates; lean MVP; scope levers in [05 §6](05-mvp.md); contributors take small items | Preview slips by more than 4 weeks |
| R2 | The performance claim is not reachable | Medium | **High** (core promise) | Phase 0 spike with explicit gate; benchmark in CI | Spike under 2× |
| R3 | Visual editor corrupts MDX / low fidelity | Medium | High | Restricted vocabulary; round-trip property tests; freeze format first | Round-trip diffs in dogfooding |
| R4 | Bring-your-own-model is too hard for non-technical buyers | Medium | Medium | Managed AI on Cloud; clear setup flows; H5 test | Partner onboarding stalls |
| R5 | `llms.txt`/MCP adoption by agents stays low | Medium | Medium | Measure traffic (AGT-07); never position on llms.txt alone; lean on `.md`, search and MCP; evals (EXPL-01) | Agent traffic under 3% |
| R6 | Mintlify, GitBook or Docusaurus close the gap (price cuts, AI, v4) | Medium | Medium | Compete on structure (no meters, self-host, trust), not one feature | Competitor announces free analytics/private docs |
| R7 | Security incident in our own product | Low–Medium | **Very high** | SEC-* baseline, external audit, small attack surface, no server-side MDX eval | Any CVE |
| R8 | Legal or brand dispute over compatibility or name | Low–Medium | Medium | Clean-room importers, public-docs only, trademark search in Phase 0 | Takedown or cease-and-desist |
| R9 | Maintainer burnout / bus factor | High | High | Governance, council, funding, documented decisions | Review latency rising |
| R10 | Revenue does not cover the team | Medium | High | Pricing tests, Cloud after Beta only if H1–H3 hold, support subscriptions | Low conversion in pilots |

## 8. Decisions to record in Phase 0 (owner's confirmation needed)

| # | Decision | Recommendation | Deadline |
|---|---|---|---|
| D1 | License | **Decided: Apache-2.0** (2026-12-06) | Done |
| D2 | DCO, no CLA | Yes | Week 2 |
| D3 | Name, trademark, domains | Search and register | Week 4 |
| D4 | Team size and funding | At least 5, ideally 8 | Week 1 |
| D5 | Render model | Static HTML with islands; server only as adapter ([10](10-technical-direction.md)) | Week 6 (spike) |
| D6 | Implementation language(s) for the hot path | Decide from the benchmark, not preference | Week 6 |
| D7 | LTS length | 18 months | Week 4 |
| D8 | Cloud timing | After Beta, if H1–H3 hold | Beta gate |
| D9 | Initial Git providers for Studio | GitHub, then GitLab | Phase 4 start |
| D10 | Reader-AI default provider list | OpenAI, Anthropic, Google, OpenAI-compatible, local | Phase 3 start |

## 9. How the roadmap stays honest

* **Public roadmap with votes.** GitHub Discussions, ranked by reactions, the same signal used in the research.
* **Quarterly re-estimate.** Replace planning buckets with actuals; update the table in §1.
* **Evidence re-check each quarter.** Re-run the research searches (issues by reactions, pricing pages, HN threads) and update [`../research/`](../research/README.md); competitors will change (Docusaurus v4, Zensical, Mintlify and GitBook pricing).
* **Kill criteria.** If H1 or H2 fail at the Alpha gate, stop feature work and fix the foundation; do not add features on a failed premise.
