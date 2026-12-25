# Import trial results

**Date:** 2026-12-25
**Baseline commit:** `84f70a9` (before importer and engine fixes, with the same scorer rules)
**Final commit:** `767afd1` (after three general fix passes)
**Sites:** 20 main public repositories + 5 kept aside (holdout) while fixing — pinned in [`sites.json`](sites.json)
**Definition:** [`README.md`](README.md) (never loosened to reach a target)

## Headline result

The Stage 2 exit test in [`PLAN.md`](../../PLAN.md) asks for **at least 95%** of pages on 20 real
public documentation sites to import without hand editing. **That target is not yet met.**

| Group               | Pages |     Before | Before (strict) |             After | After (strict) |    Change |
| ------------------- | ----: | ---------: | --------------: | ----------------: | -------------: | --------: |
| **20 main sites**   | 3,495 | 191 (5.5%) |      187 (5.4%) | **2,232 (63.9%)** |  2,164 (61.9%) | +58.4 pts |
| **5 holdout sites** |   830 |  36 (4.3%) |       34 (4.1%) |   **316 (38.1%)** |    298 (35.9%) | +33.8 pts |
| **All 25 sites**    | 4,325 | 227 (5.2%) |      221 (5.1%) | **2,548 (58.9%)** |  2,462 (56.9%) | +53.7 pts |

- **Strict** counts pages that pass without the three harmless-difference allowances listed in
  [`README.md`](README.md) (auto-linked URLs, lists without a blank line above, page description
  shown under the title).
- **Holdout sites** were never inspected during fixing; they show how well the fixes generalize to
  unseen repositories.
- **Un-importable pages (`left behind`):** 338 of 3,495 main pages (9.7%) and 141 of 830 holdout
  pages (17.0%) depend on source-generated API docs (such as `mkdocstrings`), macros, or custom
  React components that only the original repository's code can run. Under the rules these always
  fail. Excluding those pages, the 20 main sites sit at **70.7% (2,232 / 3,157)** and the 5 holdout
  sites at **45.9% (316 / 689)**.

## Per-site results

### The 20 main sites

