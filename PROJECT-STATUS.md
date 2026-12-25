# Project status

**Last updated:** 2026-12-10. This file is the record of what is built, what was checked and what is not done.
The project became a Git repository on 2026-12-06; work before that day is recorded only here.

## Milestones

| # | Milestone | State |
|---|---|---|
| 1 | Monorepo and infrastructure | **Done** |
| 2 | Authentication and organizations | **Done** |
| 3 | Projects and documentation management | **Done** |
| 4 | Markdown/MDX content engine | **Done** |
| 5 | Documentation website renderer | **Done** |
| 6 | Dashboard and design system | **Done** |
| 7 | GitHub integration | **Done** (never tried against the real GitHub) |
| 8 | Search | **Done** |
| 9 | Customization and themes | **Done** |
| 10 | MCP server and agent tools | **Done** |
| 11 | Agent-native documentation capabilities | **Done** (Claude Code connects; a full Claude Code turn was blocked by the account's usage limit) |
| 12 | Community feedback, roadmap and changelog | **Done** |
| 13 | Open-source readiness | **Done**, apart from three things only the owner can supply (below) |
| 14 | Marginalia design, dashboard editor and change review | **Done** (checked in Chrome only; look replaced in 16) |
| 15 | Ready for GitHub | **Done**, and the checks now run on GitHub: every job passes on Ubuntu and macOS with Node 24 and 26, the container builds and answers `/readyz`, and publishing this documentation waits for Pages to be switched on |
| 16 | The new brand | **Done** (checked in Chrome only) |

## How to run the checks

```bash
pnpm install
pnpm check            # type check, lint and tests
pnpm build            # the dashboard, into apps/studio/dist
pnpm benchmark 10000  # build time, memory and JavaScript size for a made-up site
```

## Try it

```bash
pnpm cli dev --root examples/kestrel      # preview the sample site while editing
pnpm cli build --root examples/kestrel    # static site in dist/site, server bundle in dist/bundle
```

What an agent sees, without a server:

```bash
pnpm cli search "retries" --root examples/kestrel
pnpm cli read /webhooks/retries --root examples/kestrel
pnpm cli mcp --root examples/kestrel      # the MCP server, on stdin and stdout
pnpm cli bundle --root examples/kestrel   # dist/offline: site, Markdown, search index
```

Running the server needs the dashboard built once (`pnpm build`), `APP_SECRET` (32+ characters),
`DOCS_URL`, `ADMIN_URL` and, to try sign-in without a mail server, `MAIL_TO_LOG=true`; then
`pnpm cli serve`. The server log prints a setup token and the address to open
(`<ADMIN_URL>/_studio/setup`).

## Check results by milestone

### Milestone 1 (2026-12-06)

* `pnpm typecheck`: passes. `pnpm lint`: passes.
* `pnpm test`: 21 tests pass. The database tests ran on SQLite **and** a real PostgreSQL (downloaded by the `embedded-postgres` dev dependency).
* Server started by hand; `/healthz` and `/readyz` answered 200.
* Not run: the Docker image (it needs the dashboard from milestone 6) and the CI workflow (no Git host).

### Milestone 2 (2026-12-06)

* `pnpm typecheck` and `pnpm lint` pass. `pnpm test`: 40 tests pass.
* Built: first-run setup token, magic-link and OIDC/GitHub sign-in (Better Auth), organizations, five roles, invitations that become memberships after sign-in, API token storage, route policies with a generated OpenAPI document, cross-site request protection.
* Not yet exercised: OIDC and GitHub sign-in against a real provider (no client credentials here). The dashboard screens for these come in milestone 6.

### Milestone 3 (2026-12-06)

* `pnpm typecheck` and `pnpm lint` pass. `pnpm test`: 55 tests pass.
* Built: projects and custom domains, audience grants and site password, deploy and read tokens, uploading a build (only missing files are sent, each checked against its fingerprint), releases, preview environments, rollback with a warning before private pages become public, clean-up of old releases.
* The uploads are tested with hand-made builds. A real build from the content engine reaches the server in milestone 5.

### Milestone 4 (2026-12-06)

* `pnpm typecheck` and `pnpm lint` pass. `pnpm test`: 103 tests pass.
* Built: Markdown/MDX parsing in data mode (nothing in a page is ever run), front matter checks with line numbers and "did you mean", the component list, folder navigation, versions with overlays, audiences with per-audience copies, link/anchor/file checking, redirects, Git "last updated", Markdown copies of pages, API reference pages from OpenAPI 3.0/3.1.

### Milestone 5 (2026-12-06)

* `pnpm check`: type check and lint pass; **157 tests pass** (13 files).
* Built: the page renderer and theme, the browser script (3.4 KB gzipped), the `docs` command (`init`, `dev`, `check`, `build`, `preview`, `deploy`, `serve`, `new`, `eject`, `version pin`), and server delivery of published sites with access control.
* **Browser, headless Chrome on macOS:** 10 pages × 320/390/1440/2560 px × light and dark (80 visits) with no console errors, failed requests or sideways scrolling; 22 interaction checks (tabs, copy, theme, version switcher, phone menu, contents list, tooltip, accordion, no-JavaScript reading, live reload in about 200 ms); image zoom and light/dark pictures; and against the real server: sign-in page, site password, per-audience blocks and not-found pages at 1440 and 390 px.
* **Access leak test** (`apps/server/test/delivery.test.ts`): a project with made-up words on a private page, in a private block and in a private image is published with `docs deploy`; anonymous readers, forged tokens and cookies never receive any of them, at any address, and the static site holds none.
* **Benchmark** on an Apple M5 laptop (one run each): 10,000 pages build in 8 s with 379 MB peak memory; changing one page takes 2.7 s at 10,000 pages and 0.23 s at 1,000. The product target for a one-page rebuild (under 300 ms) is **not met at 10,000 pages**, because every page's frame is written again.
* Bugs found by these checks and fixed: build time grew with the square of the page count; the phone menu covered its own close button; `docs new` refused valid paths on macOS; cached pages survived changes to the tool; the API reference repeated one-sentence descriptions; an incorrect rule in the boundary test.
* Changed to match the architecture: restricted blocks are written `<Audience only="staff">`; sign-in addresses moved from `/auth/*` to `/_auth/*` so a docs folder named `auth` cannot collide.
* In server builds the **Ask** and **Connect an agent** buttons appear before their back ends exist; both arrive in milestone 10.
* Not tested: Safari, Firefox, real phones, screen readers; magic links through a real mail server; "Open in Claude / ChatGPT / Cursor" against the live services; analytics scripts against real accounts; the GitHub and GitLab CI files (the command-line tool is not published to a registry).

### Milestone 6 (2026-12-06)

* `pnpm check`: type check and lint pass; **165 tests pass** (14 files). `pnpm build` produces the dashboard (122 KB of JavaScript, gzipped).
* Built: the dashboard (`apps/studio`, React, served by the server under `/_studio/`) with first-run setup, sign-in, organizations, projects, overview, pages, releases with publish and restore, reader access and site password, tokens, project settings, members and invitations. Response shapes are shared with the server in `packages/api-contract`.
* **Only screens with a working back end exist.** The editor, navigation editor, agent workspace, theme customizer and analytics from `design/screens/` are not in the dashboard. (A text editor and a change review screen came later, in milestone 14.)
* **Browser, headless Chrome on macOS, against the real server:** 20 scripted checks from first-run setup to deleting a project, including publishing with `docs deploy`, the warning before a restore makes private pages visible, a viewer's read-only screens, sign-out, the phone menu and keyboard use; every screen at 320/390/768/1440/2560 px in light and dark with no sideways scrolling and no security-policy violations. The scripts are throwaway files and are **not** part of `pnpm check`.
* Bugs found by these checks and fixed: the overview did not notice a publish made in a terminal; tables scrolled the whole page sideways on phones and hid their buttons; unknown addresses lost the navigation; the commit name "local" was shown as if it were real.
* Not tested: Safari, Firefox, real phones, screen readers, sign-in with a real provider.

### Milestone 7 (2026-12-06)

* `pnpm check`: type check and lint pass; **184 tests pass, 1 skipped** (a PostgreSQL-only test has no SQLite twin; 16 files). `pnpm build`: 125 KB of dashboard JavaScript, gzipped.
* Built: connecting a project to a GitHub repository (through a GitHub App) or any `https` Git repository; server builds in a separate process; publishing on push; pull-request previews that members can open and that disappear when the pull request closes; commit statuses; a **Repository** screen with build history and logs. Setup guide: `apps/docs/docs/connect-a-repository.md`.
* Safety, covered by tests: repository code, hooks, symbolic links and remote downloads are never used in a server build; webhooks are refused without a valid signature and repeats are ignored; fork pull requests are ignored; access tokens are stored encrypted and never returned; only the organization made at setup can use the GitHub App; a failed build leaves the live site unchanged.
* **Browser, headless Chrome on macOS, against the real server, a real Git repository on disk and a stand-in GitHub:** 11 scripted checks (wrong address and branch, connect, build log, a failed build, push, pull-request preview, phone width, dark mode, disconnect) with no console errors beyond the two refused inputs.
* Bugs found by these checks and fixed: one typo in `docs.config.json` produced a list of other errors that were not real; on a busy machine code blocks were sometimes left uncoloured (the highlighter's half-second limit); a PostgreSQL server dropping an idle connection would have stopped the whole server.
* The suite was also run four times in parallel to shake out timing problems; the one remaining timing weakness was in a test (the file watcher), not in the product.
* **Not tested:** the real GitHub (no App or account was created), GitHub Enterprise, a real private repository over `https` with a token, other Git hosts.
* Not built: webhooks for hosts other than GitHub (use **Build now**), previews for fork pull requests, repository code in server builds.

### Milestone 8 (2026-12-06)

* `pnpm check`: type check and lint pass; **195 tests pass, 1 skipped** (17 files).
* Built: our own search (`packages/search`): sections under each heading, ranking by title, heading, text and code, matching words as they are typed, forgiving one or two typing mistakes; a ⌘K / `/` dialog with arrow keys, recent pages, version and tag filters; searching in the browser for static sites and on the server (`/_search`) for server sites. Pages with `search: false` or `hidden: true` are left out.
* **Access:** the index is split by version and by who may read. The static site holds only the public part; the server opens only the parts a reader may see, so private words cannot appear in results, spelling corrections or filters. The leak test now attacks search with whole, half-typed and misspelt private words.
* **Benchmark** (Apple M5, one run each, made-up pages with a very small vocabulary): at 10,000 pages the first search downloads 10 KB and answers in 17 ms; the page script is 3.6 KB and the search script 4.3 KB more, loaded only when search opens. Indexing adds about 0.9 s to a 10,000-page build.
* **Browser, headless Chrome on macOS:** static sample site (opening, highlighting, keyboard, recents, typos, no results, all versions, phone, dark) and the real server (anonymous reader and site-password reader). No unexpected console errors.
* Bugs found by these checks and fixed: two records made in the same millisecond could sort in either order, so two quick pushes could publish the older commit last and "newest first" lists could be wrong; filters took half a phone screen.
* Not built: filtering by product (the configuration has no products yet), a separate full-page search, synonyms, zero-result reports (1.0). Search quality has not been judged on real documentation.

### Milestone 9 (2026-12-06)

* `pnpm check`: type check and lint pass; **199 tests pass, 1 skipped** (17 files).
* Customization is done with files (`theme.json`, `docs.config.json`), as planned for the MVP; a visual theme editor belongs to Studio (1.0). Added: your own font files (`fonts`), and a warning when a custom accent color is too faint to read. Guide: `apps/docs/docs/customize.md`.
* **Browser, headless Chrome on macOS:** themed copies of the sample site (both extra presets; a full brand with accent, fonts, logos, favicon, CSS and JavaScript; and a no-sidebar, always-dark one) at 390 and 1440 px in light and dark; every setting was read back from the page.
* Bugs found and fixed: turning the sidebar off also emptied the phone menu and left the text against the left edge; numbered lists stuck out of the margin with larger or wider fonts; a dark custom accent could get unreadable button text.

### Milestone 10 (2026-12-06)

* `pnpm check`: type check and lint pass; **306 tests pass, 1 skipped** (25 files). That is 107 more tests than milestone 9.
* **MCP server** (`packages/mcp`): five tools over one `DocsSource` interface — `list_pages`, `read_page`, `search_docs`, `grep_docs`, `list_versions`. The same tools are served three ways: over HTTP at `/_mcp` on a server site, over stdin and stdout from `docs mcp`, and from an offline bundle. `grep_docs` uses `re2js`, so a pattern cannot run away.
* **Retrieval core** (`apps/server/src/modules/retrieval`): implements `DocsSource` over the reader-scoped site view, so MCP answers obey the same access rules as the pages. A private page cannot appear in a list, a search result, a grep line or a version list.
* **Agent files**: every build now writes `/skill.md`, `/AGENTS.md` and `/.well-known/agent-skills/index.json` beside the existing `.md` copies, `llms.txt` and `llms-full.txt`. `agents.skill.description` sets the wording; `agents.mcpUrl` sets the address the **Connect an agent** button shows.
* **Command-line tool for agents**: `docs search`, `docs read`, `docs list`, `docs grep`, `docs versions`, `docs mcp` and `docs bundle`, with `--json`, `--version`, `--limit` and `--bundle` where they apply. They read the folder directly, so they work with no network. `docs bundle` writes a folder holding the static site, every public page as Markdown with a search index, and a README; only pages anyone may read are included.
* **Agent runtime** (`packages/agent-core`): a model port with Anthropic, OpenAI, Google and any OpenAI-compatible address, built on plain `fetch` with no SDK. Two calls per question — choose the pages, then answer from them — with a step, token and time budget. Answers are checked against the pages that were actually read: a citation that points anywhere else throws the answer away. Images are dropped, links are kept only to retrieved pages, and HTML is left as text because answers are drawn with HTML off.
* **Reader assistant** (`apps/server/src/modules/assistant`): the Ask box, at `/_ask` over server-sent events. The key is encrypted with `APP_SECRET`; prices per million tokens and a monthly cap are stored per project; every question is written to the usage ledger; conversations are stored only when asked, with email addresses, keys and tokens replaced, and removed after 30 days. Limits: 1,000 characters, 20 questions per address and 200 per project every 10 minutes, 4 at once, 6 pages and 9,000 characters per answer, 30 seconds. A reader on an older version is answered from that version, not the newest one. A follow-up carries the last two exchanges as context (checked and cut on the server, never stored); it cannot widen what the reader may read.
* **Dashboard**: an **Assistant** screen with the settings (provider, model, key, store conversations, cap, prices) and this month's usage with a progress bar and a warning at 80%.
* **Guides**: `apps/docs/docs/agents.md` and `apps/docs/docs/assistant.md`, linked from the documentation index.
* **Browser, headless Chrome on macOS:** 22 scripted checks against the real server and a fake OpenAI-compatible model. The Assistant screen opens with its seven fields and the key placeholder, the cost panel reads back, the model name saves, the Ask button appears, the dialog opens, an answer arrives with citations and a source list, the "can be wrong" note is shown, the dialog fits a phone, an unanswerable question is refused rather than guessed, and there are no console errors. The same question asked on the v3 and the v2 signature page is answered from the page the reader is on: HMAC-SHA256 and `Kestrel-Signature` on v3, HMAC-SHA1 and `X-Kestrel-Sig` on v2, each citing only its own version. Screenshots at 1440 and 390 px in `.verify/`.
* Not built: the assistant has not been tried against a real Anthropic, OpenAI or Google key (only a fake server that speaks the OpenAI protocol), and MCP has not been tried from a real editor. `grep_docs` is not offered to the assistant itself, only to agents.


### Milestone 11 (2026-12-06)

* `pnpm check`: type check and lint pass; **448 tests pass, 1 skipped** (34 files). That is 142 more tests than milestone 10. `pnpm build`: 126.6 KB of dashboard JavaScript, gzipped.
* **The rule everything follows:** an agent proposes, a person decides. Every editing tool stores a change set and writes nothing. Accepting a change commits it to a `docs/...` branch and opens a pull request, because the production branch is never written to directly.
* **`packages/authoring`** (new): one workspace interface over a real folder or a map in memory, with every path checked before a file is opened; change sets as operations rather than files; page create/update/delete/move and sidebar order; validation, broken-link detection, coverage scoring and stale-page detection; a `ChangeStore` backed by a folder; and `PullRequestPort`, an interface the server implements with its GitHub App.
* **MCP authoring tools** (`packages/mcp`): `create_page`, `update_page`, `delete_page`, `move_page`, `set_navigation`, `propose_changes`, `validate_docs`, `find_broken_links`, `coverage_report`, `stale_pages`, `list_changes`, `read_change`, `apply_change` and `reject_change`, beside the five reading tools. `docs mcp --write` serves them; `--apply` adds `apply_change` and writes proposals at once. Proposals wait in `.docs-changes/` as one JSON file each.
* **Command line**: `docs validate`, `docs links`, `docs coverage`, `docs stale` (reads file names from standard input when none are given), `docs page create|update|delete|move`, `docs nav set`, `docs changes list|show|apply|reject`, `docs pr <id>` and `docs skill [--install]`.
* **Agent runtime** (`packages/agent-core`): a tool-calling loop with a step, token and time budget; tools declared with Zod and converted to JSON Schema; a tool that fails answers with a sentence so the model can correct itself; a tool that writes asks for approval first, and a refusal is passed back as a result. All four providers send tools and parse tool calls.
* **Server** (`apps/server/src/modules/agents`): agent tokens with four scopes (`read`, `write`, `apply`, `pull_request`, each implying the weaker ones), stored as a hash and checked on every call; proposals in the database, checked against the checkout when they are accepted; an audit log that records refusals as well as successes; a per-project checkout refreshed before each run; the built-in agent; and pull requests through the GitHub App. Routes: `GET, POST /projects/:id/agent-tokens`, `DELETE …/agent-tokens/:tokenId`, `GET …/changes`, `GET …/changes/:changeId`, `POST …/changes/:changeId/apply|reject|pull-request`, `GET …/audit`, `POST …/agent` (server-sent events unless `stream: false`).
* **The skill**: `docs skill` prints the instructions an agent needs to write these docs; `--install` writes `.claude/skills/<name>-authoring/SKILL.md` and adds a **Documentation** section to `AGENTS.md`, leaving an `AGENTS.md` that already explains the documentation alone.
* **Guide**: `apps/docs/docs/authoring.md`, linked from the documentation index and from `agents.md`.
* **Integration, real processes:** `apps/cli/test/integration.test.ts` spawns `docs mcp --write` exactly as `npx docs` would and drives it with a real MCP client over stdin and stdout: the tool list, a proposal that writes nothing, reading the proposal, applying it with `--apply`, a broken link found after the change, and a search. Five tests, about five seconds.
* **Claude Code (2.1.337):** `claude mcp add docs -- node …/docs.js mcp --write --root …` then `claude mcp list` reports `docs: … - ✔ Connected`, so the real client completes the handshake and lists the server. **A full turn was not run:** the account answered `You've hit your 5-hour limit · resets 6:10pm`, so no tool call was made by the model. The protocol path is covered by the test above; the model path is not.
* **Codex: not tested.** The `codex` command is not installed on this machine. The configuration is documented (`[mcp_servers.docs]` in `~/.codex/config.toml`) and the skill is written to `AGENTS.md`, which is where Codex looks, but neither has been run.
* Bugs found by these checks and fixed: the checkout was looked for at the top of the repository instead of at `docsRoot`, so every proposal said "no repository connected"; a proposal made before the first fetch failed for the same reason; accepting a change wrote to a checkout that the next refresh deletes, so an accepted change would have vanished (accepting now commits to a branch and opens a pull request); commit paths were not prefixed with `docsRoot`, so a site in `site/` would have written to the wrong place; a person who signed in but had not opened the dashboard yet was treated as a stranger by the API until they loaded `/session`.
* This also starts three features planned for 1.0: **AUT-01** (page-to-code mappings in front matter, which `docs stale` reads), **AUT-02** (stale-page detection, as a command and a tool rather than a GitHub Action) and **AUT-03** (a docs-update pull-request bot, human-gated and never auto-merging).
* Not built: a dashboard screen for proposals, tokens and the audit log (the API exists, the screens do not; the Changes screen came in milestone 14, agent tokens and the audit log on 2026-12-07, and a reader can now authenticate with an agent token); resuming a crashed run from its last step; `ask_person`; reading repository code (`read_repo_file`, `search_repo`); and authoring over the remote `/_mcp`, which stays read-only.

### Milestone 12 (2026-12-06)

* `pnpm check`: type check and lint pass; **482 tests pass, 1 skipped** (35 files). That is 34 more tests than milestone 11, all in `apps/server/test/feedback.test.ts`. `pnpm build`: 131.17 KB of dashboard JavaScript and 12.11 KB of CSS, gzipped. `pnpm cli check --root apps/docs`: 7 pages, no problems.
* **The shape:** a feedback board is a feature of a project, not a separate product. Each project has its own board, roadmap and changelog, because each project has its own readers. That also means the GitHub issue integration reuses the per-project GitHub App that already exists, rather than a second way to reach GitHub.
* **Database** (`0003_feedback`): `feedback_settings`, `feedback_post`, `feedback_vote`, `feedback_comment`, `feedback_event`, `feedback_metric` and `changelog_entry`, with indexes on the columns the board sorts and filters by.
* **The public board** (`apps/server/src/modules/delivery/feedback.ts`): server-rendered HTML with plain forms at `/_feedback`, so it works with JavaScript off, loads in one request and inherits the site's colors and fonts. Tabs for Requests, Roadmap and Changelog; filters for kind and status; one request per page with its comments and its decision. `/_feedback.json` returns the same three things for a script or an agent. Forms are refused when they do not come from the site, and posting, voting and commenting are rate limited per address.
* **Voting:** one vote per person per request, and pressing again takes it back. A signed-in reader's vote belongs to the account; anyone else gets a signed `docs_voter` cookie holding a random identifier, so no address and no fingerprint is stored. "Forget this browser" clears the cookie without touching the count. A declined request keeps its votes and refuses new ones, because the count is the record of how much people wanted it.
* **Duplicate detection** (`modules/feedback/duplicates.ts`): plain word overlap, not a model call. Title weighted 0.65 and body 0.35, a threshold of 0.34 and at least two shared words, with a stopword list that includes the vocabulary of asking for things. It answers in a millisecond, never sends a reader's words to a third party, can be tested exactly, and can say which words matched. A close match shows "Is this already asked for?" with the existing requests and their vote counts; "Mine is different, post it" continues. Nothing is blocked.
* **Decisions and the log:** `open`, `planned`, `in_progress`, `shipped`, `declined`, plus `duplicate` reached only by merging. Every status or roadmap change writes a `feedback_event` with the actor, the before and after, and the note, so "why is this not on the roadmap?" has an answer six months later. Merging moves the votes and leaves the merged request pointing at its parent.
* **Roadmap:** the accepted requests, grouped into the columns from the settings, with what has already shipped below them. It is not a second list to maintain: moving a request to `planned` and choosing a column is one action, so the roadmap cannot drift out of step with the decisions.
* **Changelog:** a title, Markdown, an optional version and the requests it answers. Publishing puts it on `/_feedback?view=changelog` **and** marks those requests shipped with a decision note pointing at the entry, which is the moment a reader finds out their idea was built.
* **GitHub issues** (`modules/feedback/github.ts`): a request can become an issue titled `[Request] …` or `[Bug] …`, labeled from the settings and linking back to the board. The existing webhook brings the fate back: closed as completed is shipped, closed as not planned is declined, reopened is open, and closed as duplicate is left alone for a person to merge, because GitHub does not say which request it duplicates. A project without the GitHub App still has a board.
* **Analytics** (`modules/feedback/analytics.ts`): live totals by kind and status, votes in the last 30 days, shipped, the median days from request to decision (median so one forgotten request cannot distort it), and the top requests by votes. The daily rows are saved by the job `feedback.rollup`, one row per project per day, written with an upsert so a retried job cannot double-count. Saving them is what makes "is this growing?" answerable after the requests they counted have been merged.
* **API** (`apps/server/src/http/api/feedback.ts`): 23 routes. Reading needs `viewer`, deciding and merging and writing a changelog entry need `reviewer`, turning the board on needs `admin`. The literal paths (`/feedback/settings`, `/feedback/analytics`, `/feedback/duplicates`) are registered before `/feedback/:postId`, so a request for the settings is never read as a request for a post called "settings".
* **Dashboard:** three screens, Feedback (the numbers, the filters and the moderation queue), Roadmap (move a request between columns) and Changelog (draft, publish, and tick the requests an entry answers). All three are `viewer` screens, because reading is not deciding.
* **Guide:** `apps/docs/docs/feedback.md`, linked from the documentation index.
* **Checked in a browser** (headless Chrome, 1440 and 390 px, against a real server with seeded data): the board, the roadmap, the changelog, one request, the duplicate page end to end ("Is this already asked for?" → "Mine is different, post it" → the request appears), and the three dashboard screens. No horizontal overflow at 390 px.
* Bugs found by those checks and fixed: the chosen filter pill and the pressed vote button were invisible on a dark site, because they used a theme variable the site may not define (both now use the page's own text color); the vote button repeated its own number in the label underneath; the shipped list on the roadmap ran into the columns above it; the vote control on a single request sat below the title instead of beside it; "Forget this browser" existed as a route with no way to reach it.
* Not built, deliberately: **MCP tools and command-line commands for the board.** A board is a conversation with readers, not a file to edit, and an agent that could post as a reader would be a way to fake demand, so the API is the only way in and it needs a project token. Also not built: email notifications (the board is pull, not push), and a separate feedback product.
* This is a 1.0 feature, not one of the 80 MVP items: `product/05-mvp.md` lists "first-party analytics, feedback widget" as landing in 1.0. It is built now because the server, the permissions and the GitHub App it needs all exist.

### Milestone 13: open-source readiness (2026-12-06)

Started by another model, which wrote the README, contributing guide, code of conduct, security policy, license and `pnpm dev`; finished and corrected here.

* `pnpm check`: type check and lint pass; **491 tests pass, 1 skipped** (38 files), on macOS and inside a Linux (arm64) container.
* **License:** Apache-2.0, with `NOTICE`.
* **Docker:** `compose.yaml` at the top of the repository, `deploy/compose.postgres.yaml`, proxy examples for Caddy and nginx. Checked in a real container with both SQLite and PostgreSQL: first-run setup, `docs deploy` from outside, a published page, server search, a build from a repository, and `docs backup`. A restore into an empty volume was done exactly as the guide says (SQLite). Sign-in over HTTPS on two hostnames was checked through both nginx and Caddy with test certificates. The image is about 1 GB.
* **Added:** `docs backup`, `.env.example`, guides for self-hosting, settings and local development, `ROADMAP.md`, `GOVERNANCE.md`, issue and pull request templates, a sign-off check, and CI jobs that start the real container.
* **Kept true by tests:** links in the community files lead to files; every server setting is in `.env.example` and the settings page; the list of outside packages (28) changes only on purpose. Nine unused package links were removed.
* **No feature limits:** a search of the code found no license keys or plan checks. The Cloud price table in `product/08-free-vs-paid.md` had kept SSO, private docs, previews and rollbacks for higher plans; it now gives every plan every feature.
* Bugs found and fixed: the Docker image had never built (`pnpm install` failed on **any** Linux machine); it would then have crashed on files readable only by their owner; the Compose file passed an empty `ADMIN_URL`, which stopped the server; the written guides promised eleven files that did not exist and gave contact addresses and a repository address that were made up.
* **Not checked:** the GitHub Actions workflow itself (there is no Git host), Docker on x86 or Windows, a restore with PostgreSQL, S3 against a real bucket, real certificates.
* **The owner must still supply, before publishing:** (1) the repository's address, (2) a private contact for conduct reports (marked in `CODE_OF_CONDUCT.md`), (3) GitHub's private vulnerability reporting switched on, which `SECURITY.md` relies on. The reply times promised in `SECURITY.md` are also worth confirming.

### Milestone 14: Marginalia design, editor and change review (2026-12-06)

Built from the owner's research in `research/design/`.

* `pnpm check`: type check and lint pass; **517 tests pass, 1 skipped** (40 files). `pnpm cli check --root apps/docs --strict` finds no problems.
* **Published docs:** paper-and-ink Marginalia look, about 70 characters per line, margin notes, API pages with request and response beside the text (cURL, JavaScript and Python generated from OpenAPI), search with where-you-are paths, starting points, "Ask AI" and empty states. Themes can be built from one brand color (`brand`, `temperature`, `surface`, `font`, `density`, `numbering`).
* **Dashboard:** same type, colors and rules as the docs. New **Changes** screen (proposals from people and agents, line-by-line diff, accept as pull request, reject, copy) and a new **editor** (Markdown beside a live preview, broken links and sections listed with line numbers, draft kept in the browser, `⌘S` proposes). Saving never publishes. The editor is plain text with a preview, **not** the visual editor planned for 1.0.
* **Measured** on the sample site, headless Chrome, simulated slow phone: largest content painted in about 1.1 s, no layout shift, 6.8 KB of JavaScript, 19.3 KB of CSS, two fonts of 80 KB together. A page whose diagram is on screen (the sample home page) loads about 250 KB more for the diagram library. The budgets are now a test (`packages/engine/test/budgets.test.ts`).
* **Accessibility:** automated checks (axe, WCAG 2.2 A and AA) report nothing on the measured docs pages, the search window, four themed builds and every dashboard screen, in light and dark and down to 320 px. Keyboard walk-throughs of the docs and editor were scripted.
* Bugs found by these checks and fixed: the phone navigation did not take keyboard focus when "reduce motion" was on; the editor preview first said "no problems" beside a broken link; several buttons had names that voice control could not match; dashboard code used the browser's fallback font.
* **Not checked:** Safari, Firefox, real phones, screen readers, any user. Accepting a change was only tried on a repository without the GitHub App (it explains why it cannot); opening a real pull request is covered by tests against a fake GitHub only. The browser scripts are throwaway files outside `pnpm check`.
* **Editor limits:** the preview does not show pictures from the repository or run your own components.

### Milestone 15: ready for GitHub (2026-12-06)

* **Added:** a release workflow (a version tag publishes a container image and a release page), weekly dependency updates, brand files in `brand/`, `.gitattributes`, `.editorconfig`, `.nvmrc`.
* **Fixed:** the ignore rules would have left out `product/data/` and `research/data/`; the notice file did not credit three of the fonts, and two font license files lacked their copyright line; CI used old versions of its actions.
* **Checked:** type check, lint, 517 tests (1 skipped), dashboard build and documentation check pass; both workflow files pass `actionlint`; the container image builds, starts and serves the dashboard (built locally from a copy of the Dockerfile without `--chmod`, which this computer's Docker cannot run).
* **Not checked:** the release workflow has not been run since; the release image is for Intel/AMD machines only.
* **On GitHub (2026-12-10):** `ci` passes on the four-way matrix — `ubuntu-latest` and `macos-latest`, Node 24 and 26 — and its `docker` job builds the container from `compose.yaml`, waits for it and gets a 200 from `/readyz`. The sign-off job is skipped outside pull requests, as intended. `docs-pages` failed on every push with "Get Pages site failed … Not Found", because GitHub Pages was never switched on for the repository. Only the owner can do that, so the job now runs only when the repository variable `DOCS_PAGES_ENABLED` is `true`, and is skipped rather than red until then.

### Milestone 16: the new brand (2026-12-06)

Built from the owner's brand kit; it replaces the Marginalia look of milestone 14.

* **Applied:** Geist Serif headings and Geist text, navy and blue on a light canvas, near-black dark theme, pill buttons and rounded cards, across published docs, dashboard, editor, diagrams, the project's own docs, favicon and `brand/` (new mark, wordmarks, icon, avatar, sharing picture).
* **Fonts:** now cut into Latin and other-character files. The two preloaded ones are about 42 KB together. `font: "clear"` still gives Atkinson Hyperlegible Next.
* **Checked:** type check, lint, 517 tests (1 skipped), dashboard build, documentation check, contrast script (0 pairs too faint). Headless Chrome: published pages from 320 to 2560 px and 58 dashboard screenshots with no console errors, axe violations or sideways scrolling; editor, change review, search, menus, dialogs, focus outlines and five theme settings looked at.
* Bugs found by these checks and fixed: the `editorial` font choice asked for Geist files that were not published; the Reader access screen scrolled sideways on a narrow phone; a long panel title was cut off.
* **Not checked:** Safari, Firefox, real phones, screen readers, any user. The speed measurements of milestone 14 were not repeated.

## Stage 1 of PLAN.md: make it real (in progress)

* **Static hosting (2026-12-07).** The build now writes `.nojekyll`, without which GitHub Pages
  hides the `_assets` and `_docs` folders and serves an unstyled site. A new guide,
  `apps/docs/docs/hosting.md`, has recipes for GitHub Pages (with a workflow), Cloudflare Pages,
  Netlify, Vercel, S3/CloudFront and nginx, each at the root or under a path.
  `pnpm cli check --root apps/docs --strict`: 15 pages, no problems.
* **Real browsers in the test run (2026-12-07).** `tooling/browser.test.ts` opens the built
  sample site in Chromium, Firefox and WebKit (the engine inside Safari) at a phone and a
  desktop width, light and dark: console errors, sideways scrolling, tabs, search, a theme
  choice that has to survive the next page, and reading with JavaScript off. It runs in
  `pnpm test`; without the browsers installed it is skipped, never passed. Real phones and a
  screen reader still need a person.
* **`--base` (2026-12-07).** `docs build --base /docs` overrides `basePath` for one build, for a
  CI job that knows the path. It is part of the cache fingerprint, so pages are not reused
  from a build with different addresses. A `docs-pages` workflow publishes this documentation
  with MDX.new itself; it cannot run until the repository exists.
* **A printable copy (2026-12-07).** With `print: true`, the build also writes `/print.html`:
  every public page in navigation order, one document to print or save as PDF, with no scripts
  or navigation. Ordinary pages get print styles too (tabs all shown, controls hidden).
* **Waiting for the owner:** the GitHub repository, accounts for publishing the command and the
  image, real service accounts (GitHub App, email, sign-in, S3, an AI model), a demo address and
  screen-reader testing. The list is in `launch/NEEDS-ME.md`, which is not in Git.

## Stage 2 of PLAN.md: move in and make it yours (in progress)

* **MkDocs importer (2026-12-07).** `docs import mkdocs <folder> --into <folder>` reads
  `mkdocs.yml` and converts a whole MkDocs or Material project: admonitions to callouts,
  content tabs to Tabs (saved as `.mdx`, with a fallback when a page cannot be MDX), collapsible
  blocks, snippets, navigation to `_meta.json`, logo, favicon, extra CSS/JS, redirects, keyboard
  shortcuts and critic marks, plus `IMPORT-REPORT.md` naming everything left out. Links are
  rewritten from MkDocs's mixed file/address meanings, with anchors remapped. Tested against seven
  real public projects (MkDocs, Material for MkDocs, FastAPI, HTTPX, Pydantic, Typer, SQLModel): four import
  with no check errors, and the other two only have links that were already broken in their own
  repositories (MkDocs links a favicon its repository does not contain; FastAPI's banner needs a
  Jinja macro). Material's own site first took over ten minutes on a single table rule, because a
  shortcode pattern could backtrack forever on a run of dashes; it now imports in under a second.
  The stage's test (20 sites, outside teams) needs people, so it is not passed.
* **Mintlify importer (2026-12-07).** `docs import mintlify <folder> --into <folder>` reads
  `docs.json` or `mint.json`: settings, navigation to `_meta.json`, components (callouts, Tabs,
  CodeGroup, Steps, Cards, Snippets, and the ones MDX.new has as they are), assets, links,
  redirects and OpenAPI specs copied to `openapi/`. Unknown components are unwrapped and named in
  `IMPORT-REPORT.md`. The Mintlify starter project imports with no check errors; no real
  customer site has been tried.
* **GitBook importer (2026-12-07).** `docs import gitbook <folder> --into <folder>` reads a
  GitBook space (`.gitbook.yaml` or a bare `README.md`/`SUMMARY.md`): navigation, hints,
  tabs, code blocks, embeds, file links, includes, assets, links and redirects, with
  `IMPORT-REPORT.md` for everything else. Tried on fixtures only.
* **Docusaurus importer (2026-12-07).** `docs import docusaurus <folder> --into <folder>`
  reads the config as text (repository JavaScript is never run), converts admonitions, Tabs,
  front matter, `sidebars` and `_category_` navigation, copies `static/`, and reports the blog,
  versioned docs, translations and anything built from code. Tried on fixtures only.
* **A look per section or page (2026-12-07).** A `theme.json` in any content folder overrides
  the project's for that folder and below (nested wins key by key), and front matter can set
  `appearance` and a few `theme` tokens. Pages that share a look share one small stylesheet;
  pages without one load nothing extra.
* **Nextra importer (2026-12-07).** `docs import nextra <folder> --into <folder>` reads a Nextra
  project (`_meta.json`/`_meta.js` navigation, Callout, Tabs, Steps, Cards, FileTree), copies
  `public/` assets, rewrites links, reads `theme.config.jsx` and `next.config.js` as text
  (never runs them), and reports what it cannot read. Tried on fixtures only.
* **ReadMe importer (2026-12-07).** `docs import readme <folder> --into <folder>` reads a
  ReadMe project pulled to disk: `[block:…]` payloads become callouts, code, images,
  headings, parameter tables and links; unknown blocks are kept as JSON and named.
  `_order.yaml` becomes `_meta.json`, `readme.json` is read as data, assets and OpenAPI
  specs are copied. Tried on fixtures only.
* **Waiting for the owner:** five teams willing to move a site over.

## Security and correctness (2026-12-07)

Found by a read-only audit of the server modules and fixed the same day:

* **Request bodies on public paths are capped** (64 KB for a question, 256 KB for a form or a
  sign-in request); an oversized one gets a 413 problem, not memory pressure.
* **The feedback forms' `next` can no longer leave the site**, and the public board JSON no
  longer carries internal author keys or counts of requests waiting for approval.
* **Agent checkouts** are serialized per project and swapped in atomically (a reader never
  sees a half-filled folder); accepting a change refreshes the checkout and refuses one
  whose file changed since it was proposed; a checkout is deleted when the repository is
  disconnected or the project deleted.
* **Glob matching** (`packages/authoring`) and the **critic conversion** of the MkDocs
  importer are linear-time; both had patterns that grew exponentially.
* **Agent tokens** are now accepted as reader credentials (read scope, own project only),
  and their last use is recorded; before this nothing on the server accepted one.

## Stage 4 of PLAN.md: docs that stay true (in progress)

* **Code examples run during the build (2026-12-07).** A fence marked `run` (bash, sh or
  shell) is executed when the project sets `code.run: true` in `docs.config.json`, and never
  in a server build or an untrusted one (a fork's pull request). A failing, timed-out or
  unrunnable example is an error at its file and line. Each runs in a fresh temporary folder
  with a small environment, a 10-second timeout that kills the whole process group and
  bounded output; it is a guard against accidents, not a sandbox, and the docs say so.
* **Questions the docs could not answer (2026-12-07).** An abstained, failed or empty
  assistant question is kept (redacted, one row per question with a count, removed after 90
  days), listed at `GET /projects/:id/questions` for any member and dismissed by a reviewer,
  and shown as a panel on the Assistant screen. Answered questions are never kept.
* **Leak guard (2026-12-07).** An agent run keeps a ledger of what it read (page, access
  labels, text). A proposal that copies a line from a restricted page into a more public one
  is flagged with a note naming the page and its labels, and accepting it needs an explicit
  confirmation, which is audited. Secret scanning was added earlier the same day.
* **Provenance marks (2026-12-07).** A page's front matter can say who checked it and when
  (`checked: { by, at }`); the byline shows a verified pip, or a warning ring when the page
  changed after the check, with a build warning. No mark is shown without Git history, and
  no agent-draft or edited state is claimed, because nothing records them yet.
* **Search quality measured (2026-12-07, 08).** A 79-query evaluation over this documentation
  and the sample site scores ranking: MRR 0.965, 94% first result, 99% in the top three, 100%
  in the top five (from 0.911). The page address, raw HTML text and whole phrases are scored,
  the title weight is higher, an exact heading or page title gets a bonus, and word endings
  are folded lightly. A test guards against a large regression.
* **Dashboard agent workspace (2026-12-07).** The Changes screen can run the built-in agent:
  a task box, streamed text and tool lines, Stop, the outcome, and links to the changes it
  proposed. Verified by type check and build only; a run against a real model was not tried
  (no model key here).

## Stage 5 of PLAN.md: made for AI agents, with proof (started)

* **Agent report (2026-12-07).** Each remote MCP tool call is recorded (tool, caller
  kind and token id, the pages returned, the redacted words asked, failure, time; 90 days)
  and summarized at `GET /projects/:id/agent-report`, with a panel on the Changes screen:
  totals per tool, the most-read pages, and recent failures or questions. No address or
  email is stored.
* **`docs eval <file>` (2026-12-07).** A list of questions with the pages that should answer
  them is scored against the same retrieval the assistant uses (MRR, hits@1/3/5), with
  `--json` and a `--min` exit code for CI. The example file for this documentation scores
  MRR 0.933 over 15 questions. It measures where the assistant looks, not the answer it
  writes, so it needs no model key.

## Stage 3 of PLAN.md: anyone can write (in progress)

* **Editor toolbar (2026-12-07).** The dashboard's page editor now has a formatting toolbar
  (bold, italic, inline code, link, heading, lists, quote, code block, table, callout, side
  note) with shortcuts, pressed states and arrow-key focus; every action edits only the
  selection through the browser's undo stack. Three older editor bugs were fixed with it:
  drafts were keyed without the version (two versions collided), the preview's scroll
  listener accumulated, and ⌘S could reopen the propose dialog under itself. Verified by
  type check and build only.
* **Comments on a change (2026-12-08).** A change's card has a comment thread (any member
  who can read it may comment; the author or a reviewer may delete), and the guide says
  so.
* **Visual mode and round-trip proof (2026-12-08, 09).** Beside Write and Preview, the editor
  shows each block of the page as a unit to edit (headings, paragraphs, lists, quotes,
  tables), with metadata fields for the front matter, inline formatting shortcuts, and
  move/insert/delete actions (including inserting a first block on an empty page); code,
  components and HTML stay as source one click away. Every edit goes through the block
  model, so a block nobody touched is byte-identical. `apps/studio/test/ui/roundtrip.test.ts`
  checks byte-for-byte coverage, surgical block edits, reversible moves and schema-valid
  front matter edits (fixing YAML list serialization for `tags` and no-trailing-newline
  block swaps) across every Markdown/MDX file in the repository plus 1,000 generated pages.
  Undo and caret placement still need a person in a real browser.
* **Document layer and Tiptap visual editor (2026-12-25).** `packages/editor` turns a
  Markdown or MDX page into a Tiptap 3 document and back, copying every byte nobody edited
  from the original file. Unknown syntax, imports, exports, expressions, and raw HTML stay as
  protected source blocks (and inline source chips) editable behind a syntax check. Every
  save is re-parsed and refused when it disagrees with what is on screen. The dashboard's
  Visual pane now uses this layer behind `React.lazy` (splitting the editor into a separate
  chunk) with `injectCSS: false` so `style-src 'self'` stays strict, and keeps the plain
  source textarea for Write view (preserving untouched CRLF/CR endings). Includes a toolbar
  with formatting, block-order controls, contextual table controls (`Enter` moves between
  cells), slash menu (`/`), built-in component containers with a settings dialog that patches
  opening tags in place, non-fetching picture cards, task checkboxes, cross-view undo/redo
  snapshots, and phone-width scrolling toolbar. `@mdxnew/content-model` now exports
  `./components` directly so the visual editor bundle does not pull in Zod v4 (fixing a
  `Function("")` CSP probe and saving ~100 KB). Also fixed SVG upload trimming the end of
  pages and folded YAML indicators (`>-`, `|-`, etc.) including blank lines inside folded
  scalars and block lists. Two Neon review passes found 21 edge cases; all were fixed with
  regression tests. `pnpm check` passed (74/74 test files, 1,026 passed, 11 skipped).
  Headless Chromium checks (`tooling/dashboard.test.ts`) passed at 1440×900 and 390×844 with
  zero CSP violations, zero console/page errors, zero horizontal overflow, and zero
  unexpected inline styles. A full `pnpm roundtrip --limit 2` run over 7,987 public docs
  pages (12 sites: Astro, Cloudflare, Docusaurus, Expo, GitBook, Kubernetes, Mintlify,
  Material for MkDocs, Next.js, React, Supabase, Tauri) ran 69,189 edits across 260,641
  blocks (43,710 protected): 7,970/7,977 readable pages were clean, all 10 unreadable
  Supabase pages were also flagged as syntax errors by the compiler, 166 edits (0.24%) were
  safely refused, 4 Kubernetes pages escaped `<` in Hugo `{{<` shortcodes when typing
  directly after `<` (1 also differed in the compiler), and 3 other compiler differences
  were test-harness artifacts (typing directly before `<Badge>`, splitting a UTF-16 emoji
  surrogate pair, and typing directly before a bare URL). A follow-up change protects
  single-line Hugo `{{< ... >}}` shortcodes as inline source and widens edits around `<`
  so soft line breaks stay intact; re-checking those 4 Kubernetes pages with `--limit 12`
  passed 133 edits with 0 refused, 0 damaged, and 0 compiler differences. Screen readers,
  Safari, Firefox, and real phones have not been tested yet.
* **Visual theme editor (2026-12-09).** A **Theme** screen in the dashboard edits
  `theme.json` visually (preset, brand palette, temperature, surface, light/dark accent
  overrides with live WCAG contrast warnings, font voice, body size, heading weight, reading
  width, corners, callout style, density, appearance, numbering, sidebar and contents) next
  to a live light/dark preview of a real project page, and proposes the updated `theme.json`
  as a normal change for review (never writing straight to the published branch).
* **Create new pages in Studio (2026-12-09).** **New page** on the Pages screen picks a
  title, auto-slugified address and Diátaxis template (Blank, How-to, Tutorial, Reference,
  Explanation), opens the page in the editor, and proposes creating the file via
  `POST /projects/:id/changes` with `operation: "create"`.
* **Rendered preview on proposed changes (2026-12-09).** Each proposed `.md`, `.mdx` or
  `theme.json` file on the Changes screen has a **Diff | Preview** toggle so reviewers can
  inspect the rendered page (in light or dark mode, with diagnostics) before accepting.
  Checked end to end in headless Chromium (`tooling/dashboard.test.ts`).
* **Still waiting for people:** an outside non-coder changing a page and getting it
  published without help.

## Showcase polish pass (2026-12-10)

A read-through of the marketing site, the sample documentation site and Studio, in light and dark, at
1440px and 390px, in headless Chromium only. Branch `docs/web-polish-pass`.

* **Marketing site.** Phone navigation had no links at all below 680px; there is now a menu button
  (a `<details>`, so it works without JavaScript). The home page preview was cut off on phones; fixed.
  Section labels and group titles are sentence case instead of tracked capitals. Moon and sun text
  characters are line icons. One easing curve. The build strips comments and spacing from the shipped
  stylesheet: 18.2 KB, against the 20 KB budget the tests enforce.
* **Copy.** Feature, comparison, migration and security pages rewritten in the plain voice of the
  pricing page. Removed a "flat per-project Cloud" claim (no price or launch exists), the "Visual
  Studio" label for the visual editor, "Zero" and "Unlimited". Footer no longer states WCAG 2.2 AA as
  a flat claim; it says themes are checked for contrast, as the rest of the site does. Card links name
  where they lead instead of "Read more".
* **Sample documentation.** The retry table skipped attempts 4 to 7; completed. The delivery log picture
  was in the old warm palette and shrank to 8px text on a phone; redrawn.
* **Studio.** Theme and navigation empty states no longer say "the page could not be read"; the Anthropic
  model suggestion is `claude-sonnet-5-5`.
* **Not done.** The other suggested models (`gpt-4.1-mini`, `gemini-2.5-flash`, `llama3.1`) were not
  checked for currency. Screen readers, Safari and Firefox are still untested.

## Brand consistency pass (2026-12-10)

The owner asked for consistent branding across the product (using boat.dev as a reference for
confidence and honesty) and a product that feels strong. Branch `docs/brand-and-hero`. Checked in
headless Chromium only, light and dark, at 1440px and 390px; `pnpm check` passes.

* **US English everywhere** (owner's decision). About 100 files converted in comments, messages and
  prose (identifiers untouched). The rule is in `CLAUDE.md`.
* **One brand, three surfaces.** The marketing site wordmark is now set in Geist Serif like Studio and
  the brand kit. The site has the brand icon as its favicon and the brand kit's social preview as its
  share picture (`og:image`, `twitter:image`).
* **No eyebrow labels** above headings on any marketing page; linked ones became breadcrumbs. Check
  marks and the FAQ plus/minus are drawn in CSS, not typed as characters.
* **A signature.** The home page hero shows the brand mark drawn in characters
  (`apps/web/src/data/mark-glyphs.ts`, generated once from `brand/mark.svg`), hidden on phones.
* **Proof, with its limits.** A new "A 1,000-page site builds in 1.5 seconds" section ranks five tools
  and lists how each was run. Figures are copied from `tooling/compare/RESULTS.md` (run 2026-12-07)
  into `apps/web/src/data/benchmark.ts`; **update both together** when the benchmark is rerun. The
  "does not do" section stays as the owner asked.
* **Home page cards** now vary in size (a six-column grid) and the editor and agent cards carry a small
  real preview.
* **Landing page on GitHub Pages.** `.github/workflows/landing-pages.yml` builds `apps/web` and
  deploys it when `main` changes. The build takes `SITE_BASE` (the folder a repository site lives in,
  such as `/app`) so links and fonts work off the domain root; the workflow reads the address from
  GitHub, so none is typed in. Pages must be set to "GitHub Actions" in the repository settings. The
  documentation workflow (`docs-pages.yml`) stays off: a repository has one Pages site.
* **Stylesheet budget.** The shipped file is about 19.5 KB against the 20 KB the tests enforce, so the
  next addition needs a trim first.

## Differences from the architecture

| Topic | Architecture said | Built | Why |
|---|---|---|---|
| Task runner | pnpm + Turborepo | pnpm only; packages are used straight from TypeScript source | Nothing needs a build step during development |
| Boundary checks | dependency-cruiser | A test in `tooling/boundaries.test.ts` | dependency-cruiser needs the TypeScript 6 API |
| Lint and format | not chosen | Biome | typescript-eslint does not support TypeScript 7 yet |
| Membership | per project | per organization (applies to all its projects) | One list to manage; per-project overrides can be added later |
| MDX "code mode" | optional compile-and-run mode for trusted builds | Not built: `import`, `export` and JavaScript expressions are refused with an explanation. Your own components still work from `components/` | Keeps one safe content format; can be added later |
| Fallback compiler | unified/remark behind a setting | Not built; Sätteri is used in one file only, so it can be swapped | Sätteri passed every case tried |
| API reference | built on a Scalar-class renderer | Generated as ordinary pages from our own components | Same theme, search, Markdown copies and access rules, with no client-side app |
| Sign-in paths | `/auth/*` | `/_auth/*` | Underscore paths can never be documentation pages |
| Editor | Visual editor with source-preserving save, at 1.0 | A plain Markdown editor with a live preview that proposes a change | Lets people fix a page in the browser without risking their files; the visual editor is still to come |
| Dashboard styling | Tailwind for layout, Base UI where needed | The design system's own CSS plus one small stylesheet; native `<dialog>` and a small menu | Nothing needed either library |
| API contract | shared schemas | Shared TypeScript types only; the server checks request bodies with Zod | Enough to catch a mismatch at type-check time |
| Repository code in server builds | an operator can turn it on, with isolation | Not built: server builds are always data mode | A separate process is not a real sandbox; CI can build such sites |
| Webhook address | `/webhooks/github` | `/_webhooks/github` | Cannot collide with a documentation page |
| MCP address | `POST /mcp` | `/_mcp` | Same reason: an underscore path can never be a page |
| Signing in to MCP | OAuth for MCP clients (`@better-auth/mcp`) and `/.well-known/oauth-protected-resource` | The reader's existing cookie, a read token in the `Authorization` header, or the site password; no OAuth | One access rule for pages, search, Markdown and MCP. A client that cannot hold a cookie sends a read token, or uses `docs mcp` on the folder |
| Assistant settings API | `GET, PUT /projects/{id}/model` and `POST …/model/test` | `GET, PUT, DELETE /projects/{id}/assistant`; no test button | The settings are more than a model, and a test call would spend the owner's money without being asked |
| Where MCP and the assistant live | not stated | `/_mcp` and `/_ask` at the root of the documentation host, not under `basePath` | A client is given one address that does not change when the site moves under a subpath |
| Invitations | secret link | pending membership matched on verified email | A copied invite link cannot be used to take over an account |
| Authoring over MCP | the server's MCP endpoint offers the authoring tools | `/_mcp` stays read-only; authoring is `docs mcp --write` on a checkout | The server has no `DocsSource` over a checkout without duplicating the command line's source, and a remote write tool needs the token and approval rules in one place. The dashboard agent covers the remote case |
| Accepting a change | "Apply accepted" → commit on a docs branch → pull request | Accepting *is* the pull request: one action, one commit, one review | Two buttons that do the same thing invite a person to press the wrong one |
| The built-in agent's model | a separate agent model setting | The assistant's model settings, so a project configures a model once | One key, one price list, one monthly cap to understand |
| What "feedback" means | a page feedback widget: one `feedback` table with `route`, `helpful` and `comment`, posted to `POST /_feedback` and read at `/insights/feedback` | A community board: requests, bug reports, votes, comments, a roadmap and a changelog | A thumbs-down on a page says a page is bad; it cannot say what to build. The board answers the question a roadmap needs |
| Feedback storage | one `feedback` table | Seven tables: settings, posts, votes, comments, events, daily metrics and changelog entries | A board has a conversation, a decision log and a history that has to survive the requests it counted |
| Finding duplicates | not specified | Deterministic word overlap, no model call | Answers in a millisecond, costs nothing, never sends a reader's words to a third party, and can name the words that matched |
| The public board | not specified; the dashboard is the only client | Server-rendered HTML with plain forms at `/_feedback`, plus `/_feedback.json` | A suggestion box has to work for a reader who is not signed in and will install nothing; one request, no client app to keep in step |
| Feedback address | `POST /_feedback` | `/_feedback` as a page, and `/_feedback.json` | The same underscore rule as `/_auth` and `/_mcp`: it can never collide with a documentation page |
| Changelog | a page collection (NAV-06) | A table with drafts, publishing, and the requests each entry answers | Publishing an entry is the moment a reader learns their idea shipped, so the two have to be one action |
| Feedback over MCP and the command line | not specified | Not built: the API only | An agent that could post as a reader would be a way to fake demand |

## MVP features (the 80 in `product/05-mvp.md`)

Status values: **Done** (works and is tested), **Partial** (works with the gaps noted), **Not started**.

| ID | Feature | Status | Notes |
|---|---|---|---|
| CORE-01 | Markdown + MDX pages with front matter | Done | |
| CORE-02 | Built-in component set | Done | Including `Hero` and `Button` for landing pages (2026-12-07) |
| CORE-03 | GitHub-style admonitions (`> [!NOTE]`) | Done | |
| CORE-04 | Tabs/code groups that sync site-wide (npm/pnpm, language) | Done | |
| CORE-05 | Code blocks | Done | |
| CORE-06 | Global code-wrap toggle | Done | |
| CORE-07 | Mermaid diagrams built in (no plugin) | Done | Diagram script is loaded only on pages that have one |
| CORE-08 | Click-to-zoom images; light/dark image variants | Done | |
| CORE-09 | Heading anchors with copy-link | Done | |
| CORE-12 | Icons | Done | Design icons, Lucide, and your own SVG files in `icons/` |
| CORE-13 | Custom React components from your repo (trusted, build-time only) | Done | Drawn to plain HTML at build time |
| CORE-14 | Git-derived last-updated, contributor avatars, reading time | Done | Avatars only for GitHub “noreply” authors |
| CORE-15 | Breadcrumbs, prev/next, on-this-page TOC with fine control | Done | |
| NAV-01 | Filesystem-driven navigation | Done | |
| NAV-03 | Sidebar scroll/expand memory, active-item highlight, full mobile menu parity | Done | |
| NAV-05 | Mount under a subpath / beside an existing site, with recipes that keep docs ... | Done | `basePath` and `--base`; recipes for every host at the root or under a path in `apps/docs/docs/hosting.md` |
| NAV-07 | Redirects as files, with moved-page detection and build-time validation | Done | |
| NAV-08 | Correct sitemap, robots, canonical, hreflang, Open Graph by default | Partial | `hreflang` alternates and `x-default` are written for a multilingual site (2026-12-08); `socialImage` publishes a share picture with `og:image`, its alt text and `twitter:image` (2026-12-10). Nothing is drawn automatically |
| THEME-01 | Design tokens (CSS variables) for color, type, radius, spacing, motion; light... | Done | |
| THEME-02 | Tailwind-native | Done | |
| THEME-03 | Beautiful default with 2-3 distinct presets that do not look 'generic' | Done | All three presets checked in Chrome; whether they look distinctive enough has not been tested with users |
| THEME-04 | Component slots and eject | Done | |
| THEME-05 | Brand basics | Done | |
| THEME-08 | Accessibility baseline | Partial | Keyboard, focus, reduced motion and contrast handled; no screen reader testing |
| PERF-01 | Incremental, cache-aware builds | Done | At 10,000 pages a one-page rebuild is 1.55 s (was 3.66 s): unchanged pages are assembled from a cache, unchanged files are not rewritten, and an unchanged source file is not re-read or re-parsed |
| PERF-02 | 10,000+ pages inside a CI-safe memory budget with streaming output | Done | 379 MB at 10,000 pages (568 MB measured on a loaded machine with the assembly cache) |
| PERF-03 | Instant dev server | Partial | About 0.2 s up to about 1,000 pages; 1.55 s at 10,000 (0.33 s at 2,500). The 300 ms target is not met: what is left is work every page's output needs - the search index, the agent files and an assembly key per page |
| PERF-04 | Static HTML with islands | Done | No framework in the browser |
| PERF-05 | Image optimization | Done | |
| PERF-07 | Public benchmark suite vs Docusaurus, Starlight, Fumadocs, Zensical, run in CI | Partial | `pnpm benchmark:compare` builds the same 1,000-page site with all five tools. MDX.new 1.47 s and 267 MB peak, against 4.3-15.5 s and 451-2,695 MB for the others (median of 3, one laptop). Not run in CI |
| SRCH-01 | Local-first full-text search out of the box | Done | Ranking judged on this repository's documentation (79 queries, `packages/search/test/quality.ts`): MRR 0.965, hits@1 94%, hits@3 99%, hits@5 100% |
| SRCH-02 | Filters and facets | Partial | Version and tag; audiences apply automatically; no product filter |
| SRCH-03 | Exclude pages from search; index generated/dynamic routes | Done | |
| SRCH-04 | Command palette search (Cmd-K) with keyboard navigation and recents | Done | |
| SRCH-05 | Server-mode search that enforces access rules (private pages never leak via t... | Done | |
| VER-01 | Single-source versioning | Done | |
| VER-02 | Version switcher, 'newer version' and 'differs in vX' banners, archived versions | Done | |
| VER-04 | Version-aware search, assistant, MCP and llms.txt | Done | Search, MCP and `llms.txt` follow the version asked for; the assistant answers from the version of the page the reader is on |
| API-01 | OpenAPI 3.0/3.1 reference built on a mature MIT renderer (Scalar-class) | Done | Our own renderer instead of a Scalar-class one (see differences) |
| ACC-01 | Private docs with password or magic-link gate, enforced on the server | Done | Magic-link delivery not tried with a real mail server |
| ACC-02 | OIDC login (Google, Okta, Entra ID, GitHub, generic) | Partial | Built; never tried against a real provider |
| ACC-05 | Audiences and roles per page/section/folder (public, customer, partner, staff) | Done | |
| ACC-06 | Access rules propagate to search, assistant, MCP, llms.txt and per-page .md | Done | Pages, Markdown, navigation, files, `llms.txt`, search, MCP and the assistant all use the reader's access |
| AIR-01 | Ask-AI assistant | Done | Ask box in the top bar; the answer streams in with citations and a source list |
| AIR-02 | Bring your own model | Done | Anthropic, OpenAI, Google or any OpenAI-compatible address; the key is encrypted and never shown again |
| AIR-03 | No credit meter | Done | You pay the provider; the dashboard works out the cost from tokens and your prices, with an optional monthly cap |
| AIR-04 | Abstention | Done | No match, a failed citation check or a spent budget all end in "I could not find this" |
| AIR-06 | Privacy defaults | Done | Conversations not stored unless asked, then redacted and removed after 30 days; the key is encrypted |
| AGT-01 | Clean Markdown for every page at `<url>.md` and via `Accept | Done | |
| AGT-02 | llms.txt and llms-full.txt, per version/product/audience (with measurement, s... | Done | Per version and per reader; measurement is a later feature |
| AGT-03 | Docs MCP server | Done | `/_mcp` on a server site, `docs mcp` on a folder or a bundle; five tools |
| AGT-04 | Retrieval core | Done | `packages/mcp` over one `DocsSource`; the server's retrieval module scopes it to the reader |
| AGT-05 | Generators for skill.md, AGENTS.md and `.well-known/agent-skills` for the pro... | Done | `/skill.md`, `/AGENTS.md` and `/.well-known/agent-skills/index.json` in every build |
| AGT-06 | Copy page as Markdown; 'Open in Claude / ChatGPT / Cursor' buttons | Done | “Open in” links not tried against the live services |
| AGT-08 | 'Add to Cursor / VS Code / Claude' one-click MCP install buttons | Done | The **Connect an agent** dialog shows the address and the Cursor, VS Code and Claude commands; not tried against those editors |
| AGT-09 | Docs CLI for agents | Done | `docs search`, `read`, `list`, `grep`, `versions`, `mcp` and `bundle`, with `--json`, `--version`, `--limit` and `--bundle` where they apply |
| AGT-10 | Agent-friendly docs repo | Done | |
| AGT-11 | Offline/air-gapped bundle | Done | `docs bundle` writes the static site, every public page as Markdown with a search index, and a README |
| STU-10 | Page-type templates (tutorial, how-to, reference, explanation) and starters | Done | |
| IMP-01 | `docs init` | Done | |
| IMP-02 | Mintlify importer (docs.json/mint.json, components, snippets, OpenAPI) | Partial | `docs import mintlify`. 2026-12-25 import trial (Round 2): `optimism` 150/211 (71.1%), `fastmcp` 258/402 (64.2%), `modelcontextprotocol` 81/165 (49.1%), holdout `openhands` 213/439 (48.5%) |
| IMP-04 | MkDocs / Material for MkDocs importer, ready before the 2027-05-05 end of life | Partial | `docs import mkdocs`. 2026-12-25 import trial (Round 2) across 12 main + 3 holdout sites: `argo-cd` 408/431 (94.7%), `netbox` 259/274 (94.5%), `mealie` 39/42 (92.9%), `django-rest-framework` 64/69 (92.8%), `django-ninja` 52/59 (88.1%), `httpx` 20/23 (87.0%), `aws-load-balancer-controller` 44/60 (73.3%), `oi-wiki` 325/465 (69.9%), `uv` 56/81 (69.1%), `mkdocs` 12/19 (63.2%), `pydantic` 35/91 (38.5%), `powertools-python` 32/112 (28.6%), `mkdocs-material` 20/71 (28.2%), `traefik` 18/169 (10.7%), `fastapi` 5/159 (3.1%) |
| IMP-05 | GitBook importer (Git Sync repos and exports) | Partial | `docs import gitbook`. 2026-12-25 import trial: `honkit` 20/26 (76.9%), `gitbook-docs` 149/200 (74.5%). See `tooling/import-trial/RESULTS.md` for all 25 sites (including Docusaurus and Nextra) |
| IMP-06 | Import report | Done | `IMPORT-REPORT.md`: what was translated, what was left out, what needs a look |
| IMP-08 | Redirect generation from old URLs during import | Done | From the redirects plugin and from `use_directory_urls: false` |
| QLT-01 | Reliable broken link/anchor/image checker in dev, build and CI | Done | |
| QLT-02 | Front-matter and schema validation with file/line errors and fix hints | Done | |
| ANL-02 | Integrations | Partial | GA4, Plausible, PostHog and Segment built; not tried with real accounts |
| OPS-01 | Static export that runs anywhere (S3, GitHub Pages, Cloudflare, Netlify, Verc... | Done | Static output, and recipes for GitHub Pages, Cloudflare Pages, Netlify, Vercel, S3/CloudFront and nginx in `apps/docs/docs/hosting.md` |
| OPS-02 | Official Docker image; single-container Server mode (SQLite default, Postgres... | Partial | The image builds and runs with SQLite or PostgreSQL; none is published to a registry |
| OPS-10 | Server-mode runtime foundation | Done | S3 storage not tried against a real bucket |
| OPS-03 | CI templates | Partial | Files are generated; never run on a CI service |
| OPS-04 | Documented semver, LTS releases and a stable plugin API | Partial | `apps/docs/docs/versions.md` says what 0.x means today and what is not promised; no LTS window or formal plugin API stability policy has been decided |
| OPS-07 | Minimal dependency surface; SBOM; reproducible builds | Done | Outside packages are checked by a test; `pnpm run sbom` writes a deterministic CycloneDX SBOM (474 components when it was added); a build pinned with `SOURCE_DATE_EPOCH` writes byte-identical files, manifest and open-file record included (2026-12-10) |
| OPS-09 | Opt-in, transparent telemetry only | Done | There is no telemetry at all, and the docs say so |
| SEC-01 | Never evaluate untrusted MDX on a server; component allowlist for web-authore... | Done | Content is never executed and server builds never run repository code |
| SEC-02 | Strict CSP, sanitized SVG/HTML, no inline scripts by default | Done | |
| SEC-04 | Public threat model, security.txt, disclosure policy; third-party audit befor... | Partial | `security.txt`, the disclosure policy and the public threat model (`THREAT-MODEL.md`) are written; no outside audit |
| EXP-02 | Plain-files guarantee | Done | Content is plain files; the guide is `apps/docs/docs/portability.md` (what the folder holds, hosting anywhere, leaving) |
| ECO-01 | Small, stable plugin API | Partial | Build hooks (change pages, add pages, add files) and components; no remark/rehype or server adapters |
