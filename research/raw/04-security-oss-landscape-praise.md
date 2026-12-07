# Raw notes 04 — Security incidents, open-source clone landscape, praise quotes, release cadence

Collected 2026-12-05.

## Release cadence (npm registry, checked 2026-12-05)

| Package | `latest` tag | Latest release dates | Reading |
|---|---|---|---|
| nextra | 4.6.1 | 4.5.0 2025-09-21, 4.5.1 2025-09-27, 4.6.0 2025-10-02, **4.6.1 2025-12-04** | No stable release for ~12 months. Repo commits continue (a Typesense guide on 2026-06-23). "Nextra 5" issue open since 2024-09 (https://github.com/shuding/nextra/issues/3316). Users asked for "Next 16.2.5 support (because of Next.js vulnerability)" (https://github.com/shuding/nextra/issues/5003). |
| fumadocs-core | 16.19.11 | 4 releases between 2026-11-30 and 2026-12-04 | Extremely active, near-daily. Only 5 open GitHub issues. |
| vitepress | **1.6.4** (v2 is `next` = 2.0.0-alpha.21, 2026-10-25) | alpha.18 2026-07-06 → alpha.21 2026-10-25 | v2 has been alpha for a long time; users ask for a timeline (discussion #5072). |
| @astrojs/starlight | 0.43.2 | 0.43.0–0.43.2 in Nov 2026 | Still 0.x (no 1.0). Active. |
| @docusaurus/core | 3.10.2 | v4 canaries 2026-11-28 … 2026-12-05 | v3 stable cadence slowed (3.9.2 2025-10 → 3.10.0 2026-04 → 3.10.2 2026-07); v4 (Rspack default, Node 24, React 19.2) in canary — https://github.com/facebook/docusaurus/issues/11719 |
| mintlify (CLI) | 4.3.138 | 4 releases 2026-12-04/05 | Very active (closed-source platform; CLI is on npm). |

Docusaurus "Faster" project (https://github.com/facebook/docusaurus/issues/10556): SWC, Lightning CSS, Rspack, persistent cache, worker threads, "git-eager" VCS — built to fix the 2021 issue "Reduce build time and memory usage" (#4765, 41 +1, 131 comments). In v4 `experimental_faster` becomes default.

## Security / trust incidents (primary or near-primary)

### Mintlify — December 2025 multi-vulnerability disclosure
Write-up by security researchers (hosted at https://eva.ac/blog/mintlify/ — originally kibty.town/blog/mintlify). Summary of facts as published:
- **CVE-2025-67843 (RCE)**: Mintlify rendered customer-supplied MDX **on the server** for static pages. MDX allows JavaScript expressions, so a docs author could run code in Mintlify's server-side environment, read environment variables/tokens, and "poison the nextjs cache for everyone for any site" → mass XSS/defacement of any customer docs site. Patch: "not parsing non-simple mdx expressions on ssr, but still parsing on client".
- **CVE-2025-67842 / 67845 (XSS)**: route `/_mintlify/static/[subdomain]/…` could serve another org's SVG with script. Because some customers host docs on a **subpath of their main domain** (Discord at `/developers/docs`), a docs XSS could read the main app's localStorage token. Patch bypass via URL-encoded path traversal.
- **CVE-2025-67844**: GitHub repo owner/name not validated → view commit metadata of other authorized repos. **CVE-2025-67846**: old vulnerable Vercel deployments could be targeted ("downgrade attack").
- Bounty: $5,000. Affected customers named by the researchers: Discord, Vercel, Cursor, X.
- HN discussion: https://news.ycombinator.com/item?id=46317546 (178 pts) and https://news.ycombinator.com/item?id=46319419.
- Earlier: "Mintlify GitHub read/write token leak" (2024-03, 130 pts) https://news.ycombinator.com/item?id=39730255.
Lessons: (1) MDX is code → treat as untrusted code when hosting for others; (2) never serve user uploads (SVG) from an origin that shares cookies/storage with a customer app; (3) GitHub integrations must use minimum-scope tokens and validate repo ownership; (4) purge old deployments.

### GitBook — November 2026 breach
- HN https://news.ycombinator.com/item?id=50354336 (165 pts). Customer-support email pasted by a user: "GitBook has been the target of a sophisticated, highly targeted attack using AI agents. At 19:00 CET, November 2, the attacker gained unauthorized access to some of our infrastructure credentials"; GitBook took the app and authenticated docs sites offline while keeping public docs up.
- Complaints: three status sites with different details (gitbook.com/status, status.gitbook.com, gitbookstatus.com); no customer notification at first; security page "connect[s] to 11 3rd party domains".
- GitBook CTO engaged in thread, promised post-mortem. Official page cited in thread: https://www.gitbook.com/status/security-incident-2026-11-03.
- Earlier trust events: 2020 registrar block of gitbook.com/gitbook.io (369 pts) https://news.ycombinator.com/item?id=23417046 ; 2022 Cloudflare-partner DNS quirk that kept routing a customer's domain to GitBook after they migrated away https://news.ycombinator.com/item?id=33715575 (migration friction: "I thought I was going crazy").

### Context7 (docs-for-agents) trust threads
- #240 "Security concerns about repository documentation - any safeguards?" https://github.com/upstash/context7/issues/240 ; #29 "Resource Upload Policy Needs Stricter Validation" https://github.com/upstash/context7/issues/29 ; #824 "This is NOT the Open Source Project You Think it is" https://github.com/upstash/context7/issues/824 (closed backend).

## Open-source "Mintlify/GitBook alternative" landscape (GitHub search 2026-12-05)

| Project | Stars | License | Note |
|---|---|---|---|
| remorses/holocron | 826 | NOASSERTION | "Open source drop-in replacement for Mintlify as a Vite plugin" |
| Gram-ax/gramax | 633 | GPL-3.0 | "Open-source, self-hosted GitBook & Confluence alternative: a WYSIWYG editor over Markdown" |
| taicode-labs/clarify | 625 | AGPL-3.0 | "documentation publishing tool built for MDX and OpenAPI" |
| gitwonk/gitwonk | 579 | AGPL-3.0 | "open source GitBook, Confluence, and Archbee alternative" |
| heyo-sh/heyo-docs | 134 | MIT | prebuilt themes (praised on Reddit as having "no AI-gatekeeping like mintlify") |
| gregce/unmint | 116 | none | "Beautiful Mintlify-style docs, minus the price tag" |
| alexwhitmore/astro-mintlify | 83 | none | Astro template |
| umami-software/shiso | 35 | MIT | MDX docs generator |
| papervine/cli, markline-dev/markline, Chigala/opendocs, RapierCraft/Scribe | 4–15 | mixed | "Mintlify-compatible MDX", "first-class OpenAPI, full-text search" |
| Doccupine (HN) | — | OSS CLI + hosted from $200/mo | BYO model; MCP out of the box — https://news.ycombinator.com/item?id=47919224 |
| clidey/dory (Reddit) | — | OSS | static MDX generator; early; slow demo site |
Adjacent, healthy OSS: Scalar (API reference) 16.5k★ MIT ; Redoc 26k★ MIT ; Fern CLI 3.8k★ Apache-2.0 ; Zensical 6.3k★ MIT ; Material for MkDocs 27.7k★ MIT (maintenance mode) ; Read the Docs 8.4k★ MIT ; Outline 41.5k★ (internal wiki).
Reading: many small clones exist, **none has broken out** (largest ≈ 826★ vs Docusaurus 66.9k★, Fumadocs 13.8k★). Reasons visible in threads: clones copy the look but not the hosted/AI/collab layer; trust ("is this going to last?"); no clear business model; narrow feature depth.

## Praise quotes (what people love) — verbatim

Docusaurus
- "Docusaurus actually has really great build error messages. It says that you are using a broken link with a bevy of things to look and try." (r/Frontend) https://www.reddit.com/r/Frontend/comments/1g6re63/docusaurus_error_unable_to_build_website_for/
- "if it's being used by a software team that's accustomed to working with GitHub, it has the lowest barrier to entry of almost any tool I can think of... local dev server is a live reflection... free and you don't have to deal with complex data processing rules because everything runs locally." (stoicphilosopher, r/technicalwriting) https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/
- "Docusaurus handles multiple versions extremely well" (MrDarcy, HN) https://news.ycombinator.com/item?id=44074626
- "It's heavily personalizable, fairly easy to get started with." (Agenta, r/ycombinator)
Fumadocs
- "For writing technical styled documentation, I've found fumadocs to be amazing. It looks great out of the box and supports a product switcher... OpenAPI imports and API playgrounds. The best part is that it is just a fully fledged (nextjs) app that is entirely customizable with relative ease. We just moved to it from Docusaurus and couldn't be happier." (suryao, HN) https://news.ycombinator.com/item?id=44074626
- "the routing and mdx handling are what keep me on it, everything else i tried either broke on nested routes or had weird build issues." (r/webdev) https://www.reddit.com/r/webdev/comments/1unyzrb/any_fumadocs_alternatives_cause_i_hate_the_ui/
- "its API playground works great! Only thing it misses is a Visual Editor" (r/KnowledgeBaseSoftware)
Starlight
- "Starlight is the shit! It's so powerful and easy to use. I had my own Astro docs template project and I just completely gave up after I saw how incredible this was." (r/reactjs 2023) https://reddit.com/r/reactjs/comments/164c03t/starlight_a_modern_lightweight_docusaurus
- "Docusaurus ended up feeling a bit too heavyweight and opinionated for my uses, and I've been happy with Starlight so far" (HN) https://news.ycombinator.com/item?id=39781297
- Pagefind search "the most scalable default" (dev.to, 2026-11) https://dev.to/john_182319291/docusaurus-vs-mkdocs-material-vs-vitepress-vs-starlight-open-source-docs-with-versioning-i18n-and-4o3i
VitePress
- "VitePress is lot cleaner, leaner, and simpler than Docusaurus" https://news.ycombinator.com/item?id=38772539 ; "super fast, and very easy to publish" https://news.ycombinator.com/item?id=37898972 ; "It feels great to be able to design the website using proper Vue components, compared to the quasi-template language of something like Hugo." https://news.ycombinator.com/item?id=39781090
- Complaint: "gave up because the themeing is limiting... Vue components weren't full-class citizens in pages: you have to define the components in a theme." https://news.ycombinator.com/item?id=41648112
Mintlify (dev.to first-person, solo tech writer, 2026-01) https://dev.to/daisyauma/-why-i-chose-mintlify-and-what-i-wish-i-knew-earlier-1b2l
- Loves: docs-as-code PR workflow ("Engineers can review docs the same way they review code"), "defaults are actually beautiful", built-in components, API reference generation from OpenAPI.
- Hurts: "The learning curve is real" (docs.json), image path quirks, workarounds for dark/light images and nested navigation, "Enterprise features cost extra" (authentication, personalization, analytics).
- G2 snippets: "clean UX and continuous update of new features"; "Fast Deploys, AI Search, and Great Collaboration"; Gartner Peer Insights: "Both the Mintlify product and the success team behind it have been exceptional." (https://gartner.com/reviews/product/mintlify-1265956234, snippet).
GitBook
- "clean UI, non-tech writers can use it easily, free tier available" (r/webdev 2026-01); "although a very similar GUI (and impressive change control / merge feature sets)" (r/sysadmin 2024); "GitBook's not a bad choice, if only for having a WYSIWYG interface, which is usually non-negotiable for non-techies." (r/technicalwriting 2024); "Lets PMs and support edit docs without opening a PR. AI agent flags stale pages on its own. Less 'developer' feeling than Mintlify if your team lives in MDX. Pricing bit us though" (r/knowledgebasetools 2026-08 snippet).
- GitBook is "one of the easier platforms to leave... Content is stored as Markdown" (helpdocs.io — vendor).
ReadMe
- "ReadMe is probably the closest 'managed' experience if API docs are your main focus. It looks polished and has good API-specific features, but pricing can also climb as your team grows." (r/KnowledgeBaseSoftware)
- "readme gives you the 'try it' explorer plus you can see which endpoints people are actually [using]" (r/KnowledgeBaseSoftware 2026-04) https://reddit.com/r/KnowledgeBaseSoftware/comments/1sl4r1r/gitbook_alternative_roundup_what_are_teams
- "Their ask ai function and linter tool are solid." (r/technicalwriting)
- Cons: no staging/review branches visible in the app (older plan); "Maintenance has been difficult. It doesn't work well with our pipelines." ; "Readme.io excels with their API tools... If that's not something you utilize, I frankly don't recommend it."; "if you need more than API docs; tutorials, conceptual guides... it starts to feel like you're fighting the platform" (dev.to Mintlify review).