| Site                           | Tool       | Pages |     Before |           After | Strict | Heading anchors | What still fails (pages)                                                           |
| ------------------------------ | ---------- | ----: | ---------: | --------------: | -----: | --------------: | ---------------------------------------------------------------------------------- |
| `netbox`                       | mkdocs     |   274 | 49 (17.9%) | **259 (94.5%)** |  93.4% |     2,557/2,830 | text 15, left behind 13, headings 1, tables 1                                      |
| `argo-cd`                      | mkdocs     |   431 |   7 (1.6%) | **407 (94.4%)** |  90.5% |     2,889/3,304 | text 15, code 8, links 5, headings 4, callouts 2, builds 2, title 1                |
| `django-rest-framework`        | mkdocs     |    69 | 26 (37.7%) |  **63 (91.3%)** |  88.4% |     1,138/1,205 | text 6, headings 5, images 2, title 2, builds 1, code 1, links 1                   |
| `httpx`                        | mkdocs     |    23 | 10 (43.5%) |  **20 (87.0%)** |  78.3% |         169/182 | text 3, left behind 2, title 1, headings 1                                         |
| `honkit`                       | gitbook    |    26 |   0 (0.0%) |  **20 (76.9%)** |  73.1% |          98/158 | builds 3, text 2, headings 2, code 1                                               |
| `gitbook-docs`                 | gitbook    |   200 | 35 (17.5%) | **149 (74.5%)** |  74.5% |     1,252/1,727 | text 24, links 20, builds 19, navigation 17, left behind 8, images 4, tabs 4       |
| `aws-load-balancer-controller` | mkdocs     |    60 |   2 (3.3%) |  **44 (73.3%)** |  61.7% |         768/816 | code 7, text 5, title 4, tables 3, links 3, builds 2, callouts 1                   |
| `optimism`                     | mintlify   |   211 |   0 (0.0%) | **150 (71.1%)** |  71.1% |     1,854/2,623 | text 35, headings 22, builds 17, tabs 9, links 9, left behind 6, callouts 3        |
| `uv`                           | mkdocs     |    81 | 14 (17.3%) |  **56 (69.1%)** |  56.8% |         504/585 | builds 23, title 4, text 1, links 1                                                |
| `safe`                         | nextra     |   308 | 33 (10.7%) | **198 (64.3%)** |  64.3% |     1,175/1,982 | left behind 84, headings 29, text 16, title 16, navigation 15, links 6, tabs 1     |
| `fastmcp`                      | mintlify   |   402 |   0 (0.0%) | **258 (64.2%)** |  64.2% |     3,331/3,654 | text 133, left behind 21, code 19, tabs 14, links 10, callouts 10, images 5        |
| `mkdocs`                       | mkdocs     |    19 |   1 (5.3%) |  **12 (63.2%)** |  63.2% |         388/407 | text 6, left behind 4, links 1, builds 1                                           |
| `oi-wiki`                      | mkdocs     |   465 |  0 (0.0%)* | **290 (62.4%)** |  62.2% |     4,595/5,456 | links 138, text 81, math 81, code 26, tabs 8, builds 6, images 5                   |
| `bitwarden-contributing`       | docusaurus |   244 |   0 (0.0%) | **145 (59.4%)** |  59.4% |     1,427/1,789 | left behind 70, text 21, callouts 12, code 10, title 4, links 4, address 3         |
| `modelcontextprotocol`         | mintlify   |   165 |   3 (1.8%) |  **81 (49.1%)** |  49.1% |     2,380/2,746 | builds 59, text 55, links 15, tabs 9, address 8, headings 4, code 2                |
| `pydantic`                     | mkdocs     |    91 |   8 (8.8%) |  **34 (37.4%)** |  35.2% |         580/592 | text 49, left behind 36, links 10, callouts 10, code 3, math 1, tabs 1             |
| `mkdocs-material`              | mkdocs     |    71 |   2 (2.8%) |  **17 (23.9%)** |  23.9% |       596/1,091 | links 44, text 40, tabs 16, code 11, callouts 4, redirects 2, title 1              |
| `powertools-python`            | mkdocs     |   112 |   0 (0.0%) |  **19 (17.0%)** |   0.9% |     1,881/1,882 | text 77, left behind 51, callouts 15, tabs 10, title 8, builds 8, tables 4         |
| `redux`                        | docusaurus |    84 |  0 (0.0%)* |    **6 (7.1%)** |   2.4% |       816/1,103 | builds 52, text 41, callouts 34, links 29, title 19, navigation 19, left behind 16 |
| `fastapi`                      | mkdocs     |   159 |   1 (0.6%) |    **4 (2.5%)** |   1.9% |     2,110/2,282 | navigation 151, text 36, left behind 25, code 23, links 4, builds 2, images 2      |

\* In the baseline, `oi-wiki` timed out after 5 minutes (backtracking in `satteri` when math syntax was escaped with `math: false`), and `redux` refused `docs.path: "../docs"` because `repoRoot` had not yet been added.

### The 5 holdout sites (not inspected while fixing)

