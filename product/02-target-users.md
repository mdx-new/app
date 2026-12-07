# 02 — Target users

Everything here comes from the switching stories, pricing complaints and requests in [`../research/`](../research/README.md). Where a segment is my inference rather than something users said, it is marked **(inferred)**.

---

## 1. Who we build for first (the beachhead)

**Developer-led companies that publish technical documentation and are being squeezed by their current tool.** In priority order:

| # | Segment | Why they are ready to switch now | What they need from us | Evidence |
|---|---|---|---|---|
| **1** | **Dev-tool and API startups on Mintlify, GitBook or ReadMe (5–200 people)** | Bills that jump with seats, sites and AI credits; basics (analytics, previews, private docs) behind the next tier; editor regressions; AI "gatekeeping". | Same polish, flat price or free self-host, importer, private docs, their own AI key. | r/SaaS "starts at 300 bucks"; ReadMe $36k quote; G2 "AI credit limits can run out"; Agenta advice; switching table in `02-pain-points…` |
| **2** | **Material for MkDocs / MkDocs users** | MkDocs unmaintained since Aug 2024; Material in maintenance mode, **end of life 2027-05-05**; the successor ecosystem is fragmented. | One-command import of `mkdocs.yml`, admonitions, tabs, snippets; fast builds. | mkdocs-material Zensical announcement; r/technicalwriting |
| **3** | **Open-source maintainers** | Free tools lack versioning, a good default look, and Tailwind; they will not pay SaaS prices. | Free forever, great default, single-source versions, Mermaid, OpenAPI, easy deploy to static hosting. | Docusaurus #2961 (163 👍), VitePress #109 / Nextra #20, Starlight #1259 |
| **4** | **Companies that need private or customer-only docs, or must self-host** | Static tools cannot log anyone in; hosted tools gate it by tier; security teams veto vendors. | Password/OIDC/SAML/JWT gating enforced on the server, private MCP, air-gapped mode, a security story. | Nextra #444, Starlight #1348, Context7 #59/#320/#34, ReadMe/Redocly thread |

These four segments overlap heavily: the typical first adopter is a **technical team of 3–30 people that already keeps docs in Git**, owns its own cloud account or is willing to learn one, and is paying (or being quoted) for hosted docs today.

## 2. Who comes second (once Studio and Cloud exist)

