/**
 * Editing a page or theme by hand in the dashboard.
 *
 * A person's edit takes exactly the same road as an agent's: it is read from the project's
 * repository, saved as a proposed change with a diff, and reaches the repository only as a
 * pull request. The dashboard never writes to the branch that is published.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type {
  NavigationEntry,
  NavigationFolder,
  NavigationSource,
  PagePreview,
  PageSource,
  PageTemplateKind,
  ThemePaletteOverrides,
  ThemePreview,
  ThemeSettings,
  ThemeSource,
} from '@mdxnew/api-contract';
import {
  type AuthoringOptions,
  type ChangeOperation,
  changeSet,
  fileWorkspace,
  findPage,
  locatePage,
  metaPath,
  navName,
  pagePath,
  readMeta,
  readPage,
  renderMeta,
  sanitizeSvg,
} from '@mdxnew/authoring';
import { type Theme, themeSchema } from '@mdxnew/content-model';
import { type FileRecord, loadProject, previewCss, previewPage } from '@mdxnew/engine';
import { accentProblems, fixThemeContrast } from '@mdxnew/theme';
import { conflict, invalid, notFound } from '../../platform/http/errors.ts';
import type { AgentChanges } from './changes.ts';
import type { Checkout, Checkouts } from './checkouts.ts';

export interface EditInput {
  path: string;
  content: string;
  title: string;
  summary: string;
  operation?: 'update' | 'create';
}

export interface NewPageInput {
  route: string;
  title: string;
  template: PageTemplateKind;
  version?: string;
}

export interface ProposeThemeInput {
  theme: unknown;
  title: string;
  summary: string;
}

export interface ProposeNavigationInput {
  title: string;
  summary: string;
  folders: {
    folder: string;
    title?: string;
    collapsed?: boolean;
    order: string[];
  }[];
}

export interface ProposeSvgInput {
  name: string;
  svg: string;
  title?: string;
}

interface PageTemplateSpec {
  pageType?: 'tutorial' | 'how-to' | 'reference' | 'explanation';
  description: string;
  body: string;
}

/** Rich, ready-to-publish outlines that showcase built-in components without bloat. */
const TEMPLATES: Record<PageTemplateKind, PageTemplateSpec> = {
  quickstart: {
    pageType: 'tutorial',
    description: 'Install, configure, and run your first working request in five minutes.',
    body: `Go from zero to a working integration in under five minutes.

<Callout type="note" title="Prerequisites">
  Node.js 20+ and an API key from your project dashboard.
</Callout>

<Steps>
  <Step title="Install the SDK">
    Add the package to your project using your preferred package manager.

    <CodeGroup>

    \`\`\`bash npm
    npm install your-sdk
    \`\`\`

    \`\`\`bash pnpm
    pnpm add your-sdk
    \`\`\`

    </CodeGroup>
  </Step>
  <Step title="Configure credentials">
    Save your API key in an environment variable so it stays out of source control.

    \`\`\`bash
    export API_KEY="sk_live_..."
    \`\`\`
  </Step>
  <Step title="Send your first request">
    Run a minimal call to confirm authentication and connectivity.

    \`\`\`ts
    import { Client } from 'your-sdk';

    const client = new Client({ apiKey: process.env.API_KEY });
    const result = await client.ping();
    console.log(result);
    \`\`\`
  </Step>
</Steps>

## Next steps

<Cards cols={2}>
  <Card title="Authentication" icon="key" href="/authentication">
    Manage keys, scopes, and token rotation.
  </Card>
  <Card title="API reference" icon="code" href="/api">
    Explore every endpoint, parameter, and response schema.
  </Card>
</Cards>
`,
  },
  'api-endpoint': {
    pageType: 'reference',
    description: 'Create a resource with validated parameters, request examples, and response fields.',
    body: `Creates a new resource and returns its canonical representation.

<Badge variant="info">POST</Badge> \`/v1/resources\`

## Parameters

<ParamField header="Authorization" type="string" required>
  Bearer token with \`resources:write\` scope.
</ParamField>

<ParamField body="name" type="string" required>
  Human-readable label for the resource (1 to 120 characters).
</ParamField>

<ParamField body="region" type="string" default="us-east-1">
  Target deployment region.
</ParamField>

## Response

<ResponseField name="id" type="string" required>
  Unique identifier for the created resource.
</ResponseField>

<ResponseField name="status" type="string" required>
  Current lifecycle state: \`active\`, \`pending\`, or \`archived\`.
</ResponseField>

<ResponseField name="createdAt" type="string" required>
  ISO 8601 timestamp of when the resource was created.
</ResponseField>

<RequestExample>

\`\`\`bash cURL
curl -X POST https://api.example.com/v1/resources \\
  -H "Authorization: Bearer $API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Production","region":"us-east-1"}'
\`\`\`

\`\`\`ts TypeScript
const resource = await client.resources.create({
  name: 'Production',
  region: 'us-east-1',
});
\`\`\`

</RequestExample>

<ResponseExample>

\`\`\`json 201 Created
{
  "id": "res_01J8X9K2M4",
  "status": "active",
  "createdAt": "2026-01-15T10:30:00Z"
}
\`\`\`

\`\`\`json 400 Bad Request
{
  "error": "invalid_request",
  "message": "The name field is required."
}
\`\`\`

</ResponseExample>
`,
  },
  'how-to': {
    pageType: 'how-to',
    description: 'Step-by-step guide to complete a specific task and verify the result.',
    body: `Use this guide when you need to configure and verify a specific workflow in production.

## Before you start

- Access to your project settings with admin or reviewer permissions
- A local checkout of your repository

## Steps

<Steps>
  <Step title="Prepare the configuration">
    Add the required fields to your project config file.

    \`\`\`json
    {
      "enabled": true,
      "mode": "strict"
    }
    \`\`\`
  </Step>
  <Step title="Apply the change">
    Run the validation check locally before opening a pull request.

    \`\`\`bash
    pnpm check
    \`\`\`
  </Step>
  <Step title="Verify in production">
    Confirm the expected output appears in logs and status checks.
  </Step>
</Steps>

<Callout type="tip" title="Troubleshooting">
  If verification fails, check that environment variables are loaded in the active shell and retry.
</Callout>
`,
  },
  tutorial: {
    pageType: 'tutorial',
    description: 'Hands-on walkthrough that builds a complete working feature from scratch.',
    body: `By the end of this tutorial, you will build and test a complete end-to-end workflow.

## What you will build

A working integration that receives events, verifies signatures, and writes structured logs.

## Before you start

- A sample project cloned locally
- Basic familiarity with TypeScript and HTTP webhooks

<Steps>
  <Step title="Set up the project layout">
    Create the files used in this walkthrough.

    <FileTree>

    - src/
      - handler.ts
      - verify.ts
    - test/
      - handler.test.ts

    </FileTree>
  </Step>
  <Step title="Write the handler">
    Implement the core logic with explicit input validation.

    \`\`\`ts
    export function handleEvent(payload: { id: string; type: string }) {
      return { accepted: true, id: payload.id };
    }
    \`\`\`
  </Step>
  <Step title="Run the test suite">
    Verify that valid payloads succeed and malformed requests are rejected.

    \`\`\`bash
    pnpm test
    \`\`\`
  </Step>
</Steps>

## What you learned

You built a verified handler, tested edge cases locally, and prepared it for deployment.
`,
  },
  reference: {
    pageType: 'reference',
    description: 'Complete options, defaults, environment variables, and behaviour reference.',
    body: `Summary of what this module or configuration file controls and where it lives.

## Configuration options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| \`timeout\` | \`number\` | \`30000\` | Maximum request duration in milliseconds |
| \`retries\` | \`number\` | \`3\` | Number of automatic retries on transient errors |
| \`strict\` | \`boolean\` | \`true\` | Fail fast on unknown or deprecated keys |

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| \`APP_ENV\` | No | Target environment (\`development\`, \`staging\`, \`production\`) |
| \`LOG_LEVEL\` | No | Verbosity (\`debug\`, \`info\`, \`warn\`, \`error\`) |

## Behaviour notes

- Values in environment variables take precedence over defaults in configuration files.
- Unknown keys trigger a validation error when \`strict\` is enabled.
`,
  },
  explanation: {
    pageType: 'explanation',
    description: 'Architecture, design decisions, and trade-offs behind how this system works.',
    body: `Why this design exists, what problem it solves, and the trade-offs we chose.

## Background

Explain the constraints and failure modes that led to this architecture.

## How it works

Break down the lifecycle from input to output in clear, concrete stages.

1. **Validate early** so malformed inputs fail before any side effects occur.
2. **Keep state explicit** so every transition can be audited and reproduced.
3. **Fail closed** whenever permissions or external dependencies cannot be verified.

## Trade-offs

| Approach | Strength | Trade-off |
| --- | --- | --- |
| Current design | Predictable, auditable, fast | Requires explicit configuration up front |
| Alternative | Less initial setup | Harder to debug under load |

<Callout type="note" title="Further reading">
  Link related reference pages or RFCs here for readers who want exact specifications.
</Callout>
`,
  },
  migration: {
    pageType: 'how-to',
    description: 'Upgrade safely with breaking changes, before-and-after code, and rollback steps.',
    body: `Upgrade from v1 to v2 with zero downtime.

<Callout type="warning" title="Breaking changes">
  Review the removed configuration keys below before deploying to production.
</Callout>

## Summary of changes

| Area | v1 | v2 |
| --- | --- | --- |
| Config file | \`config.yml\` | \`config.json\` |
| Auth header | \`X-Api-Key\` | \`Authorization: Bearer <token>\` |

## Upgrade steps

<Steps>
  <Step title="Update the package">
    \`\`\`bash
    pnpm add your-sdk@2
    \`\`\`
  </Step>
  <Step title="Update client initialization">
    <Tabs>
      <Tab title="Before (v1)">
        \`\`\`ts
        const client = createClient(process.env.API_KEY);
        \`\`\`
      </Tab>
      <Tab title="After (v2)">
        \`\`\`ts
        const client = new Client({ apiKey: process.env.API_KEY });
        \`\`\`
      </Tab>
    </Tabs>
  </Step>
  <Step title="Verify and deploy">
    Run your integration tests against staging before promoting to production.
  </Step>
</Steps>

## Rollback plan

If you encounter unexpected behaviour, pin \`your-sdk@1\` in \`package.json\` and redeploy the previous build artifact.
`,
  },
  troubleshooting: {
    pageType: 'how-to',
    description: 'Common error messages, root causes, and direct fixes.',
    body: `Find the symptom or error code below for the root cause and fix.

<AccordionGroup>
  <Accordion title="401 Unauthorized on API requests" open>
    **Cause:** The token is missing, expired, or scoped to a different environment.

    **Fix:** Confirm the \`Authorization: Bearer\` header is set and verify the token status in Studio under **Agent tokens**.
  </Accordion>
  <Accordion title="Build fails with unknown component">
    **Cause:** MDX runs in safe data mode without custom JSX imports.

    **Fix:** Replace the custom tag with a built-in component such as \`<Callout>\`, \`<Tabs>\`, or \`<Steps>\`, then re-run \`docs check\`.
  </Accordion>
  <Accordion title="Changes do not appear on the live site">
    **Cause:** Proposed changes stay in review until merged and published.

    **Fix:** Open **Changes** in Studio, approve and publish the proposal, then check **Releases** for the active build.
  </Accordion>
</AccordionGroup>

## Still stuck?

Collect the request ID, command output, and version number before filing an issue so maintainers can reproduce it quickly.
`,
  },
  changelog: {
    pageType: 'reference',
    description: 'Release notes highlighting new features, improvements, and fixes.',
    body: `Notable additions, improvements, and bug fixes for this release.

## v1.2.0 <Badge variant="success">Latest</Badge>

### Added

- Support for custom light and dark colour palettes in \`theme.json\`
- One-click WCAG contrast checks in the visual theme editor

### Improved

- Faster incremental rebuilds when editing a single page
- Clearer validation hints for invalid front matter fields

### Fixed

- Preserved scroll position while switching between light and dark preview modes
`,
  },
  blank: {
    description: '',
    body: 'Write your page here.\n',
  },
};

