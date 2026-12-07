# MDX.new — project context

## What this is
An **open-source documentation platform** (working name MDX.new) meant to be the best open-source alternative to Mintlify and GitBook: extremely fast, beautiful and customizable, feature-rich, developer-friendly, agent-native, self-hostable, easy to use.

Stage: **MVP built, open-source readiness done, Marginalia design applied, not yet published or used in production** (December 2026). See `PROJECT-STATUS.md`.

## Current phase
Milestones 1 to 14 are built. The owner sent design research (`research/design/`, 2026-12-06) and it has been applied to the published docs, the dashboard and a new editor. Next: the owner's reaction to the design, then testing in Safari, Firefox, real phones and screen readers. Run `pnpm check` after each change and keep `PROJECT-STATUS.md` current. **Git:** on 2026-12-06 the owner asked to publish the project on GitHub with the whole folder public (research and strategy included), which replaced the earlier "no Git" choice. Work on a branch and open a pull request; see the global rules. Commits are signed off.

## Where things are
| Folder / file | Contents |
|---|---|
| `research/design/` | **The owner's design research, the blueprint for the look** (platform studies, patterns, measurements, screenshots). Start at its `README.md`. |
| `research/` | Market research: Mintlify, GitBook, ReadMe, Docusaurus, Fumadocs, Nextra, VitePress, Starlight, MkDocs/Zensical, Context7. Start at `research/README.md`. Main deliverable `research/05-top-30-opportunities.md`; sources and limits in `research/06-sources.md`. |
| `product/` | **Product definition.** Start at `product/README.md`. Vision (01), users (02), differentiation (03), scored feature list (04), MVP (05), future features (06), open-source strategy (07), free vs paid (08), roadmap (09), technical direction (10). Scored data: `product/data/features.csv`. |
| `design/` | **Design system and nine interface prototypes.** Open `design/index.html`; read `design/README.md`. Tokens in `design/tokens/tokens.json` (source of truth; run `python3 design/tools/build-tokens.py` then `check-contrast.py`). Docs 01–07 cover direction, foundations, motion and responsive, components, interfaces, copy and QA. |
| `architecture/` | **Technical architecture** (design only, 2026-12-06). Start at `architecture/README.md`. Overview (01), technology selection (02), monorepo (03), content (04), database (05), API (06), agents (07), permissions and security (08), self-hosting (09), validation, conflicts and sources (10). |
| `brand/` | Logo files, colours, type and writing voice. |
| `PLAN.md` | Short plan, decisions made, next steps. |
| `PROJECT-STATUS.md` | **What is built and verified**, per milestone and per MVP feature. |
| `apps/`, `packages/` | The product code (TypeScript, pnpm workspace). |
| `README.md`, `CONTRIBUTING.md`, `GOVERNANCE.md`, `ROADMAP.md`, `SECURITY.md` | Public-facing community files. `tooling/repository.test.ts` keeps their links and the settings list true. |
| `compose.yaml`, `deploy/` | Docker setup and reverse proxy examples. User guides in `apps/docs/docs/`. |

