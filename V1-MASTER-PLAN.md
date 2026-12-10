# MDX.new — V1 Polish, Customization, Agent Control, Security & SEO Master Plan

> Created 2026-12-09 from a full repository audit (Studio UI, Design System CSS, Theme Engine, Content Model, Authoring Workspace, Server API/Security, Competitor Research) and live product review.

## Guiding Design Philosophy (Inspired by `boat.dev`)

- **Minimal, clean, coordinated, zero bloat.** Every screen answers one clear question and hides advanced knobs until you ask for them.
- **Direct, human writing.** Zero robotic/spec-sounding copy. Short sentences, concrete verbs, honest limits.
- **Crawler- and agent-friendly by default.** Plain semantic HTML, clean Markdown/text fallbacks, transparent pricing and comparisons with cited sources.
- **Safe power.** The agent can control almost everything in a project, and users can customize almost every visual property, while strict schema validation, WCAG contrast checks, and propose-before-publish guardrails keep both sites and teams safe.

---

## Audit Findings: Concrete Bugs & Rough Edges Found Today

### Visual & Layout Bugs (Verified in Repo + Live Screenshots)
1. **Zero vertical spacing between stacked panels** (`apps/studio/src/screens/tokens.tsx`, `feedback.tsx`, `settings.tsx`):
   - `Page` renders `<div className="page">` (`display: block`), while `TokensScreen` puts the publish tokens panel, `<AgentTokens />`, and `<Audit />` directly inside `<Page>` without a stack wrapper and with no `.ds-panel + .ds-panel` margin. Result: cards touch edge-to-edge.
   - `feedback.tsx` (`TurnOn`) places paragraphs and the primary button directly inside `<Panel>` without `.ds-stack`, crowding text against the CTA.
2. **Duplicate CTA buttons in empty states** (`apps/studio/src/screens/tokens.tsx`):
   - `AgentTokens` renders `+ New agent token` in the `<Panel extra={create}>` header *and* again inside `<Empty actions={create}>` when the list is empty. Only show the header action when items exist.
3. **Unnecessary textarea scrollbar and resize handle** (`design/css/base.css`, `design/css/components.css`):
   - Global `::-webkit-scrollbar { width: 10px; height: 10px; }` combined with `.ds-textarea { resize: vertical; }` causes macOS/Chromium dark mode to render a visible scrollbar track at the bottom of empty textareas (`changes.tsx` agent prompt, comments, `changelog.tsx`, `editor.tsx`).
   - Fix: `overflow-x: hidden; overflow-y: auto; resize: none;` plus smooth auto-growing height (`field-sizing: content` with sensible `min-height` / `max-height`) and hidden scrollbar when content fits.
4. **Raw internal IDs and machine event names in UI** (`apps/studio/src/screens/tokens.tsx`):
   - `Agent activity` shows `user:92mNUP3VZD0TZqbnmRArUrGnYnWLgzcv` in **Who** and `agent.run` / `change.proposed · 01a25cee-...` in **What**.
   - Fix: resolve member names ("Aarav") and agent token names ("Claude Code"), translate event keys into clear labels ("Agent run", "Proposed change", "Token created"), link subjects to the actual Change item, and fix table column widths/alignment (`Outcome` right-aligned, consistent column padding).
5. **Design CSS dual-copy drift risk** (`design/css/*.css` vs `packages/theme/assets/*.css`):
   - Add a single sync check/script so Studio and published docs never diverge on spacing, scrollbars, tables, or buttons.
6. **Stilted / "AI-generated" copy across Studio screens**:
   - Subtitles, hints, and empty states over-explain mechanics (e.g., *"A token lets a machine act on this project without signing in…"*, *"Readers can ask a question and get an answer built only from pages they are allowed to read…"*).
   - Rewrite all 16 Studio screens to crisp, direct, 1-line descriptions and natural empty states.

---

## 7-Phase Execution Plan

