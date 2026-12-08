<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/wordmark-dark.svg">
  <img src="brand/wordmark.svg" alt="MDX.new" height="40">
</picture>

# MDX.new

Documentation that stays in your repository, builds quickly, and can be run entirely on
your own machine.

MDX.new turns a folder of Markdown and MDX files into a documentation website, and adds the
things a static site cannot do — sign-in for private pages, search, an MCP server for coding
agents, an assistant that answers from your docs, and a feedback board — in one small server
you can also choose not to run.

With a copy of this repository, and [Node](https://nodejs.org) 24+ and
[pnpm](https://pnpm.io) 12 installed:

```bash
pnpm install
pnpm dev
```

That is the whole setup. `pnpm dev` writes a `.env` with a generated secret, builds the
dashboard, and starts the server. It prints a setup token and the address to open.

## Why this exists

Documentation platforms tend to make the same three trades. Your content ends up in their
database. The useful features sit behind a plan. And the tool that reads your docs is a
separate product from the tool that writes them.

MDX.new refuses all three:

| Promise | What it means in practice |
| --- | --- |
| **Plain files** | Your pages are Markdown in your Git repository. Stop using MDX.new and you still have them. |
| **Apache-2.0, no gating** | Every feature is in this repository. There is no paid edition, no licence key, no feature flag that turns on when you pay. |
| **Self-hostable to the last feature** | The same container runs everything. Nothing phones home. There is no telemetry to turn off. |
| **No lock-in** | SQLite or PostgreSQL. Local disk or any S3-compatible bucket. Any OpenAI-compatible model, or none. |
| **Agent-native** | An MCP server, a command line and a skill file, so coding agents can read your docs and propose changes to them. |

## What is in the box

| | |
| --- | --- |
| **Content** | Markdown and MDX, front matter, admonitions, tabs, code blocks with highlighting, Mermaid diagrams, images with light and dark variants, heading anchors, versioned pages, audience-gated pages |
| **Site** | Static HTML with no framework runtime, a full light and dark theme from one brand colour, margin notes, API reference pages, your own CSS and JavaScript, replaceable layout parts, `llms.txt`, Markdown copies of every page, sitemaps |
| **Editing** | Fix a page in the browser, as text or block by block in a visual mode, beside a live preview; every save is a change someone reviews, then a pull request |
| **Search** | A static BM25 index built with the site, with typo tolerance, no service to run |
| **Server** | Sign-in (email link, OIDC, GitHub), a password for reader-only access, organizations and roles, private pages, deploy tokens, GitHub App builds, previews, rollbacks |
| **Agents** | MCP server over stdio and HTTP, a command line, an authoring skill, change proposals with an audit log, a built-in documentation agent |
| **Assistant** | Answers from your docs with citations, abstains when the docs do not say, bring your own model |
| **Community** | A feedback board with votes, a public roadmap, a changelog, duplicate detection and GitHub issue sync |

## Three ways to run it

**Static.** No server at all. Build the site and upload a folder.

```bash
pnpm cli build --root examples/kestrel
# dist/site/ is a complete website
```

**One container.** Everything, including sign-in and the dashboard.

```bash
cp .env.example .env          # then set APP_SECRET
docker compose up -d
docker compose logs docs      # shows the setup token
```

**From source.** For working on MDX.new itself.

```bash
pnpm install
pnpm dev
```

The [self-hosting guide](apps/docs/docs/self-hosting.md) covers HTTPS, PostgreSQL, S3
storage, backups and upgrades. The [settings reference](apps/docs/docs/configuration.md)
lists every setting. There is no published npm package or container image yet.

## Documentation

The documentation is built with MDX.new and lives in [`apps/docs/docs`](apps/docs/docs).

| Page | |
| --- | --- |
| [Getting started](apps/docs/docs/index.md) | What the product does |
| [Margin notes and API examples](apps/docs/docs/write-pages.md) | What pages can do for readers |
| [Edit in the dashboard](apps/docs/docs/edit-in-the-dashboard.md) | Change a page in the browser and send it for review |
| [Authoring](apps/docs/docs/authoring.md) | Let an agent write the docs, and keep a person in charge |
| [Agents](apps/docs/docs/agents.md) | MCP, `llms.txt`, the command line, offline bundles |
| [Assistant](apps/docs/docs/assistant.md) | Turn on the Ask box and keep private pages private |
| [Customize](apps/docs/docs/customize.md) | Themes, colours, fonts, a look per section, your own CSS |
| [Import a site](apps/docs/docs/import-a-site.md) | Move over from MkDocs, Mintlify, GitBook, Docusaurus or Nextra |
| [Write a plugin](apps/docs/docs/plugins.md) | Change pages or add files during the build |
| [Connect a repository](apps/docs/docs/connect-a-repository.md) | Build on every push |
| [Feedback](apps/docs/docs/feedback.md) | A suggestion box, a roadmap and a changelog |
| [Self-hosting](apps/docs/docs/self-hosting.md) | Docker, PostgreSQL, S3, backups |
| [Portability](apps/docs/docs/portability.md) | What the folder holds and how to leave with it |
| [Versions and stability](apps/docs/docs/versions.md) | What 0.x means and what to check before upgrading |
| [Settings](apps/docs/docs/configuration.md) | Server settings and site options |
| [Local development](apps/docs/docs/local-development.md) | Work on MDX.new itself |

## Project layout

```
apps/
  cli/        the `docs` command: build, check, deploy, mcp, bundle
  server/     the optional server: auth, projects, builds, agents, feedback
  studio/     the dashboard (React)
  docs/       this documentation, built with MDX.new
packages/
  engine/     the build: reads a folder, writes a site
  compiler/   Markdown and MDX to HTML, in data mode
  renderer/   pages, components, icons, syntax highlighting
  search/     the static BM25 index
  theme/      design tokens, presets, fonts
  content-model/  schemas for config, front matter and pages
  authoring/  change proposals over a folder or in memory
  mcp/        MCP tools over a docs source
  agent-core/ the model port and the tool-calling loop
  git/        GitHub App, commits, pull requests
  access-policy/  who may read which page
  importers/  moving in from other tools (MkDocs, Mintlify, GitBook, Docusaurus, Nextra)
  openapi/    API reference pages from an OpenAPI file
  api-contract/   types shared by the server and the dashboard
  client/     the browser-side search and theme code
tooling/      development scripts and the architecture tests
brand/        logo files and how to use them
examples/     a sample documentation site for a made-up company
deploy/       the container image, PostgreSQL override and proxy examples
```

The server is a **modular monolith**: one process, one database, and modules that may only
reach each other through their `index.ts`. `tooling/boundaries.test.ts` enforces that, so the
architecture cannot quietly erode.

## Status

Early. The MVP is built and tested (type checks, lint and more than 800 tests, with real
browser checks), and the build is faster than the tools it replaces on the same synthetic
site (see `tooling/compare/RESULTS.md`). It has **not** been run in production, and there are no releases yet.
[`PROJECT-STATUS.md`](PROJECT-STATUS.md) is the honest record: what works, what was checked,
and what is deliberately missing. What comes next is in [`ROADMAP.md`](ROADMAP.md).

## Contributing

Contributions are welcome, including bug reports, documentation fixes and disagreement about
the design. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md).

- [Code of conduct](CODE_OF_CONDUCT.md): the short version is be decent.
- [Security policy](SECURITY.md): please do not open a public issue for a vulnerability.
- [Governance](GOVERNANCE.md): how decisions get made, and who decides.
- [Roadmap](ROADMAP.md): what is planned and why.

## License

[Apache-2.0](LICENSE). It includes an express patent grant, which is the main reason to
prefer it over MIT for a project like this.

The licence covers the code, not the name: forking is welcome and needs no permission, but
give your fork its own name. Third-party material is credited in [`NOTICE`](NOTICE).
