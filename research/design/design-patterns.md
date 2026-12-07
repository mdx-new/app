# Design-patterns library for documentation

> Reusable patterns observed across the 17 sites captured. Each entry gives: **what it is**, **best examples** (with screenshots), **recommended spec for mdx.new**, and **accessibility notes**. Screenshot paths are relative to this folder. The specs are design guidance, not code.

---

## A. Page frame

### A1. Two-tier header (global bar + section tabs)
- **Examples:** GitBook (`screenshots/gitbook/docs-home--desktop-light.png`), Mintlify (`screenshots/mintlify/docs-home--desktop-light.png`), ReadMe, Lovable.
- **Spec:** row 1 holds logo, search trigger, Ask AI, a primary CTA and a theme control. Row 2 holds section tabs (Guides · API · Changelog · …) with an underline indicator. Total height ≤ 104 px. Row 2 collapses into the drawer below 768 px. Row 1 can hide on scroll down and reveal on scroll up for long reads.
- **A11y:** render tabs as links in a `<nav aria-label="Sections">`, not ARIA tabs (they navigate). Mark the current section with `aria-current="page"`.

### A2. Three-column reading layout
- **Examples:** nearly everyone. Sidebar widths 240–336 px (Tailwind 240, Nextra 256, Fumadocs 268, GitBook/Mintlify 288, Docusaurus 300, React 336).
- **Spec:** sidebar 272 px · prose column capped at **68 ch** · TOC 224 px. Wide elements (code, tables, API panels) can break out to the full center width. Below 1280 px, drop the TOC into an inline collapsible. Below 1024 px, the sidebar becomes a drawer.
- **Avoid:** prose columns of 768–1,000 px (measured 95–137 ch on GitBook, Docusaurus, Vercel, Tailwind).

### A3. Raised content sheet
- **Example:** Fumadocs (`screenshots/fumadocs/docs--desktop-light.png`). The article sits on a rounded panel above a tinted canvas, and the sidebar lives on the canvas.
- **Use:** to separate chrome from content without heavy borders. It is a good alternative to Mintlify's hairline "blueprint" frame.

### A4. Announcement banner
- **Examples:** Docusaurus ("v3.10 is out!"), Nextra, Perplexity ("For AI agents: see llms.txt").
- **Spec:** one line at ≤ 40 px, dismissible with the dismissal persisted, never pushing content more than once per version. It must not cause layout shift: reserve its space in server-rendered HTML.

---

## B. Navigation

### B1. Sidebar groups and active state
- **Examples:** uppercase micro-labels (GitBook "GET STARTED", Tailwind mono "GETTING STARTED"); filled pill for the active item (Starlight, Fumadocs); accent bar (GitBook).
- **Spec:** group labels at 12 px / 600 / +0.04em, muted. Items at 14 px with 32 px row height (a target that comfortably passes 24 px). Active item gets an accent text color plus a 2 px leading bar, and **must not depend on color alone** (add weight 600). Collapsible groups remember their state, and the current page's ancestors auto-expand. Scroll the active item into view on load.

### B2. Context switcher at the top of the sidebar
- **Examples:** Clerk "Select your SDK: Next.js ▾" (`screenshots/clerk/docs--desktop-light.png`), Fumadocs "Framework ▾", Supabase "JavaScript v2.0 ▾".
- **Spec:** a combobox that scopes the nav, code samples and conditional content. Persist it in the URL (`?sdk=next`) and in local storage. Show the active context in the page header as a chip too.

### B3. Search inside the sidebar
- **Examples:** Vercel ("Search Docs ⌘K"), Fumadocs. It frees the header and stays visible beside the nav.

### B4. Method badges in API navigation
- **Examples:** Resend/Mintlify (pill before the label), Scalar (right-aligned), ReadMe (right-aligned, colored).
- **Spec:** fixed-width monospace badges (GET/POST/PUT/PATCH/DEL) with color *and* text. Colors must pass 3:1 against the background as non-text UI, and the text inside must pass 4.5:1.

### B5. Breadcrumbs and eyebrow
- **Examples:** Docusaurus (home icon › page), Mintlify eyebrow "COMPONENTS", Tailwind eyebrow "INSTALLATION".
- **Spec:** show either a breadcrumb (deep hierarchies) or an eyebrow (shallow ones), not both. Use `<nav aria-label="Breadcrumb">` with an ordered list.

### B6. Table of contents (right rail)
- **Examples:** Mintlify **numbered** TOC (01, 02), GitBook accent rail, Starlight plain list.
- **Spec:** H2 and H3 only, with scroll-spy highlighting. A thin progress rail shows the visible range, not just the active item. Collapse H3s under an inactive H2 on long pages. At the bottom: Edit on GitHub, Copy page, feedback.
- **Mobile:** a sticky **"On this page ▾"** bar under the header (Docusaurus, Fumadocs, Starlight `screenshots/starlight/docs--mobile-light.png`).

