# 04 · Content architecture

How documentation is written, stored, built and delivered. The formats here become public specifications, so changing them later is expensive. All syntax below is **proposed** and must be tested with design partners.

## 1. What lives in your repository

```
your-repo/
├─ docs.config.json            project settings (plain data, with a schema for editor help)
├─ docs/
│  ├─ index.mdx
│  ├─ getting-started/
│  │  ├─ _meta.json            order, label, icon, audience for this folder
│  │  └─ quickstart.mdx
│  ├─ webhooks/retries.mdx
│  ├─ _snippets/               reusable pieces                              (1.0)
│  ├─ _assets/                 images and files
│  └─ _versions/v2/…           only the pages that differ in v2
├─ openapi/api.yaml
├─ theme.json                  colours, fonts, radius (written by the theme screen)
├─ redirects.txt               one rule per line: old-address new-address
├─ components/                 your React components                  (trusted code)
├─ theme/                      optional slot overrides                (trusted code)
└─ .docs/provenance/…          who drafted and verified each block            (1.0)
```

**Folder = navigation.** `_meta.json` records only differences from the folder order, per folder, so there is no single busy file to create merge conflicts.

**Config is data, not code.** The Server and Studio must read it without running anything. Plugins are listed by name in it; loading them counts as trusted code.

```json
{
  "$schema": "https://example.invalid/schema/config-1.json",
  "name": "Kestrel API",
  "contentDir": "docs",
  "versions": [
    { "id": "v3", "label": "v3.2" },
    { "id": "v2", "label": "v2.x", "status": "security-fixes" }
  ],
  "audiences": ["customer", "partner", "staff"]
}
```

## 2. Front matter

| Key | Meaning |
|---|---|
| `title`, `description`, `sidebarTitle`, `icon`, `tags` | Presentation and search |
| `audience` | Who may read (list). Absent = inherit from folder, else public |
| `since`, `until`, `deprecated` | Which versions the page belongs to |
| `search` | `false` keeps it out of search |
| `layout` | `docs`, `api`, `wide`, `plain` |
| `sources` | Code files this page describes, used by the drift detector (1.0) |

Unknown keys are an error with file, line and a suggestion. Typos in `audience` must never silently make a page public.

## 3. Two content modes: the main security decision

MDX is a programming language wearing Markdown's clothes. We separate the two.

| | **Data mode (default)** | **Code mode** |
|---|---|---|
| Allowed | Markdown, registered components, literal props (`count={3}`, strings, lists) | Also `import`, `export`, JavaScript expressions |
| How it is built | Parsed into a tree and **interpreted**. Nothing is executed | Compiled to JavaScript and executed during the build |
| Who may use it | Anyone, including Studio, agents and fork pull requests | Only builds the repository owner or operator marked as trusted |
| Speed | Fast: no bundling | Slower: enters the bundler |

* A data-mode build that meets code **fails with a clear message**. It never runs it "just this once".
* Custom components from `components/` can be *used* by a data page. In an untrusted build they render as a labelled placeholder.
* Studio's block vocabulary **is** data mode. One definition, no drift.
* Importers aim to produce data mode and report anything that cannot be converted.

## 4. The document tree: one representation for everything

The compiler produces our own JSON tree. Every consumer reads it, and only it.

```
                ┌─► HTML renderer
 files ─► tree ─┼─► Markdown renderer (.md, llms.txt, copy for AI)
                ├─► search indexer (sections)
                ├─► retrieval (MCP, assistant, CLI)
                ├─► link and schema checks
                └─► editor mapping
```

Each block node carries: its position in the source, a content fingerprint (`blockId`), an optional audience, and an optional version range. Components appear as `component { name, props, children }`, and each built-in component defines how it looks in HTML **and in plain Markdown**, so `.md` output never contains raw tags.

## 5. Versions: written once

**Model:** one main tree describing the newest version, plus small overlays for older ones (product decision T3).

For a reader on version V, each page is found like this:

1. Look for an overlay in `_versions/V/`.
2. If none, look in the next newer version's overlays, and so on.
3. If none, use the main page.
4. Drop it if `since`/`until` say it does not exist in V. Drop blocks the same way:

```mdx
<Version since="v3">
Replay a single delivery from the dashboard.
</Version>
```

**The catch, stated plainly:** editing a main page also changes every older version that has no overlay. That is the point of single source, but it can surprise. So `docs check` and the pull-request report say **"this change also affects v2"**, and `docs version pin v2 <page>` creates an overlay from the old text.

**Snapshot versioning** (a version taken from a Git tag or branch, VER-03, 1.0) fits the same interface: a version has a *source*, either `overlay` (default) or `ref`.

**Addresses**, fixed now so adding features later breaks no links: `/{locale}/{product}/{version}/{path}`, where each of the first three segments appears only when needed. The newest version has no version segment.

