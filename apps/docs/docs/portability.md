---
title: Keep your files, or take them somewhere else
description: What is in an MDX.new project, how to build it for any host, and how to leave with everything intact.
pageType: explanation
---

Your documentation is a folder of ordinary files in your own repository. MDX.new reads that
folder; it never hides your content in a database or a proprietary format. This page says
exactly what the folder holds, and what happens if you decide to leave.

## What is in the project folder

| File or folder | What it is |
| --- | --- |
| `docs/` | Your pages: Markdown or MDX, in folders, each folder's order in an optional `_meta.json` |
| `docs.config.json` | Name, description, address, navigation extras, analytics and feature switches |
| `theme.json` | Colours, fonts, appearance and layout, when you have customized them |
| `redirects.txt` | One rule per line, `old-address new-address` |
| `components/` | Your own components, if any, drawn at build time |
| `openapi/` | API description files, if you publish an API reference |
| `assets/`, `images/` | Pictures, diagrams and files your pages link to |

Everything is text a person can read, diff and change with any editor. There is no lock file
for your content and no export step, because there is nothing to export from: the folder
*is* the project.

## Build it, and host it anywhere

```bash
docs build
```

writes a complete static site to `dist/site`: plain HTML, CSS, JavaScript and your files,
with no server and no framework in the browser. Upload it to any static host - the recipes
for GitHub Pages, Cloudflare Pages, Netlify, Vercel, S3 and nginx are in
[Put a static site online](./hosting.md).

The same output works from a USB stick or a shared drive, opened as files.

## A bundle for agents, or for an offline machine

```bash
docs bundle
```

writes one folder that works on its own: the static site, every public page as Markdown,
a search index and a README that explains it. It is made for air-gapped machines and for
coding agents that read files rather than a website.

## Backing up a running server

A server keeps its project settings, releases, feedback and usage records in a database.
`docs backup <folder>` copies the database and the stored files into one folder, with
instructions to restore them. Your documentation itself is still in Git; the backup is for
the server's own data.

## What is specific to MDX.new

Your Markdown is ordinary Markdown, and the callout syntax (`> [!NOTE]`) is the one GitHub
also understands. A few things are ours, and another tool will not read them:

- **MDX components** such as `<Tabs>` and `<Tab>`, used in pages that ask for them.
- **Front matter fields** beyond `title` and `description` (`audience`, `since`, `toc`,
  `search`, `pageType`, …). Unknown fields are ignored by other tools, not fatal.
- **`_meta.json`** for sidebar titles and order, and **`docs.config.json`** and
  **`theme.json`** for the site's settings.

If you leave, your pages stay as they are; only those extras need replacing. There is no
"export" command because the project folder already is the export.

## Coming the other way

To bring an existing MkDocs or Material for MkDocs project in, see
[Import a MkDocs site](./import-a-site.md).
