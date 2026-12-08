# MDX.new brand

The name and logo identify this project. The Apache licence covers the code, not these: a fork
is welcome, but give it its own name and mark (see [`NOTICE`](../NOTICE)).

## Files

| File | Use it for |
| --- | --- |
| [`wordmark.svg`](wordmark.svg) | The logo with the name, on light backgrounds |
| [`wordmark-dark.svg`](wordmark-dark.svg) | The same, on dark backgrounds |
| [`mark.svg`](mark.svg) | The symbol alone, on light backgrounds |
| [`mark-reverse.svg`](mark-reverse.svg) | The symbol alone, on dark backgrounds |
| [`icon.svg`](icon.svg) | The symbol on a navy tile: browser tabs and app icons |
| [`avatar.png`](avatar.png) | Profile picture, 1000 × 1000 pixels |
| [`social-preview.png`](social-preview.png) | The picture shown when the repository is shared, 1280 × 640 |

The symbol is two broken rings, one inside the other, set as if turning against each other.
The outer ring has four pieces and the inner ring has three. The name is set in Geist Serif.

Keep the proportions, leave clear space around the symbol of at least a quarter of its width,
and do not draw it smaller than 16 pixels. Use one colour: navy on light, white on dark.

## Colour

| Name | Value | What it is for |
| --- | --- | --- |
| Primary (navy) | `#0F172A` | The logo and the main button |
| Accent (blue) | `#0896D4` | Highlights: focus outlines, markers, moments of energy |
| Canvas | `#F6F7F8` | The page background |
| Ink | `#181C25` | Text |

**Links use a darker blue, `#06688F`.** The accent blue is too pale to read as text on the
canvas (a contrast of 3.1 to 1, where 4.5 is needed), so it is used for shapes and outlines
and its darker shade is used for words.

In dark mode the background is near-black (`#0D0D0F`), and the main button and links turn
periwinkle (`#6389DB` and `#8CABEE`).

The full set of colours, sizes and spacing is in
[`design/tokens/tokens.json`](../design/tokens/tokens.json).

## Type

| Use | Typeface | Size and line spacing |
| --- | --- | --- |
| Display | Geist Serif | 56 px, 1.0 to 1.12 |
| Headings | Geist Serif | 32 px, 1.15 to 1.3 |
| Body and the dashboard | Geist | 16 px, 1.6 (13 px in the dashboard) |
| Code | Geist Mono | 14 px |

Headings are set in the regular weight: the serif and the size make them headings, not bold.
All three typefaces are under the SIL Open Font License and are stored in the project, so a
published site loads nothing from other companies.

## Shape

Buttons, chips and the current item in a menu are pills. Cards and panels have large rounded
corners (20 px). Borders are thin and quiet, and only things that float (menus, dialogs,
messages) have a shadow.

## Writing

- Say what a thing does in words a non-developer follows.
- Be exact about what is not finished or not tested. That is part of the brand.
- Use sentence case. No hype words, no exclamation marks.
- Write the name as **MDX.new**. In addresses, where dots are not allowed, use `mdxnew`.

**One line:** Rich, fast & open-source documentation platform.

**A sentence:** An open-source documentation platform built on plain files, with a beautiful
reading experience, that you can run entirely yourself.