## 6. Build pipeline

```
1 discover   walk files; read Git history in ONE pass for dates and authors
2 parse      worker threads: file → tree + small "page record" (title, headings, links, assets)
3 resolve    navigation, versions, audiences, snippets, cross-links (records only)
4 validate   links, anchors, images, schemas, access rules
5 render     per page × version × audience variant: body HTML and Markdown
6 assemble   wrap bodies in the layout
7 index      search partitions
8 write      llms.txt, sitemap, robots, redirects, agent files, manifest
```

**Incremental builds.** Every step's output is stored under a fingerprint of its inputs (source text, used snippets, relevant config, engine version). Same inputs, skip. In CI the cache folder must be restored between runs; the CI templates do this.

**Memory.** Whole trees are written to the cache and released. Only page records stay in memory.

**The navigation trap.** Putting a 10,000-item sidebar inside every page would make the output enormous, and renaming one page would rewrite all of them. Instead each page contains **its own section expanded and the other sections as links**; it works without JavaScript, and the full tree loads on demand. A title change then touches one section.

**Shallow clones** break "last updated". The build detects this and says so instead of printing wrong dates.

## 7. Audiences and variants

A page can be restricted as a whole, and can contain restricted blocks.

* Who may read: `audience: [customer, partner]` means *either* may read.
* **Inheritance can only narrow.** A page inside a `staff` folder cannot make itself public; the build fails and says why. To publish it, move it.
* For pages with restricted blocks, the build renders one **variant** per distinct combination that actually occurs. More than four audiences in one page is an error.
* The Server picks a variant. It never filters HTML while serving.
* Images and files used only by restricted pages are restricted too.

## 8. The bundle

The contract between Core and Server, with its own version number.

```
dist/
├─ site/            public content only: safe to put on any static host
└─ bundle/          everything: for the Server only, never serve this folder directly
   ├─ manifest.json routes, variants, access labels, navigation, redirects, partitions, commit
   └─ blobs/        files named by fingerprint
```

The Server rejects a bundle with a newer format than it understands, and validates every path in it (no `..`, nothing absolute).

## 9. Search index

**Unit:** a section (the text under one heading). Search, the assistant and MCP all return sections with stable links.

**Partitions:** one per *version × language × access label* (for example `v3/en/public`, `v3/en/staff`).
* A viewer's query reads only partitions they may see.
* Spelling suggestions and word lists come **only** from those partitions, so private words never surface as suggestions.
* Ranking statistics are summed across the visible partitions only.
* The static `site/` contains public partitions only.

**Inside a partition:** a manifest, a term dictionary split into shards, posting lists split into shards, and section records. The browser fetches only the shards a query needs.

**Ranking:** BM25 with weights for title, heading, body and code. Typo tolerance: for a word with no match, try dictionary words one edit away (two for long words). Word splitting uses `Intl.Segmenter` so Chinese, Japanese and Thai work.

**Filters:** version, product, tag, audience.

## 10. Editor round-trip (Studio, 1.0)

The promise is stronger than "no meaningful change": **text you did not touch is not rewritten at all.**

```
open:  file text ─► parse with positions ─► editor blocks, each remembering its original text
save:  unchanged block ─► original text copied back
       changed block   ─► written by our serialiser in the project's style
```

* Anything the editor cannot represent (imports, expressions, unfamiliar components) appears as a **locked source block**: visible, movable, editable only in source view.
* Saving re-parses the result and compares it with the intended tree. A mismatch blocks the save and keeps the draft.
* CI runs this over thousands of real public pages (product question T6).

## 11. Provenance

Who wrote each block, kept as a small file in the repository so it is reviewable in pull requests.

```json
{
  "format": 1,
  "blocks": [
    { "id": "sha256:ab12…", "anchor": "choose-a-retry-policy/1", "state": "ai",
      "origin": { "agent": "docs-agent", "task": "…", "source": "PR #471" } },
    { "id": "sha256:cd34…", "anchor": "intro/0", "state": "verified",
      "by": "maya", "at": "2026-12-03", "commit": "4be90d2" }
  ]
}
```

| Situation | Shown as |
|---|---|
| Text matches an `ai` record | Agent draft (dashed) |
| Text changed but sits where an `ai` block was | Edited by a person (half) |
| Text matches a `verified` record | Verified (solid) |
| Text changed after verification | Edited; verification no longer applies |
| Linked source code changed since verification | Stale (warning) |
| No record | Written by a person, untracked |

Store a handle or display name, never an email address, since repositories can be public. These records are **claims in a file**: anyone who can write to the repository can edit them. The Server's audit log is the cross-check where that matters.

## 12. Redirects

`redirects.txt` is checked at build: no loops, no chains, targets must exist. `docs check` notices a moved page and suggests the rule. On static hosts the build also writes the host's own redirect file where one exists.
