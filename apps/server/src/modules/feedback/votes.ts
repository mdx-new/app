/**
 * Voting: the one number that lets a community say "this, please".
 *
 * A vote is a row keyed by the post and the voter, so the database itself refuses a second
 * vote from the same person. Pressing the button again takes the vote back, which is what
 * people expect and what keeps a mis-click from being permanent.
 */
import type { Db } from '../../platform/db/index.ts';
import { conflict, notFound } from '../../platform/http/errors.ts';

export function createVotes(db: Db) {
  return {
    /** Adds a vote, or removes the one already there. Answers with the new state. */
    async toggle(
      projectId: string,
      postId: string,
      voter: string,
    ): Promise<{ voted: boolean; votes: number }> {
      const post = await db
        .selectFrom('feedback_post')
        .select(['id', 'status', 'visible'])
        .where('project_id', '=', projectId)
        .where('id', '=', postId)
        .executeTakeFirst();
      if (!post) throw notFound('That request');
      if (post.status === 'duplicate') throw conflict('That request was merged into another one.');
      if (post.status === 'declined')
        throw conflict('That request was declined, so it is no longer taking votes.');

      const existing = await db
        .selectFrom('feedback_vote')
        .select('voter')
        .where('post_id', '=', postId)
        .where('voter', '=', voter)
        .executeTakeFirst();

      if (existing) {
        await db
          .deleteFrom('feedback_vote')
          .where('post_id', '=', postId)
          .where('voter', '=', voter)
          .execute();
      } else {
        await db
          .insertInto('feedback_vote')
          .values({ project_id: projectId, post_id: postId, voter, created_at: Date.now() })
          .onConflict((c) => c.columns(['post_id', 'voter']).doNothing())
          .execute();
      }

      // The count is read back rather than incremented, so two people voting at once cannot
      // leave the cached number one short.
      const counted = await db
        .selectFrom('feedback_vote')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('post_id', '=', postId)
        .executeTakeFirst();
      const votes = Number(counted?.count ?? 0);
      await db.updateTable('feedback_post').set({ votes }).where('id', '=', postId).execute();
      return { voted: !existing, votes };
    },

    async has(projectId: string, postId: string, voter: string): Promise<boolean> {
      const found = await db
        .selectFrom('feedback_vote')
        .select('voter')
        .where('project_id', '=', projectId)
        .where('post_id', '=', postId)
        .where('voter', '=', voter)
        .executeTakeFirst();
      return Boolean(found);
    },

    /** How many votes were cast in the last `days`, which is the growth signal. */
    async recent(projectId: string, days: number): Promise<number> {
      const since = Date.now() - days * 86_400_000;
      const counted = await db
        .selectFrom('feedback_vote')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('project_id', '=', projectId)
        .where('created_at', '>=', since)
        .executeTakeFirst();
      return Number(counted?.count ?? 0);
    },
  };
}

export type Votes = ReturnType<typeof createVotes>;
