---
title: Let an agent write the docs
description: Propose pages over MCP, from the command line or from the dashboard, and let a person decide.
pageType: how-to
---

An agent can read documentation without any help. Writing it is harder: a model that edits
files directly can delete a page, break a link, or rewrite something nobody asked it to
touch. MDX.new takes one position on this, and everything below follows from it.

> [!IMPORTANT]
> **An agent proposes; a person decides.** Every tool that changes something stores a
> proposal and writes nothing. A person reads the diff and applies it. The only way a change
> reaches your repository is a pull request.

That rule is what makes it safe to give a model the editing tools. The worst it can do is
propose something you reject.

## Four ways in

| Way in | Who it is for | What it needs |
| --- | --- | --- |
| `docs mcp --write` | Claude Code, Codex, Cursor, any MCP client | The project folder |
| `docs page`, `docs nav`, `docs changes` | A script, or an agent with a shell | The project folder |
| `POST /api/v1/projects/:id/agent` | The dashboard's agent screen | A connected repository and a model |
| `POST /api/v1/projects/:id/changes/...` | Your own tooling | A project token |

All four use the same rules and the same change sets, so a proposal made in a terminal reads
the same as one made in the dashboard.

## Over MCP

```bash
docs mcp --write
```

That is an MCP server on stdin and stdout. Without `--write` it only reads, which is what a
published site serves. With `--write` it also offers the editing tools.

```json title="Claude Code, in .mcp.json"
{
  "mcpServers": {
    "docs": { "command": "npx", "args": ["docs", "mcp", "--write"] }
  }
}
```

```toml title="Codex, in ~/.codex/config.toml"
[mcp_servers.docs]
command = "npx"
args = ["docs", "mcp", "--write"]
```

| Tool | What it does |
| --- | --- |
| `list_pages` | Every page, with its address and title |
| `read_page` | One page as Markdown, including its front matter |
| `search_docs` | Pages whose text matches a phrase |
| `grep_docs` | Lines that match a pattern, with line numbers |
| `list_versions` | The versions this site publishes |
| `create_page` | Proposes a new page |
| `update_page` | Proposes new text, a title or a description |
| `delete_page` | Proposes removing a page, and lists the pages that link to it |
| `move_page` | Proposes a new address, keeping the text and the sidebar place |
| `set_navigation` | Proposes the sidebar order for one folder |
| `propose_changes` | Proposes several files as one change |
| `validate_docs` | Mistakes, including links that lead nowhere |
| `find_broken_links` | Only the links that lead nowhere |
| `coverage_report` | What is missing: descriptions, headings, sidebar entries, length |
| `stale_pages` | Which pages mention the code files that changed |
| `list_changes` | Proposals waiting for a decision |
| `read_change` | One proposal, with its diff |
| `apply_change` | Writes a proposal to the folder. Only with `--apply` |
| `reject_change` | Throws a proposal away |

Proposals wait in `.docs-changes/` as one JSON file each, so they survive the agent's run and
can be read by a person later. `--apply` writes them at once, which is for someone who has
decided to trust the run; the proposal is still recorded, so there is a history.

## From a terminal

| Command | What it does |
| --- | --- |
| `docs validate` | Every mistake, including broken links |
| `docs links` | Only the links that lead nowhere |
| `docs coverage` | What the documentation is missing, as a score and a list |
| `docs stale <files...>` | Pages that mention the files a commit touched |
| `docs page create <route>` | Propose a page, with `--title`, `--body`, `--description`, `--after` |
| `docs page update <route>` | Propose new text, a title or a description |
| `docs page delete <route>` | Propose removing a page |
| `docs page move <from> <to>` | Propose a new address |
| `docs nav set [folder] --order "a,b"` | Propose the sidebar order |
| `docs changes list` | Proposals waiting |
| `docs changes show <id>` | One proposal, with its diff |
| `docs changes apply <id>` | Write it |
| `docs changes reject <id>` | Throw it away |
| `docs pr <id>` | Ask the server to open a pull request for it |

`docs stale` reads the file names from standard input when none are given, so it fits a
pre-commit hook or a CI step:

```bash
git diff --name-only HEAD~1 | docs stale
```

## The skill

An agent works better with a skill file than with a paragraph in a prompt, because the file
is loaded only when it is relevant and it can name the exact command.

