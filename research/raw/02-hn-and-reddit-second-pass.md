# Raw notes 02 — Hacker News deep reads + Reddit switching stories

Collected: 2026-12-05. HN via Algolia items API; Reddit via TinyFish fetch. Quotes are verbatim (trimmed). 
"Founder-promo" = reply written by someone selling a competing product; treat as marketing, not user sentiment.

## Switching stories (first-person, with reasons)

| Direction | Who / where | Reason given | URL |
|---|---|---|---|
| Mintlify → Docusaurus | Agenta (r/ycombinator, 2025-01) | "only one person can make changes to the docs (otherwise you'll need to pay a hefty sum for an early stage)... you are limited in customization... the moment you want to change things it is quite expensive." But Docusaurus "default theme does not look good... Expect at least a couple of days of work". "Moving from mintlify to docusaurus was straight forward, we spent one day at most." Advice: "starting quick and dirty with mintlify then moving to docusaurus later" | https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why |
| Mintlify → Fumadocs | vibefarm (r/SaaS, 2026-05) | "too many quirks and issues like 'Failed to publish/failed to merge errors'" | https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/ |
| GitBook → MkDocs+GitHub Actions | liamdrake02 (r/KnowledgeBaseSoftware, 2026-03) | GitBook "went freemium"; pipeline "lives in version control where it belongs" | https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/ |
| GitBook → Docusaurus → Notion | lionnn (HN 2022-12) | "GitBooks (which got very expensive) then Docusaurus (which eventually we outgrew)". Reason: "nesting sections into sections, became really hard to organise the navigation. When it was <50 pages it was great - now >100 it just became unusable. The final blow was needing to bring team members onboard from other disciplines... markdown was lost on them" | https://news.ycombinator.com/item?id=33842525 |
| Docusaurus → Starlight (Glasskube) | HN 2025-05 | Blog by Glasskube explains the switch; HN pushes back on marketing-page limits, maturity, versioning | https://news.ycombinator.com/item?id=44074626 |
| Docusaurus → away (cost of versioning) | r/opensource 2022 (search snippet) | "we moved away from Docusaurus recently due to the fact that for each new version you have to manually duplicate every markdown file" | https://reddit.com/r/opensource/comments/vlqm1r/documentation_site_builder |
| ReadMe (staying but unhappy) | DalinarOfRoshar (r/technicalwriting, 2025-12) | "We're running away from ReadMe. Maintenance has been difficult. It doesn't work well with our pipelines. There is no staging. You can't have review branches that people can see in the app." | https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/ |
| ReadMe → Redocly | dogboyrox (same thread) | ReadMe quoted **$36k/yr for two sites (public + customer)** w/ ~15 seats; "2-10x more expensive". Needed docs **behind a login for customers** so Docusaurus was "a no go". Redocly flagged by security team because "some of their servers [are] in Ukraine"; Enterprise+ with data residency took quote "from like $12k to $40k". | same |
| GitBook → ReadMe (regret) | r/technicalwriting 2023-07 (search snippet) | "Readme.io excels with their API tools... If that's not something you utilize, I frankly don't recommend it." | https://reddit.com/r/technicalwriting/comments/14q8y41/gitbook_to_readmeio_conversion_regret |
| ReadMe/Stoplight → Redocly+Docusaurus / Fumadocs | r/indiehackers 2025-08 | OP: "$99–$299/month just to make my docs not look like Swagger UI? I'm a solo dev, I don't need collaboration, just something fast and branded." | https://www.reddit.com/r/indiehackers/comments/1mf4u14/why_are_api_doc_tools_so_damn_expensive/ |
| Stoplight $99/mo → seeking cheaper | waitlist (HN 2022-10) | "Stoplight is expensive -- $99/mo" | https://news.ycombinator.com/item?id=33324835 |
| Nextra → Fumadocs | r/nextjs 2025-08 (search snippet) | "Am i Dumb or integrating Nextra v4 with existing Next.js project is tough?" reply: "fumadocs... way more user-friendly and packed with features compared to Nextra" | https://reddit.com/r/nextjs/comments/1mgs61y/am_i_dumb_or_integrating_nextra_v4_with_existing |
| Nextra user wants MCP | CarzyCrow076 (r/selfhosted 2025-11) | "using Nextra for about a year now, what I want is the MCP integration"; others chose "fumadocs + github.io page for static free public website" | https://reddit.com/r/selfhosted/comments/1op0o4b/self_hosting_mintlify |
| Nextra "feels limited" | r/nextjs 2022 (snippet) | "it does not support tagging and the search engine does [not]..." | https://www.reddit.com/r/nextjs/comments/wknyvf/prebuilt_documentation_options_like_nextra/ |
| Fumadocs: "generic UI" | Icy-Care-353 (r/webdev 2026-07) | "content/routing/mdx stuff is good but the default theme is so generic"; reply: "doc sites are not meant to look sexy" vs "they are supposed to look sexy, thats literally what developers judge a product on" (founder-promo); another: "routing and mdx handling are what keep me on it, everything else i tried either broke on nested routes or had weird build issues" | https://www.reddit.com/r/webdev/comments/1unyzrb/any_fumadocs_alternatives_cause_i_hate_the_ui/ |
| Starlight: couples docs+marketing | r/astrojs 2026-01 (snippet) | "Starlight is great for docs, but it couples everything together. You can't easily use just the navigation and styling for a marketing site" | https://reddit.com/r/astrojs/comments/1q5h2xl/i_built_shipyard_a_composable_page_builder_for |
| Self-hosted docs + video/SSO | r/technicalwriting 2026-06 (snippet) | "Static site generators... stateless, which means there's no way they can handle SSO. They don't ingest video" | https://reddit.com/r/technicalwriting/comments/1u2ugxo/looking_for_an_opensource_selfhosted_allinone |

