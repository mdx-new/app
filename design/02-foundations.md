# 02 · Foundations

Every value on this page lives in [`tokens/tokens.json`](tokens/tokens.json). That file is the only place to edit. Running `python3 tools/build-tokens.py` regenerates the CSS variables (`tokens/tokens.css`) and the Tailwind preset (`tokens/tailwind.preset.cjs`). Never edit the generated files by hand.

You can see all of this live in [`system.html`](system.html).

## Colour

### How it is organised

Colour has three layers:

1. **Primitives:** raw steps such as `neutral.700` or `accent.600`. Never used directly in a screen.
2. **Semantic tokens:** names that describe a *job*, such as `--text`, `--surface`, `--accent`, `--danger-subtle`. Screens only use these.
3. **Themes:** the same semantic names get different primitives in light and dark.

Because screens use only job names, switching theme changes everything at once and nothing needs per-theme code.

### The main colours

| Name | Token | Light | Dark |
|---|---|---|---|
| Page | `--bg` | `#F6F7F8` | `#0D0D0F` |
| Card | `--surface` | `#FFFFFF` | `#17181A` |
| Text | `--text` | `#181C25` | `#F2F3F5` |
| Main button | `--ink` | `#0F172A` (navy) | `#6389DB` (periwinkle) |
| Links and blue text | `--accent` | `#06688F` | `#8CABEE` |
| Focus outlines and markers | `--highlight` | `#0896D4` | `#8CABEE` |

The greys lean slightly blue. The light and dark ramps are listed in `tokens.json` under `slate` and `night`.

`--accent` and `--highlight` are two shades of one blue. The brand blue `#0896D4` has a contrast of 3.1 to 1 on the page: enough for an outline or a marker, not enough for words. So words use the darker `--accent`.

### Where each colour is allowed

| Token | Use it for | Never use it for |
|---|---|---|
| `--ink`, `--on-ink` | Primary buttons and the selected chip. | Body text (use `--text`). |
| `--highlight` | Focus outlines, markers, the line beside highlighted code. | Words. |
| `--accent` | The current page, links, the one forward action, items that need a person. | Decoration, large fills, "making it pop". |
| `--success`, `--warning`, `--danger`, `--info` (+ `-subtle`, `-border`) | Status: verified, caution, error or destructive, neutral information. | Brand colour. A danger red is never used for a non-destructive action. |
| `--text`, `--text-2`, `--text-3` | Primary, secondary, tertiary text. | `--text-3` is for metadata only. |
| `--text-disabled` | Disabled controls only. It is deliberately below 4.5:1, which is allowed for disabled UI. | Anything a person must read. |
| `--bg`, `--surface`, `--bg-inset`, `--surface-hover`, `--surface-active` | Page, panels, wells and hover or pressed states. | |
| `--border`, `--border-strong`, `--border-subtle` | Panel edges, input edges, soft dividers. | |

### Contrast, measured

`python3 tools/check-contrast.py` tests every text and background pair, and every control outline, in both themes. Last run: **0 pairs too faint**. Selected readings:

| Pair | Light |
|---|---|
| Text on page | 15.9 : 1 |
| Secondary text on page | 8.7 : 1 |
| Tertiary text on page | 6.1 : 1 |
| Links on page | 5.8 : 1 |
| Text on main button | 17.9 : 1 |

Syntax-highlight colours are checked against the code background too.

### Customer colours

The theme customizer lets a docs author pick any accent. For each theme it adjusts the colour until it reaches at least 5.4:1 on the page, then shows "Passes" or an adjustment note. So a customer cannot publish an unreadable accent by accident.

## Typography

**Typefaces:** Geist Serif (headings), Geist (interface and reading) and Geist Mono (code, file names, numbers in tables). All are under the SIL Open Font License and stored in `fonts/`. Each has a stand-in system font sized to match, so text does not jump when the file arrives.

### Scale

| Token | Size | Used for |
|---|---|---|
| `--fs-2xs` | 11px | The floor: keycaps, tiny meta. Nothing is smaller. |
| `--fs-xs` | 12px | Captions, table headers, helper text |
| `--fs-sm` | 13px | **Default interface text** in app screens |
| `--fs-md` | 14px | Titles inside panels, search results |
| `--fs-base` | 16px | **Reading text** on the docs site |
| `--fs-lg` | 18px | Lede paragraph, small headings |
| `--fs-xl` | 22px | Section headings |
| `--fs-2xl` | 26px | Page headings |
| `--fs-3xl` | 32px | Large page title |
| `--fs-4xl` | 40–56px (fluid) | Display |