| Site           | Tool       | Pages |     Before |           After | Strict | Heading anchors | What still fails (pages)                                                        |
| -------------- | ---------- | ----: | ---------: | --------------: | -----: | --------------: | ------------------------------------------------------------------------------- |
| `mealie`       | mkdocs     |    42 |   0 (0.0%) |  **39 (92.9%)** |  73.8% |         245/280 | text 2, tabs 1, left behind 1                                                   |
| `django-ninja` | mkdocs     |    59 | 35 (59.3%) |  **52 (88.1%)** |  84.7% |         435/494 | text 5, tables 3, builds 1, tabs 1, links 1                                     |
| `openhands`    | mintlify   |   439 |   0 (0.0%) | **207 (47.2%)** |  46.9% |     4,055/5,102 | text 214, links 109, headings 85, code 62, callouts 49, tabs 49, left behind 10 |
| `traefik`      | mkdocs     |   169 |   1 (0.6%) |  **18 (10.7%)** |   6.5% |     1,327/1,625 | text 135, title 129, code 126, headings 82, left behind 55, links 41, tables 30 |
| `zenstack`     | docusaurus |   121 |   0 (0.0%) |    **0 (0.0%)** |   0.0% |         514/729 | address 121, left behind 75, text 23, links 10, code 9, title 8, headings 8     |

## Progression across fix passes

| Stage                                                                                   | Commit    |             20 main |       5 holdout |              All 25 |
| --------------------------------------------------------------------------------------- | --------- | ------------------: | --------------: | ------------------: |
| Baseline (unmodified importers)                                                         | `84f70a9` |    191/3,495 (5.5%) |   36/830 (4.3%) |    227/4,325 (5.2%) |
| Pass 1: block-aware MkDocs converter, `nav`, math, titles, redirects                    | `38dc23b` |                   — |               — | 1,679/4,325 (38.8%) |
| Pass 2: alerts, comments, `meta`, snippets, versions, autogenerated nav, link redirects | `c0535e5` |                   — |               — | 2,168/4,325 (50.1%) |
| Pass 3: JSX comment nesting, heading ids, Mintlify `$ref` nav, table-math scorer fix    | `767afd1` | 2,232/3,495 (63.9%) | 316/830 (38.1%) | 2,548/4,325 (58.9%) |

## What was fixed (general fixes only)

Every fix has regression tests written with small self-made fixtures in `packages/importers/test/` and `packages/engine/test/`.

1. **Written-out sidebar (`_meta.json` `nav`) and build-time math (`temml`)** in shared packages (listed below).
2. **Block-aware Python-Markdown converter** (`packages/importers/src/python-markdown.ts`): parses nested admonitions, collapsible folds, tabs (`===` and `===!`), `///` blocks, lists, definition lists, footnotes, `md_in_html`, critic marks, `attr_list`, CJK bold, code annotations, and `pymdownx.arithmatex` math without turning indented blocks under lists into code.
3. **MkDocs importer** (`packages/importers/src/mkdocs.ts`): connects the block-aware converter, resolves `INHERIT` safely, reads dict/list plugin and extension configs, expands `pymdownx.snippets` and `markdown_include_variants` (with `inside()` + `realpathSync()` containment and opt-in `repoRoot`), strips MultiMarkdown bare `meta` headers, respects `dedent_subsections` and Unicode slugs, supports `literate-nav`, prefers H1 over nav label, and generates redirects for uppercase/prefixed routes. Also fixed the `oi-wiki` hang (caused by escaping braces and turning `^` into `<sup>` inside LaTeX math).
4. **Alerts, HTML comments, keys, and `<center>`** in Python-Markdown: separate consecutive GitHub-style `> [!TYPE]` alerts across blank lines, skip HTML comments during `smartsymbols` and other inline transforms (fixing 36 MDX fallbacks in `mkdocs-material`), allow quotes inside double-quoted admonition titles, unwrap presentational `<center>` tags (fixing 19 MDX fallbacks in `powertools-python`), and drop decorative glyphs from `pymdownx.keys` labels.
5. **MDX escaping** (`packages/importers/src/markdown.ts`): skips already-escaped braces, JSX comments, and JSX opening-tag attributes; does not convert `<!-- ... -->` inside an already-existing `{/* ... */}` comment (raising `safe` from 21.1% to 64.3%); preserves trailing `{#id}` on headings so the compiler picks them up.
6. **Mintlify importer** (`packages/importers/src/mintlify.ts`): emits native `<Accordion>` and `<Steps>`/`<Step>`, writes `nav`, unwraps `versions` and `languages` to the default (or first non-`$ref`) entry, resolves `$ref` entries inside `navigation` (raising `fastmcp` from 7.2% to 64.2%), guards snippet and `$ref` reads with `inside()` + `realpathSync()`, resolves redirect chains, and rewrites internal links pointing to redirect sources.
7. **Docusaurus importer** (`packages/importers/src/docusaurus.ts`): adds opt-in `repoRoot`, expands `{ type: 'autogenerated', dirName }` using `sidebar_position` and `_category_.json` (raising `bitwarden-contributing` from 0% to 59.4%), handles `ref` items, category `link: { type: 'doc' }`, and category-object shorthand (`{ docs: { Introduction: [...] } }`), strips JSX comments from `.md` output, and emits redirects from front-matter `id` routes and uppercase/prefixed paths.
8. **GitBook importer** (`packages/importers/src/gitbook.ts`): adds opt-in `repoRoot`, maps `.gitbook/` assets to `gitbook/`, preserves fenced code titles, writes `SUMMARY.md` headings and nesting into `nav`, handles `{% raw %}`/`{% endraw %}`, detects `$$` math, and emits `.html` redirects for HonKit/legacy `book.json` sites.
9. **Nextra importer** (`packages/importers/src/nextra.ts`): parses JSX attributes with balanced braces and drops JSX-element props (`icon={<Icon />}`), reads imported `redirects.json`, enables `math` when `latex: true`, copies sibling `assets/` media, and cleans backticks/escaped braces from H1 titles.

