# Raw notes 03 — Official pricing (verified), review-site snippets, AI-agent sentiment, MkDocs ecosystem

Collected 2026-12-05. Pricing pages fetched live via TinyFish. Review sites G2/Capterra block bots ("bot_blocked"), so
review text below comes only from search-engine snippets of those pages and is marked "snippet".

## CORRECTION to raw note 01
`https://github.com/facebook/docusaurus/discussions/11939` ("Concerns about the maintenance status of this library") is NOT about Docusaurus —
the poster says "I'm so sorry, it's the wrong place" (it was about an MUI-related library). Do not cite it as Docusaurus sentiment.
(Docusaurus' real signals: top-voted open issues, v4 umbrella #11719, release cadence slowing: v3.9.2 2025-10 → v3.10.0 2026-04 → v3.10.2 2026-07.)

## Official pricing, verified 2026-12-05

### Mintlify — https://www.mintlify.com/pricing
- Free $0: 5 editors, custom domain, web editor, **Git sync**, search, API playground, MCP server, custom React/CSS/JS ("on every plan"), SEO/GEO/agent optimizations. Auth = "private auth for your Mintlify team".
- Pro **$450/mo billed annually, $540 monthly**: unlimited editors, Assistant (reader-facing AI), writing Agent, **Autopilot** (opens PRs to update docs when code changes), preview deployments, admin APIs, 10,000 credits/mo, **$0.01/credit overage**. Assistant answer = 25 credits (free when it can't answer); Autopilot update = 250 credits (free when nothing needs updating). That means ~400 assistant answers or 40 Autopilot updates per month before overage.
- **Paywalled on Pro (not Free)**: user feedback widget, webhooks, websockets, developer API, **platform analytics and agent analytics**, WebMCP, preview deployments, grammar/spell checks, narration, password-protected docs.
- **Paywalled on Enterprise only**: SSO/OAuth/JWT docs auth, RBAC, SCIM, audit logs, **PDF export**, **instant rollbacks**, white-labeling, **search filters**, multi-repo, advanced insights, analytics streaming, EU hosting, **self-hosting**, BYOK, migration services, personalization.
- Third parties report earlier price points: $150 → $250 → $300 → $450 (Reddit comments: "$250" Sept 2025 HN GibsonAI; "300 bucks" Nov 2025 r/SaaS; $450 now). Treat as anecdotal; the page now says $450/$540.

### GitBook — https://www.gitbook.com/pricing
- Free: **1 user**, visual block editor, GitHub/GitLab sync, auto-generated API docs, preview deployments, auto MCP server, llms.txt/llms-full.txt/.md versions.
- Essential **$65 per SITE/mo annual** ($79 monthly) + **$12 per user/mo** ($15 monthly); includes $20 AI credits (2,000). Custom domain, analytics & feedback, redirects, reusable content, AI Assistant "Ask".
- Ultimate **$249 per site/mo annual** ($299 monthly) + $12/user; $100 AI credits (10k credits); **authenticated access**, adaptive content, AI Assistant Chat, AI insights, GitBook Agent, channels (Slack/Linear/GitHub), sections & groups.
- Enterprise: SAML SSO, Git Sync IP allowlisting, unlimited adaptive content.
- AI credit bundles: 5,000 = $47.50; 10,000 = $90; 15,000 = $127.50; 40,000 = $300 per month.
- Calculator example on page: 1 Ultimate site + 1 user = $261/mo, $3,132/yr.
- Per-site AND per-user AND per-AI-credit = three meters. This is the structure that triggers "pricing jump" complaints.

### ReadMe — https://docs.readme.com/main/docs/plans-and-pricing
- Starter $0: 1 project, AI dropdown, llms.txt, MCP server, bidirectional Git sync, interactive API reference, custom domain, **7 days analytics**, markdown editor. **Ask AI is a $150/mo add-on** (not included at any tier).
- Pro **$250/mo**: 1 project, Ask AI Lite, ReadMe Agent, AI Linter, AI Writer, reviews, **branching**, Slack/Teams notifications, custom HTML/CSS, reusable content. (Third-party blog says $20 per admin after 5.)
- Enterprise custom: "Private AI context", aggregated metrics, branch review permissions, SLAs.
- Real-world quote: Reddit user got a **$36k quote for two sites (public + customer-only) with ~15 seats**; ended up on Redocly (see note 02).

### Other price anchors (vendor blogs — MARKETING; use as price lists only)
- Fern Pro? / Ferndesk "Pro costs $149 a month" (ferndesk.com/blog/best-mintlify-alternatives); Docsalot "PRO tier $100"; Stoplight $99/mo (HN 2022); Doccupine hosted "$200/month" (HN); Redocly Enterprise "$12k → $40k with data residency" (Reddit).
- Reader-AI as separate meter is now the norm: Mintlify credits, GitBook credits, ReadMe $150 add-on.

## Review-site snippets (SNIPPETS ONLY — pages bot-blocked)

- G2, Mintlify, dated 2026-11-27: "The biggest drawback is the steep jump in pricing and how quickly AI credit limits can run out. Because AI features aren't included on the free Starter plan and..." — https://g2.com/products/mintlify/reviews
- G2, GitBook (2026-08): "Some of the more advanced formatting or custom layout options feel limited compared to more flexible documentation tools" — https://g2.com/products/gitbook/reviews/gitbook-review-13212250 ; G2 summary line: "some users note that advanced customization options can be limited, which may restrict more complex design needs." — https://www.g2.com/products/gitbook/reviews
- Capterra, GitBook: "Customization options for layout and design are somewhat limited"; "The website especially the backend feels a little clunky and slow at times."; "Often, I am unable to click off of a menu. The site overall seems slow to respond to my input." ; "Sometimes we encounter the errors with merging multiple documentation versions from multiple owners, which lead to lost of some data, the merging was not too intuitive." — https://capterra.com/p/197183/GitBook/reviews
- G2, ReadMe (2026-04): "ReadMe could have slightly more customization options mainly for organizing knowledge. Within a single project, I can only organize knowledge into Guides, API Reference, Changelog, Recipes and..." — https://g2.com/products/readme/reviews/readme-review-12699201 ; another: "some of the deeper customization and admin settings took us a minute to [figure out]".
- r/node 2023 "I spent a few days testing out every API docs platform": ReadMe — "like a whole lot of extra clicking to access things rather than just using a keyboard [command]... There's quite a steep learning curve to get up and running with readme" — https://reddit.com/r/node/comments/1879tg4/i_spent_a_few_days_testing_out_every_api_docs (snippet)

## Developer sentiment on AI-generated documentation (r/ExperiencedDevs, 2026-07/08; both threads fully read)

Thread A "The Best Part About AI For Those That Don't Use It" — https://www.reddit.com/r/ExperiencedDevs/comments/1v9trtm/the_best_part_about_ai_for_those_that_dont_use_it/
- "All I see are walls and walls of words with overexplanations, conversation artifacts, mismatches between code and doc... and at least a couple lies, but you don't know where." (Ibuprofen-Headgear)
- "superficially it looks good. But you spend 2-3 minutes reading it and you realize that it's just an overly verbose dump of whatever random stuff was in the model's context. And the worst part... the person who originally prompted the LLM to generate that documentation almost certainly never reviewed any of it." (gered)
- "Documentation that just explains what the code is doing is more pointless than ever - if you can ask an agent to explain what a few files do in real time, then there's no point in documenting it... Documentation has always been more valuable to explain architectural decisions and quirks that are not self-explained from the code." (iMac_Hunt)
- "the documentation includes hallucinations that become the point of truth." (OdeeSS)
- "People are not docing for humans but for future Claude sessions." (in-the-name-of-allah)
- Positive: "Those developers who hated to put even two sentences together to document some process are gladly writing and maintaining multi-page documents now" (skills .md files) (danielt1263); "rich, detailed, well-maintained documentation to help the AI... was something we previously never invested in for humans" (bluetista1988).
Thread B "Using AI for documents: content vs author" — https://www.reddit.com/r/ExperiencedDevs/comments/1vcqnv2/unpopular_take_using_ai_for_documents_content_is/
- "My company has ramped up our docs written by AI and it is terrible. The issue is not that the docs are bad because of AI. The issue is that they are just wrong and it isn't getting QA'ed." (laStrangiato)
- "If a document was written by AI, I cannot trust anything in it. Which means I have to double-check literally everything." (UnintentionallyEmpty)
- "It will devote an entire header section and 3 paragraphs to absolutely trivial minutiae and then mention in passing 'oh we also decided to rearchitect the entire app'... No sense of context. No sense of intended audience." (mrbuh)
- "it's really easy to make AI documentation that looks good but is entirely incorrect where it matters most" (sempiternalsarah)
- "I'd rather read your prompts than the doc the prompt spit out." (AvailableFalconn)
- Provenance signal: "There is no way for your director to tell if you had AI write the entire document, had it rewrite certain parts, or just had it fix typographical and grammatical issues." (csch2) → provenance/attribution per paragraph is a real need.
Thread C r/softwarearchitecture — https://www.reddit.com/r/softwarearchitecture/comments/1rmdfft/how_are_yall_managing_ai_generated_documentation/ : "code evolves faster than the documentation"; practitioners generate docs from sources of truth (OpenAPI, docker-compose → Mermaid) on build; "When any PR impacts the document, the owner is notified with a diff to update it"; date-prefixed spec files; "Docs near the code".
Thread D r/webdev (2025-04) — https://reddit.com/r/webdev/comments/1julj9v/started_building_a_tool_to_make_api_docs : "LLMs don't have intelligence. They're not going to say 'I don't know.' I've used documentation as RAG... Still made up Symfony functions that don't exist. I did find use in basically 'I'm looking for XYZ, can you find where it's at in the documentation?'... a non-shitty Google search." → Retrieval/navigation is valued more than generation.

## Developer demand on docs-for-agents infrastructure (GitHub: upstash/context7, 65.9k stars, 88 open issues)

Context7 = MCP server that serves library docs to coding agents. Its most-requested issues reveal what developers want from "docs for AI":
- 59 +1 / 81 reactions — **Self-host the documentation backend** — https://github.com/upstash/context7/issues/59
- 20 +1 / 30 — **Offline docs in air-gapped environments** — https://github.com/upstash/context7/issues/320
- 15 +1 / 17 — **Private documents** — https://github.com/upstash/context7/issues/34
- 15 +1 — **Documentation versioning** — https://github.com/upstash/context7/issues/45
- 12 +1 — Official docker image — https://github.com/upstash/context7/issues/214
- 7 +1 — Custom git URL for "Add libraries" — https://github.com/upstash/context7/issues/885
- 4 +1 — **Security concerns about repository documentation / any safeguards?** (prompt-injection via docs) — https://github.com/upstash/context7/issues/240 ; #29 "Resource upload policy needs stricter validation"
- 4 +1 — Very first MCP request is already rate limited — https://github.com/upstash/context7/issues/438
- "MCP server flips green → red in Cursor" (21 comments) #686 ; "Failed to reconnect to context7" (24 comments) #552 ; "getting error" (81 comments) #19 → reliability of remote MCP is a pain.
- #339 "Help us clean up duplicate (or unnecessary) libraries" (100 comments) → quality control of indexed docs is hard.
- #824 "This is NOT the Open Source Project You Think it is" — the backend/indexing is closed; trust issue about "open source" claims — https://github.com/upstash/context7/issues/824

## AI-docs standards activity (primary or near-primary)
- llms.txt proposal — https://llmstxt.org/ ; HN skepticism & evidence thread (see note 02).
- Vercel guide "Make your documentation readable by AI agents" (2026-03-27): "AI agents... are a primary consumer of developer documentation. They don't need navigation chrome, dark mode toggles, or animated code blocks." — https://vercel.com/kb/guide/make-your-documentation-readable-by-ai-agents
- Hugging Face guide: llms.txt, AGENTS.md, SKILL.md, MCP — https://huggingface.co/blog/phranzia/ai-agent-documentation-guide
- Mintlify "skill.md" + /.well-known/agent-skills/ (agentsready.dev snippet) — https://agentsready.dev/guides/agent-ready-developer-docs ; Mintlify library "AGENTS.md vs CLAUDE.md" — https://mintlify.com/library/agents-md-vs-claude-md
- Docusaurus requests: llms.txt plugin (#10899, 36 +1) and "Copy page for people + LLMs" (#11333, 14 +1); VitePress llms.txt (#4590, 12 +1); Nextra "AI Docs Integration" (#1755); Fumadocs "Anchors in export for llm (.mdx)" (#2893), "llm.txt output" (#2043); Nextra user asking for MCP integration.

## MkDocs ecosystem disruption (Python docs-as-code audience is being displaced)
- Squidfunk (Material for MkDocs) announcement 2025-11-05: "MkDocs must be considered a supply chain risk, since it's unmaintained since August 2024. It has seen no releases in over a year"; Material for MkDocs in **maintenance mode, critical fixes through 2027-05-05**; new project **Zensical** (MIT) reads mkdocs.yml, "subset of plugins" supported; paid "Zensical Spark" for professional teams. — https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/
- Community forks: MkDocs NG (+ MkDocs NG Material), MaterialX, Sumi, ProperDocs — compared at https://mkdocs-ng.org/user-guide/material-end-of-life ("Zensical: About 30 popular [plugins] reimplemented; others are ignored"; hooks don't run).
- Medium claim (secondary): "The MkDocs core maintainer community effectively collapsed following internal disputes" — https://medium.com/@fumiaki.kobayashi/migrating-to-zensical-the-successor-to-mkdocs-864df7b17819
- Reddit tech writer evaluating "Zensical (new Material for Mkdocs)" vs ReadMe vs Docusaurus (r/technicalwriting, thread above).
- Opportunity: a drop-in import of mkdocs.yml + Material admonitions/tabs/snippets; Python-docs (mkdocstrings) users need API-reference-from-docstrings.

## VitePress status
- Stable v2 timeline thread (34 upvotes; asked Dec 2025). Maintainer reply (via issue #5201, Aug 2026): "trying to land all the planned breaking changes soon and once they are done we will move to beta... no sooner than September... bluwy is now helping with the maintenance. We are down over 100 issues in the last month or so. Regarding vulnerabilities on v1, most have very limited impact... you can override vite to something from v6." — https://github.com/vuejs/vitepress/discussions/5072
- Signal: v2 has been "alpha" for years; users lack a roadmap; Vue-only audience.