### B7. Previous / next pagination
- **Examples:** Docusaurus, Starlight, Nextra; GitBook's "Keep going" cards at page end (`screenshots/gitbook/docs-home--desktop-dark-toggle-footer.png`).
- **Spec:** two large link cards ("Previous: Title" / "Next: Title") with the section name in small type. Add `rel="prev"`/`rel="next"` semantics in links and keyboard shortcuts (`[` / `]`), and announce the shortcuts.

### B8. Version switcher and badges
- **Examples:** Docusaurus dropdown plus "Version: 3.10.2" badge, Nextra "Versions ▾", Stripe API version in the header, Scalar "0.7.5 · OpenAPI 3.1.1" chips.
- **Spec:** the switcher lives in the header next to the logo. Switching keeps you on the same page if it exists in the target version, or lands on the closest ancestor with a notice. Pages in old versions get a sticky "You're viewing v2 → latest" banner.

---

## C. Page content

### C1. Page header and page actions
- **Examples:** GitBook and Mintlify "Copy page ▾" split button; Stripe "Ask about this section · Copy for LLM · View as Markdown"; Fumadocs "Copy Markdown · Open ▾".
- **Spec:** H1, lead paragraph (muted, 20 px), then a meta row (Updated date · read time · context chip). Actions sit right-aligned in one split button: **Copy as Markdown**, View .md, Open in ChatGPT / Claude, Edit source.

### C2. Freshness metadata
- **Examples:** Supabase "Updated Nov 13, 2026" above the title; GitBook "Last updated 5 days ago" in the footer.
- **Spec:** relative time with the absolute date in a `<time datetime>` tooltip. If the page is older than X months, show a subtle "may be outdated" hint (configurable).

### C3. Learning summary box
- **Example:** React "You will learn" (`screenshots/react/learn--desktop-light.png`).
- **Spec:** an optional frontmatter `outcomes:` field renders a tinted box with 3–6 bullets. Agents get it in the `.md` too.

### C4. Callouts / asides
- **Examples:** Mintlify Note/Tip/Warning, Starlight asides with an icon and title, GitBook hints.
- **Spec:** five semantic types (note, tip, success, warning, danger), each with an icon, a label word and a tinted background. **The type must be conveyed in text**, not just color. Optional title and collapsible variant. Max one per screen as guidance in the style guide.

### C5. Cards and card-grid router
- **Examples:** Clerk, Supabase, Vercel, GitBook "How do you want to work?", Mintlify illustrated cards, Linear icon cards.
- **Spec:** 2–4 columns. The whole card is clickable via a single link with an expanded hit area (no nested interactive elements, since Docusaurus and Nextra trip `nested-interactive`). Icon + title + one-line description. Arrow shifts on hover. Focus ring wraps the whole card.

### C6. Steps
- **Examples:** Mintlify Steps rail (`screenshots/mintlify/docs-components-steps--desktop-light.png`), Tailwind numbered boxes with paired terminal panels (`screenshots/tailwind/docs--desktop-light.png`), Stripe step-synced code viewer (`screenshots/stripe/quickstart--desktop-light.png`).
- **Spec:** an ordered list (`<ol>`) with a vertical rail and numbered nodes. Each step is a heading-level item that is linkable. Optional **"split mode"**: the step text on the left drives a sticky code panel on the right (Stripe).

### C7. Tabs (content and code)
- **Examples:** Starlight npm/pnpm/Yarn (synced), Tailwind underline tabs.
- **Spec:** ARIA tabs (arrow-key navigation). **Sync by group key** across the page and site, and persist the choice. Deep-linkable (`#tab=pnpm`). The underline indicator animates at ≤ 150 ms and respects `prefers-reduced-motion`.

### C8. Expandables / accordions
- **Spec:** native `<details>/<summary>` where possible. The open state is deep-linkable, and Ctrl/Cmd-F finds text inside closed panels (`hidden="until-found"`).

### C9. File tree
- **Examples:** Mintlify Tree, Starlight File Tree.
- **Spec:** monospace, with an icon per type, highlighted "new/changed" files and collapsible folders. Serves as both a figure and navigation when files link to code blocks.

### C10. Agent prompt block
- **Examples:** Vercel "Agent Prompt" with copy and "Show more" (`screenshots/vercel/docs--desktop-light.png`), Mintlify Prompt component, Clerk "SKILL.md" pill.
- **Spec:** a distinct block type (not a code block) with copy, "Open in…" and character count. It is clamped to 3 lines with an expander.

---

## D. Code

