# API reference experiences: ReadMe, Scalar, Redoc/Redocly, Stripe, Supabase (plus Mintlify and GitBook for comparison)

> Captured 2026-12-06. API references are where docs platforms differentiate most. They are also where users are most demanding.

## Comparison
| | Layout | Try-it / playground | Code samples | Auth in docs | Notable |
|---|---|---|---|---|---|
| **Stripe** | 3 columns: nav · params · **sticky dark code + light response** | Shell/CLI "Try it out" on docs home; API ref shows requests and responses | Language selector in the code header (cURL ▾) | **Your own test key is injected into the samples** when signed in | API version pinned in header (`2026-11-18.endive`); "Ask about this section", "Copy for LLM", "View as Markdown" on every endpoint |
| **ReadMe** | 3 columns: nav · params with **inline inputs** · language, credentials, request, response | **"Try It!"** sends a real request; **"Recent Requests"** shows the logged-in user's API logs | Language picker with icons (Shell, Node, Ruby, PHP, Python…) | Credentials panel (Basic / Bearer) | Guided "1 Pick a language → 2 Credentials → 3 Try It!" getting-started page |
| **Scalar** | 3 columns: nav (method badges right-aligned) · description · server, auth, client libraries | "Open API Client": a full REST client in a modal | Client-library tabs (Python, TypeScript, Go, Rust, More) | Bearer / OAuth2 "Authorize" inline | MIT open source; version and OpenAPI-version chips |
| **Redoc (CE demo)** | 3 panels | none built in (Redocly paid has try-it) | per operation | – | "Download OpenAPI description"; utilitarian look |
| **Supabase** | nav (per-SDK, versioned) · prose · example chips | – | **Example scenarios as chips** ("Getting your data", "Handling errors", "Query referenced tables"…) | – | SDK and version switcher at the top of nav (`JavaScript v2.0 ▾`) |
| **Mintlify** (see `mintlify.md`) | nav · params · sticky multi-language request plus response | Playground sends real requests | 8+ language tabs | Auth fields in playground | Ask-AI on each code block |
| **GitBook** (see `gitbook.md`) | inline OpenAPI blocks inside prose pages | "Auto-generated & interactive API documentation" on all plans ([pricing](https://www.gitbook.com/pricing)); not exercised in our captures | – | – | Object schema with sticky JSON example |

## Screenshots
- Stripe: ![](../screenshots/stripe/api-reference--desktop-light.png) `../screenshots/stripe/api-reference--mobile-light.png`, `quickstart--desktop-light.png`, `docs-home--desktop-light.png`, `docs-home--mobile-light.png`
- ReadMe: ![](../screenshots/readme/api-reference--desktop-light.png) `../screenshots/readme/docs--desktop-light.png`, `docs--mobile-light.png`
- Scalar: ![](../screenshots/scalar/api-reference-demo--desktop-light.png) `--desktop-dark.png`, `--mobile-light.png`
- Redoc: `../screenshots/redocly/redoc-demo--desktop-light.png`, `--mobile-light.png`
- Supabase reference: `../screenshots/supabase/api-reference--desktop-light.png`
- Mintlify on Resend: `../screenshots/mintlify/customer-resend-api--desktop-light.png`

## Stripe: still the reference standard
- Stripe treats docs as an application: "we incorporate a user's own API test key into code samples, making it possible to copy and paste code that seamlessly works with the user's own account… tailor the content to the individual user". It also built **Markdoc** to keep content and code separate while keeping interactivity ([stripe.dev: Markdoc](https://stripe.dev/blog/markdoc)).
- The quickstart (`stripe/quickstart--desktop-light.png`) is a **split screen**. Numbered steps scroll on the left. On the right, a full **multi-file code viewer** (server.rb, checkout.html, checkout.js…) highlights the lines relevant to the current step. **Frontend/Backend language chips** (HTML/React × Ruby/Node/PHP/Python/Go/.NET/Java) re-render everything, and there is a "Download example" button.
- The docs home shows a card that says "Sign in or create an account to load your test API keys", which personalizes the docs.
- Type: system stack, 16 / 26 on guides, 14 / 22 in the API reference. Code in Menlo 12–13 px.
- **Weakness (lab):** very heavy. About 3.9 MB of JS on the API reference and about 14 MB on the docs pages in our run, with DOMContentLoaded at 7–14 s. LCP stayed at 1.5 s for the API page because the critical content is server-rendered. Treat this as a single sample. Axe could not run because of Stripe's CSP.

## ReadMe
- Strengths users name: an editor that PMs and support staff can use, OpenAPI sync, and the interactive explorer, which is "the most-cited strengths" ([Fern review summarizing G2](https://buildwithfern.com/post/readme-reviews-pricing-alternatives)). **Recent Requests** (real API logs on the docs page) is a feature nobody else has.
- Complaints:
  - **Price and packaging.** One team "was quoted $36k for two sites" and called it "2-10x more expensive than other tools" ([r/technicalwriting](https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/)). Ask AI is a $150/mo add-on. Published plan prices differ across sources (Pro $250/mo per Fern; Business $349–399 per Docsio/G2) ([Docsio](https://docsio.co/blog/readme-pricing), [G2](https://www.g2.com/products/readme/reviews)).
  - **Docs-as-code friction.** "There is no staging. You can't have review branches" ([same Reddit thread](https://www.reddit.com/r/technicalwriting/comments/1pua2q7/is_readme_worth_the_cost_difference/)). Web edits land as direct commits, not PRs ([Fern](https://buildwithfern.com/post/readme-reviews-pricing-alternatives)).
  - **Formatting limits.** "difficulty of adding images within a paragraph… inability to align images" ([r/technicalwriting](https://www.reddit.com/r/technicalwriting/comments/14q8y41/gitbook_to_readmeio_conversion_regret/)).
- **Measured.** It was the slowest SaaS docs in our sample: TTFB 0.8–1.5 s, load 6.3–6.8 s, LCP 2.0–2.8 s. Axe found a critical `button-name` issue (an icon button with no label).

## Scalar
- Open source (MIT). Users praise the bundled API client and search: "The biggest problem I had is not having a built in http client, followed by search. You've included both" ([r/programming](https://www.reddit.com/r/programming/comments/175co6r/scalar_a_modern_alternative_to_redoclyswagger_is/)). Every CSS variable can be themed ([r/opensource](https://www.reddit.com/r/opensource/comments/17povqq/scalar_a_modern_alternative_to_redocly/)).
- Complaints: "tough to close the 'Test request' window". iPad Safari layout bugs. Recursive schemas not rendering, with no error message ([HN](https://news.ycombinator.com/item?id=37871577)). Slow on big specs ([issue #3929](https://github.com/scalar/scalar/issues/3929)). No MDX for custom components ([Speakeasy](https://www.speakeasy.com/blog/choosing-a-docs-vendor)).
- **Measured.** 891 KB JS, **LCP 4.2 s** (client-rendered), and a **missing `<html lang>`** (axe serious).

## Redoc / Redocly
- Familiar three-panel layout. Speakeasy calls it "recognizable but showing its age… a utilitarian aesthetic" ([Speakeasy](https://www.speakeasy.com/blog/choosing-a-docs-vendor)). The demo shipped 738 KB of JS in 2 files, with LCP 3.75 s and 15 contrast nodes.
- Note: Bump.sh was reported to handle a 900-endpoint Twilio spec in under 3 s where others "struggled or crashed" ([Speakeasy](https://www.speakeasy.com/blog/choosing-a-docs-vendor)). Large-spec performance is a real buying criterion.

## Lessons for mdx.new: the API reference bar
1. **Sticky request/response column** with a language selector that persists across pages and syncs with every code group on the site.
2. **Personalization.** Signed-in readers see their own keys and IDs in samples (Stripe). Signed-out readers see clearly marked placeholders.
3. **A real playground** that can be dismissed with Esc and focus-trapped. It should support environment and server switching, auth presets and request history (ReadMe's "Recent Requests" is the advanced version).
4. **Scenario chips** for examples (Supabase), not just one example per endpoint.
5. **Built for 1,000+ endpoints:** virtualized nav, lazy schema rendering, schema-level search, graceful recursive schemas with clear validation errors.
6. **Per-endpoint agent affordances:** "Copy for LLM", "View as Markdown", "Ask about this section" (Stripe).
7. **API version pinning** visible in the header (Stripe).
