# User sentiment: what people love and hate (with sources)

> Collected 2026-12-06 from Reddit, Hacker News, G2 (AI summaries), GitHub issues/discussions, vendor pricing pages, incident reports and third-party reviews. Quotes are verbatim excerpts. **Vendor-authored comparisons (Fern, Docsio, Speakeasy) have commercial bias**, so we use them mainly for pricing tables and paraphrased G2 data. **We found no usable X/Twitter posts**: the research tools couldn't retrieve them, so that gap remains.

## 1. Pricing (as published, December 2026)
| Platform | Free | Paid tiers | AI | Source |
|---|---|---|---|---|
| **GitBook** | Free (individuals) | **Essential $65/site/mo**, **Ultimate $249/site/mo** (annual) or $79 / $299 (monthly), **+$12/user/mo** (annual) or $15 (monthly). Enterprise custom | Essential includes $20 of AI credits, Ultimate $100; credit packs (5,000 credits = $47.50) | [gitbook.com/pricing](https://www.gitbook.com/pricing) |
| **Mintlify** | Free (5 editors, custom domain, web editor, API playground, MCP) | **Starter $150/mo** (annual) or $180 (monthly), 10 editors. **Pro $450/mo** (annual) or $540 (monthly), unlimited editors. Enterprise custom (SSO, RBAC, self-hosting) | Credits: Starter 5,000/mo, Pro 10,000/mo; Assistant answer = 25 credits; Autopilot run = 250; overage $0.01/credit | [mintlify.com/pricing](https://www.mintlify.com/pricing) |
| **ReadMe** | Free starter | Pro ~$250/mo (annual) per Fern; Business $349–399/mo per Docsio/G2 (sources disagree); Enterprise custom (~$3,000/mo listed on G2) | **Ask AI add-on $150/mo** | [Fern](https://buildwithfern.com/post/readme-reviews-pricing-alternatives), [Docsio](https://docsio.co/blog/readme-pricing), [G2](https://www.g2.com/products/readme/reviews) |
| Docusaurus / Nextra / Fumadocs / Starlight / Scalar (OSS) | Free, self-host | Hosting is up to you; Scalar sells a hosted registry | AI search via third parties (Algolia Ask AI, Inkeep, etc.) | project docs |

**Pattern:** every SaaS leader prices **per site/project** and increasingly **meters AI by credits**. That combination punishes agencies, multi-product companies and docs that see heavy reader use.

## 2. GitBook
**Loved**
- "clean, uncluttered interface" (17 mentions), "intuitive and easy to navigate" (16), "documentation creation and editing intuitive" (11) ([G2 summary](https://www.g2.com/products/gitbook/reviews?qs=pros-and-cons)).
- After moving GitBook → ReadMe, a writer regretted losing GitBook's formatting freedom ([r/technicalwriting](https://www.reddit.com/r/technicalwriting/comments/14q8y41/gitbook_to_readmeio_conversion_regret/)).

**Disliked**
- Cost model: "$65/month per site + $12/user. It adds up fast" ([HN](https://news.ycombinator.com/item?id=47314476)). "GitBook's new pricing killed it for us" ([Reddit](https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/)).
- Editor performance: "SUPER laggy… freezes for like 15 seconds". "the redesign was made with UI in mind but certainly not UX" ([r/gitbook](https://www.reddit.com/r/gitbook/comments/qc9crm/gitbook_changed_a_few_things_some_time_ago_and/)).
- Formatting and layout limits, and imports that lose formatting (G2, 10 mentions).
- No custom CSS/HTML/JS, no layout control, a "Powered by GitBook" badge that can't be removed ([GitBook docs](https://gitbook.com/docs/publishing-documentation/customization)).
- Git Sync and support: "constant Github sync issues. I've been ignored by support for 1 week" (2020) ([HN](https://news.ycombinator.com/item?id=24362566)).
- Trust: November 2026 infrastructure credential breach. All personal API tokens were revoked and authenticated sites went offline ([Luby](https://luby.co/blog/gitbook-breach-what-your-docs-platform-means-for-vendor-risk/), [HN](https://news.ycombinator.com/item?id=50354336)).

## 3. Mintlify
**Loved**
- Instant polish: "Docs just look 2x prettier, with just couple of hours of work… Sidebar management + static assets + SEO – all just got easier" ([r/buildinpublic](https://www.reddit.com/r/buildinpublic/comments/1l9exar/we_moved_to_mintlify_and_our_developer_docs_got/)).
- Content stays in Git as MDX, and React components, CSS and JS are allowed on every plan ([pricing](https://www.mintlify.com/pricing)).

**Disliked**
- Price: "can become super expensive (540 per month… upto 1000 per month)… Mintlify really did a rug-pull" ([r/microsaas](https://www.reddit.com/r/microsaas/comments/1wlmfs3/has_anyone_here_switched_to_a_dedicated/)).
- Editor regressions and AI push: "Strongarming AI usage into the editor… taking five steps back in manual usage" ([r/SaaS](https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/)). Publish errors: "Failed to publish/failed to merge errors" (same thread).
- Sameness: "its main drawback is its best quality – themes don't match your website style" ([r/webdev](https://www.reddit.com/r/webdev/comments/1qj2hp4/mintlify_starter_kit_for_your_docs_to_match_your/)).
- Security: 91 GitHub tokens compromised in March 2024 ([incident](https://www.mintlify.com/blog/incident-march-13), [HN](https://news.ycombinator.com/item?id=39730255)). Cross-tenant XSS, SSR code execution via MDX and an IDOR in November 2025 ([security event](https://www.mintlify.com/blog/working-with-security-researchers-november-2025)).
- llms.txt: 300-character truncation hurts API-heavy docs ([GitHub #6148](https://github.com/orgs/mintlify/discussions/6148)).
- In the 2024 token-leak HN thread, a former customer said they "found their onboarding strange", pointing to the GitHub app's permission requests ([HN](https://news.ycombinator.com/item?id=39730255)).

## 4. Open-source frameworks
- Docusaurus: slow builds ("bundling 12min · SSG 27min", [#11140](https://github.com/meta/docusaurus/discussions/11140); "over 30 minutes", [HN](https://news.ycombinator.com/item?id=44074626)). Hard to restyle ([r/webdev](https://www.reddit.com/r/webdev/comments/1cwdgr9/docusaurus_themes_or_css_tweaks/)). Algolia setup pain ([#9532](https://github.com/facebook/docusaurus/issues/9532)).
- Nextra: breakage on Next.js majors ([#4988](https://github.com/shuding/nextra/discussions/4988)), dev memory blow-ups ([#3675](https://github.com/shuding/nextra/issues/3675)).
- Starlight: great docs, awkward for marketing pages ([HN](https://news.ycombinator.com/item?id=44074626)).
- Fumadocs: "looks great out of the box… entirely customizable" ([HN](https://news.ycombinator.com/item?id=44110799)).

## 5. API-docs tools
- ReadMe: "$36k for two sites", "no staging" ([r/technicalwriting](https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/)). Git is a mirror, not the source of truth ([Fern](https://buildwithfern.com/post/readme-reviews-pricing-alternatives)).
- Scalar: the built-in client and search are loved ([r/programming](https://www.reddit.com/r/programming/comments/175co6r/scalar_a_modern_alternative_to_redoclyswagger_is/)). Users report modal friction, iPad bugs and recursive schema failures ([HN](https://news.ycombinator.com/item?id=37871577)), plus big-spec slowness ([#3929](https://github.com/scalar/scalar/issues/3929)).
- Redocly: "utilitarian aesthetic", "showing its age" ([Speakeasy](https://www.speakeasy.com/blog/choosing-a-docs-vendor)). A security team flagged data residency, and the Enterprise+ quote rose "from like $12k to $40k" ([Reddit](https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/)).

## 6. Cross-cutting themes (ranked by how often they appear)
1. **Pricing that scales with sites, seats or AI credits** (GitBook, Mintlify, ReadMe).
2. **Lock-in and limited control:** no layout or CSS (GitBook), no white-labeling below upper tiers (GitBook, ReadMe), proprietary hosting (Mintlify).
3. **Editor reliability:** lag, forced change requests, removed features, publish/merge failures.
4. **"Everyone looks the same"**: brand mismatch.
5. **Security and trust incidents** at both leaders (2024, 2025, 2026).
6. **OSS pain:** slow builds, upgrade breakage, DIY search, no WYSIWYG editor for non-developers.
