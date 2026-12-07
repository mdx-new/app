# Recommendations for mdx.new

> Prioritized and actionable. Grounded in `measurements.md`, `user-sentiment.md`, `opportunities.md` and `design-patterns.md`. **P0** = defines the product and must be in v1; **P1** = needed to win head-to-head comparisons; **P2** = differentiators once the base is solid. All values are starting points to validate with prototypes and real readers. This is design direction, not an implementation.

---

## 1. Prioritized recommendations (summary)

| # | Priority | Recommendation | Why (evidence) |
|---|---|---|---|
| 1 | P0 | **Cap prose at 66–72 characters per line**; let code, tables and API panels break out wider | Median measured ~97 ch; 27 of 32 pages > 75 ch; Baymard recommends 50–75 |
| 2 | P0 | **17 px body (16 px mobile), 1.6 line-height, 20 px lead** | The field clusters at 15–16 px; React.dev's 20 px shows how much generous type helps reading |
| 3 | P0 | **Accessibility gate in CI:** zero critical/serious axe issues, contrast-locked theming, WCAG 2.2 AA conformance | 29 of 35 competitor pages failed automated A/AA checks |
| 4 | P0 | **Performance budget:** ≤ 50 KB JS baseline, ≤ 2 font files, LCP ≤ 1.5 s p75 | Starlight proves 30 KB is possible; Mintlify ships 400–600 KB with LCP up to 4 s |
| 5 | P0 | **Token-driven brand theming plus layout slots** (no fixed "house look"; badge optional) | "themes don't match your website style" (Mintlify); GitBook bans CSS and layout changes |
| 6 | P0 | **Lossless visual ↔ MDX editor, local-first, never blocks typing** | GitBook lag; Mintlify editor regressions and publish/merge errors |
| 7 | P1 | **⌘K search with breadcrumbs, scope filters, AI handoff, < 50 ms keystroke latency** | Best-of from GitBook, Mintlify, Fumadocs, DocSearch |
| 8 | P1 | **Stripe-grade API reference:** sticky request/response, persisted language, personalized keys, scenario chips, scales to 1,000+ endpoints | Stripe/ReadMe strengths; Scalar/Redoc pain on large specs |
| 9 | P1 | **Context switcher** (SDK / language / version) that scopes nav, code and content | Clerk, Supabase, Fumadocs, Stripe |
| 10 | P1 | **Agent surface, complete and quiet:** per-page `.md`, full `llms.txt` / `llms-full.txt`, MCP, "Open in…" menu; no AI interruptions in the editor | Table stakes at GitBook and Mintlify; users resist forced AI |
| 11 | P1 | **Flat, predictable pricing; OSS core with self-host parity; one-click export** | Per-site, per-seat and credit complaints across GitBook, Mintlify and ReadMe |
| 12 | P1 | **Security by architecture:** sandboxed MDX compile, allow-listed components, per-tenant asset origins, least-privilege Git App | Mintlify's 2024/2025 incidents; GitBook's 2026 breach |
| 13 | P2 | **Margin notes** (sidenotes) and reader comfort settings | Original differentiator (see visual direction) |
| 14 | P2 | **Step-synced split code view** (Stripe quickstart pattern) as a first-class component | Highest-rated tutorial UX we saw |
| 15 | P2 | **Docs health dashboard:** feedback by section, stale-page detection, search "no result" queries, CWV and a11y score per page | Turns the reading experience into a measurable product |

---

## 2. Typography

### 2.1 Typefaces (to validate; all candidates are open-licensed, so confirm current licenses before shipping)
Avoid the default Inter/Geist look that most competitors share (see `measurements.md`). Ship **two built-in "voices"** and allow any custom font:

| Role | "Clear" voice (default) | "Editorial" voice | Rationale |
|---|---|---|---|
| Prose | **Atkinson Hyperlegible Next** (humanist, designed for low-vision legibility) | **Source Serif 4** (optical sizes) | Readability as the brand, and distinct from the neo-grotesque crowd |
| UI / nav | Same family at a smaller size and tighter tracking | A humanist sans companion | Keeps it to 1–2 families |
| Display (H1/H2) | The prose family at weight 650–700 with −1.5% tracking at large sizes | Source Serif 4 Display at weight 600 | Identity comes from type, not illustration |
| Code | **Monaspace** (Neon/Argon) or **Commit Mono** | same | Distinctive yet calm; avoids the JetBrains Mono / Geist Mono default |

Rules: at most 2 variable font files per page, subset to the site's languages, `font-display: swap` with size-adjusted fallbacks so text doesn't shift (CLS).

### 2.2 Type scale (desktop; mobile shown in brackets)
Fluid sizes between 360 px and 1440 px viewports. Base ratio ≈ 1.2 for text and ≈ 1.25 for display.

