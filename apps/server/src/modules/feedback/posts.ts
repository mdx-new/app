/**
 * Requests and bug reports: the rows the board is made of.
 *
 * A post is never deleted by a reader. It can be hidden while it waits for approval, merged
 * into another request, or declined with a reason, but the record stays, because a person
 * who asked for something deserves to see what happened to it.
 */
import type { FeedbackKind, FeedbackPost, FeedbackStatus, RoadmapColumn } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { conflict, invalid, notFound } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';

export const STATUSES: FeedbackStatus[] = [
  'open',
  'planned',
  'in_progress',
  'shipped',
  'declined',
  'duplicate',
];

/** The statuses a reader sees on the public board. A duplicate is folded into its target. */
export const PUBLIC_STATUSES: FeedbackStatus[] = ['open', 'planned', 'in_progress', 'shipped', 'declined'];

export interface PostRow {
  id: string;
  project_id: string;
  kind: FeedbackKind;
  title: string;
  body: string;
  status: FeedbackStatus;
  roadmap: RoadmapColumn | null;
  visible: number;
  author: string;
  author_name: string;
  author_email: string | null;
  votes: number;
  comment_count: number;
  issue_number: number | null;
  issue_url: string | null;
  duplicate_of: string | null;
  created_at: number;
  updated_at: number;
  decided_at: number | null;
  decided_by: string | null;
  decision_note: string | null;
}

export interface CreatePostInput {
  projectId: string;
  kind: FeedbackKind;
  title: string;
  body: string;
  author: string;
  authorName: string;
  authorEmail?: string | null;
  /** False when moderation is on: the post exists but only the team sees it. */
  visible?: boolean;
}

export interface ListOptions {
  kind?: FeedbackKind;
  status?: FeedbackStatus[];
  /** `true` for the public board, `false` for the approval queue, left out for everything. */
  visible?: boolean;
  /** Words to look for in the title and body. */
  search?: string;
  sort?: 'votes' | 'new' | 'old' | 'comments';
  limit?: number;
  /** Who is asking, so each post can say whether they voted for it. */
  voter?: string;
}

const TITLE_MAX = 160;
const BODY_MAX = 20_000;

/** Turns a stored row into what the API sends, given who is asking. */
export function toPost(row: PostRow, voted = false): FeedbackPost {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    status: row.status,
    roadmap: row.roadmap,
    visible: row.visible === 1,
    author: row.author,
    authorName: row.author_name,
    votes: row.votes,
    comments: row.comment_count,
    voted,
    issue:
      row.issue_number !== null && row.issue_url !== null
        ? { number: row.issue_number, url: row.issue_url }
        : null,
    duplicateOf: row.duplicate_of,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by,
    decisionNote: row.decision_note,
  };
}

