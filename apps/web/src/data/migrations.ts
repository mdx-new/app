/**
 * One-command migration guides backed by packages/importers.
 */

/** One importer's migration page. */
export interface MigrationGuide {
  /** The importer's name, as `docs import <slug>` takes it. */
  slug: string;
  source: string;
  headline: string;
  summary: string;
  /** The exact command shown in the copyable pill. */
  command: string;
  /** Something to know first (an end of life, a missing export). */
  note?: string;
  /** What the importer converts on its own. */
  converted: string[];
  /** What a person should check after importing. */
  verifySteps: string[];
}

/** Every migration guide, one per importer. */
export const MIGRATIONS: MigrationGuide[] = [
  {
    slug: 'mkdocs',
    source: 'MkDocs / Material for MkDocs',
    headline: 'Migrate from MkDocs to MDX.new',
    summary:
      'Move your entire MkDocs or Material for MkDocs site (including `mkdocs.yml`, admonitions, content tabs, and navigation) into clean MDX.new files in one command.',
    command: 'npx @koryei/mdxnew import mkdocs ./path-to-mkdocs-repo ./my-docs',
    note: 'Material for MkDocs enters maintenance end-of-life in May 2027. MDX.new gives you a clean, Apache-2.0 migration path without a Python toolchain to maintain.',
    converted: [
      '`mkdocs.yml` site name, theme accents, and full nested `nav` hierarchy into `docs.config.json` and `_meta.json` files.',
      'Material admonitions (`!!! note`, `!!! warning`, `??? tip`) into portable GFM callouts and expandable blocks.',
      'Content tabs (`=== "Python"`) into `<Tabs>` / `<Tab>` components.',
      'Internal relative `.md` links rewritten cleanly and checked by `docs check`.',
    ],
    verifySteps: [
      'Run `npx @koryei/mdxnew check` inside `./my-docs` to catch any remaining broken links or frontmatter issues.',
      'Run `npx @koryei/mdxnew dev` to preview the site locally and verify your sidebar order.',
      'Open Studio Theme Editor to choose a preset or match your existing brand palette with WCAG AA contrast checks.',
    ],
  },
  {
    slug: 'mintlify',
    source: 'Mintlify',
    headline: 'Migrate from Mintlify to MDX.new',
    summary:
      'Convert `mint.json` or `docs.json`, Mintlify MDX components, OpenAPI specs, and redirects into an Apache-2.0 MDX.new repository you own completely.',
    command: 'npx @koryei/mdxnew import mintlify ./path-to-mintlify ./my-docs',
    converted: [
      '`docs.json` / `mint.json` navigation groups, tabs, anchors, colors, and logo references.',
      'Mintlify components (`<Note>`, `<Warning>`, `<Tip>`, `<CardGroup>`, `<Steps>`, `<Accordion>`, `<CodeGroup>`) mapped to MDX.new built-in components.',
      'OpenAPI spec paths wired directly into the MDX.new OpenAPI generator with interactive Try-it support.',
      'Redirect entries preserved into `redirects.txt`.',
    ],
    verifySteps: [
      'Run `npx @koryei/mdxnew check` to validate every imported page, link, and OpenAPI spec.',
      'Preview your API reference pages to test the built-in interactive "Try it" playground.',
      'Connect your Git repository to self-hosted MDX.new Server or publish static files anywhere.',
    ],
  },
  {
    slug: 'gitbook',
    source: 'GitBook',
    headline: 'Migrate from GitBook to MDX.new',
    summary:
      'Turn a GitBook Git export (`SUMMARY.md`, `.gitbook.yaml`, hint blocks, tabs, and embeds) into plain Markdown files without sync lock-in.',
    command: 'npx @koryei/mdxnew import gitbook ./path-to-gitbook ./my-docs',
    converted: [
      '`SUMMARY.md` hierarchy converted cleanly into nested folders and `_meta.json` navigation order.',
      'GitBook `{% hint style="..." %}` blocks converted into clean Markdown callouts.',
      'GitBook `{% tabs %}` / `{% tab %}` blocks converted into `<Tabs>` components.',
      'Relative page links and asset references normalized for static builds.',
    ],
    verifySteps: [
      'Inspect `docs/_meta.json` or open the visual Navigation editor in Studio to fine-tune folder labels.',
      'Run `npx @koryei/mdxnew check` to confirm there are no broken links.',
      'Invite editors to MDX.new Studio so non-technical teammates keep visual editing over Git PRs.',
    ],
  },
  {
    slug: 'docusaurus',
    source: 'Docusaurus',
    headline: 'Migrate from Docusaurus to MDX.new',
    summary:
      'Drop the React runtime and Webpack build time. Convert `sidebars.js`, `_category_.json`, admonitions, and versioned docs into fast static HTML.',
    command: 'npx @koryei/mdxnew import docusaurus ./path-to-docusaurus ./my-docs',
    converted: [
      '`_category_.json` metadata and `sidebars` structure converted into `_meta.json` navigation.',
      'Docusaurus admonitions (`:::tip`, `:::warning`, `:::danger`) converted into portable callouts.',
      'Frontmatter (`sidebar_label`, `sidebar_position`, `slug`, `description`) normalized cleanly.',
      'Static assets and relative links preserved and validated.',
    ],
    verifySteps: [
      'Run `npx @koryei/mdxnew check` to spot any custom React JSX imports that need a built-in component or a replacement.',
      'Compare page load size: MDX.new ships static HTML under a 50 KB JS budget.',
      'Enable built-in BM25 search with no Algolia setup.',
    ],
  },
  {
    slug: 'nextra',
    source: 'Nextra',
    headline: 'Migrate from Nextra to MDX.new',
    summary:
      'Move your Nextra `_meta.json` tree and MDX pages to MDX.new without maintaining Next.js upgrades or custom React layouts.',
    command: 'npx @koryei/mdxnew import nextra ./path-to-nextra ./my-docs',
    converted: [
      'Nextra `_meta.json` and `_meta.ts` ordering, titles, and separators mapped directly to MDX.new `_meta.json`.',
      'Nextra `<Callout>`, `<Tabs>`, `<Steps>`, and `<Cards>` components translated cleanly.',
      'Page hierarchy and routes preserved to avoid breaking existing inbound links.',
    ],
    verifySteps: [
      'Run `npx @koryei/mdxnew check` and verify every route resolves cleanly.',
      'Run `npx @koryei/mdxnew dev` to inspect light and dark mode typography.',
      'Deploy static HTML directly to Cloudflare Pages, Vercel, Netlify, or self-hosted MDX.new Server.',
    ],
  },
  {
    slug: 'readme',
    source: 'ReadMe',
    headline: 'Migrate from ReadMe to MDX.new',
    summary:
      'Export your ReadMe Markdown docs and OpenAPI specs into a Git-native MDX.new repository with interactive API Try-it, changelogs, and no per-seat pricing.',
    command: 'npx @koryei/mdxnew import readme ./path-to-readme-export ./my-docs',
    converted: [
      'ReadMe frontmatter (`title`, `excerpt`, `slug`, `category`) mapped to clean MDX.new frontmatter.',
      'ReadMe `[block:callout]` and `[block:code]` syntax converted to standard Markdown callouts and fenced code blocks.',
      'OpenAPI specification files wired directly into MDX.new API Reference pages with interactive Try-it.',
    ],
    verifySteps: [
      'Run `npx @koryei/mdxnew check` to validate links and OpenAPI schemas.',
      'Add any legacy URL mappings to `redirects.txt` so inbound developer links stay intact.',
      'Enable OIDC SSO in Server mode if you previously paid enterprise rates for private docs.',
    ],
  },
];
