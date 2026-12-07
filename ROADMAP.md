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

## Next: a first release others can rely on

Good places to help are marked ✋.

| Item | Why it matters |
| --- | --- |
| Publish the `docs` command to npm | Today you need the source code to use it |
| Publish a container image | Today Docker builds it from source |
| ✋ Try it against real GitHub, a real sign-in provider, a real mail server and a real S3 bucket | Each is built and tested against a stand-in only |
| ✋ Test with screen readers, Safari, Firefox and real phones | Only Chrome has been checked |
| ✋ Hosting recipes for common static hosts | Static output works; the instructions are thin |
| ✋ Importers from Mintlify, GitBook and MkDocs, with redirects | Moving in should not mean rewriting |
| Written threat model and an outside security review | Before anyone trusts it with private pages |
| A versioning and upgrade promise | So upgrading is not a gamble |
| ✋ Draw diagrams when the site is built | A page with a diagram loads a large script today |

## After that (1.0)

- A visual editor that saves to your Git repository.
- Dashboard screens for agent tokens and the audit log.
- Reader analytics that stay on your server.
- Sign-in with SAML, and user provisioning.
- More than one language per site.
- PDF export.

## Later, if people ask

Multiple products in one site, an interactive "try this request" panel, generated code
samples, and runtimes other than Node.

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
