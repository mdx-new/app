---
title: Versions and stability
description: How MDX.new is versioned today, what you can rely on, and what is not promised yet.
pageType: reference
---

MDX.new is at **0.x**, before 1.0. This page says what the version numbers mean today and
what you can rely on when you upgrade. It does not promise a long-term support window,
because none has been decided.

## Version numbers

Releases follow semantic versioning in intent:

- A **patch** release (0.4.1 to 0.4.2) fixes bugs and changes nothing you configure.
- A **minor** release (0.4 to 0.5) may add features and may change settings, the plugin
  API or the shape of generated files. While the project is 0.x, a minor release may
  contain breaking changes; the release notes say which.
- A **major** release (1.0) is the point where the content format and the plugin API are
  meant to stop changing in breaking ways.

Run `docs version` to see what you are running.

## What is meant to stay the same

- **Your content is plain files.** Pages are Markdown or MDX in your repository, and the
  project folder is the source of truth. Even a breaking release cannot take your pages
  away from you; see [Keep your files](./portability.md).
- **Common front matter** (`title`, `description`, `tags`, `audience`) is meant to keep its
  meaning.
- **`docs.config.json` keys** that are documented in [Settings](./configuration.md) work
  as documented for the version you run.

## What may still change

- Settings and their defaults, the command-line flags, and the shape of the files a build
  writes (such as the manifest).
- The plugin API (build hooks and components) and the design tokens.
- The dashboard's screens.

## Releases and support

Each version tag publishes a container image and a release page (see
[Host it yourself](./self-hosting.md)). There is no long-term support release and no
backport window yet: upgrade to the newest release to get fixes. Self-hosting has no licence
restriction, so an older version keeps working for as long as you run it.

## Before you upgrade

1. Read the release notes for breaking changes at your version.
2. Run `docs check` on your project with the new version.
3. Keep the previous container image until the new one has served your site.
4. `docs backup` the server's database and files before a major upgrade.