/** Fallback page for previewing a theme when a repository has no pages yet. */
const THEME_SAMPLE_PAGE = `---
title: Theme preview
description: See how headings, prose, code, callouts and tables look with your theme settings.
---

## Readable by default

Good documentation stays easy to scan in both light and dark modes. Links like [the home page](/) and inline \`code\` inherit your accent and font choices.

> [!NOTE]
> Callouts use a tinted surface, a left bar, or a clean outline depending on your callout setting.

### Code and tables

\`\`\`ts
export function greet(name: string): string {
  return \`Hello, \${name}\`;
}
\`\`\`

| Option | Purpose |
| --- | --- |
| Preset | Starting colours and shape |
| Brand | Generates an accessible light and dark palette |
`;

function renderNewPage(title: string, template: PageTemplateKind): string {
  const cleanTitle = title.replace(/\r?\n/g, ' ').trim() || 'Untitled page';
  const spec = TEMPLATES[template];
  const pageType = spec.pageType ? `pageType: ${spec.pageType}\n` : '';
  return `---\ntitle: ${JSON.stringify(cleanTitle)}\ndescription: ${JSON.stringify(spec.description)}\n${pageType}---\n\n${spec.body}`;
}

/** Parses and validates a theme object with the content model's strict schema. */
function parseTheme(input: unknown): Theme {
  const result = themeSchema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    throw invalid(first?.message ?? 'Those theme settings are not valid.', {
      field: first?.path.join('.') || undefined,
    });
  }
  return result.data;
}