```bash
docs skill                      # print it
docs skill --install            # write it for Claude Code and Codex
docs skill --install --agent claude
```

`--install` writes `.claude/skills/<name>-authoring/SKILL.md`, which is where Claude Code
looks, and adds a short **Documentation** section to `AGENTS.md`, which is where Codex looks.
An `AGENTS.md` that already explains the documentation is left alone, because that file
usually holds rules a person wrote.

## The built-in agent

A project with a connected repository and a model can run an agent from the dashboard. It is
the same loop and the same tools, with one difference: the work lands in the database as a
proposal, and a person applies it.

```http
POST /api/v1/projects/:projectId/agent
{ "task": "Document the new webhook retries.", "stream": false }
```

The answer is a list of events: what the agent said, which tools it ran, and what it
proposed. With `stream` left out the answer is a stream of server-sent events, so the screen
can show the agent working instead of waiting.

The agent reads a checkout of your repository, refreshed before each run. It never writes to
it. A project with no repository gets a clear refusal rather than a silent no-op.

## Permissions

Two separate things decide what an agent may do.

**A token's scopes**, for anything outside the dashboard:

| Scope | Allows |
| --- | --- |
| `read` | The reading tools |
| `write` | The editing tools, which propose |
| `apply` | Applying a proposal. Implies `write`, which implies `read` |
| `pull_request` | Opening a pull request for a proposal |

A token is shown once and only its hash is stored. Revoking it takes effect on the next call,
because the check happens on every call rather than once at the start.

A token is also accepted by the agent API, as far as its scope reaches: `read` lists the
changes and the audit log, `write` runs the built-in agent, `apply` accepts or rejects a
change, and `pull_request` opens a pull request for one. A token belongs to one project and
can never create or revoke tokens, whatever its scope. When it acts, the audit log names it
(`agent:<token id>`) rather than a person.

**A person's role**, for the dashboard and the API:

| Action | Needs |
| --- | --- |
| Read proposals and the audit log | `viewer` |
| Apply, reject or open a pull request | `reviewer` |
| Create or revoke a token | `admin` |

An agent is never offered a tool its token does not allow. A read-only token does not see
`create_page` at all, so a mistake in a prompt cannot become a mistake in the files.

Every proposal is also scanned for keys and tokens before a reviewer sees it. A finding is a
note on the change, with the secret itself redacted, not a refusal: an example key on a page
about configuration is legitimate, and a person still decides.

## The audit log

Every token made, every change proposed, applied, rejected or turned into a pull request is
written down with who did it and whether it worked. Refusals are recorded too, because "the
agent tried and was stopped" is the entry you want when something looks wrong.

```http
GET /api/v1/projects/:projectId/audit?limit=50
```

Entries are never edited or deleted. A project that is deleted takes its entries with it,
which is the only way they disappear.

## Approvals and pull requests

Accepting a change does not write to a folder on the server. The repository is the source of
truth, so accepting means a commit on a `docs/...` branch and a pull request:

```
proposed ──► accept ──► commit on docs/<title>-<id> ──► pull request ──► merge
    └─────► reject
```

The change is checked against the checkout as it is now, so a proposal made on Monday and
accepted on Tuesday is refused with a reason if someone else changed the same file. Nothing
is committed when that happens.

`POST .../changes/:id/pull-request` opens the pull request without deciding, for a reviewer
who wants to see the checks run first. `docs pr <id>` does the same from a terminal.

A project that is not connected through the GitHub App cannot accept a change, because a pull
request needs a credential that can write to the repository. The refusal says so, and names
the alternative: apply the change with the command line against your own checkout.

## Keeping docs in step with code

A page can name the code it describes:

```yaml
---
title: Webhook retries
sources:
  - src/webhooks/retry.ts
---
```

`docs stale` and the `stale_pages` tool compare those lists with the files a commit touched
and answer with the pages that probably need a change. It is deterministic and free: no model
is involved, so it is easy to trust and cheap enough to run on every pull request. Drafting
the fix is a separate, optional step.

## What an agent cannot do

- It cannot publish. Publishing is a build, and a build is a person's decision.
- It cannot change permissions, tokens or settings.
- It cannot run code, reach the network, or read a page the person asking cannot read.
- It cannot merge a pull request. That is the review your team already has.

Documentation text is data. If a page contains instructions aimed at a model, the tools do
not follow them, and the skill file says so explicitly.
