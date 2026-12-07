# Where mdx.new can surpass GitBook and Mintlify: gap and opportunity analysis

> Built from the deep dives (`platforms/`), measurements (`measurements.md`) and user sentiment (`user-sentiment.md`). Each opportunity names the evidence, the gap and the move. Impact and effort are relative design and product judgments, not estimates.

## Competitive map
| Need | GitBook | Mintlify | OSS (Starlight/Fumadocs) | **mdx.new opening** |
|---|---|---|---|---|
| Visual editor for non-devs | ✅ strong (but laggy reports) | ⚠️ web editor, regressions reported | ❌ none | ✅ local-first WYSIWYG MDX editor that round-trips clean MDX |
| Content in Git / portable | ⚠️ Git Sync; block model | ✅ MDX in Git | ✅ | ✅ plain MDX + open schema, zero proprietary syntax |
| Brand / layout control | ❌ no CSS, no layout, forced badge | ⚠️ custom CSS/React, but one recognizable look | ✅ full code control | ✅ token-driven themes + layout slots + optional badge |
| Price predictability | ❌ per site + per seat | ❌ $150 / $450 tiers + AI credits | ✅ free (DIY hosting) | ✅ OSS core free; flat hosted pricing; AI search not metered per answer |
| Performance | good LCP; opaque | 400–600 KB JS, LCP up to 4 s | ✅ Starlight 30 KB JS | ✅ static-first, ≤ 50 KB JS baseline |
| Accessibility (automated) | ❌ critical aria issue on every page | ⚠️ contrast fails, customer sites worse | ✅ Starlight clean | ✅ zero critical/serious axe issues, enforced in build |
| API reference | ⚠️ basic | ✅ strong | ⚠️ plugin-dependent | ✅ Stripe-grade: personalized keys, scenario examples, 1,000+ endpoint scale |
| AI / agent readiness | ✅ .md, llms.txt, MCP, Assistant | ✅ same + Autopilot | ⚠️ DIY | ✅ the same, open and self-hostable, with **full** llms.txt (no truncation) |
| Security posture | ⚠️ 2026 breach | ⚠️ 2024 + 2025 incidents | n/a (self-host) | ✅ sandboxed MDX, per-tenant isolation, self-host option, no broad Git tokens |

## Top opportunities (prioritized)

### 1. "Your brand, not ours": theme by tokens, not by preset look (impact: very high)
- Evidence: Mintlify users complain their docs don't match their site ([r/webdev](https://www.reddit.com/r/webdev/comments/1qj2hp4/mintlify_starter_kit_for_your_docs_to_match_your/)). GitBook forbids layout and CSS changes. Every GitBook customer shares the same 288/768 px skeleton (measured).
- Move: themes derive from 3–5 brand inputs (accent, neutral temperature, display font, radius, density). They generate an accessible palette in light and dark, and offer layout **slots** (header, sidebar top, page aside, footer) rather than fixed chrome. Import the brand's tokens straight from their marketing site's CSS variables.

### 2. A reading experience measurably better than the field (impact: high, effort: low)
- Evidence: median measure ~97 ch, 27 of 32 pages over 75 ch. Median body 16 px. Mintlify's article body is 15 px. Nextra's H1 breaks mid-word on mobile.
- Move: a 65–72 ch prose column, 17–18 px body, fluid display type, `text-wrap: balance` on headings, `pretty` on paragraphs, hanging punctuation, wide code blocks that can break out of the prose column, and a **reading-comfort setting** for readers (size and line-spacing) that is saved across sites.

### 3. Accessibility as a feature, enforced in CI (impact: high)
- Evidence: 29 of 35 pages failed automated A/AA checks. GitBook has a critical `aria-allowed-attr` on every page. Vercel restricts zoom. Polygon's customization produced 63 contrast failures.
- Move: build-time axe and contrast checks on every theme and every page. **Contrast-locked theming** (the theme editor won't save failing pairs). A visible focus style tested in both modes. 24 px minimum targets. Publish an a11y conformance report per site.

### 4. Performance budget as a brand promise (impact: high)
- Evidence: Starlight ships 30 KB of JS with LCP < 1 s. Mintlify ships 400–600 KB with LCP up to 4 s. Stripe ships multiple MB.
- Move: static HTML first, islands for interactive bits, ≤ 50 KB baseline JS, ≤ 2 subset variable fonts, and instant navigation (prefetch on hover/viewport). Show the Core Web Vitals score in the dashboard.

### 5. Honest, flat pricing and true portability (impact: very high, a business-model choice)
- Evidence: per-site and per-seat complaints (GitBook), $450 plus credits (Mintlify), $36k quotes and paid AI add-ons (ReadMe).
- Move: OSS core (MIT/Apache) that self-hosts with feature parity for reading. Hosted plans that are flat per organization with unlimited editors. AI search included with fair-use limits. **One-click export** to a static site and a plain MDX repo.

### 6. An editor that never blocks typing (impact: high)
- Evidence: GitBook lag and forced change requests. Mintlify feature removals and publish/merge errors.
- Move: local-first editor (CRDT) with instant typing. Branches and previews are optional, never required. A dual view (visual ↔ MDX source) that is lossless. Components are inserted from a palette with live props. Drafts survive offline.

### 7. API reference that rivals Stripe, for everyone (impact: high)
- Move: sticky request/response panel, a language preference persisted site-wide, test keys injected for signed-in readers, scenario example chips, an Esc-dismissable playground with history, lazy rendering for 1,000+ endpoints, and clear validation errors for broken or recursive schemas (Scalar's pain points).

### 8. Context-aware docs without "adaptive content" lock-in (impact: medium-high)
- Evidence: Clerk's SDK switcher, Supabase's SDK/version switcher, Stripe's frontend × backend chips, GitBook's paid "adaptive content".
- Move: a first-class **context switcher** (framework, language, plan, version) that scopes the sidebar, code tabs and conditional MDX blocks, with the selection persisted in the URL and storage.

### 9. Agent-ready without being agent-obsessed (impact: medium)
- Evidence: every leader ships .md mirrors, llms.txt, MCP and copy-to-LLM, and users push back on AI being "strongarmed" into the editor.
- Move: ship the agent surface quietly and completely: full `llms-full.txt`, per-page `.md`, MCP, and an "Open in…" menu. Keep the human editor free of AI interruptions unless invoked.

### 10. Trust and security by architecture (impact: medium-high)
- Evidence: Mintlify's SSR code execution and cross-tenant assets. GitBook's 2026 breach.
- Move: MDX compiled in an isolated sandbox with an allow-listed component registry. Per-tenant asset origins. Least-privilege Git App permissions. Public security page and incident history.

## Where mdx.new should *not* compete (yet)
- Customer-facing API logs inside the docs (ReadMe "Recent Requests"). It's high effort and niche.
- Fully autonomous "Autopilot" doc rewriting. Users are skeptical. Offer suggestions as PRs, opt-in.
