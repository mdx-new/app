/**
 * Feedback analytics: the numbers that turn a pile of requests into a priority order.
 *
 * Two kinds of number live here. The live ones are computed from the requests themselves
 * and are always current. The saved ones are one row per project per day, written by a job,
 * because a chart of last month has to survive the requests it counted being merged or
 * deleted. Saving them also means the answer to "is this growing?" does not depend on
 * keeping every vote forever.
 */
import type { FeedbackAnalytics, FeedbackMetric, FeedbackStatus } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import type { Posts } from './posts.ts';
import { STATUSES } from './posts.ts';
import type { Votes } from './votes.ts';

/** The day a moment belongs to, as "2026-12-06", in UTC so a server move cannot shift it. */
export function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** The middle value, which one very slow decision cannot distort. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
}

export function createAnalytics(deps: { db: Db; posts: Posts; votes: Votes }) {
  const { db, posts, votes } = deps;

  return {
    async summary(projectId: string): Promise<FeedbackAnalytics> {
      const all = await posts.list(projectId, { sort: 'new', limit: 500 });
      // A merged request is not a separate idea any more, so it is not counted twice.
      const live = all.filter((post) => post.status !== 'duplicate');

      const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<
        FeedbackStatus,
        number
      >;
      for (const post of live) byStatus[post.status]++;

      const decided = live
        .filter((post) => post.decidedAt !== null)
        .map((post) => (post.decidedAt! - post.createdAt) / 86_400_000);

      return {
        totals: {
          posts: live.length,
          votes: live.reduce((sum, post) => sum + post.votes, 0),
          comments: live.reduce((sum, post) => sum + post.comments, 0),
          shipped: byStatus.shipped,
          open: byStatus.open,
        },
        byKind: {
          feature: live.filter((post) => post.kind === 'feature').length,
          bug: live.filter((post) => post.kind === 'bug').length,
        },
        byStatus,
        votesLast30Days: await votes.recent(projectId, 30),
        topRequests: [...live]
          .filter((post) => post.votes > 0)
          .sort((a, b) => b.votes - a.votes || b.comments - a.comments)
          .slice(0, 5),
        medianDecisionDays: median(decided),
        metrics: await this.metrics(projectId, 30),
      };
    },

    /** The saved daily numbers, oldest first. */
    async metrics(projectId: string, days: number): Promise<FeedbackMetric[]> {
      const since = dayOf(Date.now() - days * 86_400_000);
      const rows = await db
        .selectFrom('feedback_metric')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('day', '>=', since)
        .orderBy('day')
        .execute();
      return rows.map((row) => ({
        day: row.day,
        posts: row.posts,
        votes: row.votes,
        comments: row.comments,
        shipped: row.shipped,
        open: row.open,
      }));
    },

    /**
     * Writes today's numbers. Running it twice in a day replaces the row rather than adding
     * a second one, so a retried job cannot double-count.
     */
    async rollup(projectId: string, day = dayOf(Date.now())): Promise<FeedbackMetric> {
      const counts = await posts.counts(projectId);
      const all = await posts.list(projectId, { sort: 'new', limit: 500 });
      const live = all.filter((post) => post.status !== 'duplicate');
      const metric: FeedbackMetric = {
        day,
        posts: live.length,
        votes: live.reduce((sum, post) => sum + post.votes, 0),
        comments: live.reduce((sum, post) => sum + post.comments, 0),
        shipped: counts.shipped,
        open: counts.open,
      };
      const now = Date.now();
      await db
        .insertInto('feedback_metric')
        .values({ project_id: projectId, ...metric, created_at: now })
        .onConflict((c) =>
          c.columns(['project_id', 'day']).doUpdateSet({
            posts: metric.posts,
            votes: metric.votes,
            comments: metric.comments,
            shipped: metric.shipped,
            open: metric.open,
            created_at: now,
          }),
        )
        .execute();
      return metric;
    },
  };
}

export type Analytics = ReturnType<typeof createAnalytics>;
