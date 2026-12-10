---
title: Settings
description: Every server setting and every option in docs.config.json, theme.json and front matter.
pageType: reference
---

There are two kinds of settings. **Server settings** are about the machine the server runs on.
**Site settings** are files in your project, next to your pages, and travel with them.

## Server settings

Set these as environment variables, or in a `.env` file used by Docker Compose and `pnpm dev`.
A blank value means "not set". If something is wrong, the server stops at start and says what
to change. `.env.example` lists them all.

### Required

| Setting | What it is |
| --- | --- |
| `APP_SECRET` | Encrypts stored keys and signs cookies. At least 32 characters: `openssl rand -base64 32` |
| `APP_SECRET_FILE` | Instead of `APP_SECRET`: a file that contains it, for Docker or Kubernetes secrets |

### Addresses and network

| Setting | What it is | Default |
| --- | --- | --- |
| `DOCS_URL` | Where readers open the documentation | `http://localhost:3000` |
| `ADMIN_URL` | Where you open the dashboard. Use a different hostname in production | same as `DOCS_URL` |
| `PORT` | The port the server listens on | `3000` |
| `HOST` | The network address it listens on | `0.0.0.0` |
| `TRUSTED_PROXIES` | How many reverse proxies are in front of the server | `0` |

### Email

| Setting | What it is | Default |
| --- | --- | --- |
| `SMTP_URL` | Mail server for sign-in links and invitations: `smtp://user:password@host:587` | none |
| `MAIL_FROM` | The sender address | `docs@` your docs hostname |
| `MAIL_TO_LOG` | Write sign-in links to the log instead. Only on a private test machine | `false` |

### Data

| Setting | What it is | Default |
| --- | --- | --- |
| `DATA_DIR` | Folder for the database and files. The Docker image uses `/data` | `data` |
| `DATABASE_URL` | `postgres://user:password@host:5432/db` | SQLite in the data folder |
| `STORAGE_URL` | `s3://bucket/prefix?endpoint=https://host&region=auto` | files in the data folder |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Keys for `STORAGE_URL` | none |

### Sign-in providers

Email links always work when mail is set up. To also offer Google, Okta, Keycloak or any
OpenID Connect provider, point `OIDC_PROVIDERS_FILE` at a JSON file:

```json title="providers.json"
[
  {
    "id": "google",
    "label": "Google",
    "discoveryUrl": "https://accounts.google.com/.well-known/openid-configuration",
    "clientId": "...",
    "clientSecret": "..."
  }
]
```

Register `<ADMIN_URL>/_auth/callback/<id>` and `<DOCS_URL>/_auth/callback/<id>` with the
provider as the redirect addresses: the dashboard signs in on the admin address, while a
reader signs in on the documentation address. A provider with the id `github` uses GitHub
sign-in; it still needs a `discoveryUrl` line, which is not used.

### Building from GitHub

Set all three or none. See [Connect a repository](./connect-a-repository.md).

| Setting | What it is |
| --- | --- |
| `GITHUB_APP_ID` | The number of your GitHub App |
| `GITHUB_APP_PRIVATE_KEY_FILE` | The file with the App's private key |
| `GITHUB_WEBHOOK_SECRET` | The secret you gave the App's webhook |
| `GITHUB_API_URL` | Only for GitHub Enterprise Server. Default `https://api.github.com` |

### Advanced

| Setting | What it is | Default |
| --- | --- | --- |
| `ROLE` | `all`, `web` (answers requests) or `worker` (background work) | `all` |
| `LOG_LEVEL` | `silent`, `error`, `warn`, `info`, `debug` | `info` |
| `STUDIO_DIR` | Where the built dashboard files are | `apps/studio/dist` |
| `ALLOW_LOCAL_REPOS` | Let projects use a repository folder on the server itself. For development | `false` |

Docker Compose also reads `HOST_PORT` (the port on your machine) and `POSTGRES_PASSWORD`.

AI model keys are not server settings. Each project sets its own in the dashboard; see
[The assistant](./assistant.md).

## `docs.config.json`

The only file a project must have. Unknown names are reported as mistakes, so a typo cannot
silently change who may read a page.

| Option | What it does |
| --- | --- |
| `name` (required), `description` | The site's name and one-line summary |
| `contentDir` | Folder holding your pages. Default `docs` |
| `url` | The public address, used for sitemaps and agent files |
| `basePath` | Set when the site lives under a path, such as `/docs` |
| `language` | Language of the pages, and of `<html lang>` for the default one. Default `en` |
| `languages` | More than one language: `[{ "id": "en", "label": "English" }, { "id": "ja", "label": "日本語", "language": "ja" }]`. The first is the default and stays at the root; the others are served under their id. Leave it out for one language. See [Pages in another language](./write-pages.md#pages-in-another-language) |
| `versions` | Newest first: `[{ "id": "v2", "label": "2.x", "status": "...", "archived": false }]` |
| `audiences`, `access.default` | Names of reader groups, and who may read a page that does not say |
| `navbar`, `footer` | Links at the top and bottom of every page |
| `logo`, `favicon` | `{ "light": "...", "dark": "..." }` and an icon file |
| `socialImage` | The picture a shared link shows: a file in your project or an `https` address. Needs `url` for a local file, because scrapers only accept an absolute address |
| `css`, `js` | Your own files, added to every page |
| `editUrl` | "Edit this page" link; `{path}` becomes the file's path |
| `openapi` | API reference pages: `[{ "spec": "openapi/api.yaml", "title": "API", "path": "api" }]` |
| `analytics` | `plausible`, `ga4`, `posthog` or `segment`. Off unless you add one |
| `agents` | `copyPage`, `openIn`, `mcpUrl`, `skill` |
| `assistant` | `true` shows the Ask box on server sites |
| `print` | `true` also writes `/print.html`: every public page in one document, for printing or saving as a PDF. Off by default |
| `plugins` | Build plugins from your project |
| `code.run` | `true` runs code examples marked with `run` during the build. Off by default |
| `security.contact` | Published in `security.txt` |

## `theme.json`

Presets, colours, fonts, corner shape and layout. See
[Change how the site looks](./customize.md).

## Page front matter

The block between `---` lines at the top of a page. All of it is optional.

| Option | What it does |
| --- | --- |
| `title`, `sidebarTitle`, `description`, `icon` | Names and summary |
| `tags` | Words readers can filter search by |
| `audience` | Who may read the page |
| `since`, `until`, `deprecated` | Which versions have the page |
| `hidden`, `search` | Leave it out of the sidebar, or out of search |
| `layout` | `docs`, `wide` or `plain` |
| `toc` | `false`, or `{ "min": 2, "max": 3 }` to pick heading levels |
| `pageType` | `tutorial`, `how-to`, `reference` or `explanation` |
| `owner`, `sources` | Who looks after the page, and which code files it describes |
| `run` | `false` keeps this page's examples from being run during the build |

## `_meta.json`

Optional, one per folder, to arrange the sidebar: `title`, `icon`, `order`, `labels`,
`hidden`, `collapsed` and `audience`. Without it, pages appear in file name order.
