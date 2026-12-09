/**
 * Changes agents proposed, kept in the database until a person decides.
 *
 * The row holds the operations, not the files. That matters: a proposal made on Monday is
 * checked against the folder as it is on Tuesday, so a change that no longer applies is
 * refused with a reason instead of overwriting someone else's work. The diff a reviewer
 * reads is worked out when the change is read, from the folder as it is now.
 *
 * Accepting a change does not write to a folder. The repository is the source of truth on
 * the server, so accepting means a commit on a docs branch and a pull request; the row only
 * remembers the decision and where the pull request is.
 */
import type { AgentChange, ChangeComment, ChangeFile } from '@mdxnew/api-contract';
import {
  type ChangeOperation,
  type ChangeSet,
  ChangeSetError,
  type ChangeStatus,
  checkChanges,
  previewChanges,
  scanSecrets,
  type Workspace,
} from '@mdxnew/authoring';
import type { Db } from '../../platform/db/index.ts';
import { conflict, forbidden, invalid, notFound } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';
import type { Audit } from './audit.ts';

export interface ChangeDependencies {
  db: Db;
  audit: Audit;
  /** The folder a project's files are in, or null when it has no repository. */
  workspaceFor(projectId: string): Promise<Workspace | null>;
}

type Row = {
  id: string;
  project_id: string;
  title: string;
  summary: string;
  operations: string;
  notes: string;
  status: ChangeStatus;
  actor: string;
  created_at: number;
  decided_at: number | null;
  decided_by: string | null;
  applied_at: number | null;
  pull_request_url: string | null;
  pull_request_number: number | null;
};

type CommentRow = {
  id: string;
  project_id: string;
  change_id: string;
  author: string;
  body: string;
  created_at: number;
};

/** The longest comment kept. A thread is a conversation, not a document. */
const COMMENT_MAX = 2_000;

function toComment(row: CommentRow): ChangeComment {
  return { id: row.id, author: row.author, body: row.body, createdAt: row.created_at };
}

/** A stored row as the change set the authoring package works with. */
function toSet(row: Row): ChangeSet {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    operations: JSON.parse(row.operations) as ChangeOperation[],
    notes: JSON.parse(row.notes) as string[],
    createdAt: row.created_at,
  };
}

/**
 * An operation as stored, with the text of the file it was written against.
 *
 * The text is kept beside the operation in the same JSON rather than in a column of its
 * own, so an older proposal (which has none) still reads and a newer one can be checked.
 */
type StoredOperation = ChangeOperation & { before?: string };

/** The file an operation reads or changes. */
const fileOf = (operation: ChangeOperation) => (operation.kind === 'move' ? operation.from : operation.path);

/**
 * The operations with the text each one was written against.
 *
 * A proposal is stored as operations, not files. Without this, an update made on Monday
 * would silently replace a newer edit merged on Tuesday: the file still exists, so the
 * change check passes, and the old text is committed over the new.
 */
async function withBase(space: Workspace, operations: ChangeOperation[]): Promise<StoredOperation[]> {
  const recorded: StoredOperation[] = [];
  for (const operation of operations) {
    if (operation.kind === 'create') {
      recorded.push(operation);
      continue;
    }
    const before = await space.read(fileOf(operation));
    recorded.push(before === null ? operation : { ...operation, before });
  }
  return recorded;
}

/** A secret found in the text a change would add, with the file it is in. */
interface AddedSecret {
  path: string;
  kind: string;
  line: number;
  excerpt: string;
}

/**
 * Scans the text a change would add: a created file's content, or the new text of an
 * update. A move or a delete adds nothing, so neither is scanned.
 *
 * This warns rather than refuses. An agent may have a real reason to write an example key
 * in a page about configuration, and a person is the one who decides; a proposal that is
 * silently dropped teaches nobody anything.
 */
function secretsIn(set: ChangeSet): AddedSecret[] {
  const found: AddedSecret[] = [];
  for (const operation of set.operations) {
    if (operation.kind !== 'create' && operation.kind !== 'update') continue;
    for (const finding of scanSecrets(operation.content)) {
      found.push({ path: operation.path, ...finding });
    }
  }
  return found;
}

