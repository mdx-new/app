# Deploy

Files for running MDX.new on your own machines. The full guide, written for people who have
not done this before, is [Self-hosting](../apps/docs/docs/self-hosting.md).

| File | What it is |
|---|---|
| [`Dockerfile`](Dockerfile) | The server image |
| [`../compose.yaml`](../compose.yaml) | One container with SQLite: `docker compose up -d` |
| [`compose.postgres.yaml`](compose.postgres.yaml) | Adds PostgreSQL to the file above |
| [`proxy/Caddyfile`](proxy/Caddyfile) | HTTPS with Caddy |
| [`proxy/nginx.conf`](proxy/nginx.conf) | HTTPS with nginx |

You do not need any of this for a public documentation site: `docs build` writes a folder of
plain files that any static host can serve.
