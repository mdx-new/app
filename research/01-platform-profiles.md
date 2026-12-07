# 01 — Platform profiles

Each profile answers: *What is it? What do people love? What do they dislike? Why do they leave? What is missing?*
All URLs are original sources (see [`06-sources.md`](06-sources.md) for reliability tags). Dates are when the item was posted; vote counts were taken on 2026-12-05.

Contents: [Mintlify](#mintlify) · [GitBook](#gitbook) · [ReadMe](#readme) · [Docusaurus](#docusaurus) · [Fumadocs](#fumadocs) · [Nextra](#nextra) · [VitePress](#vitepress) · [Starlight](#starlight) · [Adjacent tools](#adjacent-tools-mkdocs-material--zensical-redocly--scalar--fern-context7)

---

## Mintlify

**What it is.** Closed-source hosted docs platform (YC W22). Docs are MDX files in a Git repo plus a web editor; hosting, search, API playground, an MCP server and AI features are managed by the vendor. Public GitHub repos are only the docs and a starter (`mintlify/docs` 469 ★, MIT) — the platform is not open source. Its pricing page shows Microsoft and Amazon logos; other sources name Anthropic (AWS Marketplace listing) and Discord, Vercel and Cursor (security write-up) as customers.

**Price (verified 2026-12-05, https://www.mintlify.com/pricing).**
* Free: 5 editors, custom domain, web editor, Git sync, MCP server, API playground, custom React/CSS/JS.
* Pro: **$450/mo billed annually, $540 monthly.** Unlimited editors, reader-facing Assistant, writing Agent, Autopilot (opens PRs when code changes), preview deployments, 10,000 credits/month, $0.01 per extra credit. Assistant answer = 25 credits ($0.25); Autopilot update = 250 credits ($2.50).
* Not on Free: reader feedback, webhooks, **analytics (platform and agent)**, preview deployments, password-protected docs.
* Enterprise only: SSO/OAuth/JWT docs login, RBAC, audit logs, **PDF export**, **instant rollbacks**, white-labeling, **search filters**, multi-repo, EU hosting, **self-hosting**.

**What people love.**
* Looks great immediately: "The defaults are actually beautiful" and "docs-as-code workflow changed everything — Engineers can review docs the same way they review code" (solo technical writer, https://dev.to/daisyauma/-why-i-chose-mintlify-and-what-i-wish-i-knew-earlier-1b2l).
* Fast setup: "you get started in 5 minutes, the default theme looks good" (Agenta, https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why).
* Visual + Markdown editing and a clean experience (r/SaaS OP listed these as the reasons they chose it).
* G2 snippets: "clean UX and continuous update of new features"; "Fast Deploys, AI Search, and Great Collaboration" (https://g2.com/products/mintlify/reviews). Gartner Peer Insights snippet praises "the success team behind it".

**What people dislike.**
* **Cost jump and structure.** "Easy to set up but it was a nightmare to maintain and then let's not talk about their pricing. It starts at 300 bucks. Seriously?" (https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/). "The price becomes steep once I need to onboard more employees." (https://www.reddit.com/r/SaaS/comments/1p96zot/what_platformsoftware_do_you_use_for_your_public/). HN: "mintlify is too expensive for me" (https://news.ycombinator.com/item?id=48936767). G2 snippet (2026-11-27): "The biggest drawback is the steep jump in pricing and how quickly AI credit limits can run out."
* **AI pushed into the editor while manual features regress.** "Strongarming AI usage into the editor... Removing the ability to manage and organize repo files from the editor... It really feels like by taking one step forward with AI, they're taking five steps back in manual usage." (r/SaaS, 2026-05).
* **Reliability quirks.** "Failed to publish / failed to merge errors" caused one user to switch to Fumadocs (same thread). Starter repo: `mint dev` broke on Node 25 (https://github.com/mintlify/starter/issues/116) and treats `changelog.md` as missing while `changelog.mdx` works (#146).
* **Confusing UX.** Two screens both titled "Site settings"; "Dashboard" link naming (same thread). "They tell me that my feedback is sent to their developers, but I honestly do not believe it."
* **Learning curve and workarounds.** One config file (`docs.json`) controls everything; image-path quirks; dark/light image swap and deep navigation need workarounds (dev.to review above).
* **Perceived lock-in/limits.** "you are limited in customization... the moment you want to change things it is quite expensive" (Agenta). Snippets "only works on top-level" (https://github.com/mintlify/docs/issues/183). Custom React components request, 12 👍 (https://github.com/mintlify/docs/issues/88, 2023 — now offered on all plans per the pricing page).
* **Speed of published sites.** "The sites are loading way too slow" (r/opensource commenter on Mintlify-powered docs; anecdotal) https://www.reddit.com/r/opensource/comments/1mjd989/we_grew_tired_of_how_expensive_documentation/
* **Security record.** 2025-12 disclosure of five CVEs including server-side MDX remote code execution and cross-site scripting on customers' own domains (https://eva.ac/blog/mintlify/; HN https://news.ycombinator.com/item?id=46317546, 178 pts); 2024 GitHub token leak (https://news.ycombinator.com/item?id=39730255, 130 pts). HN reaction to the $5k bounty and the severity: "Allowing untrusted code from your customers to be executed in a shared environment with no isolation is like, extremely amateurish."
* **Fit.** "my team evaluated mintlify, and it didn't seem as relevant to our end-user software docs" (non-developer product docs).

**Why people leave, and to what.** Mintlify → Docusaurus (cost + one-editor limit + customization; "straight forward, we spent one day at most"); Mintlify → Fumadocs (publish errors, wants open source); Mintlify → cheaper hosted clones (Docsalot, Dokly, Jamdesk, Docs.dev — founder-promo claims).

**Missing / requested** (public repos): local OpenAPI files (10 👍, https://github.com/mintlify/docs/issues/617), better OpenAPI upload handling (https://github.com/mintlify/docs/issues/345), multiple versions per navigation group (#402), configurable suggest-edit branch (#99), sidebar group collapse config (#881), reusable content that works in nested folders.

---

## GitBook

**What it is.** Closed-source hosted wiki/docs platform with a block-based visual editor and optional GitHub/GitLab sync. The renderer repo `GitbookIO/gitbook` is open (GPL-3.0, 29.1k ★) but the editor/hosting is not.

**Price (verified 2026-12-05, https://www.gitbook.com/pricing).**
* Free: **1 user**, visual editor, Git sync, auto MCP server, llms.txt/`.md` versions.
* Essential: **$65 per site/month + $12 per user/month** (annual; $79 + $15 monthly). Includes $20 AI credits.
* Ultimate: **$249 per site/month + $12 per user** ($299 + $15 monthly). $100 AI credits, **authenticated access**, Assistant chat, AI insights, Agent.
* Enterprise: SAML SSO, IP allowlists.
* Example on their own calculator: 1 Ultimate site + 1 user = **$261/month, $3,132/year**. Extra AI credits: 10,000 for $90/month.

**What people love.** Gentle learning curve and non-technical editing: "clean UI, non-tech writers can use it easily" (https://reddit.com/r/webdev/comments/1q79hq3/advice_needed_on_stack_for_kb); "impressive change control / merge feature sets" (https://reddit.com/r/sysadmin/comments/1fk2thv/looking_for_options_for_web_based_saas); "Lets PMs and support edit docs without opening a PR" (r/knowledgebasetools snippet). Easy to leave because content is Markdown (vendor blog; treat cautiously).

**What people dislike.**
* **Pricing change/structure.** "We've been using GitBook for like two years and honestly it was solid. Then they announced the pricing change and... yeah, no." (https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/). "GitBook (which got very expensive)" (HN 2022, https://news.ycombinator.com/item?id=33842525). Ask HN: "limitations of their free tier and steep pricing jumps. Also their limited customization for API-specific features like request/response examples." (https://news.ycombinator.com/item?id=43984087).
* **Customization limits.** Capterra snippets: "Customization options for layout and design are somewhat limited"; G2 (2026-08): "Some of the more advanced formatting or custom layout options feel limited compared to more flexible documentation tools".
* **Performance.** Capterra snippets: "backend feels a little clunky and slow at times"; "Often, I am unable to click off of a menu."
* **Merge/versioning pain.** "errors with merging multiple documentation versions from multiple owners, which lead to lost of some data" (Capterra snippet).
* **Trust/ops.** Nov 2026 breach, 3 status sites, delayed customer notice (https://news.ycombinator.com/item?id=50354336); 2020 domain-block outage (https://news.ycombinator.com/item?id=23417046); i18n "not SEO friendly and not language detector" (HN 2023, https://news.ycombinator.com/item?id=35124430).
* **Not truly Markdown-first for some users.** "No markdown. GitBook has their own proprietary file format" (vendor blog jamdesk — treat with caution).

**Why people leave, and to what.** → MkDocs + GitHub Actions ("costs us nothing... pipeline lives in version control where it belongs"), → Fumadocs ("great… Only thing it misses is a Visual Editor"), → ReadMe (mixed: "conversion regret" for non-API docs), → cheaper hosted clones.

**Missing / requested.** Cheaper team scaling; API-doc customization; stronger Markdown fidelity; per-locale SEO.

---

## ReadMe

**What it is.** Closed-source hosted API-docs hub with interactive API reference, API-usage metrics, and "Ask AI". Strength is connecting docs to API usage ("see which endpoints people are actually [using]").

**Price (verified 2026-12-05, https://docs.readme.com/main/docs/plans-and-pricing).** Starter $0 (1 project, 7 days analytics, MCP, llms.txt, **Ask AI is a $150/mo add-on**); Pro **$250/mo** (reviews, branching, AI Linter, AI Writer, Ask AI Lite); Enterprise custom (private AI context, aggregated metrics, SLAs, unlimited seats).

**What people love.** "excels with their API tools" (r/technicalwriting 2023); "gives you the 'try it' explorer plus you can see which endpoints people are actually [using]" (https://reddit.com/r/KnowledgeBaseSoftware/comments/1sl4r1r/gitbook_alternative_roundup_what_are_teams); "Their ask ai function and linter tool are solid" (https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/).

**What people dislike.**
* **Price at scale.** A technical writer was quoted **$36k for two sites** with ~15 seats — "2-10x more expensive than other tools" — and left for Redocly (same thread). "$99–$299/month just to make my docs not look like Swagger UI?" (https://www.reddit.com/r/indiehackers/comments/1mf4u14/why_are_api_doc_tools_so_damn_expensive/). Third-party analysis says the config most teams buy is $400/mo because reader AI is a separate add-on (documentation.ai — vendor).
* **Maintenance/workflow.** "We're running away from ReadMe. Maintenance has been difficult. It doesn't work well with our pipelines. There is no staging. You can't have review branches that people can see in the app." (same thread).
* **Narrow shape.** "if you need more than API docs; tutorials, conceptual guides... it starts to feel like you're fighting the platform" (dev.to review); "I frankly don't recommend it" if you don't use API tooling (r/technicalwriting 2023). G2 snippet: "I can only organize knowledge into Guides, API Reference, Changelog, Recipes…".
* **Learning curve/clicks.** "steep learning curve… a whole lot of extra clicking" (r/node 2023, snippet).
* **Open CLI friction** (`readmeio/rdme`): overwriting docs doesn't update sub-pages (https://github.com/readmeio/rdme/issues/1173), "Docs CLI can't delete pages" (#1354), restore `--dryRun` (#1349); `readmeio/markdown`: Mermaid support request open since 2023 (#700), "React 19 support?" (#1573).

**Why people leave.** Price (→ Redocly, ApiDog, Fern, MkDocs/Docusaurus), pipeline fit, needing docs behind login without enterprise jump.

---

## Docusaurus

**What it is.** Open-source (MIT) React documentation framework from Meta. 66.9k ★, 468 open issues. Latest stable 3.10.2 (2026-07-10); **v4 canaries shipping weekly**, Rspack/Node 24/React 19.2 (https://github.com/facebook/docusaurus/issues/11719).

**What people love.** Free, flexible, versioning done well ("Docusaurus handles multiple versions extremely well" — HN), lowest barrier for GitHub-literate teams, plugin ecosystem, good error messages. Maintainer is active and responsive on HN/Reddit.

**What people dislike.**
* **No modern-CSS story:** "New Tailwind theme" is the most-reacted open issue in this research — **163 👍**, 62 comments, open since 2020 (https://github.com/facebook/docusaurus/issues/2961).
* **Build time and memory at scale:** "Reduce build time and memory usage" 41 👍 / 131 comments since 2021 (https://github.com/facebook/docusaurus/issues/4765); CI OOM for ~14k files (https://github.com/facebook/docusaurus/discussions/11745). Docusaurus "Faster" (Rspack/SWC) is the response (https://github.com/facebook/docusaurus/issues/10556).
* **Default look needs work:** "the default theme does not look good, so you need a bit of work... Expect at least a couple of days" (Agenta). Search needs Algolia or a plugin; OpenAPI needs a plugin.
* **Navigation limits at scale:** "nesting sections into sections, became really hard to organise the navigation. When it was <50 pages it was great - now >100 it just became unusable. The final blow was needing to bring team members onboard from other disciplines... markdown was lost on them" (https://news.ycombinator.com/item?id=33842525).
* **Versioning duplicates files:** "for each new version you have to manually duplicate every markdown file, which creates a huge [repo]" (r/opensource 2022 snippet).
* **No auth, no WYSIWYG:** "Static sites by definition don't support [login]" — Docusaurus was "a no go" for customer-only docs (r/technicalwriting).
* **Not for non-technical editors:** React/MDX knowledge needed (HN, Reddit).

**Why people leave.** → Starlight (lighter, "heavyweight and opinionated"), → Fumadocs ("couldn't be happier"), → Mintlify/GitBook (to avoid "maintaining a website"), → VitePress (leaner).

**Most requested open items:** Tailwind theme (163), PDF download (79, https://github.com/facebook/docusaurus/issues/969), ESM migration (43), faster builds (57), llms.txt plugin (36, #10899), contributor profiles per page (26, #6218), global code-wrap toggle (23, #7875), more sidebar control (20, #5689), Shiki (18, #9122), "Copy page for people + LLMs" (14, #11333), GFM callouts (9, #7471), React Server Components (12, #9089), version dropdown (11, #5706), social cards (10, #2968).

---

## Fumadocs

**What it is.** Open-source (MIT) React/Next.js-first docs framework/UI kit (13.8k ★ in `fuma-nama/fumadocs`; **only 5 open issues**; near-daily releases, `fumadocs-core` 16.19.11 on 2026-12-04). Comes with OpenAPI pages + playground, TypeScript docs generation, product switcher, MDX source, search.

**What people love.** "looks great out of the box and supports a product switcher... OpenAPI imports and API playgrounds... fully fledged (nextjs) app that is entirely customizable with relative ease. We just moved to it from Docusaurus and couldn't be happier." (HN https://news.ycombinator.com/item?id=44074626). "the routing and mdx handling are what keep me on it" (r/webdev). Recommended repeatedly as the self-hosted answer when leaving Mintlify/GitBook.

**What people dislike.**
* **Generic default theme:** "the default theme is so generic, feels like every other docs theme." (https://www.reddit.com/r/webdev/comments/1unyzrb/any_fumadocs_alternatives_cause_i_hate_the_ui/).
* **No visual editor / CMS:** "Being able to visually move folders around, write more easily, etc is too important so I didnt go with fuma." (r/SaaS thread); "Only thing it misses is a Visual Editor." A Tina CMS adapter has been requested (https://github.com/fuma-nama/fumadocs/discussions/3325).
* **React/Next.js knowledge required:** its own comparison page says "you may need more knowledge of React.js to get started" and "I wouldn't recommend switching to Fumadocs from Mintlify if you're satisfied" (https://fumadocs.dev/docs/comparisons).
* **Runtime/deploy friction:** Cloudflare Workers bundle size with OpenAPI (https://github.com/fuma-nama/fumadocs/issues/2910), TanStack Start templates failing builds (#3104, #2866), zod v4 monorepo postinstall error (#2860), "How to elegantly upgrade" (discussion #2537), "TIL that .gitignore can break dev builds" (#2470).
* **Performance plan:** "[Plan] Performance Improvements" 13 👍 (#1270).

**Missing:** visual editing/CMS, built-in auth, analytics ("Extend Fumadocs to Support Reading Analytics" #2733), native TypeDoc (8 ^, #2920), SvelteKit/other-framework port (#2928).

---

## Nextra

**What it is.** Open-source (MIT) Next.js docs/blog framework (14.0k ★, 321 open issues). Latest npm `4.6.1` published **2025-12-04** — no release in about a year, though commits continue and the "Nextra 5" tracking issue has been open since 2024-09.

**What people love.** Simple MDX-in-Next.js start; "Nextra is awesome for docs" threads; inspired Fumadocs' `meta.json` conventions.

**What people dislike.**
* **Integrating into an existing Next.js app is hard:** "Am i Dumb or integrating Nextra v4 with existing Next.js project is tough?" (https://reddit.com/r/nextjs/comments/1mgs61y/am_i_dumb_or_integrating_nextra_v4_with_existing); discussion "It'd be nice to integrate Nextra with an existing NextJS project" 21 ^ (https://github.com/shuding/nextra/discussions/93). v4 App Router errors ("createContext only works in Client Components", `private-next-root-dir/app/page.md` not found — #4703, #4710).
* **Framework treadmill:** users asked for "Next 16.2.5 support (because of Next.js vulnerability)" (11 👍, #5003).
* **"Feels limited":** no tagging, weak search (r/nextjs 2022); "Limited customization options for Docs theme components" (#2926).
* **Missing:** **versioned docs 42 👍** (open since 2020-11, https://github.com/shuding/nextra/issues/20), **interactive API docs 28 👍** (#1380), user authentication 26 ^ (discussion #444), "AI Docs Integration" (#1755), live editor (#1991), PDF export (#1983), exclude pages from search 12 ^ (#1347).

**Why people leave.** → Fumadocs ("way more user-friendly and packed with features compared to Nextra").

---

## VitePress

**What it is.** Open-source (MIT) Vite + Vue static site generator (18.5k ★, 391 open issues). The `latest` npm tag is **1.6.4**; v2 has been in alpha for years (`2.0.0-alpha.21`, 2026-10-25). Maintainer said in Aug 2026: "trying to land all the planned breaking changes soon and once they are done we will move to beta... Most likely no sooner than September" (https://github.com/vuejs/vitepress/discussions/5072).

**What people love.** "lot cleaner, leaner, and simpler than Docusaurus", "super fast, and very easy to publish", "feels great to design the website using proper Vue components".

**What people dislike.**
* **No versioning:** **37 👍**, open since 2020-10 (https://github.com/vuejs/vitepress/issues/109).
* **Theming/Vue limits:** "gave up because the themeing is limiting... Vue components weren't full-class citizens in pages" (HN https://news.ycombinator.com/item?id=41648112).
* **Gaps:** searchable tags (20, #3254), auto-sidebar (17, #1297), plugin API (17, #3966), synced code-group tabs (14, #2954), index-page feature (13, #794), single-file output (13, #3461), **llms.txt generation** (12, #4590), click-to-zoom images (11, 29 comments, #854), dynamic routes missing from local search (#2939), breadcrumbs (#3534), link previews (#3263).
* **Audience:** Vue-centric; "no post list, tags, RSS or authors" without add-ons.
* **Roadmap opacity:** v2 timeline threads (34 ^, #5072) — people ask for a checklist.

---

## Starlight

**What it is.** Open-source (MIT) docs theme/framework on Astro (9.7k ★, only 28 open issues, `@astrojs/starlight` 0.43.2 — still pre-1.0). Funded by Astro; maintained "as a core part of our project" (Astro core member on HN). Static, fast, Pagefind search, built-in i18n.

**What people love.** Performance, i18n, built-in components, Expressive Code; "Starlight is the shit! It's so powerful and easy to use." (r/reactjs 2023); "heavyweight and opinionated" Docusaurus left behind (HN).

**What people dislike.** Docs-only shape: "When I tried to create marketing pages with Starlight in addition to the technical documentation, I nearly gave up... It even took an ugly hack to make sure the default path is /docs" (https://news.ycombinator.com/item?id=44074626); "disappointed to find that starlight is meant to be the entire site instead of part of a larger Astro site". Maturity/versioning concerns (HN). Component-parsing differences on edge runtimes (https://github.com/withastro/starlight/issues/4194).

**Most requested (Discussions):** Mermaid out of the box 47 ^ (#1259), rename labels of autogenerated sidebar folders 38 ^ (#972), redesign proposal 27 ^ (#1701), configurable navbar 24 ^ (#963), external icon sets 24 ^ (#967), sidebar icons 23 ^ (#2159), serve from custom subpath 23 ^ (#966), heading anchor links 21 ^ (#1239), preserve nav scroll/toggle state 19 ^ (#971), more built-in components 17 ^ (#1491), quiz/checklist component 16 ^ (#2151), **private docs with auth/JWT 14 ^** (#1348), multi-instance docs 14 ^ (#956). Mobile issue: splash template can't reach social/theme/language menu, 9 👍 (https://github.com/withastro/starlight/issues/977).

---

## Adjacent tools: MkDocs/Material → Zensical, Redocly / Scalar / Fern, Context7

* **MkDocs + Material for MkDocs** (Python): "MkDocs must be considered a supply chain risk, since it's unmaintained since August 2024" and Material is in maintenance mode with fixes only until **2027-05-05**; successor **Zensical** (MIT, 6.3k ★) reads `mkdocs.yml` but supports only a subset of plugins (~30 per the MkDocs NG page); forks MkDocs NG, MaterialX, Sumi exist (https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/ ; https://mkdocs-ng.org/user-guide/material-end-of-life). A displaced, docs-as-code, often Python-heavy audience.
* **Redocly / Redoc** (26k ★ MIT / commercial Realm): free reference rendering; paid portal; "$12k to $40k" jump when data residency was needed; security team flagged server locations (r/technicalwriting).
* **Scalar** (16.5k ★ MIT): open-source API reference; **Fern** (3.8k ★ Apache-2.0): SDK + docs generator.
* **Context7** (65.9k ★): MCP server serving library docs to coding agents. Its issue tracker is the best public evidence of what developers want from docs-for-AI (see [`04-ai-documentation-agents.md`](04-ai-documentation-agents.md)).
