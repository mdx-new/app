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
      'Both give you polished developer docs and API references from Git. MDX.new is Apache-2.0 open source, self-hostable with no feature gates, and charges no seat or AI credit meters.',
    badge: 'Open-source alternative',
    migrateSlug: 'mintlify',
    whenChooseThem: [
      'You want a managed SaaS vendor today and do not mind proprietary hosting or per-seat / AI credit pricing.',
      'You already rely on Mintlify-specific proprietary widgets and prefer not to self-host.',
    ],
    whenChooseUs: [
      'You want full source ownership under Apache-2.0 so you can self-host or move hosts any time.',
      'You want AI that uses your own model, self-hostable MCP, private docs, and visual editing without paying per seat or per AI message.',
      'You want speed budgets (under 50 KB of JavaScript, static HTML) and WCAG-checked visual theme customization.',
    ],
    rows: [
      {
        area: 'License and self-hosting',
        mdxnew: 'Apache-2.0; every feature runs self-hosted',
        competitor: 'Proprietary hosted platform',
      },
      {
        area: 'Pricing model',
        mdxnew: 'Free to self-host. A hosted plan is planned, with no seat or credit meters',
        competitor: 'Tiered SaaS with editor seats and AI message quotas',
      },
      {
        area: 'Visual editor and Git',
        mdxnew: 'A visual editor that keeps your Markdown unchanged, with edits proposed as pull requests',
        competitor: 'Web editor synced to Git',
      },
      {
        area: 'AI assistant and MCP',
        mdxnew: 'Your own model, with citations, honest "not covered" answers and a self-hosted MCP server',
        competitor: 'Hosted AI assistant metered on plan limits',
      },
      {
        area: 'Theme customization',
        mdxnew: 'Five presets checked for contrast, plus your own palette, fonts, width, radius and CSS',
        competitor: 'Preset themes, with custom CSS on higher tiers',
      },
      {
        area: 'OpenAPI playground',
        mdxnew: 'A Try it panel on each endpoint, with copy as cURL',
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
      'Engineers and writers both need Git pull requests, branches, and plain Markdown files without sync conflicts.',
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
        mdxnew: 'Static files, or one Node server you run yourself',
        competitor: 'Hosted SaaS only',
      },
      {
        area: 'API documentation',
        mdxnew: 'OpenAPI 3.x generator with an interactive Try it panel',
        competitor: 'OpenAPI blocks available on paid plans',
      },
      {
        area: 'AI and MCP',
        mdxnew:
          'Reader answers with your own model, a self-hostable versioned MCP server and a ⌘J agent that only proposes',
        competitor: 'Hosted GitBook AI on higher tiers',
      },
      {
        area: 'Pricing structure',
        mdxnew: 'Free to self-host. A hosted plan is planned',
        competitor: 'Per-site and per-user pricing',
      },
    ],
  },
  {
    slug: 'mkdocs',
    competitor: 'MkDocs and Material for MkDocs',
    headline: 'MDX.new vs MkDocs',
    summary:
      'With Material for MkDocs heading toward maintenance end-of-life in May 2027, teams need a fast, open-source successor that preserves their Markdown, admonitions, tabs, and nav structure.',
    badge: 'May 2027 migration path',
    migrateSlug: 'mkdocs',
    whenChooseThem: [
      'Your site is deeply tied to custom Python plugins (like mkdocstrings) and you plan to stay in the Python toolchain.',
    ],
    whenChooseUs: [
      'You want a one-command migration (`npx @koryei/mdxnew import mkdocs`) that converts `mkdocs.yml`, admonitions, content tabs, and nav automatically.',
      'You want a visual editor, theme editor, OpenAPI playground, built-in MCP server, and a docs agent that only proposes changes, all included.',
      'You want static HTML output without maintaining a Python virtualenv.',
    ],
    rows: [
      {
        area: 'Migration effort',
        mdxnew: 'Built-in clean-room MkDocs importer (`docs import mkdocs`)',
        competitor: 'Manual rewrite when moving off legacy plugins',
      },
      {
        area: 'Runtime and output',
        mdxnew: 'TypeScript engine to static HTML (under 50 KB of JavaScript)',
        competitor: 'Python command line to static HTML',
      },
      {
        area: 'Visual editor and theme UI',
        mdxnew: 'Studio with a visual editor, a navigation editor and a contrast-checked theme editor',
        competitor: 'Text files + YAML config only',
      },
      {
        area: 'AI and Agent support',
        mdxnew: 'llms.txt, a self-hosted MCP server, reader answers with your own model and a ⌘J agent',
        competitor: 'Third-party plugins only',
      },
      {
        area: 'Private docs and SSO',
        mdxnew: 'Built-in OIDC SSO and per-folder access rules in Server mode',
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
      'You want an instant one-command `docs import readme` migration path.',
    ],
    rows: [
      {
        area: 'Content storage',
        mdxnew: 'A Git repository (Markdown and OpenAPI YAML or JSON)',
        competitor: 'Hosted SaaS editor (Git sync limited)',
      },
      {
        area: 'Interactive Try it',
        mdxnew: 'On every OpenAPI endpoint, with copy as cURL',
        competitor: 'Interactive API explorer',
      },
      {
        area: 'Private docs and SSO',
        mdxnew: 'Free in the self-hosted server (OIDC sign-in and roles)',
        competitor: 'Enterprise tier add-on',
      },
      {
        area: 'Changelog and feedback',
        mdxnew: 'A Markdown changelog and a reader feedback inbox',
        competitor: 'Hosted changelog and suggested edits',
      },
      { area: 'License', mdxnew: 'Apache-2.0 open source', competitor: 'Proprietary SaaS' },
    ],
  },
  {
    slug: 'docusaurus',
    competitor: 'Docusaurus',
    headline: 'MDX.new vs Docusaurus',
    summary:
      'Docusaurus is a proven React SPA framework for docs, but every site ships a React runtime and requires swizzling JSX to customize. MDX.new compiles to static HTML under 50 KB JS and includes a visual editor.',
    badge: 'Static HTML vs React SPA',
    migrateSlug: 'docusaurus',
    whenChooseThem: [
      'You want to embed heavy custom React applications directly inside documentation pages.',
      'Your team already maintains a custom Docusaurus theme and swizzled plugin stack.',
    ],
    whenChooseUs: [
      'You want sub-second static HTML pages without a framework runtime to load.',
      'You want non-engineers to edit pages, navigation, and themes visually without fighting Webpack or JSX.',
      'You want built-in search, OpenAPI Try-it, private docs, MCP, and an AI documentation agent without assembling 8 plugins.',
    ],
    rows: [
      {
        area: 'Published page weight',
        mdxnew: 'Static HTML, with a 50 KB JavaScript budget checked by tests',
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
      { area: 'Migration', mdxnew: 'one-command `docs import docusaurus` importer', competitor: 'N/A' },
    ],
  },
  {
    slug: 'fumadocs',
    competitor: 'Fumadocs',
    headline: 'MDX.new vs Fumadocs',
    summary:
      'Fumadocs is a great Next.js library if you want to hand-code a custom React docs app. MDX.new is a complete docs platform (CLI, static engine, visual editor, auth, MCP, and safe AI agent) with zero framework lock-in.',
    badge: 'Complete platform vs library',
    whenChooseThem: [
      'You specifically want to build your documentation inside an existing Next.js App Router codebase.',
      'You prefer wiring your own auth, visual editor, feedback storage, and search backend in React.',
    ],
    whenChooseUs: [
      'You want an batteries-included platform you can launch in 2 minutes without maintaining a Next.js app.',
      'You want non-engineers to edit pages, reorder navigation, and tune WCAG-checked themes in Studio.',
      'You want built-in private docs, reader feedback, changelog, MCP server, and AI authoring that only proposes changes.',
    ],
    rows: [
      {
        area: 'Architecture',
        mdxnew: 'A standalone static engine, with an optional server and Studio',
        competitor: 'Next.js / React library you assemble yourself',
      },
      {
        area: 'Visual editor',
        mdxnew: 'Built-in visual editor, sidebar editor, theme customizer and PR workflow',
        competitor: 'Bring your own CMS or edit files in IDE',
      },
      {
        area: 'Runtime footprint',
        mdxnew: 'Static HTML, no React on published pages',
        competitor: 'Next.js + React Server/Client Components',
      },
      {
        area: 'Built-in Server features',
        mdxnew:
          'OIDC sign-in, private docs, reader answers with your own model, MCP, feedback and the docs agent are included',
        competitor: 'Build or integrate separately',
      },
    ],
  },
];
