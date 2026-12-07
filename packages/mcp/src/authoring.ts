/**
 * The authoring MCP server: the five reading tools, plus the tools that change docs.
 *
 * An agent never writes a file. Every editing tool turns its arguments into a change set,
 * checks it against the folder, and stores it as a proposal. A person then reads the diff
 * and applies it. That is why the tools are safe to give to a model: the worst it can do is
 * propose something a person will reject.
 *
 * The same factory serves `docs mcp --write` (a folder) and the server's agent endpoint (a
 * checkout, with proposals in the database).
 */

import {
  type AuthoringOptions,
  type ChangeOperation,
  type ChangeSet,
  type ChangeStore,
  changePreview,
  changeSet,
  coverageReport,
  createPageChange,
  deletePageChange,
  describeChange,
  findPage,
  movePageChange,
  setNavigationChange,
  stalePages,
  updatePageChange,
  validateWorkspace,
  type Workspace,
} from '@mdxnew/authoring';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { registerReadTools } from './server.ts';
import type { DocsSource } from './source.ts';

export interface AuthoringServerOptions {
  source: DocsSource;
  workspace: Workspace;
  /** Where pages live and which version is the default. */
  options: AuthoringOptions;
  store: ChangeStore;
  /** False when the caller may only read; the editing tools are then not registered. */
  canWrite?: boolean;
  /** True when a proposal may be applied without a person (the caller opted in). */
  canApply?: boolean;
  name?: string;
  version?: string;
}

const versionField = z
  .string()
  .optional()
  .describe('A version id from list_versions. Leave empty for the default version.');

const operationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('create'),
    path: z.string().describe('Path inside the documentation folder, such as docs/guide/new.mdx.'),
    content: z.string().describe('The whole file, including its front matter.'),
  }),
  z.object({
    kind: z.literal('update'),
    path: z.string(),
    content: z.string().describe('The whole file after the change.'),
  }),
  z.object({ kind: z.literal('delete'), path: z.string() }),
  z.object({ kind: z.literal('move'), from: z.string(), to: z.string() }),
]);

/** A tool answer: text for the agent, and an error flag when it asked for something impossible. */
function text(value: string, isError = false) {
  return { content: [{ type: 'text' as const, text: value }], ...(isError ? { isError: true } : {}) };
}

/** Runs a tool body, turning a refusal into an answer the agent can learn from. */
async function guard(run: () => Promise<string>) {
  try {
    return text(await run());
  } catch (error) {
    return text(`${(error as Error).message}`, true);
  }
}

function describeSet(set: ChangeSet, status: string, applied: boolean): string {
  const files = set.operations.map((operation) =>
    operation.kind === 'move' ? `${operation.from} -> ${operation.to}` : operation.path,
  );
  return [
    `${applied ? 'Applied' : 'Proposed'} ${set.id} (${status})`,
    set.title,
    ...(set.summary ? ['', set.summary] : []),
    '',
    ...files.map((file) => `  ${file}`),
    ...(set.notes.length ? ['', ...set.notes.map((note) => `Note: ${note}`)] : []),
    applied ? '' : `\nNothing has been written. A person must approve this change; its id is ${set.id}.`,
  ].join('\n');
}

