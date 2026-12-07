# PLAN — open-source documentation platform (working name: MDX.new)

**Last updated:** 2026-12-06. **Status:** the MVP and open-source readiness are built (see [`PROJECT-STATUS.md`](PROJECT-STATUS.md)); not used in production and not published. Design tokens and prototypes are in `design/`, architecture in `architecture/`. Full detail in [`product/`](product/README.md); evidence in [`research/`](research/README.md).

## Goal
Build the best open-source alternative to Mintlify and GitBook: extremely fast, beautiful and customizable, feature-rich, developer-friendly, agent-native, self-hostable, easy to use.

## Decisions made (in the product definition)
* Four parts from one Apache-2.0 codebase: **Core** (CLI + build engine), **Server** (optional: private docs, AI assistant, MCP, analytics), **Studio** (visual editor over Git), **Cloud** (paid, hosted).
* No feature restrictions between self-hosted and Cloud (owner, 2026-12-06).
* Content is plain MDX in the user's Git repo (plain-files guarantee).
* Free = anything you can run yourself (169 of 179 features). Paid = Cloud operations and enterprise assurances only.
* MVP = Alpha + Beta = 80 features ≈ 198 engineer-weeks, reached through a thin **Preview** slice (21 features ≈ 57 engineer-weeks) first.
* The visual editor (highest-value feature) is deliberately **1.0**, not MVP: it needs a frozen content format first.

## Design: the brand kit (applied, 2026-12-06)
* The owner's brand kit decides the look: Geist Serif and Geist, navy and one blue on a light canvas, a two-ring mark. It is written up in [`brand/README.md`](brand/README.md) and replaces Marginalia; the research behind that stays in [`research/design/`](research/design/README.md).
* Applied to the published docs, the dashboard, the editor, diagrams, the project's own docs and the repository pictures. Tokens stay in `design/tokens/tokens.json`.
* Requirements that are checked: 50 KB JavaScript, 35 KB CSS and two preloaded fonts under 120 KB per page (a test), LCP 1.5 s and WCAG 2.2 AA (throwaway browser scripts; not in `pnpm check`).
* The mark was redrawn from the owner's screenshot. If the design tool can export the original vector file, use that instead.
* Not done: Safari, Firefox, real phones, screen readers, user testing; the prototypes in `design/screens/` still show an earlier style.

## Architecture (designed, 2026-12-06)
* Lives in [`architecture/`](architecture/README.md). Modular monolith in TypeScript; static-first publishing; SQLite or Postgres; own build engine and search index; MCP and bring-your-own-model agents.
* Two bets need Phase 0 proof: the Sätteri compiler and writing our own search index. Fallbacks are named.
* Needs the owner: fix three design-versus-product conflicts (versioning, `nav.json`, settings storage), and decide whether to move a minimal access token into Beta (`architecture/10-validation-and-open-issues.md` §3 to §5).
* Design follow-up: emit a Tailwind v4 theme from the tokens (the current preset is v3-style).

## Next steps
1. **Owner:** create the GitHub organization and an empty repository (notes in `launch/GITHUB-SETUP.md`, kept off GitHub), then send the address so the history can be pushed.
2. **Owner:** look at the new design and say what to change. Then test it on real phones, Safari, Firefox and a screen reader.
3. **Owner, before publishing:** repository address; a private contact for `CODE_OF_CONDUCT.md`; turn on GitHub's private vulnerability reporting; name, trademark and domains.
4. Then the "first release" list in [`ROADMAP.md`](ROADMAP.md).

## Open risks to watch
Scope vs capacity (565 engineer-weeks total), performance claim unproven, editor fidelity, willingness to pay untested, maintainer burnout. Register in `product/09-roadmap.md` §7.

## Keep updated
Update this file and `CLAUDE.md` whenever a decision changes. Scored feature data lives in `product/data/features.csv`.
