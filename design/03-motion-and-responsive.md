# 03 · Motion and responsive layouts

## Motion

### The rule

Motion confirms what you did. It never makes you wait, and it never decorates. If an animation would play every time someone does a common action, it is removed.

### Durations

| Token | Time | Used for |
|---|---|---|
| `--dur-instant` | 80ms | Press feedback, checkbox ticks |
| `--dur-fast` | 140ms | Hover, focus, colour changes |
| `--dur-base` | 220ms | Menus, tabs, switches, drawers opening |
| `--dur-slow` | 360ms | Dialogs, toasts entering |
| `--dur-slower` | 520ms | Reserved for rare, larger moves. Not used by any current screen. |

### Curves

| Token | Curve | Used for |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Things **entering**: fast start, soft landing. The default. |
| `--ease-in` | `cubic-bezier(0.7, 0, 0.84, 0)` | Things **leaving**. |
| `--ease-inout` | `cubic-bezier(0.65, 0, 0.35, 1)` | Things that move from one place to another on screen. |

### What moves

| Element | Motion |
|---|---|
| Buttons, rows, links | Colour change on hover (140ms). A slight press on `:active`. |
| Menus and popovers | Fade in with a 4px drop and a 98% to 100% scale (`ds-pop`). |
| Dialogs | Fade, an 8px rise and a small scale-up from 98.5%, over a dimmed backdrop (`ds-rise`, `ds-fade`). |
| Drawers (mobile sidebar, inspector) | Slide in from the edge over 360ms (`--dur-slow`), with a scrim. |
| Toasts | Rise in from the bottom, leave after 4.5 seconds by default, or sooner on dismiss. |
| Switches | The thumb slides 16px (220ms). |
| Tabs, chips | Colour and underline change (140ms). |
| Skeletons | A slow shimmer, only while loading. |
| Pipeline steps (Publishing) | A spinning ring while a check runs, then a tick or a cross. |

Only `transform`, `opacity` and colour are animated. Width, height and position are never animated, so nothing causes the page to reflow.

### Reduced motion

If the person's system says *reduce motion*, every transition and animation collapses to a single instant frame and nothing repeats. Spinners, shimmers and the live-dot ping stop. The meaning of each is also carried by something static (a label, a tick, a colour), so nothing is lost. This lives in two places: the duration tokens in `tokens.css`, and a catch-all rule at the end of `css/base.css`.

### Looking at it

[`system.html`](system.html), section "Motion", has live demos of each duration and curve, and buttons that trigger real toasts.

---

## Responsive layouts

### Breakpoints

| Name | Starts at | What changes |
|---|---|---|
| Small phone | 320px | The smallest width tested. No sideways scrolling. |
| Phone | 480px | |
| Tablet | 720px | The sidebar shrinks to icons; touch targets relax from 44px to desktop sizes. |
| Laptop | 1024px | The full sidebar appears. |
| Desktop | 1280px | Three-pane editor appears. |
| Wide | 1600px | Content stops growing and centres. |

The rule: **design for 320px first, then add.** Nothing is hidden to make it fit that a person could need; it is moved into a menu, drawer or tab instead.

### The app shell

| Width | Sidebar | Top bar |
|---|---|---|
| ≥ 1024px | Full sidebar (232px) with labels | Breadcrumb, search, theme, avatar |
| 720–1023px | Icon rail (52px) | Same |
| < 720px | Hidden. A menu button opens it as a **drawer** over a dimmed page. | Menu button, page title, search, theme |
| ≤ 420px | | The avatar and long button labels hide, leaving the icon. |

### The editor and agent workspace

| Width | Layout |
|---|---|
| ≥ 1280px | Three panes side by side: page tree, document, inspector. |
| 1024–1279px | Tree and document stay. The inspector becomes a **drawer**, opened by a "Details" button. |
| < 1024px | One pane at a time, switched with tabs at the top ("Pages", "Document", "Details"). |

### The docs site

| Width | Layout |
|---|---|
| ≥ 1280px | Sidebar, article, and an "On this page" column. Margin notes sit in the right margin. |
| 1024–1279px | The "On this page" column becomes a collapsible disclosure at the top of the article. Margin notes move inline, under the text they refer to. |
| < 1024px | The sidebar becomes a drawer opened by a menu button. The top links hide. |

### Everything else

* **Tables** scroll sideways inside their own box (`ds-table-wrap`) on narrow screens. The page itself never scrolls sideways.
* **Dialogs** become full-width sheets on phones.
* **Forms** go single column, with 44px inputs at 16px text (this also stops iOS from zooming in on focus).
* **Buttons** in a row wrap, or stack, instead of shrinking.
* **Wide screens (2560px):** the content stays at a readable maximum and centres. Reading lines never go beyond 704px.

### Touch targets

Below 720px, interactive controls are at least **44px** tall (buttons 44, small buttons 40, tabs 44, menu items 40, tree rows 40, switches 40×24 with a larger hit area). On desktop, controls are 28–32px, which suits pointer use and dense screens.

### What was tested

Every page was loaded in headless Chrome at **320, 390, 1440 and 2560px** (light), plus 390 and 1440 (dark) for several. See [07-accessibility-and-qa.md](07-accessibility-and-qa.md) for results.