function cleanPaletteOverrides(
  overrides: ThemePaletteOverrides | undefined,
): ThemePaletteOverrides | undefined {
  if (!overrides) return undefined;
  const out: ThemePaletteOverrides = {};
  for (const key of [
    'bg',
    'bgInset',
    'surface',
    'text',
    'textMuted',
    'border',
    'ink',
    'accent',
    'codeBg',
  ] as const) {
    if (overrides[key]) out[key] = overrides[key];
  }
  return Object.keys(out).length ? out : undefined;
}

/** Strips empty/undefined keys so the written theme.json stays clean and minimal. */
function cleanTheme(theme: Theme, schemaRef?: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (schemaRef) out.$schema = schemaRef;
  out.preset = theme.preset;
  if (theme.brand) out.brand = theme.brand;
  if (theme.temperature) out.temperature = theme.temperature;
  if (theme.surface) out.surface = theme.surface;
  const lightColors = cleanPaletteOverrides(theme.colors?.light);
  const darkColors = cleanPaletteOverrides(theme.colors?.dark);
  if (lightColors || darkColors) {
    out.colors = {
      ...(lightColors ? { light: lightColors } : {}),
      ...(darkColors ? { dark: darkColors } : {}),
    };
  }
  if (theme.accent?.light) {
    out.accent = theme.accent.dark
      ? { light: theme.accent.light, dark: theme.accent.dark }
      : { light: theme.accent.light };
  }
  if (theme.font) out.font = theme.font;
  if (theme.fontFamily && (theme.fontFamily.body || theme.fontFamily.heading || theme.fontFamily.mono)) {
    out.fontFamily = {
      ...(theme.fontFamily.body ? { body: theme.fontFamily.body } : {}),
      ...(theme.fontFamily.heading ? { heading: theme.fontFamily.heading } : {}),
      ...(theme.fontFamily.mono ? { mono: theme.fontFamily.mono } : {}),
    };
  }
  if (theme.fonts && (theme.fonts.body || theme.fonts.heading || theme.fonts.mono)) {
    out.fonts = {
      ...(theme.fonts.body ? { body: theme.fonts.body } : {}),
      ...(theme.fonts.heading ? { heading: theme.fonts.heading } : {}),
      ...(theme.fonts.mono ? { mono: theme.fonts.mono } : {}),
    };
  }
  if (theme.fontSize !== undefined) out.fontSize = theme.fontSize;
  if (theme.lineHeight !== undefined) out.lineHeight = theme.lineHeight;
  if (theme.codeFontSize !== undefined) out.codeFontSize = theme.codeFontSize;
  if (theme.headingWeight !== undefined) out.headingWeight = theme.headingWeight;
  if (theme.radius) out.radius = theme.radius;
  if (theme.radiusPx !== undefined) out.radiusPx = theme.radiusPx;
  if (theme.readingWidth !== undefined) out.readingWidth = theme.readingWidth;
  if (theme.fullWidth !== undefined) out.fullWidth = theme.fullWidth;
  if (theme.sidebarWidth !== undefined) out.sidebarWidth = theme.sidebarWidth;
  if (theme.callouts) out.callouts = theme.callouts;
  if (theme.sidebar !== undefined) out.sidebar = theme.sidebar;
  if (theme.toc !== undefined) out.toc = theme.toc;
  if (theme.density) out.density = theme.density;
  if (theme.numbering !== undefined) out.numbering = theme.numbering;
  if (theme.appearance) out.appearance = theme.appearance;
  if (theme.customCss?.trim()) out.customCss = theme.customCss.trim();
  return out;
}

