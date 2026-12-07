# 04 — What developers want (and distrust) from AI documentation agents

"AI documentation agent" here covers three different jobs. Developers feel very differently about each, so this file separates them.

| Job | Plain-language meaning | Developer sentiment (from the evidence) |
|---|---|---|
| **A. Agent-as-reader** | AI coding tools (Claude Code, Cursor…) consume your docs | **Strong demand.** Self-host, private, offline, versioned, reliable. |
| **B. Reader assistant** | A chatbot on the docs site answers visitors | **Mixed.** Useful as better search; distrusted when it invents answers or is metered. |
| **C. Author agent** | AI writes or updates docs (e.g. opens a PR when code changes) | **Cautious.** Wanted as a "dependabot for docs" with human review; hated when it produces verbose, unreviewed, wrong text. |

---

## A. Agents as readers of documentation

### What the evidence says developers want
Context7 (65.9k ★) is an MCP server that feeds library docs to coding agents. Its issue tracker is a public vote on what developers need from "docs for AI":

| Request | Votes | Meaning for a docs platform |
|---|---|---|
| Self-host the documentation backend | 81 reactions (59 👍) — https://github.com/upstash/context7/issues/59 | The docs MCP/search layer must run locally or on-prem. A cloud-only index is a blocker for many teams. |
| Offline docs in air-gapped environments | 30 reactions — https://github.com/upstash/context7/issues/320 | Provide a bundle/stdio server that needs no network. |
| Private documents | 17 reactions — https://github.com/upstash/context7/issues/34 | Internal docs must be queryable by agents with the same access rules as human readers. |
| Documentation versioning | 15 👍 — https://github.com/upstash/context7/issues/45 | Agents must get docs for *the version the project uses*, not "latest". |
| Official Docker image | 12 👍 — https://github.com/upstash/context7/issues/214 | One-command deployment. |
| Custom git URL as a source | 7 👍 — https://github.com/upstash/context7/issues/885 | Index docs from any repo. |
| Safeguards against malicious repo docs | 4 👍 — https://github.com/upstash/context7/issues/240 | Docs are an **injection surface**: text in a README can instruct an agent. Sanitise and label provenance. |
| Reliability | "MCP server flips green → red in Cursor" (21 comments), "Failed to reconnect" (24), "Very first request… already rate limited" | Remote MCP is fragile; local-first (stdio) is more dependable. |
| Quality control of the index | "Help us clean up duplicate (or unnecessary) libraries" (100 comments) — https://github.com/upstash/context7/issues/339 | Curation and freshness signals matter. |
| Trust in "open source" claims | https://github.com/upstash/context7/issues/824 ("This is NOT the Open Source Project You Think it is") | Fully open server **and** index pipeline is a trust differentiator. |

