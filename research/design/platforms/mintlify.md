# Mintlify: deep dive

> Observed on 2026-12-06 with headless Chromium at 1440×900 and 390×844 @2x. Sites: mintlify.com/docs (Mintlify's own docs, theme v2) plus customer sites **resend.com/docs** (API reference), **docs.perplexity.ai**, **docs.lovable.dev** and **docs.polygon.technology**, all confirmed as Mintlify from page source. We tried docs.claude.com and docs.cursor.com as examples but did not detect Mintlify on them (and docs.cursor.com redirected to docs.grok.com), so they are filed under `../screenshots/other/` as general inspiration.

## 1. Positioning in one line
Docs-as-code (MDX in Git plus a `docs.json`) with a hosted, opinionated, very good-looking default theme. It is moving fast toward "AI-native" features: assistant, writing agent, Autopilot PRs, MCP and llms.txt.

## 2. Screenshots
| View | File |
|---|---|
| Docs home light / dark / mobile | ![](../screenshots/mintlify/docs-home--desktop-light.png) `../screenshots/mintlify/docs-home--desktop-dark.png`, `docs-home--mobile-light.png` |
| ⌘K search open | ![](../screenshots/mintlify/docs-home--search-open.png) |
| AI Assistant drawer | ![](../screenshots/mintlify/docs-home--ai-assistant-open.png) |
| Steps component page (desktop + mobile) | `../screenshots/mintlify/docs-components-steps--desktop-light.png`, `--mobile-light.png` |
| Code-blocks docs (light + dark) | `../screenshots/mintlify/docs-code-blocks--desktop-light.png`, `--desktop-dark.png` |
| API playground overview | `../screenshots/mintlify/api-playground--desktop-light.png` |
| Customer: Resend API reference (light / dark / mobile) | ![](../screenshots/mintlify/customer-resend-api--desktop-light.png) `--desktop-dark.png`, `--mobile-light.png` |
| Customer: Perplexity (llms.txt banner) | `../screenshots/mintlify/customer-perplexity-api--desktop-light.png` |
| Customer: Lovable (light / dark / mobile) | `../screenshots/mintlify/customer-lovable--*.png` |
| Customer: Polygon (heavily customized landing) | `../screenshots/mintlify/customer-polygon--desktop-light.png`, `--mobile-light.png` |
| Marketing site | `../screenshots/mintlify/marketing-home--desktop-light.png` |

## 3. UI and layout (theme v2, "Mint")
- **Blueprint aesthetic.** Thin hairlines frame the header, sidebar, content and TOC like a technical drawing, with small corner ticks where lines meet. The accent is a vivid green (`Get started` button, active sidebar item, active TOC item). It is distinctive, and now widely imitated.
- **Header.** Logo, a centered search (`⌘K`), an "Ask Assistant" button, a primary CTA and a theme toggle. A second row holds **tabs** (Documentation / API reference / Changelog / Learn ▾) plus "Talk to us" and a language selector.
- **Sidebar.** 288 px. Group headings in small muted type ("Get started", "Create content"). Items 13–14 px with chevrons for nested groups. The active item is in accent color.
- **Article.** Eyebrow label in caps ("FORMATTING", "COMPONENTS"), H1 32 px / 500 / −0.64 px, a muted lead paragraph, and a **"Copy page" split button** (copy Markdown / open in ChatGPT or Claude / view .md) at top-right.
- **TOC** ("ON THIS PAGE"): **numbered 01, 02, 03** for H2s, indented H3s, active item in accent. The numbering is an unusual touch that helps people scan long reference pages.
- **Docs home** is a landing page: a hero (51 px H1), a code tab widget ("Connect your agent / Create a site / Deploy") and illustrated cards for "Get started" and "Work with agents".
- **Customers can look very different.** Polygon builds a full marketing-style hero with custom React components inside Mintlify. Perplexity uses its own font (GT Standard) and an "llms.txt" top banner. Customization goes much deeper than on GitBook: **custom React components, CSS and JS are available on every plan, including Free** ([Mintlify pricing](https://www.mintlify.com/pricing)).

## 4. Typography (measured)
| Property | mintlify.com/docs article | docs home lead | Resend | Lovable | Perplexity |
|---|---|---|---|---|---|
| Body | Inter 15 px / 24 px (1.60) | Inter 18 / 28 | Inter (API page: params only) | Inter 18 / 28 | GT Standard 18 / 25.2 (1.40) |
| Measure | ~93–97 ch | ~76 ch | – | ~91 ch | ~108 ch |
| H1 | 32 / 500 / −0.64 px | 51.4 / 500 / −1.54 px | 36 / 600 / −0.9 px | 36 / 600 / −0.9 px | 32 / 500 |
| Code | **Paper Mono** 13 / 20 | | Paper Mono 14 / 24 | | GT Standard Mono 13 / 18 |

Takeaway: medium-weight headings with negative tracking and a monospace pairing give a "precision instrument" feel. Body text at 15 px is on the small side for long reading. The measure is about 95 characters.

## 5. Components (MDX)
Accordions, Badge, Banner, Callouts, Cards, Code groups, Color, Columns, Examples, Expandables, Fields, Frames, Icons, Mermaid, Panel, **Prompt** (shows an AI prompt to copy), Responses, Steps, Tabs, Tooltips, **Tree**, Update (changelog entries), Visibility (human-only vs. agent-only content) ([Mintlify components overview](https://www.mintlify.com/docs/components)). The Steps component renders a numbered vertical rail with titles (see `docs-components-steps--desktop-light.png`).

## 6. Code blocks
- Syntax highlighting, titles, icons, line highlighting, line focus, line numbers, diff, wrap, expandable, a hide-copy option, and **Twoslash** type hovers (TOC of `docs-code-blocks--desktop-light.png`).
- Toolbar icons in the block's top-right: **copy**, **ask the assistant to explain this code**, and more.
- Code groups render as tabs. On Resend, the API sample tabs cover **Node.js, PHP, Python, Ruby, Go, Rust, Java, .NET**.

## 7. Search and AI
- **⌘K modal.** Each result shows a highlighted title, a context snippet, and the **section path on the right** ("Get started / CLI"). A footer lists keyboard hints (Esc Close · ↑↓ Select · ↵ Open).
- **Assistant.** A right-hand drawer with suggestions, a disclaimer ("Responses are generated using AI and may contain mistakes"), and file attachment in the composer. Many customer sites also embed an **"Ask a question" bar pinned at the bottom of the article** (Resend, Perplexity, Lovable).
- **Pricing of AI.** An Assistant answer costs 25 credits and Autopilot runs cost 250. Pro includes 10,000 credits/month, with overages at $0.01/credit ([pricing](https://www.mintlify.com/pricing)).
- **Agent surface:** `llms.txt`, a `.md` version of every page, MCP server and "skill.md" ([Mintlify llms.txt docs](https://www.mintlify.com/docs/ai/llmstxt)). Like GitBook, the `.md` output carries an "Agent Instructions" preamble.

## 8. API reference and playground
- Generated from OpenAPI, AsyncAPI or GraphQL. Every endpoint page lists parameters with examples and offers an **interactive playground that sends real requests** ([api-playground overview](https://www.mintlify.com/docs/api-playground/overview)).
- Layout (Resend): method pill plus path ("POST /emails"), a body-parameter list (name · type · `required` in red), and on the right a **sticky request-sample panel with language tabs** and a **Response panel**, both with copy and "ask AI" buttons. On mobile the samples stack under the parameters and the language tabs scroll horizontally (`customer-resend-api--mobile-light.png`).

## 9. Themes and customization
- Themes: **Mint, Maple, Luma, Linden, Almond, Sequoia** (all with a v2 layout) and **Palm, Willow, Aspen** (v1 only). Set via `"theme"` and `"themeVersion"` in `docs.json` ([Themes](https://www.mintlify.com/docs/customize/themes)).
- `docs.json` controls colors (primary/light/dark), `appearance.default` (system/light/dark) and `appearance.strict` (lock the mode), fonts (one family or separate heading/body; Google or self-hosted), logo, favicon and background ([Appearance settings](https://www.mintlify.com/docs/organize/settings-appearance.md)).
- **Weakness:** "Mintlify is solid but its main drawback is its best quality – themes don't match your website style", so a Reddit user built a CSS token kit to override it ([r/webdev](https://www.reddit.com/r/webdev/comments/1qj2hp4/mintlify_starter_kit_for_your_docs_to_match_your/)).

## 10. Accessibility (automated axe-core WCAG 2 A/AA, desktop)
- mintlify.com/docs pages: skip link present. `color-contrast` failures on 1–27 nodes (27 on the code page, mostly muted TOC/sidebar labels and syntax tokens).
- Resend: 11 contrast nodes. Perplexity: no violations detected. Polygon: 63 contrast nodes plus a `link-name` issue. Customization can easily break contrast, and nothing guards against it.

## 11. Performance (lab sample, one run)
On mintlify.com/docs: ~410–480 KB of JS (18–23 files), ~123 KB of fonts, LCP 1.5–1.9 s on most pages and **4.0 s on the code-blocks page**. Resend: 591 KB JS, LCP 1.2 s. Lovable and Polygon are in `../measurements.md`. These are fast enough, but well above a static-first docs site such as Starlight (30 KB JS, see below).

## 12. What Mintlify does exceptionally well
1. **A beautiful default** that makes a small team look established in hours: "Docs just look 2x prettier, with just couple of hours of work" ([r/buildinpublic](https://www.reddit.com/r/buildinpublic/comments/1l9exar/we_moved_to_mintlify_and_our_developer_docs_got/)).
2. **A rich, opinionated MDX component set**, including AI-era components (Prompt, Visibility, Tree).
3. **API reference with sticky multi-language samples, a response panel and a live playground** on every plan.
4. **Copy-page / open-in-LLM** controls and agent endpoints on every page.
5. Content stays in your Git repo as MDX ("you own the content and can take it to another platform later") ([pricing FAQ](https://www.mintlify.com/pricing)).

## 13. What users dislike (cited)
- **Price jumps.** Free (5 editors). **Starter $150/mo** (annual) or $180 monthly. **Pro $450/mo** (annual) or $540 monthly. Enterprise custom ([pricing](https://www.mintlify.com/pricing)). One user: "Mintlify can become super expensive (540 per month, and if you count automations it can go upto 1000 per month)… gitbooks is half the price with the same features, Mintlify really did a rug-pull" ([r/microsaas](https://www.reddit.com/r/microsaas/comments/1wlmfs3/has_anyone_here_switched_to_a_dedicated/)). Fern notes that Pro replaced a seat-based model of roughly $15–20 per editor ([Fern](https://buildwithfern.com/post/mintlify-reviews-pricing-alternatives)).
- **Editor regressions and AI push.** "Strongarming AI usage into the editor… Removing the ability to manage and organize repo files from the editor… one step forward with AI, they're taking five steps back in manual usage" ([r/SaaS](https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/)). In the same thread: "I ended up going with fumadocs… too many quirks and issues like 'Failed to publish/failed to merge errors'".
- **Sameness.** Themes don't match a brand's site without CSS work (see above). The blueprint look is now recognizable as "a Mintlify site".
- **Closed platform.** The platform is proprietary (per Fern's review). Self-hosting is Enterprise-only ([pricing](https://www.mintlify.com/pricing)).
- **Security history.** In March 2024, 91 customer GitHub tokens were compromised via leaked admin tokens ([Mintlify incident report](https://www.mintlify.com/blog/incident-march-13), [SecurityWeek](https://www.securityweek.com/mintlify-data-breach-leads-to-exposure-of-customer-github-tokens/), [HN](https://news.ycombinator.com/item?id=39730255)). In November 2025, researchers found cross-customer static asset access (cross-domain XSS via SVG), SSR code execution through MDX, a downgrade attack and a dashboard IDOR ([Mintlify security event](https://www.mintlify.com/blog/working-with-security-researchers-november-2025)).
- **llms.txt quality for large API docs.** Page descriptions are truncated to 300 characters, and the suggested workaround "defeats the purpose of using a managed documentation platform" ([GitHub discussion #6148](https://github.com/orgs/mintlify/discussions/6148)).

## 14. Lessons for mdx.new
- Match it on: component richness, a sticky multi-language API sample panel, copy-page-for-LLM, and a docs home that acts as a router.
- Beat it on: **a theme that adopts the customer's brand** (token-driven, not one fixed look), **an open-source core with first-class self-hosting**, **predictable pricing** (no credit meter for basic AI search), **sandboxed MDX** (no SSR code execution; per-tenant asset isolation), **contrast guards** that stop customizations from failing WCAG, **a bigger body size** (16–18 px) and **a narrower measure**.
