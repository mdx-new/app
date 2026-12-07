# MDX.new design system

This folder holds the complete design system for MDX.new: the colours, type, spacing, components, light and dark themes, animation rules, responsive layouts, and nine finished interfaces. Everything here is real, working HTML, CSS and JavaScript that you can open in a browser. Nothing needs to be installed.

**Start here:** open [`index.html`](index.html) in a browser. It shows all nine screens as thumbnails, in light or dark, and links to the component gallery.

> **About the sample data.** Every screen shows a made-up company called **Kestrel** and its webhook docs. Kestrel is not a real company. The data exists only so the screens look like the real thing.

---

## What is in this folder

| Path | What it is |
|---|---|
| [`index.html`](index.html) | The hub. Thumbnails of the nine screens in light and dark. |
| [`system.html`](system.html) | The gallery. Every colour, type style, spacing step, animation, icon and component, in both themes. |
| [`screens/`](screens/) | The nine interfaces (see below). |
| [`tokens/`](tokens/) | The design tokens (the named values behind every colour, size and timing). `tokens.json` is the one you edit; `tokens.css` and `tailwind.preset.cjs` are generated from it. |
| [`css/`](css/) | The stylesheets: `base.css` (reset and text), `components.css` (the building blocks), `layouts.css` (the screen layouts), `ds.css` (loads all of them). |
| [`js/`](js/), [`icons/`](icons/) | A small script for behaviour (themes, dialogs, menus, command palette) and a set of about 70 line icons. |
| [`fonts/`](fonts/) | Geist, Geist Serif and Geist Mono, all under the SIL Open Font License, stored here so nothing loads from the internet. |
| [`tools/`](tools/) | `build-tokens.py` regenerates the token files. `check-contrast.py` tests every text and background colour pair. |
| [`screenshots/`](screenshots/) | Pictures used by the hub. |

### The written guide

| Document | Read it to learn |
|---|---|
| [01-direction.md](01-direction.md) | What the design is trying to be, and why. Start here if you read only one. |
| [02-foundations.md](02-foundations.md) | Colour, type, spacing, shape and depth, with the actual values. |
| [03-motion-and-responsive.md](03-motion-and-responsive.md) | How things move, and how layouts change from phone to wide monitor. |
| [04-components.md](04-components.md) | Every reusable part, what it is for, and how to use it. |
| [05-interfaces.md](05-interfaces.md) | The nine screens: what each is for and what is special about it. |
| [06-ui-copy-guide.md](06-ui-copy-guide.md) | How the interface talks: buttons, errors, empty states. |
| [07-accessibility-and-qa.md](07-accessibility-and-qa.md) | What was tested, what passed, and what is still open. |

---

## The nine interfaces

| Screen | File | Purpose |
|---|---|---|
| Dashboard | [`screens/dashboard.html`](screens/dashboard.html) | What needs a person, how readers use the docs, what is live. |
| Documentation editor | [`screens/editor.html`](screens/editor.html) | Edit pages block by block. Each block shows who wrote it. |
| Documentation website | [`screens/docs-site.html`](screens/docs-site.html) | What readers see, including an assistant that cites sources. |
| Theme customization | [`screens/theme-customizer.html`](screens/theme-customizer.html) | Change colour, type and shape, with contrast corrected automatically. |
| Navigation editor | [`screens/navigation-editor.html`](screens/navigation-editor.html) | Reorder the sidebar. Only differences from the folder layout are saved. |
| Agent workspace | [`screens/agent-workspace.html`](screens/agent-workspace.html) | Give an AI agent a task, then accept or reject each change it proposes. |
| Search | [`screens/search.html`](screens/search.html) | Highlighted results, filters, and an answer that can say "I don't know". |
| Settings | [`screens/settings.html`](screens/settings.html) | Project, domain, access, model key, agent permissions, members. |
| Publishing | [`screens/publishing.html`](screens/publishing.html) | Run checks, choose what goes live, restore an earlier release. |

Every screen works: buttons respond, dialogs open, the command palette opens with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd>, and the theme switch works. Data is not saved anywhere; a refresh resets the screen.

---

## The idea in plain words

The look follows the [brand kit](../brand/README.md): calm, cool and simple.

* **A quiet canvas.** A very light grey page, white cards with large rounded corners, near-black text.
* **Serif headings, plain text.** Geist Serif for headings, Geist for everything else.
* **Navy for the action, blue for attention.** The main button is a navy pill (periwinkle in dark mode). Blue marks links, focus outlines and the current place.
* **The proof margin.** Beside a piece of writing there can be a small mark that says who wrote it:
  * dashed circle: an agent drafted it and nobody has read it yet
  * half-filled circle: a person edited it
  * solid circle with a check: a person verified it
  * warning ring: it may be out of date

  The shape carries the meaning, so the marks work for people who cannot tell colours apart.

> **The nine screens are earlier prototypes.** They were drawn before this look. They pick up the new colours and fonts from the tokens, but their layouts and wording show the earlier directions. The product itself (the published docs and the dashboard) is the reference.

## How to use it in a real project

1. Link the stylesheet and script:
   ```html
   <script src="js/theme-init.js"></script>      <!-- in <head>, prevents a flash of the wrong theme -->
   <link rel="stylesheet" href="css/ds.css">
   <script src="icons/icons.js"></script>
   <script src="js/ds.js"></script>
   ```
2. Build with the `ds-` classes, for example `<button class="ds-btn ds-btn--primary">Publish 2 pages</button>`. The full list is in [04-components.md](04-components.md).
3. To switch theme on a whole page or on one part of it, set `data-theme="light"` or `data-theme="dark"` on any element.
4. Using Tailwind? Add `tokens/tailwind.preset.cjs` to your config's `presets`.
5. To change a colour or size, edit `tokens/tokens.json` and run:
   ```
   python3 tools/build-tokens.py
   python3 tools/check-contrast.py
   ```
   The second command prints every text and background pair, and every control outline, and fails if any is too faint.

There is no framework to adopt. The classes and script work in plain HTML, and also inside React, Vue, Svelte or Astro.

## What this is not

* It is a design system and a set of working prototypes. It is **not** the product's application code. Saving, Git, the real search index, the AI calls and the publishing pipeline are all pretend. The project's standing rule is to write application code only when the owner says so, and that has not changed.
* The sample data is fictional.
* Nothing here has been tested with real users yet. See [07-accessibility-and-qa.md](07-accessibility-and-qa.md) for what was and was not checked.
