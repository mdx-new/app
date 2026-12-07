# mdx.new: documentation-platform design research

> Research only. No code was written or implemented. Compiled 2026-12-06 for **mdx.new**, a premium open-source documentation platform positioned as an alternative to GitBook and Mintlify.

## Index
| File | What's inside |
|---|---|
| [`platforms/gitbook.md`](platforms/gitbook.md) | GitBook deep dive: UI, layout, typography (measured), search and AI, blocks, API reference, customization limits, a11y, perf, strengths, complaints |
| [`platforms/mintlify.md`](platforms/mintlify.md) | Mintlify deep dive: same structure, plus themes, components, API playground, security history |
| [`platforms/open-source-frameworks.md`](platforms/open-source-frameworks.md) | Docusaurus, Nextra, Fumadocs, Starlight compared |
| [`platforms/api-reference-tools.md`](platforms/api-reference-tools.md) | Stripe, ReadMe, Scalar, Redoc/Redocly, Supabase API references |
| [`platforms/company-docs-inspiration.md`](platforms/company-docs-inspiration.md) | Vercel, Linear, Tailwind, Supabase, Clerk, React, MDN, Stripe, Claude Platform |
| [`measurements.md`](measurements.md) | Measured typography, performance and axe-core accessibility for 39 pages |
| [`user-sentiment.md`](user-sentiment.md) | What users love and hate (Reddit, HN, G2, GitHub), pricing, lock-in, security incidents |
| [`opportunities.md`](opportunities.md) | Gap and opportunity analysis: where mdx.new can win |
| [`design-patterns.md`](design-patterns.md) | Reusable pattern library (header, sidebar, TOC, callouts, cards, steps, tabs, code, search, AI, feedback, versioning, API pages) |
| [`recommendations.md`](recommendations.md) | Prioritized recommendations: type scale, spacing, color and theming, WCAG targets, performance budgets, the original "Marginalia" visual direction |
| [`references.md`](references.md) | Every URL used |
| [`screenshots/INDEX.md`](screenshots/INDEX.md) | 130 screenshots across 18 folders |
| `data/measurements.json` | Raw measurement data |

## Executive summary
The two leaders win on different axes. **GitBook** wins on authoring for non-developers: a calm block editor, structural search and agent-ready output. **Mintlify** wins on a gorgeous default and developer workflow: MDX in Git, rich components and a strong API playground. Both lose on the same things. **Pricing scales by site, seat or AI credit.** **Customization is constrained**: GitBook bans custom CSS and layout and forces its badge, while Mintlify sites all look like Mintlify. **Editor reliability** draws complaints. **Security incidents** have hit both (Mintlify 2024 and 2025, GitBook 2026). Open-source frameworks fix lock-in but bring slow builds, upgrade breakage and no visual editor.

Our measurements show the **whole field under-delivers on reading quality and accessibility**. The median prose line is ~97 characters (27 of 32 pages exceed the 75-character comfort ceiling). Body text clusters at 15–16 px in near-identical neo-grotesques. **29 of 35 pages failed automated WCAG A/AA checks.** Performance ranges from Starlight's 30 KB of JS to multi-megabyte bundles.

mdx.new's opening is to be **the docs platform with the best reading experience, measurably**: typographic discipline, enforced accessibility and a strict performance budget. It should pair that with **brand-native theming** (tokens and layout slots, not a house look), a **lossless local-first MDX editor**, a **Stripe-grade API reference**, a complete but unobtrusive **agent surface**, an **OSS core with flat pricing**, and **security by architecture**. The proposed visual direction, **"Marginalia"**, borrows from typeset technical manuals: paper-and-ink surfaces, a margin rail with sidenotes, rules instead of boxes, and code "slips". It avoids the blueprint-grid, gradient and black-Geist looks competitors share.

