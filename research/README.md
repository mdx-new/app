# Documentation-platform research: what users really want

**Research date:** 2026-12-05
**Question:** Where are Mintlify, GitBook, ReadMe, Docusaurus, Fumadocs, Nextra, VitePress and Starlight failing real users, and what should a new **open-source** documentation platform (with first-class AI-agent support) build?
**Scope rule:** this folder contains research only. No application code was written.

---

## The 60-second summary

1. **Price is the loudest complaint, and it is about *structure*, not just the number.**
   Mintlify Pro is $450/month (annual) or $540 (monthly) and puts analytics, reader feedback, preview deployments and the AI assistant behind that paywall. GitBook charges per *site* **and** per *user* **and** per *AI credit*. ReadMe charges $250/month and sells its reader-facing AI as a separate $150/month add-on. Real users report being quoted $36k (ReadMe, two sites, ~15 seats; billing period not stated) or a jump from ~$12k to ~$40k (Redocly, when data residency was added).
2. **AI is the new paywall.** Reader-facing "Ask AI" is metered in credits or sold as an add-on on every hosted platform. At Mintlify's own rates one assistant answer costs 25 credits = $0.25, and a Pro plan's 10,000 credits cover only ~400 answers a month. Reviewers write that credit limits "run out quickly".
3. **The free, open-source tools are loved but leave gaps** that SaaS fills: no visual editor (Fumadocs), no access control / private docs (Starlight, Nextra), builds that choke on large sites (Docusaurus), versioning that is missing or painful (VitePress, Nextra, Docusaurus file duplication), and a "generic" default look.
4. **The top open requests across all OSS projects are remarkably consistent:** Tailwind-native theming (Docusaurus: 163 👍, the most-voted item I found), versioning (Nextra 42 👍, VitePress 37 👍), PDF export (Docusaurus 79 👍), faster builds, Mermaid diagrams out of the box (Starlight 47 👍), interactive API docs (Nextra 28 👍), private/authenticated docs, and `llms.txt` / "copy page for LLMs".
5. **Developers want AI to *read* docs far more than *write* them.** On r/ExperiencedDevs, AI-written docs are called "walls and walls of words with overexplanations... and at least a couple lies, but you don't know where." On GitHub, the most-wanted features for the docs-for-agents tool Context7 are **self-hosting (81 reactions)**, **offline use (30)**, **private docs (17)** and **versioning (15)**. Retrieval, trust, provenance and freshness matter more than generation.
6. **`llms.txt` is not yet proven.** Hacker News commenters ask for "empirical evidence" and report agents ignoring it. The strongest agent-facing design signal is different: Mintlify's own engineering post about replacing vector RAG with a *virtual filesystem + grep-style search* drew 411 points on HN.
7. **Trust and security are an open wedge.** Mintlify disclosed an MDX-on-the-server RCE and XSS chain (5 CVEs, Dec 2025) and a 2024 token leak; GitBook was breached in Nov 2026 and users complained about three different status pages. Nobody in this space leads on "secure by design hosting".
8. **A displaced audience is available now:** Material for MkDocs entered maintenance mode (end of life **2027-05-05**) after MkDocs itself went unmaintained in Aug 2024, and the ecosystem split into at least five successor projects (Zensical, MkDocs NG, MaterialX, Sumi, ProperDocs). Nextra has had no npm release in ~12 months; VitePress v2 is still alpha after years.
9. **Open-source "Mintlify clones" exist but none has broken out** (largest ≈ 826 ★ versus Fumadocs 13.8k ★ and Docusaurus 66.9k ★). Clones copy the look, not the hosted collaboration + AI + trust layer.
10. **People *will* pay for convenience and assurance, not features.** Paying signals: managed hosting ("we're not trying to become documentation engineers"), SSO/compliance, migration help, and support ("the success team behind it [is] exceptional"). They resent paying to unlock things that cost the vendor almost nothing (analytics, previews, feedback widgets, PDF export).

**Deliverable:** the 30 biggest opportunities are in [`05-top-30-opportunities.md`](05-top-30-opportunities.md) (machine-readable copy: [`data/opportunities.csv`](data/opportunities.csv)).

---

## Files