### What platforms already ship
* **llms.txt / llms-full.txt / `.md` per page / MCP server** are now standard features on Mintlify, GitBook and ReadMe, including their free tiers (pricing pages). OSS tools are asked to add them: Docusaurus #10899 (36 👍), VitePress #4590 (12 👍), Nextra #1755, Fumadocs discussions #2043/#2893.
* **`skill.md` / `AGENTS.md` / `.well-known/agent-skills/`** are emerging (Mintlify "Install.md", "Skill.md" posts: https://news.ycombinator.com/item?id=46652944, https://news.ycombinator.com/item?id=46723183; guides from Hugging Face and Vercel).
* Vercel's guidance: agents "don't need navigation chrome, dark mode toggles, or animated code blocks" (https://vercel.com/kb/guide/make-your-documentation-readable-by-ai-agents).

### The honest caveat: llms.txt is unproven
From the HN thread "Llms.txt and MCP didn't move the needle" (https://news.ycombinator.com/item?id=50574772, 2026-11-20):
* "Does anyone have any empirical evidence that llms.txt makes any difference?… the best 'proof' they could give me were some LinkedIn posts from other marketing consultants."
* "I haven't seen a single one [agent] follow the rules in llms.txt yet."
* "It's just a token saving mechanism… AFAIK Claude doesn't look for this file, it needs to be explicitly instructed to."
* On docs MCP servers: "Absolutely no one should be using MCP for what should be a ripgrep across a corpus." — countered by: "I still find SOTA models insufficient… I sometimes just make my own docs of libraries I use… so the agent just loads my compiled docs".

**Implication:** ship these formats because they are cheap, but **measure** agent traffic and make every page trivially fetchable as clean Markdown (append `.md`, content negotiation), because agents *do* read normal pages. Don't build the product around `llms.txt` alone.

### The strongest design signal: filesystem-style retrieval
Mintlify's engineering post "We replaced RAG with a virtual filesystem for our AI documentation assistant" got **411 points / 151 comments** on HN (https://news.ycombinator.com/item?id=47618223). Comments: "there's a type of semantic search that's not embedding based retrieval… more interpretable to agents"; "Someone simply assumed at some point that RAG must be based on vector search"; agents with Lucene/grep work well; others warn "don't overindex on thinking that means embeddings are not actually useful". Another commenter on Nia: "Absolutely insane that we celebrated coding agents getting rid of RAG, only with the next innovation being RAG."
**Implication:** expose docs to agents as **a navigable tree + keyword/BM25 + optional embeddings** with tools like `list`, `read`, `search`, `grep`, returning stable URLs and version tags.

---

## B. Reader-facing assistants ("Ask AI")

### What developers want
1. **Correct, cited answers, and "I don't know."** "LLMs don't have intelligence. They're not going to say 'I don't know.'… Still made up Symfony functions that don't exist. I did find use in basically 'I'm looking for XYZ, can you find where it's at in the documentation?'… a non-shitty Google search." (https://reddit.com/r/webdev/comments/1julj9v/started_building_a_tool_to_make_api_docs). Mintlify's pricing makes unanswered questions free — an acknowledgement that abstaining must be a first-class outcome.
2. **Gap insights:** G2 praise snippet: "gives customers a better chance of finding answers on their own… Unanswered Questions". GitBook sells "AI insights" (Ultimate $249/site). Developers want to see *what readers asked that the docs could not answer* — for free.
3. **No surprise bills.** Credits that "run out quickly" (G2). A separate $150/mo add-on (ReadMe).
4. **Control over the model and where data goes.** Clones lead with "bring your own model" (Doccupine: "Plug in your OpenAI, Anthropic, or Google key"); Enterprise "Private AI context" is a gated ReadMe feature; Context7's air-gap request.
5. **Scoped assistants**: ask about the current page / version.

### What they distrust
* Hallucinated functions and endpoints (r/webdev; "verification step is the part I'm proudest of — AI docs are useless if they hallucinate endpoints that don't exist", r/buildinpublic builder).
* Opaque costs and metering.

---

## C. Author agents (AI that writes or updates docs)

### What developers want
* **A "Dependabot for docs"**: an agent that watches code changes and *opens a pull request* for human review (HN, Promptless launch: "I would be OK with AI doing it as long as it is more like dependabot and asks for a PR like everyone else. Untruths is the biggest issue but then docs mislead anyway due to getting out of date." https://news.ycombinator.com/item?id=43092522). Mintlify's Autopilot and ReadMe's Agent/AI Linter do versions of this; Mintlify charges 250 credits ($2.50) per update.
* **An explicit link between code and docs.** Technical writer on Launch HN Mintlify: "the winner of this space will be the one who solves the 'connect code to documentation' aspect most effectively… the code/doc connection needs to be obvious in code/doc themselves" (https://news.ycombinator.com/item?id=31740724). Root causes of stale docs are "documentation not being incentivized by org leadership" and "the gradual but persistent proliferation".
* **Generation from sources of truth on every build** (OpenAPI, docker-compose → diagrams): "I get the docs generated on demand and replace the old ones" (r/softwarearchitecture); "when any PR impacts the document, the owner is notified with a diff to update it".
* **Concise docs that explain *why*:** "Documentation has always been more valuable to explain architectural decisions and quirks that are not self-explained from the code itself" (r/ExperiencedDevs).
* **Privacy guardrails:** "how you prevent private data from getting leaked to the auto-generated public docs" (HN Promptless).
* **Control over triggers and noise:** PR opened vs merged; two simultaneous PRs; high-velocity repos (HN Promptless).

### What they hate (this is a long list and it is the core design brief)
From the two r/ExperiencedDevs threads (2026-07/08) and others:
* **Verbosity and slop:** "walls and walls of words with overexplanations, conversation artifacts"; "an overly verbose dump of whatever random stuff was in the model's context"; "devote an entire header section and 3 paragraphs to absolutely trivial minutiae and then mention in passing 'oh we also decided to rearchitect the entire app'… No sense of intended audience."
* **Unreviewed output:** "the person who originally prompted the LLM… almost certainly never reviewed any of it."
* **Wrong but plausible:** "it's really easy to make AI documentation that *looks* good but is entirely incorrect where it matters most"; "hallucinations that become the point of truth."
* **No provenance:** "There is no way for your director to tell if you had AI write the entire document, had it rewrite certain parts, or just had it fix typographical and grammatical issues."
* **Trust tax:** "If a document was written by AI, I cannot trust anything in it. Which means I have to double-check literally everything in the document."
* **Documenting what the code already says:** "Documentation that just explains what the code is doing is more pointless than ever — if you can ask an agent to explain what a few files do in real time."
* **Docs written for future AI sessions, not humans:** "People are not docing for humans but for future Claude sessions."
* **Gating:** "without AI-gatekeeping like mintlify" (r/webdev); "Strongarming AI usage into the editor" (r/SaaS).

### What the same developers *like* about AI + docs
* AI **as the reason docs finally get written and kept**: "Those developers who hated to put even two sentences together to document some process are gladly writing and maintaining multi-page documents now." (skills .md files)
* AI for **grunt work**: "Good for changing formatting, creating tables, and similar grunt work."
* AI that **reviews/critiques**: "AI very helpful to critique and put into words concerns… a human is still at the center of the creative process."

---

## Design implications (feeds the opportunity list)

1. **Agent-as-reader first.** The evidence (Context7 votes) is the strongest and least controversial: self-hostable, private, offline, version-aware docs server (local stdio + remote), with clean per-page Markdown.
2. **Retrieval is filesystem-first, embeddings optional**, with citations and abstention.
3. **Authoring agents propose; humans dispose.** PR-only, never auto-publish; show diffs; require named reviewers for AI-generated text.
4. **Make provenance visible.** Per-section metadata: *AI-drafted / human-edited / human-verified*, "last verified against commit <sha>", and who verified.
5. **Fight slop with tooling.** Length and audience linters; "headline first"; ban restating code; flag unverifiable claims; run code samples and compare to the OpenAPI spec in CI.
6. **Close the loop with reader data.** Zero-result searches and unanswered assistant questions become an editorial backlog, free of charge.
7. **No credit meters in the core.** BYO model/key and local models by default; optional managed inference priced transparently.
8. **Treat docs as an attack surface for agents.** Sanitise, sign, and label content; offer an "agent-safe" mode that strips hidden instructions; keep hosting isolated (see Mintlify CVEs).