| Token | Size | Line-height | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `caption` | 13 px | 1.45 | 500 | +0.01em | Badges, meta |
| `small` | 14.5 px | 1.5 | 400/500 | 0 | Sidebar items, TOC, table text |
| `body` | **17 px** [16] | **1.6** (27 px) | 400 | 0 | Prose |
| `lead` | 20 px [18] | 1.5 | 400 | −0.005em | Page intro |
| `h4` | 17 px | 1.4 | 650 | 0 | Minor heads (bold body) |
| `h3` | 21 px [19] | 1.3 | 650 | −0.01em | |
| `h2` | 27 px [23] | 1.25 | 650 | −0.015em | Section heads, with rule above |
| `h1` | 40 px [30] | 1.12 | 700 | −0.02em | Page title, `text-wrap: balance` |
| `display` | 56 px [36] | 1.05 | 700 | −0.025em | Docs home hero only |
| `code-block` | 15 px [14] | 1.6 | 400 | 0 | ≈ 0.88× body |
| `code-inline` | 0.9em | inherit | 450 | 0 | Tinted background, 0.15em × 0.35em padding |
| `sidebar-group` | 12 px | 1.4 | 650 | +0.06em, uppercase or small caps | Group labels |

Rules: prose `max-width: 68ch` (hard cap 72ch). `text-wrap: pretty` on paragraphs and `balance` on headings. `overflow-wrap: anywhere` plus `hyphens: auto` on headings to avoid Nextra's mid-word H1 break. Tabular numerals in tables and API types. Hanging punctuation where supported.

## 3. Spacing and layout
- **Base unit 4 px.** Scale: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 · 128.
- **Vertical rhythm (prose):** paragraph gap 0.9em. H2: 64 px above and 16 px below, with an optional hairline rule 24 px above the text. H3: 40 px above, 12 below. Lists: 0.4em between items. Callouts, code and figures: 24 px above and below.
- **Layout:** sidebar 272 px · gutter 48 px · prose 68ch (≈ 700 px at 17 px) · breakout width up to 920 px · TOC/margin 240 px. Max page width 1,440 px, centered, with background extending to the edges.
- **Breakpoints:** ≥ 1280 three columns · 1024–1279 two columns (TOC becomes a top "On this page ▾") · 768–1023 drawer nav and two-column API panels stacked · < 768 single column, 20 px side padding, sticky compact header (56 px).
- **Targets:** 32 px rows in nav, 40 px buttons, never < 24 px (WCAG 2.5.8).
- **Density setting** (comfortable / compact) for API-heavy sites changes only spacing tokens, not type size.

## 4. Color and theming approach
- **Generate palettes in OKLCH** from a few brand inputs: `accent` (hue + chroma), neutral temperature (cool / neutral / warm), and surface style (paper / flat / tinted). Derive all tokens algorithmically for light and dark so customer themes can't drift into failing contrast.
- **Semantic tokens (not raw colors):** `surface.page`, `surface.raised`, `surface.sunken`, `ink.primary`, `ink.secondary`, `ink.tertiary`, `rule`, `accent.fill`, `accent.ink`, `accent.on-fill`, `focus.ring`, `syntax.*`, `status.note|tip|success|warning|danger.{bg,ink,border}`, `method.get|post|put|patch|delete`.
- **Contrast targets enforced by the theme editor:**
  - Prose `ink.primary` on page: **≥ 7:1** (AAA) by default. This is the main reading surface.
  - `ink.secondary` (meta, sidebar, TOC): **≥ 4.5:1**. Competitors fail most here.
  - `ink.tertiary` is for disabled or decorative text only.
  - UI boundaries, focus rings, method-badge fills: **≥ 3:1** (WCAG 1.4.11).
  - All syntax-token colors **≥ 4.5:1** against the code background in both modes.
- **Dark mode:** System is the default with a three-state control. Use a tinted near-black page (OKLCH L ≈ 0.16–0.19, never #000) and step surfaces +0.03 L per elevation. Reduce accent chroma about 15%, and avoid pure-white text (use L ≈ 0.93). Persist the choice and prevent the flash.
- **Forced-colors / high-contrast mode** supported: borders appear when backgrounds are stripped, and icons use `currentColor`.

## 5. Accessibility targets
**Conformance goal: WCAG 2.2 Level AA for every published site and the dashboard/editor, plus selected AAA items for reading.** The relevant criteria come from W3C's Understanding docs:
- **1.4.3 Contrast (Minimum):** 4.5:1 text, 3:1 large text ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)). We exceed it with 7:1 for prose.
- **1.4.10 Reflow:** no 2-D scrolling at 320 CSS px width, except code and tables, which scroll inside their own focusable region ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)).
- **1.4.4 Resize text / no zoom blocking:** never set `maximum-scale` or `user-scalable=no` (Vercel and Mintlify marketing fail this).
- **1.4.11 Non-text contrast**, **1.4.12 Text spacing** (layout survives user line-height and letter-spacing overrides).
- **2.4.7 Focus Visible** ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)) and **2.4.11 Focus Not Obscured:** sticky headers and the AI drawer must not hide the focused element (use `scroll-padding-top`).
- **2.5.8 Target Size:** ≥ 24×24 CSS px ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)).
- **2.4.1 Bypass blocks:** skip link to content and to search. **2.1.1 Keyboard:** everything reachable, including the playground, tabs and code copy.
- Landmarks: one `<main>`, labeled `<nav>`s, `<aside>` for the TOC. Headings in strict order, generated from MDX.
- Motion: respect `prefers-reduced-motion`. No auto-playing animation.
- **Scrollable code regions get `tabindex="0"` and an accessible name** (GitBook and ReadMe tripped `scrollable-region-focusable`).
- **Process:** axe in CI on every page (zero critical/serious), Lighthouse a11y ≥ 100 on templates, manual screen-reader passes (VoiceOver + Safari, NVDA + Firefox) for each component, and a published accessibility statement.

