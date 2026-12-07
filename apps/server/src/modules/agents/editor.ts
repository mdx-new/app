/**
 * Editing a page by hand in the dashboard.
 *
 * A person's edit takes exactly the same road as an agent's: it is read from the project's
 * repository, saved as a proposed change with a diff, and reaches the repository only as a
 * pull request. The dashboard never writes to the branch that is published.
 */
import type { PagePreview, PageSource } from '@mdxnew/api-contract';
import { type AuthoringOptions, changeSet, fileWorkspace, findPage } from '@mdxnew/authoring';
import { type FileRecord, loadProject, previewCss, previewPage } from '@mdxnew/engine';
import { conflict, invalid, notFound } from '../../platform/http/errors.ts';
import type { AgentChanges } from './changes.ts';
import type { Checkout, Checkouts } from './checkouts.ts';

export interface EditInput {
  path: string;
  content: string;
  title: string;
  summary: string;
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

    async preview(projectId: string, input: { path: string; content: string }): Promise<PagePreview> {
      const checkout = await currentCheckout(projectId);
      const stylesheet = `/api/v1/projects/${projectId}/preview.css`;
      if (parsedFiles.size > 5000) parsedFiles.clear();
      const { document, diagnostics } = await previewPage(
        loadProject(checkout.root),
        { ...input, stylesheet },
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

    async stylesheet(projectId: string): Promise<string> {
      const checkout = await currentCheckout(projectId);
      return previewCss(loadProject(checkout.root).theme, '/_studio/theme-fonts');
    },

    /** Saves an edit as a proposal for someone to review. */
    async propose(projectId: string, input: EditInput, actor: string) {
      const checkout = await currentCheckout(projectId);
      const workspace = fileWorkspace(checkout.root, checkout.contentDir);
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
  };
}

export type Editor = ReturnType<typeof createEditor>;