## Shared-package changes

Kept small; all importer logic stays inside `packages/importers` and `tooling/import-trial`.

- **`packages/content-model`** (`src/schemas.ts`, `src/tree.ts`): added optional `nav` array to `_meta.json` schema and optional `math: boolean` to `docs.config.json` schema.
- **`packages/engine`** (`src/navigation.ts`, `src/content.ts`, `src/preview.ts`): reads a written-out `nav` from the top `_meta.json` when present; passes `config.math` through build and preview.
- **`packages/compiler`** (`src/index.ts`): passes `options.math` to `satteri`'s `features.math`.
- **`packages/renderer`** (`package.json`, `src/math.ts`, `src/markdown.ts`, `src/html.ts`): renders math formulas at build time with **`temml` `0.14.1`** (MIT, zero dependencies, no browser JavaScript) when `math: true`.
- **`packages/search`** (`src/sections.ts`): threads `math` through section parsing.
- **`tooling/dependencies.test.ts`** and **`pnpm-lock.yaml`**: added `temml` to the agreed runtime dependency list.

## What still fails and why

Top failure counts across the **20 main sites** (a page can fail more than one check):
`text 661`, `left behind 338`, `links 301`, `navigation 204`, `builds 196`, `code 113`, `callouts 95`, `math 92`, `headings 88`, `tabs 75`, `title 63`, `images 24`, `tables 17`, `address 11`, `redirects 2`.