## 6. Performance budgets (per published docs page, p75, mobile mid-tier device)
| Metric | Budget | Reference |
|---|---|---|
| LCP | **≤ 1.5 s** (Google "good" is ≤ 2.5 s) | [web.dev Core Web Vitals](https://web.dev/articles/vitals), [thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds) |
| INP | **≤ 100 ms** (good ≤ 200 ms) | same |
| CLS | **≤ 0.05** (good ≤ 0.1) | same |
| TTFB | ≤ 200 ms (edge-cached HTML) | |
| HTML | ≤ 60 KB compressed | |
| JS (baseline article) | **≤ 50 KB gz** (Starlight measured 30 KB) | `measurements.md` |
| JS (API page incl. reference UI) | ≤ 150 KB gz; playground lazy-loaded on open | |
| CSS | ≤ 35 KB gz | |
| Fonts | ≤ 2 files, ≤ 120 KB total woff2 (Tailwind measured 1.17 MB) | `measurements.md` |
| Search | Index fetched on first ⌘K or idle; ≤ 50 ms per keystroke | |
| Navigation | Prefetch on hover or viewport; instant client transitions without breaking static HTML | |
| Build | Incremental: changing 1 page republishes in < 10 s regardless of site size | Docusaurus 12–27 min builds |

Show the budget status in the dashboard per page, and fail the preview build when a custom component blows the JS budget, with a clear message.

## 7. Original visual direction: "Marginalia"
*Goal: premium and calm, unmistakably mdx.new, and not a copy of Mintlify's blueprint grid, Tailwind's hairline frame, Fumadocs' raised sheet, GitBook's orange gradients or Vercel's black-and-Geist.*

**Concept.** Borrow from the best printed technical books and scholarly editions rather than SaaS dashboards. Docs read like a beautifully typeset manual that happens to be interactive.

1. **Paper and ink.** Light mode uses a very slightly warm or cool "paper" surface (brand-tunable, never pure white) and true "ink" text at ≥ 7:1. Dark mode is "night ink": a deep tinted charcoal, not black. One brand accent appears sparingly (links, active state, focus), plus a **highlighter tone** reserved for search hits, `#anchor` landings and annotations. This marks something functional, not decoration.
2. **The margin is a feature.** The right column is a **margin rail** that holds the TOC at the top, then **sidenotes** aligned beside the paragraph they annotate: definitions, "why" notes, version notes, and compact callouts. On narrow screens these become inline expandable notes. No competitor uses the margin this way, and it cuts down on interruptive callout boxes in the prose.
3. **Rules, not boxes.** Structure comes from typographic **horizontal rules** and whitespace rather than bordered cards everywhere: a short accent rule before H2s, section marks (§) in anchors, and small caps for group labels. Cards are kept for the docs-home router.
4. **Code as "slips."** Code blocks use a light tinted surface in light mode (no wall of dark rectangles) with a **colored left spine** that encodes kind: terminal, file or diff. The file name sits as a tab on the spine. In dark mode they sit one surface step up.
5. **Numbered structure.** Optional section numbering (1, 1.1, 1.2) carries through to the TOC, links and printouts, so it's easy to cite ("see §3.2"). This builds on Mintlify's numbered TOC, applied to the document itself the way engineering manuals do.
6. **Quiet motion.** Only three motions: the active TOC indicator slides, the highlighter fades in on anchor landing, and drawers slide. All are ≤ 180 ms with reduced-motion fallbacks.
7. **Iconography.** A single stroke weight that matches the text weight. Icons always pair with words in navigation.
8. **Print and PDF are first-class.** Because the design is typographic, every page prints well (margins become footnotes). That gives a unique "export to manual" capability.

**Brand adaptability.** The direction is a set of *principles*, not a skin. A customer's accent, fonts and surface temperature flow through tokens, so their docs look like *their* brand rendered with mdx.new's typographic discipline.

**What to avoid (to stay original):** hairline grid frames with corner ticks, gradient blobs or ribbons, glassmorphism, neon-on-black hero sections, oversized emoji, and stock 3D illustrations.

## 8. Validation plan (research, not build)
1. Paper-prototype three reading layouts (Marginalia vs. a classic three-column vs. a raised sheet) and run 5-second plus comprehension tests with 8–10 developers.
2. A/B type test: 16/1.5 vs. 17/1.6 vs. 18/1.65 on a long reference page, measuring reading time and errors.
3. Contrast audit of the generated palettes across 20 sample brand colors.
4. Tree-test the navigation model (section tabs + context switcher) before visual design.
