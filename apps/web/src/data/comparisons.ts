/**
 * Honest, factual 1-on-1 comparisons with major documentation platforms.
 */

/** One competitor's comparison page. */
export interface ComparisonItem {
  /** Address segment: `/compare/<slug>`. */
  slug: string;
  competitor: string;
  headline: string;
  summary: string;
  /** A short label for the matrix ("Open-source alternative"). */
  badge: string;
  /** The migration guide for this tool, when there is an importer. */
  migrateSlug?: string;
  /** Honest cases where the other tool is the better pick. */
  whenChooseThem: string[];
  whenChooseUs: string[];
  rows: Array<{ area: string; mdxnew: string; competitor: string }>;
}

/**
 * Every comparison page. Claims here are public and factual, so each row
 * should be checkable against the competitor's own documentation, and the
 * "choose them when" list is kept generous on purpose.
 */
export const COMPARISONS: ComparisonItem[] = [
  {
    slug: 'mintlify',
    competitor: 'Mintlify',
    headline: 'MDX.new vs Mintlify',
    summary:
      'Both give you polished developer docs and API references from Git. MDX.new is Apache-2.0 open source, self-hostable with zero feature gates, and charges no seat or AI credit meters.',
    badge: 'Open-source alternative',
    migrateSlug: 'mintlify',
    whenChooseThem: [
      'You want a managed SaaS vendor today and do not mind proprietary hosting or per-seat / AI credit pricing.',
      'You already rely on Mintlify-specific proprietary widgets and prefer not to self-host.',
    ],
    whenChooseUs: [
      'You want full source ownership under Apache-2.0 so you can self-host or move hosts any time.',
      'You want bring-your-own-model AI, self-hostable MCP, private docs, and visual editing without paying per seat or per AI message.',
      'You want strict speed budgets (< 50 KB JS, static HTML output) and WCAG-checked visual theme customization.',
    ],
    rows: [
      {
        area: 'License & self-hosting',
        mdxnew: 'Apache-2.0; every feature runs self-hosted',
        competitor: 'Proprietary hosted platform',
      },
      {
        area: 'Pricing model',
        mdxnew: 'Free self-hosted; flat per-project Cloud (no seat/credit meters)',
        competitor: 'Tiered SaaS with editor seats and AI message quotas',
      },
      {
        area: 'Visual editor & Git',
        mdxnew: 'Source-preserving visual editor + PR proposals over plain Markdown',
        competitor: 'Web editor synced to Git',
      },
      {
        area: 'AI assistant & MCP',
        mdxnew: 'Bring-your-own-model with abstention, citations & self-hosted MCP',
        competitor: 'Hosted AI assistant metered on plan limits',
      },
      {
        area: 'Theme customization',
        mdxnew: '5 WCAG presets + unlimited palette, font, width, radius & safe CSS',
        competitor: 'Preset themes + custom CSS on higher tiers',
      },
      {
        area: 'OpenAPI playground',
        mdxnew: 'Built-in progressive-enhancement "Try it" + Copy cURL',
        competitor: 'Interactive API playground',
      },
    ],
  },
  {
    slug: 'gitbook',
    competitor: 'GitBook',
    headline: 'MDX.new vs GitBook',
    summary:
      'GitBook excels as a collaborative hosted knowledge base. MDX.new keeps plain Markdown in your Git repo as the only source of truth, adds first-class OpenAPI and MCP, and never gates features behind per-site or per-user tiers.',
    badge: 'Plain-files Git truth',
    migrateSlug: 'gitbook',
    whenChooseThem: [
      'Your non-technical team prefers a SaaS document workspace where Git sync is optional.',
      'You want real-time multiplayer cursor editing inside a proprietary web editor.',
    ],
    whenChooseUs: [
      'Engineers and writers both need Git pull requests, branches, and plain Markdown files with zero sync conflicts.',
      'You need self-hosted private docs, OpenAPI references with Try it, and an MCP server for coding agents.',
      'You want predictable Apache-2.0 open source without per-site and per-member bills.',
    ],
    rows: [
      {
        area: 'Source of truth',
        mdxnew: 'Plain Markdown/MDX files in your Git repository',
        competitor: 'GitBook workspace with optional Git Sync',
      },
      {
        area: 'Self-hosting',
        mdxnew: 'Single container or static files, full feature parity',
        competitor: 'Hosted SaaS only',
      },
      {
        area: 'API documentation',
        mdxnew: 'Native OpenAPI 3.x generator + interactive Try it panel',
        competitor: 'OpenAPI blocks available on paid plans',
      },
      {
        area: 'AI & MCP',
        mdxnew: 'BYOM Reader AI + self-hostable versioned MCP + safe Cmd+J Agent',
        competitor: 'Hosted GitBook AI on higher tiers',
      },
      {
        area: 'Pricing structure',
        mdxnew: 'Free self-hosted; flat per-project Cloud',
        competitor: 'Per-site + per-user pricing',
      },
    ],
  },
  {
    slug: 'mkdocs',
    competitor: 'MkDocs & Material for MkDocs',
    headline: 'MDX.new vs MkDocs',
    summary:
      'With Material for MkDocs heading toward maintenance end-of-life in May 2027, teams need a fast, open-source successor that preserves their Markdown, admonitions, tabs, and nav structure.',
    badge: 'May 2027 migration path',
    migrateSlug: 'mkdocs',
    whenChooseThem: [
      'Your site is deeply tied to custom Python plugins (like mkdocstrings) and you plan to stay in the Python toolchain.',
    ],
    whenChooseUs: [
      'You want a clean 1-command migration (`npx @mdxnew/cli import mkdocs`) that converts `mkdocs.yml`, admonitions, content tabs, and nav automatically.',
      'You want a visual editor, live theme customizer, OpenAPI playground, built-in MCP server, and safe documentation agent out of the box.',
      'You want static HTML output with zero Python virtualenv maintenance.',
    ],
    rows: [
      {
        area: 'Migration effort',
        mdxnew: 'Built-in clean-room MkDocs importer (`docs import mkdocs`)',
        competitor: 'Manual rewrite when moving off legacy plugins',
      },
      {
        area: 'Runtime & output',
        mdxnew: 'TypeScript engine -> static HTML (< 50 KB JS)',
        competitor: 'Python CLI -> static HTML',
      },
      {
        area: 'Visual Studio & Theme UI',
        mdxnew: 'Built-in Studio with visual editor, nav editor & WCAG theme editor',
        competitor: 'Text files + YAML config only',
      },
      {
        area: 'AI & Agent support',
        mdxnew: 'Built-in llms.txt, self-hosted MCP, BYOM Assistant & Cmd+J Agent',
        competitor: 'Third-party plugins only',
      },
      {
        area: 'Private docs & SSO',
        mdxnew: 'Built-in OIDC SSO & per-folder access rules in Server mode',
        competitor: 'External reverse proxy required',
      },
    ],
  },
  {
    slug: 'readme',
    competitor: 'ReadMe',
    headline: 'MDX.new vs ReadMe',
    summary:
      'ReadMe pioneered hosted API hubs, but locks content inside a SaaS database at enterprise prices. MDX.new pairs an interactive OpenAPI Try-it playground with Git-native docs and Apache-2.0 freedom.',
    badge: 'Git-native API docs',
    migrateSlug: 'readme',
    whenChooseThem: [
      'You need ReadMe-specific enterprise API log analytics and personalized live API key injection out of the box.',
    ],
    whenChooseUs: [
      'You want API reference, guides, and changelogs versioned together in Git alongside your OpenAPI spec.',
      'You want to avoid steep enterprise contracts just to get custom domains, SSO, or staging previews.',
      'You want an instant 1-command `docs import readme` migration path.',
    ],
    rows: [
      {
        area: 'Content storage',
        mdxnew: 'Git repo (Markdown + OpenAPI YAML/JSON)',
        competitor: 'Hosted SaaS editor (Git sync limited)',
      },
      {
        area: 'Interactive Try it',
        mdxnew: 'Built-in on every OpenAPI endpoint + Copy cURL',
        competitor: 'Interactive API explorer',
      },
      {
        area: 'Private docs & SSO',
        mdxnew: 'Included free in self-hosted Server (OIDC + roles)',
        competitor: 'Enterprise tier add-on',
      },
      {
        area: 'Changelog & feedback',
        mdxnew: 'Built-in Markdown changelog + reader feedback inbox',
        competitor: 'Hosted changelog & suggested edits',
      },
      { area: 'License', mdxnew: 'Apache-2.0 open source', competitor: 'Proprietary SaaS' },
    ],
  },
  {
    slug: 'docusaurus',
    competitor: 'Docusaurus',
    headline: 'MDX.new vs Docusaurus',
    summary:
      'Docusaurus is a proven React SPA framework for docs, but every site ships a React runtime and requires swizzling JSX to customize. MDX.new compiles to static HTML under 50 KB JS and includes a visual Studio.',
    badge: 'Static HTML vs React SPA',
    migrateSlug: 'docusaurus',
    whenChooseThem: [
      'You want to embed heavy custom React applications directly inside documentation pages.',
      'Your team already maintains a custom Docusaurus theme and swizzled plugin stack.',
    ],
    whenChooseUs: [
      'You want sub-second static HTML pages with zero framework runtime hydration cost.',
      'You want non-engineers to edit pages, navigation, and themes visually without fighting Webpack or JSX.',
      'You want built-in search, OpenAPI Try-it, private docs, MCP, and an AI documentation agent without assembling 8 plugins.',
    ],
    rows: [
      {
        area: 'Published page weight',
        mdxnew: 'Static HTML + < 50 KB JS budget enforced by CI',
        competitor: 'Full React SPA bundle hydrated on every page',
      },
      {
        area: 'Security by default',
        mdxnew: 'Data-mode compiler never executes arbitrary JS from MDX',
        competitor: 'Executes JSX/JS during build and in browser',
      },
      {
        area: 'Visual editing',
        mdxnew: 'Built-in Studio (visual blocks, nav editor, theme editor)',
        competitor: 'Code editor only',
      },
      {
        area: 'Search',
        mdxnew: 'Built-in sharded BM25 static index with typo tolerance',
        competitor: 'Algolia DocSearch setup or third-party plugin',
      },
      { area: 'Migration', mdxnew: '1-command `docs import docusaurus` importer', competitor: 'N/A' },
    ],
  },
  {
    slug: 'fumadocs',
    competitor: 'Fumadocs',
    headline: 'MDX.new vs Fumadocs',
    summary:
      'Fumadocs is a great Next.js library if you want to hand-code a custom React docs app. MDX.new is a complete docs platform (CLI, static engine, visual Studio, auth, MCP, and safe AI agent) with zero framework lock-in.',
    badge: 'Complete platform vs library',
    whenChooseThem: [
      'You specifically want to build your documentation inside an existing Next.js App Router codebase.',
      'You prefer wiring your own auth, visual editor, feedback storage, and search backend in React.',
    ],
    whenChooseUs: [
      'You want an batteries-included platform you can launch in 2 minutes without maintaining a Next.js app.',
      'You want non-engineers to edit pages, reorder navigation, and tune WCAG-checked themes in Studio.',
      'You want built-in private docs, reader feedback, changelog, MCP server, and safe proposal-only AI authoring.',
    ],
    rows: [
      {
        area: 'Architecture',
        mdxnew: 'Standalone static engine + optional single-binary Server & Studio',
        competitor: 'Next.js / React library you assemble yourself',
      },
      {
        area: 'Visual Studio & CMS',
        mdxnew: 'Built-in visual editor, sidebar editor, theme customizer & PR workflow',
        competitor: 'Bring your own CMS or edit files in IDE',
      },
      {
        area: 'Runtime footprint',
        mdxnew: 'Static HTML, zero React on published pages',
        competitor: 'Next.js + React Server/Client Components',
      },
      {
        area: 'Built-in Server features',
        mdxnew: 'OIDC SSO, private docs, BYOM Assistant, MCP, feedback & Agent included',
        competitor: 'Build or integrate separately',
      },
    ],
  },
];
