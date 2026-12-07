# Open-source doc frameworks: Docusaurus, Nextra, Fumadocs, Starlight

> These are the self-hosted alternatives mdx.new competes with for developers who don't want a SaaS. Captured 2026-12-06 (desktop 1440×900, mobile 390×844 @2x, dark via `prefers-color-scheme`). All numbers are single-run lab samples (`../measurements.md`).

## Summary comparison
| | Docusaurus (Meta) | Nextra 4 (The Guild) | Fumadocs | Starlight (Astro) |
|---|---|---|---|---|
| Stack | React SPA + SSG | Next.js App Router | Next.js (also React Router, TanStack Start, Waku, Astro adapters) | Astro (zero-JS by default) |
| Body type | System stack 16 / 26.4 (1.65) | System `ui-sans-serif` 16 / 28 (1.75) | Geist 16 / 28 (1.75) | System stack 16 / 28 (1.75) |
| Measure (est.) | **~122 ch** (very wide) | ~104 ch | ~108 ch | ~100–105 ch |
| H1 | 48 / 700 | 36 / 700 / −0.9 px | 28 / 600 | 42 / 600 |
| Code font | `ui-monospace` 14.4 px | (theme) | JetBrains Mono 13 px | `ui-monospace` 14 px |
| Left sidebar | 300 px | 256 px | 268 px | not isolated by script (right TOC column 360 px) |
| Search | Algolia DocSearch (+ "Ask AI" row) | Pagefind | Orama (default) / Algolia | Pagefind |
| JS transferred | 731 KB / 69 files | 693 KB | 558 KB | **30 KB / 8 files** |
| Total transfer | 801 KB | 1,114 KB | 800 KB | **65–68 KB** |
| LCP (lab) | 1.24 s | 0.90 s | 0.56–0.91 s | 0.95–0.97 s |
| axe A/AA issues | contrast 1, image-alt 1 (critical), nested-interactive 1 | button-name 1 (critical), nested-interactive 3 | contrast 1–17, svg-img-alt 1 | **none detected** |

Search back-ends were confirmed on each project's docs: [Docusaurus search](https://docusaurus.io/docs/search), [Nextra search](https://nextra.site/docs/guide/search), [Fumadocs search](https://www.fumadocs.dev/docs/headless/search), [Starlight site search](https://starlight.astro.build/guides/site-search/).

---

## Docusaurus
Screenshots: `../screenshots/docusaurus/docs-intro--desktop-light.png`, `--desktop-dark.png`, `--mobile-light.png`, `--search-open.png`

