# PLAN: make MDX.new the best documentation product

**Last updated:** 2026-12-07. This is the product plan. The owner asked for it on that day:
"make this literally the best app we possibly can". It decides the order of work from here on and
replaces the order in [`product/09-roadmap.md`](product/09-roadmap.md). What is built and checked
is recorded in [`PROJECT-STATUS.md`](PROJECT-STATUS.md).

## 1. The goal in one sentence

**Bring your docs over in ten minutes, make them look like nothing else, let anyone fix them,
know they are still true, and own all of it.**

## 2. Where we honestly are

The product is **wide but unproven**. Most of a documentation platform exists and passes its own
tests. Almost none of it has met the real world.

* Nobody can install it without the source code: nothing is published.
* Nobody can move to it: there are no importers.
* Nobody outside the project has used it.
* It has been looked at in one browser (Chrome), on one computer.
* GitHub, email, single sign-on, file storage and the AI models were tested against stand-ins only.

So the first job is not a new feature. It is making what exists work for a stranger.

## 3. The five things that make it the best

Everything on this list has to be excellent. Everything else only has to be good.

### 1. Start in seconds

* One command makes a working site; one more puts it online.
* **A front door where you start writing immediately.** Open the address and you are in a live
  editor with a styled page beside it. No account until you want to keep it.
* **Paste an existing docs repository and see it rebuilt** in your colors, before signing up.