/** Encodes a validated theme into a compact base64url query parameter for preview.css. */
function encodeThemeParam(theme: Theme): string {
  return Buffer.from(JSON.stringify(cleanTheme(theme)), 'utf8').toString('base64url');
}

/** Decodes and validates a `?theme=` parameter for preview.css. */
function decodeThemeParam(encoded: string): Theme {
  if (encoded.length > 16_000) throw invalid('That theme preview is too large.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw invalid('That theme preview could not be read.');
  }
  return parseTheme(parsed);
}

/** Converts a validated Theme to the API contract's ThemeSettings shape. */
function toThemeSettings(theme: Theme): ThemeSettings {
  const lightColors = cleanPaletteOverrides(theme.colors?.light);
  const darkColors = cleanPaletteOverrides(theme.colors?.dark);
  return {
    preset: theme.preset,
    ...(theme.brand ? { brand: theme.brand } : {}),
    ...(theme.temperature ? { temperature: theme.temperature } : {}),
    ...(theme.surface ? { surface: theme.surface } : {}),
    ...(lightColors || darkColors
      ? {
          colors: {
            ...(lightColors ? { light: lightColors } : {}),
            ...(darkColors ? { dark: darkColors } : {}),
          },
        }
      : {}),
    ...(theme.accent
      ? { accent: { light: theme.accent.light, ...(theme.accent.dark ? { dark: theme.accent.dark } : {}) } }
      : {}),
    ...(theme.font ? { font: theme.font } : {}),
    ...(theme.fontFamily ? { fontFamily: { ...theme.fontFamily } } : {}),
    ...(theme.fonts ? { fonts: { ...theme.fonts } } : {}),
    ...(theme.fontSize !== undefined ? { fontSize: theme.fontSize } : {}),
    ...(theme.lineHeight !== undefined ? { lineHeight: theme.lineHeight } : {}),
    ...(theme.codeFontSize !== undefined ? { codeFontSize: theme.codeFontSize } : {}),
    ...(theme.headingWeight !== undefined ? { headingWeight: theme.headingWeight } : {}),
    ...(theme.radius ? { radius: theme.radius } : {}),
    ...(theme.radiusPx !== undefined ? { radiusPx: theme.radiusPx } : {}),
    ...(theme.readingWidth !== undefined ? { readingWidth: theme.readingWidth } : {}),
    ...(theme.fullWidth !== undefined ? { fullWidth: theme.fullWidth } : {}),
    ...(theme.sidebarWidth !== undefined ? { sidebarWidth: theme.sidebarWidth } : {}),
    ...(theme.callouts ? { callouts: theme.callouts } : {}),
    ...(theme.sidebar !== undefined ? { sidebar: theme.sidebar } : {}),
    ...(theme.toc !== undefined ? { toc: theme.toc } : {}),
    ...(theme.density ? { density: theme.density } : {}),
    ...(theme.numbering !== undefined ? { numbering: theme.numbering } : {}),
    ...(theme.appearance ? { appearance: theme.appearance } : {}),
    ...(theme.customCss?.trim() ? { customCss: theme.customCss.trim() } : {}),
  };
}