### Phase 1 — Studio Visual Polish, Bug Fixes & Human Copy (Immediate Quick Win)
**Goal:** Make every existing Studio screen feel intentional, uncluttered, and crisp on both Light and Dark themes.
- **Layout & Spacing (`design/css/`, `packages/theme/assets/`, `apps/studio/src/studio.css`)**:
  - Add consistent vertical rhythm inside `.page` (`.ds-panel + .ds-panel`, `.ds-table-wrap + .ds-panel`, stack wrappers on `tokens.tsx`, `feedback.tsx`, `settings.tsx`).
  - Fix `.ds-textarea` across the entire app: auto-grow, `overflow-x: hidden`, `resize: none`, no phantom dark scrollbar track.
  - Fix table column rhythm and spacing (`tokens.tsx`, `pages.tsx`, `releases.tsx`, `repository.tsx`): balanced column widths, proper alignment, clean hover states, no awkward gaps.
  - Remove duplicate `+ New agent token` button in empty states (and audit all other screens for duplicate empty-state actions).
- **Humanized Activity & Audit UI**:
  - Resolve `user:<id>` and `agent:<id>` to display names + subtle role/type pill in `Agent activity` (server enriches or Studio joins members/tokens).
  - Translate `agent.run`, `agent.finished`, `change.proposed`, `change.applied`, `change.rejected`, `token.created`, `token.revoked` into clean human labels + direct links to `#change-<id>`.
- **Full Copy Rewrite (All 16 Studio Screens)**:
  - Audit and tighten every title, description, placeholder, empty state, error message, and confirmation dialog to plain, natural English.
- **Visual Regression Check**:
  - Capture headless Chromium screenshots (Light + Dark, desktop + mobile) of every Studio screen and inspect for spacing, alignment, overflow, and contrast.

---

### Phase 2 — Unlimited, Zero-Bloat Customization Engine (With Live WCAG Guard)
**Goal:** Let teams customize *literally every visual token* (fonts, sizes, widths, full colors, corners, layout, code theme, custom CSS) without overwhelming first-time users.
- **Expanded `theme.json` Schema (`packages/content-model/src/schemas.ts` & `packages/theme/`)**:
  - **Typography:**
    - Curated built-in + self-hostable font catalog (Geist, Geist Serif, Inter, Plus Jakarta Sans, IBM Plex Sans, Space Grotesk, Source Serif 4, Newsreader, Atkinson Hyperlegible, Geist Mono, JetBrains Mono, Commit Mono, IBM Plex Mono, System) **plus** custom font family stack / uploaded `.woff2` files for `body`, `heading`, and `mono` independently.
    - Exact `fontSize` (`12–24px`), `lineHeight` (`1.3–2.0`), `codeFontSize` (`11–20px`), `headingWeight` (`300–900`), `headingScale` (`compact | default | spacious`), `letterSpacing`.
  - **Full Color Control (Light & Dark independently):**
    - Keep the 1-click **Brand Color** auto-palette generator for fast setup.
    - Add granular overrides under `colors.light` and `colors.dark`: `bg`, `bgInset` (sidebar), `surface` (cards), `text`, `textMuted`, `border`, `ink` (primary button), `accent` (links/focus), `codeBg`.
    - **Expanded Live WCAG Contrast Checker:** Keep the much-liked contrast warning and extend it to every text/background pair (body text vs page bg, muted text vs bg, accent vs bg, button text vs button fill, code text vs code bg) with a **1-click "Fix contrast"** auto-adjuster.
  - **Layout & Shape:**
    - Exact `readingWidth` (`480–1400px` or `full`), `sidebarWidth` (`200–340px`), exact `radiusPx` (`0–24px`) or shape presets (`sharp`, `soft`, `round`, `pill`).
    - Header style (`solid`, `glass`, `minimal`), sidebar style (`bordered`, `floating`, `minimal`), callout style (`tinted`, `bar`, `outline`), code block theme (`auto`, `github`, `catppuccin`, `vitesse`, `one-dark`, `minimal`), density (`compact`, `comfortable`, `airy`), logo & favicon pickers.
  - **Safe Custom CSS:** Optional `customCss` (sanitized against CSS injection) for last-mile tweaks.