If the project takes the address `mdx.new`, this front door is not optional: the registry that
runs `.new` requires that visiting such an address puts you straight into creating something
([`.new` registration policy](https://registry.google/policies/registration/new), read
2026-12-07). Whether that address can be had has not been checked.

### 2. Make it unmistakably yours

Anything you can see, you can change. In this order, each step usable on its own:

1. Every color, font, size, space, shadow and animation, with different looks per section or page.
2. Building blocks for home and landing pages, with no code.
3. Every part of a page: swap it, hide it, or add your own above or below it.
4. Themes as folders that anyone can copy, install and share.
5. A visual theme editor with live preview that saves ordinary files for review.
6. For developers: replace a whole page with your own component.

Pages stay readable and fast by default. If your changes break that, the build warns you and
shows where; it does not stop you.

### 3. Anyone can write

* A visual editor that saves clean, readable files and never mangles what it did not touch.
* Fix a typo or suggest a change from the published page, with no Git account.
* Comments, review and a preview link before anything goes live.

### 4. Docs that stay true

This is the part no one else does well, and the reason to stay.

* Code examples are **run** during the build, and the build says which ones no longer work.
* A pull request that changes code names the pages that are now out of date.
* Every section can show who wrote it and who last checked it (the provenance marks).
* Questions the docs could not answer become a to-do list for the writers.

### 5. Made for AI agents, with proof

Agents can already read, search and propose changes. What is missing is evidence: a report of
which agents read which pages, what they asked, where they failed, and a score for how well the
assistant answers a set of test questions about your docs.

### Underneath all five

Fast, accessible, private pages that stay private, plain files you can take anywhere, and
everything free to run yourself.

## 4. The order of work

A stage is finished when its test passes, not when its features exist. Sizes are relative (small,
medium, large). There are no dates, because there is no measured speed of work yet. The one fixed
date is outside our control: Material for MkDocs reaches its end of life on **2027-05-05**
([announcement](https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/)), and its
users will be looking for a new home before then.

### Stage 1: Make it real (medium)

* Push to GitHub and get the automated checks passing there.
* Publish the command and the container image.
* Try the real services: GitHub, an email sender, one sign-in provider, file storage, one AI model.
* Test Safari, Firefox, real phones and a screen reader; put the browser checks into the test run.
* A public demo site, and our own documentation published with MDX.new.
* Hosting guides for the common static hosts.

**Done when** a person who has never seen the project gets a site online in under ten minutes
using only the written guide, three times out of three.

### Stage 2: Move in and make it yours (large)

* Importers with redirects and a report of what did not convert: **MkDocs first** (because of the
  date), then Mintlify, then GitBook, then Docusaurus.
* Customization steps 1 to 4 above.
* Social share pictures, drawn at build time. Diagrams drawn at build time.
* The front door: a live editor in the browser, and "paste a repository, see it rebuilt".

**Done when** 20 real public documentation sites import with at least 95% of pages needing no
hand editing, and five outside teams have moved a site over and say it looks better than before.

### Stage 3: Anyone can write (large)

* The visual editor (`packages/editor` + Tiptap 3 in Studio), built with source-preserving
  saves and round-trip tested across 7,987 public pages; still needs real-user, Safari,
  Firefox, and screen-reader testing.
* Suggest a change from the page; comments and review; the visual theme editor.

**Done when** someone who does not write code changes a page and gets it published without help,
and a year's worth of imported pages survive open-and-save with no unwanted changes.

### Stage 4: Docs that stay true (large)

* Run code examples; flag stale pages on pull requests; show who checked what.
* Reader analytics that stay on your server; the list of unanswered questions; the agent report.
* A quality test for the assistant that each project can run.

**Done when** outside teams find and fix real mistakes with it that they did not know about.

### Stage 5: Go big (large)

A "try this request" panel for APIs, more languages, several products in one site, PDF export,
SAML sign-in, long-term-support releases, an outside security review, and the paid hosted service.

**Done when** teams run it in production and pay for hosting or support.

## 5. The quality bar for every release

The targets are our own proposals, not industry standards.

| Measure | Target | Today |
|---|---|---|
| From nothing to a site online | Under 10 minutes | Cannot be measured: not published |
| Main content visible on a slow phone | Under 1.5 s | 1.1 s on the sample site (simulated, 2026-12-06) |
| JavaScript on a docs page | Under 50 KB | 6.8 KB; pages with diagrams load about 250 KB more |
| Rebuild after editing one page, 10,000 pages | Under 0.3 s | 2.7 s: **missed** |
| Accessibility (WCAG 2.2 AA) | Passes, including by hand | Automated checks pass; no screen reader testing |
| Browsers and devices | Chrome, Safari, Firefox, real phones | Chrome only |
| Pages that import cleanly | At least 95% | 65.4% on 20 main sites, 38.8% on 5 holdout sites, 60.3% overall (5.2% baseline; 2026-12-25): **missed** |
| Private words reaching a reader without access | None, ever | None found by the leak test |

## 6. What we will not do

* Add features while a stage's test is failing. Breadth is already our biggest risk.
* Charge per seat, per reader or per AI credit, or keep a feature for paying users only.
* Let AI publish without a person approving it.
* Run a stranger's code on the server without a real sandbox.
* Turn into a general website builder. Customization serves documentation.

## 7. Risks

| Risk | What we do about it |
|---|---|
| Wide but shallow: many features, none trusted | The stage tests, and real users from stage 1 |
| The visual editor damages people's files | It comes after the format has settled, behind round-trip tests |
| Endless customization makes slow or ugly sites | Good defaults, warnings with the exact cause, themes to start from |
| Zensical keeps most MkDocs users | The importer must be painless; also serve Mintlify and GitBook users |
| "MDX" is already the name of a [well-known open-source project](https://mdxjs.com) | Decide the name before the public launch |
| Too few people to maintain it | Small stable parts, contributor guides, no feature we cannot support |

## 8. What the product hands to marketing

A demo anyone can try without an account, a ten-minute move from the tools they use now,
before-and-after pictures of imported sites, a public speed comparison anyone can rerun, and a
gallery of themes.

## 9. What only the owner can do

1. Create the GitHub organization and an empty repository (notes in `launch/GITHUB-SETUP.md`,
   kept off GitHub), then send the address.
2. Choose the name and web address.
3. Find five teams willing to try it and say what is wrong.
4. Provide accounts for stage 1: a GitHub App, an email sender, an AI model key, a place for the
   demo, and the accounts that publish the command and the image.
5. Give a private contact for `CODE_OF_CONDUCT.md` and turn on GitHub's private vulnerability
   reporting.

## 10. Standing decisions

* **One codebase, Apache-2.0**, four parts: Core (command line and build), Server (private docs,
  assistant, agents), Studio (editing), Cloud (paid hosting).
* **Plain files in the user's Git repository** are always the source of truth.
* **No feature differences** between self-hosted and Cloud. Paid means hosting and promises.
* **Look:** the owner's brand kit, approved 2026-12-07 ([`brand/README.md`](brand/README.md)).
  The logo was redrawn from a screenshot; use the original vector file if it can be exported.
* **Architecture:** [`architecture/`](architecture/README.md). Three conflicts between the design
  screens and the product documents are still open (`architecture/10-validation-and-open-issues.md`).

Update this file and `CLAUDE.md` whenever a decision changes.
