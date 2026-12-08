---
title: Write a plugin
description: A small module in your project that changes pages, adds pages, or writes extra files during the build.
pageType: how-to
---

A plugin is a module in your own project that the build runs. It can change a page as it is
drawn, add pages that are not files, or write extra files into the site. It works on the
document tree, so what it changes appears on the website, in the Markdown copies, in search
and to agents alike.

## Turn one on

List it in `docs.config.json`, as a path inside your project that starts with `./`:

```json title="docs.config.json"
{ "plugins": ["./plugins/support-link.ts"] }
```

A plugin is code, so an untrusted build (a fork's pull request) does not run it. The build
says so and carries on without it.

## What a plugin is

```ts
import type { DocsPlugin } from '@mdxnew/engine';

export default {
  name: 'support-link',
  apiVersion: 1,
  transformPage(tree, page) {
    return tree;
  },
} satisfies DocsPlugin;
```

This is version 1 of the API, and `apiVersion: 1` is part of the contract. A plugin may use
any of three hooks:

| Hook | Called with | Returns | For |
| --- | --- | --- | --- |
| `transformPage` | Each page's tree and `{ route, version, source, title }` | The tree, changed | Editing pages |
| `pages` | `{ root }`, the project folder | A list of pages | Pages that are not files |
| `files` | `{ pages }`, every page as `{ route, version, source, title }` | A list of files | Feeds, extras |

## Changing a page

The tree is plain data, so a plugin returns a changed copy instead of editing it in place.
Every node has a `type`; a paragraph holds text children.

```ts
import type { Node } from '@mdxnew/content-model';
import type { DocsPlugin } from '@mdxnew/engine';

export default {
  name: 'review-note',
  apiVersion: 1,
  transformPage(tree, page) {
    if (page.route === '/') return tree;
    const note: Node = {
      type: 'paragraph',
      children: [{ type: 'text', value: `This page belongs to ${page.version}.` }],
    };
    return { ...tree, children: [...tree.children, note] };
  },
} satisfies DocsPlugin;
```

## Adding a page

A generated page needs a version id (`latest` in a project that has no versions), a key
(its address and its place in the sidebar), where it pretends to come from, a title and its
tree.

```ts
pages() {
  return [
    {
      version: 'latest',
      key: 'changelog',
      source: 'CHANGELOG.md',
      title: 'Changelog',
      tree: {
        type: 'root',
        children: [
          {
            type: 'heading',
            depth: 1,
            id: 'changelog',
            children: [{ type: 'text', value: 'Changelog' }],
          },
          { type: 'paragraph', children: [{ type: 'text', value: 'What changed, newest first.' }] },
        ],
      },
    },
  ];
}
```

## Writing a file

File paths start with `/` and are served from the site's root. This one lists every page:

```ts
files({ pages }) {
  const lines = pages.map((one) => `${one.route}  ${one.title}`);
  return [{ path: '/pages.txt', content: `${lines.join('\n')}\n`, type: 'text/plain; charset=utf-8' }];
}
```

## Things to know

- A plugin runs on every build: keep it fast, and do not do work that a cache would do better.
- It sees one page at a time in `transformPage`; use `files` for something that needs the
  whole list.
- Version 1 is small on purpose. There are no remark or rehype plugins and no server
  adapters yet; ask for what you need.
- A mistake in a plugin stops nothing silently: the page's content is what comes out, and
  `docs check` shows the result.
