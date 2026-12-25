# Import trial results

**Date:** 2026-12-25
**Baseline commit:** `84f70a9` (before importer and engine fixes, with the same scorer rules)
**Final commit:** `63e439a` (after Round 1 in PR #17 and Round 2 on `fix/importer-round-2`)
**Sites:** 20 main public repositories + 5 kept aside (holdout) while fixing — pinned in [`sites.json`](sites.json)
**Definition:** [`README.md`](README.md) (never loosened to reach a target)

## Headline result

The Stage 2 exit test in [`PLAN.md`](../../PLAN.md) asks for **at least 95%** of pages on 20 real
public documentation sites to import without hand editing. **That target is not yet met.**

| Group               | Pages |     Before | Before (strict) |             After | After (strict) |    Change |
| ------------------- | ----: | ---------: | --------------: | ----------------: | -------------: | --------: |
| **20 main sites**   | 3,495 | 191 (5.5%) |      187 (5.4%) | **2,287 (65.4%)** |  2,207 (63.1%) | +59.9 pts |
| **5 holdout sites** |   830 |  36 (4.3%) |       34 (4.1%) |   **322 (38.8%)** |    304 (36.6%) | +34.5 pts |
| **All 25 sites**    | 4,325 | 227 (5.2%) |      221 (5.1%) | **2,609 (60.3%)** |  2,511 (58.1%) | +55.1 pts |

- **Strict** counts pages that pass without the three harmless-difference allowances listed in
  [`README.md`](README.md) (auto-linked URLs, lists without a blank line above, page description
  shown under the title).
- **Holdout sites** were never inspected during fixing; they show how well the fixes generalize to
  unseen repositories.
- **Un-importable pages (`left behind`):** 338 of 3,495 main pages (9.7%) and 141 of 830 holdout
  pages (17.0%) depend on source-generated API docs (such as `mkdocstrings`), macros, or custom
  React components that only the original repository's code can run. Under the rules these always
  fail. Excluding those pages, the 20 main sites sit at **72.4% (2,287 / 3,157)** and the 5 holdout
  sites at **46.7% (322 / 689)**.

## Per-site results

### The 20 main sites

| Site                           | Tool       | Pages |     Before |           After | Strict | Heading anchors | What still fails (pages)                                                           |
| ------------------------------ | ---------- | ----: | ---------: | --------------: | -----: | --------------: | ---------------------------------------------------------------------------------- |
| `argo-cd`                      | mkdocs     |   431 |   7 (1.6%) | **408 (94.7%)** |  90.7% |     2,889/3,304 | text 15, code 8, links 4, headings 4, callouts 2, builds 2, title 1                |
| `netbox`                       | mkdocs     |   274 | 49 (17.9%) | **259 (94.5%)** |  93.4% |     2,557/2,830 | text 15, left behind 13, headings 1, tables 1                                      |
| `django-rest-framework`        | mkdocs     |    69 | 26 (37.7%) |  **64 (92.8%)** |  89.9% |     1,138/1,205 | text 5, headings 5, images 1, code 1, links 1, title 1                             |
| `httpx`                        | mkdocs     |    23 | 10 (43.5%) |  **20 (87.0%)** |  78.3% |         169/182 | text 3, left behind 2, title 1, headings 1                                         |
| `honkit`                       | gitbook    |    26 |   0 (0.0%) |  **20 (76.9%)** |  73.1% |          98/158 | builds 3, text 2, headings 2, code 1                                               |
| `gitbook-docs`                 | gitbook    |   200 | 35 (17.5%) | **149 (74.5%)** |  74.5% |     1,252/1,727 | text 24, links 20, builds 19, navigation 17, left behind 8, images 4, tabs 4       |
| `aws-load-balancer-controller` | mkdocs     |    60 |   2 (3.3%) |  **44 (73.3%)** |  61.7% |         768/816 | code 7, text 5, title 4, tables 3, links 3, builds 2, callouts 1                   |
| `optimism`                     | mintlify   |   211 |   0 (0.0%) | **150 (71.1%)** |  71.1% |     1,854/2,623 | text 33, headings 20, builds 17, tabs 9, links 8, left behind 6, callouts 3        |
| `oi-wiki`                      | mkdocs     |   465 |  0 (0.0%)* | **325 (69.9%)** |  69.7% |     4,595/5,456 | links 95, math 40, text 32, code 26, tabs 8, builds 6, callouts 6                  |
| `uv`                           | mkdocs     |    81 | 14 (17.3%) |  **56 (69.1%)** |  56.8% |         504/585 | builds 23, title 4, text 1, links 1                                                |
| `safe`                         | nextra     |   308 | 33 (10.7%) | **198 (64.3%)** |  64.3% |     1,175/1,982 | left behind 84, headings 29, text 16, title 16, navigation 15, links 6, tabs 1     |
| `fastmcp`                      | mintlify   |   402 |   0 (0.0%) | **258 (64.2%)** |  64.2% |     3,331/3,654 | text 133, left behind 21, code 19, tabs 14, links 10, callouts 10, images 5        |
| `mkdocs`                       | mkdocs     |    19 |   1 (5.3%) |  **12 (63.2%)** |  63.2% |         388/407 | text 6, left behind 4, links 1, builds 1                                           |
| `bitwarden-contributing`       | docusaurus |   244 |   0 (0.0%) | **145 (59.4%)** |  59.4% |     1,427/1,789 | left behind 70, text 21, callouts 12, code 10, title 4, links 4, address 3         |
| `modelcontextprotocol`         | mintlify   |   165 |   3 (1.8%) |  **81 (49.1%)** |  49.1% |     2,380/2,746 | builds 59, text 55, links 15, tabs 9, address 8, headings 4, code 2                |
| `pydantic`                     | mkdocs     |    91 |   8 (8.8%) |  **35 (38.5%)** |  36.3% |         580/592 | text 49, left behind 36, callouts 10, links 7, code 3, math 1, tabs 1              |
| `powertools-python`            | mkdocs     |   112 |   0 (0.0%) |  **32 (28.6%)** |   1.8% |     1,881/1,882 | text 63, left behind 51, title 8, builds 8, tabs 5, tables 4, code 2               |
| `mkdocs-material`              | mkdocs     |    71 |   2 (2.8%) |  **20 (28.2%)** |  28.2% |       596/1,091 | links 40, text 39, tabs 14, code 11, callouts 4, redirects 2, title 1              |
| `redux`                        | docusaurus |    84 |  0 (0.0%)* |    **6 (7.1%)** |   2.4% |       816/1,103 | builds 52, text 41, callouts 34, links 29, title 19, navigation 19, left behind 16 |
| `fastapi`                      | mkdocs     |   159 |   1 (0.6%) |    **5 (3.1%)** |   2.5% |     2,110/2,282 | navigation 151, left behind 25, text 24, builds 2, images 2, links 2               |

\* In the baseline, `oi-wiki` timed out after 5 minutes (backtracking in `satteri` when math syntax was escaped with `math: false`), and `redux` refused `docs.path: "../docs"` because `repoRoot` had not yet been added.

### The 5 holdout sites (not inspected while fixing)

| Site           | Tool       | Pages |     Before |           After | Strict | Heading anchors | What still fails (pages)                                                        |
| -------------- | ---------- | ----: | ---------: | --------------: | -----: | --------------: | ------------------------------------------------------------------------------- |
| `mealie`       | mkdocs     |    42 |   0 (0.0%) |  **39 (92.9%)** |  73.8% |         245/280 | text 2, tabs 1, left behind 1                                                   |
| `django-ninja` | mkdocs     |    59 | 35 (59.3%) |  **52 (88.1%)** |  84.7% |         435/494 | text 5, tables 3, builds 1, tabs 1, links 1                                     |
| `openhands`    | mintlify   |   439 |   0 (0.0%) | **213 (48.5%)** |  48.3% |     4,055/5,102 | text 207, links 108, headings 85, code 62, callouts 49, tabs 49, left behind 10 |
| `traefik`      | mkdocs     |   169 |   1 (0.6%) |  **18 (10.7%)** |   6.5% |     1,327/1,625 | text 135, title 129, code 126, headings 82, left behind 55, links 41, tables 30 |
| `zenstack`     | docusaurus |   121 |   0 (0.0%) |    **0 (0.0%)** |   0.0% |         514/729 | address 121, left behind 75, text 23, links 10, code 9, title 8, headings 8     |

## Progression across fix passes

| Stage                                                                                                  | Commit    |                 20 main |           5 holdout |                  All 25 |
| ------------------------------------------------------------------------------------------------------ | --------- | ----------------------: | ------------------: | ----------------------: |
| Baseline (unmodified importers)                                                                        | `84f70a9` |        191/3,495 (5.5%) |       36/830 (4.3%) |        227/4,325 (5.2%) |
| Round 1, Pass 1: block-aware MkDocs converter, `nav`, math, titles, redirects                          | `38dc23b` |                       — |                   — |     1,679/4,325 (38.8%) |
| Round 1, Pass 2: alerts, comments, `meta`, snippets, versions, autogenerated nav, link redirects       | `c0535e5` |                       — |                   — |     2,168/4,325 (50.1%) |
| Round 1, Pass 3: JSX comment nesting, heading ids, Mintlify `$ref` nav, table-math scorer fix          | `767afd1` |     2,232/3,495 (63.9%) |     316/830 (38.1%) |     2,548/4,325 (58.9%) |
| Round 2 (PR 2): comment `*/`, tab footnotes, div fences, explicit anchors, front-matter order, navbars | `63e439a` | **2,287/3,495 (65.4%)** | **322/830 (38.8%)** | **2,609/4,325 (60.3%)** |

## What was fixed (general fixes only)

Every fix has regression tests written with small self-made fixtures in `packages/importers/test/` and `packages/engine/test/`.

### Round 1 (merged in PR #17)

1. **Written-out sidebar (`_meta.json` `nav`) and build-time math (`temml`)** in shared packages (listed below).
2. **Block-aware Python-Markdown converter** (`packages/importers/src/python-markdown.ts`): nested admonitions, collapsible folds, tabs (`===` and `===!`), `///` blocks, lists, definition lists, footnotes, `md_in_html`, critic marks, `attr_list`, CJK bold, code annotations, `pymdownx.arithmatex` math, separate consecutive GitHub alerts, skipping HTML comments during `smartsymbols`, unwrapping `<center>`, quotes in double-quoted admonition titles, plain `pymdownx.keys` labels, `dedent_subsections`, and Unicode slugs.
3. **MkDocs, Mintlify, Docusaurus, GitBook, Nextra, and MDX escaping fixes**, plus `insideReal()` symlink containment across config, nav, include, OpenAPI, and redirect reads in all five importers (following the read-only Neon review).

### Round 2 (`fix/importer-round-2`, commits `614c074` and `63e439a`)

1. **HTML comment scanning in `toMdx()`** (`packages/importers/src/markdown.ts`): distinguishes real code spans from backticks inside `<!-- ... -->` and neutralizes `*/` inside comment bodies so ``<!-- md:default `*/mkdocs.yml` -->`` no longer closes `{/* ... */}` early.
2. **Clean MkDocs front matter before MDX validation** (`packages/importers/src/mkdocs.ts`): calls `setFrontMatter()` before `parsePage()` so unknown keys (`status`, `icon`, etc.) no longer trigger false MDX errors that throw away `<Tabs>` and `<Callout>` components (`powertools-python` +13 pages, `tabs` 10 → 5; `mkdocs-material` `tabs` 16 → 14).
3. **Raw HTML blocks wrapping fenced code** (`packages/importers/src/python-markdown.ts`): keeps blank lines when an HTML block like `<div class="termy">` contains a code fence (`fastapi` `code` 23 → 0, `text` 36 → 24).
4. **Admonition titles, escaped brackets, and tab footnotes** (`packages/importers/src/python-markdown.ts`): runs `inline()` on admonition titles so `{target='_blank'}` is stripped (`powertools-python` `callouts` 15 → 0); moves `[^ref]` footnote refs out of tab and admonition titles into their bodies; stops converting `\[...\]` to display math inside `inline()` so escaped brackets like `[\[TAG\] Title](...)` stay text (`oi-wiki` +35 pages, `math` 81 → 40, `links` 138 → 95, `text` 81 → 32).
5. **Explicit heading anchors** (`packages/importers/src/links.ts`, `mkdocs.ts`): adds opt-in `keepExplicitIds` to `anchorMap()` so MkDocs headings that emit `{#id}` resolve links to the kept id (`mkdocs-material` `links` 44 → 40, `pydantic` `links` 10 → 7, `argo-cd` `links` 5 → 4).
6. **Top navbar polish caught by Playwright** (`packages/importers/src/nextra.ts`, `mintlify.ts`): restricts Nextra `navbar.links` to the root `_meta.json` deduplicated by `href` (fixing `safe` horizontal overflow); derives readable Mintlify navbar labels from `icon`/`type` (`Discord`, `GitHub`) when `label` is empty (fixing `fastmcp` raw URL buttons).

## Shared-package changes (from PR #17; none added in Round 2)

- **`packages/content-model`** (`src/schemas.ts`, `src/tree.ts`): optional `nav` array on `_meta.json` and optional `math: boolean` on `docs.config.json`.
- **`packages/engine`** (`src/navigation.ts`, `src/content.ts`, `src/preview.ts`): reads written-out `nav` from the top `_meta.json` when present; passes `config.math` through build and preview.
- **`packages/compiler`** (`src/index.ts`): passes `options.math` to `satteri`'s `features.math`.
- **`packages/renderer`** (`package.json`, `src/math.ts`, `src/markdown.ts`, `src/html.ts`): renders math formulas at build time with **`temml` `0.14.1`** (MIT, zero dependencies, no browser JavaScript) when `math: true`.
- **`packages/search`** (`src/sections.ts`): threads `math` through section parsing.
- **`tooling/dependencies.test.ts`** and **`pnpm-lock.yaml`**: added `temml`.

## What still fails and why

Top failure counts across the **20 main sites** (a page can fail more than one check):
`text 582`, `left behind 338`, `links 247`, `navigation 204`, `builds 195`, `code 90`, `callouts 83`, `headings 83`, `tabs 68`, `title 62`, `math 51`, `images 23`, `tables 17`, `address 11`, `redirects 2`.

- **Source-generated pages and custom components (`left behind`: 338 main, 141 holdout):** `pydantic` (36), `powertools-python` (51), `netbox` (13), and `uv` (23 `builds` pointing at generated CLI reference) rely on `mkdocstrings` or scripts; `safe` (84) and `bitwarden-contributing` (70) use custom React components (`<Grid>`, `<AdrTable>`).
- **Empty-string MkDocs section titles (`fastapi`: 151 `navigation`):** `docs/en/mkdocs.yml` nests pages under literal `"":` keys; `mkdocs.ts` flattens empty titles because MDX.new's sidebar has no blank-titled groups.
- **Imported Mintlify snippet components (`fastmcp`: 133 `text`):** pages import JSX components such as `VersionBadge` from `/snippets/*.mdx`; the importer does not execute or inline custom JSX component definitions.
- **Footnote ordering and remaining math/link diffs:** `oi-wiki` still accounts for 95 `links` and 40 `math` failures (footnotes moving relative to body links, and remaining inline/block LaTeX spacing differences).
- **Cross-site Docusaurus links (`redux`: 52 `builds`):** internal links point to sibling packages (`/toolkit`, `/react-redux`) outside `docs/`.
- **Broken external-to-root references (`modelcontextprotocol`: 59 `builds`, `optimism`: 17 `builds`):** links to pages outside the imported tree or missing redirect targets.
- **Holdout sites not investigated:** `zenstack` (0/121, all fail `address`), `traefik` (18/169), and `openhands` (213/439) were left untouched per the trial rules so holdout numbers stay honest.

## Visual check (Playwright, 1280×900)

Rendered 6 representative pages across all 5 tools from `dist/site/` in Round 1, then re-checked `safe` and `fastmcp` after Round 2:

| Site                     | Page                                                | Visual & runtime result                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `argo-cd`                | `/getting_started`                                  | Callouts, sidebar, code blocks, and TOC render cleanly. Caught 1 console error (`MutationObserver` expecting a Node) from Argo CD's imported `extra_javascript` assuming MkDocs Material's DOM.            |
| `oi-wiki`                | `/basic/amortized-analysis`                         | Math (`m = 1`, 120 MathML tags, 0 `temml` fallbacks) and tables render cleanly without raw TeX. CJK glyphs showed tofu boxes only because the headless container lacks CJK fonts (same on reference HTML). |
| `fastmcp`                | `/servers/tools`                                    | Clean layout, sidebar, TOC, callouts, and 48 code blocks; no errors or overflow. **Round 2 fixed:** top bar now reads `Discord` and `GitHub` instead of raw URLs.                                          |
| `bitwarden-contributing` | `/contributing/code-style/android-kotlin`           | Clean hierarchy, sidebar, code blocks, breadcrumbs, and TOC; no errors or overflow.                                                                                                                        |
| `safe`                   | `/core-api/transaction-service-guides/transactions` | Body, 9 tab groups, and 22 code blocks render cleanly. **Round 2 fixed:** horizontal overflow eliminated (`overflow: false`); top bar shows only `Contracts ↗` from root `_meta.json`.                     |
| `gitbook-docs`           | `/create-content/openapi/extensions-reference`      | Clean layout, nested sidebar, breadcrumbs, TOC, and expandable `<details>` accordions; no errors or overflow.                                                                                              |

## Scorer changes during the trial

In addition to the three pre-baseline allowances in [`README.md`](README.md), two scorer bugs were fixed in PR #17 (unchanged in Round 2):

1. `reference-mdx.mjs` skipped raw HTML nodes (`<a href=... id=...></a>`) inside GitBook `SUMMARY.md` heading trail labels. Re-scoring `gitbook-docs` and `honkit` in the baseline left both unchanged (35/200 and 0/26).
2. `score.py` extracted TeX source from `<span class="arithmatex">` and `<span class="docs-math">` (when containing `<math>`) inside table cells instead of comparing raw MathML text against literal `\(...\)`. Only `oi-wiki` had math inside tables across all 25 sites (33 pages), and `oi-wiki` timed out in the unmodified baseline, so baseline numbers are unaffected.