export function createEditor(deps: { checkouts: Checkouts; changes: AgentChanges }) {
  const { checkouts, changes } = deps;
  // Unchanged files are parsed once, however many previews are drawn.
  const parsedFiles = new Map<string, FileRecord>();

  /** Fetches the newest files, or explains why there is nothing to edit. */
  async function fetchCheckout(projectId: string): Promise<Checkout> {
    try {
      return await checkouts.refresh(projectId);
    } catch (error) {
      throw conflict(
        `The page could not be read from the repository. Connect one under Repository, or check the connection. (${
          error instanceof Error ? error.message : 'unknown problem'
        })`,
      );
    }
  }

  /** The files already fetched, so a preview does not wait for the network on every pause. */
  const currentCheckout = async (projectId: string) =>
    (await checkouts.current(projectId)) ?? fetchCheckout(projectId);

  const optionsOf = (checkout: Checkout): AuthoringOptions => ({
    contentDir: checkout.contentDir,
    defaultVersion: checkout.defaultVersion,
  });

  /** Lists editable page routes in a checkout for the theme preview switcher. */
  async function samplePages(checkout: Checkout): Promise<{ route: string; path: string }[]> {
    const workspace = fileWorkspace(checkout.root, checkout.contentDir);
    const options = optionsOf(checkout);
    const found: { route: string; path: string }[] = [];
    for (const file of await workspace.list()) {
      const page = locatePage(file, options);
      if (page && page.version === checkout.defaultVersion) {
        found.push({ route: page.route, path: page.path });
      }
      if (found.length >= 30) break;
    }
    // Put the home page first when present so the preview opens on something familiar.
    found.sort((a, b) => (a.route === '/' ? -1 : b.route === '/' ? 1 : a.route.localeCompare(b.route)));
    return found;
  }

  return {
    /** The text of the file behind a published page. */
    async source(projectId: string, route: string, version?: string): Promise<PageSource> {
      const checkout = await fetchCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const found = await findPage(workspace, optionsOf(checkout), route, version);
      const content = found ? await workspace.read(found.path) : null;
      if (!found || content === null) throw notFound('A hand-written file for that page');
      return {
        path: found.path,
        route: found.route,
        version: found.version,
        content,
        branch: checkout.branch,
        commit: checkout.commit,
      };
    },

    /** Prepares a brand-new page draft, checking that the route is free and choosing the right file path. */
    async newSource(projectId: string, input: NewPageInput): Promise<PageSource> {
      const checkout = await fetchCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const options = optionsOf(checkout);
      const version = input.version || checkout.defaultVersion;
      const cleanRoute = `/${input.route.replace(/^\/+|\/+$/g, '')}`.replace(/\/+/g, '/');
      if (!/^\/([a-z0-9][a-z0-9/_-]*)?$/i.test(cleanRoute)) {
        throw invalid('Use letters, numbers, dashes and slashes in the page address.', { field: 'route' });
      }
      const existing = await findPage(workspace, options, cleanRoute, version);
      if (existing) {
        throw conflict(`A page already exists at ${cleanRoute}. Open it from Pages to edit it.`);
      }
      let targetPath: string;
      try {
        targetPath = pagePath(cleanRoute, version, options);
      } catch (error) {
        throw invalid(error instanceof Error ? error.message : 'That page address is not valid.', {
          field: 'route',
        });
      }
      if (await workspace.exists(targetPath)) {
        throw conflict(`A file already exists at ${targetPath}.`);
      }
      return {
        path: targetPath,
        route: cleanRoute,
        version,
        content: renderNewPage(input.title, input.template),
        branch: checkout.branch,
        commit: checkout.commit,
      };
    },

    async preview(
      projectId: string,
      input: { path: string; content: string; stylesheet?: string },
    ): Promise<PagePreview> {
      const checkout = await currentCheckout(projectId);
      const stylesheet = input.stylesheet ?? `/api/v1/projects/${projectId}/preview.css`;
      if (parsedFiles.size > 5000) parsedFiles.clear();
      const { document, diagnostics } = await previewPage(
        loadProject(checkout.root),
        { path: input.path, content: input.content, stylesheet },
        parsedFiles,
      );
      return {
        document,
        diagnostics: diagnostics.map(({ severity, message, line, hint }) => ({
          severity,
          message,
          line,
          hint,
        })),
      };
    },

    async stylesheet(projectId: string, themeParam?: string): Promise<string> {
      const checkout = await currentCheckout(projectId);
      const theme = themeParam ? decodeThemeParam(themeParam) : loadProject(checkout.root).theme;
      return previewCss(theme, '/_studio/theme-fonts');
    },

    /** Saves an edit (or a new page) as a proposal for someone to review. */
    async propose(projectId: string, input: EditInput, actor: string) {
      const checkout = await currentCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const kind = input.operation ?? 'update';
      if (kind === 'create') {
        if (await workspace.exists(input.path)) {
          throw conflict(`"${input.path}" already exists.`);
        }
        const set = changeSet({
          title: input.title,
          summary: input.summary,
          operations: [{ kind: 'create', path: input.path, content: input.content }],
        });
        return changes.propose(projectId, set, actor);
      }
      const before = await workspace.read(input.path);
      if (before === null) throw notFound('That file');
      if (before === input.content) throw invalid('Nothing was changed.');
      const set = changeSet({
        title: input.title,
        summary: input.summary,
        operations: [{ kind: 'update', path: input.path, content: input.content }],
      });
      return changes.propose(projectId, set, actor);
    },

    /** Reads the project's current theme.json (or defaults) for the visual theme editor. */
    async theme(projectId: string): Promise<ThemeSource> {
      const checkout = await fetchCheckout(projectId);
      const loaded = loadProject(checkout.root);
      const exists = existsSync(path.join(checkout.root, 'theme.json'));
      const pages = await samplePages(checkout);
      return {
        theme: toThemeSettings(loaded.theme),
        exists,
        branch: checkout.branch,
        commit: checkout.commit,
        warnings: accentProblems(loaded.theme),
        sampleRoute: pages[0]?.route ?? null,
        routes: pages.map((page) => page.route),
      };
    },

    /** Renders a real page from the project with unsaved theme settings, plus contrast checks. */
    async previewTheme(projectId: string, input: { theme: unknown; route?: string }): Promise<ThemePreview> {
      const checkout = await currentCheckout(projectId);
      const validated = parseTheme(input.theme);
      const warnings = accentProblems(validated);
      const fixedTheme = warnings.length > 0 ? toThemeSettings(fixThemeContrast(validated)) : undefined;
      const stylesheet = `/api/v1/projects/${projectId}/preview.css?theme=${encodeThemeParam(validated)}`;

      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const pages = await samplePages(checkout);
      const chosen = (input.route && pages.find((page) => page.route === input.route)) || pages[0];
      const content = chosen ? await workspace.read(chosen.path) : null;
      const previewPath = chosen ? chosen.path : `${checkout.contentDir}/_theme-preview.mdx`;
      const { document } = await this.preview(projectId, {
        path: previewPath,
        content: content ?? THEME_SAMPLE_PAGE,
        stylesheet,
      });
      return { document, warnings, ...(fixedTheme ? { fixedTheme } : {}) };
    },

    /** Proposes a theme.json change for review, never writing directly to the published branch. */
    async proposeTheme(projectId: string, input: ProposeThemeInput, actor: string) {
      const checkout = await currentCheckout(projectId);
      const validated = parseTheme(input.theme);
      const themeFile = path.join(checkout.root, 'theme.json');
      const exists = existsSync(themeFile);
      let schemaRef: string | undefined;
      let before: string | null = null;
      if (exists) {
        before = readFileSync(themeFile, 'utf8');
        try {
          const parsed = JSON.parse(before) as { $schema?: unknown };
          if (typeof parsed.$schema === 'string') schemaRef = parsed.$schema;
        } catch {
          // Malformed existing file; we replace it cleanly.
        }
      }
      const nextContent = `${JSON.stringify(cleanTheme(validated, schemaRef), null, 2)}\n`;
      if (before !== null && before.trim() === nextContent.trim()) {
        throw invalid('Nothing was changed.');
      }
      const warnings = accentProblems(validated);
      const set = changeSet({
        title: input.title,
        summary: input.summary,
        operations: [{ kind: exists ? 'update' : 'create', path: 'theme.json', content: nextContent }],
        notes: warnings,
      });
      return changes.propose(projectId, set, actor);
    },

    /** Renders a single file from a proposed change so reviewers can inspect it visually. */
    async previewChange(projectId: string, changeId: string, filePath: string): Promise<PagePreview> {
      const set = await changes.set(projectId, changeId);
      const operation = set.operations.find(
        (op) => (op.kind === 'create' || op.kind === 'update') && op.path === filePath,
      );
      if (!operation || (operation.kind !== 'create' && operation.kind !== 'update')) {
        throw notFound('A previewable file in that change');
      }
      if (filePath === 'theme.json') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(operation.content);
        } catch {
          throw invalid('The proposed theme.json is not valid JSON.');
        }
        const validated = parseTheme(parsed);
        const { document, warnings } = await this.previewTheme(projectId, {
          theme: toThemeSettings(validated),
        });
        return {
          document,
          diagnostics: warnings.map((message) => ({ severity: 'warning', message })),
        };
      }
      if (!/\.mdx?$/i.test(filePath)) {
        throw invalid('Only Markdown, MDX and theme.json files can be previewed.');
      }
      return this.preview(projectId, { path: filePath, content: operation.content });
    },

    /** Reads the folder hierarchy and _meta.json files for the visual Navigation editor. */
    async navigation(projectId: string): Promise<NavigationSource> {
      const checkout = await fetchCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const options = optionsOf(checkout);
      const contentPrefix = `${checkout.contentDir.replace(/\/$/, '')}/`;
      const allFiles = await workspace.list();

      // Collect direct pages and subfolders per folder (for default version only).
      const folderMap = new Map<string, Map<string, NavigationEntry>>();
      const ensure = (folder: string) => {
        let map = folderMap.get(folder);
        if (!map) {
          map = new Map();
          folderMap.set(folder, map);
        }
        return map;
      };
      ensure('');

      for (const file of allFiles) {
        if (!file.startsWith(contentPrefix)) continue;
        const rel = file.slice(contentPrefix.length);
        if (rel.startsWith('_versions/') || rel.startsWith('_assets/')) continue;

        const page = locatePage(file, options);
        if (!page || page.version !== checkout.defaultVersion) continue;

        const segments = rel.split('/');
        const folder = segments.length > 1 ? segments.slice(0, -1).join('/') : '';
        const slug = navName(file);
        const text = (await workspace.read(file)) ?? '';
        const parsed = readPage(text);
        const label = String(parsed.data.sidebarTitle ?? parsed.data.title ?? slug);

        ensure(folder).set(slug, { slug, label, kind: 'page', route: page.route });

        // Register intermediate folders inside their parent folder.
        for (let i = 0; i < segments.length - 1; i++) {
          const parent = segments.slice(0, i).join('/');
          const subSlug = segments[i]!;
          const subFolder = segments.slice(0, i + 1).join('/');
          const subMeta = await readMeta(workspace, subFolder, checkout.defaultVersion, options);
          if (!ensure(parent).has(subSlug)) {
            ensure(parent).set(subSlug, {
              slug: subSlug,
              label: subMeta.title || subSlug,
              kind: 'folder',
            });
          }
          ensure(subFolder);
        }
      }

      const folders: NavigationFolder[] = [];
      for (const folder of [...folderMap.keys()].sort((a, b) =>
        a === '' ? -1 : b === '' ? 1 : a.localeCompare(b),
      )) {
        const meta = await readMeta(workspace, folder, checkout.defaultVersion, options);
        const discovered = folderMap.get(folder)!;
        const explicit = (meta.order ?? []).filter((slug) => discovered.has(slug));
        const remaining = [...discovered.keys()]
          .filter((slug) => !explicit.includes(slug))
          .sort((a, b) => (a === 'index' ? -1 : b === 'index' ? 1 : a.localeCompare(b)));
        const orderedSlugs = [...explicit, ...remaining];
        folders.push({
          folder,
          metaPath: metaPath(folder, checkout.defaultVersion, options),
          title: meta.title ?? '',
          collapsed: Boolean(meta.collapsed),
          order: orderedSlugs,
          entries: orderedSlugs.map((slug) => discovered.get(slug)!),
        });
      }

      return { branch: checkout.branch, commit: checkout.commit, folders };
    },

    /** Proposes _meta.json updates for all modified folders in one atomic change set. */
    async proposeNavigation(projectId: string, input: ProposeNavigationInput, actor: string) {
      const checkout = await currentCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const options = optionsOf(checkout);
      const operations: ChangeOperation[] = [];

      for (const item of input.folders) {
        const cleanFolder = item.folder.replace(/^\/+|\/+$/g, '');
        if (cleanFolder.includes('..')) {
          throw invalid('Folder paths cannot contain "..".');
        }
        const target = metaPath(cleanFolder, checkout.defaultVersion, options);
        const exists = await workspace.exists(target);
        const current = await readMeta(workspace, cleanFolder, checkout.defaultVersion, options);
        const next = { ...current };
        if (item.title?.trim()) next.title = item.title.trim();
        else delete next.title;
        if (item.collapsed) next.collapsed = true;
        else delete next.collapsed;
        if (item.order.length > 0) next.order = item.order;
        else delete next.order;

        const nextText = renderMeta(next);
        const beforeText = exists ? await workspace.read(target) : null;
        if (beforeText !== null && beforeText.trim() === nextText.trim()) continue;
        if (!exists && Object.keys(next).length === 0) continue;

        operations.push({
          kind: exists ? 'update' : 'create',
          path: target,
          content: nextText,
        });
      }

      if (operations.length === 0) {
        throw invalid('Nothing was changed.');
      }

      const set = changeSet({
        title: input.title,
        summary: input.summary,
        operations,
      });
      return changes.propose(projectId, set, actor);
    },

    /** Sanitizes an uploaded SVG and proposes saving it into docs/_assets/. */
    async proposeSvgAsset(projectId: string, input: ProposeSvgInput, actor: string) {
      const checkout = await currentCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
      const safeName = input.name
        .trim()
        .toLowerCase()
        .replace(/\.svg$/i, '')
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (!safeName) throw invalid('Give the SVG file a valid name.', { field: 'name' });

      let cleaned: string;
      try {
        cleaned = sanitizeSvg(input.svg);
      } catch (error) {
        throw invalid(error instanceof Error ? error.message : 'Invalid SVG file.', { field: 'svg' });
      }

      const assetPath = `${checkout.contentDir.replace(/\/$/, '')}/_assets/${safeName}.svg`;
      const exists = await workspace.exists(assetPath);
      const set = changeSet({
        title: input.title?.trim() || `Upload ${safeName}.svg`,
        summary: `Sanitized SVG asset saved to ${assetPath}.`,
        operations: [{ kind: exists ? 'update' : 'create', path: assetPath, content: cleaned }],
      });
      const change = await changes.propose(projectId, set, actor);
      return { change, assetPath, markdown: `![${safeName}](./_assets/${safeName}.svg)` };
    },
  };
}

export type Editor = ReturnType<typeof createEditor>;