export function createPosts(db: Db) {
  /** Which of these posts the given voter has voted for. One query, not one per post. */
  async function votedAmong(projectId: string, ids: string[], voter?: string): Promise<Set<string>> {
    if (!voter || ids.length === 0) return new Set();
    const rows = await db
      .selectFrom('feedback_vote')
      .select('post_id')
      .where('project_id', '=', projectId)
      .where('voter', '=', voter)
      .where('post_id', 'in', ids)
      .execute();
    return new Set(rows.map((row) => row.post_id));
  }

  async function row(projectId: string, id: string): Promise<PostRow> {
    const found = await db
      .selectFrom('feedback_post')
      .selectAll()
      .where('project_id', '=', projectId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!found) throw notFound('That request');
    return found as PostRow;
  }

  return {
    row,

    async create(input: CreatePostInput): Promise<FeedbackPost> {
      const title = input.title.trim();
      const body = input.body.trim();
      if (title.length < 4)
        throw invalid('Give the request a title of at least 4 characters.', { field: 'title' });
      if (title.length > TITLE_MAX)
        throw invalid(`Keep the title under ${TITLE_MAX} characters.`, { field: 'title' });
      if (body.length > BODY_MAX) throw invalid('That description is too long.', { field: 'body' });
      const now = Date.now();
      const id = newId(now);
      await db
        .insertInto('feedback_post')
        .values({
          id,
          project_id: input.projectId,
          kind: input.kind,
          title,
          body,
          status: 'open',
          roadmap: null,
          visible: input.visible === false ? 0 : 1,
          author: input.author,
          author_name: input.authorName,
          author_email: input.authorEmail ?? null,
          votes: 0,
          comment_count: 0,
          issue_number: null,
          issue_url: null,
          duplicate_of: null,
          created_at: now,
          updated_at: now,
          decided_at: null,
          decided_by: null,
          decision_note: null,
        })
        .execute();
      return toPost(await row(input.projectId, id));
    },

    async get(projectId: string, id: string, voter?: string): Promise<FeedbackPost> {
      const found = await row(projectId, id);
      const voted = await votedAmong(projectId, [found.id], voter);
      return toPost(found, voted.has(found.id));
    },

    async list(projectId: string, options: ListOptions = {}): Promise<FeedbackPost[]> {
      let query = db.selectFrom('feedback_post').selectAll().where('project_id', '=', projectId);
      if (options.kind) query = query.where('kind', '=', options.kind);
      if (options.status?.length) query = query.where('status', 'in', options.status);
      if (options.visible !== undefined) query = query.where('visible', '=', options.visible ? 1 : 0);
      if (options.search) {
        const words = options.search.trim().toLowerCase();
        if (words) {
          const pattern = `%${words.replace(/[%_]/g, '')}%`;
          query = query.where((eb) => eb.or([eb('title', 'like', pattern), eb('body', 'like', pattern)]));
        }
      }
      const sort = options.sort ?? 'votes';
      query =
        sort === 'new'
          ? query.orderBy('created_at', 'desc')
          : sort === 'old'
            ? query.orderBy('created_at', 'asc')
            : sort === 'comments'
              ? query.orderBy('comment_count', 'desc').orderBy('created_at', 'desc')
              : query.orderBy('votes', 'desc').orderBy('created_at', 'desc');
      const rows = (await query.limit(Math.min(options.limit ?? 100, 500)).execute()) as PostRow[];
      const voted = await votedAmong(
        projectId,
        rows.map((r) => r.id),
        options.voter,
      );
      return rows.map((r) => toPost(r, voted.has(r.id)));
    },

    /**
     * The numbers the board shows above the list. With `public`, only what a reader may see
     * is counted: an approved request with a status the public board lists. A request
     * waiting for approval is a team number, so a reader is told none are waiting.
     */
    async counts(projectId: string, options: { public?: boolean } = {}) {
      const rows = await db
        .selectFrom('feedback_post')
        .select(['kind', 'status', 'visible'])
        .where('project_id', '=', projectId)
        .execute();
      const shown = options.public
        ? rows.filter((r) => r.visible === 1 && PUBLIC_STATUSES.includes(r.status))
        : rows;
      const count = (test: (row: (typeof rows)[number]) => boolean) => shown.filter(test).length;
      return {
        feature: count((r) => r.kind === 'feature'),
        bug: count((r) => r.kind === 'bug'),
        open: count((r) => r.status === 'open'),
        planned: count((r) => r.status === 'planned'),
        inProgress: count((r) => r.status === 'in_progress'),
        shipped: count((r) => r.status === 'shipped'),
        declined: count((r) => r.status === 'declined'),
        waiting: options.public ? 0 : count((r) => r.visible === 0),
      };
    },

    /** Changes the words, the visibility, or the decision. Status changes go through the roadmap. */
    async update(
      projectId: string,
      id: string,
      changes: { title?: string; body?: string; visible?: boolean },
    ): Promise<FeedbackPost> {
      const set: Record<string, unknown> = { updated_at: Date.now() };
      if (changes.title !== undefined) {
        const title = changes.title.trim();
        if (title.length < 4)
          throw invalid('Give the request a title of at least 4 characters.', { field: 'title' });
        if (title.length > TITLE_MAX)
          throw invalid(`Keep the title under ${TITLE_MAX} characters.`, { field: 'title' });
        set.title = title;
      }
      if (changes.body !== undefined) {
        if (changes.body.length > BODY_MAX) throw invalid('That description is too long.', { field: 'body' });
        set.body = changes.body.trim();
      }
      if (changes.visible !== undefined) set.visible = changes.visible ? 1 : 0;
      await db
        .updateTable('feedback_post')
        .set(set)
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      return this.get(projectId, id);
    },

    /** Records the decision itself: the status, the roadmap column, and the reason. */
    async decide(
      projectId: string,
      id: string,
      decision: {
        status: FeedbackStatus;
        roadmap: RoadmapColumn | null;
        note: string | null;
        actor: string;
      },
    ): Promise<FeedbackPost> {
      const now = Date.now();
      await db
        .updateTable('feedback_post')
        .set({
          status: decision.status,
          roadmap: decision.roadmap,
          decision_note: decision.note,
          decided_at: now,
          decided_by: decision.actor,
          updated_at: now,
        })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      return this.get(projectId, id);
    },

    async setIssue(
      projectId: string,
      id: string,
      issue: { number: number; url: string } | null,
    ): Promise<void> {
      await db
        .updateTable('feedback_post')
        .set({
          issue_number: issue?.number ?? null,
          issue_url: issue?.url ?? null,
          updated_at: Date.now(),
        })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
    },

    /** Finds the request a GitHub issue belongs to, so a webhook can update it. */
    async byIssue(projectId: string, number: number): Promise<PostRow | null> {
      const found = await db
        .selectFrom('feedback_post')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('issue_number', '=', number)
        .executeTakeFirst();
      return (found as PostRow | undefined) ?? null;
    },

    /**
     * Merges one request into another: its votes and comments move, and it is marked a
     * duplicate that points at the survivor. The votes are moved rather than copied, so the
     * total across the board does not change and nobody's vote counts twice.
     */
    async merge(
      projectId: string,
      id: string,
      intoId: string,
      actor: string,
    ): Promise<{ merged: FeedbackPost; into: FeedbackPost; movedVotes: number }> {
      if (id === intoId) throw invalid('A request cannot be merged into itself.');
      const source = await row(projectId, id);
      const target = await row(projectId, intoId);
      if (source.status === 'duplicate') throw conflict('That request was already merged.');
      if (target.status === 'duplicate')
        throw conflict('The request it would merge into was itself merged. Choose the original.');

      const votes = await db
        .selectFrom('feedback_vote')
        .select(['voter'])
        .where('post_id', '=', id)
        .execute();
      // A person who voted for both keeps one vote on the survivor.
      const already = new Set(
        (await db.selectFrom('feedback_vote').select('voter').where('post_id', '=', intoId).execute()).map(
          (r) => r.voter,
        ),
      );
      const moving = votes.map((v) => v.voter).filter((voter) => !already.has(voter));
      const now = Date.now();
      for (const voter of moving) {
        await db
          .insertInto('feedback_vote')
          .values({ project_id: projectId, post_id: intoId, voter, created_at: now })
          .onConflict((c) => c.columns(['post_id', 'voter']).doNothing())
          .execute();
      }
      await db.deleteFrom('feedback_vote').where('post_id', '=', id).execute();
      await db
        .updateTable('feedback_comment')
        .set({ post_id: intoId })
        .where('project_id', '=', projectId)
        .where('post_id', '=', id)
        .execute();
      await db
        .updateTable('feedback_post')
        .set({
          status: 'duplicate',
          roadmap: null,
          duplicate_of: intoId,
          votes: 0,
          comment_count: 0,
          decided_at: now,
          decided_by: actor,
          decision_note: `Merged into ${target.title}`,
          updated_at: now,
        })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      await db
        .updateTable('feedback_post')
        .set({
          votes: target.votes + moving.length,
          comment_count: target.comment_count + source.comment_count,
          updated_at: now,
        })
        .where('project_id', '=', projectId)
        .where('id', '=', intoId)
        .execute();

      return {
        merged: await this.get(projectId, id),
        into: await this.get(projectId, intoId),
        movedVotes: moving.length,
      };
    },

    /** Keeps the cached counts honest after a vote or a comment. */
    async recount(projectId: string, id: string): Promise<void> {
      const votes = await db
        .selectFrom('feedback_vote')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('post_id', '=', id)
        .executeTakeFirst();
      const comments = await db
        .selectFrom('feedback_comment')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('post_id', '=', id)
        .where('internal', '=', 0)
        .executeTakeFirst();
      await db
        .updateTable('feedback_post')
        .set({
          votes: Number(votes?.count ?? 0),
          comment_count: Number(comments?.count ?? 0),
        })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
    },
  };
}

export type Posts = ReturnType<typeof createPosts>;