## Key decisions (made in the product definition; reversible unless noted)
* **Licence: Apache-2.0** (owner's preference, 2026-12-06). **No feature restrictions between self-hosted and Cloud.**
* **Four parts, one codebase:** Core (CLI + build engine), Server (optional: private docs, AI assistant, MCP, analytics), Studio (visual editor over Git), Cloud (paid hosted).
* **Plain files in the user's Git repo** are always the source of truth (plain-files guarantee).
* **Free = anything you can run yourself** (169 of 179 features). **Paid = Cloud operations + enterprise assurances only** (hosting, SOC 2, SLA, residency, support). No seat, site or credit meters. Prices in `product/08-free-vs-paid.md` are untested hypotheses.
* **MVP = Alpha + Beta = 80 features ≈ 198 engineer-weeks**, reached via a **Preview** slice first (21 features ≈ 57 engineer-weeks). The visual editor is **1.0**, deliberately after the content format is stable.
* Reader AI is **bring-your-own-model** with abstention and citations; docs MCP is **self-hostable, versioned, private-capable, offline-capable**. `llms.txt` is built but measured (unproven).
* AI authoring is **propose, never auto-publish**, with provenance.
* **Design direction: Marginalia** (from `research/design/`, supersedes "the proofreader's desk"). Paper and ink surfaces, rules instead of boxes, a short accent rule before section headings, margin notes, 66 to 72 characters per line, Atkinson Hyperlegible Next and Commit Mono, light accent `#B03915`, dark `#FF9873`. Speed budgets (LCP 1.5 s, 50 KB JavaScript, 35 KB CSS, 2 fonts of 120 KB) and WCAG 2.2 AA are requirements. The accent marks what needs a person or the single forward step. Signature: **provenance pips** in a proof margin (dashed = agent draft, half = person edited, solid with check = verified, warning ring = stale). 4px grid, 13px app text, 17px/1.6 reading text. Light and dark both complete. Framework-free `ds-` CSS classes plus a small JS file; a Tailwind preset is generated from the same tokens. Sample data is the fictional company "Kestrel".

## Technical decisions (from `architecture/`; proposed, reversible, nothing prototyped)
* **Modular monolith:** one Node (≥24, ship 26) + Hono Server with enforced module boundaries; builds that run repository code are isolated. SQLite default, Postgres optional, **Kysely** (not an ORM), Better Auth behind an `identity` module, DB-backed job queue (no Redis), content-addressed storage on disk or S3.
* **Content:** own TypeScript build engine; **Sätteri** compiler with a unified/remark fallback; default **data mode** that never executes MDX; published pages are static HTML with no framework runtime; app is a React + Vite SPA.
* **Search:** own sharded static BM25 index with typo tolerance, partitioned by version, language and access label; fallback Pagefind + SQLite FTS5.
* **Agents:** MCP SDK v2 (spec 2026-07-28), read-only tools; AI SDK 7 with explicit providers only (string model IDs route to Vercel's gateway); agents have no publish path.
* **Editor (1.0):** Tiptap/ProseMirror + CodeMirror with source-preserving save.
* **Two bets to confirm in Phase 0:** the compiler and the own search index.

## Open decisions (need the owner)
Team size and funding (the biggest schedule driver: MVP ≈ month 14.5 with 5 people, ≈ month 9.6 with 8), name/trademark/domains, DCO vs CLA, whether to proceed after Phase 0 gates, Cloud timing. See `product/09-roadmap.md` §8.

## Caveats to remember
* Research is secondary only: no interviews; willingness to pay untested.
* Effort estimates, performance budgets and prices are the assistant's judgment, not measured or sourced.
* G2/Capterra were bot-blocked: review quotes are snippets only. Vendor "alternatives" blogs and founder promo replies were used for prices only.
* Prices, star counts and vote counts are a late-2026 snapshot; re-verify before public claims.
* Importer/compat work must use public formats only (clean-room); no copying proprietary code or branding.
* The product's design is checked in headless Chrome only. `design/screens/` are older prototypes in the previous style; the tokens are current. Contrast script: 0 pairs below 4.5:1. **Not** tested with screen readers, real devices, Safari or Firefox, or users. Desktop controls are 28–32px (44px below 720px). `design/screenshots/_wip/` is a scratch folder (about 26 MB) that is safe to delete.
* Never invent contact addresses, repository URLs or domains in public files; the owner has not provided them.
* Docker is run with colima (stopped by default); `docker compose` is not installed on this Mac.
* Architecture: no spikes or benchmarks run; effort not re-estimated. Design screens conflict with the product docs on versioning, `nav.json` and where settings live (`architecture/10-validation-and-open-issues.md` §3); not yet fixed.
* Feature-scoring script lived in the session scratchpad (not saved); the CSV is the source of truth now.

## Working rules for this project
* Keep this file and `PLAN.md` updated as decisions change.
* Cite original sources with URLs for any new research claim; mark snippet-only evidence.
* Never publish `.env`, `data/` or `launch/` (the owner's private setup notes; Git ignores all three).
* Code layout: `apps/` (cli, server, studio, docs) and `packages/`; see `architecture/03-monorepo.md` and the differences listed in `PROJECT-STATUS.md`.