### D1. Code block anatomy
- **Examples:** Starlight/Expressive Code frames (terminal dots vs editor tab), Tailwind titled dark panels, Mintlify toolbar (copy, ask AI), Stripe line numbers plus key injection.
- **Spec:**
  - Header: file name or "Terminal" label, language badge, and actions (copy; wrap toggle; open in playground; explain). Actions are always visible on touch devices.
  - Body: monospace at 0.875–0.9375× body size, line-height 1.6. Optional line numbers, **line highlight**, **focus** (dim others), **diff** (+/− gutter, colored *and* symbol-marked), word highlight, and collapse for long blocks (>25 lines).
  - Copy feedback: "Copied" with `aria-live="polite"`. Shell prompts (`$`) are excluded from the copy.
  - Theme: syntax themes generated from the site palette, both modes checked for 4.5:1 on all token colors (Mintlify's code page had 27 contrast failures).
  - Twoslash-style type hovers, optional.

### D2. Code group with language preference
- **Examples:** Resend 8-language tabs (`screenshots/mintlify/customer-resend-api--desktop-light.png`), Stripe frontend × backend chips.
- **Spec:** the language preference is global, shown in the header as "Language: Node ▾", and remembered.

### D3. Personalized values in code
- **Example:** Stripe test keys (`screenshots/stripe/api-reference--desktop-light.png`).
- **Spec:** placeholder tokens (`{{API_KEY}}`) that resolve for signed-in readers. They are visually marked (dotted underline) and masked by default.

---

## E. Search and AI

### E1. ⌘K search modal
- **Examples:** Mintlify (section path at right), GitBook (breadcrumb above the title, a filter, "20 results", and AI handoff), Fumadocs (breadcrumb, highlighted snippet, filter), DocSearch (Ask AI row on top, hierarchical tree), Pagefind (Starlight).
- **Spec:**
  - Opens on ⌘K/Ctrl K and `/`. The input is focused, and the dialog uses `role="dialog"` with `aria-modal`.
  - Each result has: breadcrumb path · title · matched heading · snippet with highlighted terms. Group results by section.
  - Scope filter chips: All · Guides · API · current version/context.
  - First row: "Ask AI about '<query>'" to hand off to the assistant. Last row: "No results? Search the forum / GitHub".
  - Footer keyboard legend (↑↓ ↵ Esc). Recent searches and popular pages when the query is empty.
  - Latency target: under 50 ms per keystroke (local index first, then a semantic layer).

### E2. AI assistant
- **Examples:** GitBook right drawer with suggestions (`screenshots/gitbook/docs-home--ai-assistant-open.png`), Mintlify drawer with disclaimer (`screenshots/mintlify/docs-home--ai-assistant-open.png`), inline "Ask a question" bar pinned at the article bottom (Resend, Perplexity, Lovable, Grok), floating pill (Nextra).
- **Spec:** a right drawer that **doesn't cover the article on wide screens** (it pushes the TOC column) and becomes a full-screen sheet on mobile. Every answer cites sources as links to headings. Each answer has a feedback control. Show a clear "AI-generated" label. Esc closes it, and focus returns to the trigger.

---

## F. Feedback and footer

### F1. Page feedback
- **Examples:** GitBook "Was this helpful?" with three emoji faces in the TOC rail; Supabase "Is this helpful? ✕ ✓"; Nextra "Question? Give us feedback".
- **Spec:** two choices (Yes / No) with text labels. On "No", expand an optional text field with reason chips (Outdated · Unclear · Missing example · Broken). Send it to the dashboard with the page and section anchor.

### F2. Footer
- **Examples:** GitBook's dark footer with resources and policies; most docs keep the footer minimal.
- **Spec:** a slim footer with last updated, edit link, license, status link and theme control. The "Powered by" badge is optional and off on paid plans.

---

## G. Theming

### G1. Three-state theme control
- **Examples:** GitBook sun / monitor / moon (bottom-right floating), Starlight "Auto ▾" select, Nextra "System" in the sidebar.
- **Spec:** default to **System**. Use a segmented control (Light / System / Dark) in the header overflow and the footer. No flash on load: apply the class via an inline head script.

### G2. Dark mode palette
- **Examples:** React navy dark (`screenshots/react/learn--desktop-dark.png`), Vercel pure black, Supabase near-black with green accent.
- **Spec:** avoid pure #000 for long reading. Use a tinted near-black (L* ≈ 8–10) with layered surfaces (+3–4 L* per elevation). Desaturate the accent ~10–15% in dark mode.

---

## H. API reference

### H1. Endpoint page layout
- **Examples:** Stripe, Resend/Mintlify, ReadMe, Scalar (see `platforms/api-reference-tools.md`).
- **Spec:** left: method + path as a copyable mono line, description, parameters grouped (Path · Query · Body · Headers), each with name, type, required/optional (text plus color), default, constraints and a nested-object expander. Right (sticky): request sample with language selector, then the response with status tabs (200 · 4xx). Playground button opens a side panel. On mobile, the panels stack: summary → request sample → params → response.

### H2. Scenario example chips
- **Example:** Supabase (`screenshots/supabase/api-reference--desktop-light.png`).
- **Spec:** a horizontal chip list of named examples that swaps the request and response panels.
