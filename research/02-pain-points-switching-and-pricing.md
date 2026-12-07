# 02 — What users dislike, why they switch, and why they won't pay

This file pulls the cross-platform patterns out of the profiles. Every claim points to a source in [`01-platform-profiles.md`](01-platform-profiles.md), the raw notes in [`raw/`](raw/), or the URL given inline.

---

## Part 1 — The ten most common dislikes (ranked by how often and how strongly they appear)

| # | Dislike | Who suffers it most | Representative evidence |
|---|---|---|---|
| 1 | **Price jumps and a confusing price structure** | Mintlify, GitBook, ReadMe | "It starts at 300 bucks. Seriously?" (r/SaaS); "a hefty sum for an early stage" (Agenta); ReadMe "2-10x more expensive" and a $36k quote (r/technicalwriting); GitBook "pricing change… yeah, no" (r/KnowledgeBaseSoftware) |
| 2 | **AI metered or gated** (credits, add-ons, "AI-gatekeeping") | Mintlify, GitBook, ReadMe | G2: "how quickly AI credit limits can run out"; ReadMe Ask AI $150/mo add-on; Mintlify 25 credits ($0.25) per answer; "without AI-gatekeeping like mintlify" (r/webdev) |
| 3 | **Needing to maintain a website to have docs** | Docusaurus, Fumadocs, Nextra, VitePress, Starlight | "You're essentially maintaining a website" (dev.to); "we're not trying to become documentation engineers" (r/KnowledgeBaseSoftware); "Expect at least a couple of days of work" (Agenta on Docusaurus) |
| 4 | **Editor regressions / no good editor** | Mintlify (regressions), Fumadocs (none) | "taking one step forward with AI, they're taking five steps back in manual usage" (r/SaaS); Fumadocs "misses is a Visual Editor" |
| 5 | **Customization ceiling (hosted) or default-look weakness (OSS)** | GitBook, ReadMe, Mintlify; Docusaurus, Fumadocs | G2/Capterra GitBook snippets ("somewhat limited"); ReadMe "I can only organize knowledge into Guides, API Reference, Changelog…"; Docusaurus "default theme does not look good"; Fumadocs "so generic" |
| 6 | **Build speed / scale** | Docusaurus (and Sphinx at one commenter's company) | 41 👍 / 131 comments on build time; ~14k files CI OOM; "30 minutes" Sphinx builds; Hugo cited as the benchmark |
| 7 | **Versioning missing, duplicated, or fragile** | VitePress, Nextra, Docusaurus, Mintlify, GitBook | 37 👍 VitePress, 42 👍 Nextra; "for each new version you have to manually duplicate every markdown file"; GitBook merge data-loss snippet; HN versioning debate |
| 8 | **No access control for private/customer docs** | All static tools; Mintlify/GitBook/ReadMe gate it by tier | Nextra #444 (26 ^), Starlight #1348 (14 ^), "Static sites by definition don't support [login]", Mintlify SSO/JWT Enterprise-only, GitBook Ultimate-only, ReadMe quote $36k |
| 9 | **Framework/dependency treadmill and stalled releases** | Nextra, VitePress (v2 alpha), Material for MkDocs, Next.js-coupled tools | Nextra no release in ~12 months, #5003 "Next 16.2.5 support"; MkDocs "unmaintained since August 2024"; VitePress v2 timeline threads; Starlight 0.x |
| 10 | **Trust, security and support signals** | Mintlify, GitBook, small clones | Mintlify 5 CVEs (RCE/XSS) and a 2024 token leak; GitBook Nov 2026 breach with 3 status pages; "is this going to last?" about small clones; "They tell me that my feedback is sent to their developers, but I honestly do not believe it." |

Honourable mentions: published-site speed ("sites are loading way too slow"), non-obvious settings UI (two "Site settings"), image-path quirks, "Failed to publish/merge" errors, search that lacks tags/filters, and i18n gaps.

---

## Part 2 — Why users switch platforms

### 2.1 Switching table (first-person stories; vendor-promo replies excluded as evidence)

| From → To | Stated reasons | Source |
|---|---|---|
| Mintlify → Docusaurus | Only one editor without paying; limited customization; "the moment you want to change things it is quite expensive"; migration "one day at most" | https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why |
| Mintlify → Fumadocs | "Failed to publish/failed to merge errors" and quirks | https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/ |
| Mintlify → Astro/Cloudflare clone ("duvlify") | Built own replica "completely free if you host on a Cloudflare Worker" | https://reddit.com/r/knowledgebasetools/comments/1vjwvrf/best_mintlify_alternatives |
| GitBook → MkDocs + GitHub Actions | Pricing after "freemium" change; wants pipeline "in version control where it belongs" | https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/ |
| GitBook → Docusaurus → Notion | GitBook "very expensive"; Docusaurus nav unusable >100 pages; non-technical teammates lost on Markdown | https://news.ycombinator.com/item?id=33842525 |
| GitBook → (Fumadocs / ReadMe / Mintlify considered) | Free-tier limits, "steep pricing jumps", API customization | https://news.ycombinator.com/item?id=43984087 |
| GitBook → mdBook | "when gitbook moved (rather poorly...) to a service" (2020) | https://news.ycombinator.com/item?id=22610808 |
| ReadMe → Redocly | $36k quote for two sites; needed login-gated docs | https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/ |
| ReadMe → leaving | No staging/review branches; pipeline friction | same thread |
| Stoplight/ReadMe → Redocly+Docusaurus or Fumadocs | $99–$299/mo "just to make my docs not look like Swagger UI" | https://www.reddit.com/r/indiehackers/comments/1mf4u14/why_are_api_doc_tools_so_damn_expensive/ |
| Docusaurus → Starlight | Docusaurus "heavyweight and opinionated" | https://news.ycombinator.com/item?id=39781297 ; Glasskube post thread https://news.ycombinator.com/item?id=44074626 |
| Docusaurus → Fumadocs | "We just moved to it from Docusaurus and couldn't be happier" | https://news.ycombinator.com/item?id=44074626 |
| Docusaurus → away | Per-version file duplication | https://reddit.com/r/opensource/comments/vlqm1r/documentation_site_builder (snippet) |
| Nextra → Fumadocs | Hard to integrate Nextra v4 with an existing Next app; Fumadocs "more user-friendly" | https://reddit.com/r/nextjs/comments/1mgs61y/am_i_dumb_or_integrating_nextra_v4_with_existing |
| VitePress → Nuxt | Theming limits; Vue components not first-class in pages | https://news.ycombinator.com/item?id=41648112 |
| Material for MkDocs → Zensical / forks | Maintenance mode; MkDocs unmaintained | https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/ |

### 2.2 Switching triggers, in plain language
1. **A pricing event** (announcement, a team growing past a seat limit, needing login-gated docs). This is the most frequent trigger, especially for GitBook and Mintlify.
2. **A capability wall:** "I need private docs / versions / SSO / analytics" and the next tier is a large jump.
3. **A regression or reliability event:** editor changes, publish errors, breach or outage.
4. **A maintenance event:** upgrade to a new Next.js/React/Node major breaks the docs site; a project stalls; builds hit CI memory limits.
5. **A team change:** non-technical contributors join (go SaaS) **or** engineers want everything in Git (leave SaaS).
6. **AI strategy:** wanting an assistant/MCP/llms.txt without a credit meter, or wanting self-hosted control over where the content goes.

### 2.3 Direction of flow (what the sample shows)
* **Out of SaaS into OSS** when money or control becomes the issue: Mintlify/GitBook → Docusaurus / Fumadocs / MkDocs / Starlight.
* **Out of OSS into SaaS** when time or non-technical editors become the issue: Docusaurus → Notion/GitBook/Mintlify ("maintaining a website").
* Advice that recurs: "starting quick and dirty with mintlify then moving to docusaurus later" (Agenta) — i.e., many teams plan to graduate. A platform that is **both** (hosted convenience *and* fully exportable/self-hostable) removes the reason to switch.

---

## Part 3 — Why people don't want to pay

### 3.1 The reasons, from the evidence
1. **"It's just static pages."** Hosting docs feels like it should cost almost nothing: "since when has documentation hosting been expensive?" (r/opensource); GitHub Pages and MkDocs are free and "takes maybe 30 minutes to set up".
2. **Multiple meters.** GitBook = per site + per user + AI credits; Mintlify = plan + credits; ReadMe = plan + add-ons + extra admins. Buyers can't predict the bill. (GitBook's own calculator: one Ultimate site with one user = $3,132/year.)
3. **AI is billed twice.** Teams already pay for LLMs (Claude Code, Cursor, API keys) and resent a vendor reselling model calls at a markup: Mintlify answer = $0.25, Autopilot update = $2.50 at overage rates. Doccupine and other clones lead with "bring your own model/key".
4. **Basics paywalled.** On Mintlify, analytics, reader feedback and preview deployments are Pro-only; PDF export and rollbacks Enterprise-only. ReadMe Starter keeps only 7 days of analytics. These are low-marginal-cost features; users read the paywall as extraction.
5. **Seat limits punish collaboration.** "only one person can make changes to the docs (otherwise you'll need to pay a hefty sum for an early stage)" (older Mintlify tiers; Mintlify now gives 5 free editors, but GitBook free is 1 user).
6. **Enterprise cliff for access control.** SSO/JWT/RBAC and private docs sit behind "Contact us" (Mintlify, GitBook, ReadMe). One user's quote jumped from ~$12k to ~$40k when data residency was added.
7. **Developers believe docs should "look good" but price sensitivity is high for startups.** Docs.dev's launch line: "We don't think every early stage startup should need to pay $300-$500 a month for beautiful docs." (HN)
8. **Vendor-survival worry.** Customers hesitate to pay small vendors: "Is this going to last?" (r/SaaS about a Mintlify clone). Retype's license was criticised for hidden Pro licensing and page limits that "represent some amount of lock-in" (HN 2022).
9. **Free OSS is good enough for developer-audience docs.** "Mk Docs + Plugins can be hosted for free and it has a great ecosystem" (r/opensource); Fumadocs/Starlight/Docusaurus are free.
10. **Poor perceived value of AI add-ons.** HN on AI: "If a document was written by AI, I cannot trust anything in it"; r/webdev: assistant mistakes mean it is only useful as "a non-shitty Google search".

### 2.4 What people *do* pay for (so the business model still works)
* **Not maintaining infrastructure:** "we're not trying to become documentation engineers" · "You're essentially maintaining a website."
* **Collaboration for non-engineers** (WYSIWYG, comments, change requests, roles): the main reason GitBook survives despite price complaints.
* **Compliance and trust:** SOC 2, SSO/SAML, audit logs, EU/data residency, security reviews (rows that are "Enterprise only" everywhere; a security team in the ReadMe/Redocly thread decided the vendor).
* **People:** migration services, "success team", SLAs — the one Mintlify review snippet from Gartner Peer Insights highlights.
* **Managed AI that "just works"** (hosting, evals, abuse protection) — if priced transparently and optional.
* **Time to first beautiful page:** "up in 5 minutes".

### 2.5 Implication in one sentence
A new platform can give away what is cheap for it to run (editing, analytics, previews, feedback, private docs, self-hosting, BYO-model AI) and charge for what is expensive or risky for customers to run themselves (managed hosting at scale, compliance, support, managed AI inference, migrations).
