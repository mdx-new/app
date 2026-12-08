/**
 * The tools the built-in documentation agent uses.
 *
 * They are the same verbs the MCP server offers, built on the same authoring package, so an
 * agent working inside the dashboard and an agent working through Claude Code cannot drift
 * apart. Every tool that changes something returns a proposal instead of writing: the run
 * collects proposals, and a person applies them. That is what makes a multi-file edit safe
 * to let a model attempt.
 */

import { type AgentTool, tool } from '@mdxnew/agent-core';
import {
  type AuthoringOptions,
  addedText,
  audienceFolders,
  type ChangeSet,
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
  const found: { route: string; version: string; path: string; title: string }[] = [];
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
    });
  }
  return found.sort((a, b) => a.route.localeCompare(b.route));
}

export function documentationTools(deps: ToolDependencies): AgentTool[] {
  const { workspace, options, accessDefault, changes, projectId, actor, ledger, proposed } = deps;

  /**
   * The access labels in force for a page: the project default, each folder's `_meta.json`
   * from the content root down, then the page's own front matter.
   *
   * The same rule the build uses, so the guard judges a page the way a reader would. Front
   * matter alone would call a page public when its folder, or the whole project, is not.
   */
  const audiencesFor = async (path: string, text: string): Promise<string[]> => {
    const located = locatePage(path, options);
    const version = located?.version ?? options.defaultVersion;
    const folderAudiences: Record<string, string[] | undefined> = {};
    for (const folder of audienceFolders(path, options.contentDir))
      folderAudiences[folder] = (await readMeta(workspace, folder, version, options)).audience;
    return effectiveAudiences(path, options.contentDir, {
      defaultAudiences: accessDefault,
      folderAudiences,
      pageAudiences: pageAudiences(text),
    });
  };

  /**
   * Notes for text a change copies out of a page with access labels into a more public one.
   *
   * The target's own audience decides whether it is more public: a page with no audience is
   * public, and a page that keeps every label of the source is not more public at all.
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
    for (const { path } of added) {
      if (targetAudiences.has(path)) continue;
      let text: string | null = null;
      try {
        text = await workspace.read(path);
      } catch {
        // A path the workspace refuses is reported, with a reason, when the change is checked.
      }
      // The new side of a move is not on disk yet, so its own text stands in for the file.
      const moved = movedTo.get(path);
      if (text === null && moved !== undefined) text = before[moved] ?? null;
      targetAudiences.set(path, await audiencesFor(path, text ?? ''));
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
          // Only the lines the agent was shown are recorded, not the whole page.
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
