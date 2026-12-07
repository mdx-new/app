# 07 · Accessibility and quality checks

This page says what was built in, what was actually tested, and what was **not** tested. It is written so you can trust the claims it makes, and know where to look next.

## Built in

| Area | What the system does |
|---|---|
| Colour contrast | Every text and background pair in both themes is at least **4.5:1**, enforced by `tools/check-contrast.py` (33 pairs per theme). The theme customizer repairs custom accent colours automatically. |
| Not colour alone | Status always has a word or shape: provenance pips differ by shape; badges carry text; errors carry an icon and a sentence; diffs carry `+` and `-`. |
| Keyboard | Everything can be reached by keyboard. Menus, tabs, tree, command palette and result lists take arrow keys. Dialogs use the native `<dialog>` (focus stays inside, Esc closes). Reordering in the navigation editor works with <kbd>Alt</kbd> + arrows, as well as drag. |
| Focus | A visible 2px vermilion focus ring on every interactive element (`:focus-visible`). |
| Names | Icon-only buttons have `aria-label`s. Landmarks and headings are used (each page has one `h1`; heading levels do not skip). |
| Forms | Every control has a visible label. Errors sit beside the field. |
| Motion | Respects "reduce motion": transitions and animations collapse to one frame and nothing repeats. |
| Touch | 44px targets below 720px, 16px input text so phones do not zoom on focus. |
| Zoom and reflow | Layouts reflow to one column at 320px, with no sideways page scroll. |
| Language and fonts | `lang="en"` on every page. Fonts are self-hosted. |

## What was tested, and how

| Check | Tool and scope | Result |
|---|---|---|
| Contrast of all token pairs | `python3 tools/check-contrast.py` | **0 of 33 pairs below 4.5:1** in light and in dark. |
| Page renders and no sideways scroll or console errors | Headless Chrome via `shoot.mjs`: 11 pages × 4 widths (**320, 390, 1440, 2560**), light theme, final run | **All 44 captures clean.** |
| Dark theme | Headless Chrome at 390 and 1440 | Reviewed by eye on: dashboard, editor, docs site, agent workspace, theme customizer, navigation editor, publishing, search, settings (mobile). Not every width of every page was reviewed in dark. |
| Rendered contrast, touch size, small text, missing names | `check.mjs` on all pages | Real findings fixed (diff line numbers, pressed-chip counts, focus style on the page title, missing `h1` in the editor, switch and range height, text below 11px, phone touch targets). Remaining reports are explained below. |
| Machine-made design tells | `signs.mjs` on the pages | "No tells found" after fixes. Looping animations in `system.html` are intentional loading demos. |
| Design anti-patterns | `impeccable detect` on HTML and CSS | Skipped heading levels found and fixed. Two kinds of warning remain, explained below. |
| Interaction | The pages were driven in the browser while building: palette, menus, dialogs, tabs, switches, toasts, drag and reorder, accept and reject, publish flow, settings validation | Worked at the time of building. There is no automated test suite. |

## Known remaining items (honest list)

1. **"Flat type hierarchy" warnings from the detector (7 pages).** It reads heading sizes from the source and cannot resolve the CSS variables that set them, so it reports every heading as 16px. On screen the sizes are clearly different (see the screenshots). Treated as a false reading, not fixed.
2. **11px text on the agent workspace** (line 100) and on keycaps, project glyphs and metadata. 11px is the system's stated minimum. If you want a higher floor, change `--fs-2xs` to 12px in `tokens.json`.
3. **Desktop controls are 28–32px tall.** The 44px target applies below 720px only. This suits pointer use and dense screens, but is smaller than WCAG 2.2's "enhanced" target guidance. It meets the minimum (24px) of the standard.
4. **Inline links** are shorter than 24px, which the standard allows when a link sits in a sentence.
5. **Checker readings judged false:** one "This period" label reported at 1.18:1 (the real computed pair is `--text-2` on `--surface`, about 8:1), one "Read more" link in the theme-customizer preview at 320px, and the disabled-state demo in `system.html`, which is intentionally low contrast.
6. **Reduced-motion catch-all was added at the end** (`css/base.css`) and has not been separately emulated and screenshotted.

## Not tested

* **Screen readers** (VoiceOver, NVDA, JAWS, TalkBack). The structure follows good practice, but nobody has listened to it.
* **Real devices.** Only emulated widths in desktop Chrome were used.
* **Other browsers.** Safari and Firefox were not tested. The CSS uses modern features (`dvh`, `:focus-visible`, `text-wrap`, native `<dialog>`) that current versions support.
* **Windows high-contrast mode, print styles beyond a basic hide rule, right-to-left languages, long translated strings.**
* **People.** No user testing. Layout choices come from the research, not from observing use.
* **Performance.** The pages are small and have no framework, but no formal timing was measured.

## How to re-run the checks

```
# 1. Colour pairs
python3 tools/build-tokens.py
python3 tools/check-contrast.py

# 2. Open any page, then try: Tab through it, use the keyboard only,
#    turn on "Reduce motion" in your system settings, zoom to 200%,
#    resize to 320px wide, and switch themes with the moon button.
```

## Before adding a new screen

1. Use tokens and `ds-` components only. No fixed colours.
2. Give it exactly one `h1`, with heading levels that do not skip.
3. Give every icon-only control an `aria-label`.
4. Design its empty, loading, error and unsaved states.
5. Check it at 320px and at 2560px, in both themes.
6. Run the contrast script, and tab through it once.