Weights: 400, 500, 600. Serif headings use 400: the typeface and the size make them headings.

Line height: tight 1.12 (display), snug 1.3 (headings), ui 1.45 (interface), prose 1.6 (reading).

Letter spacing: only headings are tightened (`-0.02em` display, `-0.01em` heading). **Small text is never tightened.**

### Text styles

Use the utility classes `t-display`, `t-h1` to `t-h4`, `t-title`, `t-body`, `t-ui`, `t-small`, `t-meta`, `t-label`. Long-form content uses `.ds-prose`, which styles headings, lists, code and links inside it.

### Rules

* Sentence case everywhere ("Run checks", not "Run Checks"). No all-caps labels.
* Tabular numerals for any column of figures.
* Reading width is capped at `35.5rem` (`--reading-max`), about 70 characters.
* `text-wrap: pretty` on paragraphs to avoid one-word last lines.

## Spacing

A **4px grid.** Every gap, padding and fixed height is a multiple of 4. There is one 2px step (`--sp-half`) and one 6px step (`--sp-1h`) for small controls.

| Token | Value | Token | Value |
|---|---|---|---|
| `--sp-half` | 2px | `--sp-8` | 32px |
| `--sp-1` | 4px | `--sp-10` | 40px |
| `--sp-1h` | 6px | `--sp-12` | 48px |
| `--sp-2` | 8px | `--sp-16` | 64px |
| `--sp-3` | 12px | `--sp-20` | 80px |
| `--sp-4` | 16px | `--sp-24` | 96px |
| `--sp-5` | 20px | | |
| `--sp-6` | 24px | | |

Rules of thumb: space *inside* a group is smaller than space *between* groups. Panels use 16px padding, page edges 24–32px, and sidebar rows are 32px tall.

### Layout tokens

| Token | Value | Meaning |
|---|---|---|
| `--topbar-h` | 48px | App top bar |
| `--sidebar-w` | 232px | App sidebar |
| `--rail-w` | 52px | Icon-only sidebar on tablets |
| `--tree-w` | 248px | Editor page tree |
| `--inspector-w` | 300px | Editor and agent side panel |
| `--docs-sidebar-w` | 272px | Docs site navigation |
| `--toc-w` | 240px | "On this page" column |
| `--reading-max` | 35.5rem | Longest reading line |
| `--page-max` | 1360px | Widest content area |

## Shape and depth

| Token | Value | Used on |
|---|---|---|
| `--r-xs` | 6px | Keycaps, inline code |
| `--r-sm` | 8px | Menu items, small controls |
| `--r-md` | 10px | Inputs |
| `--r-lg` | 16px | Code blocks, callouts |
| `--r-xl` | 20px | Cards, panels, dialogs |
| `--r-control` | 999px | Buttons, chips, the current menu item |
| `--r-full` | 999px | Badges, avatars |

When one rounded shape sits inside another, the inner radius is the outer radius minus the padding between them.

**Depth:** panels are a 1px border on the page with *no shadow*. Only layers that float above the page (menus, dialogs, toasts, tooltips) use `--shadow-float`, which has two soft layers and is neutral, never coloured. In dark mode, separation comes from surface steps and borders; the shadow is darker.

### Stacking order

`--z-sticky` 10 · `--z-drawer` 40 · `--z-overlay` 50 · `--z-dialog` 60 · `--z-toast` 70 · `--z-tooltip` 80

## Icons

About 70 line icons on a 16px grid with a 1.5px stroke, in `icons/icons.js`. They take the colour of their text. To use one: `<svg data-icon="search"></svg>`; the script fills it in. Sizes: 14 (`ds-icon--sm`), 16 (default), 20 (`ds-icon--lg`).

An icon on its own needs an accessible name (`aria-label` on the button). Every icon-only button in the screens has one.

## Themes

* Light and dark are both complete. Neither is derived from the other.
* The saved choice is applied before the first paint by `js/theme-init.js`, so there is no flash.
* With no saved choice, the page follows the system setting.
* Put `data-theme="light"` or `data-theme="dark"` on **any element** to force that theme for that part only. The theme customizer uses this to preview the reader's site in the opposite theme.
* `color-scheme` is set so native scrollbars and form controls match.