- **Zero-Bloat Theme Editor UI (`apps/studio/src/screens/theme.tsx`)**:
  - **Quick | Full** mode toggle (or clean accordion groups):
    - *Quick:* Preset gallery cards, Brand Color, Font pairing, Corner shape, Light/Dark preview.
    - *Full:* Typography sliders, Complete Light/Dark Color Matrix with live contrast meters, Layout & Chrome, Code theme, Custom CSS.

---

### Phase 3 — Publication-Ready Templates & Themes (Pages + Starter Sites)
**Goal:** Replace the bare 5-line stubs with genuinely great templates people want to ship as-is.
- **9 Rich Page Templates** (Studio "New page" + CLI):
  1. **Quickstart** — 5-minute install (`<CodeGroup>`), setup `<Steps>`, verify output, next-step `<Cards>`.
  2. **API Endpoint Reference** — method/path header, auth callout, `<ParamField>`, `<ResponseField>`, `<RequestExample>`, status codes table.
  3. **How-to Guide** — goal, prerequisites, copyable `<Steps>`, verification check, common errors `<AccordionGroup>`.
  4. **Architecture & Concepts** — mental model, Mermaid diagram, how components fit, trade-offs table.
  5. **SDK / Package Reference** — install tabs, client initialization, method signature table, typed examples.
  6. **Migration Guide** — version matrix, breaking changes checklist, before/after `<Tabs>`, rollback steps.
  7. **Troubleshooting & FAQ** — `<AccordionGroup>` with symptom / cause / exact fix pattern.
  8. **Changelog / Release Notes** — version badge, Added / Improved / Fixed / Breaking sections.
  9. **Blank Page** — clean front matter, ready to write.
- **5 Complete Site Starter Themes & Templates** (CLI `docs init --template ...` + Studio project onboarding + Theme Presets):
  1. **Minimal (Boat-inspired)** — crisp monochrome, ultra-direct hierarchy, copyable CLI install hero, subtle borders, zero clutter.
  2. **Developer API** — high-density technical layout, prominent OpenAPI playground & code examples, sharp corners, cool neutral palette.
  3. **Product & Help Center** — warm approachable surface, card grids, search-first landing, feedback/roadmap integration.
  4. **Open-Source Docs** — quickstart hero, feature cards, version selector, multi-package sidebar, dark-first option.
  5. **Editorial** — refined serif headings, generous reading measure, margin notes, long-form knowledge base feel.

---

### Phase 4 — Competitor-Parity Features Without Bloat
**Goal:** Match and beat Mintlify, GitBook, ReadMe, Fumadocs, and Scalar on the features buyers actively compare, while keeping the interface effortless.
1. **Interactive API Playground ("Try it") on OpenAPI Pages**:
   - Live request builder (path/query/header/body inputs + auth bearer/API key), live HTTP execution, formatted response viewer, and auto-generated `curl` / TypeScript / Python / Go snippets.
2. **Visual Sidebar / Navigation Editor (`_meta.json`)**:
   - Reorder pages and folders visually, rename sidebar titles, toggle hidden status, add external links, and propose clean `_meta.json` diffs.
3. **Media & Image Upload in Studio**:
   - Drag-and-drop / paste images in the Visual Editor -> stored under `docs/assets/` with automatic safe filename, SVG sanitization, alt-text prompt, and included in the same proposed change.
4. **Upgraded Visual Editor Ergonomics**:
   - `/` slash-command menu anywhere in a block, drag-to-reorder blocks, `⌘B` / `⌘I` / `⌘K` / `⌘Z` / `⌘⇧Z` shortcuts, inline component property editors (Callout type, Card link/icon, Code language/title), while preserving our 1,000+ page lossless round-trip guarantee.
5. **Privacy-First Docs Analytics & Content Health**:
   - Built-in page views (cookie-free), `"Was this page helpful?"` widget, top searches, **zero-result searches** (shows exactly what docs to write next), stale-page radar, and broken-link alerts.