| Segment | Why later | What unlocks them |
|---|---|---|
| **Mixed teams** where product managers, support and writers must edit docs **(inferred from GitBook's survival)** | They cannot be served well without the visual editor (opportunity #5). | Studio with clean MDX round-trip, comments, review, roles. |
| **Enterprises** with procurement, SOC 2, SLAs, data residency | Need paper (SOC 2 report, DPA, SLA) and a hosted option. | Cloud Business/Enterprise, security audit. |
| **Technical writers and docs engineers** as an influencer group | They pick tools for companies but need quality tooling. | Linters, tested docs, versioning, i18n. |

## 3. Personas

### P1 — "Priya", DevRel or founding engineer at an API startup *(primary buyer and user)*
* **Job:** ship docs that make a developer productive in 10 minutes; keep them current as the API changes.
* **Today:** on Mintlify Pro or GitBook; irritated that analytics, previews and good AI are metered; edits in the web editor *and* the repo and hits conflicts.
* **Wants:** a fast site, an API reference from OpenAPI, versions, her own OpenAI/Anthropic key for the assistant, MCP so customers' coding agents read the docs, one bill (or none).
* **Fear:** migration time; losing SEO (URLs must redirect); a tool that dies.
* **Won't tolerate:** meters, per-seat costs, regressions in the editor.

### P2 — "Dmitri", docs engineer at a scale-up *(power user, likely champion)*
* **Job:** run docs for several products and versions; keep the build green.
* **Today:** Docusaurus; builds slow and memory hungry; files duplicated per version; a 400-line sidebar file that causes merge conflicts.
* **Wants:** folder-driven navigation, versioning without copies, incremental builds, link/anchor checking, search that works, plugin API that does not break each year.
* **Fear:** the framework treadmill; becoming the "documentation engineer" his company never budgeted.

### P3 — "Hana", technical writer / support lead *(Studio user)*
* **Job:** write and fix docs; she does not use Git.
* **Today:** in GitBook or Notion; frustrated when engineers move docs into Git.
* **Wants:** WYSIWYG editing, comments and review, a media library, preview of her change, no way to break the build.
* **Fear:** the editor eating her content; having to learn pull requests.

### P4 — "Sam", platform/security lead at a mid-size company
* **Job:** approve tools; keep internal and customer docs private.
* **Wants:** SSO, role-based access, audit log, data staying in the company's network, a published threat model, no server-side MDX execution.
* **Fear:** vendor breach; a feature that leaks private pages into search or AI answers.

### P5 — "Ana", open-source maintainer
* **Job:** document a library for free in spare time.
* **Wants:** nice defaults, Mermaid, versions, deploy to GitHub Pages/Cloudflare, small bundle, nothing to pay.
* **Fear:** a project that stops being maintained.

### P6 — The reader: a developer *and* a coding agent
* **Developer reader wants:** instant search, copy buttons, correct version, dark mode, no layout jumps, a link they can share.
* **Agent reader wants:** clean Markdown, stable URLs, structure, version tags, a search tool, no navigation chrome. Agents are an audience to design for, with analytics, not a tracking problem.

## 4. Jobs to be done (what people hire us for)

1. *"Move our docs off [Mintlify/GitBook/MkDocs] without losing links, SEO or content."* → importers, redirects, import report.
2. *"Give customers private docs without a six-figure contract."* → access control in the free core.
3. *"Let our coding-agent users get correct answers from our docs."* → MCP, per-page Markdown, versioned search.
4. *"Keep the docs from rotting."* → link/spec checks, drift detection, freshness, reviewer gates.
5. *"Let non-engineers fix docs safely."* → Studio, suggest-edit, review.
6. *"Make docs we are proud of."* → default design, tokens, slots.
7. *"Stop paying per seat, per site and per AI answer."* → flat pricing, BYO model.

## 5. Buying and switching triggers (when they will move)

From the research: a pricing change or growing past a seat/site limit; needing private/versioned docs or SSO when the next tier is a big jump; an editor regression or publish failure; a framework upgrade that breaks the site; a breach or outage; a team change (non-technical contributors join, or engineers want everything in Git); wanting an AI assistant or MCP without a credit meter.

## 6. Objections we must answer

| Objection | Answer (and the feature behind it) |
|---|---|
| "Will it last? Clones come and go." | Permissive license, plain-files guarantee, LTS policy, public roadmap, funding transparency (OSS strategy). |
| "Migration is a project." | Importers with a report (IMP-02/04/05/06/08); redirects generated. |
| "Our non-technical people need an editor." | Studio (1.0). Until then: GitHub's web editor plus suggest-edit, honestly stated. |
| "Who runs the AI?" | Your key or your local model; or managed on Cloud at published prices. |
| "Is self-hosting a pain?" | Static mode needs no server; Server mode is one container. |
| "Is your performance claim real?" | Public, reproducible benchmark suite (PERF-07). |
| "Is it secure?" | No server-side evaluation of untrusted MDX, isolated origins, public threat model, audit before Cloud GA (SEC-*). |

## 7. Not for us (yet)

* Companies that want a **knowledge base with ticketing and chat** for end customers (Zendesk/Intercom shaped).
* Teams that want to **write docs only in a Notion-style wiki** and never touch Git. Studio narrows this gap but the product stays files-first.
* Organisations that **require a vendor-run SLA before any trial.** Cloud Enterprise comes after 1.0.

## 8. How we will validate this segmentation (the research did no interviews)

The research is secondary (Reddit, Hacker News, GitHub, pricing pages). Before committing to the roadmap, run a small primary study in Phase 0:

1. **15–20 interviews** with people who recently left, or priced out, Mintlify/GitBook/ReadMe/MkDocs (recruit from the Reddit and HN threads cited in the research; disclose affiliation).
2. **A fake-door page** with the three headline promises and a waitlist; measure sign-ups by segment.
3. **A willingness-to-pay question** for the Cloud plans in [08-free-vs-paid.md](08-free-vs-paid.md) (price-sensitivity meter).
4. **Five migration trials** on real Mintlify/MkDocs repos to learn what breaks.

Decision rule: if fewer than half of interviewees in segments 1–2 say flat pricing, private docs and agent-readiness would change their decision, revisit the wedge before building past Preview.
