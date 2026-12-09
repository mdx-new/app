# Roadmap

What exists, what comes next and what will not be built. There are no dates: how fast this
moves depends on how many people work on it, and that is not settled.

[`PROJECT-STATUS.md`](PROJECT-STATUS.md) records exactly what works and how it was checked.
The reasoning behind the order is in [`product/`](product/09-roadmap.md).

## Works today

Markdown and MDX sites, search, versions, private pages and audiences, API reference pages
from OpenAPI, themes (per section or page, and shareable theme folders), landing-page blocks, a
dashboard with a text editor, a block-based visual mode and change review, building from a Git
repository with pull-request previews, an MCP server and command-line tools for AI agents, an
assistant that answers from your docs (with an unanswered-question list), a feedback board with
a roadmap and changelog, importers for MkDocs, Mintlify, GitBook, Docusaurus and Nextra, running
code examples during the build, provenance marks, a printable copy, a written threat model and a
versioning guide.

It has **not** been used in production and has no numbered release.

The full plan, with the test that ends each stage, is in [`PLAN.md`](PLAN.md). Good places to
help are marked ✋.

## Next: make it work for a stranger

| Item | Why it matters |
| --- | --- |
| Publish the `docs` command and a container image | Today you need the source code to use it |
| ✋ Try it against real GitHub, a real sign-in provider, a real mail server and a real S3 bucket | Each is built and tested against a stand-in only |
| ✋ Test with screen readers, real Safari and real phones | Chromium, Firefox and WebKit are in the test run; a person and a device are still missing |
| A public demo site | So people can try it before installing anything |

## Then: move in and make it yours

- ✋ More importers, and more real sites tried with each.
- Wider customization: every design value, more landing blocks, replaceable parts.
- A browser editor you can try without an account.
- ✋ Draw social share pictures when the site is built (diagrams already are).

## Then: anyone can write

- A fully visual editor that saves to your Git repository, and a visual theme editor.
- Comments on a suggested change (suggesting one from a page works already).

## Then: docs that stay true

- Flag pages that code changes made out of date, on a pull request.
- Reader analytics that stay on your server.

## Later

An interactive "try this request" panel, more than one language per site, several products in one
site, PDF export, sign-in with SAML, and an outside security review.

## Not planned

- Features that only work on a paid or hosted version.
- Charging per seat, per reader or per AI "credit".
- Telemetry that is on by default.
- AI that publishes without a person's approval.

A paid hosted service may be offered one day. It would sell running the software and promises
about it, such as support and uptime, never features.

## Changing this list

Open a "Suggest a change" issue and describe the problem you have. See
[`GOVERNANCE.md`](GOVERNANCE.md) for how decisions are made.
