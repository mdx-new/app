# The import trial

Can MDX.new really take over somebody's documentation? This folder answers that with public
sites instead of made-up examples. It imports each site, builds it, and compares every page with
what the original tool would have shown.

The sites are in [`sites.json`](sites.json): the repository, the exact commit, and the tool it was
written for. The scores are in [`RESULTS.md`](RESULTS.md). No text from those projects is stored
here.

## What "needs no hand editing" means

This was written before the first score, and is not loosened to reach a number. If a rule has to be
corrected because the scorer was wrong, the change is listed under "Changes to the rules" below and
every site is scored again, before and after.

A page passes when a reader who knows the old page would not notice anything missing on the new
one. **All** of these must hold. One failure fails the page.

| #   | Check               | The page passes when                                                                                                                                                                                                                   |
| --- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Builds              | The page exists on the built site, and the build reports no error in it.                                                                                                                                                               |
| 2   | Address             | The page's old address still leads to it, directly or through a redirect.                                                                                                                                                              |
| 3   | Title               | The page title is the same.                                                                                                                                                                                                            |
| 4   | Text                | The words, numbers and symbols are the same, in the same order. Nothing is missing and nothing is added, so leftover markup such as `!!! note` or `{% raw %}` fails.                                                                   |
| 5   | Headings            | The same headings, in the same order, at the same level.                                                                                                                                                                               |
| 6   | Code                | The same code blocks, character for character, with the same titles. A block that named its language still names one.                                                                                                                  |
| 7   | Tables              | The same tables, with the same rows, columns and cells.                                                                                                                                                                                |
| 8   | Images              | The same images in the same order, with the same descriptions, and every file is really there.                                                                                                                                         |
| 9   | Links               | The same links in the same order. A link to a page goes to the same page, a link to a section goes to the same section, and an outside link has the same address.                                                                      |
| 10  | Callouts            | The same notes and warnings with the same titles. A block that folds still folds.                                                                                                                                                      |
| 11  | Tabs                | The same tab groups with the same labels. Tabs turned into plain sections fail.                                                                                                                                                        |
| 12  | Math                | The same formulas, shown as formulas.                                                                                                                                                                                                  |
| 13  | Navigation          | The sidebar shows the page under the same sections, with the same label, in the same order. A page the old sidebar left out is left out.                                                                                               |
| 14  | Redirects           | Every redirect the old site had to this page still works.                                                                                                                                                                              |
| 15  | Nothing left behind | The original page did not depend on something that only the project's own code can produce: an API reference made from source code, a macro, or a custom component. Such a page always fails, because the reader would miss that part. |

### What is allowed to differ

- Colors, fonts, spacing, icons, and which lines of code are highlighted or numbered.
- Curly and straight quotes, dashes, and other typographic forms of the same character.
- A second top-level heading inside a page is drawn one size smaller, because a page has one title.
- A callout that had no title may show its kind ("Note"). A callout with its own title may show the
  kind as well, as long as its title is there.
- A section's index page may become the section's own link instead of an entry below it.
- Footnotes may be shown beside the text instead of at the bottom.
- An explanation shown when pointing at an abbreviation is **not checked**. Losing it does not fail a
  page. This is a known gap in the check, not a claim that it survives.

### Which pages count

Every page the original tool publishes from the pinned commit, in the site's default language and
newest version, whether or not it is in the sidebar. These are not counted: blog posts, changelog feeds made by a
plugin, pages hand-written in JavaScript, translations, older versions, and pages that do not exist
as files because a script makes them.

A mistake that was already in the original does not count against the import, unless it stops the
new site from building: a link that was already broken may stay broken.

## How a page is compared

The two sides are produced by different programs, so one mistake cannot hide on both sides:

- **The original** is drawn by a separate reference renderer, never by our importer. For MkDocs that
  is Python-Markdown with the `pymdownx` extensions, the same library MkDocs uses. For the others it
  is `remark`, the parser those tools are built on.
- **The import** is read from the finished HTML of `docs build`, which is what a reader gets.

Both HTML pages are turned into the same plain list of facts, and the lists are compared.

The cloned repositories are treated as untrusted. Their build scripts, plugins and dependencies are
never run or installed: only their text is read.

## Run it

```bash
pnpm import-trial fetch            # clone the pinned commits (outside this repository)
pnpm import-trial run              # import, build and score every site
pnpm import-trial run httpx uv     # only these
pnpm import-trial report before.json after.json
```

Python 3.11 or newer and Git are needed. The first run makes a private Python environment and a
small Node one in the scratch folder (`~/.cache/mdxnew-import-trial`, or `--scratch`).

## Changes to the rules

These were made after looking at the first failures and before the baseline was saved, so both
the "before" and the "after" scores use them. Each one is a difference a reader would not call lost
content. The scorer counts the pages that pass only because of one of them, and `RESULTS.md` also
gives the score without them.

1. **A written-out web address may become clickable.** MkDocs shows `https://example.com` as plain
   text unless an extension is on; here it is a link to the same address.
2. **A list the original did not draw may be drawn.** Python-Markdown leaves `- one` as text when
   there is no empty line above it. The import shows the list the writer meant.
3. **The page's own description may be shown under its title.** Some tools only put it in the page's
   hidden metadata. The words are the author's own.

One mistake of the scorer was corrected as well: a tab inside a code block counts as equal to the
spaces the reference library turns it into.

Two further scorer bugs were fixed during the trial and recorded here:

4. **Raw HTML anchors in GitBook `SUMMARY.md` headings** (`<a href=... id=...></a>`) were stripped
   when `reference-mdx.mjs` built section labels. Re-scoring `gitbook-docs` and `honkit` against
   the baseline left both unchanged (35/200 and 0/26).
5. **Math inside table cells** (`<span class="arithmatex">` and `<span class="docs-math">`
   containing `<math>`) is now read as TeX source on both sides in `score.py`, matching body text.
   Only `oi-wiki` had math inside tables across all 25 sites (33 pages), and `oi-wiki` timed out in
   the baseline.

See [`RESULTS.md`](RESULTS.md) for the full before-and-after numbers, what was fixed, what still
fails, and the visual check.