6. **One-Click MCP & `llms.txt` Setup Panel**:
   - Ready-to-copy config snippets for Claude Code, Cursor, Windsurf, and ChatGPT + live MCP tool tester inside Studio.

---

### Phase 5 — Full-Control Safe Documentation Agent
**Goal:** Let users delegate almost any documentation, design, navigation, or maintenance job to the built-in agent, with every change staying reviewable and reversible.
- **Expanded Agent Toolset (`apps/server/src/modules/agents/tools.ts` + `packages/authoring/`)**:
  - **Design & Theme:** `get_theme`, `update_theme` (automatically runs WCAG contrast checks and attaches preview).
  - **Site Config (Safe Allowlist):** `get_site_config`, `update_site_config` (allowed: `name`, `description`, `navbar`, `footer`, `logo`, `favicon`, `agents`, `versions`, `languages`; blocked: `plugins`, `js`, `code.run`, `security`, `access.default` weakening).
  - **Navigation & IA:** `get_navigation`, `set_navigation`, `rename_nav_items`, `set_hidden_pages`.
  - **Redirects & SEO:** `list_redirects`, `add_redirect`, `audit_seo` (finds missing meta descriptions, duplicate titles, broken links, orphan pages and proposes batch fixes).
  - **Feedback & Changelog:** `list_top_feedback`, `draft_doc_from_feedback`, `draft_changelog_entry`.
  - **OpenAPI & Code Sync:** `summarize_openapi`, `draft_release_docs`.
- **Global Command / Agent Bar (`⌘J` anywhere in Studio)**:
  - Open from any screen, pick quick starter prompts (*"Audit broken links & missing descriptions"*, *"Restyle site to minimal dark"*, *"Draft a Quickstart from my OpenAPI spec"*), watch live streaming steps, and jump directly to rendered Change Previews.
- **Hard Guardrails Preserved:**
  - Zero direct writes to the live branch.
  - Per-run restricted-audience leak ledger.
  - Automatic secret scanning & redaction on every proposal.
  - Shared rate limits and monthly spend cap with the reader assistant.

---

### Phase 6 — Security Standards Hardening (Enterprise-Grade Baseline)
**Goal:** Double down on defense-in-depth across every trust boundary in `THREAT-MODEL.md`.
1. **SSRF Protection on Outbound Requests**:
   - Strictly validate `assistant.settings.baseUrl` and webhook/import URLs: block loopback (`127.0.0.0/8`, `::1`), RFC1918 private networks, link-local / cloud metadata (`169.254.169.254`), and DNS rebinding unless explicitly allowed via `ALLOW_LOCAL_MODELS=true`.
2. **Strict HTTP Security Headers (`apps/server/src/http/base.ts`)**:
   - Add `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` (Studio/API), and `Strict-Transport-Security: max-age=31536000; includeSubDomains` under HTTPS.
3. **CSS, Font & SVG Sanitization**:
   - Validate every color token strictly (`^#[0-9a-f]{6}$`), restrict custom fonts to self-hosted `.woff2` or allowlisted font providers, strip `@import`, `expression()`, `url(javascript:...)`, and `<` / `>` from `customCss`, and sanitize uploaded SVGs (remove `<script>`, `on*` handlers, `<foreignObject>`, external `xlink:href`).
4. **CSRF & Session Hardening**:
   - Enforce `Origin` / `Sec-Fetch-Site` checks on every cookie-authenticated mutation (`POST`, `PUT`, `PATCH`, `DELETE`), verify `HttpOnly` + `SameSite=Lax` + `Secure` (under HTTPS), and add session revocation on role downgrade or password change.
5. **Agent & Token Safety**:
   - Enforce monthly budget + per-minute rate limits on `POST /projects/:id/agent` runs.
   - Expand proposal secret scanner (GitHub PATs, AWS keys, Stripe, OpenAI/Anthropic/Google keys, private PEM blocks, JWTs).
   - Add periodic cleanup of expired `rate_limit` rows and complete audit logging across all admin actions (domain, access grants, member roles, theme/config applies, secrets).