- **Layout.** An announcement bar ("Docusaurus v3.10 is out! 🥳") above a top navbar (Docs / API / Blog / Showcase / Community, a version dropdown, language, GitHub, theme toggle, search). A collapsible left sidebar has a « collapse button at the bottom. Content starts with breadcrumbs (home icon › page) and a **"Version: 3.10.2" badge**. A right TOC lists nested headings.
- **Mobile.** A hamburger and search in the header. The TOC becomes an **"On this page" collapsible row** above the H1. This is a good pattern.
- **Search.** The Algolia DocSearch modal puts an "Ask AI: install" row at the top. Results are grouped by section, with tree lines showing heading hierarchy and keyboard hints in the footer.
- **Strengths.** Maturity, versioning, i18n, blog plus docs plus marketing pages in one site, and a big plugin ecosystem.
- **User complaints.**
  - Builds are slow at scale: "Site bundling takes 12min · Site SSG takes 27min" on a large site ([GitHub discussion #11140](https://github.com/meta/docusaurus/discussions/11140)). On HN: "a single build took over 30 minutes" ([HN](https://news.ycombinator.com/item?id=44074626)).
  - The default look is generic and hard to restyle: "I hope to find one that suited my case better, something more readable… unable to find any Docusaurus theme or CSS tweaks" ([r/webdev](https://www.reddit.com/r/webdev/comments/1cwdgr9/docusaurus_themes_or_css_tweaks/)).
  - Algolia DocSearch setup is fragile. Misconfigured crawler facets return no results ([issue #9532](https://github.com/facebook/docusaurus/issues/9532)).
- **Design notes.** Lines at ~122 characters are the widest measure we recorded. Emoji-led bullet lists and a cartoon hero make it read as a hobbyist site.

## Nextra 4
Screenshots: `../screenshots/nextra/docs--desktop-light.png`, `--desktop-dark.png`, `--mobile-light.png`

- **Layout.** Top nav with documentation links, versions dropdown, a search field (⌘K) and GitHub. Left sidebar with a **theme selector ("System") pinned at the bottom**. Article with breadcrumbs and a "Copy page" split button. The right column has "On This Page", "Question? Give us feedback", "Edit this page on GitHub" and sponsor cards. An "Ask AI" floating pill sits bottom-right.
- **Bug spotted (mobile):** the H1 "Introduction" **breaks mid-word ("Introductio / n")** at 390 px. Large headings need `overflow-wrap`/`hyphens` and fluid sizing (`nextra/docs--mobile-light.png`).
- **User complaints.** Upgrades break things: Next.js 16 / Turbopack made Nextra's MDX loader not run ("Invalid input: expected nonoptional…") ([discussion #4988](https://github.com/shuding/nextra/discussions/4988)). Dev memory reached about 8.4 GB and OOM on large sites ([issue #3675](https://github.com/shuding/nextra/issues/3675)).

## Fumadocs
Screenshots: `../screenshots/fumadocs/docs--desktop-light.png`, `--desktop-dark.png`, `--mobile-light.png`, `--search-open.png`, `ui-components--desktop-light.png`

- **Layout signature.** The content sits on a **raised, rounded "sheet"** over a slightly tinted canvas. The sidebar sits on the canvas and holds a **product/framework switcher** ("Framework ▾") at the top, then a **search field inside the sidebar** (⌘K), then icon-led nav items. A warm amber accent marks the active item.
- **Agent-first touches.** "Copy Markdown" and "Open ▾" (in ChatGPT, Claude, etc.) under every H1, plus a "Using an AI agent?" callout with a **Copy Instructions** button.
- **Search modal.** Results show a breadcrumb (Docs › Fumadocs Core › Guide), page title, matched heading and snippet with highlighted terms, and a **filter dropdown** at the bottom.
- **Mobile.** A sticky "Introduction ▾" bar is the in-page TOC. Header icons open search and the sidebar.
- **Sentiment.** "It looks great out of the box and supports a product switcher… OpenAPI imports and API playgrounds… just a fully fledged (nextjs) app that is entirely customizable" ([HN](https://news.ycombinator.com/item?id=44110799)). One Mintlify user left for Fumadocs ([r/SaaS](https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/)).
- **Watch-outs.** 17 contrast failures on the components page (muted descriptions in cards). The body text on the intro page is 14 px, which is small.

## Starlight (Astro)
Screenshots: `../screenshots/starlight/docs--desktop-light.png`, `--desktop-dark.png`, `--mobile-light.png`, `--search-open.png`, `components--desktop-light.png`

- **Layout.** Full-width header (logo, search, social icons, "Auto" theme select, language). Left sidebar with the **active item as a filled accent pill**. Right "On this page" TOC. Indigo/purple accent.
- **Code and content.** **Expressive Code** frames: terminal blocks with window dots, file-name tabs on editor frames, copy button ([Authoring content](https://starlight.astro.build/guides/authoring-content/)). **Synced package-manager tabs** (npm / pnpm / Yarn). "Asides" (callouts) with an icon and title on a tinted background.
- **Search.** Pagefind modal ("7 results for install") with per-page groups and nested heading hits. It is fully static with no third-party service.
- **Performance and a11y.** It is **the lightest site we measured**: 15 requests, ~65 KB transferred, 30 KB JS, LCP ≈ 0.95 s. **No axe violations detected.** Skip link present.
- **User complaints.** It's hard to build marketing pages or non-docs routes. One team needed "an ugly hack to make sure the default path is /docs" ([HN](https://news.ycombinator.com/item?id=44074626)). There are maturity and funding concerns compared with Meta-backed Docusaurus. The Astro team answers that Starlight is core to Astro and funded via Open Collective (same thread).

## Lessons for mdx.new
1. **Starlight sets the performance and a11y bar.** A premium platform should match ~30 KB of baseline JS and zero axe violations, then add interactivity as islands.
2. **Fumadocs shows how to read "premium" without copying Mintlify**: a raised content sheet, a product switcher, and agent-first controls.
3. **Every framework ships a measure of 100+ characters.** A disciplined 65–75 ch column is a visible point of difference.
4. **Mobile TOC as a sticky "On this page ▾" bar** (Docusaurus, Fumadocs, Starlight) beats hiding it.
5. **Static search (Pagefind/Orama) avoids Algolia setup pain.** Add a hosted semantic layer on top only when it's wanted.
6. **Pain to solve:** build time at scale (incremental builds), upgrade breakage (stable content format, decoupled from the framework major version), and marketing pages alongside docs.
