/**
 * The tools the built-in documentation agent uses.
 *
 * They are the same verbs the MCP server offers, built on the same authoring package, so an
 * agent working inside the dashboard and an agent working through Claude Code cannot drift
 * apart. Every tool that changes something returns a proposal instead of writing: the run
 * collects proposals, and a person applies them. That is what makes a multi-file edit safe
 * to let a model attempt.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { type AgentTool, tool } from '@mdxnew/agent-core';
import {
  type AuthoringOptions,
  addedText,
  audienceFolders,
  type ChangeSet,
  changeSet,
  coverageReport,
  createPageChange,
  deletePageChange,
  effectiveAudiences,
  findPage,
  leakNote,
  leakSources,
  locatePage,
  movePageChange,
  pageAudiences,
  readMeta,
  readPage,
  setNavigationChange,
  stalePages,
  updatePageChange,
  validateWorkspace,
  type Workspace,
} from '@mdxnew/authoring';
import { themeSchema } from '@mdxnew/content-model';
import { loadProject } from '@mdxnew/engine';
import { accentProblems, fixThemeContrast } from '@mdxnew/theme';
import { z } from 'zod';
import type { AgentChanges } from './changes.ts';

/** Text one read returned, with who may read where it came from. */
export interface ReadRecord {
  route: string;
  /** The access labels on the page. Empty means everyone may read it. */
  audiences: string[];
  /** The text the agent was shown. */
  text: string;
}

/**
 * What one run read, so a proposal can be checked for copied restricted text.
 *
 * It is made per run and handed to the tools of that run. Nothing is global: a read in one
 * run can never flag a proposal in another.
 */
export interface LeakLedger {
  readonly entries: ReadRecord[];
  record(entry: ReadRecord): void;
}

export function createLeakLedger(): LeakLedger {
  const entries: ReadRecord[] = [];
  return {
    entries,
    record(entry) {
      entries.push(entry);
    },
  };
}

export interface ToolDependencies {
  projectId: string;
  /** Who is asking: `agent:<token id>` or `user:<id>`. */
  actor: string;
  workspace: Workspace;
  options: AuthoringOptions;
  /** `access.default` from docs.config.json: the labels a page starts with. */
  accessDefault: string[];
  changes: AgentChanges;
  /** What this run read, shared by its read tools and its propose tools. */
  ledger: LeakLedger;
  /** Filled in as the run proposes changes, so the caller can link to them. */
  proposed: { id: string; title: string }[];
}

const route = z.string().min(1).describe('The page address, such as /guide/install.');
const version = z.string().optional().describe('The version, when the page is not in the default one.');

/** Every page in the folder, as route and title, in the order the files are in. */
async function pagesOf(workspace: Workspace, options: AuthoringOptions) {
  const found: { route: string; version: string; path: string; title: string; description: string }[] = [];
  for (const file of await workspace.list()) {
    const page = locatePage(file, options);
    if (!page) continue;
    const text = (await workspace.read(file)) ?? '';
    const parsed = readPage(text);
    found.push({
      route: page.route,
      version: page.version,
      path: file,
      title: String(parsed.data.title ?? page.route),
      description: typeof parsed.data.description === 'string' ? parsed.data.description.trim() : '',
    });
  }
  return found.sort((a, b) => a.route.localeCompare(b.route));
}

