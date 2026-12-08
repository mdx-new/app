---
title: Margin notes, API examples and shortcuts
description: Put asides in the margin, show requests beside their explanation, and read faster.
pageType: how-to
---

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

Only `bash`, `sh` and `shell` examples are run. Another language marked `run` is reported
as a mistake and is not run. Each example gets a new, empty temporary folder (it may create
files there), a small environment (`PATH` and `HOME`, nothing else from the build), 10
seconds and a limited amount of output. An example that exits with an error, takes too long
or cannot start is reported at its file and line, with the first lines of its error.

Keep one example from running by adding `no-run` after the language (`bash no-run`), or a
whole page with `run: false` in its front matter.

This checks examples for mistakes; it is not a sandbox. An example runs as the same user
as the build, and can reach the network and files that user can. That is why it is off by
default, and why a server build never runs examples, even when the setting is on.

## Keyboard shortcuts for readers

| Key | What it does |
| --- | --- |
| `/` or `⌘K` (`Ctrl+K`) | Open search |
| `↑` `↓`, then `Enter` | Move through results and open one |
| `[` and `]` | Previous and next page |
| `Esc` | Close search, a menu or the navigation |

The **Aa** button at the top of every page lets each reader choose light or dark, text size and
line spacing. The choice stays on their device.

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
