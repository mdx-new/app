# 01 · Direction

## What we are designing for

MDX.new is an open-source documentation platform. The product files in [`../product/`](../product/README.md) set the goals: extremely fast, beautiful and customizable, feature-rich, developer-friendly, agent-native, self-hostable and easy to use. The research in [`../research/`](../research/README.md) shows what people dislike about Mintlify and GitBook: surprise pricing, slow or cluttered editors, AI that invents answers, and docs that quietly go out of date.

The design has two jobs:

1. **Run the work** (writing, reviewing, publishing). These are the *Operate* screens inside the app.
2. **Be read** (the published documentation). This is the *Read* screen.

Both share one set of tokens, but they are tuned differently. App screens are denser (13px interface text). The reading screen is roomier (16px text with 1.7 line spacing, 704px line length).

## The look

The owner chose it in December 2026 with a [brand kit](../brand/README.md): Geist Serif and Geist, navy and one blue on a light grey canvas, and a mark of two broken rings. It replaces two earlier directions (a warm "proofreader's desk", then "Marginalia" from [`../research/design/`](../research/design/README.md)). What carried over from them: short reading lines, margin notes, the provenance marks, and the speed and accessibility limits.

### Three ideas that carry everything

1. **Simple surfaces.** A cool light canvas, white rounded cards, pill buttons. Nothing is decorated that does not need to be.
2. **One blue.** Blue marks links, focus and the current place. The main action is navy (periwinkle in dark mode).
3. **The proof margin.** A piece of writing can carry a small provenance mark. It answers *who wrote this, and has a person checked it?*

| Mark | Meaning | Shape |
|---|---|---|
| `ds-pip--ai` | Drafted by an agent. No person has read it. | Dashed ring |
| `ds-pip--edited` | A person changed it. | Half-filled ring |
| `ds-pip--verified` | A person checked it and signed off. | Solid disc with a check |
| `ds-pip--stale` | The thing it describes may have changed. | Ring with a warning mark |

Shape carries the meaning. Colour only supports it.

The same idea reaches readers. Published pages can show a quiet line such as "Verified by Maya Reyes, Dec 3", and *marginalia*: short notes in the right margin ("Added in v3.1"), like a margin note in a printed book.

## Principles

1. **Chrome is quiet, content is loud.** Panels use a 1px border and no shadow. Only floating things (menus, dialogs, toasts) get a shadow, because they float.
2. **Colour has a job.** Navy = the main action. Blue = links, focus and the current place. Green, amber and red = status only.
3. **Never colour alone.** Every status has an icon, shape or word too.
4. **Provenance is always visible.** Agent output is never mixed in without a mark.
5. **Propose, never auto-publish.** Anything an agent changes appears as a proposal with Accept and Reject. Publishing stays a human action. (This follows the product rule.)
6. **Plain files, no lock-in.** The interfaces say where things are stored ("saved as `nav.json` in your repository") because the product promise is that your files are the source of truth.
7. **Fast to read, fast to use.** No loading flourishes. Motion confirms an action in 140–220ms and then gets out of the way.
8. **Every state is designed.** Empty, loading, error, success, disabled and unsaved all exist on the screens that need them.

## What we avoided

These are the habits that make software look machine-made. The design avoids all of them, and the check script `signs.mjs` was run on the pages to catch them:

* gradient text, glowing borders, frosted glass, and purple-to-blue gradients
* a row of identical "hero metric" cards with sparklines
* emoji used as icons
* small all-caps labels above headings
* cards inside cards
* hype words ("supercharge", "unlock", "seamless")
* "Yes" and "No" as button labels
* generic greetings ("Welcome back! 👋")

## Voice in one line

Plain, specific and calm. It tells you what happened and what to do next. See [06-ui-copy-guide.md](06-ui-copy-guide.md).

## Decisions that can change

| Decision | Reason | Easy to change? |
|---|---|---|
| Navy and blue | The owner's brand kit. | Yes: the values in `tokens.json`. Contrast is re-checked by the script. |
| Geist, Geist Serif and Geist Mono | The owner's brand kit; open licence. | Yes: swap the font files and the three font tokens. |
