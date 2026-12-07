/**
 * Turning a change set into a pull request.
 *
 * A pull request is the review a team already has, so an agent's work should arrive there
 * rather than as a direct push. This module builds the branch name, the commit message and
 * the description, and then asks a small port to do the four things GitHub needs. The port
 * is an interface, not an import, so this package stays free of HTTP and of any particular
 * host: the server passes its GitHub App, a test passes a fake.
 *
 * Nothing here decides whether the change is allowed. That is the caller's job, because
 * only the caller knows about people, tokens and approvals.
 */
import type { ChangeSet } from './changeset.ts';
import type { Workspace } from './workspace.ts';

/** One file in the commit: `content` null removes the file. */
export interface PullRequestFile {
  path: string;
  content: string | null;
}

/** The four calls a pull request needs. `packages/git` implements this. */
export interface PullRequestPort {
  /** The commit a branch points at, or null when the branch does not exist. */
  branchHead(branch: string): Promise<string | null>;
  createBranch(branch: string, from: string): Promise<void>;
  commitFiles(input: {
    branch: string;
    message: string;
    files: PullRequestFile[];
  }): Promise<{ commit: string }>;
  openPullRequest(input: {
    title: string;
    body: string;
    head: string;
    base: string;
  }): Promise<{ number: number; url: string }>;
}

export interface PullRequestOptions {
  /** The branch the pull request should merge into, usually the repository default. */
  base: string;
  /**
   * The folder the documentation sits in, relative to the repository root.
   *
   * Change-set paths are relative to the folder holding `docs.config.json`, which is not
   * always the repository root: a site in `site/` has pages at `docs/guide.md` but the
   * commit has to write `site/docs/guide.md`. Left out, the two are the same.
   */
  prefix?: string;
  /** The branch to write to. Generated from the change set when not given. */
  branch?: string;
  /** Overrides the change set's title. */
  title?: string;
  /** Extra text for the description, such as who asked for the change. */
  footer?: string;
}

export interface PullRequestPlan {
  branch: string;
  base: string;
  title: string;
  body: string;
  files: PullRequestFile[];
}

export interface OpenedPullRequest {
  number: number;
  url: string;
  branch: string;
  commit: string;
  files: number;
}

/** A branch name that says what the change is about and stays unique. */
export function branchName(set: ChangeSet): string {
  const slug = set.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  const suffix = set.id
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(-6)
    .toLowerCase();
  return `docs/${slug || 'change'}-${suffix}`;
}

/** The files the commit will contain, read from the folder as it is now. */
async function filesOf(workspace: Workspace, set: ChangeSet): Promise<PullRequestFile[]> {
  const files: PullRequestFile[] = [];
  for (const operation of set.operations) {
    if (operation.kind === 'create' || operation.kind === 'update') {
      files.push({ path: operation.path, content: operation.content });
    } else if (operation.kind === 'delete') {
      files.push({ path: operation.path, content: null });
    } else {
      // A move is a removal and a new file with the same text, because that is what a
      // commit can express. Git still shows it as a rename when the text is unchanged.
      const content = await workspace.read(operation.from);
      if (content === null) {
        throw new Error(`"${operation.from}" does not exist, so it cannot be moved.`);
      }
      files.push({ path: operation.from, content: null });
      files.push({ path: operation.to, content });
    }
  }
  return files;
}

/** The description a reviewer reads: what changed, why, and what to check. */
function bodyOf(set: ChangeSet, files: PullRequestFile[], footer?: string): string {
  const lines = [set.summary || set.title, ''];
  lines.push('## Files', '');
  for (const file of files) {
    const mark = file.content === null ? 'removed' : 'written';
    lines.push(`- \`${file.path}\` (${mark})`);
  }
  if (set.notes.length > 0) {
    lines.push('', '## Notes', '');
    for (const note of set.notes) lines.push(`- ${note}`);
  }
  lines.push(
    '',
    '## Reviewing',
    '',
    'This change was proposed by an agent and has not been applied anywhere else.',
    'Check the wording and the links, then merge or close.',
  );
  if (footer) lines.push('', footer);
  return lines.join('\n');
}

/** Everything the pull request will contain, without touching GitHub. */
export async function planPullRequest(
  workspace: Workspace,
  set: ChangeSet,
  options: PullRequestOptions,
): Promise<PullRequestPlan> {
  if (!options.base.trim()) throw new Error('A pull request needs a base branch.');
  const prefix = options.prefix?.replace(/^\/+|\/+$/g, '') ?? '';
  const files = (await filesOf(workspace, set)).map((file) =>
    prefix ? { ...file, path: `${prefix}/${file.path}` } : file,
  );
  if (files.length === 0) throw new Error('This change set has no files to commit.');
  const title = options.title?.trim() || set.title;
  return {
    branch: options.branch?.trim() || branchName(set),
    base: options.base.trim(),
    title,
    body: bodyOf(set, files, options.footer),
    files,
  };
}

/**
 * Opens the pull request and answers with where it is.
 *
 * The branch is created only when it does not exist, so running the same change twice adds
 * a commit to the same pull request instead of failing.
 */
export async function openChangePullRequest(
  port: PullRequestPort,
  workspace: Workspace,
  set: ChangeSet,
  options: PullRequestOptions,
): Promise<OpenedPullRequest> {
  const plan = await planPullRequest(workspace, set, options);
  if ((await port.branchHead(plan.branch)) === null) {
    await port.createBranch(plan.branch, plan.base);
  }
  const { commit } = await port.commitFiles({
    branch: plan.branch,
    message: plan.title,
    files: plan.files,
  });
  const pull = await port.openPullRequest({
    title: plan.title,
    body: plan.body,
    head: plan.branch,
    base: plan.base,
  });
  return {
    number: pull.number,
    url: pull.url,
    branch: plan.branch,
    commit,
    files: plan.files.length,
  };
}
