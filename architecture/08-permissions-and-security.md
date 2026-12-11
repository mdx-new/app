# 08 · Permissions and security

The worst failure for this product is a private page showing up where it should not. The second worst is someone running code on a server. This document is organized around preventing both.

## 1. Who can be asking

| Principal | How identified | Gets |
|---|---|---|
| **Visitor** | nothing | Public content |
| **Reader** | session (password, magic link, OIDC; later SAML, JWT) | Public plus granted audiences |
| **Member** | session | A project role; reads every audience of that project |
| **Token** | bearer token | Listed scopes and audiences, until expiry |
| **Agent** | internal, acting for a member | The overlap of agent limits and that member's rights |

Readers and members are separate ideas. Giving a customer read access never creates an editor.

## 2. Member roles

Each role includes the ones above it in this table.

| Role | Adds |
|---|---|
| **Viewer** | See the dashboard, releases, previews |
| **Editor** | Edit on branches, run builds, open pull requests, run agent tasks |
| **Reviewer** | Verify blocks, **publish**, roll back |
| **Admin** | Members, reader access, tokens, repository, model key, settings |
| **Owner** | Delete or transfer the project, export all data |

Agents are never members and can never hold publish rights. No setting changes that.

Optional per project: "verification needs a second person", so nobody verifies their own edit.

## 3. One decision function

```
authorize(principal, action, resource) → allow | deny(reason)
```

* A pure function in `access-policy`, with no database calls, so every combination can be tested.
* **Deny by default.** A route or tool without a declared policy fails a test.
* Content access is a label comparison: the viewer may read if the item is public, or the viewer's audiences include any audience on the item.
* Rules come from the repository (who a page is *for*); membership comes from the database (who a person *is*).

## 4. How content rules are written

```jsonc
// docs/partners/_meta.json
{ "title": "Partner guides", "audience": ["partner", "staff"] }
```
```yaml
# front matter of one page: may only narrow its folder
audience: [staff]
```
```mdx
<Audience only="staff">Escalate to the on-call channel.</Audience>
```

All three are plain data, so the build can prove which content has which label without running anything (product question T4).

## 5. Every place private content could leak

The access-propagation test builds a fixture with a unique secret word on a private page, then searches **every one of these** for it. Any hit fails the build.

| Surface | Protection |
|---|---|
| Page HTML and `.md` | Checked before sending; per-audience variants |
| Images and files | Labelled like the pages that use them |
| Navigation, breadcrumbs, previous/next | Built per variant; titles are content |
| Search results and spelling suggestions | Partitioned index ([04 §9](04-content-architecture.md)) |
| Assistant | Retrieval requires a reading scope |
| MCP tools and resource lists | Same scope; private cache marking |
| `llms.txt`, sitemap, social cards, RSS | Public only, or generated for the caller |
| Static `site/` output | Contains no private files at all |
| Redirects and error pages | No private titles; unknown and forbidden look the same |
| HTTP caches and CDNs | `Cache-Control: private, no-store` on anything non-public |
| Logs, analytics, search-gap reports | No page text; reports are member-only |
| Build previews | Members only by default |
| **Rollback** | An old release carries old rules. Rolling back lists pages that would become **more visible** and requires confirmation |

**What we cannot protect, and must say:** anyone who can read the Git repository can read every page in it. A public repository cannot hold private documentation.

Rule from the roadmap: **no private-content feature ships before all of this passes.**

## 6. Running code safely

| Situation | Policy |
|---|---|
| Your laptop or your CI | Your code, your machine. Normal trust |
| Fork pull request in CI | Data mode; no secrets in the job |
| Server builds your repository | **Always data mode**, in a separate process with no secrets and time and memory limits |
| Repository code on a server (not built) | Would need a separate container with no network and read-only inputs |
| Studio, agents, Cloud tenants' web edits | Data mode, always |
| Serving a request | Never compiles or evaluates content |

Node's permission model and `vm` module are **not** security sandboxes (Node's own documentation says the permission model "does not protect against malicious code"). Isolation must come from the operating system: container or microVM (product question T8).

## 7. Secrets

* Model keys, repository credentials and SSO client secrets are encrypted (AES-256-GCM) with a key supplied from outside the database, with a version number so it can be rotated.
* API tokens are shown once and stored only as hashes.
* Secrets are never returned by the API, never logged, never passed to a build or to a model.

## 8. Browser security

* **Two hostnames recommended:** `docs.example.com` for readers and `admin.docs.example.com` for Studio and management. Repository authors can add custom scripts to the docs; those must not be able to act as a signed-in admin. A single hostname works, with a startup warning.
* Session cookies are host-only, `HttpOnly`, `Secure`, `SameSite=Lax`; never shared with a parent domain or your product's app.
* Strict Content-Security-Policy with hashes for the few inline scripts (including the theme script that prevents a flash). Custom scripts and analytics domains are declared in config and added to the policy.
* Uploaded and imported SVG and HTML are sanitized.

## 9. Threat model summary

| Threat | Mitigation |
|---|---|
| Server-side code execution through MDX | [Content modes](04-content-architecture.md); §6 |
| Cross-site scripting | Data mode, sanitizing, CSP, separate admin origin |
| Account takeover through SSO | Operator-defined providers only; no implicit account linking; pinned, tested auth library |
| First visitor claims a fresh install | One-time setup token printed in the server log |
| Token or repository credential theft | Hashed or encrypted; short-lived, narrow installation tokens |
| Forged webhooks | Signature check, replay table |
| Server tricked into calling internal addresses | Only admins set outbound URLs; build-time URL fetches (remote OpenAPI) use an allowlist |
| Malicious bundle upload | Deploy token, path validation, size limits, fingerprint check |
| Malicious repository | Hooks and submodules off; builds isolated |
| Cross-project access | `project_id` required by every query; tests with two projects |
| Cost or denial attack on the assistant | Limits and caps; abstain before calling the model |
| Slow regular expressions | Linear-time engine for `grep` |
| Local Studio reached by a web page | Bind to `127.0.0.1`, random session token, check `Host` and `Origin` |
| Supply chain | Few dependencies, lockfile, SBOM, signed images, provenance |
| Prompt injection | [07 §6](07-agents.md) |

Before Beta: a public threat model, `SECURITY.md`, `security.txt`, and an external review of Server mode.
