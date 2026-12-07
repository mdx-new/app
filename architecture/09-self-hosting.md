# 09 · Self-hosting

Everything the product does can be run on your own machines, free. This page is **the design**. For what exists and how to use it, read [Host it yourself](../apps/docs/docs/self-hosting.md) and [Settings](../apps/docs/docs/configuration.md); where they differ, those are right.

Built differently from the design below (2026-12-06): the image is built from source (none is published); backup is `docs backup <folder>`, and `docs server backup`, `doctor` and `migrate` do not exist; there is no `TELEMETRY` setting because there is no telemetry; `TRUSTED_PROXIES` is a count of proxies.

## 1. Pick a shape

| I want | Use | You run |
|---|---|---|
| Public docs | **Static** | Nothing: upload `dist/site/` to any host |
| Login, private pages, Ask AI, remote MCP | **Single container** | One container, one volume |
| High availability or heavy traffic | **Scaled** | Web containers, a worker, PostgreSQL, S3-compatible storage |

Start with the smallest. Moving up does not change your content.

## 2. Static

```bash
docs build
# upload dist/site/ to GitHub Pages, Cloudflare Pages, Netlify, Vercel, S3, nginx…
```

Recipes cover each host, including redirects, headers and the `.md` addresses.

## 3. Single container

```bash
docker run -d --name docs \
  -p 3000:3000 \
  -v docs-data:/data \
  -e APP_SECRET="$(openssl rand -base64 32)" \
  -e DOCS_URL=https://docs.example.com \
  -e ADMIN_URL=https://admin.docs.example.com \
  ghcr.io/ORG/docs-server:1
```

Keep the `APP_SECRET` value somewhere safe: without it, stored keys cannot be decrypted. (Generating it inline, as above, is only for a first try.)

1. Open the admin address and enter the **setup token** printed in the container log.
2. Create a project.
3. Either create a deploy token and add `docs deploy` to your CI (recommended), or connect the repository and let the Server build.

Inside `/data`: the SQLite database, stored files and the build cache.

## 4. Scaled

```yaml
# sketch, not a finished compose file
services:
  web:
    image: ghcr.io/ORG/docs-server:1
    command: serve --role=web
    deploy: { replicas: 2 }
  worker:
    image: ghcr.io/ORG/docs-server:1
    command: serve --role=worker
  db:
    image: postgres
# plus an S3-compatible bucket
```

* Web containers keep no state. MCP is stateless under the current spec, so no sticky sessions are needed.
* Server-sent event streams need a proxy that does not buffer them.
* Server builds never run repository code. Sites that need it are built in CI and sent with `docs deploy`.

## 5. Configuration

| Variable | Meaning | Default |
|---|---|---|
| `APP_SECRET` (or `APP_SECRET_FILE`) | Encrypts stored secrets, signs cookies | required |
| `DOCS_URL`, `ADMIN_URL` | Public addresses | required; `ADMIN_URL` defaults to `DOCS_URL` with a warning |
| `DATABASE_URL` | `postgres://…` | SQLite in `/data` |
| `STORAGE_URL` | `s3://bucket?…` | files in `/data` |
| `SMTP_URL`, `MAIL_FROM` | Needed for magic links and invitations | none (those features off) |
| `OIDC_PROVIDERS_FILE` | Sign-in providers | none |
| `TRUSTED_PROXIES` | Which proxies may report the client address | none |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_FILE`, `GITHUB_WEBHOOK_SECRET` | Build from GitHub ([setup guide](../apps/docs/docs/connect-a-repository.md)) | none (feature off) |
| `GITHUB_API_URL` | For GitHub Enterprise Server | `https://api.github.com` |
| `ALLOW_LOCAL_REPOS` | Let projects use a repository on the server's own disk | `false` |
| `TELEMETRY` | Anonymous usage statistics | `off` |

Model keys are set per project in the admin screen, or by variable for scripted installs.

## 6. Behind a proxy or under `/docs`

* Recipes for nginx, Caddy, Traefik and Cloudflare.
* Serving under a path of your main site (`example.com/docs`) is supported for **static** output. For private docs, use a **separate hostname**: sharing an origin with your product means that a script flaw in the docs can reach your product. Mintlify's December 2025 disclosure included cross-site scripting on customers' own domains ([research/01](../research/01-platform-profiles.md)).

## 7. Backups

| What | How | Needed to restore |
|---|---|---|
| Git repository | Your normal Git hosting | All content |
| Database | `docs server backup` (SQLite online backup) or `pg_dump` | Accounts, history, settings |
| Stored files | Copy the volume or bucket | Optional: one rebuild recreates the current site |
| `APP_SECRET` | Your secret manager | Without it, stored keys must be re-entered |

Test a restore before you need one. `docs server doctor` checks that database, storage and secret agree.

## 8. Upgrading

* Read the release notes; pull the new tag; restart.
* The Server backs up SQLite, then runs migrations at start. With several instances, run `docs server migrate` first.
* Migrations only add within a major version, so rolling back one minor version works.
* Each major release gets at least 18 months of security fixes after the next (the product's proposed LTS).

## 9. Air-gapped and offline

* No outbound connection is required: fonts and scripts are bundled, no update check, telemetry off.
* Ask AI works with a local model through any OpenAI-compatible server.
* Magic links need an internal mail server; otherwise use OIDC or the site password.
* `docs bundle --offline` gives agents and developers the docs, index and MCP server as one folder. It requires Node on the target machine. A single executable is worth testing later.

**The bundle can contain private pages.** It is built for one set of audiences, named in its manifest, and should be shared accordingly.

## 10. Sizing and health

These are **targets, not measurements**: under 256 MB idle memory; 1 CPU and 1 GB is a comfortable start for a few thousand pages without server builds; server builds of large sites need about 2 GB more while running.

`/healthz` (process alive), `/readyz` (database and storage reachable), structured logs to standard output, optional OpenTelemetry. The container runs as a non-root user with a read-only filesystem except `/data` and temporary space.

## 11. What Cloud adds

Only operations: hosted builds, a global CDN, custom domains and certificates, per-tenant isolated origins, preview hosting, billing, support and compliance paperwork. No feature in this document is Cloud-only. Custom domains and certificates when self-hosting are your proxy's job, with recipes.

> The settings design screen says "HTTPS is set up automatically" for custom domains. That is true of Cloud only; self-hosted copy should say the proxy handles certificates.
