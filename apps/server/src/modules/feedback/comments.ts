/**
 * Comments on a request: the conversation that turns a one-line idea into something a team
 * can act on.
 *
 * A comment is either public or internal. An internal note is how the team writes down
 * "we cannot do this until the billing rewrite" without saying it to the person who asked,
 * and it is filtered out of every public answer rather than hidden in the browser.
 */
import type { FeedbackComment } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { invalid, notFound } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';

const BODY_MAX = 10_000;

export interface AddCommentInput {
  projectId: string;
  postId: string;
  author: string;
  authorName: string;
  body: string;
  internal?: boolean;
}

export function createComments(db: Db) {
  return {
    async add(input: AddCommentInput): Promise<FeedbackComment> {
      const body = input.body.trim();
      if (!body) throw invalid('Write something first.', { field: 'body' });
      if (body.length > BODY_MAX) throw invalid('That comment is too long.', { field: 'body' });
      const post = await db
        .selectFrom('feedback_post')
        .select('id')
        .where('project_id', '=', input.projectId)
        .where('id', '=', input.postId)
        .executeTakeFirst();
      if (!post) throw notFound('That request');

      const now = Date.now();
      const id = newId(now);
      await db
        .insertInto('feedback_comment')
        .values({
          id,
          project_id: input.projectId,
          post_id: input.postId,
          author: input.author,
          author_name: input.authorName,
          body,
          internal: input.internal ? 1 : 0,
          created_at: now,
        })
        .execute();

      // The count on the post is what the board sorts by, so it is kept in step here.
      const counted = await db
        .selectFrom('feedback_comment')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('post_id', '=', input.postId)
        .where('internal', '=', 0)
        .executeTakeFirst();
      await db
        .updateTable('feedback_post')
        .set({ comment_count: Number(counted?.count ?? 0), updated_at: now })
        .where('id', '=', input.postId)
        .execute();

      return {
        id,
        author: input.author,
        authorName: input.authorName,
        body,
        internal: input.internal === true,
        createdAt: now,
      };
    },

    /** Newest last, so a thread reads in the order it happened. */
    async list(
      projectId: string,
      postId: string,
      options: { includeInternal?: boolean } = {},
    ): Promise<FeedbackComment[]> {
      let query = db
        .selectFrom('feedback_comment')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('post_id', '=', postId);
      if (!options.includeInternal) query = query.where('internal', '=', 0);
      const rows = await query.orderBy('created_at').orderBy('id').execute();
      return rows.map((row) => ({
        id: row.id,
        author: row.author,
        authorName: row.author_name,
        body: row.body,
        internal: row.internal === 1,
        createdAt: row.created_at,
      }));
    },

    async remove(projectId: string, commentId: string): Promise<boolean> {
      const result = await db
        .deleteFrom('feedback_comment')
        .where('project_id', '=', projectId)
        .where('id', '=', commentId)
        .executeTakeFirst();
      return Number(result.numDeletedRows ?? 0) > 0;
    },
  };
}

export type Comments = ReturnType<typeof createComments>;