## Top 10 findings
1. **Measure is too long almost everywhere.** The median is ~97 chars/line. GitBook runs 88–103, Mintlify articles ~95, Docusaurus 122 and Vercel ~137. Baymard recommends 50–75 ([measurements](measurements.md)).
2. **Accessibility is weak across the board.** 29 of 35 pages had axe A/AA violations and 26 had contrast failures. GitBook shows a critical `aria-allowed-attr` on every page. Vercel docs restrict zoom. Only Starlight, Supabase, Linear and Perplexity came back clean.
3. **Performance spans about 470×.** Starlight ships 30 KB of JS with LCP < 1 s. Mintlify ships ~410–590 KB with LCP up to 4 s on one page. Tailwind loads 1.17 MB of fonts. Stripe docs measured ~14 MB of JS in our run.
4. **Pricing is the top complaint.** GitBook: $65–249 per site plus $12–15 per user. Mintlify: Starter $150 and Pro $450/mo plus AI credits. ReadMe: "$36k for two sites". Users call it "a rug-pull" and say it "adds up fast" ([sentiment](user-sentiment.md)).
5. **Customization is the second complaint.** GitBook allows no custom CSS/HTML/JS, no layout changes and no badge removal. Mintlify users complain "themes don't match your website style", and every GitBook customer we sampled shares an identical 288/768 px skeleton.
6. **Editors are fragile.** GitBook users report lag and forced change requests. Mintlify users report feature removals, "strongarmed" AI and failed publishes or merges.
7. **Agent-readiness is now table stakes.** Per-page `.md`, `llms.txt`, MCP and "Copy page / Open in ChatGPT/Claude" appear at GitBook, Mintlify, Fumadocs, Stripe, Vercel, Clerk and Supabase. Both leaders even embed "Agent Instructions" in their Markdown output.
8. **Search has converged on ⌘K modals with breadcrumbed results plus an "Ask AI" handoff.** The best add scope filters (GitBook, Fumadocs) and keyboard legends. Static engines (Pagefind, Orama) avoid Algolia setup pain.
9. **Stripe still sets the API-docs bar:** personalized test keys, step-synced multi-file code, frontend × backend language chips, and per-endpoint "Copy for LLM". ReadMe adds live request logs. Scalar adds an open-source client but struggles with big specs and mobile.
10. **Context switchers and learning scaffolds are the quiet UX wins:** SDK/framework selectors at the top of nav (Clerk, Supabase, Fumadocs), "You will learn" boxes (React), freshness dates (Supabase), numbered TOC (Mintlify), synced package-manager tabs (Starlight).

## Top 10 recommendations (full detail in `recommendations.md`)
1. **P0. Prose capped at 66–72 ch**, with code, tables and API panels allowed to break out wider.
2. **P0. A 17 px / 1.6 body with a fluid scale** (lead 20, H2 27, H1 40, display 56), balanced headings and hyphenation-safe titles.
3. **P0. WCAG 2.2 AA enforced in CI**: zero critical/serious axe issues, 7:1 prose contrast, a theme editor that won't save failing color pairs, no zoom blocking, focus never obscured.
4. **P0. Performance budget**: ≤ 50 KB JS baseline, ≤ 2 font files (≤ 120 KB), LCP ≤ 1.5 s, INP ≤ 100 ms, CLS ≤ 0.05, incremental publishes in < 10 s.
5. **P0. Brand-native theming**: OKLCH palettes generated from a few brand inputs, semantic tokens, layout slots, optional "powered by" badge.
6. **P0. A local-first, lossless visual ↔ MDX editor** that never blocks typing and where review branches are optional.
7. **P1. ⌘K search** with breadcrumbs, scope chips, an AI handoff row, empty-state suggestions and < 50 ms keystroke latency.
8. **P1. A Stripe-grade API reference**: sticky request/response, a persisted language choice, personalized keys, scenario chips, an Esc-dismissable playground, and support for 1,000+ endpoints.
9. **P1. Open and fair**: an OSS core with self-host parity, flat organization pricing with unlimited editors, AI search not metered per answer, one-click export. Add security by architecture: sandboxed MDX, per-tenant asset origins, least-privilege Git access.
10. **P1/P2. The "Marginalia" visual direction**: paper and ink, a margin rail with TOC and sidenotes, typographic rules instead of boxes, code "slips" with a colored spine, optional section numbering, print-quality output. It is original and not a reskin of any competitor.

## Method
- **Screenshots and measurements:** Playwright plus headless Chromium on 39 public doc pages (18 screenshot folders). Desktop 1440×900, mobile 390×844 @2x, dark via `prefers-color-scheme` or the site's theme toggle. Computed styles, Resource Timing and LCP were captured, and axe-core 4.x ran with WCAG 2 A/AA rules. These are single-run lab samples (see caveats in `measurements.md`).
- **Sentiment and pricing:** multi-source web research (Reddit, HN, G2 summaries, GitHub issues, vendor pricing pages, incident reports, third-party reviews) with verbatim quotes and links.
- **Platform verification:** customer sites were checked for Mintlify or GitBook markers in their page source before being attributed.

## Couldn't access or verify
- **X/Twitter posts**: not retrievable, so there is no X sentiment.
- **Individual G2 reviews**: only G2's AI-generated pros/cons summaries and listed pricing were available.
- **Logged-in surfaces**: GitBook's editor app, Mintlify's dashboard/web editor, ReadMe's admin, and Stripe's personalized keys were not captured.
- **Live playground requests** (Mintlify, ReadMe, Scalar): not sent, since they need API keys.
- **axe on Stripe and MDN**: their CSP blocked the injected script.
- **Transfer sizes for GitBook, ReadMe and Linear**: hidden by cross-origin Resource Timing.
- **ReadMe's current official prices**: readme.com/pricing wasn't fetched directly, and secondary sources disagree ($250 vs. $349–399).
- **GitBook's incident notice**: cited via Luby and HN, not fetched directly.
- **Two intended Mintlify examples were reclassified**: docs.claude.com (redirects to platform.claude.com) and docs.cursor.com (redirects to docs.grok.com) were not detected as Mintlify and are filed under `screenshots/other/`. A page first labeled as a GitBook customer (Polygon) turned out to be Mintlify and was re-filed.
- Several screenshots include cookie banners we couldn't auto-dismiss.
