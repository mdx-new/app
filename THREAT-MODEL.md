# Threat model

What MDX.new protects, who might attack it, and what is done about each. It describes the
code as it is today; where something is planned but not built, it says so. Report a problem
through [SECURITY.md](./SECURITY.md), never in a public issue.

This is a summary of `architecture/08-permissions-and-security.md`, kept in step with it.

## The two shapes

The same codebase runs in two shapes, and they do not carry the same risk:

| Shape | What runs | Who is exposed |
| --- | --- | --- |
| **Static build** (`docs build`) | A build on your machine or in CI, then plain files on any host | Only the readers of the files you publish |
| **Server** (`docs serve`) | One Node process serving published sites, the dashboard and the API, with a database | Every reader on the internet, plus the people who sign in |

A repository is content, but it is content someone else may have written. Every rule below
starts from that.

## What is worth stealing or breaking

- **Private documentation**: pages, blocks, files, search results and Markdown copies that
  only some readers may see.
- **Credentials**: `APP_SECRET`, model provider keys, repository credentials, deploy and
  agent tokens, sign-in provider secrets.
- **People's data**: sign-in identities, the feedback board's pseudonymous voter cookie,
  stored assistant conversations (off unless asked for, redacted, removed after 30 days).
- **Integrity**: the live site must not be replaced by a failed build, and a change an agent
  proposed must not reach a branch without a person's decision.

## Who might be asking

| Actor | What they may do |
| --- | --- |
| Anonymous reader | Read public pages of a published site |
| Reader with an audience | Read the pages their email, domain, provider or password grants |
| Member (`viewer`, `reviewer`, `admin`) | Read; decide on changes; manage settings and tokens |
| Agent with a token | Act on one project, as far as its scopes reach, with a person deciding on its proposals |
| Repository author | Write the code and content that gets built - possibly hostile |
| Operator | Hold the machine, the environment and the secrets |
| Dependency author | Code in the supply chain |

## Trust boundaries

1. **Reader's browser to the server.** The reader is not trusted; the server decides what each request may see.
2. **Server to the repository.** The repository is untrusted input: no hooks, no submodules, no symbolic links out of it, data mode only.
3. **Server to GitHub (or another host).** Installation tokens are short-lived and narrow; webhooks are signature-checked.
4. **Server to a model provider.** A page's content goes only when the assistant or an agent is asked to use it; the key never leaves the server.
5. **Build process to the machine.** A build may run your code on your machine (plugins, components), so it is marked trusted or not, and a server build never is.

## Threats and what is done

| Threat | Mitigation |
| --- | --- |
| Server-side code execution through MDX | Content is data mode: nothing in a page is ever run. Server builds run no repository code at all |
| Cross-site scripting | Sanitised HTML, an allowlist of tags and attributes, a strict CSP, and the dashboard on its own origin |
| Account takeover through SSO | Only operator-defined providers; no implicit account linking |
| First visitor claims a fresh install | A one-time setup token, printed in the server log |
| Token or credential theft | Tokens are hashed, model keys and repository credentials encrypted with `APP_SECRET`; never returned by the API |
| Forged webhooks | The GitHub signature is checked and repeats are ignored |
| Server tricked into calling internal addresses | Outbound addresses are set by admins; the build's fetches are limited |
| Malicious bundle upload | A deploy token, path validation against a manifest of fingerprints, and size limits |
| Malicious repository | Hooks, submodules and symlinks out of the folder are off or refused; server builds are data mode |
| Cross-project access | Every query is project-scoped; tests run with two projects |
| Cost or denial attack on the assistant | Rate limits, a monthly cap, a step and token budget, and abstaining before the model is called |
| Slow regular expressions | A linear-time engine for `grep`, and the project's own patterns are tested for backtracking |
| Secrets pasted by an agent into a proposal | Proposals are scanned for keys and tokens, and the finding is redacted before it is stored |
| An agent copying restricted text into a public page | A per-run ledger of what it read; the proposal is flagged and needs an explicit confirmation |
| A stale proposal overwriting newer work | Accepting refreshes the checkout and refuses a change that no longer applies |
| Local Studio reached by a web page | Bound to `127.0.0.1`, with `Host` and `Origin` checks |
| Open redirects and unbounded request bodies | Public forms cap the body and only redirect to a path on this site |
| Prompt injection through page content | The agent has no publish path: it proposes, a person decides |
| Supply chain | Few dependencies, a lockfile, a checked dependency list, and a CycloneDX SBOM (`pnpm run sbom`) |

**Planned, not built:** an external security review of Server mode, signed container images
with provenance, and the SAML side of enterprise sign-in.

## Assumptions and limits, stated plainly

- The machine, the environment and `APP_SECRET` are the operator's: a compromised host is out of scope.
- HTTPS ends at a reverse proxy the operator configures; the server trusts forwarded addresses only from the proxies named in its settings.
- The server assumes one process per database. Locks around a project's working copy are in-process, so several server processes on one data folder are not a supported setup.
- Running code examples during a build is **not** a sandbox: it is a timeout, a fresh folder and a small environment. It is off by default, never runs in a server build or an untrusted one, and is documented as a guard against accidents.
- Denial of service by volume is not defended beyond rate limits.
- The importer commands read a folder you point them at; they never execute the source project's code, and they refuse paths and links that leave it.

## Out of scope

- Attacks that need an already-compromised server, database, operator machine or `APP_SECRET`.
- Misconfigured deployments, such as a proxy that strips the security headers.
- Vulnerabilities in the tools of the surrounding system (your Git host, your reverse proxy, your model provider), except where MDX.new's own handling of them is wrong.

## Keeping this honest

This model is a document, not a proof. Every mitigation in the table is meant to have a test
in this repository; if you find one that does not hold, that is exactly the report we want.
