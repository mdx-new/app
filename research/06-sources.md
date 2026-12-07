# 06 — Source index, reliability notes and limitations

This file lists where the evidence came from, how much weight each kind of source deserves, and what could **not** be verified. Specific claims and quotes with their exact URLs are in files 01–05 and in [`raw/`](raw/). Retrieval was done between roughly late November and early December 2026; pricing and star counts change often, so re-check before acting on them.

---

## 1. Source types and how much weight they got

| Type | Examples | Weight | How it was used |
|---|---|---|---|
| **GitHub issues and discussions** (sorted by 👍/upvote reactions) | facebook/docusaurus, fuma-nama/fumadocs, shuding/nextra, vuejs/vitepress, withastro/starlight, mintlify/docs, upstash/context7 | **Highest** for *feature demand*. Reaction counts are a public, countable vote. | Ranked demand table in file 03; Context7 table in file 04. Bias: voters are existing users of that tool, not people who left. |
| **Reddit threads** (first-person) | r/technicalwriting, r/SaaS, r/webdev, r/ExperiencedDevs, r/KnowledgeBaseSoftware, r/opensource, r/ycombinator | **High** for *why people switch or won't pay*; names real situations. | Read in full where the site allowed. Bias: small sample, vocal complainers. |
| **Hacker News threads** (Algolia API + page reads) | Launch HN threads, Context7/llms.txt thread, versioning debate, Mintlify CVE and GitBook breach threads | **High** for technical opinion and dissent. | Used to find counter-arguments (e.g. llms.txt skepticism, versioning disagreement). |
| **Pricing and feature pages** (live) | mintlify.com/pricing, gitbook.com/pricing, docs.readme.com/main/docs/plans-and-pricing | **High** for *what is metered or gated*; **perishable**. | Verified directly; derived numbers (e.g. $0.25 per Mintlify answer) are my arithmetic from their page. |
| **Primary technical write-ups** | eva.ac Mintlify security post, Material for MkDocs / Zensical announcement, Mintlify engineering blog | **High** for the facts they describe. | Security and ecosystem facts. |
| **Package registries / repo vitals** | npm release dates, GitHub stars | **High** for objective facts. | Release-cadence table in raw/04. |
| **Review-site snippets** | G2, Capterra, Gartner Peer Insights | **Low–medium.** Only search-result snippets were readable. | Marked "(snippet)" everywhere; never the sole evidence for a claim. |
| **Developer blog posts** | dev.to comparisons | **Medium.** First-person but often promotional or SEO-driven. | Used for colour and cross-checks only. |
| **Vendor and "alternatives" marketing** | helpdocs.io, competitor comparison pages, founder replies in Reddit threads | **Lowest.** | Used for prices and feature lists only, **never for sentiment**. Flagged in the text. |

---

## 2. Primary sources by platform (starting points; full quotes in the numbered files)

**Mintlify**
* Pricing: https://www.mintlify.com/pricing
* Reddit — editor frustrations: https://www.reddit.com/r/SaaS/comments/1tizuvv/mintlify_web_editor_frustrations/
* Reddit — "what documentation platform do you use and why": https://reddit.com/r/ycombinator/comments/1i139ap/what_documentation_platform_do_you_use_and_why
* Security (CVE-2025-67842 to 67846): https://eva.ac/blog/mintlify/ · HN https://news.ycombinator.com/item?id=46317546
* Engineering post on the virtual filesystem for the assistant: https://www.mintlify.com/blog/how-we-built-a-virtual-filesystem-for-our-assistant · HN https://news.ycombinator.com/item?id=47618223
* Launch HN (technical-writer comment on code↔docs connection): https://news.ycombinator.com/item?id=31740724
* Issue tracker: https://github.com/mintlify/docs/issues (e.g. /617, /345, /402, /178, /99)
* Review snippet: https://g2.com/products/mintlify/reviews

**GitBook**
* Pricing: https://www.gitbook.com/pricing
* Reddit — new pricing: https://www.reddit.com/r/KnowledgeBaseSoftware/comments/1s8l7ql/gitbooks_new_pricing_killed_it_for_us_what/
* HN threads: https://news.ycombinator.com/item?id=33842525 · https://news.ycombinator.com/item?id=43984087 · https://news.ycombinator.com/item?id=35124430 · https://news.ycombinator.com/item?id=22610808
* Breach discussion: https://news.ycombinator.com/item?id=50354336
* Review snippets: G2 / Capterra (blocked; snippets only)

**ReadMe**
* Pricing: https://docs.readme.com/main/docs/plans-and-pricing
* Reddit — cost comparison and $36k quote: https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/
* Reddit — API-doc tools cost: https://www.reddit.com/r/indiehackers/comments/1mf4u14/why_are_api_doc_tools_so_damn_expensive/

**Docusaurus**
* https://github.com/facebook/docusaurus/issues/2961 (Tailwind) · /4765 and /10556 (build performance) · /5689 (sidebar) · /10899 and /11333 (llms.txt / markdown) · /6218 (contributors) · /4542 (i18n) · /7875 · discussions/11745 and /13023
* HN: https://news.ycombinator.com/item?id=44074626 · https://news.ycombinator.com/item?id=39781297

**Fumadocs**
* https://github.com/fuma-nama/fumadocs/discussions/3325 · /2920 · /2733 · issues/2910 · /3104
* Reddit — "any Fumadocs alternatives": https://www.reddit.com/r/webdev/comments/1unyzrb/any_fumadocs_alternatives_cause_i_hate_the_ui/

