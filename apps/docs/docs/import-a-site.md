---
title: Import an existing site
description: Bring a MkDocs, Material for MkDocs, Mintlify, GitBook, Docusaurus, Nextra or ReadMe project into MDX.new, and read the report of what changed.
pageType: how-to
---

If your documentation is built with MkDocs, Material for MkDocs, Mintlify, GitBook,
Docusaurus, Nextra or ReadMe, one command reads your project's settings and pages and writes a
new MDX.new project. Material for MkDocs reaches end of life on **2027-05-05**, so this is the
shortest way to move without rewriting pages by hand.

Nothing in the source folder is changed or deleted. The result is a new project in another
folder, which you can read, edit and publish.

## Run the import

```bash
docs import mkdocs path/to/your-site
docs import mintlify path/to/your-site
docs import gitbook path/to/your-space
docs import docusaurus path/to/your-site
docs import nextra path/to/your-site
docs import readme path/to/your-project
```

The new project is written to `path/to/your-site-mdxnew`, beside the source. To choose the
folder yourself:

```bash
docs import mkdocs path/to/your-site --into path/to/new-docs
```

| Option | What it does |
| --- | --- |
| `--into <folder>` | Where to write the new project. Defaults to `<source>-mdxnew` |
| `--force` | Write into a folder that already has files in it. Without it, the command stops and changes nothing |
| `--json` | Print the report as JSON instead of the summary, for a script |

> [!NOTE]
> The command-line tool is not published to a package registry yet. From a copy of the MDX.new
> source code, run `pnpm cli import mkdocs ...` wherever this page says `docs import mkdocs`.

> [!NOTE]
> MkDocs, Mintlify, GitBook, Docusaurus, Nextra and ReadMe can be imported. The command says
> so if you name another tool.

## What it converts from MkDocs

| In MkDocs | In MDX.new |
| --- | --- |
| Admonitions (`!!! note`) | Callouts (`> [!NOTE]`), using the five kinds Note, Tip, Important, Warning and Caution. A type with no match becomes a note |
| Content tabs (`=== "Title"`) | A `Tabs` component. A page that uses it is saved as `.mdx` |
| Collapsible blocks (`???`) | An open callout. It no longer folds |
| Snippets (`--8<-- "file"`) | The included text, read from the page's folder or `docs/` |
| Navigation in `mkdocs.yml` | `_meta.json` in each folder, with the section title and page order. Links to other sites become navbar links |
| Theme logo and favicon | The site logo and favicon, when the files are in `docs/` |
| `extra_css` and `extra_javascript` | The `css` and `js` lists in `docs.config.json` |
| Redirects | `redirects.txt` in the new project |
| Keyboard shortcuts (`++ctrl+alt+del++`) | `<kbd>` elements |
| Critic marks, `mark`, caret and tilde | `<del>`, `<ins>`, `<mark>`, `<sup>` and `<sub>` |

`mkdocs.yml` becomes `docs.config.json`: the site name, description, address and base path,
the footer, navbar links, logo, favicon, extra CSS and JavaScript, and an edit link when
`repo_url` is set. Every other file in `docs/` is copied unchanged, hidden files included,
because MkDocs copies them too.

The page's `title` comes from the navigation, else its first level-1 heading, else its
existing front matter (in that order). A leading heading is removed from the body so the title
is not shown twice. Front matter keys that have no meaning in MDX.new are dropped.

If a page uses tabs but cannot be parsed as MDX (unusual HTML, a stray `<`), it is kept as
Markdown and its tabs become labelled sections instead. The report says which page.

Redirects come from two places. When the site was built with `use_directory_urls: false`,
every old `.html` address gets a redirect to its new route. Entries in the redirects plugin's
`redirect_maps` are carried over too.

## Links

MkDocs and a browser read links differently. MkDocs reads a Markdown link from the page's
file, while a browser reads raw HTML from the page's address. Real projects mix both, so the
importer tries both, file first, and rewrites:

- `.md` links to the page's route, such as `guide/start.md` to `/guide/start/`.
- Links to images and other files to the address where the file is served.
- Heading anchors that changed, because Python-Markdown and MDX.new make heading ids
  differently. A link to `#hello-world` may become `#héllo-world`.

When it cannot resolve a link, it leaves the link as it was and names it in the report.

## What it converts from GitBook

It reads a GitBook space as a Git Sync repository holds it: `.gitbook.yaml` (with `root:`,
and the `structure:` readme and summary file names), or a bare folder with `README.md` and
`SUMMARY.md`.

