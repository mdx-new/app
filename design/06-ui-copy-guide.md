# 06 · UI copy guide

How the interface talks. The voice is **plain, specific and calm**: like a colleague who tells you what happened and what to do next.

## Rules

| Rule | Do | Don't |
|---|---|---|
| **Buttons start with a verb** and name the object when it helps | Run checks · Publish 2 pages · Add to Reference · Apply accepted changes | OK · Submit · Yes · No |
| **Sentence case** | Request review | Request Review |
| **Switch labels name the ON state** | Show in the sidebar | Don't hide from the sidebar |
| **Errors say how to fix it**, next to the problem | "The model key was rejected. Check that it is a key for this provider and paste it again." | "Invalid key" · "Oops!" |
| **Empty states point forward** | "No pages yet. Add a folder of MDX files to start." | "Nothing here" |
| **Destructive dialogs name the object** and use verb + object buttons | Title: Delete Kestrel API? Buttons: Delete project · Cancel. Type the project name to confirm. | Are you sure? · Yes · No |
| **Prefer Undo to confirmation** when an action can be reversed | "Member removed. Undo" | A dialog for every small change |
| **Say what a change is compared to** | 12 more than last week | Up 12% |
| **Say who did it** | Drafted by an agent. A person has not verified it. | Content needs attention |
| **Be honest about the unknown** | "I can't answer that from these docs." | An invented answer |
| **No exclamation marks**, no emoji, no hype words | Saved | Saved successfully! 🎉 |
| **No greeting headlines** | Dashboard | Welcome back, Maya! 👋 |
| **Links describe the destination** | Review it · Open in editor | Click here · Learn more |
| **Gate text states the condition plainly** | You can publish once every check passes. | Locked |

## Vocabulary

Use one word for one thing across the whole product.

| Say | Not |
|---|---|
| Page | Document, article, doc (except in a heading like "Documentation editor") |
| Project | Workspace, space, site (a **site** is what readers see; a **project** is what you manage) |
| Publish | Deploy, ship, go live |
| Verify (a person confirms a page) | Approve, sign off |
| Agent | Bot, AI assistant (in the app). Readers see "assistant". |
| Draft | Suggestion (an agent's **proposal** is a change you can accept or reject) |
| Release | Version (a **version** such as v3.2 is a docs version that readers pick) |

## Provenance wording

| State | Text shown |
|---|---|
| Agent-drafted | Drafted by an agent · Not verified |
| Edited by a person | Edited by Maya Reyes · Not yet verified |
| Verified | Verified by Maya Reyes, Dec 3 |
| Stale | May be out of date · Source changed Dec 1 |

## Writing for non-developers

Settings and errors are read by writers, support teams and managers as well as engineers. When a technical term is unavoidable (DNS, branch, MDX), give a one-line plain explanation next to it. For example: "Add this record at your domain provider. It tells the internet that docs.kestrel.example belongs to this project."

## Numbers and dates

* Numbers in tables are right-aligned and use tabular figures.
* Use one format per screen: "Dec 3, 2026", "2 hours ago".
* Sample data is plausible: real-looking names, counts and hashes, never `123,456`, `[X]` or "Lorem ipsum".

## Checklist before shipping any string

1. Does it start with a verb (if it is a button)?
2. Does it say what happens next?
3. If it is an error, does it say how to fix it?
4. Could a new colleague understand it without asking?
5. Would it still read well translated and 40% longer?
