# 01 · Direction

## What we are designing for

MDX.new is an open-source documentation platform. The product files in [`../product/`](../product/README.md) set the goals: extremely fast, beautiful and customizable, feature-rich, developer-friendly, agent-native, self-hostable and easy to use. The research in [`../research/`](../research/README.md) shows what people dislike about Mintlify and GitBook: surprise pricing, slow or cluttered editors, AI that invents answers, and docs that quietly go out of date.

The design has two jobs:

1. **Run the work** (writing, reviewing, publishing). These are the *Operate* screens inside the app.
2. **Be read** (the published documentation). This is the *Read* screen.

Both share one set of tokens, but they are tuned differently. App screens are denser (13px interface text). The reading screen is roomier (16px text with 1.7 line spacing, 704px line length).

## Inspiration, and what we did not copy

The brief named Linear, Vercel and Mintlify as inspiration. We took the lessons, not the looks.

| From | What we learned | What we deliberately did differently |
|---|---|---|
| **Linear** | Speed you can feel, dense lists, a keyboard-first command palette, quiet chrome. | Linear is cool grey and violet. We use warm neutrals and vermilion. |
| **Vercel** | Confident black and white, hairline borders, very clear status. | Vercel is stark and monochrome. We keep the ink button but add paper warmth and one accent. |
| **Mintlify** | Docs that feel like a product: calm reading, nice code blocks, generous space. | Mintlify is green and soft. Ours is ink and red pen, with marginal notes. |

No competitor colour, name, logo or layout was copied.

## The concept: the proofreader's desk

Docs are written by many hands, now including agents. The most important question on any page is *who wrote this, and has a person checked it?* So the whole system is built around answering that question visibly.

### Three ideas that carry everything

1. **Ink on paper.** Backgrounds are warm paper tones. Text is near-black ink. Primary buttons are filled with ink. The result feels like a desk, not a dashboard.
2. **One red pen.** Vermilion marks the single thing that needs a person: a review waiting, the Publish button, the current page in the sidebar. It is never decoration. If everything were red, nothing would be.
3. **The proof margin.** Every block has a small provenance mark in its margin. It is the signature of the product, and it is the one thing no other docs tool has.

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
2. **Colour has a job.** Ink = primary. Vermilion = needs a person or the next step. Green, amber, red and blue = status only.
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
| Vermilion accent | Distinct from every competitor's colour. | Yes: one value in `tokens.json`. Contrast is re-checked by the script. |
| Geist and Geist Mono | Open licence, excellent legibility, tabular numerals. | Yes: swap the font files and the two font tokens. |
| Warm neutrals | Gives the paper feel. | Yes, but all neutral steps should move together. |
| Provenance pips as the signature | Matches the product's agent-native and verified-docs position. | The shapes are fixed by meaning. Their colours can change. |
| Framework-free CSS and JS | Works anywhere, no build step. | Components can be wrapped in React or Vue later without changing the CSS. |
