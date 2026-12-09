---
title: Margin notes, API examples and shortcuts
description: Put asides in the margin, show requests beside their explanation, and read faster.
pageType: how-to
---

## Pages in another language

A site can be written in more than one language. List them in `docs.config.json`, the first
being the default:

```json
{
  "languages": [
    { "id": "en", "label": "English" },
    { "id": "ja", "label": "日本語", "language": "ja-JP" }
  ]
}
```

The default language keeps the root of the site. Each other language lives in a top-level
folder named by its id, and is served under that name: `docs/ja/index.md` is `/ja`, and
`docs/ja/guides/install.md` is `/ja/guides/install`.

A page has the same address below a language when it has the same path in that folder:
`docs/guides/install.md` and `docs/ja/guides/install.md` are one page in two languages. Then
a language switcher appears at the top, and each page says where its other languages are
(with `hreflang` links) so search engines can tell them apart. A page with no translation
still appears in the switcher, but its link leads to that language's home page.

Each language has its own navigation: `_meta.json` files inside `docs/ja/` arrange the
Japanese sidebar, and pages of one language never appear in another's. Search also keeps
to the reader's language, with an "All languages" choice.

`language` is the BCP 47 tag used for `<html lang>` and `hreflang`. It defaults to the site's
`language` for the default entry, and to the entry's id for the others; set it when the tag
is more exact, such as `pt-BR` for `pt`.

## Margin notes

A margin note holds something worth knowing that would interrupt the sentence: a definition, a
reason, a version remark. On wide screens it sits beside the text. On phones it opens when the
reader taps its mark.

```mdx
Tokens expire after an hour<Sidenote>You can change this in the dashboard.</Sidenote>.
```

Ordinary footnotes (`[^1]`) are shown the same way.

## Requests and responses beside the text

Wrap code blocks in `RequestExample` and `ResponseExample`. On wide screens they stay in view
on the right while the reader goes through the fields. On a phone the order is: what the call
does, the request, the fields, then the response.

````mdx
<RequestExample>

```bash cURL
curl https://api.example.com/events -H "Authorization: Bearer $API_KEY"
```

```python Python
requests.post("https://api.example.com/events", headers=headers)
```

</RequestExample>

<ResponseExample>

```json 200
{ "id": "evt_1" }
```

</ResponseExample>
````

Pages generated from an OpenAPI file get these automatically, with cURL, JavaScript and Python
requests. A reader's choice of language is remembered across pages.

## Examples that are checked

A bash example can be marked with `run` in its fence, and the build runs it:

```bash run
mkdir -p out
echo "hello" > out/note.txt
cat out/note.txt
```

Running is off unless your project turns it on in `docs.config.json`:

```json
{ "code": { "run": true } }
```

Shell examples (`bash`, `sh`, `shell`), Python (`python`, `python3`) and JavaScript
(`js`, `javascript`, `node`) are run, each with its own program. Another language marked
`run` is reported as a mistake and is not run. Each example gets a new, empty temporary folder (it may create
files there), a small environment (`PATH` and `HOME`, nothing else from the build), 10
seconds and a limited amount of output. An example that exits with an error, takes too long
or cannot start is reported at its file and line, with the first lines of its error.

Keep one example from running by adding `no-run` after the language (`bash no-run`), or a
whole page with `run: false` in its front matter.

This checks examples for mistakes; it is not a sandbox. An example runs as the same user
as the build, and can reach the network and files that user can. That is why it is off by
default, and why a server build never runs examples, even when the setting is on.

## Who checked a page

A page can record that a person read it and found it right, and on which day:

```yaml
---
checked:
  by: Maya Reyes
  at: 2026-12-01
---
```

Under the title, a small pip then shows whether that claim still holds. A solid pip with a
tick means **Checked by Maya Reyes on Dec 1, 2026**. If the page has changed in Git since that
day, the pip becomes a warning ring labelled **Not checked since it changed**, and the build
prints a warning naming the file. Both carry the full sentence for screen readers, and the
same text as a tooltip.

The date must be a real day, written as `YYYY-MM-DD`, and cannot be in the future. A check is
only shown when the page has Git history to compare it with: in a project without Git, or a
shallow clone, nothing is claimed either way. A check covers the whole day it names, so a
change made later on that same day is not flagged. The check is a claim written in the
repository, not a signature: anyone who can edit the page can edit it.

## Keyboard shortcuts for readers

| Key | What it does |
| --- | --- |
| `/` or `⌘K` (`Ctrl+K`) | Open search |
| `↑` `↓`, then `Enter` | Move through results and open one |
| `[` and `]` | Previous and next page |
| `Esc` | Close search, a menu or the navigation |

The **Aa** button at the top of every page lets each reader choose light or dark, text size and
line spacing. The choice stays on their device.

## Printing

Every page can be printed or saved as a PDF from the browser. On paper there is no
navigation, sidebar, search or "Copy page" button: just the text, in black on white, with links
underlined. Code blocks and callouts are kept whole rather than split across two pages, and
tabbed examples are printed with all their tabs open.

To print the whole documentation at once, set `print` in `docs.config.json`:

```json
{ "print": true }
```

The build then also writes `/print.html`: every page everyone may read, in sidebar order,
each with its title and starting on a new page. Open it and print it, or use "Save as PDF" in
the print dialog. Pages behind an audience, and blocks written for one, are left out, so the
file is always safe to share.

## Landing pages

A home page can open with a `Hero` and link with `Button`, both written in the page with no
code. Anything you put inside the hero appears under the tagline, usually buttons.

```mdx
<Hero title="Ship the docs" tagline="Straight from your repository." image="./_assets/dashboard.png">
<Button href="/quickstart" icon="zap">Quickstart</Button>
<Button href="/concepts" variant="secondary">Read the concepts</Button>
</Hero>
```

| Component | Props |
| --- | --- |
| `Hero` | `title` (required), `tagline`, `image` (a picture beside the text on wide screens), `align` (`start` or `center`) |
| `Button` | `href` (required), `variant` (`primary` or `secondary`), `icon` |
