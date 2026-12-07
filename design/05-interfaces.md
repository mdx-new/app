# 05 · The nine interfaces

Each screen is a working HTML page in [`screens/`](screens/). The data is fictional (a company called Kestrel). Where an interface has a product rule behind it, the rule is named, so a designer or engineer can trace the screen back to [`../product/`](../product/README.md).

Two modes are used:

* **Operate**: the app, where someone is getting a job done. Dense, quiet, keyboard-friendly.
* **Read**: the published documentation. Roomy, calm, built for understanding.

---

## 1. Dashboard · `screens/dashboard.html` · Operate

**Purpose.** Answer "what needs me right now?" before "how are we doing?".

**Layout.** A queue first: pages and agent drafts waiting for a person, with filter chips. Then how readers use the docs (a 28-day views chart with hover details), the searches that found no answer (ranked, because these are the next pages to write), the split of agent-drafted, edited and verified pages, what is live, and recent activity.

**What is different from a usual dashboard.** There is no row of big-number cards, no sparklines and no decorative icons. The one chart is the single biggest visual, and the rest are lists, because a ranked list of "searches with no answer" is more useful than a second chart.

**Product rules it shows.** Agents propose and people verify; stale-docs detection; measurable search quality.

## 2. Documentation editor · `screens/editor.html` · Operate

**Purpose.** Edit a page without losing the plain MDX underneath.

**Layout.** Three panes: the page tree, the document, and an inspector. The document is a column of blocks, each with a **proof margin** on the left holding its provenance pip and a comment pin. Select a block to see its details.

**Behaviour that works.**
* Typing into an agent-drafted block changes its pip from dashed to half-filled ("edited").
* **Mark as verified** turns the pip solid with a check.
* **Request review** is disabled while any block is still agent-drafted or stale, and says why.

**Responsive.** Inspector becomes a drawer below 1280px; panes become tabs below 1024px.

**Product rules.** AI authoring is "propose, never auto-publish", with provenance. The editor is a visual layer over Git files, not a separate database.

## 3. Documentation website · `screens/docs-site.html` · Read

**Purpose.** The thing readers actually use.

**Layout.** A top bar with a version menu, search and an **Ask** button. A sidebar, an article, and an "On this page" column that highlights where you are. Margin notes ("Added in v3.1") sit beside the text. The page shows "Verified by Maya Reyes, Dec 3" and "Copy as Markdown".

**Details.** Code tabs with copy, a parameters table, three callout styles, "Was this page helpful?" and previous and next links. The **Ask** dialog answers with numbered citations, and says "I can't answer that from these docs" when it cannot.

**Product rules.** Bring-your-own-model assistant with abstention and citations; versioning; docs that agents can read (Docs MCP server and `llms.txt` are in the sidebar).

## 4. Theme customization · `screens/theme-customizer.html` · Operate

**Purpose.** Let a docs author make the site theirs without being able to break it.

**Layout.** Controls on the left, a live preview on the right. Presets, accent colour, typeface, body size, heading weight, corner radius, reading width, callout style, and whether to show the sidebar and "On this page".

**What is special.** Pick any accent and the system **fixes the contrast for you**, separately for light and dark, and tells you: "5.5:1 on the page (adjusted so text stays readable) Passes". Preview in light or dark, desktop or phone. **Export theme** shows a `theme.json` file. **Reset** can be undone.

**Product rule.** Beautiful *and* customizable: the author's choices are safe by construction.

## 5. Navigation editor · `screens/navigation-editor.html` · Operate

**Purpose.** Shape the sidebar without maintaining a second copy of the structure.

**Layout.** The sidebar follows the folders. This screen shows only **overrides**: a different order, a renamed item, a hidden page. A counter shows how many overrides exist. A live "What readers see" panel is beside it.

**Behaviour.** Drag rows, or select one and press <kbd>Alt</kbd> + arrows, or use the up and down buttons. Hide a page with the eye. New files that are not yet in the sidebar appear under "New in your folders" with an **Add to…** button. **Use folder order** clears all overrides.

**Product rule.** Plain files are the source of truth; the navigation is derived, and only differences are saved (to `nav.json`).

## 6. Agent workspace · `screens/agent-workspace.html` · Operate

**Purpose.** Work with an agent safely.

**Layout.** Tasks on the left, the conversation in the middle, **proposed changes** on the right.

**What is special.**
* The agent's steps are folded into a "what I did" disclosure, so the thread stays readable.
* It **abstains** when unsure ("I could not confirm the maximum value") instead of guessing.
* Each change is a diff with **Accept** and **Reject**. A running meter shows how many are accepted. **Apply accepted changes** does nothing until at least one is accepted.
* A permissions list shows what the agent may do. Publishing is **People only**.

**Product rule.** Agent-native but human-governed: "propose, never auto-publish".

## 7. Search · `screens/search.html` · Read

**Purpose.** Find the answer fast, or learn honestly that it is not there.

**Layout.** One large field. Filter chips with counts, a version menu, an answer card with numbered sources, and results with highlighted terms.

**Behaviour.** Results filter as you type. <kbd>↑</kbd> <kbd>↓</kbd> move through results and <kbd>Enter</kbd> opens one. With no results it says what was searched and suggests clearing a filter. Recent searches are listed. A note says searches run in the browser against a local index.

**Product rule.** Search is local and private by default; the AI answer cites its sources and may refuse.

## 8. Settings · `screens/settings.html` · Operate

**Purpose.** All configuration in one place, in plain language.

**Layout.** A sub-navigation (General, Domain, Access, AI and agents, Members, Danger zone). Each row has a name, one line of help, and its control. A **save bar** appears only when something changed.

**Behaviour.** Model key: show, test, success and error results. Domain: a DNS check. Members: invite, remove (with Undo). Danger zone: deleting the project requires typing its name.

**Product rule.** Bring your own model; self-hostable; everything saved as plain files except secrets, which stay on the server.

## 9. Publishing · `screens/publishing.html` · Operate

**Purpose.** Make going live a calm, checkable decision.

**Layout.** Left: a pipeline of checks (build, links, code samples, accessibility, spelling and terms) and the pages in this release. Right: the release panel and history.

**Behaviour.** The first run **fails at links** and says which two links are broken. After "I fixed them, run again" it passes. Agent drafts are unchecked and disabled ("A person has not verified it") with a **Review it** link. **Publish** needs every check to pass, then asks for confirmation. Each release appears in History with **Restore**.

**Product rule.** Nothing an agent wrote reaches readers until a person verifies it.

---

## How the screens share one shell

`js/app-shell.js` injects the sidebar, top bar tools and command palette, based on `<body data-page="...">`. A new app screen needs only a page body. The docs site and search use their own public header (`dx-` classes) because readers never see the app chrome.