6. **Automated Security Test Suite (`apps/server/test/security.test.ts`)**:
   - Automated tests covering SSRF attempts, CSS/SVG XSS payloads, CSRF missing/bad Origin, cross-project IDOR, role escalation, and leak-ledger bypasses.

---

### Phase 7 — `boat.dev`-Style Marketing Site, SEO Pages & Live Playground
**Goal:** Ship a fast, minimal, honest, SEO-first marketing site ready for your launch video, investor/sponsor demos, and organic search growth.
- **Architecture:** New clean static/SSR marketing site (`apps/web/`, built with our own design tokens and zero bloat — sub-1s LCP, 100 Lighthouse SEO, plain crawler-friendly HTML + `/llms.txt` + `sitemap.xml` + JSON-LD structured data).
- **Pages to Build:**
  1. **`/` (Landing Page):**
     - Crisp hero: plain-spoken headline, 1-line value prop, instant copyable CLI command (`npx @mdxnew/cli init`) + **"Try live playground"** button (zero sign-up).
     - Interactive embedded demo switcher (Published Docs | Visual Editor | Theme Editor | Ask-AI & MCP).
     - Clear feature breakdown without hype, transparent pricing (Self-hosted: Free forever Apache-2.0 / Managed hosting: flat per-project, zero seat/credit meters), and an honest **"Limits & trade-offs"** section (like `boat.dev`).
     - Fetch-friendly full-text section for non-JS crawlers and AI agents.
  2. **`/playground` (Zero-Signup Front Door):**
     - Instant in-browser docs + visual editor + theme customizer on a real sample project — doubles as the `.new` domain front door when `mdx.new` goes live.
  3. **`/compare` + 6 Dedicated 1-on-1 Comparison Pages (High-Intent SEO):**
     - `/compare` (overview matrix with dated citations)
     - `/compare/mintlify`
     - `/compare/gitbook`
     - `/compare/mkdocs` (highlighting Material for MkDocs May 2027 EOL)
     - `/compare/readme`
     - `/compare/docusaurus`
     - `/compare/fumadocs`
  4. **`/migrate/*` (6 Migration Guides):**
     - `/migrate/mkdocs`, `/migrate/mintlify`, `/migrate/gitbook`, `/migrate/docusaurus`, `/migrate/nextra`, `/migrate/readme` — exact 1-command `docs import` walkthroughs.
  5. **`/templates` (Live Theme & Template Gallery):**
     - Interactive previews of all 5 site templates (Minimal, Developer API, Help Center, Open Source, Editorial) with Light/Dark toggle and 1-click CLI command.
  6. **`/features/*` (Focused Capability Pages):**
     - Visual Editor, Theme Customization, Reader AI & MCP, Documentation Agent, Private Docs, API Reference, Feedback & Changelog.
  7. **`/pricing` & `/security`:**
     - Radical pricing clarity + readable public security architecture summary.

---

## Recommended Order to Reach Your Demo Video Fastest

| Sprint | Focus | Outcome |
| --- | --- | --- |
| **Sprint 1 (Now)** | **Phase 1 + Phase 6 quick wins** | Fix every visual bug (panel spacing, table spacing, textarea scrollbar, duplicate buttons, raw IDs), rewrite all Studio copy, harden headers/SSRF/CSRF. |
| **Sprint 2** | **Phase 2 + Phase 3** | Full unlimited Theme Editor (all fonts, sizes, widths, full Light/Dark palette + WCAG auto-fix) + 9 rich page templates + 5 site starter themes. |
| **Sprint 3** | **Phase 4 + Phase 5** | Visual sidebar editor, image upload, interactive API playground, and full-control safe Agent (theme, config, nav, SEO, feedback, `⌘J` bar). |
| **Sprint 4** | **Phase 7** | `boat.dev`-style landing page, `/playground`, `/compare/*`, `/migrate/*`, `/templates`, `/security`, `/pricing` — ready to deploy on your personal domain and record the video. |
