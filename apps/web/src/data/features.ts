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
    name: 'Visual editor and navigation',
    tagline: 'Edit pages as blocks. The files stay plain Markdown in Git.',
    summary:
      'Edit headings, paragraphs, lists, callouts, code blocks and images as blocks, or switch to raw Markdown at any time. Reorder the sidebar in the Navigation editor, upload SVG images that are sanitized on the way in, and read the exact diff before a pull request is opened.',
    bullets: [
      {
        title: 'Untouched Markdown stays untouched',
        body: 'Saving a page changes only what you edited. A round-trip check runs over every Markdown file in the repository and 1,000 generated pages, so a Git diff shows your edit and nothing else.',
      },
      {
        title: 'Ten page templates',
        body: 'Quickstart, API endpoint, how-to, tutorial, reference, explanation, migration guide, troubleshooting, changelog and blank.',
      },
      {
        title: 'Sidebar editor',
        body: 'Drag pages and folders into order, rename sections and set which ones start collapsed. The result is a small change to the _meta.json file.',
      },
      {
        title: 'Diff or rendered page',
        body: 'Review each proposed change as a Git diff or as the rendered page before you accept it.',
      },
    ],
  },
  {
    slug: 'theme-customization',
    name: 'Themes',
    tagline: 'Change colour, type, spacing and layout, with contrast checked as you go.',
    summary:
      'Start from one of five presets (Proof, Minimal, Editorial, Graphite, Meadow), or switch to full mode and set nine colours per light and dark mode, fonts, reading width, corner radius, callout style, density and custom CSS.',
    bullets: [
      {
        title: 'Contrast checked on every change',
        body: 'Each colour change shows its measured WCAG AA ratio. The Fix contrast button moves a colour in OKLCH until it passes.',
      },
      {
        title: 'Type and layout controls',
        body: 'Body, heading and code fonts, base size from 12 to 24px, line height, heading weight, reading width from 480 to 1400px and sidebar width.',
      },
      {
        title: 'Custom CSS with a filter',
        body: 'Override the details you need. Rules such as @import, url(javascript:) and behavior are removed before the CSS is used.',
      },
      {
        title: 'A plain theme.json in Git',
        body: 'Every theme edit is written as a theme.json change that is checked against a schema, so you can review it and roll it back.',
      },
    ],
    cliOrCode: `{\n  "preset": "minimal",\n  "accent": { "light": "#047857", "dark": "#34D399" },\n  "readingWidth": 720,\n  "radiusPx": 8,\n  "callouts": "bar"\n}`,
  },
  {
    slug: 'reader-ai-mcp',
    name: 'Reader answers and MCP',
    tagline: 'Answers from your own model, and an MCP server for coding agents.',
    summary:
      'Readers get an Ask box that answers only from your documentation, cites the page each answer came from and says so when the docs do not cover the question. The same pages are available to Claude, Cursor and other agents over MCP.',
    bullets: [
      {
        title: 'Your model, your key',
        body: 'Connect OpenAI, Anthropic or any OpenAI-compatible model, including one running on your own machine. There is no markup on messages.',
      },
      {
        title: 'Citations and abstention',
        body: 'Every answer links to the headings it used. When the documentation has nothing on the question, the answer says so.',
      },
      {
        title: 'MCP that follows access rules',
        body: 'Run it locally over stdio with docs mcp, or over HTTP from the server, where each reader sees only the pages they may open.',
      },
      {
        title: 'llms.txt and Markdown pages',
        body: 'Every site publishes /llms.txt and a .md copy of each page, so crawlers and agents read clean text.',
      },
    ],
  },
  {
    slug: 'documentation-agent',
    name: 'Docs agent',
    tagline: 'Press ⌘J in Studio and ask for a change. The agent proposes, you approve.',
    summary:
      'The built-in agent can edit pages, update the theme, reorganize navigation, add redirects and audit SEO. It cannot publish. Every edit waits in Changes for a person to review.',
    bullets: [
      {
        title: 'No path to publishing',
        body: 'A test fails if agent code gains any import path to the publishing pipeline.',
      },
      {
        title: 'What it can do',
        body: 'Read the site configuration, edit pages, update theme.json with automatic contrast repair, reorganize navigation, add redirects and run SEO audits.',
      },
      {
        title: 'Secret scan and leak guard',
        body: 'Proposals are scanned for pasted API tokens, and staff-only text is blocked from being copied into a public page.',
      },
      {
        title: 'Limits you set',
        body: 'Per-project request caps and a monthly budget protect your model keys.',
      },
    ],
  },
  {
    slug: 'private-docs',
    name: 'Private pages',
    tagline: 'Keep internal pages in the same repository, behind sign-in and folder rules.',
    summary:
      'Public docs and staff-only sections live side by side without splitting the site. The server enforces access rules on pages, search, reader answers and MCP.',
    bullets: [
      {
        title: 'OIDC sign-in and magic links',
        body: 'Sign in with Okta, Google Workspace, GitHub or Auth0 through OIDC, or with an emailed magic link.',
      },
      {
        title: 'Labels per folder and per page',
        body: 'Mark docs/internal/ as staff-only in _meta.json. Visitors without access never see those pages or their search results.',
      },
      {
        title: 'Search and answers follow the rules',
        body: 'Search indexes and answer retrieval are split by access label, so a private snippet cannot appear for a public reader.',
      },
      {
        title: 'No paid tier for access control',
        body: 'Every access feature is in the Apache-2.0 server you run yourself.',
      },
    ],
  },
  {
    slug: 'api-reference',
    name: 'OpenAPI and Try it',
    tagline: 'API pages and a request panel, generated from your OpenAPI file.',
    summary:
      'Point docs.config.json at an OpenAPI 3.x file in YAML or JSON. MDX.new writes parameter tables, request and response examples in cURL, JavaScript and Python, and a Try it panel that stays within the JavaScript budget.',
    bullets: [
      {
        title: 'Try it on the page',
        body: 'Edit path parameters, set a Bearer header and a JSON body, read the live response and copy the request as cURL.',
      },
      {
        title: 'Method badges in the sidebar',
        body: 'GET, POST, PUT, PATCH and DELETE are marked, so a long reference is easy to scan.',
      },
      {
        title: 'No extra build step',
        body: 'The pages are rebuilt whenever the OpenAPI file changes in Git.',
      },
    ],
  },
  {
    slug: 'feedback-changelog',
    name: 'Feedback and changelog',
    tagline: 'See where readers get stuck, and publish release notes from Markdown.',
    summary:
      'Collect helpful and unhelpful votes and comments on every page. Publish a changelog and roadmap from Markdown files. Turn reader feedback into documentation changes you can review.',
    bullets: [
      {
        title: 'Feedback per page',
        body: 'See which pages confuse readers and read their comments in Studio.',
      },
      {
        title: 'Changelog and roadmap as files',
        body: 'Release notes and roadmap updates are plain files that sit next to your docs in Git.',
      },
      {
        title: 'Link and SEO checks',
        body: 'docs check and the SEO audit report missing descriptions, duplicate titles and dead links before you merge.',
      },
    ],
  },
];