export function createAgentChanges(deps: ChangeDependencies) {
  const { db, audit } = deps;
  const select = () => db.selectFrom('agent_change').selectAll();

  async function row(projectId: string, id: string): Promise<Row> {
    const found = await select().where('project_id', '=', projectId).where('id', '=', id).executeTakeFirst();
    if (!found) throw notFound('That change');
    return found as Row;
  }

  async function workspace(projectId: string): Promise<Workspace> {
    const found = await deps.workspaceFor(projectId);
    if (!found) {
      throw conflict('This project has no repository connected, so there is nothing to edit.');
    }
    return found;
  }

  /** The diff, worked out against the folder as it is now. */
  async function filesOf(
    projectId: string,
    set: ChangeSet,
  ): Promise<{ files: ChangeFile[]; additions: number; deletions: number }> {
    const space = await deps.workspaceFor(projectId);
    if (!space) return { files: [], additions: 0, deletions: 0 };
    try {
      const preview = await previewChanges(space, set);
      return {
        files: preview.files.map((file) => ({
          path: file.path,
          operation: file.operation,
          additions: file.diff.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++'))
            .length,
          deletions: file.diff.split('\n').filter((line) => line.startsWith('-') && !line.startsWith('---'))
            .length,
          diff: file.diff,
        })),
        additions: preview.additions,
        deletions: preview.deletions,
      };
    } catch {
      // A proposal that no longer applies still has to be readable, so the files are listed
      // without a diff rather than the whole list failing.
      return {
        files: set.operations.map((operation) => ({
          path: operation.kind === 'move' ? operation.to : operation.path,
          operation: operation.kind,
          additions: 0,
          deletions: 0,
          diff: '',
        })),
        additions: 0,
        deletions: 0,
      };
    }
  }

  async function present(projectId: string, found: Row): Promise<AgentChange> {
    const set = toSet(found);
    const { files, additions, deletions } = await filesOf(projectId, set);
    return {
      id: found.id,
      title: found.title,
      summary: found.summary,
      status: found.status,
      actor: found.actor,
      notes: set.notes,
      files,
      additions,
      deletions,
      createdAt: found.created_at,
      decidedAt: found.decided_at,
      decidedBy: found.decided_by,
      appliedAt: found.applied_at,
      pullRequestUrl: found.pull_request_url,
      pullRequestNumber: found.pull_request_number,
    };
  }

  return {
    /** Stores a proposal. Nothing is written to the folder. */
    async propose(projectId: string, set: ChangeSet, actor: string): Promise<AgentChange> {
      const space = await workspace(projectId);
      // Checked now so an agent learns immediately that its change cannot work. Every path
      // goes through the workspace, which refuses anything outside the content folder.
      await checkChanges(space, set);
      const operations = await withBase(space, set.operations);
      // A possible secret is a note for the reviewer, not a refusal: the excerpt is already
      // redacted, so the value never reaches the database or the audit log.
      const secrets = secretsIn(set);
      const notes = [
        ...set.notes,
        ...secrets.map(
          (found) => `Possible secret (${found.kind}) in ${found.path}, line ${found.line}: ${found.excerpt}`,
        ),
      ];
      const id = newId();
      const now = Date.now();
      await db
        .insertInto('agent_change')
        .values({
          id,
          project_id: projectId,
          title: set.title,
          summary: set.summary,
          operations: JSON.stringify(operations),
          notes: JSON.stringify(notes),
          status: 'proposed',
          actor,
          created_at: now,
          decided_at: null,
          decided_by: null,
          applied_at: null,
          pull_request_url: null,
          pull_request_number: null,
        })
        .execute();
      await audit.record(projectId, {
        actor,
        action: 'change.proposed',
        subject: id,
        detail: {
          title: set.title,
          files: set.operations.length,
          ...(secrets.length > 0 ? { secrets } : {}),
        },
      });
      return present(projectId, await row(projectId, id));
    },

    async list(projectId: string, options: { status?: ChangeStatus } = {}): Promise<AgentChange[]> {
      let query = select().where('project_id', '=', projectId);
      if (options.status) query = query.where('status', '=', options.status);
      const rows = (await query.orderBy('created_at', 'desc').limit(100).execute()) as Row[];
      return Promise.all(rows.map((found) => present(projectId, found)));
    },

    async get(projectId: string, id: string): Promise<AgentChange> {
      return present(projectId, await row(projectId, id));
    },

    /**
     * The conversation on one change, oldest first so it reads in the order it happened.
     *
     * A change of another project is not found, by the same rule as reading it.
     */
    async comments(projectId: string, changeId: string): Promise<ChangeComment[]> {
      await row(projectId, changeId);
      const rows = (await db
        .selectFrom('agent_change_comment')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('change_id', '=', changeId)
        .orderBy('created_at')
        .orderBy('id')
        .execute()) as CommentRow[];
      return rows.map(toComment);
    },

    /**
     * Adds a comment. Anyone who may read the change may write one: a proposal is
     * better decided together, and a comment changes nothing on its own.
     */
    async addComment(
      projectId: string,
      changeId: string,
      author: string,
      body: string,
    ): Promise<ChangeComment> {
      await row(projectId, changeId);
      const text = body.trim();
      if (!text) throw invalid('Write something first.', { field: 'body' });
      if (text.length > COMMENT_MAX) throw invalid('That comment is too long.', { field: 'body' });
      const now = Date.now();
      const id = newId(now);
      await db
        .insertInto('agent_change_comment')
        .values({
          id,
          project_id: projectId,
          change_id: changeId,
          author,
          body: text,
          created_at: now,
        })
        .execute();
      return { id, author, body: text, createdAt: now };
    },

    /**
     * Deletes a comment. Its author may always; a reviewer may delete anyone's, because a
     * thread on a decision is part of the decision. Anyone else is refused.
     */
    async removeComment(
      projectId: string,
      changeId: string,
      commentId: string,
      actor: { userId: string; reviewer: boolean },
    ): Promise<void> {
      await row(projectId, changeId);
      const found = (await db
        .selectFrom('agent_change_comment')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('change_id', '=', changeId)
        .where('id', '=', commentId)
        .executeTakeFirst()) as CommentRow | undefined;
      if (!found) throw notFound('That comment');
      if (found.author !== actor.userId && !actor.reviewer)
        throw forbidden('Only the author or a reviewer may delete a comment.');
      await db
        .deleteFrom('agent_change_comment')
        .where('project_id', '=', projectId)
        .where('change_id', '=', changeId)
        .where('id', '=', commentId)
        .execute();
    },

    /** The change set, for the code that writes it or turns it into a pull request. */
    async set(projectId: string, id: string): Promise<ChangeSet> {
      return toSet(await row(projectId, id));
    },

    /**
     * Refuses a proposal whose files no longer say what they said when it was made.
     *
     * The change check covers a file that appeared or vanished. This covers the case it
     * cannot see: an edit to the same file that was merged in the meantime. A proposal
     * stored before this check existed has no recorded text, so it is let through.
     */
    async stillApplies(set: ChangeSet, space: Workspace): Promise<void> {
      for (const operation of set.operations as StoredOperation[]) {
        if (operation.before === undefined) continue;
        const file = fileOf(operation);
        if ((await space.read(file)) !== operation.before) {
          throw new ChangeSetError(`"${file}" changed since this change was proposed.`);
        }
      }
    },

    /**
     * Records that a person accepted a change, and where its pull request is.
     *
     * Nothing is written to a folder here. On the server the repository is the source of
     * truth, and the only way a change reaches it is a commit on a docs branch, which the
     * caller has already made. Writing to the server's checkout instead would look like it
     * worked and then disappear the next time the checkout is refreshed.
     */
    async markApplied(
      projectId: string,
      id: string,
      actor: string,
      pull: { url: string; number: number },
    ): Promise<AgentChange> {
      const found = await row(projectId, id);
      if (found.status !== 'proposed') throw conflict(`That change was already ${found.status}.`);
      const now = Date.now();
      await db
        .updateTable('agent_change')
        .set({
          status: 'applied',
          decided_at: now,
          decided_by: actor,
          applied_at: now,
          pull_request_url: pull.url,
          pull_request_number: pull.number,
        })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      await audit.record(projectId, {
        actor,
        action: 'change.applied',
        subject: id,
        detail: { title: found.title, pullRequest: pull.url },
      });
      return present(projectId, await row(projectId, id));
    },

    async reject(projectId: string, id: string, actor: string): Promise<AgentChange> {
      const found = await row(projectId, id);
      if (found.status !== 'proposed') throw conflict(`That change was already ${found.status}.`);
      await db
        .updateTable('agent_change')
        .set({ status: 'rejected', decided_at: Date.now(), decided_by: actor })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      await audit.record(projectId, {
        actor,
        action: 'change.rejected',
        subject: id,
        detail: { title: found.title },
      });
      return present(projectId, await row(projectId, id));
    },

    /** Remembers where the pull request is, so the dashboard can link to it. */
    async attachPullRequest(
      projectId: string,
      id: string,
      pull: { url: string; number: number },
      actor: string,
    ): Promise<AgentChange> {
      await db
        .updateTable('agent_change')
        .set({ pull_request_url: pull.url, pull_request_number: pull.number })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      await audit.record(projectId, {
        actor,
        action: 'change.pull_request',
        subject: id,
        detail: { url: pull.url, number: pull.number },
      });
      return present(projectId, await row(projectId, id));
    },
  };
}

export type AgentChanges = ReturnType<typeof createAgentChanges>;