export function documentationTools(deps: ToolDependencies): AgentTool[] {
  const { workspace, options, accessDefault, changes, projectId, actor, ledger, proposed } = deps;

  /**
   * The access labels in force for a page: the project default, each folder's `_meta.json`
   * from the content root down, then the page's own front matter.
   */
  const audiencesFor = async (filePath: string, text: string): Promise<string[]> => {
    const located = locatePage(filePath, options);
    const ver = located?.version ?? options.defaultVersion;
    const folderAudiences: Record<string, string[] | undefined> = {};
    for (const folder of audienceFolders(filePath, options.contentDir))
      folderAudiences[folder] = (await readMeta(workspace, folder, ver, options)).audience;
    return effectiveAudiences(filePath, options.contentDir, {
      defaultAudiences: accessDefault,
      folderAudiences,
      pageAudiences: pageAudiences(text),
    });
  };

  /**
   * Notes for text a change copies out of a page with access labels into a more public one.
   */
  const leakNotes = async (set: ChangeSet): Promise<string[]> => {
    const before: Record<string, string> = {};
    const movedTo = new Map<string, string>();
    for (const operation of set.operations) {
      if (operation.kind !== 'move') continue;
      movedTo.set(operation.to, operation.from);
      try {
        before[operation.from] = (await workspace.read(operation.from)) ?? '';
      } catch {
        // A path the workspace refuses is reported, with a reason, when the change is checked.
      }
    }
    const added = addedText(set, before);
    const targetAudiences = new Map<string, string[]>();
    for (const { path: targetPath } of added) {
      if (targetAudiences.has(targetPath)) continue;
      let text: string | null = null;
      try {
        text = await workspace.read(targetPath);
      } catch {
        // A path the workspace refuses is reported, with a reason, when the change is checked.
      }
      const moved = movedTo.get(targetPath);
      if (text === null && moved !== undefined) text = before[moved] ?? null;
      targetAudiences.set(targetPath, await audiencesFor(targetPath, text ?? ''));
    }
    return leakSources({
      added,
      read: ledger.entries,
      targetAudiences: Object.fromEntries(targetAudiences),
    }).map(leakNote);
  };

  /** Stores a proposal and answers with what it would do. */
  const propose = async (set: ChangeSet): Promise<string> => {
    const guarded: ChangeSet = { ...set, notes: [...set.notes, ...(await leakNotes(set))] };
    const change = await changes.propose(projectId, guarded, actor);
    proposed.push({ id: change.id, title: change.title });
    const files = change.files.map((file) => `- ${file.operation} ${file.path}`).join('\n');
    const notes = change.notes.length ? `\nNotes:\n${change.notes.map((n) => `- ${n}`).join('\n')}` : '';
    return `Proposed change ${change.id}: ${change.title}\n${files}${notes}\nNothing is written until a person applies it.`;
  };

  return [
    tool({
      name: 'list_pages',
      description: 'Every page in the documentation, with its address and title.',
      parameters: {},
      run: async () => {
        const pages = await pagesOf(workspace, options);
        if (pages.length === 0) return 'There are no pages yet.';
        return pages.map((page) => `${page.route} — ${page.title} (${page.path})`).join('\n');
      },
    }),

    tool({
      name: 'read_page',
      description: 'One page, as Markdown, including its front matter.',
      parameters: { route, version },
      run: async ({ route: wanted, version: wantedVersion }) => {
        const found = await findPage(workspace, options, wanted, wantedVersion);
        if (!found) return { text: `There is no page at ${wanted}.`, isError: true };
        const text = (await workspace.read(found.path)) ?? '';
        ledger.record({ route: found.route, audiences: await audiencesFor(found.path, text), text });
        return text;
      },
    }),

    tool({
      name: 'search_pages',
      description: 'Find pages whose text contains a word or phrase. Answers with the lines that match.',
      parameters: {
        text: z.string().min(1).describe('The word or phrase to look for.'),
        limit: z.number().int().min(1).max(50).optional().describe('How many matches to return.'),
      },
      run: async ({ text, limit }) => {
        const wanted = text.toLowerCase();
        const most = limit ?? 20;
        const matches: string[] = [];
        for (const page of await pagesOf(workspace, options)) {
          if (matches.length >= most) break;
          const body = (await workspace.read(page.path)) ?? '';
          const found: string[] = [];
          for (const [index, line] of body.split('\n').entries()) {
            if (!line.toLowerCase().includes(wanted)) continue;
            found.push(`${page.route}:${index + 1}: ${line.trim().slice(0, 200)}`);
            if (matches.length + found.length >= most) break;
          }
          if (found.length === 0) continue;
          ledger.record({
            route: page.route,
            audiences: await audiencesFor(page.path, body),
            text: found.join('\n'),
          });
          matches.push(...found);
        }
        return matches.length ? matches.join('\n') : `Nothing mentions "${text}".`;
      },
    }),

    tool({
      name: 'get_site_config',
      description:
        'Read the project docs.config.json summary (name, description, versions, languages, navbar, footer, OpenAPI specs). Read-only.',
      parameters: {},
      run: async () => {
        const configPath = path.join(workspace.root, 'docs.config.json');
        if (!existsSync(configPath)) return 'No docs.config.json found; defaults are in use.';
        const loaded = loadProject(workspace.root);
        const { name, description, url, basePath, language, languages, versions, navbar, footer, openapi } =
          loaded.config;
        return JSON.stringify(
          { name, description, url, basePath, language, languages, versions, navbar, footer, openapi },
          null,
          2,
        );
      },
    }),

    tool({
      name: 'get_theme',
      description: 'Read the current theme.json settings and any WCAG contrast warnings.',
      parameters: {},
      run: async () => {
        const raw = await workspace.read('theme.json');
        let parsed: unknown = {};
        if (raw) {
          try {
            parsed = JSON.parse(raw);
          } catch {
            return { text: 'theme.json is not valid JSON.', isError: true };
          }
        }
        const validated = themeSchema.safeParse(parsed);
        if (!validated.success) {
          return {
            text: `theme.json has invalid settings: ${validated.error.issues[0]?.message}`,
            isError: true,
          };
        }
        const warnings = accentProblems(validated.data);
        return JSON.stringify(
          { exists: raw !== null, theme: validated.data, contrastWarnings: warnings },
          null,
          2,
        );
      },
    }),

    tool({
      name: 'update_theme',
      description:
        'Propose a theme.json update (preset: proof|minimal|graphite|meadow|editorial, brand, colors.light/dark, font, fontFamily, fontSize, lineHeight, readingWidth, fullWidth, radius, radiusPx, callouts, density, customCss). Automatically validates WCAG contrast and can auto-fix contrast when autoFixContrast is true.',
      parameters: {
        settings: z
          .record(z.string(), z.unknown())
          .describe('Theme fields to set or override on top of the current theme.json.'),
        title: z.string().min(1).describe('Short proposal title, e.g. "Switch to Minimal preset".'),
        summary: z.string().optional().describe('Why this visual change was proposed.'),
        autoFixContrast: z
          .boolean()
          .optional()
          .describe('When true, automatically nudge failing custom colours to meet WCAG AA (4.5:1).'),
      },
      writes: true,
      run: async ({ settings, title, summary, autoFixContrast }) => {
        const raw = await workspace.read('theme.json');
        let existing: Record<string, unknown> = {};
        if (raw) {
          try {
            existing = JSON.parse(raw) as Record<string, unknown>;
          } catch {
            existing = {};
          }
        }
        const merged = { ...existing, ...settings };
        const parsed = themeSchema.safeParse(merged);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          return {
            text: `Theme settings are not valid (${issue?.path.join('.') || 'theme'}): ${issue?.message ?? 'invalid'}`,
            isError: true,
          };
        }
        const finalTheme = autoFixContrast ? fixThemeContrast(parsed.data) : parsed.data;
        const warnings = accentProblems(finalTheme);
        const content = `${JSON.stringify(finalTheme, null, 2)}\n`;
        if (raw !== null && raw.trim() === content.trim()) {
          return 'theme.json already has those exact settings. No change proposed.';
        }
        return propose(
          changeSet({
            title,
            summary: summary ?? 'Proposed theme update.',
            operations: [{ kind: raw !== null ? 'update' : 'create', path: 'theme.json', content }],
            notes: warnings,
          }),
        );
      },
    }),

    tool({
      name: 'get_navigation',
      description:
        'Read every _meta.json file in the documentation folder to see the exact sidebar structure.',
      parameters: {},
      run: async () => {
        const metas = (await workspace.list()).filter((file) => path.posix.basename(file) === '_meta.json');
        if (metas.length === 0) return 'No _meta.json files exist yet; sidebar uses alphabetical order.';
        const parts: string[] = [];
        for (const file of metas) {
          const text = (await workspace.read(file)) ?? '';
          parts.push(`## ${file}\n${text.trim()}`);
        }
        return parts.join('\n\n');
      },
    }),

    tool({
      name: 'set_navigation',
      description: 'Propose the sidebar order for one folder. Names are file names without the extension.',
      parameters: {
        folder: z
          .string()
          .optional()
          .describe('The folder inside the documentation. Empty for the top level.'),
        order: z.array(z.string()).describe('Names in the order they should appear.'),
        version,
      },
      writes: true,
      run: async (input) =>
        propose(
          await setNavigationChange(workspace, options, {
            ...(input.folder ? { folder: input.folder } : {}),
            order: input.order,
            ...(input.version ? { version: input.version } : {}),
          }),
        ),
    }),

    tool({
      name: 'list_redirects',
      description: 'List every redirect rule currently in redirects.txt.',
      parameters: {},
      run: async () => {
        const raw = await workspace.read('redirects.txt');
        if (!raw?.trim()) return 'There are no redirects yet.';
        return raw.trim();
      },
    }),

    tool({
      name: 'add_redirect',
      description: 'Propose adding an internal /old /new redirect rule to redirects.txt.',
      parameters: {
        from: z
          .string()
          .regex(/^\/[a-z0-9/_.-]*$/i, 'Start with / and use URL path characters.')
          .describe('The old path, such as /old-guide.'),
        to: z
          .string()
          .regex(/^\/[a-z0-9/_.-]*$/i, 'Start with / and use internal path characters.')
          .describe('The new internal path, such as /guides/new-guide.'),
      },
      writes: true,
      run: async ({ from, to }) => {
        if (from === to) return { text: 'Redirect source and target must be different.', isError: true };
        const existing = await workspace.read('redirects.txt');
        const lines = (existing ?? '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        const rule = `${from} ${to}`;
        if (lines.includes(rule)) return `Redirect "${rule}" already exists.`;
        const next = `${[...lines, rule].join('\n')}\n`;
        return propose(
          changeSet({
            title: `Redirect ${from} to ${to}`,
            summary: `Add redirect rule from ${from} to ${to} in redirects.txt.`,
            operations: [
              { kind: existing !== null ? 'update' : 'create', path: 'redirects.txt', content: next },
            ],
          }),
        );
      },
    }),

    tool({
      name: 'audit_seo',
      description:
        'Audit every page for SEO & discoverability issues: missing or oversized descriptions, duplicate titles, missing headings, broken links, and orphan pages not listed in navigation.',
      parameters: {},
      run: async () => {
        const [pages, validation, coverage] = await Promise.all([
          pagesOf(workspace, options),
          validateWorkspace(workspace.root),
          coverageReport(workspace.root),
        ]);
        const titleMap = new Map<string, string[]>();
        const shortDescriptions: string[] = [];
        const longDescriptions: string[] = [];
        for (const page of pages) {
          const key = page.title.trim().toLowerCase();
          titleMap.set(key, [...(titleMap.get(key) ?? []), page.route]);
          if (page.description.length > 0 && page.description.length < 30) shortDescriptions.push(page.route);
          if (page.description.length > 165) longDescriptions.push(page.route);
        }
        const duplicateTitles = [...titleMap.entries()]
          .filter(([, routes]) => routes.length > 1)
          .map(([t, routes]) => `"${t}" (${routes.join(', ')})`);
        const lines = [
          `Audited ${pages.length} page(s). Coverage score: ${Math.round(coverage.score * 100)}%.`,
          coverage.missingDescription.length
            ? `Missing description (${coverage.missingDescription.length}): ${coverage.missingDescription.join(', ')}`
            : 'Descriptions: every page has one.',
          shortDescriptions.length ? `Short descriptions (<30 chars): ${shortDescriptions.join(', ')}` : '',
          longDescriptions.length ? `Long descriptions (>165 chars): ${longDescriptions.join(', ')}` : '',
          duplicateTitles.length ? `Duplicate titles: ${duplicateTitles.join('; ')}` : '',
          coverage.missingHeading.length
            ? `Missing section headings: ${coverage.missingHeading.join(', ')}`
            : '',
          coverage.notInNavigation.length
            ? `Orphan pages (not in _meta.json): ${coverage.notInNavigation.join(', ')}`
            : '',
          validation.brokenLinks.length
            ? `Broken links (${validation.brokenLinks.length}): ${validation.brokenLinks
                .slice(0, 15)
                .map((l) => `${l.file}:${l.line} -> ${l.target}`)
                .join('; ')}`
            : 'Links: no broken links.',
        ].filter(Boolean);
        return lines.join('\n');
      },
    }),

    tool({
      name: 'create_page',
      description:
        'Propose a new page. Give the address, a title, and the Markdown body. Nothing is written until a person applies it.',
      parameters: {
        route,
        title: z.string().min(1).describe('The page title, shown in the sidebar and the browser tab.'),
        body: z.string().min(1).describe('The Markdown body, starting with a heading.'),
        description: z.string().optional().describe('One sentence for search results and previews.'),
        version,
        after: z
          .string()
          .optional()
          .describe('The file name of the page it should follow in the sidebar, without the extension.'),
      },
      writes: true,
      run: async (input) =>
        propose(
          await createPageChange(workspace, options, {
            route: input.route,
            title: input.title,
            body: input.body,
            ...(input.description ? { description: input.description } : {}),
            ...(input.version ? { version: input.version } : {}),
            ...(input.after ? { after: input.after } : {}),
          }),
        ),
    }),

    tool({
      name: 'update_page',
      description:
        'Propose a change to an existing page. Leave the body out to keep the text and change only the title or description.',
      parameters: {
        route,
        body: z.string().optional().describe('The new Markdown body.'),
        title: z.string().optional().describe('A new title.'),
        description: z.string().optional().describe('A new one-sentence description.'),
        version,
      },
      writes: true,
      run: async (input) =>
        propose(
          await updatePageChange(workspace, options, {
            route: input.route,
            ...(input.body === undefined ? {} : { body: input.body }),
            ...(input.title ? { title: input.title } : {}),
            ...(input.description ? { description: input.description } : {}),
            ...(input.version ? { version: input.version } : {}),
          }),
        ),
    }),

    tool({
      name: 'delete_page',
      description:
        'Propose removing a page. The sidebar entry goes with it, and pages that link to it are listed.',
      parameters: { route, version },
      writes: true,
      run: async (input) =>
        propose(
          await deletePageChange(workspace, options, {
            route: input.route,
            ...(input.version ? { version: input.version } : {}),
          }),
        ),
    }),

    tool({
      name: 'move_page',
      description: 'Propose moving a page to a new address, keeping its text and its place in the sidebar.',
      parameters: {
        from: route.describe('The page as it is now.'),
        to: z.string().min(1).describe('The new address.'),
        version,
      },
      writes: true,
      run: async (input) =>
        propose(
          await movePageChange(workspace, options, {
            from: input.from,
            to: input.to,
            ...(input.version ? { version: input.version } : {}),
          }),
        ),
    }),

    tool({
      name: 'propose_changes',
      description:
        'Propose several files at once as one change, such as a new page plus the sidebar entry that points at it. Use this when the edits only make sense together.',
      parameters: {
        title: z.string().min(1).describe('One line a person reads in a list.'),
        summary: z.string().optional().describe('Why the change was made.'),
        operations: z
          .array(
            z.discriminatedUnion('kind', [
              z.object({
                kind: z.literal('create'),
                path: z.string().describe('The file, such as docs/guide/install.mdx.'),
                content: z.string(),
              }),
              z.object({
                kind: z.literal('update'),
                path: z.string(),
                content: z.string(),
              }),
              z.object({ kind: z.literal('delete'), path: z.string() }),
              z.object({ kind: z.literal('move'), from: z.string(), to: z.string() }),
            ]),
          )
          .min(1)
          .describe('The files to write, in order.'),
        notes: z.array(z.string()).optional().describe('Anything a reviewer should know.'),
      },
      writes: true,
      run: async (input) =>
        propose({
          id: `change_${Date.now().toString(36)}`,
          title: input.title,
          summary: input.summary ?? '',
          operations: input.operations,
          notes: input.notes ?? [],
          createdAt: Date.now(),
        }),
    }),

    tool({
      name: 'validate_docs',
      description: 'Check the documentation for mistakes, including links that lead nowhere.',
      parameters: {},
      run: async () => {
        const report = await validateWorkspace(workspace.root);
        const lines = [
          `${report.pages} pages, ${report.errors.length} error(s), ${report.warnings.length} warning(s), ${report.brokenLinks.length} broken link(s).`,
        ];
        for (const problem of report.errors.slice(0, 20))
          lines.push(`error: ${problem.file}: ${problem.message}`);
        for (const link of report.brokenLinks.slice(0, 20)) {
          lines.push(`broken: ${link.file}:${link.line} -> ${link.target}`);
        }
        return lines.join('\n');
      },
    }),

    tool({
      name: 'find_broken_links',
      description: 'Only the links that lead nowhere, which is what a move or a delete breaks.',
      parameters: {},
      run: async () => {
        const report = await validateWorkspace(workspace.root);
        if (report.brokenLinks.length === 0) return 'Every link leads somewhere.';
        return report.brokenLinks
          .map((link) => `${link.file}:${link.line} -> ${link.target} (${link.kind})`)
          .join('\n');
      },
    }),

    tool({
      name: 'coverage_report',
      description: 'What the documentation is missing: descriptions, headings, sidebar entries, length.',
      parameters: {},
      run: async () => {
        const report = await coverageReport(workspace.root);
        const list = (label: string, routes: string[]) =>
          routes.length ? `${label} (${routes.length}): ${routes.join(', ')}` : '';
        return [
          `${Math.round(report.score * 100)}% of ${report.pages} pages are complete.`,
          list('No description', report.missingDescription),
          list('No section headings', report.missingHeading),
          list('Not in the sidebar', report.notInNavigation),
          list('Too short to help', report.stubs),
          list('No source file named', report.withoutSources),
        ]
          .filter(Boolean)
          .join('\n');
      },
    }),

    tool({
      name: 'stale_pages',
      description:
        'Which pages mention the code files that changed, so a code change can be followed by a documentation change.',
      parameters: {
        files: z
          .array(z.string())
          .min(1)
          .describe('The files that changed, relative to the repository root.'),
      },
      run: async ({ files }) => {
        const stale = await stalePages(workspace.root, files);
        if (stale.length === 0) return 'No page mentions those files.';
        return stale
          .map((page) => `${page.route} (${page.file}) mentions ${page.changed.join(', ')}`)
          .join('\n');
      },
    }),
  ];
}
