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

### The neutral ramp (warm)

Neutrals lean slightly warm, like paper. There are 15 steps from `#FFFFFF` to `#090908`.

| Step | Value | Step | Value |
|---|---|---|---|
| 0 | `#FFFFFF` | 700 | `#4F4D46` |
| 50 | `#FAF9F6` | 800 | `#34332E` |
| 100 | `#F4F3EF` | 850 | `#262522` |
| 150 | `#ECEBE6` | 900 | `#1B1B19` |
| 200 | `#E4E2DC` | 925 | `#151514` |
| 300 | `#D0CEC6` | 950 | `#0E0E0D` |
| 400 | `#A9A69C` | 1000 | `#090908` |
| 500 | `#8A877D` | | |
| 600 | `#6B6860` | | |

### The accent (vermilion)

| Use | Light | Dark |
|---|---|---|
| `--accent` (text, links, marks) | `#BF3F17` | `#FF7B4A` |
| `--accent-hover` | `#A33414` | `#FF946A` |
| `--accent-subtle` (tinted background) | `#FEF1EC` | 13% accent on dark |
| `--on-accent` (text on an accent fill) | `#FFFFFF` | `#190A04` |

The dark accent is lighter on purpose, so it stays readable on a dark page.

### Where each colour is allowed

| Token | Use it for | Never use it for |
|---|---|---|
| `--ink`, `--on-ink` | Primary buttons and the selected chip. | Body text (use `--text`). |
| `--accent` | The current page, links, the one forward action, items that need a person. | Decoration, large fills, "making it pop". |
| `--success`, `--warning`, `--danger`, `--info` (+ `-subtle`, `-border`) | Status: verified, caution, error or destructive, neutral information. | Brand colour. A danger red is never used for a non-destructive action. |
| `--text`, `--text-2`, `--text-3` | Primary, secondary, tertiary text. | `--text-3` is for metadata only. |
| `--text-disabled` | Disabled controls only. It is deliberately below 4.5:1, which is allowed for disabled UI. | Anything a person must read. |
| `--bg`, `--surface`, `--bg-inset`, `--surface-hover`, `--surface-active` | Page, panels, wells and hover or pressed states. | |
| `--border`, `--border-strong`, `--border-subtle` | Panel edges, input edges, soft dividers. | |

### Contrast, measured

`python3 tools/check-contrast.py` tests 33 foreground and background pairs per theme. Last run: **0 pairs below 4.5:1**. Selected readings:

| Pair | Light | Dark |
|---|---|---|
| Text on page | 17.4 : 1 | 17.1 : 1 |
| Secondary text on page | 8.0 : 1 | 8.9 : 1 |
| Tertiary text on page | 5.3 : 1 | 5.8 : 1 |
| Accent on page | 5.1 : 1 | 7.5 : 1 |
| Text on accent button | 5.3 : 1 | 7.5 : 1 |
| Text on ink button | 17.4 : 1 | 17.1 : 1 |

Syntax-highlight colours are checked against the code background too.

### Customer colours

The theme customizer lets a docs author pick any accent. For each theme it adjusts the colour until it reaches at least 5.4:1 on the page, then shows "Passes" or an adjustment note. So a customer cannot publish an unreadable accent by accident.

## Typography

**Typefaces:** Geist (interface and reading) and Geist Mono (code, file names, numbers in tables). Both are variable fonts under the SIL Open Font License, stored in `fonts/`. A system-font fallback is listed in case the files fail to load.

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
| `--fs-2xl` | 28px | Page headings |
| `--fs-3xl` | 36px | Large page title |
| `--fs-4xl` | 36–56px (fluid) | Display, hub heading |

Weights: 400, 500, 600. No bold 700+. Hierarchy comes from size and colour first.

Line height: tight 1.12 (display), snug 1.3 (headings), ui 1.45 (interface), prose 1.7 (reading).

Letter spacing: only headings are tightened (`-0.032em` display, `-0.02em` heading). **Small text is never tightened.**

### Text styles

Use the utility classes `t-display`, `t-h1` to `t-h4`, `t-title`, `t-body`, `t-ui`, `t-small`, `t-meta`, `t-label`. Long-form content uses `.ds-prose`, which styles headings, lists, code and links inside it.

### Rules

* Sentence case everywhere ("Run checks", not "Run Checks"). No all-caps labels.
* Tabular numerals for any column of figures.
* Reading width is capped at 704px (`--reading-max`), about 70 characters.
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
| `--docs-sidebar-w` | 264px | Docs site navigation |
| `--toc-w` | 208px | "On this page" column |
| `--reading-max` | 704px | Longest reading line |
| `--page-max` | 1360px | Widest content area |

## Shape and depth

| Token | Value | Used on |
|---|---|---|
| `--r-xs` | 4px | Keycaps, inline code |
| `--r-sm` | 6px | Buttons, inputs, menu items |
| `--r-md` | 8px | Callouts, small panels |
| `--r-lg` | 12px | Panels, dialogs |
| `--r-xl` | 16px | Large hub cards |
| `--r-full` | 999px | Badges, chips, avatars |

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
