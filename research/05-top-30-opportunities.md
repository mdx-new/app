# 05 — The 30 biggest opportunities for a new open-source documentation platform

**How to read this list**
* Opportunities are grouped into three tiers by *when* they matter: **Tier 1 = wedge** (why anyone switches to you), **Tier 2 = AI-native differentiators** (why they stay and why you're not a clone), **Tier 3 = platform quality and ecosystem** (what stops them leaving).
* **Evidence grade:** A = strong (3+ independent first-person sources, or 25+ reactions), B = moderate, C = weak/inferred. Defined in [`README.md`](README.md).
* **Effort** is *my rough estimate* (S = weeks, M = 1–3 months, L = 3+ months for a small team). It is not from the sources.
* "Today" = what the incumbents offer now. Every item cites original sources; deeper context is in files 01–04.
* Machine-readable version: [`data/opportunities.csv`](data/opportunities.csv).

**Positioning the evidence supports:** *"Mintlify-quality docs and GitBook-style editing, with Fumadocs-style openness, no meters, private docs built in, and an agent-ready docs server you can run yourself."* The biggest gaps cluster around **money structure, access control, editing, and trustworthy AI**, not around rendering Markdown.

---

## Tier 1 — The wedge (why people switch to you)

### 1. Flat, predictable pricing with unlimited editors (no seat/site/credit meters)
* **Grade A · Effort S (business, not code)**
* **Problem:** Buyers can't predict the bill and feel punished for growing. GitBook = per site + per user + AI credits; Mintlify = $450–$540 + credits; ReadMe = $250 + $150 AI add-on + extra admins. "It starts at 300 bucks. Seriously?" "pricing jump made the decision pretty easy." A ReadMe quote reached $36k for two sites.
* **Evidence:** https://www.mintlify.com/pricing · https://www.gitbook.com/pricing · https://docs.readme.com/main/docs/plans-and-pricing · https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/ · https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/ · https://news.ycombinator.com/item?id=48935975
* **Today:** Free tiers exist but jump steeply; clones undercut at $100–$200 (Docsalot, Doccupine) without changing the structure.
* **Open-source angle:** Free forever self-hosted; a single flat hosted price (per project, unlimited editors and readers) so cost is knowable in advance.
* **Risk:** Flat pricing must still cover support and hosting; cheap clones show price alone isn't a moat — it only works combined with #2–#5.

### 2. "Everything included": no feature paywalls on analytics, reader feedback, previews, rollbacks, PDF export, white-label
* **Grade A · Effort M**
* **Problem:** Cheap-to-run features are sold as upgrades. Mintlify Free lacks feedback, analytics, previews, password docs; PDF export and rollbacks are Enterprise-only; ReadMe Starter keeps 7 days of analytics.
* **Evidence:** https://www.mintlify.com/pricing (feature table) · G2 snippet "steep jump in pricing" https://g2.com/products/mintlify/reviews · Agenta reply "you'll need to pay a hefty sum" https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why · dev.to "Enterprise Features Cost Extra" https://dev.to/daisyauma/-why-i-chose-mintlify-and-what-i-wish-i-knew-earlier-1b2l
* **Open-source angle:** The only paid things are *managed operations* (hosting at scale, compliance, support, managed model inference).
* **Risk:** Need a credible paid layer; see §2.4 of file 02.

### 3. Reader-facing AI assistant with bring-your-own model/key (and local models), no credit meter
* **Grade B · Effort M**
* **Problem:** AI answers are resold at a markup: Mintlify 25 credits = $0.25 per answer (10,000 included = ~400 answers); GitBook sells credit bundles; ReadMe's Ask AI is $150/mo extra. Reviewers: "AI credit limits can run out" quickly.
* **Evidence:** pricing pages above · https://g2.com/products/mintlify/reviews (snippet) · https://news.ycombinator.com/item?id=47919224 (Doccupine: BYO key) · https://news.ycombinator.com/item?id=45274440 (GibsonAI built "AI assistant and nice UI" for ~$50 to avoid Mintlify's $250) · "without AI-gatekeeping like mintlify" https://www.reddit.com/r/webdev/comments/1unyzrb/any_fumadocs_alternatives_cause_i_hate_the_ui/
* **Open-source angle:** Pluggable providers (OpenAI/Anthropic/Google/Ollama), usage caps and abuse protection built in; optional managed inference at cost-plus.
* **Risk:** Non-technical buyers want turnkey AI; abuse/cost control on public chat is real engineering. Evidence is mostly *pricing* complaints, not explicit "BYO key" requests.

### 4. Private / customer-gated docs with real access control in the free core
* **Grade A · Effort M**
* **Problem:** Static tools can't log anyone in; hosted vendors gate it by tier (Mintlify password = Pro, SSO/JWT = Enterprise; GitBook = Ultimate $249/site; ReadMe Enterprise). Quote: "we need to be able to keep docs behind a login for customers so Docusaurus was a no go."
* **Evidence:** https://github.com/shuding/nextra/discussions/444 (26 ^) · https://github.com/withastro/starlight/discussions/1348 (14 ^) · https://github.com/shuding/nextra/discussions/1788 · https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/ · https://reddit.com/r/technicalwriting/comments/1u2ugxo/looking_for_an_opensource_selfhosted_allinone (snippet)
* **Open-source angle:** Pluggable auth (password/magic link, OIDC/SAML, JWT) with **server-enforced** page/section visibility (not client-side hiding) and per-audience search/AI scopes.
* **Risk:** Security-sensitive; needs careful design (see #23). Enterprise SAML polish is expensive.

### 5. Git-native visual editor that round-trips clean Markdown/MDX and never regresses
* **Grade A · Effort L**
* **Problem:** The market splits into "editor but locked-in" (GitBook) and "Git-native but no editor" (Fumadocs, Docusaurus). Mintlify users complain when the web editor drops repo-file management and forces AI in. Non-technical teammates "lost" on Markdown; PMs and support need WYSIWYG.
* **Evidence:** https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/ · https://news.ycombinator.com/item?id=33842525 · Fumadocs "misses is a Visual Editor" https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/ · "WYSIWYG interface… usually non-negotiable for non-techies" https://reddit.com/r/technicalwriting/comments/1dfrxwo/help_me_decide_on_a_documentation_tool · Tina adapter ask https://github.com/fuma-nama/fumadocs/discussions/3325 · OSS attempts: Gramax 633 ★ (GPL), Gitwonk 579 ★ (AGPL)
* **Open-source angle:** Editor produces diff-friendly MDX (no proprietary blocks), can manage files/folders/images, opens PRs; works offline in the browser or a desktop shell.
* **Risk:** Hardest item technically; fidelity bugs destroy trust. Mitigation: restrict the component vocabulary and ship exhaustive round-trip tests.

### 6. One-command importers and a compatible component set (Mintlify, GitBook, ReadMe, Docusaurus, Nextra)
* **Grade B · Effort M**
* **Problem:** Switching cost is the main reason people stay. Evidence shows migrations are easy when formats are similar ("one day at most"); the Mintlify-clone ecosystem advertises drop-in compatibility (holocron 826 ★, "Mintlify-compatible MDX").
* **Evidence:** https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why · https://github.com/remorses/holocron · https://github.com/gregce/unmint · https://news.ycombinator.com/item?id=33715575 (migration friction from a hosted vendor's DNS) · GitBook "one of the easier platforms to leave" (vendor) https://www.helpdocs.io/knowledge-base-comparison/gitbook-alternative/
* **Open-source angle:** `import` CLI that maps `docs.json`/`mint.json`, GitBook `SUMMARY.md`/exports, ReadMe via `rdme`, Docusaurus/Nextra sidebars, with a report of anything it couldn't convert.
* **Risk:** Implement *compatible syntax* from public docs; do not copy proprietary code or branding. Ongoing maintenance as vendors change formats.

### 7. A landing pad for MkDocs / Material for MkDocs refugees
* **Grade B · Effort M**
* **Problem:** MkDocs "unmaintained since August 2024" (supply-chain risk), Material for MkDocs in maintenance mode, **end of life 2027-05-05**; the successor (Zensical) supports a subset of plugins; several other successor projects and forks are competing for these users.
* **Evidence:** https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/ · https://mkdocs-ng.org/user-guide/material-end-of-life · tech-writer evaluating "Zensical (new Material for Mkdocs)" vs ReadMe vs Docusaurus https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/
* **Open-source angle:** Read `mkdocs.yml`, admonitions, content tabs, snippets, `mkdocstrings`-style API reference; "your site, no rewrite" migration page.
* **Risk:** Python/Markdown dialect differences; Zensical is from the original maintainers and may keep most users.

### 8. Beautiful by default *and* deeply themeable (Tailwind/CSS-variable design tokens, swap any component)
* **Grade A · Effort M**
* **Problem:** Developers "judge a product" by its docs. Docusaurus' top-voted open issue is a **Tailwind theme (163 👍)**; its default look "does not look good"; Fumadocs' default is "so generic"; Starlight users ask for redesign (27 ^), navbar (24 ^), icon sets (24 ^).
* **Evidence:** https://github.com/facebook/docusaurus/issues/2961 · https://github.com/withastro/starlight/discussions/1701 · /963 · /967 · https://www.reddit.com/r/webdev/comments/1unyzrb/any_fumadocs_alternatives_cause_i_hate_the_ui/ · https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why · https://github.com/shuding/nextra/issues/2926
* **Open-source angle:** A design-token system + component "slots" (ejectable), shadcn-style copy-in components; presets that don't all look like "every other docs theme".
* **Risk:** Taste is hard; avoid the "looks like a million YC startups" trap (Agenta).

### 9. Versioned docs without file duplication
* **Grade A · Effort M**
* **Problem:** The most requested missing core feature: VitePress #109 (37 👍, since 2020), Nextra #20 (42 👍, since 2020). Docusaurus has it but "for each new version you have to manually duplicate every markdown file". HN debate shows many users need it "literally always" while maintainers fear the maintenance burden.
* **Evidence:** https://github.com/vuejs/vitepress/issues/109 · https://github.com/shuding/nextra/issues/20 · https://news.ycombinator.com/item?id=44074626 · https://reddit.com/r/opensource/comments/vlqm1r/documentation_site_builder · https://github.com/upstash/context7/issues/45 · https://github.com/mintlify/docs/issues/402
* **Open-source angle:** One source tree with per-version overlays and `since`/`until`/`deprecated` markers; version switcher; version-aware search, AI and MCP; automatic "this page differs in vX" banners.
* **Risk:** Edge cases (renames across versions, redirects). Redis author's counterpoint: backward-compatible products may prefer "since version" notes — support both models.

### 10. Filesystem-driven navigation with full control (auto sidebar + rename/reorder without moving files)
* **Grade A · Effort S–M**
* **Problem:** Top Starlight request (38 ^): rename labels of auto-generated sidebar folders; Docusaurus #5689 (20 👍), VitePress auto-sidebar (17 👍). Docs engineers: "I don't want to maintain a single .json file that defines the menu… It also creates a very heavily trafficked file that is going to always be in conflict." A team reported navigation became "unusable" past 100 pages.
* **Evidence:** https://github.com/withastro/starlight/discussions/972 · https://github.com/facebook/docusaurus/issues/5689 · https://github.com/vuejs/vitepress/issues/1297 · https://www.reddit.com/r/opensource/comments/1mjd989/we_grew_tired_of_how_expensive_documentation/ · https://news.ycombinator.com/item?id=33842525
* **Open-source angle:** Folder structure = nav by default; per-folder `meta` files for order/labels/icons; visual drag-and-drop in the editor writes those files; no central sidebar file to conflict.
* **Risk:** Low.

---

## Tier 2 — AI-native differentiators

### 11. Agent-ready output by default (clean per-page Markdown, content negotiation, llms.txt, skill/AGENTS files, "copy page for LLM") — with measured agent traffic
* **Grade B · Effort S**
* **Problem:** Everyone is asking for it (Docusaurus 36 👍 + 14 👍, VitePress 12 👍, Nextra, Fumadocs) and hosted vendors include it on free tiers — but HN doubts `llms.txt` has any measurable effect.
* **Evidence:** https://github.com/facebook/docusaurus/issues/10899 · /11333 · https://github.com/vuejs/vitepress/issues/4590 · https://news.ycombinator.com/item?id=50574772 · https://vercel.com/kb/guide/make-your-documentation-readable-by-ai-agents
* **Open-source angle:** Table stakes, but *plus* a built-in agent-traffic report (which agents fetched which pages, `.md` vs HTML) so teams see whether it works.
* **Risk:** Commodity; don't over-invest in `llms.txt` alone.

### 12. A self-hostable, versioned, private-capable docs MCP server (local stdio + remote), with offline mode
* **Grade A · Effort M**
* **Problem:** The best-voted requests on the leading docs-for-agents tool: self-host (81), air-gapped/offline (30), private docs (17), versioning (15), Docker (12), reliability complaints, and doubts about "open source" claims.
* **Evidence:** https://github.com/upstash/context7/issues/59 · /320 · /34 · /45 · /214 · /686 · /552 · /824 · https://news.ycombinator.com/item?id=50574772
* **Open-source angle:** Every docs site ships an MCP endpoint *and* a `npx`-runnable local server that reads the repo directly — no hosted dependency, no index to go stale, honors the same auth as the website.
* **Risk:** Some argue "MCP for docs" is unnecessary when agents can fetch pages; keep the protocol layer thin and the Markdown endpoints first-class.

### 13. Retrieval as a filesystem + keyword search first, embeddings optional, with citations
* **Grade B · Effort M**
* **Problem:** Vector-only RAG answers are opaque and error-prone; Mintlify's own engineering post on a virtual-filesystem approach hit 411 points; commenters note grep/BM25 are "more interpretable to agents".
* **Evidence:** https://news.ycombinator.com/item?id=47618223 · https://www.mintlify.com/blog/how-we-built-a-virtual-filesystem-for-our-assistant · https://reddit.com/r/webdev/comments/1julj9v/started_building_a_tool_to_make_api_docs
* **Open-source angle:** Same retrieval layer powers the site search, the reader assistant, and the MCP server; tools `list/read/search/grep` return stable deep links and version tags.
* **Risk:** Hybrid search quality takes tuning; avoid dogma either way.

### 14. Doc-drift detection and "docs PR on code change" — open-source, human-gated
* **Grade B · Effort M–L**
* **Problem:** "the code evolves faster than the documentation." Developers want a Dependabot-like bot, not an auto-publisher; Mintlify Autopilot charges $2.50 per update; Promptless users worry about wrong output and leaked private info.
* **Evidence:** https://news.ycombinator.com/item?id=43092522 · https://news.ycombinator.com/item?id=31740724 · https://www.reddit.com/r/softwarearchitecture/comments/1rmdfft/how_are_yall_managing_ai_generated_documentation/ · https://www.mintlify.com/pricing
* **Open-source angle:** GitHub Action + CLI: explicit page↔code mappings in front matter (visible, per the technical-writer advice), staleness flags on diffs, suggested patch as a PR, evaluation harness, never auto-merge, secret/private-data scrubber.
* **Risk:** AI-written docs face deep distrust (see #15, #18). Must lead with *detection and evidence*, not generation.

### 15. Provenance and verification state for every section (AI-drafted / human-edited / human-verified, with "verified against commit")
* **Grade B · Effort M**
* **Problem:** "There is no way… to tell if you had AI write the entire document, had it rewrite certain parts, or just had it fix typographical and grammatical issues." "I cannot trust anything in it."
* **Evidence:** https://www.reddit.com/r/ExperiencedDevs/comments/1vcqnv2/unpopular_take_using_ai_for_documents_content_is/ · https://www.reddit.com/r/ExperiencedDevs/comments/1v9trtm/the_best_part_about_ai_for_those_that_dont_use_it/ · https://www.reddit.com/r/softwarearchitecture/comments/1rmdfft/how_are_yall_managing_ai_generated_documentation/
* **Open-source angle:** Lightweight front-matter/annotation standard; badges for readers; CI rule "AI-drafted text cannot publish without a named reviewer."
* **Risk:** Evidence is sentiment about AI docs in general, not requests for this feature (inference). Low cost to try.

### 16. Reader assistant with abstention, citations, and a free "unanswered questions" backlog + an evaluation harness
* **Grade B · Effort M**
* **Problem:** "LLMs… aren't going to say 'I don't know.'" Teams pay GitBook (Ultimate) or Mintlify (Pro/Enterprise) to see what readers asked that docs couldn't answer.
* **Evidence:** https://reddit.com/r/webdev/comments/1julj9v/started_building_a_tool_to_make_api_docs · https://www.gitbook.com/pricing (AI insights) · https://g2.com/products/mintlify/pricing (snippet) · https://www.mintlify.com/pricing ("Free when the Assistant can't answer")
* **Open-source angle:** Auto-generated eval set from your own docs; "low-confidence → no answer, suggest pages"; weekly gap report that opens issues.
* **Risk:** Quality perception; must be transparent about limits.

### 17. "Tested docs": run code samples in CI, check links, check API-spec parity, Vale-style prose rules
* **Grade C · Effort M**
* **Problem:** Practitioners recommend this as process: "Add Vale (style linting) and an OpenAPI plugin so you don't end up with prose and API refs drifting apart." Broken-link tooling bugs recur ("broken-links CLI bugs", Mintlify #178). AI hallucinated endpoints raise the stakes.
* **Evidence:** https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/ · https://github.com/mintlify/docs/issues/178 · https://reddit.com/r/buildinpublic/comments/1wk12u5/i_got_tired_of_api_docs_going_stale_the_day_i (snippet)
* **Open-source angle:** `docs check` command: executes marked code blocks in a sandbox, validates examples against OpenAPI, checks links/anchors and version consistency. ReadMe sells an "AI Linter" (Pro) — an open one is differentiating.
* **Risk:** Sandboxing multi-language code safely is non-trivial.

### 18. An anti-slop writing assistant (shorter, audience-aware, headline-first; flags unverifiable claims)
* **Grade B · Effort M**
* **Problem:** The dominant developer complaint about AI docs is **volume without value**: "walls and walls of words", "no sense of intended audience", "restating the code".
* **Evidence:** https://www.reddit.com/r/ExperiencedDevs/comments/1v9trtm/the_best_part_about_ai_for_those_that_dont_use_it/ · https://www.reddit.com/r/ExperiencedDevs/comments/1vcqnv2/unpopular_take_using_ai_for_documents_content_is/
* **Open-source angle:** Opinionated templates by page type (Diátaxis-style tutorial / how-to / reference / explanation), length and redundancy lint, "explain *why*, not what the code does."
* **Risk:** Subjective; ship as configurable rules, not magic.

---

## Tier 3 — Platform quality, trust and ecosystem

### 19. First-class, open-source OpenAPI reference (multi-spec, local files, playground, SDK samples) + code-docs generators (TypeDoc, Python)
* **Grade A · Effort L**
* **Problem:** API docs drive purchases (ReadMe) and price sensitivity ("$99–$299/month just to make my docs not look like Swagger UI"). OSS gaps: Nextra's top feature request (28 👍), Mintlify's local-OpenAPI request (10 👍), Fumadocs TypeDoc request.
* **Evidence:** https://github.com/shuding/nextra/issues/1380 · https://github.com/mintlify/docs/issues/617 · https://github.com/mintlify/docs/issues/345 · https://github.com/fuma-nama/fumadocs/discussions/2920 · https://www.reddit.com/r/indiehackers/comments/1mf4u14/why_are_api_doc_tools_so_damn_expensive/ · https://news.ycombinator.com/item?id=43984087
* **Open-source angle:** Compose rather than rebuild — embrace Scalar (MIT, 16.5k ★)/Redoc patterns; handle multi-file `$ref`, webhooks, versions, auth flows.
* **Risk:** Large surface area; strong OSS neighbours (Scalar, Fern, Fumadocs-OpenAPI) — collaborate, don't compete.

### 20. Fast, incremental builds that stay cheap at 10,000+ pages
* **Grade A · Effort L**
* **Problem:** Docusaurus' build time/memory has been an open complaint since 2021 (41 👍, 131 comments; "Faster" project 57 reactions); CI runs out of memory at ~14k files; a docs engineer cites 30-minute builds elsewhere and Hugo as the benchmark.
* **Evidence:** https://github.com/facebook/docusaurus/issues/4765 · /10556 · https://github.com/facebook/docusaurus/discussions/11745 · https://www.reddit.com/r/opensource/comments/1mjd989/we_grew_tired_of_how_expensive_documentation/ · Zensical "4 to 5x faster" rebuilds https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/
* **Open-source angle:** Incremental, cache-aware build; parse MDX once; streaming static output; instant dev server.
* **Risk:** Competes with Docusaurus v4 (Rspack) and Zensical improvements; need a clear 5–10× benchmark.

### 21. Runs anywhere — static export, edge, any host — without a framework treadmill, and with long-term-support releases
* **Grade B · Effort M**
* **Problem:** Framework coupling causes breakage: Nextra users waiting on Next.js security updates (11 👍), Fumadocs/Starlight edge-runtime issues (Cloudflare Workers, workerd), TanStack templates failing, and stalled releases (Nextra none in ~12 months).
* **Evidence:** https://github.com/shuding/nextra/issues/5003 · https://github.com/fuma-nama/fumadocs/issues/2910 · https://github.com/withastro/starlight/issues/4194 · https://github.com/fuma-nama/fumadocs/issues/3104 · https://news.ycombinator.com/item?id=44074626
* **Open-source angle:** Output is plain static HTML + small islands; server features (auth, AI) are optional adapters; documented LTS and upgrade guarantees.
* **Risk:** Avoiding framework coupling limits some rich React features; keep a clear component model.

### 22. Search that works out of the box (local-first, typo-tolerant, tags/filters, exclusions, covers dynamic pages)
* **Grade B · Effort S–M**
* **Problem:** VitePress: tags (20 👍), dynamic routes missing from local search (9 👍); Nextra: exclude pages (12 ^); Docusaurus relies on Algolia/plugins; Mintlify gates **search filters** to Enterprise.
* **Evidence:** https://github.com/vuejs/vitepress/issues/3254 · /2939 · https://github.com/shuding/nextra/discussions/1347 · https://www.mintlify.com/pricing · Pagefind praised as "the most scalable default" https://dev.to/john_182319291/docusaurus-vs-mkdocs-material-vs-vitepress-vs-starlight-open-source-docs-with-versioning-i18n-and-4o3i
* **Open-source angle:** Pagefind-class local index by default; filters by version/product/audience; same index feeds AI.
* **Risk:** Low; commodity but must be excellent.

### 23. Secure-by-default hosting and MDX handling, with honest incident communication
* **Grade B (strong facts; demand implied) · Effort M**
* **Problem:** Two market leaders had public security failures: Mintlify (server-side MDX → RCE, XSS on customer domains, token leak) and GitBook (Nov 2026 breach, three inconsistent status pages). Security teams veto vendors (Redocly data-residency story).
* **Evidence:** https://eva.ac/blog/mintlify/ · https://news.ycombinator.com/item?id=46317546 · https://news.ycombinator.com/item?id=39730255 · https://news.ycombinator.com/item?id=50354336 · https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/
* **Open-source angle:** Never evaluate untrusted MDX expressions server-side; per-tenant origins (never docs on a shared origin with customer app cookies); strict CSP; no SVG/HTML uploads on app origins; least-privilege GitHub tokens; public threat model, `security.txt`, one status page, third-party audits.
* **Risk:** Costly to do well; but a credible brand differentiator versus the two incumbents.

### 24. Docs + marketing site + blog + changelog in one project (and mounting under `/docs` of an existing site)
* **Grade B · Effort S–M**
* **Problem:** "I nearly gave up" making marketing pages with Starlight; "Improved support for serving Starlight docs from a custom subpath" (23 ^); "integrate Nextra with an existing Next.js project" (21 ^). (Security caution: docs on a customer subpath share cookies — see #23.)
* **Evidence:** https://news.ycombinator.com/item?id=44074626 · https://github.com/withastro/starlight/discussions/966 · https://github.com/shuding/nextra/discussions/93 · https://reddit.com/r/astrojs/comments/1q5h2xl/i_built_shipyard_a_composable_page_builder_for (snippet)
* **Open-source angle:** First-class "pages", "docs", "blog", "changelog" collections with shared layout; reverse-proxy recipes that keep docs on a separate origin.
* **Risk:** Scope creep into a general CMS.

### 25. Multi-product portals with a product switcher, shared snippets and unified search
* **Grade B · Effort M**
* **Problem:** Multi-product companies pay per site (GitBook $65/$249 per site; ReadMe per project) or fight configs ("Docs multi-instance" 14 ^; "Multiple project documentation" Nextra). Fumadocs' product switcher is praised.
* **Evidence:** https://github.com/withastro/starlight/discussions/956 · https://github.com/shuding/nextra/discussions/4051 · https://news.ycombinator.com/item?id=44074626 · https://www.gitbook.com/pricing · https://docs.readme.com/main/docs/plans-and-pricing
* **Open-source angle:** One repo/workspace → many products and versions, cross-product search, shared variables/components; no per-site fee.
* **Risk:** Information-architecture complexity.

### 26. Analytics you own: zero-result searches, reader feedback, page quality, agent-vs-human traffic (privacy-friendly, exportable)
* **Grade B · Effort M**
* **Problem:** Analytics and feedback are paywalled (Mintlify Pro; GitBook Essential; ReadMe 7-day on free). Users value "see which endpoints people are actually using".
* **Evidence:** https://www.mintlify.com/pricing · https://www.gitbook.com/pricing · https://docs.readme.com/main/docs/plans-and-pricing · https://reddit.com/r/KnowledgeBaseSoftware/comments/1sl4r1r/gitbook_alternative_roundup_what_are_teams · https://github.com/fuma-nama/fumadocs/discussions/2733 · https://github.com/vuejs/vitepress/discussions/5295 (in-page feedback widget)
* **Open-source angle:** First-party, cookie-less analytics stored in your own database; weekly digest; export to warehouse.
* **Risk:** Overlaps with generic analytics; keep focused on docs-specific questions.

### 27. Reader feedback and "suggest an edit" without a Git account; contributor attribution
* **Grade B · Effort S–M**
* **Problem:** SMEs and PMs "mostly git PRs" is a barrier; plugins appear to patch it; per-page contributor display is highly voted.
* **Evidence:** https://github.com/facebook/docusaurus/discussions/13023 (docusaurus-plugin-suggest-edits) · https://github.com/mintlify/docs/issues/99 · https://github.com/facebook/docusaurus/issues/6218 (26 👍) · https://github.com/vuejs/vitepress/discussions/2212 (12 ^) · https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/ (SME collaboration)
* **Open-source angle:** Inline "suggest edit" that opens a PR through a bot account; moderation queue; contributor avatars.
* **Risk:** Spam/abuse moderation.

### 28. i18n and AI translation with per-locale drift tracking
* **Grade B · Effort M**
* **Problem:** GitBook "doesn't support i18n well. Not SEO friendly"; Docusaurus "Making everything translatable" (9 👍, 37 comments); Starlight translation gaps (#3710, #4362); Mintlify has AI translations (Pro).
* **Evidence:** https://news.ycombinator.com/item?id=35124430 · https://github.com/facebook/docusaurus/issues/4542 · https://github.com/withastro/starlight/issues/4362 · https://github.com/withastro/starlight/issues/3710 · https://www.mintlify.com/pricing
* **Open-source angle:** Locale-aware routing/SEO (hreflang), glossary-aware AI translation as PRs, "this translation is N commits behind" banners.
* **Risk:** Translation quality and review cost.

### 29. A default "quality-of-life pack" so the site feels finished on day one
* **Grade A · Effort S (many small items)**
* **Problem:** Dozens of small, well-voted niceties are missing or scattered across plugins: Mermaid (47 ^), anchor links (21 ^), icons (24 ^/23 ^), code-wrap toggle (23 👍), image zoom (11 👍), synced tabs (14 👍), breadcrumbs, social cards, contributor display, copy-page, scroll-state memory, mobile menu access. Full list with sources in [`03-feature-demand-and-quality-of-life.md`](03-feature-demand-and-quality-of-life.md).
* **Evidence:** https://github.com/withastro/starlight/discussions/1259 · /1239 · /2159 · https://github.com/facebook/docusaurus/issues/7875 · https://github.com/vuejs/vitepress/issues/854 · /2954
* **Open-source angle:** Ship them on by default and toggleable; this is the cheapest way to win "it just works" reviews.
* **Risk:** Maintenance load; keep each item small and tested.

### 30. Governance and longevity: LTS releases, semver promises, public roadmap, transparent funding, and a "your content is plain files" guarantee
* **Grade B · Effort S (process) / ongoing**
* **Problem:** Users worry whether tools will last: Nextra (no release in ~12 months), VitePress v2 alpha (users beg for a timeline), MkDocs (unmaintained → ecosystem split), Mintlify clones ("is this going to last?"), commenters on Starlight vs Docusaurus on funding. Retype's hidden license and page limits drew lock-in criticism.
* **Evidence:** https://www.npmjs.com/package/nextra (latest 4.6.1, 2025-12-04) · https://github.com/vuejs/vitepress/discussions/5072 · https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/ · https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/ · https://news.ycombinator.com/item?id=44074626 · https://news.ycombinator.com/item?id=30938501
* **Open-source angle:** Permissive license (MIT/Apache — the leaders are MIT), neutral governance or a published sustainability model, content stays portable (plain MDX + a documented export).
* **Risk:** Governance only matters once there is adoption; but declaring it early is cheap and builds trust.

---

## Suggested sequencing (derived from the tiers and effort estimates)

| Phase | Focus | Opportunities |
|---|---|---|
| **0 — Credible core (OSS)** | Fast, beautiful, versioned, navigable docs that import from where users are | 8, 9, 10, 20 (basic), 22, 29, 6, 7, 21, 30 |
| **1 — Reasons to switch** | Remove the money/gating pains; private docs; trust | 1, 2, 4, 23, 11, 12 |
| **2 — Editing and collaboration** | Visual editor, suggest-edit, previews, analytics | 5, 27, 26, 24, 25 |
| **3 — Trustworthy AI** | Reader assistant, retrieval, drift, provenance, tested docs | 3, 13, 16, 14, 15, 17, 18 |
| **4 — Depth** | OpenAPI/code docs, i18n | 19, 28 |

## Traps the evidence warns about
* **Building only a Mintlify look-alike.** Clones exist (largest 826 ★) and none has broken out; the pain is the *meters, gating, trust and editing*, not the CSS.
* **Betting the product on `llms.txt`.** Unproven; implement but measure.
* **Auto-publishing AI-written docs.** Developers distrust it; PR-only with provenance.
* **Cloud-only AI/MCP.** The best-voted request is self-hosting/offline.
* **Hosting customer MDX on shared origins.** The documented route to RCE/XSS.
* **A license that discourages adoption.** The dominant tools are MIT; GPL/AGPL clones in this space have stayed in the hundreds of stars (weak signal — one data set).
