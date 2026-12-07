# GitBook: deep dive

> Observed on 2026-12-06 with headless Chromium (Playwright) at 1440×900 (desktop) and 390×844 @2x (mobile). Measurements are single-run lab samples (see `../measurements.md`). Sites studied: gitbook.com/docs (GitBook's own docs), plus customer sites docs.snyk.io, docs.n8n.io and docs.zama.ai (confirmed GitBook via page source).

## 1. Positioning in one line
A block-based WYSIWYG knowledge editor (Notion-like) that publishes polished docs sites. Its strength is that non-engineers can author. Its weakness is limited control over the published site, with price scaling per site and per seat.

## 2. Screenshots

| View | File |
|---|---|
| Docs home, desktop light | ![](../screenshots/gitbook/docs-home--desktop-light.png) |
| Docs home, dark (theme toggle; page scrolled to footer) | ![](../screenshots/gitbook/docs-home--desktop-dark-toggle-footer.png) |
| `prefers-color-scheme: dark` emulated, still rendered light | `../screenshots/gitbook/docs-home--prefers-dark-emulated-still-light.png` |
| Search open (typed "install") | ![](../screenshots/gitbook/docs-home--search-open.png) |
| GitBook Assistant (AI) side panel | ![](../screenshots/gitbook/docs-home--ai-assistant-open.png) |
| Article (Blocks) desktop / mobile | `../screenshots/gitbook/docs-article-editor--desktop-light.png`, `--mobile-light.png` |
| API reference (OpenAPI block), light / dark / mobile | `../screenshots/gitbook/api-reference--desktop-light.png`, `--desktop-dark-toggle.png`, `--mobile-light.png` |
| Customer: Snyk (gradient/bold theme with hero banner) | `../screenshots/gitbook/customer-snyk--desktop-light.png` |
| Customer: n8n (custom accent, image cards) | `../screenshots/gitbook/customer-n8n--desktop-light.png`, `--mobile-light.png` |
| Customer: Zama (gradient theme, light + dark) | `../screenshots/gitbook/customer-zama--desktop-light.png`, `--desktop-dark-toggle.png` |
| Marketing site | `../screenshots/gitbook/marketing-home--desktop-light.png` |
| Full-length captures | every `*--desktop-light-long.png` (first 2,700 px) |

## 3. UI and layout
- **Three-column reading layout.** A left sidebar about 288 px wide (measured on every GitBook site we sampled), a center article column with a 768 px paragraph width, and a right column that holds the "On this page" TOC plus a "Was this helpful?" emoji rating. The TOC uses a vertical accent-colored rail for the active item.
- **Header in two tiers.** The top row holds the logo, search input (`Ctrl K`), an **Ask** button (AI) and site links/CTAs. The second row holds **site sections** as tabs (e.g. Documentation / Developers / Resources), each with an icon. Language selector sits on the right.
- **Sidebar.** Uppercase, letter-spaced group labels ("GET STARTED", "CREATE CONTENT"). Items are compact (~13 px). The active item gets accent text and a vertical bar. Nested groups expand with chevrons. A "Powered by GitBook" pill is pinned at the sidebar bottom and cannot be removed on any plan ([GitBook docs: Site customization](https://gitbook.com/docs/publishing-documentation/customization)).
- **Page header.** Breadcrumb (section › page), an optional page icon, then H1 (36 px / 700 / −0.9 px tracking). A lead paragraph sits in muted color. A per-page **Ask** dropdown and a **Copy** (page as Markdown / open in LLM) split button sit top-right of the article.
- **Theme toggle** (sun / system / moon) floats at the **bottom-right of the viewport**, not in the header.
- **Customer variety is low.** Snyk, n8n and Zama all share the same skeleton (288 px sidebar, 768 px text column, identical H1 sizing). Only color, font, header style (Bold/Gradient themes) and cover images differ. GitBook states that **layout cannot be customized** and **custom CSS/HTML/JS cannot be inserted** on any plan ([source](https://gitbook.com/docs/publishing-documentation/customization)).

## 4. Typography (measured)
| Property | gitbook.com/docs | Snyk | Zama | n8n |
|---|---|---|---|---|
| Body | custom font slot `CustomFont_content`, 16 px / 26 px (1.62) | 18 / 28 (1.56) | 18 / 28 | 16 / 26 |
| Measure (estimated chars/line) | ~98–100 | ~95 | ~88 | ~103 |
| H1 | 36 px / 700 / −0.9 px | same | same | same |
| Code | IBM Plex Mono 16 px (API page) | – | – | custom mono 14 px |

Takeaway: the type is comfortable, but the text column runs **~90–100 characters per line**. That is above the 50–75 range Baymard recommends ([Baymard](https://baymard.com/research-articles/line-length-readability)) and at the upper edge of Butterick's 45–90 ([Practical Typography](https://practicaltypography.com/line-length.html)).

## 5. Navigation and search
- **⌘K / Ctrl K search** expands inline from the header input instead of opening a centered modal. Results show a **breadcrumb trail above each title** (Section › Group › Page), a result count ("20 results"), and a **filter** ("All docs" vs. current section). The final row hands off to the assistant: **"Ask GitBook Assistant 'install'"** (see `docs-home--search-open.png`).
- **GitBook Assistant** opens as a right-hand drawer. It shows a greeting, suggested questions and a composer with "Based on your context". GitBook positions it as chat-first AI search that can call MCP servers and use **adaptive content** (per-visitor tailoring from cookies, URL params, etc.) ([GitBook blog](https://www.gitbook.com/blog/new-adaptive-content-gitbook-assistant)).
- **Agent-readiness.** Every page is available as Markdown by appending `.md`. There is a site-wide `llms.txt` and an MCP endpoint (`/~gitbook/mcp`). The `.md` output also carries an "Agent Instructions" footer that tells agents how to query the docs with `?ask=` ([example](https://gitbook.com/docs/publishing-documentation/customization.md)).

## 6. Content blocks
The editor ships blocks for paragraphs, H1–H3, lists, task lists, hints (callouts), quotes, code, files, images, embeds, tables, cards, tabs, expandables, drawings, OpenAPI and more. Authors insert them with `/` or a `+` gutter ([GitBook docs: Blocks](https://gitbook.com/docs/creating-content/blocks)). Hint blocks and code blocks can be themed with "semantic colors" and code themes on paid plans.

## 7. API reference
GitBook renders OpenAPI as **inline blocks inside normal pages** rather than as a separate app. Attributes appear in a left column (name, type, `required` in accent orange, constraints like `min: 2 · max: 255`, pattern). A sticky JSON example sits on the right ("THE ORGANIZATION OBJECT"). Endpoint items in the sidebar get method badges (`GET` in green). The layout is clear but less dense and less interactive than Stripe, Scalar or Mintlify (see `api-reference--desktop-light.png`).

## 8. Themes and customization
- Basic customization is available to everyone. "Advanced" customization (custom logo, fonts, icon style, footer, **Bold** and **Gradient** themes, semantic colors, code themes) needs the Essential or Ultimate site plan ([source](https://gitbook.com/docs/publishing-documentation/customization)).
- Not possible on any plan: changing layout, injecting CSS/HTML/JS, or removing "Powered by GitBook" ([source](https://gitbook.com/docs/publishing-documentation/customization)).
- Dark mode works through the toggle. In our run, GitBook's own docs **did not follow emulated `prefers-color-scheme: dark`**. Zama's dark mode also came from the toggle. The site owner can choose the default.

## 9. Accessibility (automated axe-core WCAG 2 A/AA scan, desktop)
- Every GitBook page we sampled had a **skip link** and a `<main>` landmark.
- Every page tripped **`aria-allowed-attr` (critical, 7–12 nodes)**. Most pages also had `color-contrast` failures (7–40 nodes; 40 on the API page, mostly muted gray metadata and orange "required" labels) and `link-name` issues on icon-only links. Details are in `../measurements.md`.

## 10. Performance (lab sample)
DOMContentLoaded was 0.7–1.1 s and LCP 0.38–0.63 s where measurable. Resource sizes were not exposed (cross-origin without `Timing-Allow-Origin`), so transfer bytes are n/a. The published renderer is open source (GPLv3) and self-hostable, though GitBook "does not recommend" self-hosting ([GitHub: GitbookIO/gitbook](https://github.com/GitbookIO/gitbook)).

## 11. What GitBook does exceptionally well
1. **Authoring for non-developers.** G2 summaries highlight a "clean, uncluttered interface" (17 mentions) and an "intuitive and easy to navigate" one (16 mentions) ([G2](https://www.g2.com/products/gitbook/reviews?qs=pros-and-cons)).
2. **Search that is structural.** Breadcrumbed results, section filter and a direct handoff to AI in one panel.
3. **Agent-ready output by default:** `.md` for every page, `llms.txt`, MCP.
4. **Site sections and variants** for multi-product docs, with per-section theming.
5. Restrained, professional chrome. Pages feel calm.

## 12. What users dislike (cited)
- **Price scaling per site and per seat.** Essential is $65/site/month and Ultimate $249/site/month (annual), plus $12 per extra user per month, or $79 / $299 / $15 billed monthly ([GitBook pricing](https://www.gitbook.com/pricing)). An agency on HN: "paying for GitBook for every client docs site. $65/month per site + $12/user. It adds up fast" ([HN](https://news.ycombinator.com/item?id=47314476)). Reddit: "GitBook's new pricing killed it for us" ([r/KnowledgeBaseSoftware](https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/)).
- **Editor lag and change-request friction.** "now SUPER laggy… when I type there is a huge delay, sometimes it just… freezes for like 15 seconds". "Now I have to press Edit (one more action)… it loads a change request" ([r/gitbook](https://www.reddit.com/r/gitbook/comments/qc9crm/gitbook_changed_a_few_things_some_time_ago_and/)). This thread is older, but later replies say it "hasn't been fixed after 2 years".
- **Limited formatting and layout.** G2: advanced formatting and layout options are limited, and imported content sometimes loses formatting (10 mentions) ([G2](https://www.g2.com/products/gitbook/reviews?qs=pros-and-cons)).
- **Lock-in signals.** No custom code, no layout control, a mandatory badge, and a block-based content model. Git Sync exists, but historic complaints describe "constant Github sync issues" and slow support ([HN 2020](https://news.ycombinator.com/item?id=24362566)).
- **Security and trust.** In November 2026 GitBook reported unauthorized access to infrastructure credentials. It revoked all personal API tokens and took the app and authenticated sites offline for part of a day ([Luby summary](https://luby.co/blog/gitbook-breach-what-your-docs-platform-means-for-vendor-risk/), [HN thread](https://news.ycombinator.com/item?id=50354336)).

## 13. Lessons for mdx.new
- Copy the *ideas*, not the look: breadcrumbed search with a scope filter, a search→AI handoff, `.md` mirrors with `llms.txt` and MCP, and a per-page "copy as Markdown / open in LLM" control.
- Beat it on: **layout freedom** (custom components, CSS, slots), **no forced badge**, **flat pricing**, a **tighter measure** (≤75 ch), **accessibility hygiene** (zero critical axe issues), and an editor that never blocks typing (local-first).
