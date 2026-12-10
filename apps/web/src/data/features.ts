/**
 * Focused capability pages (/features/*).
 */

/** One capability's page. */
export interface FeatureDetail {
  /** Address segment: `/features/<slug>`. */
  slug: string;
  name: string;
  /** One line for the index card and `llms.txt`. */
  tagline: string;
  summary: string;
  /** The page's cards: one point each, titled and explained. */
  bullets: Array<{ title: string; body: string }>;
  /** An example command or config, shown as code when present. */
  cliOrCode?: string;
}

/** Every feature page; adding a capability is one entry here. */
export const FEATURES: FeatureDetail[] = [
  {
    slug: 'visual-editor',
    name: 'Visual Editor & Navigation',
    tagline: 'Source-preserving editing over plain Markdown files in Git.',
    summary:
      'Edit headings, paragraphs, lists, callouts, code blocks, and images visually—or switch to raw Markdown any time. Reorder sidebar folders visually in the Navigation editor, upload sanitized SVGs, and preview exact diffs before opening a pull request.',
    bullets: [
      {
        title: 'Zero formatting churn',
        body: 'Round-trip verified across 1,000+ pages so untouched Markdown stays byte-faithful in Git diffs.',
      },
      {
        title: '10 rich page templates',
        body: 'Start fast with Quickstart, API endpoint, How-to, Tutorial, Reference, Explanation, Migration, Troubleshooting, Changelog, or Blank.',
      },
      {
        title: 'Visual sidebar editor',
        body: 'Drag/reorder pages and folders, edit section titles, toggle collapsed defaults, and propose clean _meta.json diffs.',
      },
      {
        title: 'Diff & Live Preview toggle',
        body: 'Review every proposal side-by-side as a Git diff or rendered documentation page before accepting.',
      },
    ],
  },
  {
    slug: 'theme-customization',
    name: 'Unlimited Safe Theme Engine',
    tagline: 'Full control over colour, typography, spacing, and layout—with live WCAG AA guardrails.',
    summary:
      'Start from 5 WCAG-verified presets (Proof, Minimal, Editorial, Graphite, Meadow) or switch to Full mode to dial in 9 light/dark palette slots, custom fonts, reading width, corner radius, callout style, density, and sanitized custom CSS.',
    bullets: [
      {
        title: 'Live WCAG AA contrast checks',
        body: 'Instant contrast feedback on every colour change, with a 1-click "Fix contrast" action that adjusts lightness in OKLCH space.',
      },
      {
        title: 'Granular typography & layout',
        body: 'Tune body/heading/mono font stacks, base font size (12–24px), line height, heading weight, reading width (480–1400px), and sidebar width.',
      },
      {
        title: 'Sanitized custom CSS',
        body: 'Override edge details safely—dangerous @import, url(javascript:), and behavior rules are stripped automatically.',
      },
      {
        title: 'Plain theme.json in Git',
        body: 'Every theme edit writes a clean, schema-validated theme.json proposal you can review and roll back.',
      },
    ],
    cliOrCode: `{\n  "preset": "minimal",\n  "accent": { "light": "#047857", "dark": "#34D399" },\n  "readingWidth": 720,\n  "radiusPx": 8,\n  "callouts": "bar"\n}`,
  },
  {
    slug: 'reader-ai-mcp',
    name: 'Reader AI & Self-Hosted MCP',
    tagline: 'Bring-your-own-model answers with citations, plus a real MCP server for coding agents.',
    summary:
      'Give readers an Ask-AI bar that answers strictly from your documentation with inline citations and honest abstention when the answer is not in the docs. Expose the exact same corpus over MCP so Claude, Cursor, and CI agents read accurate, versioned docs.',
    bullets: [
      {
        title: 'Bring your own model',
        body: 'Connect OpenAI, Anthropic, or OpenAI-compatible local models directly—no per-message markup or vendor lock-in.',
      },
      {
        title: 'Grounded citations & abstention',
        body: 'Every answer links back to exact headings and admits when your docs do not cover a topic.',
      },
      {
        title: 'Versioned, private-capable MCP',
        body: 'Runs over stdio locally (`docs mcp`) or HTTP on MDX.new Server with per-user access scoping.',
      },
      {
        title: 'llms.txt & Markdown endpoints',
        body: 'Automatically generates `/llms.txt` and `.md` variants of every page for zero-friction crawler and agent ingestion.',
      },
    ],
  },
  {
    slug: 'documentation-agent',
    name: 'Full-Control Safe Docs Agent',
    tagline:
      'Press Cmd+J anywhere in Studio to edit pages, restyle themes, fix redirects, and audit SEO—safely.',
    summary:
      'Unlike black-box chatbots that silently overwrite production, MDX.new gives its built-in agent broad authoring tools inside strict proposal-only guardrails. Every edit lands in Changes for human review.',
    bullets: [
      {
        title: 'Proposal-only architecture',
        body: 'Architectural boundary tests prove agent code has zero import path to the publishing pipeline.',
      },
      {
        title: 'Broad safe toolset',
        body: 'Reads site config, edits pages, updates theme.json (with WCAG auto-fix), organizes navigation, adds redirects, and runs full SEO audits.',
      },
      {
        title: 'Secret scanner & leak guard',
        body: 'Flags leaked API tokens and prevents staff-only private text from being proposed into public pages.',
      },
      {
        title: 'Rate limits & monthly budgets',
        body: 'Configurable per-project request caps and spend guardrails protect your model keys.',
      },
    ],
  },
  {
    slug: 'private-docs',
    name: 'Private Docs & Enterprise Access',
    tagline: 'Protect internal runbooks and customer-only portals with OIDC SSO and folder-level rules.',
    summary:
      'Keep public docs and staff-only sections in the same repository without splitting sites. MDX.new Server enforces access rules across pages, search shards, Reader AI answers, and MCP queries.',
    bullets: [
      {
        title: 'OIDC SSO & Magic Links',
        body: 'Authenticate teams with Okta, Google Workspace, GitHub, Auth0, or built-in magic link sign-in.',
      },
      {
        title: 'Per-folder & per-page labels',
        body: 'Mark `docs/internal/` as staff-only in `_meta.json`; unauthorized visitors never see those pages or search hits.',
      },
      {
        title: 'Scoped search & AI',
        body: 'BM25 search indexes and AI retrieval are partitioned by access label so private snippets never leak to public readers.',
      },
      {
        title: 'Zero enterprise paywall',
        body: 'Every access control feature is included in the Apache-2.0 self-hosted Server.',
      },
    ],
  },
  {
    slug: 'api-reference',
    name: 'OpenAPI & Interactive Try-It',
    tagline:
      'Generate clean multi-language API docs and an in-browser request playground straight from OpenAPI 3.x.',
    summary:
      'Point `docs.config.json` at your OpenAPI YAML or JSON file. MDX.new generates structured parameter tables, request/response examples in cURL, JavaScript, and Python, and an interactive "Try it" panel under our strict JS budget.',
    bullets: [
      {
        title: 'Progressive-enhancement Try it',
        body: 'Editable path parameters, Bearer authorization header, JSON body editor, live response viewer, and 1-click Copy cURL.',
      },
      {
        title: 'Method badges in the sidebar',
        body: 'Color-coded GET, POST, PUT, PATCH, and DELETE badges keep large API references easy to scan.',
      },
      {
        title: 'Zero extra build step',
        body: 'Regenerates automatically whenever your OpenAPI spec changes in Git.',
      },
    ],
  },
  {
    slug: 'feedback-changelog',
    name: 'Reader Feedback, Roadmap & Changelog',
    tagline: 'Close the loop between readers, product updates, and documentation quality.',
    summary:
      'Collect helpful/unhelpful votes and free-text comments on every page, publish structured product changelogs from Markdown, and turn reader friction straight into reviewable documentation improvements.',
    bullets: [
      {
        title: 'Per-page feedback inbox',
        body: 'See which pages confuse readers and read their comments directly in Studio.',
      },
      {
        title: 'Git-native Changelog & Roadmap',
        body: 'Keep release notes and roadmap updates as plain files alongside your docs.',
      },
      {
        title: 'Broken-link & stale checks',
        body: 'Built-in `docs check` and SEO audits highlight missing descriptions, duplicate titles, and dead links before merge.',
      },
    ],
  },
];