| In GitBook | In MDX.new |
| --- | --- |
| `{% hint style="info\|warning\|danger\|success" %}` | Callouts (`> [!NOTE]`, `WARNING`, `CAUTION`, `TIP`) |
| `{% tabs %}` and `{% tab title="..." %}` | A `Tabs` component. A page that uses it is saved as `.mdx` |
| `{% code title="..." %}` | The code exactly as it is, with the title as a bold line above it |
| `{% content-ref url="..." %}` | A plain link |
| `{% embed url="..." %}` and `{% file src="..." %}` | A link. A file links to the copied asset |
| `{% include "/includes/..." %}` | The included text, read from `.gitbook/includes` or `includes/` |
| `SUMMARY.md` | `_meta.json` in each folder, with the titles and the order. A `README.md` is its folder's index page |
| `.gitbook/assets` and every other file | Copied unchanged |
| Redirects in `.gitbook.yaml` | `redirects.txt` |

The project name comes from `title` in `.gitbook.yaml`, else the README heading, else the
folder name. The description comes from the README's front matter or first paragraph.
Nothing is invented: what is not written in the source is not in `docs.config.json`.

Any other `{% ... %}` block is removed but its content is kept, and the report names it. A
missing include leaves a marker in the page and is named in the report.

GitBook links to `README.md` are pointed at the folder address, and `.gitbook/assets/...`
is read from the space root, as GitBook writes it, whatever the page's folder.

## What it converts from Mintlify

It reads `docs.json` (or the older `mint.json`).

| In Mintlify | In MDX.new |
| --- | --- |
| `<Note>`, `<Info>`, `<Tip>`, `<Check>`, `<Warning>`, `<Caution>`, `<Danger>` | Callouts (`> [!NOTE]` and the other kinds) |
| `<Tabs>` and `<Tab>` | The same components |
| `<CodeGroup>` and `<Code>` | A `Tabs` group |
| `<Steps>` and `<Step>` | Numbered headings |
| `<Accordion>`, `<Expandable>` | An open callout. It no longer folds |
| `<Card>`, `<CardGroup>` | A plain list of links. The card layout is gone |
| `<Snippet file="...">` | The included text |
| `<Frame>`, `<Tooltip>`, `<Badge>`, `<Columns>`, `<ParamField>`, `<ResponseField>`, `<RequestExample>`, `<ResponseExample>` | Kept, because MDX.new has the same components |
| Navigation, tabs, groups and anchors | `_meta.json` in each folder |
| Logo, favicon, navbar and footer links | `docs.config.json`. The primary colour goes to `theme.json` |
| `redirects` | `redirects.txt` |
| OpenAPI specs | Copied to `openapi/` and named in the report; they are not drawn as an API reference yet |

Any other component is removed but its content is kept, and the report names it.

## What it converts from Docusaurus

`docusaurus.config.js` (or `.ts`, `.mjs`) is JavaScript, and the importer never runs it. It
is read as text: when `title`, `tagline`, `url` and `baseUrl` are written plainly they are
carried over, and a setting built by a function or a variable is named in the report instead
of guessed at.

| In Docusaurus | In MDX.new |
| --- | --- |
| `:::note`, `:::tip`, `:::info`, `:::warning`, `:::danger`, `:::caution` | Callouts, keeping an optional title |
| `<Tabs>` and `<TabItem value="..." label="...">` | A `Tabs` component. A page that uses it is saved as `.mdx`. A tab without a label is named by its value |
| `<CodeBlock title="...">` | The code inside, with the title as a bold line above it |
| `<DocCardList />` | Removed: the list of child pages is not generated. The report names it |
| `<Hero>`, `<BrowserWindow>` and your own components | Their content is kept, the component is removed, and the report names it |
| `<details>`, and the components MDX.new has | Kept as they are |
| `import ... from '@theme/...'` | Removed: `Tabs` and `TabItem` are built in |
| `sidebars.js` | `_meta.json` in each folder, with the category titles and the page order |
| `sidebar_position` and `_category_.json` | The page order, when the sidebar is not a plain list |
| `slug` in the front matter | The page's address: the file moves to the slug's path, and links to the page follow |
| `static/` and the images in `docs/` | Copied unchanged. A file in `static/img/logo.png` stays at `/img/logo.png` |
| `redirects` in the client-redirects plugin | `redirects.txt` |

Front matter keeps `title`, `description` and `tags` (a tag written as an object keeps its
label). Docusaurus-only keys such as `id`, `slug`, `sidebar_label`, `sidebar_position`,
`sidebar_class_name` and `draft` are dropped and named in the report. A page marked
`draft: true` is imported like any other, with a note: Docusaurus would not publish it.

The blog, `src/` (custom pages, components and theme overrides), versioned documentation and
translations are left out on purpose, and the report names them.

## What it converts from Nextra

