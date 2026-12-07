# Roadmap

What exists, what comes next and what will not be built. There are no dates: how fast this
moves depends on how many people work on it, and that is not settled.

[`PROJECT-STATUS.md`](PROJECT-STATUS.md) records exactly what works and how it was checked.
The reasoning behind the order is in [`product/`](product/09-roadmap.md).

## Works today

Markdown and MDX sites, search, versions, private pages and audiences, API reference pages
from OpenAPI, themes, a dashboard with a text editor and change review, building from a Git repository with pull-request previews,
an MCP server and command-line tools for AI agents, an assistant that answers from your docs,
and a feedback board with a roadmap and changelog.

It has **not** been used in production and has no numbered release.

The full plan, with the test that ends each stage, is in [`PLAN.md`](PLAN.md). Good places to
help are marked ✋.

## Next: make it work for a stranger

| Item | Why it matters |
| --- | --- |
| Publish the `docs` command and a container image | Today you need the source code to use it |
| ✋ Try it against real GitHub, a real sign-in provider, a real mail server and a real S3 bucket | Each is built and tested against a stand-in only |
| ✋ Test with screen readers, Safari, Firefox and real phones | Only Chrome has been checked |
| ✋ Hosting recipes for common static hosts | Static output works; the instructions are thin |
| A public demo site | So people can try it before installing anything |
| A written threat model and a versioning promise | So people can trust it and upgrade safely |

## Then: move in and make it yours

- ✋ Importers with redirects: MkDocs first, then Mintlify, GitBook and Docusaurus.
- Much wider customization: every design value, landing page building blocks, replaceable parts
  and shareable themes.
- A browser editor you can try without an account.
- ✋ Draw diagrams and social share pictures when the site is built.

## Then: anyone can write

- A visual editor that saves to your Git repository, and a visual theme editor.
- Suggest a change from any page, with comments and review.

## Then: docs that stay true

- Run code examples during the build and flag pages that code changes made out of date.
- Reader analytics that stay on your server, and a list of unanswered questions.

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
