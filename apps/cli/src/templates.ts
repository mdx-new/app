/** The text of every file the command-line tool can create for you. */
import { BUILT_IN_COMPONENTS } from '@mdxnew/content-model';

export function starterPages(name: string): Record<string, string> {
  return {
    'docs/_meta.json': `{\n  "$schema": "../.schemas/meta.json",\n  "order": ["index", "quickstart"]\n}\n`,
    'docs/index.mdx': `---
title: ${JSON.stringify(name)}
description: What ${name.replace(/\n/g, ' ')} does and how to get started.
---

Welcome. Replace this page with a short explanation of what you are documenting and who
it is for.

<Cards>
  <Card title="Quickstart" icon="rocket" href="/quickstart">
    Go from nothing to a first result.
  </Card>
</Cards>
`,
    'docs/quickstart.mdx': `---
title: Quickstart
description: Go from nothing to a first result in a few minutes.
pageType: tutorial
---

<Steps>
  <Step title="Install">
    Say what to install, with a command people can copy.

    \`\`\`bash
    npm install your-package
    \`\`\`
  </Step>
  <Step title="Try it">
    Show the smallest thing that works.
  </Step>
</Steps>

> [!TIP]
> Edit this file while \`docs dev\` is running and the page updates on its own.
`,
  };
}

export const PAGE_TYPES = ['tutorial', 'how-to', 'reference', 'explanation'] as const;
export type PageType = (typeof PAGE_TYPES)[number];

/** Rich outlines for the four Diátaxis page types. */
const OUTLINES: Record<PageType, string> = {
  tutorial: `By the end of this tutorial, you will build and test a working integration.

## Before you start

- A local checkout of your project
- Node.js 20+ installed

<Steps>
  <Step title="Create the files">
    <FileTree>

    - src/
      - handler.ts
    - test/
      - handler.test.ts

    </FileTree>
  </Step>
  <Step title="Implement the handler">
    \`\`\`ts
    export function handle(input: string): string {
      return input.trim();
    }
    \`\`\`
  </Step>
  <Step title="Run the checks">
    \`\`\`bash
    pnpm test
    \`\`\`
  </Step>
</Steps>

## What you built

Summarize the working result and link the next guide.
`,
  'how-to': `Use this guide to complete a specific task and verify the outcome.

## Before you start

- Required permissions or environment variables

<Steps>
  <Step title="Update configuration">
    \`\`\`json
    {
      "enabled": true
    }
    \`\`\`
  </Step>
  <Step title="Apply and verify">
    Run your check command and confirm the expected output.
  </Step>
</Steps>

<Callout type="tip" title="Troubleshooting">
  If the check fails, confirm your environment variables are loaded and try again.
</Callout>
`,
  reference: `Summary of what this module or configuration file controls.

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| \`timeout\` | \`number\` | \`30000\` | Maximum request duration in milliseconds |
| \`strict\` | \`boolean\` | \`true\` | Fail on unknown or deprecated keys |

## Behaviour notes

- Environment variables override file defaults.
`,
  explanation: `Why this design exists, what problem it solves, and the trade-offs we chose.

## Background

Describe the constraints that shaped this architecture.

## How it works

Walk through the lifecycle from input to output.

## Trade-offs

| Approach | Strength | Trade-off |
| --- | --- | --- |
| Current design | Predictable and auditable | Requires explicit configuration |
| Alternative | Less initial setup | Harder to debug under load |
`,
};

export function pageTemplate(type: PageType, title: string): string {
  return `---
title: ${JSON.stringify(title)}
description: ""
pageType: ${type}
---

${OUTLINES[type]}`;
}

/** Instructions for coding agents that edit the documentation. */
export function agentGuide(name: string): string {
  const components = Object.entries(BUILT_IN_COMPONENTS)
    .map(([component, { description }]) => `- \`<${component}>\`: ${description}`)
    .join('\n');
  return `# Writing documentation for ${name}

These notes are for people and coding agents who edit the files in this folder.

## Files

- Pages are Markdown or MDX files in \`docs/\`. The file path is the page address:
  \`docs/guides/install.mdx\` is \`/guides/install\`.
- \`_meta.json\` in a folder sets the order and labels of its sidebar entries.
- Site settings are in \`docs.config.json\`, colors and type in \`theme.json\`.
- Old addresses are redirected in \`redirects.txt\`, one \`/old /new\` pair per line.
- The shapes of all settings files are described in \`.schemas/\`.

## Front matter

Every page starts with \`title\` and \`description\`. Optional: \`sidebarTitle\`, \`icon\`,
\`tags\`, \`audience\`, \`since\`, \`until\`, \`deprecated\`, \`hidden\`, \`layout\`, \`toc\`,
\`pageType\`, \`owner\`, \`sources\`.

## Components

MDX is read as data: no imports, no expressions, no JavaScript. Use only these:

${components}

## Before you finish

Run \`docs check\`. It reports broken links, unknown components and settings mistakes.
Do not remove an \`audience\` setting without asking: it decides who can read a page.
`;
}