- **Source-generated pages and custom components (`left behind`: 338 main, 141 holdout):** `pydantic` (36), `powertools-python` (51), `netbox` (13), and `uv` (23 `builds` pointing at generated CLI reference) rely on `mkdocstrings` or scripts; `safe` (84) and `bitwarden-contributing` (70) use custom React components (`<Grid>`, `<AdrTable>`).
- **Empty-string MkDocs section titles (`fastapi`: 151 `navigation`):** `docs/en/mkdocs.yml` nests pages under literal `"":` keys; `mkdocs.ts` flattens empty titles because MDX.new's sidebar has no blank-titled groups.
- **Imported Mintlify snippet components (`fastmcp`: 133 `text`):** pages import JSX components such as `VersionBadge` from `/snippets/*.mdx`; the importer does not execute or inline custom JSX component definitions.
- **Footnote ordering, inline math formatting, and `anchorMap`:** `oi-wiki` accounts for 138 `links` and 81 `math` failures (links inside footnotes moving to the bottom, and inline/block LaTeX spacing/placement differences). `mkdocs-material` still has 44 `links` failures partly because `anchorMap` in `links.ts` does not yet index explicit `{#id}` heading anchors (so `[Country flag]` still links to `#country-flag-smalloptionalsmall` even though the heading itself now carries `{#country-flag}`).
- **Cross-site Docusaurus links (`redux`: 52 `builds`):** internal links point to sibling packages (`/toolkit`, `/react-redux`) outside `docs/`.
- **Broken external-to-root references (`modelcontextprotocol`: 59 `builds`, `optimism`: 17 `builds`):** links to pages outside the imported tree or missing redirect targets.
- **Holdout sites not investigated:** `zenstack` (0/121, all fail `address` — likely Docusaurus `baseUrl`/`routeBasePath`), `traefik` (18/169), and `openhands` (207/439) were left untouched per the trial rules so holdout numbers stay honest.

## Visual check (Playwright, 1280×900)

Rendered 6 representative pages across all 5 tools from `dist/site/` and inspected screenshots alongside the reference HTML to check the scorer itself:

| Site                     | Page                                                | Visual & runtime result                                                                                                                                                                                                                                                                                   |
| ------------------------ | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `argo-cd`                | `/getting_started`                                  | Callouts, sidebar, code blocks, and TOC render cleanly. Caught 1 console error (`MutationObserver` expecting a Node) from Argo CD's imported `extra_javascript` assuming MkDocs Material's DOM — something the HTML scorer cannot detect. Below-fold images exist in `_assets/` and use `loading="lazy"`. |
| `oi-wiki`                | `/basic/amortized-analysis`                         | Math (`m = 1`, 120 MathML tags, 0 `temml` fallbacks) and tables render cleanly without raw TeX. CJK glyphs showed tofu boxes only because the headless container lacks CJK fonts (same on reference HTML).                                                                                                |
| `fastmcp`                | `/servers/tools`                                    | Clean layout, sidebar, TOC, callouts, and 48 code blocks; no errors or overflow. Caught raw URLs (`https://discord.gg/...`, `https://github.com/...`) used as navbar link labels when Mintlify omits a label.                                                                                             |
| `bitwarden-contributing` | `/contributing/code-style/android-kotlin`           | Clean hierarchy, sidebar, code blocks, breadcrumbs, and TOC; no errors or overflow.                                                                                                                                                                                                                       |
| `safe`                   | `/core-api/transaction-service-guides/transactions` | Body, 9 tab groups, and 22 code blocks render cleanly. Caught horizontal **overflow** in the top navbar caused by `nextra.ts` collecting duplicate/per-folder `type: 'page'` navbar links (e.g. repeated `← Go Home`).                                                                                    |
| `gitbook-docs`           | `/create-content/openapi/extensions-reference`      | Clean layout, nested sidebar, breadcrumbs, TOC, and expandable `<details>` accordions; no errors or overflow.                                                                                                                                                                                             |

## Scorer changes during the trial

In addition to the three pre-baseline allowances in [`README.md`](README.md), two scorer bugs were fixed:

1. `reference-mdx.mjs` skipped raw HTML nodes (`<a href=... id=...></a>`) inside GitBook `SUMMARY.md` heading trail labels. Re-scoring `gitbook-docs` and `honkit` in the baseline left both unchanged (35/200 and 0/26).
2. `score.py` extracted TeX source from `<span class="arithmatex">` and `<span class="docs-math">` (when containing `<math>`) inside table cells instead of comparing raw MathML text against literal `\(...\)`. Only `oi-wiki` had math inside tables across all 25 sites (33 pages), and `oi-wiki` timed out in the unmodified baseline, so baseline numbers are unaffected.
