---
title: Make the docs work for coding agents
description: Markdown copies, llms.txt, an MCP server, a command-line tool and an offline bundle.
pageType: how-to
---

A coding agent reads documentation differently from a person. It cannot click a sidebar, it
often has no browser, and it would rather have one page of Markdown than a page of HTML with
navigation around it. Every build therefore writes the same content in several shapes, and a
server answers the same questions over MCP.

Almost none of it needs setting up: the files are written by `docs build` and `docs deploy`,
and a server answers over MCP without any configuration.

## What every build writes

| File | What it is |
| --- | --- |
| `<page>.md` | Every page as plain Markdown, at its own address plus `.md`. The home page is `/index.md` |
| `/llms.txt` | A list of every page with its title, one-line description and Markdown address |
| `/llms-full.txt` | The whole site in one file, each page marked with its source address |
| `/skill.md` | A skill file an agent can load: what the docs are, how to read them, and the page list |
| `/AGENTS.md` | The same instructions in the file name agents look for first |
| `/.well-known/agent-skills/index.json` | An index of the skill, for tools that look there |

`skill.md` and `AGENTS.md` are the same text. Agents disagree about which name to look for, so
both are written. To change the description they carry, set it in `docs.config.json`:

```json title="docs.config.json"
{
  "agents": {
    "skill": { "description": "How to install, configure and run Kestrel." }
  }
}
```

## Over MCP

MCP is the protocol coding agents use to call tools. A site served by MDX.new answers at
`/_mcp` with five tools:

| Tool | Answers |
| --- | --- |
| `list_pages` | Every page, in sidebar order, with its route. The place to start |
| `read_page` | One page as Markdown. Takes a route, a full address, or a route ending in `.md` |
| `search_docs` | The sections that match some words, with their routes |
| `grep_docs` | A regular expression, with the page, line number and line. For exact names and error messages |
| `list_versions` | Which versions exist, to pass as `version` to the other tools |

A static site has no server to answer, so the same tools are served from the folder instead:

```bash
docs mcp                       # serve this folder over stdin and stdout
docs mcp --bundle docs-offline.json
```

Point an MCP client at that command. For example, in Claude Code:

```bash
claude mcp add kestrel -- npx docs mcp --root path/to/docs
```

The **Connect an agent** button on a page shows the address and the same commands, so a reader
can copy them. It appears when the site knows an MCP address: a server site always does, and a
static site does when you set one.

```json title="docs.config.json"
{ "agents": { "mcpUrl": "https://docs.example.com/_mcp" } }
```

A private site answers over MCP only to someone who may read it. A browser sends its cookie;
an MCP client sends a read token instead:

```json
{
  "mcpServers": {
    "kestrel": {
      "url": "https://docs.example.com/_mcp",
      "headers": { "Authorization": "Bearer <read token>" }
    }
  }
}
```

Create a read token on the project's **Tokens** screen. It can only read, and it can be
withdrawn at any time.

An **agent token** works there too, in the same header. Create one under **Agent tokens** on
the same screen, choosing what it may do: with the read scope it reads the project's pages,
including private ones, because the token was made by someone who administers the project.
It is shown once, belongs to one project, and stops working when it is revoked or expires.

## From a terminal

An agent with a shell but no MCP client can ask the same questions. These read the folder
directly, so they work with no network and no server.

| Command | Answers |
| --- | --- |
| `docs search "rollback"` | Pages that match, best first |
| `docs read /guide/install` | One page as Markdown |
| `docs list` | Every page, in sidebar order |
| `docs grep "KESTREL_"` | A regular expression, with line numbers |
| `docs versions` | Which versions exist |
| `docs mcp` | The MCP server, on stdin and stdout |

`--json` gives a machine-readable answer, `--version` picks a version, `--limit` caps the
number of results, and `--bundle` reads a bundle instead of the folder.

## Offline and air-gapped

`docs bundle` writes one folder you can copy to a machine that has never seen the repository:

```bash
docs bundle --root examples/kestrel
```

```
dist/offline/
  site/              the static site; open site/index.html
  docs-offline.json  every page as Markdown, with a search index
  README.txt         what this is and how to use it
```

An agent on that machine runs `docs mcp --bundle docs-offline.json` and gets the same five
tools. A person opens `site/index.html`.

> [!IMPORTANT]
> A bundle holds only pages anyone may read. Private pages are left out, because a bundle is
> meant to be copied and carried, and nothing on the receiving machine can check who is asking.

## Writing, not only reading

Everything above is about reading. An agent can also propose changes, and the rule there is
that it proposes and a person decides. That is a separate page, because it is a separate
decision:

- [Let an agent write the docs](./authoring.md): the authoring tools, the command line, the
  skill file, permissions, the audit log and pull requests.

## What agents never see

Access rules apply to every shape above. A page a reader may not open is missing from the
Markdown copies, `llms.txt`, `llms-full.txt`, `skill.md`, the MCP tools, the command-line
answers and the bundle. On a server, the answer is built from the pages that reader may see, so
a private page cannot appear in a result, a spelling correction or a count.

## Turning it off

| Setting in `docs.config.json` | Default | What it does |
| --- | --- | --- |
| `agents.copyPage` | `true` | The **Copy page** button |
| `agents.openIn` | `true` | The **Open in** menu for Claude, ChatGPT and Cursor |
| `agents.mcpUrl` | none | The address shown by **Connect an agent** |
| `agents.skill` | none | The description carried by `skill.md` and `AGENTS.md` |

The files themselves are always written. They are small, and an agent that finds one of them
can work without being told anything first.