| File | What it contains |
|---|---|
| [`01-platform-profiles.md`](01-platform-profiles.md) | One section per platform: model, price, health, what users love, dislike, why they leave, what is missing. |
| [`02-pain-points-switching-and-pricing.md`](02-pain-points-switching-and-pricing.md) | Cross-platform themes: what users dislike, why they switch (with a switching table), why they refuse to pay, and what they *will* pay for. |
| [`03-feature-demand-and-quality-of-life.md`](03-feature-demand-and-quality-of-life.md) | Ranked most-requested features (with vote counts) and a list of small quality-of-life improvements. |
| [`04-ai-documentation-agents.md`](04-ai-documentation-agents.md) | What developers want and distrust in AI documentation agents, and the design implications. |
| [`05-top-30-opportunities.md`](05-top-30-opportunities.md) | The 30 opportunities, tiered, each with evidence, risk, and an open-source angle. |
| [`06-sources.md`](06-sources.md) | Every source, tagged by type and reliability, plus limitations of this research. |
| [`data/opportunities.csv`](data/opportunities.csv) | Opportunity table for sorting/scoring in a spreadsheet. |
| [`raw/`](raw/) | Working notes with verbatim quotes and URLs (4 files). Treat these as the audit trail. |

---

## How the evidence was gathered

* **GitHub** (via the `gh` CLI): most-reacted open issues and most-upvoted Discussions for Docusaurus, VitePress, Starlight, Nextra, Fumadocs, Mintlify's public docs/starter repos, Context7, ReadMe's CLI, GitBook's open-source renderer, Scalar and others. Reaction counts are as of 2026-12-05.
* **Hacker News** (Algolia API): full comment threads for launches, comparisons, breaches, `llms.txt`, and "Ask HN" tool-choice posts.
* **Reddit** (page fetch): 20+ threads read in full or in part across r/SaaS, r/technicalwriting, r/ExperiencedDevs, r/KnowledgeBaseSoftware, r/webdev, r/opensource, r/indiehackers and others.
* **Official pricing pages** (fetched live): Mintlify, GitBook, ReadMe.
* **Review sites** (G2, Capterra, Gartner): these block automated fetching, so only search-result **snippets** were available; they are labelled as such.
* **Security write-ups and vendor engineering posts** for primary facts (CVE list, MkDocs/Zensical announcement).

### Evidence grades used in the opportunity list
* **A (strong):** three or more independent first-person sources, **or** 25+ reactions on a single GitHub item, **or** 10+ reactions plus corroboration elsewhere.
* **B (moderate):** two sources, or 10–24 reactions, or strong primary facts with indirect demand.
* **C (weak/inferred):** one source or my inference from adjacent evidence. Marked clearly.

### A note on source bias
A large share of the "best alternative to X" pages that rank in search are written by competitors (Fern, GitBook, ReadMe, Scalar, Veludocs, Ferndesk, documentation.ai and others). I used those **only for list prices and feature claims**, never as evidence of user sentiment. Several Reddit replies come from founders of competing products; these are flagged "founder-promo" in the raw notes.

---

## Plain-language glossary

| Term | Meaning |
|---|---|
| **Docs-as-code** | Keeping documentation as text files in a Git repository, reviewed and published like software. |
| **MDX** | Markdown that can also contain interactive components (like tabs or cards). Powerful, but it can also run code, which matters for security. |
| **SSG (static site generator)** | A tool that builds plain web pages ahead of time. Cheap and fast to host, but "stateless": it cannot by itself log users in. |
| **Self-hosting** | Running the software on your own servers instead of paying a vendor to host it. |
| **Seat / editor** | A person allowed to edit the docs. Many vendors charge per seat. |
| **AI credits** | A prepaid meter some vendors use to charge for AI features (e.g. 25 credits per assistant answer). |
| **Reader-facing AI ("Ask AI", "Assistant")** | A chatbot on the docs site that answers visitors' questions using the docs. |
| **AI documentation agent** | An AI that *writes or updates* docs (for example, opens a pull request when code changes). |
| **RAG** | "Retrieval-augmented generation": the AI looks things up in your docs before answering. Often (but not necessarily) uses vector search. |
| **`llms.txt`** | A proposed text file at a site's root that gives AI tools a simple index of the site's content. |
| **MCP (Model Context Protocol)** | A standard way for AI tools (Claude Code, Cursor…) to call external services — for example, a "search the docs" tool. |
| **Versioned docs** | Keeping separate documentation for v1, v2, v3 so users on older versions see the right pages. |
| **SSO / SAML / OIDC / JWT** | Ways to let people log in with a company identity so private docs are visible only to the right readers. |
| **OpenAPI** | A machine-readable description of a web API from which reference docs can be generated. |
| **CVE** | A public identifier for a security vulnerability. |