const WORKFLOW_NOTE = `# The command-line tool is not on a package registry yet. When it is, add it to your
# project's devDependencies. \`--no-install\` makes sure nothing is fetched by name here.`;

export const ciTemplates = {
  github: {
    '.github/workflows/docs.yml': `${WORKFLOW_NOTE}
name: docs
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  docs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0 # page history and "last updated" dates need it
      - uses: actions/setup-node@v4
        with:
          node-version: 26
      - run: npm ci
      - run: npx --no-install docs check --strict
      - run: npx --no-install docs build
      # To publish to your own server, add DOCS_TOKEN as a secret and these variables.
      - if: github.event_name == 'push' && vars.DOCS_SERVER_URL != ''
        run: npx --no-install docs deploy
        env:
          DOCS_SERVER_URL: \${{ vars.DOCS_SERVER_URL }}
          DOCS_PROJECT: \${{ vars.DOCS_PROJECT }}
          DOCS_TOKEN: \${{ secrets.DOCS_TOKEN }}
`,
  },
  gitlab: {
    '.gitlab-ci.yml': `${WORKFLOW_NOTE}
docs:
  image: node:26
  variables:
    GIT_DEPTH: 0
  script:
    - npm ci
    - npx --no-install docs check --strict
    - npx --no-install docs build
    # To publish to your own server, set DOCS_SERVER_URL, DOCS_PROJECT and a masked DOCS_TOKEN.
    - |
      if [ "$CI_COMMIT_BRANCH" = "$CI_DEFAULT_BRANCH" ] && [ -n "$DOCS_SERVER_URL" ]; then
        npx --no-install docs deploy
      fi
  artifacts:
    paths: [dist/site]
`,
  },
};

/** A starting point for replacing one part of the page layout. */
export function slotTemplate(slot: string): string {
  const bodies: Record<string, string> = {
    Navbar: `    <header className="dx-top">
      <div className="dx-top-in">
        {/* data-drawer-toggle opens the menu on small screens */}
        <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm dx-menu-btn" data-drawer-toggle="">
          Menu
        </button>
        <a className="dx-brand" href={site.basePath}>{site.name}</a>
        <span className="ds-spacer" />
        {/* data-search-open and data-theme-toggle keep search and dark mode working */}
        <button type="button" className="ds-btn ds-btn--secondary ds-btn--sm" data-search-open="">
          Search
        </button>
        <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" data-theme-toggle="">
          Theme
        </button>
      </div>
    </header>`,
    Sidebar: `    <div className="dx-nav-group">
      <a className="dx-nav-link" href={site.basePath}>Home</a>
      {/* Replacing the sidebar replaces the automatic page list. */}
    </div>`,
    Toc: `    <aside className="dx-toc" aria-label="On this page">
      <p className="dx-toc-title">On this page</p>
      {page.headings.map((heading) => (
        <a key={heading.id} href={\`#\${heading.id}\`}>{heading.text}</a>
      ))}
    </aside>`,
    Footer: `    <footer className="dx-footer">
      <span>{site.footer.text ?? site.name}</span>
      <nav aria-label="Footer">
        {site.footer.links.map((link) => (
          <a key={link.href} href={link.href}>{link.label}</a>
        ))}
      </nav>
    </footer>`,
    Search: `    <button type="button" className="ds-btn ds-btn--secondary ds-btn--sm" data-search-open="">
      Search {site.name}
    </button>`,
  };
  const uses = ['site', 'page'].filter((word) => new RegExp(`\\b${word}\\.`).test(bodies[slot]!));
  return `/**
 * Replaces the ${slot} of every page. It is drawn once, while the site is built, so it
 * cannot use React state or event handlers. Delete this file to get the default back.
 */
export default function ${slot}({ ${uses.join(', ')} }: any) {
  return (
${bodies[slot]}
  );
}
`;
}
