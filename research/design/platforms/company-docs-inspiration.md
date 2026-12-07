# Best-in-class company docs: Vercel, Linear, Tailwind, Supabase, Clerk, React, MDN, Stripe, Claude Platform

> These are not platforms you can buy. They are the sites designers and developers point to when they say "docs should feel like this." Captured 2026-12-06. Measurements are single-run lab samples (`../measurements.md`). Stripe's API reference is covered in `api-reference-tools.md`.

## At a glance
| Site | Signature idea worth studying | Type (body / H1) | Measured notes |
|---|---|---|---|
| **Vercel** `vercel/docs--*.png` | Docs home as a launchpad: hero, **terminal tabs** ("Deploy an app / Set up your agent / Call a model"), an **"Agent Prompt" copy block**, search inside the sidebar | Geist Sans 16 / 27.2; H1 **56 / 600 / −3.36 px** (very tight display tracking); Geist Mono 13 | 1.6 MB JS (98 files), LCP 0.76 s. axe: 11 contrast nodes and a **`meta-viewport` violation (zoom restricted)** |
| **Linear** `linear/docs--*.png` | **Dark by default** docs (rendered dark even with light `prefers-color-scheme` emulated) with an icon-led sidebar grouped by workflow (Intake, Planning, Issues & cycles, Reviews); large icon cards | Inter Variable; H1 40 / **590** / −0.88 px | No axe violations detected. 168 JS files, LCP 2.2 s |
| **Tailwind CSS** `tailwind/docs--*.png` | **Hairline grid frame**, uppercase mono eyebrows ("INSTALLATION"), **numbered step rail (01, 02, 03) paired with a titled terminal panel**, underline tabs | Inter 16 / 28; H1 30 / 500 / −0.75 px; IBM Plex Mono 14 / 20 | **1.17 MB of fonts in 10 files**. LCP 0.63 s. No skip link |
| **Supabase** `supabase/docs--*.png` | **Updated date above the title**; right rail with video, "Is this helpful? ✕ ✓", and an **AI TOOLS** list (Connect your AI agent / Ask ChatGPT / Ask Claude / Copy as Markdown); SDK and version switcher in the API reference | Inter 15 / 28 body + **Manrope** headings (34 / 600) | No axe violations detected. 3 MB transfer, LCP 1.44 s |
| **Clerk** `clerk/docs--*.png` | **"Select your SDK" switcher at the top of the sidebar** (content adapts per framework); Guides/Reference toggle; **"Add Clerk auth to my app: clerk.com/SKILL.md"** copy pill | Suisse 15 / 28 (LH 1.87); H1 32 / 600 | 2.7 MB transfer, LCP 0.79 s, 6 contrast nodes |
| **React.dev** `react/learn--*.png` | **"You will learn" summary box** at the top of each page; large, friendly body type; navy (not black) dark mode | **Optimistic Display 20 / 32.5** (largest body we measured); Source Code Pro 13.6 | LCP 0.72 s. 20 contrast nodes; no skip link detected |
| **MDN** `mdn/article--*.png` | **Baseline compatibility badge** with browser icons; **live "Try it" editor** inline; sidebar filter input | Inter 16 / 28; H1 40 / **400**; JetBrains Mono **16 / 28** (code the same size as prose) | – |
| **Stripe docs** `stripe/docs-home--*.png`, `quickstart--*.png` | Personalized keys, frontend × backend language chips, a step-synced multi-file code viewer (see `api-reference-tools.md`) | System 16 / 26 | Very heavy JS (see API file) |
| **Claude Platform docs** `other/claude-platform-docs--desktop-light.png` | **Editorial serif display headline** (light 300 weight) + sans body; hero with a **prompt composer** as the entry point; illustrated model cards | Serif H1 52 / 300; sans body 15 / 21 | Platform not detected as Mintlify. Inspiration only |

## Patterns these sites prove out
1. **Docs home = router + quickstart.** Vercel, Mintlify, Clerk and Supabase all open with a hero, a 3–4-card router and a code or agent-prompt block. Long prose intros are gone.
2. **Agent affordances are now table stakes.** Copy as Markdown, Open in ChatGPT/Claude, agent prompt blocks, SKILL.md and MCP links (Vercel, Clerk, Supabase, Stripe, Fumadocs, Mintlify, GitBook).
3. **Context switchers sit at the top of nav** (Clerk SDK, Supabase SDK + version, Fumadocs framework). They scope the sidebar and code samples together.
4. **Freshness signals:** "Updated Nov 13, 2026" (Supabase), "Last updated 5 days ago" (GitBook).
5. **Learning scaffolds:** "You will learn" (React), numbered steps with code (Tailwind, Stripe), live editors (MDN).
6. **Display typography carries the brand.** Vercel uses −3.36 px tracking on 56 px Geist. Linear uses weight 590. Claude uses a light serif. None of them rely on illustration for identity.

## Anti-patterns observed
- **Zoom restriction** (`meta-viewport`: Vercel docs, Mintlify marketing). This fails WCAG 1.4.4 and makes life hard for low-vision users.
- **Font bloat** (Tailwind: 1.17 MB of fonts). A docs platform should subset and limit to 2 variable files.
- **Dark-by-default regardless of system setting** (Linear) works for one brand but can't be a platform default. Offer both, with system as the default.
- **Very wide measures** (Vercel ~137 ch, Tailwind ~134 ch, Claude ~130 ch on their hero/intro paragraphs).