## What people *wish* docs tools did (requirements stated in the threads)

- Docs behind login / customer-only docs without $12k–$40k enterprise jumps (r/technicalwriting ReadMe thread above; Starlight discussion #1348; Nextra discussion #444).
- SME / non-developer collaboration (PMs write markdown in VS Code; WYSIWYG for non-devs; "suggest edit without a Git account").
- Review/staging branches visible to reviewers (ReadMe lacks; Mintlify has previews on Pro).
- Cheap "good-looking by default" docs. Developers "judge a product" by its docs look. Defaults of Docusaurus ("does not look good") and Fumadocs ("generic") both criticised.
- Visual editor + Git-sync together (Mintlify's draw; Fumadocs lacks "Visual Editor"; Mintlify's web editor regressions upset users).
- Docs engineer needs: auto-generated sidebar from folder structure (no single JSON sidebar), global variables that work in nested pages, custom outputs (per-page JSON, global index.json, llms.txt), fast builds at scale (Hugo is the reference; Sphinx 30-min builds) — https://www.reddit.com/r/opensource/comments/1mjd989/we_grew_tired_of_how_expensive_documentation/

## HN: AI + docs

- "We replaced RAG with a virtual filesystem for our AI documentation assistant" (Mintlify engineering blog; 411 pts, 151 comments) — https://news.ycombinator.com/item?id=47618223 — post: https://www.mintlify.com/blog/how-we-built-a-virtual-filesystem-for-our-assistant
  Takeaways from comments: "semantic search that's not embedding based"; "Someone simply assumed at some point that RAG must be based on vector search, and everyone followed"; agents using grep/Lucene work; embeddings still valuable. (Design implication: expose docs to agents as a navigable filesystem + keyword search, not only a vector DB.)
- "Llms.txt and MCP didn't move the needle" (2026-11-20) — https://news.ycombinator.com/item?id=50574772 
  - "Does anyone have any empirical evidence that llms.txt makes any difference?... best proof... LinkedIn posts from marketing consultants." (rcymerys)
  - "It's just a token saving mechanism. My llms.txt are a text index/sitemap for the agent. AFAIK Claude doesn't look for this file, it needs to be explicitly instructed to." (0x696C6961)
  - "Why on earth would you make an MCP to let agents query your docs specifically?... everyone just used context7 or similar." (drbscl); counter: "documenting your api in swagger is too much work?" 
  - "Absolutely no one should be using MCP for what should be a ripgrep across a corpus." (deadbabe)
  - "I get a lot of submissions for my newsletter from agents. Months ago, I updated llms.txt... I haven't seen a single one follow the rules in llms.txt yet." (petercooper)
  - canadiantim: "SOTA models [are] insufficient... they do not have a comprehensive enough grasp of the complete feature set or latest changes... context7 a bit more helpful, tho I sometimes just make my own docs of libraries I use too so the agent just loads my compiled docs versions."
- "Llms.txt" original proposal thread (206 pts, 175 comments, 2024-09) — https://news.ycombinator.com/item?id=41439983 — split between "docs authors want LLMs to know my library" (simonw: "I have a bunch of open source projects that I want LLMs to know all of the details of") and "I don't want to help scrapers"; skepticism that anyone consumes it.
- Launch HN Promptless (YC W25) — https://news.ycombinator.com/item?id=43092522 — doc updates triggered by PRs/tickets; open questions from commenters: when to trigger (PR open vs merge), two PRs at once, **private data leakage into public docs** ("how you prevent private data from getting leaked to the auto-generated public docs"), "Untruths is the biggest issue", want it "more like dependabot and asks for a PR like everyone else". Founder: "human oversight is important... to prevent untruths but also to guide good information architecture."
- Launch HN Nia (YC S25) — https://news.ycombinator.com/item?id=46194828 — "context layer" so coding agents "stop hallucinating against outdated or wrong sources"; commenters ask why not Cursor's built-in docs feature; "Absolutely insane that we celebrated coding agents getting rid of RAG, only with the next innovation being RAG".
- Show HN Docs.dev — https://news.ycombinator.com/item?id=48935975 — pitch "We don't think every early stage startup should need to pay $300-$500 a month for beautiful docs... Claude Code or Codex will generate 60-80% of the code, so why not have them update your docs as well... eyeball or edit". Commenter: "yes, mintlify is too expensive for me." Another: "Have you thought about security and compliance questions".
- Show HN Mintlify-style docs for $50 (GibsonAI) — https://news.ycombinator.com/item?id=45274440 — "Mintlify Pro costs 250 USD per month. We wanted something similar (AI assistant and nice UI), but fully customizable and cheap."
- Show HN Doccupine (open-source Mintlify alt; hosted $200/mo) — https://news.ycombinator.com/item?id=47919224
- HN: Install.md standard for LLM-executable install (109 pts / 118 comments) — https://news.ycombinator.com/item?id=46652944 ; Skill.md — https://news.ycombinator.com/item?id=46723183 (both Mintlify-originated; shows docs → agent-instruction formats are emerging)

## HN: security / trust incidents

- GitBook breach (2026-11-02/03) — https://news.ycombinator.com/item?id=50354336 ; CTO in thread (SamyPesse) promised a post-mortem; users annoyed by **three different status sites** with different information and late customer notification. Official page: https://www.gitbook.com/status/security-incident-2026-11-03 (as linked in thread).
- Mintlify stored-XSS-via-SVG chain affecting customer docs sites (Discord, Vercel, Cursor, X) (Dec 2025) — https://news.ycombinator.com/item?id=46317546 ; write-up https://kibty.town/blog/mintlify/ ; second thread https://news.ycombinator.com/item?id=46319419 . Comments: "Allowing untrusted code from your customers to be executed in a shared environment with no isolation is like, extremely amateurish" (sofixa); "whitelist is safer than a blacklist" (pmontra); bounty $5k considered low. Mintlify "had a blacklist in place... Someone failed to add SVG to it" (agosta).
- Mintlify GitHub read/write token leak (2024-03) — https://news.ycombinator.com/item?id=39730255
- Lesson for a new product: docs hosting = serving user-authored content on your domain → needs **per-customer origin isolation (docs on customer's own domain/origin), CSP, no arbitrary SVG/HTML on shared origin, minimal-scope GitHub tokens, single clear status page**.

## HN: versioned docs debate (Starlight/Docusaurus thread) — https://news.ycombinator.com/item?id=44074626
- Pro-versioned: MrDarcy (enterprise customers stuck on old versions), lelandbatey ("I want versioned docs literally always... not negotiable", Redis docs 'latest' only), pixelready (MUI and TanStack Query versioned docs "very helpful"; **site-wide settings for code examples in different languages/package managers**), tacker2000, dumah, ramoz.
- Skeptical: pmig (prefer CHANGELOG), truetraveller ("Versioned docs = major maintenance headache. What if you want to add some new content that is applicable to all versions?"), antirez (man-page style "since version X" better when backward compatible).
- Design implication: support versions *without duplicating files* (single source + per-version overlays / "since/until" markers), which resolves the maintenance complaint while keeping the benefit.

## Pricing sentiment snippets (Reddit)

- "Mintlify... starts at 300 bucks. Seriously?" (r/SaaS 2025-11) ; later "Pro $250 → $300 → $450/$540" increases noted by third parties (vendor blogs).
- "ReadMe starts at $99/month. Mintlify is $300/month. And that's just to host and edit your docs and you still write everything yourself." (r/StartupsHelpStartups 2026-04, founder-promo) https://reddit.com/r/StartupsHelpStartups/comments/1sfm9be/i_got_tired_of_maintaining_docs_manually_so_i
- "$99–$299/month just to make my docs not look like Swagger UI?" (r/indiehackers)
