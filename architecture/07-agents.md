# 07 · Agent architecture

The research separates three jobs developers feel very differently about ([research/04](../research/04-ai-documentation-agents.md)). The architecture keeps them separate too.

| Job | Sentiment | What we build | Uses a model? | Phase |
|---|---|---|---|---|
| Agents **read** your docs | Strong demand | `.md` pages, `llms.txt`, CLI, MCP, offline bundle | **No** | Alpha, Beta |
| An assistant **answers** readers | Mixed | Ask AI with citations and abstention | Yours | Beta |
| An agent **drafts** docs | Cautious | Proposals a person accepts | Yours | 1.x (detector 1.0) |

Reading support needs no model and no account anywhere, so it ships first.

## 1. One retrieval core

```
              website search   Ask AI   remote MCP   CLI and local MCP   authoring agent
                     └───────────┴──────────┴───────────────┴───────────────┘
                                   list · read · search · grep
                                              │  requires a reading scope
                                      index of one release
```

A **reading scope** is `{ release, version, product, language, audiences }`. Only the access module can create one from a principal. There is no way to call retrieval without it, so there is no second path where a rule can be forgotten.

## 2. Runtime

```
agent-core (no database)                    server modules assistant / agents
┌──────────────────────────────┐            ┌──────────────────────────────────┐
│ ModelPort  → AI SDK provider │            │ load settings and secrets         │
│ Tool registry with limits    │ ◄────────► │ supply tools bound to a scope     │
│ Run loop: step, token and    │            │ persist events, stream them       │
│ time budgets, cancel         │            │ record usage, enforce caps        │
└──────────────────────────────┘            └──────────────────────────────────┘
```

* **Providers:** Anthropic, OpenAI, Google, and any OpenAI-compatible address (which covers Ollama and vLLM).
* **Explicit providers only**, never string model IDs ([02 §12](02-technology-selection.md)).
* Capabilities differ: if a model cannot call tools reliably, the assistant uses a fixed "retrieve, then answer" path, which needs no tool calling.
* Every run has hard limits on steps, tokens and time.

## 3. Reader assistant

```
1 limits        per address and per project; monthly spend cap
2 scope         from the reader's session
3 retrieve      search the current page first if asked, then the version
4 gate          weak or no evidence ─► abstain now, with suggested pages (no model call, no cost)
5 answer        the model first names the sources it will use, or says it cannot answer
6 check         every named source was actually retrieved ─► otherwise abstain
7 stream        text with numbered deep-link citations
8 record        usage and outcome; the question text only if storage is on
```

**An honest limit:** step 6 proves the cited pages exist and were read. It does **not** prove each sentence is supported by them. The interface says answers can be wrong and keeps sources one click away; the evaluation set (§7) measures how often they are.

**Abuse control** (AIR-03): rate limits, concurrency limits, a maximum question length, an optional proof-of-work challenge for anonymous readers (no third-party captcha by default), and a notice at 80% of the monthly cap.

**Privacy** (AIR-06): conversations are not stored unless the operator turns it on, and then with redaction of keys, emails and tokens and a deletion date. The reader is told which model provider receives the question.

## 4. Authoring agent

Matches the agent workspace screen.

**Tools it has:**

| Tool | Effect |
|---|---|
| `read_repo_file`, `search_repo` | Read code and configuration |
| `read_pull_request` | Read a diff and description |
| `search`, `read` (docs) | Through the retrieval core |
| `propose_edit` | Store a proposed change. **Touches no file** |
| `ask_person` | Pause and ask; used when it cannot confirm something |

**Tools it does not have:** no shell, no code execution, no web access, no merge, no publish, no permission changes.

**Lifecycle:**

```
queued ─► running ─► waiting_for_person ─► done
                          │  accept / reject each proposal
                          └► "Apply accepted" ─► commit on a docs branch ─► pull request
```

* The agent works with the **intersection** of its own allowed actions and the requesting person's permissions. It can never reach something its requester cannot.
* **Leak guard:** each proposal records the access labels of what the agent read. If material from a restricted page is proposed for a more public page, the proposal is flagged and needs explicit confirmation. Repository code shown to the agent is treated as internal for the same purpose.
* **Secrets:** proposals are scanned for keys and tokens before they are shown or committed.
* **Provenance:** applied blocks are recorded as agent-drafted ([04 §11](04-content-architecture.md)). Only a person can mark them verified.
* **Publishing:** the publish screen leaves out files with unverified agent blocks, and a CI rule (AUT-05, 1.x) can block them on the production branch however they got there.
* **Branch limits, honestly:** a GitHub App with permission to write files can technically write to any branch. Our code writes only to docs branches, and the setup guide has you **protect the production branch** so GitHub enforces it too.
* **Crash safety:** each step is saved as an event; a restarted job continues from the last completed step. Reading tools can safely repeat; `propose_edit` has a unique key.

**Without any of this:** teams using Claude Code, Cursor or similar get most of the value from the generated `AGENTS.md`, the schemas, `docs check` and the MCP server. That path ships in Alpha and Beta.

## 5. Drift detector (1.0)

Deliberately **not** an AI feature at first. Pages list the code they describe in `sources:`. A CI action compares changed files with those lists and marks pages as possibly stale, with the commit that caused it. Deterministic, free, and easy to trust. Drafting a fix is a separate, optional step.

## 6. Prompt injection

Documentation and repository text can contain instructions aimed at a model. This cannot be fully prevented, so the design limits what a fooled model could do.

| Threat | Limit |
|---|---|
| Text tells the agent to publish or change access | It has no such tool |
| Text tells it to send data somewhere | No network tool; the only outbound call is to your model provider |
| Answer contains a tracking image or link that leaks data | Rendered answers allow no remote images, and only links to retrieved pages and your own domain |
| Hidden instructions in comments or invisible characters | Stripped before retrieval output in safe mode (AGT-12) |
| A fork pull request carries hostile text | Agent tasks never start automatically from forks |
| A poisoned edit slips into docs | A person accepts every hunk |

Our MCP output is labelled as documentation content. What a third-party agent does with it is outside our control, and the docs should say so.

## 7. Evaluation

A question set built from our own docs and from design partners' docs, including questions that **should** be refused. Tracked per release: correct page retrieved, correct answer, correct abstention, citation accuracy, first-token time, tokens used. It also settles the search-ranking question (T5). A user-facing version of this harness is AIR-08 (1.x).

## 8. Measuring whether agents come

Requests for `.md`, `llms.txt` and MCP calls are counted separately from page views (AGT-07, 1.0). Until then, server logs. This is how the product tests its hypothesis H4 instead of assuming it.
