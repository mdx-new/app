# Measurements: typography, performance, accessibility

Captured **2026-12-06** by a Playwright/headless-Chromium script (not part of the deliverable). For each page we loaded the URL, waited for `load` plus 2.5 s, dismissed cookie banners, then read computed styles, Resource Timing and LCP, and ran **axe-core 4.x** with WCAG 2.0/2.1 A + AA rules. Raw data is in `data/measurements.json`.

**Caveats.** Each figure is one lab sample from one cloud location with no throttling. Treat them as indicative, not as field data. "Measure" estimates characters per line as the first long paragraph's width divided by the average glyph width of its own text, so hero or intro paragraphs inflate it. Transfer sizes show **n/a** where a host hides cross-origin Resource Timing (GitBook, ReadMe, Linear). axe could not run on Stripe and MDN because their CSP blocks injected scripts. "Sidebar w" is the first tall `nav`/`aside` near the left edge.

## Headline numbers
- Median body text across 32 doc pages: **16 px**, line-height ratio **1.62**.
- Median measure: **~97 characters per line**. **27 of 32 pages exceed 75 ch.** The pages at or near the 50–75 ch that Baymard recommends ([Baymard](https://baymard.com/research-articles/line-length-readability)) are mostly API-reference layouts, where a code column squeezes the prose: Polygon ~60, Scalar ~62, ReadMe API ~66, Redoc ~68, Stripe quickstart ~74, Mintlify docs-home lead ~76, Stripe API ~78.
- Body fonts: nearly every site uses a neo-grotesque (Inter, Geist, system UI, Suisse). React.dev (Optimistic) and Claude (serif display) are the main exceptions. **Typographic sameness is the norm.**
- **29 of 35 pages scanned by axe had at least one WCAG A/AA violation. 26 had color-contrast failures.** Only six came back clean: Starlight (2 pages), Supabase (2 pages), Linear, and Perplexity (on Mintlify). Critical issues were `aria-allowed-attr` (GitBook, every page), `button-name` (ReadMe, Nextra) and `image-alt` (Docusaurus).
- JS weight varies by about 470×: Starlight 30 KB, Stripe docs ~14 MB.

## 1. Typography and layout
| Site (page) | Body font | Body size / line-height | LH ratio | Measure (chars/line) | H1 size / weight / tracking | Code font, size | Sidebar w (px) |
|---|---|---|---|---|---|---|---|
| clerk (docs) | geistNumbers | 15 / 28 | 1.87 | 82 | 32 / 600 / -0.48px | –, – | 282 |
| docusaurus (docs-intro) | -apple-system | 16 / 26.4 | 1.65 | 122 | 48 / 700 / normal | ui-monospace, 14.4 | 300 |
| fumadocs (docs) | Geist | 14 / 20 | 1.43 | 114 | 28 / 600 / normal | –, – | 268 |
| fumadocs (ui-components) | Geist | 16 / 28 | 1.75 | 108 | 28 / 600 / normal | JetBrains Mono, 13 | 268 |
| gitbook (api-reference) | CustomFont_content | 16 / 26 | 1.62 | 97 | 36 / 700 / -0.9px | IBM Plex Mono, 16 | 288 |
| gitbook (customer-n8n) | CustomFont_content | 16 / 26 | 1.62 | 103 | 36 / 700 / -0.9px | CustomFont_mono, 14 | 288 |
| gitbook (customer-snyk) | CustomFont_content | 18 / 28 | 1.56 | 95 | 36 / 700 / -0.9px | –, – | 288 |
| gitbook (customer-zama) | CustomFont_content | 18 / 28 | 1.56 | 88 | 36 / 700 / -0.9px | –, – | 288 |
| gitbook (docs-article-editor) | CustomFont_content | 16 / 26 | 1.62 | 98 | 36 / 700 / -0.9px | –, – | 288 |
| gitbook (docs-home) | CustomFont_content | 16 / 26 | 1.62 | 100 | – / – / – | –, – | 288 |
| gitbook (marketing-home) | General Sans | 18 / 28.8 | 1.60 | 101 | 90 / 700 / -1.8px | –, – | – |
| linear (docs) | – | – / – | – | – | 40 / 590 / -0.88px | –, – | – |
| mdn (article) | Inter | 16 / 28 | 1.75 | 107 | 40 / 400 / normal | JetBrains Mono, 16 | 297 |
| mintlify (api-playground) | Inter | 15 / 24 | 1.60 | 93 | 32 / 500 / -0.639999px | –, – | 288 |
| mintlify (customer-lovable) | Inter | 18 / 28 | 1.56 | 91 | 36 / 600 / -0.9px | –, – | 288 |
| mintlify (customer-perplexity-api) | GT Standard | 18 / 25.2 | 1.40 | 108 | 32 / 500 / 0.32px | GT Standard Mono, 13 | – |
| mintlify (customer-polygon) | Fustat | 14 / 21.7 | 1.55 | 60 | 64 / 700 / -2.24px | –, – | 288 |
| mintlify (customer-resend-api) | – | – / – | – | – | 36 / 600 / -0.9px | Paper Mono, 14 | – |
| mintlify (docs-code-blocks) | Inter | 15 / 24 | 1.60 | 97 | 32 / 500 / -0.639999px | Paper Mono, 13 | 288 |
| mintlify (docs-components-steps) | Inter | 15 / 24 | 1.60 | 95 | 32 / 500 / -0.639999px | Paper Mono, 13 | 288 |
| mintlify (docs-home) | Inter | 18 / 28 | 1.56 | 76 | 51.43 / 500 / -1.5429px | Paper Mono, 13 | 288 |
| mintlify (marketing-home) | inter | 14 / 20 | 1.43 | 52 | 50 / 400 / -2px | –, – | – |
| nextra (docs) | ui-sans-serif | 16 / 28 | 1.75 | 104 | 36 / 700 / -0.9px | –, – | 256 |
| other (claude-platform-docs) | anthropicSans | 15 / 21 | 1.40 | 130 | 52 / 300 / normal | anthropicMono, 13 | – |
| other (grok-build-docs) | xVf | 14 / 24 | 1.71 | 97 | 48 / 450 / -0.48px | –, – | 272 |
| react (learn) | Optimistic Display | 20 / 32.5 | 1.62 | 96 | 40 / 700 / normal | Source Code Pro, 13.6 | 336 |
| readme (api-reference) | Twemoji Country Flags | 16 / 24 | 1.50 | 66 | 39 / 600 / normal | monospace, 13 | 288 |
| readme (docs) | – | – / – | – | – | 39 / 600 / normal | monospace, 13 | 288 |
| redocly (redoc-demo) | system-ui | 14 / 22 | 1.57 | 68 | 36 / 600 / normal | –, – | – |
| scalar (api-reference-demo) | -apple-system-body | 16 / 26 | 1.62 | 62 | 24 / 600 / normal | ui-monospace, 14 | 288 |
| starlight (components) | -apple-system | 16 / 28 | 1.75 | 100 | 42 / 600 / normal | ui-monospace, 14 | – |
| starlight (docs) | -apple-system | 16 / 28 | 1.75 | 105 | 42 / 600 / normal | ui-monospace, 14 | – |
| stripe (api-reference) | -apple-system | 14 / 22 | 1.57 | 78 | 24 / 700 / normal | Menlo, 12 | – |
| stripe (docs-home) | – | – / – | – | – | 32 / 700 / normal | Menlo, 13 | – |
| stripe (quickstart) | -apple-system | 16 / 26 | 1.62 | 74 | 32 / 700 / normal | Menlo, 13 | – |
| supabase (api-reference) | Inter | 15 / 28 | 1.87 | 96 | 28 / 600 / normal | Source Code Pro, 13 | 325 |
| supabase (docs) | – | – / – | – | – | 34 / 600 / normal | –, – | 325 |
| tailwind (docs) | inter | 16 / 28 | 1.75 | 134 | 30 / 500 / -0.75px | plexMono, 14 | 240 |
| vercel (docs) | GeistSans | 16 / 27.2 | 1.70 | 137 | 56 / 600 / -3.36px | Geist Mono, 13 | 300 |

## 2. Performance (lab, single run, uncached, desktop)

*KB = transferred bytes from Resource Timing; n/a where the host does not expose them.*

| Site (page) | Requests | Transfer KB* | JS KB* | Font KB* (files) | TTFB ms | DCL ms | Load ms | LCP ms |
|---|---|---|---|---|---|---|---|---|
| clerk (docs) | 119 | 2673 | 1355 | 216 (13) | 228 | 1196 | 2019 | 792 |
| docusaurus (docs-intro) | 82 | 801 | 731 | n/a (0) | 256 | 1611 | 2099 | 1240 |
| fumadocs (docs) | 55 | 800 | 558 | 69 (2) | 102 | 758 | 1133 | 908 |
| fumadocs (ui-components) | 70 | 845 | 558 | 69 (2) | 68 | 436 | 868 | 564 |
| gitbook (api-reference) | 39 | n/a | n/a | n/a (5) | 246 | 1061 | n/a | n/a |
| gitbook (customer-n8n) | 100 | 2522 | 353 | n/a (5) | 90 | 238 | 2045 | 616 |
| gitbook (customer-snyk) | 37 | 64 | n/a | n/a (5) | 58 | 729 | 754 | n/a |
| gitbook (customer-zama) | 34 | 60 | n/a | n/a (4) | 100 | 503 | 601 | n/a |
| gitbook (docs-article-editor) | 34 | n/a | n/a | n/a (4) | 119 | 855 | 903 | 380 |
| gitbook (docs-home) | 35 | n/a | n/a | n/a (4) | 153 | 1076 | 1155 | 632 |
| gitbook (marketing-home) | 175 | 1362 | 714 | 194 (7) | 66 | 1680 | 5296 | 1196 |
| linear (docs) | 251 | 125 | n/a | n/a (1) | 27 | 2234 | 4843 | 2184 |
| mdn (article) | 123 | 920 | 352 | 245 (3) | 802 | 2100 | 2101 | 1444 |
| mintlify (api-playground) | 48 | 730 | 478 | 123 (3) | 172 | 915 | 4308 | 1512 |
| mintlify (customer-lovable) | 52 | 649 | 342 | 48 (1) | 471 | 1017 | 2154 | 1572 |
| mintlify (customer-perplexity-api) | 44 | 1029 | 526 | 404 (4) | 514 | 1506 | 3463 | 1328 |
| mintlify (customer-polygon) | 34 | 837 | 425 | 251 (6) | 110 | 502 | 2033 | 1584 |
| mintlify (customer-resend-api) | 66 | 833 | 591 | 151 (3) | 24 | 1038 | 1282 | 1200 |
| mintlify (docs-code-blocks) | 34 | 686 | 413 | 123 (2) | 50 | 3342 | 4404 | 3976 |
| mintlify (docs-components-steps) | 38 | 717 | 457 | 123 (3) | 152 | 1521 | 1953 | 1544 |
| mintlify (docs-home) | 54 | 662 | 413 | 123 (2) | 288 | 1501 | 2430 | 1880 |
| mintlify (marketing-home) | 109 | 2448 | 1104 | 514 (5) | 43 | 1112 | 1376 | 1684 |
| nextra (docs) | 71 | 1114 | 693 | n/a (0) | 150 | 666 | 1439 | 904 |
| other (claude-platform-docs) | 120 | 1993 | 1111 | 638 (4) | 106 | 1064 | 1065 | 832 |
| other (grok-build-docs) | 70 | 1524 | 1279 | 122 (4) | 490 | 2460 | 2461 | 1400 |
| react (learn) | 49 | 936 | 484 | 315 (9) | 142 | 1305 | 1522 | 724 |
| readme (api-reference) | 79 | 68 | n/a | n/a (1) | 1470 | 5331 | 6751 | 2820 |
| readme (docs) | 91 | 65 | n/a | n/a (1) | 817 | 1962 | 6285 | 2036 |
| redocly (redoc-demo) | 7 | 754 | 738 | n/a (0) | 318 | 793 | 793 | 3752 |
| scalar (api-reference-demo) | 36 | 903 | 891 | n/a (0) | 593 | 651 | 651 | 4204 |
| starlight (components) | 15 | 65 | 30 | n/a (0) | 557 | 638 | 948 | 952 |
| starlight (docs) | 15 | 68 | 30 | n/a (0) | 634 | 950 | 1229 | 972 |
| stripe (api-reference) | 28 | 3950 | 3725 | n/a (0) | 1010 | 14244 | 21726 | 1484 |
| stripe (docs-home) | 31 | 14461 | 14131 | n/a (0) | 1051 | 8321 | 11665 | 1580 |
| stripe (quickstart) | 35 | 14547 | 14257 | n/a (0) | 611 | 7238 | 20847 | 7560 |
| supabase (api-reference) | 75 | 1889 | 1205 | 143 (4) | 39 | 7711 | 8849 | 928 |
| supabase (docs) | 149 | 3006 | 1200 | 143 (4) | 33 | 700 | 2732 | 1440 |
| tailwind (docs) | 155 | 12320 | 331 | 1175 (10) | 78 | 552 | 786 | 628 |
| vercel (docs) | 167 | 2260 | 1646 | 119 (3) | 34 | 825 | 1179 | 764 |

## 3. Accessibility (axe-core, WCAG 2 A/AA, desktop 1440×900, light mode)

*Counts are affected DOM nodes. This is an automated subset: it does not cover keyboard flow, focus visibility, screen-reader UX or zoom/reflow.*

| Site (page) | axe WCAG 2 A/AA violations (rule: nodes) | Skip link | `<main>` | Mobile horizontal overflow @390px |
|---|---|---|---|---|
| clerk (docs) | color-contrast (serious): 6 | yes | 1 | no |
| docusaurus (docs-intro) | color-contrast (serious): 1; image-alt (critical): 1; nested-interactive (serious): 1 | yes | 1 | no |
| fumadocs (docs) | color-contrast (serious): 1; svg-img-alt (serious): 1 | yes | 1 | no |
| fumadocs (ui-components) | color-contrast (serious): 17; svg-img-alt (serious): 1 | yes | 1 | not captured |
| gitbook (api-reference) | aria-allowed-attr (critical): 8; color-contrast (serious): 40; scrollable-region-focusable (serious): 1 | yes | 1 | no |
| gitbook (customer-n8n) | aria-allowed-attr (critical): 12; color-contrast (serious): 18 | yes | 1 | no |
| gitbook (customer-snyk) | aria-allowed-attr (critical): 12; link-name (serious): 7 | yes | 1 | not captured |
| gitbook (customer-zama) | aria-allowed-attr (critical): 6; link-name (serious): 9 | yes | 1 | not captured |
| gitbook (docs-article-editor) | aria-allowed-attr (critical): 8; color-contrast (serious): 7 | yes | 1 | no |
| gitbook (docs-home) | aria-allowed-attr (critical): 7; color-contrast (serious): 8; link-name (serious): 7 | yes | 1 | no |
| gitbook (marketing-home) | aria-hidden-focus (serious): 1; color-contrast (serious): 11; link-name (serious): 8 | no | 0 | not captured |
| linear (docs) | none detected | yes | 1 | no |
| mdn (article) | not run (site CSP blocked injected script) | yes | 1 | not captured |
| mintlify (api-playground) | color-contrast (serious): 1 | yes | 1 | not captured |
| mintlify (customer-lovable) | color-contrast (serious): 7 | yes | 1 | no |
| mintlify (customer-perplexity-api) | none detected | yes | 1 | not captured |
| mintlify (customer-polygon) | color-contrast (serious): 64; link-name (serious): 1 | yes | 0 | no |
| mintlify (customer-resend-api) | color-contrast (serious): 11 | yes | 1 | no |
| mintlify (docs-code-blocks) | color-contrast (serious): 27 | yes | 1 | not captured |
| mintlify (docs-components-steps) | color-contrast (serious): 2 | yes | 1 | no |
| mintlify (docs-home) | color-contrast (serious): 4 | yes | 1 | no |
| mintlify (marketing-home) | color-contrast (serious): 3; meta-viewport (moderate): 1 | no | 1 | not captured |
| nextra (docs) | button-name (critical): 1; nested-interactive (serious): 3 | yes | 1 | no |
| other (claude-platform-docs) | color-contrast (serious): 4 | no | 1 | not captured |
| other (grok-build-docs) | aria-allowed-attr (critical): 2; color-contrast (serious): 53; link-name (serious): 1; list (serious): 2; listitem (serious): 5 | no | 1 | not captured |
| react (learn) | color-contrast (serious): 20; list (serious): 1 | no | 1 | no |
| readme (api-reference) | button-name (critical): 1; color-contrast (serious): 1 | no | 1 | not captured |
| readme (docs) | button-name (critical): 1; color-contrast (serious): 1; scrollable-region-focusable (serious): 1 | no | 1 | no |
| redocly (redoc-demo) | aria-prohibited-attr (serious): 1; color-contrast (serious): 15 | no | 1 | no |
| scalar (api-reference-demo) | color-contrast (serious): 12; html-has-lang (serious): 1; link-name (serious): 1 | no | 1 | no |
| starlight (components) | none detected | yes | 1 | not captured |
| starlight (docs) | none detected | yes | 1 | no |
| stripe (api-reference) | not run (site CSP blocked injected script) | no | 1 | no |
| stripe (docs-home) | not run (site CSP blocked injected script) | yes | 0 | no |
| stripe (quickstart) | not run (site CSP blocked injected script) | yes | 0 | not captured |
| supabase (api-reference) | none detected | yes | 1 | not captured |
| supabase (docs) | none detected | yes | 1 | no |
| tailwind (docs) | color-contrast (serious): 3 | no | 0 | no |
| vercel (docs) | color-contrast (serious): 11; meta-viewport (moderate): 1 | yes | 1 | no |