export function createAuthoringServer(options: AuthoringServerOptions): McpServer {
  const { source, workspace, store } = options;
  const authoring = options.options;
  const canWrite = options.canWrite ?? true;
  const canApply = options.canApply ?? false;

  const server = new McpServer(
    { name: options.name ?? `${source.name} (authoring)`, version: options.version ?? '1.0.0' },
    { capabilities: { tools: {} } },
  );

  registerReadTools(server, source);

  /** Stores a proposal and answers with what it would do. */
  const propose = async (set: ChangeSet) => {
    // The diff is taken before the store sees the set: with auto-apply the files are
    // written at once, and a preview afterwards would compare against the new state.
    const preview = await changePreview(workspace, set);
    const stored = await store.save(set);
    return `${describeSet(set, stored.status, stored.status === 'applied')}\n\n${preview}`;
  };

  if (canWrite) {
    server.registerTool(
      'create_page',
      {
        title: 'Create a page',
        description: `Add a page to ${source.name}. Give the address a reader will see, a title and the Markdown. The change is proposed, not written: a person approves it.`,
        inputSchema: {
          route: z.string().min(1).describe('The address, such as /guide/upgrade.'),
          title: z.string().min(1).describe('The page title, shown in the sidebar and the browser tab.'),
          description: z.string().optional().describe('One line for search results and link previews.'),
          body: z.string().min(1).describe('The page as Markdown. Start with a heading.'),
          version: versionField,
          after: z
            .string()
            .optional()
            .describe('Put the page after this page or folder name in the sidebar order.'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async ({ route, title, description, body, version, after }) =>
        guard(async () =>
          propose(
            await createPageChange(workspace, authoring, {
              route,
              title,
              ...(description ? { description } : {}),
              body,
              ...(version ? { version } : {}),
              ...(after ? { after } : {}),
            }),
          ),
        ),
    );

    server.registerTool(
      'update_page',
      {
        title: 'Change a page',
        description: `Change the text or the settings of a page of ${source.name}. Only what you pass is changed; everything else is kept. The change is proposed, not written.`,
        inputSchema: {
          route: z.string().min(1).describe('The address of the page, such as /guide/install.'),
          body: z.string().optional().describe('The new Markdown. Leave empty to keep the text.'),
          title: z.string().optional(),
          description: z.string().optional(),
          version: versionField,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async ({ route, body, title, description, version }) =>
        guard(async () =>
          propose(
            await updatePageChange(workspace, authoring, {
              route,
              ...(body === undefined ? {} : { body }),
              ...(title === undefined ? {} : { title }),
              ...(description === undefined ? {} : { description }),
              ...(version ? { version } : {}),
            }),
          ),
        ),
    );

    server.registerTool(
      'delete_page',
      {
        title: 'Delete a page',
        description: `Remove a page of ${source.name} and take it out of the sidebar order. The change is proposed, not written.`,
        inputSchema: {
          route: z.string().min(1).describe('The address of the page to remove.'),
          version: versionField,
        },
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      },
      async ({ route, version }) =>
        guard(async () =>
          propose(
            await deletePageChange(workspace, authoring, {
              route,
              ...(version ? { version } : {}),
            }),
          ),
        ),
    );

    server.registerTool(
      'move_page',
      {
        title: 'Move a page',
        description: `Move a page of ${source.name} to a new address and keep the sidebar order. The change is proposed, not written.`,
        inputSchema: {
          from: z.string().min(1).describe('The address the page has now.'),
          to: z.string().min(1).describe('The address it should have.'),
          version: versionField,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async ({ from, to, version }) =>
        guard(async () =>
          propose(
            await movePageChange(workspace, authoring, {
              from,
              to,
              ...(version ? { version } : {}),
            }),
          ),
        ),
    );

    server.registerTool(
      'set_navigation',
      {
        title: 'Set the sidebar order',
        description: `Set the order of the pages and folders in one folder of ${source.name}. Names are file names without the extension. The change is proposed, not written.`,
        inputSchema: {
          folder: z
            .string()
            .optional()
            .describe('The folder inside the documentation, such as guide. Leave empty for the top level.'),
          order: z.array(z.string()).describe('Names in the order they should appear.'),
          version: versionField,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async ({ folder, order, version }) =>
        guard(async () =>
          propose(
            await setNavigationChange(workspace, authoring, {
              ...(folder ? { folder } : {}),
              order,
              ...(version ? { version } : {}),
            }),
          ),
        ),
    );

    server.registerTool(
      'propose_changes',
      {
        title: 'Propose several files at once',
        description: `Propose one change that touches several files of ${source.name}, such as a new page plus the sidebar entry that points at it. Nothing is written until a person approves it.`,
        inputSchema: {
          title: z.string().min(1).describe('One line a person reads in a list.'),
          summary: z.string().optional().describe('Why the change is needed.'),
          operations: z
            .array(operationSchema)
            .min(1)
            .describe('The files to create, change, delete or move.'),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async ({ title, summary, operations }) =>
        guard(async () =>
          propose(
            changeSet({
              title,
              ...(summary ? { summary } : {}),
              operations: operations as ChangeOperation[],
            }),
          ),
        ),
    );
  }

  server.registerTool(
    'validate_docs',
    {
      title: 'Check the documentation',
      description: `Check every page of ${source.name} the way the build does: front matter, links, anchors, components and settings. Use it after proposing a change.`,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      guard(async () => {
        const report = await validateWorkspace(workspace.root);
        const lines = [
          `Checked ${report.pages} page(s): ${report.errors.length} error(s), ${report.warnings.length} warning(s).`,
        ];
        for (const diagnostic of [...report.errors, ...report.warnings]) {
          const where = diagnostic.line ? `${diagnostic.file}:${diagnostic.line}` : diagnostic.file;
          lines.push(`${diagnostic.severity} ${where} ${diagnostic.code} ${diagnostic.message}`);
          if (diagnostic.hint) lines.push(`  hint: ${diagnostic.hint}`);
        }
        return lines.join('\n');
      }),
  );

  server.registerTool(
    'find_broken_links',
    {
      title: 'Find broken links',
      description: `List every link in ${source.name} that leads to a page, section or file that does not exist.`,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      guard(async () => {
        const report = await validateWorkspace(workspace.root);
        if (report.brokenLinks.length === 0) return 'No broken links.';
        return [
          `${report.brokenLinks.length} broken link(s):`,
          ...report.brokenLinks.map(
            (link) =>
              `- ${link.route} (${link.file}${link.line ? `:${link.line}` : ''}) ${link.kind} ${link.target}: ${link.message}`,
          ),
        ].join('\n');
      }),
  );

  server.registerTool(
    'coverage_report',
    {
      title: 'Documentation coverage',
      description: `How complete ${source.name} is: pages with no description, no section heading, no place in the sidebar, or too little text to help anyone.`,
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      guard(async () => {
        const report = await coverageReport(workspace.root);
        const list = (label: string, routes: string[]) =>
          routes.length ? [`${label} (${routes.length}): ${routes.join(', ')}`] : [];
        return [
          `Coverage ${(report.score * 100).toFixed(0)}% of ${report.pages} page(s).`,
          ...list('Missing a description', report.missingDescription),
          ...list('Missing a heading', report.missingHeading),
          ...list('Not in the sidebar', report.notInNavigation),
          ...list('Too short to help', report.stubs),
          ...list('Does not say which code it describes', report.withoutSources),
        ].join('\n');
      }),
  );

  server.registerTool(
    'stale_pages',
    {
      title: 'Pages a code change made stale',
      description: `Which pages of ${source.name} describe code that changed. Pages list the files they describe in their front matter under "sources".`,
      inputSchema: {
        changedFiles: z
          .array(z.string())
          .min(1)
          .describe('Paths of the files that changed, from the repository root.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ changedFiles }) =>
      guard(async () => {
        const stale = await stalePages(workspace.root, changedFiles);
        if (stale.length === 0) return 'No page describes the files that changed.';
        return [
          `${stale.length} page(s) describe code that changed:`,
          ...stale.map((page) => `- ${page.route} (${page.file}) <- ${page.changed.join(', ')}`),
        ].join('\n');
      }),
  );

  server.registerTool(
    'list_changes',
    {
      title: 'List proposed changes',
      description:
        'Every change an agent has proposed for this documentation, newest first, with its status.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      guard(async () => {
        const all = await store.list();
        if (all.length === 0) return 'No changes have been proposed.';
        return all.map(describeChange).join('\n');
      }),
  );

  server.registerTool(
    'read_change',
    {
      title: 'Read a proposed change',
      description: 'The diff of one proposed change, so a person can decide whether to apply it.',
      inputSchema: { id: z.string().min(1).describe('The change id from list_changes.') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) =>
      guard(async () => {
        const stored = await store.get(id);
        if (!stored) throw new Error(`There is no change called ${id}.`);
        const head = describeSet(stored.set, stored.status, stored.status === 'applied');
        // A proposal that was already applied cannot be previewed against the folder: the
        // files it creates are there now. The list of files is still worth showing.
        if (stored.status !== 'proposed') return head;
        return `${head}\n\n${await changePreview(workspace, stored.set)}`;
      }),
  );

  if (canApply) {
    server.registerTool(
      'apply_change',
      {
        title: 'Apply a proposed change',
        description:
          'Write an approved change to the documentation folder. Only use this when a person has said to apply it.',
        inputSchema: { id: z.string().min(1).describe('The change id from list_changes.') },
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      },
      async ({ id }) =>
        guard(async () => {
          const stored = await store.apply(id);
          return describeSet(stored.set, stored.status, true);
        }),
    );
  }

  return server;
}

/** The page a route points at, for a tool that needs to know whether it exists. */
export async function pageExists(
  workspace: Workspace,
  options: AuthoringOptions,
  route: string,
): Promise<boolean> {
  return (await findPage(workspace, options, route)) !== null;
}