It finds the pages folder itself: `content/`, `pages/` (or `src/pages/`), or `app/` (or
`src/app/`). In an app router project, `app/guide/page.mdx` becomes `guide/index.mdx`, and a
page under a dynamic route such as `[slug]` is skipped and named in the report.

| In Nextra | In MDX.new |
| --- | --- |
| `<Callout type="info\|warning\|error\|important\|default">` | Callouts (`> [!NOTE]` and the other kinds), keeping an optional title |
| `<Tabs items={[...]}>` and `<Tabs.Tab>` | A `Tabs` component, each tab named from `items`. A page that uses it is saved as `.mdx` |
| `<Steps>` with headings | The `Steps` and `Step` components, one step per heading |
| `<Cards>` and `<Card>` | The `Cards` and `Card` components |
| `<FileTree>` | The `FileTree` component |
| `<Code title="...">` | The code inside, with the title as a bold line above it |
| `<details>`, and the components MDX.new has | Kept as they are |
| `import ... from 'nextra/components'` | Removed: the components are built in |
| `_meta.json` and `_meta.js` | `_meta.json` in each folder: the order, the labels, hidden entries and folder titles. Separators and menus are named in the report |
| `public/` and the images in the pages folder | Copied unchanged. A file in `public/logo.svg` stays at `/logo.svg` |
| `basePath` and `redirects()` in `next.config.js` | The base path in `docs.config.json`, and `redirects.txt` |

`theme.config.jsx` and `next.config.js` are JavaScript, and the importer never runs them.
They are read as text: a plainly written logo, footer, base path or redirect list is carried
over, and anything built by code is named in the report instead of guessed at.

Front matter keeps `title`, `description` and `tags`. Nextra-only keys such as `date` and
`theme` are dropped and named in the report.

## What it converts from ReadMe

It reads a ReadMe project as `rdme` pulls it or a Git-synced repository holds it: the pages in
`docs/`, the OpenAPI specs in `reference/`, and `readme.json` or `.readme.json`.

| In ReadMe | In MDX.new |
| --- | --- |
| `[block:callout]` | Callouts (`> [!NOTE]` and the other kinds), keeping the title and the Markdown body |
| `[block:code]` | Fenced code with its language. Several codes are kept one after another, each named |
| `[block:image]` | Markdown images, with the caption |
| `[block:api-header]` | A level-2 heading |
| `[block:parameters]` | A plain Markdown table. The parameter styling is gone |
| `[block:embed]`, `@embed(...)`, `@embedUrl(...)` | A plain link. The embedded content itself is not shown |
| `_order.yaml`, or a per-folder `_order` file | `_meta.json` in each folder, with the section titles and the order |
| `readme.json` | The project name, description, logo, navbar links and primary colour (`theme.json`) |
| `reference/` OpenAPI specs | Copied to `openapi/` and named in the report; they are not drawn as an API reference yet |
| Images and other files beside the pages | Copied unchanged |

`readme.json` is read as data and never run. Any other block, such as the magic
`[block:html]`, is kept as its raw JSON in a `json` code block, and the report names it. A
block that is not valid JSON is kept exactly as it was written. Blocks inside a code fence are
examples and are left alone.

## The report

Every import writes `IMPORT-REPORT.md` in the new project. It counts the pages and other
files imported, what was translated, and two lists:

| Section | What it means |
| --- | --- |
| **Left out** | The thing is not in the new project. For example `mkdocstrings`, `macros`, `mike` and similar plugins run Python at build time, so their output is not in your source pages and cannot be imported. A missing snippet or a `:::` generated section is also named here |
| **Needs a look** | The thing was kept, but a person should check it. For example a renamed anchor, a link that points at nothing, a collapsible block that no longer folds, tabs that became sections, or a front matter key that was dropped |

Attribute lists, Jinja template code, icon shortcodes and abbreviations are kept as text or
dropped, and the report says which. The Material colour palette is not carried over; set a
brand colour in `theme.json` instead.

## Tried on real projects

Seven public MkDocs projects (MkDocs itself, Material for MkDocs, FastAPI, HTTPX, Pydantic,
Typer and SQLModel) were imported with it. Four imported with no check errors, and the two that did
not only had links that were already broken in their own repositories. The Mintlify starter
project imports with no check errors, Mintlify's own documentation imports with only links
to pages missing from it, and HonKit's documentation (a GitBook space) imports with four
errors, all links to pages that repository does not have.

## After the import

From the new project folder:

1. Run `docs check` (or `docs check --root path/to/new-docs`). It finds broken links and
   mistakes before you publish.
2. Read `IMPORT-REPORT.md` and fix what it lists. Most entries are links or headings.
3. Run `docs dev` to look at the site with live reload.
