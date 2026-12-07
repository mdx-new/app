# 04 · Components

All components are plain CSS classes prefixed `ds-` in [`css/components.css`](css/components.css), with behaviour in [`js/ds.js`](js/ds.js). Every one is shown live, in both themes, in [`system.html`](system.html). Screen-level layouts (app shell, editor panes, docs site grid) are in [`css/layouts.css`](css/layouts.css).

## Using a component

```html
<button class="ds-btn ds-btn--primary">Publish 2 pages</button>
```

Class names follow one pattern: `ds-name` for the thing, `ds-name--variant` for a variation, `ds-name-part` for a piece inside it. Size and state are attributes where the platform already has them (`disabled`, `aria-pressed`, `aria-selected`, `aria-current`, `aria-checked`), so the markup stays accessible by default.

## Actions

| Component | Classes | Notes |
|---|---|---|
| Button | `ds-btn` + `--primary` (ink fill), `--secondary` (outline), `--ghost`, `--accent` (vermilion, **one per screen**, the forward step), `--danger` (outline), `--danger-solid` | Sizes `--sm`, default, `--lg`. `--icon` for icon-only (needs `aria-label`). `ds-btn-group` joins buttons. Heights 32 on desktop, 44 on phones. |
| Link | `ds-link` | Vermilion, underlined on hover. |
| Menu | `ds-menu-wrap`, `ds-menu`, `ds-menu-item` (`--danger`), `ds-menu-label` | Opens from a trigger, arrow keys move, Esc closes, closes on outside click. A checked item shows a tick. |
| Command palette | `ds-cmd`, `ds-cmd-input`, `ds-cmd-list`, `ds-cmd-group`, `ds-cmd-item`, `ds-cmd-foot` | Opens with <kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>K</kbd>. Filters as you type. Shows an empty state. Injected on every app screen by `app-shell.js`. |
| Chip | `ds-chip` | A filter toggle. `aria-pressed="true"` fills it with ink. Can hold a count. |
| Segmented control | `ds-segmented` | Pick one of a few views (Light / Dark). |

## Forms

| Component | Classes | Notes |
|---|---|---|
| Field | `ds-field`, `ds-hint`, `ds-error` | Label above, hint below, error replaces the hint. Errors say what to do. |
| Text input | `ds-input` (`--mono`), `ds-textarea`, `ds-input-group`, `ds-addon` | 32px desktop, 44px at 16px text on phones. |
| Select | `ds-select` | The native `<select>`, restyled. |
| Search field | `ds-search` | Icon and optional keycap hint. |
| Checkbox, radio | `ds-check`, `ds-radio` | 18px (22px on phones). |
| Switch | `ds-switch` | 40×24. **The label names the ON state** ("Show in the sidebar"). |
| Range | `ds-range` | 24px tall hit area. |

## Status and provenance

| Component | Classes | Notes |
|---|---|---|
| **Provenance pip** | `ds-pip` + `--ai`, `--edited`, `--verified`, `--stale` | The signature mark. Dashed, half, solid with a check, warning ring. 14px. Always paired with text or a tooltip. |
| Badge | `ds-badge` + `--success`, `--warning`, `--danger`, `--info`, `--accent`, `--outline` | Short status words. |
| Dot | `ds-dot` | A tiny live indicator, with an optional ping. |
| Progress | `ds-progress` | Determinate and indeterminate. |
| Skeleton | `ds-skeleton` | Loading placeholder. |
| Pipeline | `ds-pipeline`, `ds-stage` (`data-state` = waiting, running, done, failed) | Used on Publishing for the checks. |
| Banner | `ds-banner` | A page-wide notice. |
| Callout | `ds-callout` + `--tip`, `--info`, `--warning`, `--danger` | In docs content and in-app notices. Icon, title and text. |
| Toast | `ds-toast`, `ds-toast-region` (`--success`, `--danger`) | Triggered with `DS.toast({...})`. Takes an action such as Undo (`action: { label, onClick }`). Leaves after 4.5s. |
| Empty state | `ds-empty` | A heading, one sentence, one next action. |

## Containers and layout

| Component | Classes | Notes |
|---|---|---|
| Panel | `ds-panel`, `ds-panel-head`, `ds-panel-body`, `--flush` | The basic container. A 1px border and no shadow. **Never nest a panel in a panel.** |
| Dialog | `ds-dialog` (`--wide`), `-head`, `-body`, `-foot` | Native `<dialog>`: focus is trapped, Esc closes. Open with `data-dialog-open="id"`, close with `data-dialog-close`. |
| Tabs | `ds-tabs` (`--pill`), `ds-tab`, `ds-tabpanel` | Arrow keys move, `aria-selected` marks the active one. |
| Tree | `ds-tree`, `ds-tree-row`, `ds-tree-label` | Page tree. Folders expand with the keyboard. |
| Breadcrumbs | `ds-crumbs` | |
| Key-value list | `ds-kv` | Version, Commit, Changes. |
| Split, divider, inline | `ds-split`, `ds-divide`, `ds-inline`, `ds-row`, `ds-stack`, `ds-spacer` | Simple layout helpers. |
| Avatar | `ds-avatar`, `ds-avatars`, `--agent` | Person initials, or a robot glyph for an agent. Stacks overlap by 4px. |

## Content (used in docs and the editor)

| Component | Classes | Notes |
|---|---|---|
| Prose | `ds-prose` | Styles every heading, paragraph, list and link inside it for reading. |
| Code block | `ds-code` (`--numbered`), `-head`, `-title`, `-copy` | Language tabs, line numbers, a highlighted line, a copy button. Syntax colours are tokens. |
| Inline code | `ds-inline-code` | |
| Keycap | `ds-kbd` | For shortcuts. |
| Table | `ds-table`, `--params`, `ds-table-wrap` | Scrolls sideways in its own box. |
| Diff | `ds-diff`, `-file`, `-line` (`--add`, `--del`, `--gap`) | Added and removed lines, with line numbers. Used in the agent workspace. |
| Margin note | `ds-margin-note` | Marginalia in the docs site. |
| Timeline | `ds-timeline`, `ds-tl` | Activity and release history. |

## Behaviours in `ds.js`

| Feature | How to use it |
|---|---|
| Icons | `<svg data-icon="name">` is filled in. Call `DS.icons(root)` after adding markup. |
| Theme | `data-theme-toggle` on a button, or `DS.setTheme("dark")`. Choice is remembered. |
| Toast | `DS.toast({ title, body, tone, action: { label, onClick }, duration })` |
| Dialog | `data-dialog-open="id"` and `data-dialog-close` |
| Copy | `data-copy="text"` or `data-copy-target="#id"` |
| Drawers | `data-drawer-toggle`, `data-inspector-toggle` |
| Palette | <kbd>⌘/Ctrl + K</kbd>, or `data-search` |

## Rules every component follows

1. **Four states at least:** rest, hover, focus-visible, and disabled. Pressed and selected are added where relevant.
2. **Focus ring:** a 2px vermilion outline with a 2px offset, shown for keyboard use. It is never removed.
3. **No colour-only meaning.** A status badge has a word; a pip has a shape.
4. **Verb-first labels.** Buttons say what they do: "Run checks", "Add to Reference", "Apply accepted changes".
5. **Destructive actions** use the danger style, name the object in the confirmation, and (for irreversible ones such as deleting a project) require typing its name. Reversible ones act at once and offer **Undo**.
6. **Touch targets** are 44px on phones.
7. **Every component works in both themes** because it uses tokens, never fixed colours.
