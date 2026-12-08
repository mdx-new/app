---
title: Change how the site looks
description: Presets, colours, fonts, logo, your own CSS and JavaScript, and replacing parts of the layout.
pageType: how-to
---

The look is set by two files at the top of your project: `theme.json` for how things look and
`docs.config.json` for your name, logo and links. Both are checked when you build, with the
line of any mistake. While `docs dev` is running, changes appear as soon as you save.

## Start from your brand colour

```json title="theme.json"
{ "brand": "#1f6feb" }
```

That one line builds a complete light and dark colour scheme: page, text, borders, code and
highlights. Every text colour is worked out from the background behind it, so it stays readable
even if your brand colour is very light.

Two more choices shape the rest:

| Setting | What it changes | Values |
| --- | --- | --- |
| `temperature` | How warm the greys are | `warm`, `neutral`, `cool` |
| `surface` | How the page itself feels | `paper`, `flat`, `tinted` (a hint of your brand) |

## Or pick a preset

```json title="theme.json"
{ "preset": "graphite" }
```

| Preset | Looks like |
| --- | --- |
| `proof` (default) | Cool off-white and navy with one blue accent, serif headings, round buttons |
| `graphite` | Cool white and blue, square corners, callouts marked with a side bar |
| `meadow` | Soft green, round corners, serif headings |

Each has a light and a dark side. Readers get the one their device prefers and can switch.

## Adjust it

Every setting is optional and applies on top of the preset.

| Setting in `theme.json` | What it does | Values |
| --- | --- | --- |
| `accent` | Colour of links and highlights | `{ "light": "#7a1fa2", "dark": "#d7a6ff" }` |
| `appearance` | What readers see first | `system`, `light`, `dark` |
| `font` | A built-in font | `geist` (default), `clear` (very legible), `editorial` (serif for reading), `system`, `serif` |
| `fonts` | Your own font files | see below |
| `fontSize` | Text size of pages, in pixels | 14 to 19 |
| `headingWeight` | How bold headings are | 400 to 700 |
| `radius` | Corner roundness | `square`, `soft`, `round` |
| `density` | Space between things. Text size stays the same | `comfortable`, `compact` |
| `numbering` | Numbers headings (1, 1.1) | `true`, `false` |
| `readingWidth` | Widest a line of text gets, in pixels | 560 to 960 |
| `callouts` | Style of highlighted notes | `tinted`, `bar` |
| `sidebar` | `false` hides the sidebar on wide screens. Phones keep their menu | `true`, `false` |
| `toc` | `false` hides "On this page" | `true`, `false` |

If an accent colour you set yourself would be hard to read against the page, the build warns you.

## A different look for one section or page

The top-level `theme.json` sets the whole site. A `theme.json` inside a content folder sets
the look for the pages in that folder and everything below it, merged over the folders above:

```json title="docs/guides/theme.json"
{ "accent": { "light": "#7a1fa2" }, "font": "editorial", "density": "compact" }
```

A nested folder's file wins over its parent's, key by key, and a page's front matter wins over
its folder:

```yaml
---
title: Trial keys
appearance: dark
theme:
  accent:
    light: "#1d6a4b"
    dark: "#6fd3a4"
  font: clear
  density: compact
---
```

| Where | What it can set |
| --- | --- |
| `theme.json` in any content folder | Every setting in the table above |
| `appearance` in front matter | `system` (follow the device), `light`, `dark` |
| `theme` in front matter | `accent`, `font`, `density` |

A folder file that sets only `accent` keeps the project's fonts and spacing. Fonts you brought
yourself (`fonts`) are set once for the project. A hard-to-read accent gets the same warning as
one in the project's own `theme.json`.

### Your own fonts

Put the font files in your project and name them. Use only fonts you are licensed to publish.

```json title="theme.json"
{ "fonts": { "body": "fonts/text.woff2", "heading": "fonts/display.woff2", "mono": "fonts/code.woff2" } }
```

## Keep a theme in a folder, and share it

A whole look can live in a folder named `theme/` at the top of the project, instead of a single
`theme.json`:

```text
theme/
  theme.json        the same settings as theme.json
  fonts/
    text.woff2
  extra.css
  logo.svg
```

When `theme/theme.json` exists it is the project's theme, and a `theme.json` at the top is not
read. Names inside it are relative to `theme/`, so a font is `"fonts/text.woff2"`. A content
folder with its own `theme.json` still applies on top, as above.

CSS, JavaScript, the logo and the favicon are named in `docs.config.json` as paths from the top
of the project, so a file in the theme folder is `"theme/extra.css"`.

Install a theme someone shared:

```bash
docs theme add ../nice-theme
```

The folder is copied into `theme/`. It refuses to replace an existing theme unless you add
`--force`.

Share yours by writing it out as a folder:

```bash
docs theme eject
```

This writes `theme-export/` (or the folder you name) with `theme.json` and the files it uses.
Send that folder to someone, or put it in another project with `docs theme add`. Layout parts
you replaced with `docs eject` also live in `theme/`, but they are code, so `docs theme eject`
leaves them behind.

## Logo, links and footer

```json title="docs.config.json"
{
  "name": "Kestrel",
  "logo": { "light": "brand/logo-light.svg", "dark": "brand/logo-dark.svg" },
  "favicon": "brand/icon.svg",
  "navbar": {
    "links": [{ "label": "Guides", "href": "/quickstart" }],
    "primary": { "label": "Get a key", "href": "https://kestrel.example/signup" }
  },
  "footer": { "text": "© Kestrel", "links": [{ "label": "Status", "href": "https://status.kestrel.example" }] }
}
```

## Your own CSS and JavaScript

```json title="docs.config.json"
{ "name": "Kestrel", "css": ["brand/extra.css"], "js": ["brand/extra.js"] }
```

Your CSS always wins over the built-in styles, so you do not need `!important`. Colours, corners
and spacing are CSS variables such as `--accent`, `--bg`, `--text` and `--r-md`.

For safety, pages only run scripts that are files of your site. Code written directly inside a
page does not run, and neither do scripts from other addresses, apart from the analytics you turn
on in the settings.

## Replace a part of the layout

```bash
docs eject Footer
```

This writes `theme/Footer.tsx`, a working copy for you to change. The parts are `Navbar`,
`Sidebar`, `Toc`, `Footer` and `Search`. They are drawn to plain HTML when the site is built.
Server builds from a connected repository skip them, because they are code; publish with
`docs deploy` to include them.
