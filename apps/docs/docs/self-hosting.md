---
title: Host it yourself
description: Publish a static site, or run the server with Docker, and keep it backed up.
pageType: how-to
---

Everything MDX.new does can run on your own machines. There is no paid edition and no licence
key.

## Which setup do you need?

| You want | Use | You run |
| --- | --- | --- |
| Public documentation | A static site | Nothing. Upload a folder to any web host |
| Sign-in, private pages, the Ask box, server-side search, MCP over the web | One container | One program and its data folder |
| More traffic, or no single point of failure | Several containers | Web containers, a worker, PostgreSQL and S3 storage |

Start with the smallest. Moving up does not change your pages.

## A static site

```bash
docs build
```

Upload the `dist/site` folder to GitHub Pages, Cloudflare Pages, Netlify, S3, nginx or any
other web host. The build includes search, Markdown copies of your pages and `llms.txt`.
Step-by-step recipes are in [Put a static site online](./hosting.md).

- **Moved pages.** The build writes a `_redirects` file, which Netlify and Cloudflare Pages
  read, and also a small "this page moved" page for hosts that do not.
- **Under a path**, such as `example.com/docs`: set `"basePath": "/docs"` in
  `docs.config.json`, or pass `--base /docs` to `docs build`.
- **Private pages are left out.** A static host cannot check who is reading, so pages with an
  audience are not written at all.

> [!NOTE]
> The command-line tool is not published to a package registry yet. From a copy of the
> MDX.new source code, run `pnpm cli build --root /path/to/your/project` wherever this guide
> says `docs build`.

## The server, with Docker

You need Docker with Compose, and a copy of the MDX.new source code. There is no published
image yet, so the first start builds one; allow a few minutes and about 1 GB of disk.

```bash
cp .env.example .env
openssl rand -base64 32     # paste the result into .env as APP_SECRET
docker compose up -d
docker compose logs docs    # find the line with the setup token
```

Open `http://localhost:3000/_studio/setup`, enter the token and create your account.

> [!WARNING]
> Save `APP_SECRET` in a password manager now. It encrypts the keys and tokens the server
> stores. If you lose it, you must enter them all again.

### Publish your documentation

Either way works, and you can change later.

- **From your computer or your CI service** (recommended): create a project and a *deploy
  token* in the dashboard, then run:

  ```bash
  export DOCS_SERVER_URL=https://admin.example.com
  export DOCS_PROJECT=<project id>
  export DOCS_TOKEN=<deploy token>
  docs deploy
  ```

- **Let the server build** from your repository: see
  [Connect a repository](./connect-a-repository.md).

## Put it on the internet

Four things change from the trial above.

1. **Use two addresses**, one for readers and one for the dashboard. Then a script injected
   into a documentation page cannot act as an administrator.
2. **Add HTTPS** with a reverse proxy: a small web server that receives requests and passes
   them on. Ready-made files are in `deploy/proxy/` for
   [Caddy](https://caddyserver.com) and [nginx](https://nginx.org).
3. **Set up email.** Sign-in links and invitations are sent by email. Without `SMTP_URL`
   nobody can sign in again once their session ends, including you.
4. **Let only the proxy reach the server.** If the proxy runs on the same machine, set
   `HOST_PORT=127.0.0.1:3000`.

```ini title=".env"
DOCS_URL=https://docs.example.com
ADMIN_URL=https://admin.example.com
TRUSTED_PROXIES=1
HOST_PORT=127.0.0.1:3000
SMTP_URL=smtp://user:password@smtp.example.com:587
MAIL_FROM=docs@example.com
```

Then run `docker compose up -d` again.

`TRUSTED_PROXIES` is the number of proxies in front of the server. It tells the server it may
believe them about the reader's address, which limits like "20 questions every 10 minutes"
depend on. Leave it at `0` if readers connect to the server directly, because otherwise they
could claim any address they like.

### More projects and previews

The first project is served at `DOCS_URL`. Further projects are served at
`<project>.docs.example.com`, and pull-request previews at
`<preview>--<project>.docs.example.com`. Both need a wildcard DNS record and a wildcard
certificate for `*.docs.example.com`. A project can also have its own domain, set in its
settings.

## PostgreSQL

SQLite, the default, is one file and needs no care. Use PostgreSQL if you run several
containers or already look after one.

```bash
openssl rand -hex 24        # paste into .env as POSTGRES_PASSWORD
docker compose -f compose.yaml -f deploy/compose.postgres.yaml up -d
```

To use a PostgreSQL you already have, set `DATABASE_URL` and use only `compose.yaml`.

Changing from SQLite to PostgreSQL does not move your data. Decide before you start, or plan
to set up again and republish.

## S3 storage

By default, published files are kept in the data folder. Any S3-compatible service works
instead:

```ini title=".env"
STORAGE_URL=s3://my-bucket/docs?endpoint=https://s3.example.com&region=auto
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
```

## Several containers

Run the same image twice or more with `ROLE=web`, and once with `ROLE=worker`, which does the
background work such as building from repositories. All of them need the same `APP_SECRET`,
PostgreSQL and S3 storage. Web containers keep nothing between requests, so no "sticky"
load balancing is needed.

> [!NOTE]
> This shape is designed for but has not been load-tested. When you upgrade, start one
> container first so it can update the database, then the rest.

## Backups

Your pages are safe in your Git repository. A backup of the server saves accounts, settings,
history and the published files.

```bash
docker compose exec docs docs backup /data/backups/2026-01-31
docker compose cp docs:/data/backups/2026-01-31 ./my-backup
```

The command can run while the server is working, and refuses to overwrite a folder that has
something in it. Keep the copy somewhere other than this machine, and keep `APP_SECRET`
separately.

With PostgreSQL, also dump the database. With S3, turn on versioning for the bucket.

```bash
docker compose -f compose.yaml -f deploy/compose.postgres.yaml exec -T db \
  pg_dump -U docs docs > my-backup.sql
```

### Restore

Stop the server, copy the backup into the data volume, and start again.

```bash
docker compose stop docs
docker compose run --rm --no-deps -v "$PWD/my-backup:/restore:ro" docs sh -c \
  'rm -f /data/docs.sqlite-wal /data/docs.sqlite-shm && cp /restore/docs.sqlite /data/ && cp -R /restore/blobs /data/'
docker compose start docs
```

Try a restore once before you need one.

## Upgrade

There are no numbered releases yet. Take a backup, get the newer source code, and rebuild:

```bash
docker compose up -d --build
```

The server updates its database when it starts.

## Check that it is healthy

| Address | Answers |
| --- | --- |
| `/healthz` | The program is running |
| `/readyz` | The database and file storage can be reached |

Logs are written to standard output, one JSON record per line.

## What leaves your server

Nothing, unless you set it up. There is no telemetry, update check or licence server. The only
outgoing connections are the ones you configure: your mail server, sign-in provider, GitHub or
Git host, S3 storage and AI model.

Every setting is listed in [Settings](./configuration.md).
