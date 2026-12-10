---
title: Put a static site online
description: Recipes for GitHub Pages, Cloudflare Pages, Netlify, Vercel, S3 and nginx, at the root or under a path.
pageType: how-to
---

`docs build` writes a finished website into `dist/site`. It is plain HTML, CSS, JavaScript and
images, with no server needed, so any web host that serves files can serve it. This page gives
the recipe for the common ones.

If you want sign-in, private pages, the Ask box or server-side search, host the server instead:
see [Host it yourself](./self-hosting.md).

## What the build writes

| File | Read by | What it is |
| --- | --- | --- |
| `index.html`, folders, `404.html` | Every host | The pages |
| `_assets/`, `_docs/` | Every host | Styles, scripts, fonts, search index. Folder names start with an underscore |
| `_headers` | Netlify, Cloudflare Pages | Security headers, including a strict Content-Security-Policy |
| `_redirects` | Netlify, Cloudflare Pages | One line per moved page, written only when you have redirects |
| `.nojekyll` | GitHub Pages | An empty file that stops Jekyll from hiding the underscore folders |
| `sitemap.xml`, `robots.txt` | Search engines | Where every page is |
| `llms.txt`, `*.md`, `skill.md`, `AGENTS.md` | Coding agents | The same pages, for machines |

A host that does not read `_headers` or `_redirects` still gets everything else. Moved pages
also get a small "this page moved" page, which works anywhere.

> [!NOTE]
> The command-line tool is not published to a package registry yet. From a copy of the MDX.new
> source code, run `pnpm cli build --root /path/to/your/project` wherever this page says
> `docs build`.

## Before you upload

Check the finished site on your own machine. `docs preview` serves `dist/site`, and the same
addresses work after upload:

```bash
docs build
docs preview
```

Three things are worth opening by hand: the home page, a page deep in the sidebar, and an
address that does not exist (you should get your 404 page).

## The same files from the same source

Two builds of the same pages write the same bytes, so you can check a published site by
rebuilding it. The one thing a build normally takes from the clock is the time in
`dist/bundle/manifest.json` (the server reads it) and the expiry date in
`/.well-known/security.txt`. Set `SOURCE_DATE_EPOCH` — whole seconds since 1970, the
convention reproducible builds use — to fix both:

```bash
SOURCE_DATE_EPOCH=1767225600 docs build
shasum dist/bundle/manifest.json   # the same on every machine, every run
```

A value that is not a whole number of seconds stops the build with an error, rather than
quietly writing a site that cannot be compared with the next one. No other part of the
output depends on the clock: pages, styles, the search index and the Markdown copies all
follow the content, so an unchanged page keeps its fingerprint.

## The same site under a path

If the site lives at `example.com/docs` rather than `example.com`, set the path in
`docs.config.json` before building, or pass it to the build:

```json title="docs.config.json"
{ "basePath": "/docs" }
```

```bash
docs build --base /docs
```

The flag is useful in CI, where the deployment knows the path. Every link, style, script and
search address gets the prefix. Without it the pages load with no styles on the real host,
even though they look right on your machine.

## GitHub Pages

1. Build: `docs build --root apps/docs` (or your project).
2. Upload the contents of `dist/site` to the branch GitHub Pages serves (`gh-pages`), or use
   the workflow below.
3. In the repository: **Settings → Pages**, choose the source, and set a custom domain if you
   have one.

The `.nojekyll` file in the build is what makes the `_assets` and `_docs` folders work: without
it GitHub runs Jekyll, which ignores every folder starting with an underscore, and the site
loads with no styles or search.

A project site is served at `https://<user>.github.io/<repository>/`, so set
`"basePath": "/<repository>"` first. A user or organization site
(`https://<user>.github.io`) needs no path.

A workflow that builds and deploys on every push, once the project is on GitHub (set
**Settings → Pages → Source** to *GitHub Actions* first). The action versions below are the
ones current when this was written; check them if GitHub reports an old one:

```yaml title=".github/workflows/docs-pages.yml"
name: docs-pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: github-pages
    steps:
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with:
          node-version: 26
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm cli build --root apps/docs
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: apps/docs/dist/site
      - uses: actions/deploy-pages@v4
```

## Cloudflare Pages

Build command `docs build` (or `pnpm cli build`), output directory `dist/site`. Cloudflare
reads `_headers` and `_redirects`, so the security headers and moved pages work with nothing
else to do. Set the branch and the build system in the Pages project settings.

## Netlify

Build command `docs build`, publish directory `dist/site`. Netlify reads both `_headers` and
`_redirects`. The same settings as a file:

```toml title="netlify.toml"
[build]
  command = "docs build"
  publish = "dist/site"
```

## Vercel

Choose the static framework preset or "Other", build command `docs build`, output directory
`dist/site`. Vercel does not read `_headers` or `_redirects`; if you want the headers or
redirects there, write them in `vercel.json`:

```json title="vercel.json"
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" }
      ]
    }
  ]
}
```

## Amazon S3 and CloudFront

```bash
aws s3 sync dist/site s3://my-bucket/ --delete
```

For a bucket served directly as a website: turn on static website hosting with index document
`index.html` and error document `404.html`.

For CloudFront in front of a private bucket: set the default root object to `index.html`, and
add a custom error response that sends 404 to `/404.html` with a 404 code.

S3 does not read `_headers` or `_redirects`. Add the headers at CloudFront (a response headers
policy), and keep the generated "this page moved" pages, which is what a reader gets without
`_redirects`.

Upload with the right types: `aws s3 sync` guesses from the file name, which is correct for
everything the build writes.

## nginx

```nginx
server {
  listen 80;
  server_name docs.example.com;
  root /var/www/docs;
  index index.html;

  # Clean addresses: /guide/install serves /guide/install/index.html
  location / {
    try_files $uri $uri/ $uri.html =404;
  }

  error_page 404 /404.html;

  # The headers from _headers, written out.
  add_header X-Content-Type-Options nosniff always;
  add_header Referrer-Policy strict-origin-when-cross-origin always;
  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" always;

  # Only needed under a path: set basePath first.
  # location /docs/ { alias /var/www/docs/; try_files $uri $uri/ $uri.html =404; }
}
```

Copy `dist/site` to `/var/www/docs`. nginx does not read `_redirects`; the generated moved
pages cover it.

## After you upload

- Open the home page and one deep page. Styles, fonts and search should all work.
- Open an address that does not exist. You should get your 404 page, not the host's.
- If you have redirects, open one old address and check it lands on the new page.
- If you chose a host that reads `_headers`, check the response headers once:
  `curl -I https://your.site/` should show `Content-Security-Policy`.