**Nextra**
* https://github.com/shuding/nextra/issues/20 (versioning) · /1380 (OpenAPI) · /5003 · /2926 · discussions/444 · /1788 · /1347 · /93 · /4051
* npm: https://www.npmjs.com/package/nextra
* Reddit — integrating v4: https://reddit.com/r/nextjs/comments/1mgs61y/am_i_dumb_or_integrating_nextra_v4_with_existing

**VitePress**
* https://github.com/vuejs/vitepress/issues/109 (versioning) · /1297 · /3254 · /2939 · /854 · /2954 · /4590 (llms.txt) · discussions/5072 (v2 timeline) · /2212 · /5295
* HN: https://news.ycombinator.com/item?id=41648112

**Starlight**
* https://github.com/withastro/starlight/discussions/972 · /1348 · /1701 · /963 · /967 · /1259 · /1239 · /2159 · /966 · /956 · issues/4194 · /4362 · /3710

**MkDocs / Material for MkDocs / Zensical**
* https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/
* https://mkdocs-ng.org/user-guide/material-end-of-life

**AI-for-docs and agents**
* Context7 issues: https://github.com/upstash/context7/issues/59 · /320 · /34 · /45 · /214 · /885 · /240 · /339 · /686 · /552 · /824
* HN — llms.txt and MCP: https://news.ycombinator.com/item?id=50574772
* HN — Promptless launch: https://news.ycombinator.com/item?id=43092522
* HN — Mintlify skill.md / install.md: https://news.ycombinator.com/item?id=46652944 · https://news.ycombinator.com/item?id=46723183
* Vercel guidance: https://vercel.com/kb/guide/make-your-documentation-readable-by-ai-agents
* Reddit — AI documents: https://www.reddit.com/r/ExperiencedDevs/comments/1vcqnv2/unpopular_take_using_ai_for_documents_content_is/ · https://www.reddit.com/r/ExperiencedDevs/comments/1v9trtm/the_best_part_about_ai_for_those_that_dont_use_it/ · https://www.reddit.com/r/softwarearchitecture/comments/1rmdfft/how_are_yall_managing_ai_generated_documentation/ · https://reddit.com/r/webdev/comments/1julj9v/started_building_a_tool_to_make_api_docs

**Open-source clones and landscape**
* https://github.com/remorses/holocron · https://github.com/gregce/unmint (Mintlify-compatible tooling)
* Clone launches on HN: https://news.ycombinator.com/item?id=47919224 (Doccupine) · https://news.ycombinator.com/item?id=45274440
* Comparison (blog, medium weight): https://dev.to/john_182319291/docusaurus-vs-mkdocs-material-vs-vitepress-vs-starlight-open-source-docs-with-versioning-i18n-and-4o3i

---

## 3. Limitations and known gaps (read before relying on this research)

1. **Review sites were not fully readable.** G2 and Capterra blocked automated access, so only search-result snippets were seen. Treat those quotes as illustrative, not representative. Gartner Peer Insights likewise.
2. **Some Reddit pages were blocked or partial.** Where a thread could only be seen as a search snippet, it is labelled "(snippet)". Those items were not used as the sole support for any ranked claim.
3. **Vote counts are a snapshot.** 👍 and upvote counts, star counts and release dates were read in late 2026 and will drift. Prices on all three hosted platforms change often.
4. **Selection bias.** People who write complaints are not all users. GitHub votes come from users of that project (so they show *missing features*, not *why people left*); Reddit and HN skew toward developers and technical writers, and away from non-technical documentation buyers (support teams, product managers), who may weigh price and collaboration differently.
5. **Vendor-promo contamination.** Some Reddit "alternatives" threads contain replies from founders or affiliates of competing products. Those were used for prices and feature lists only. Vendor comparison blogs were never used for sentiment.
6. **Evidence for the opportunity list is uneven.** Items graded **C** (notably #17, tested docs) rest mostly on practitioner advice and inference, not on explicit requests. Items #15 (provenance) and #23 (security as a buying factor) are partly inferred from adjacent sentiment; the underlying facts (CVEs, breach) are well documented, but how much buyers will *pay* for them is not.
7. **Effort estimates in file 05 are mine.** They are rough judgments, not sourced.
8. **No primary research.** No interviews or surveys were conducted. Willingness to pay for any proposed offering is untested.
9. **Legal caution on compatibility.** Opportunity #6 (importers and a Mintlify-compatible component set) should be built from public documentation and format behaviour only. Do not copy proprietary code, templates or branding. This is a risk note, not legal advice.
10. **Corrections made during research.** A Docusaurus discussion (#11939) was removed as evidence because it had been posted in the wrong repository and did not show what it first appeared to. A "$36,000/year" figure was reworded to "$36k (billing period not stated)". Details are in [`raw/03-pricing-reviews-ai-and-mkdocs.md`](raw/03-pricing-reviews-ai-and-mkdocs.md).

---

## 4. How to re-verify quickly
* **Prices:** open the three pricing pages in section 2 and compare with the tables in file 01.
* **Demand:** re-sort each repo's issues by reactions, e.g. `gh search issues --repo <owner/repo> --sort reactions --state open` or the GitHub UI's "Most 👍" sort.
* **HN sentiment:** search https://hn.algolia.com for the platform name and sort by popularity.
* **Releases:** `npm view <package> time` for cadence.
