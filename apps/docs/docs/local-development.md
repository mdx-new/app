---
title: Work on MDX.new
description: Set up the source code on your computer, run it and check your change.
pageType: how-to
---

You need [Node](https://nodejs.org) 24 or newer and [pnpm](https://pnpm.io) 12. No database,
Docker or online account is needed. It is developed on macOS; the Docker image shows that it
installs and runs on Linux. Windows has not been tried.

```bash
pnpm install
pnpm dev
```

`pnpm dev` creates a `.env` file with a random secret (only the first time), builds the
dashboard and starts the server on `http://localhost:3000`. Open the address and setup token
it prints. Sign-in links appear in the same terminal, because your computer has no mail
server.

Your local data is kept in the `data` folder. Delete that folder to start again.

## Work on one part

| To work on | Run |
| --- | --- |
| The look of published pages | `pnpm cli dev --root examples/kestrel`, which reloads as you save |
| This documentation | `pnpm cli dev --root apps/docs` |
| The dashboard | `pnpm dev` in one terminal, then `pnpm build` after a change and restart the server |
| The server | `pnpm dev`, and restart it after a change |

`examples/kestrel` is a made-up company's documentation that uses every feature. Try your
change on it.

## Check your change

```bash
pnpm check                        # types, code style and tests
pnpm format                       # fix code style and import order
pnpm cli check --root apps/docs   # broken links in these pages
```

The tests start a temporary PostgreSQL of their own, so the first `pnpm install` downloads one.
Some tests open the site in real browsers; install them once with
`pnpm exec playwright install chromium firefox webkit`. Without them those tests are skipped.

## Where things are

| Folder | What is in it |
| --- | --- |
| `apps/cli` | The `docs` command |
| `apps/server` | The optional server |
| `apps/studio` | The dashboard |
| `apps/docs` | These pages |
| `packages/engine`, `compiler`, `renderer`, `theme` | Turning files into a website |
| `packages/search`, `client` | Search, and the small script on published pages |
| `packages/mcp`, `agent-core`, `authoring` | Tools for AI agents |
| `architecture` | Why it is built this way |

Two rules are checked by the tests: server modules use each other only through their
`index.ts`, and a new outside package must be added to the list in
`tooling/dependencies.test.ts`.

The contribution rules are in `CONTRIBUTING.md` at the top of the repository.
