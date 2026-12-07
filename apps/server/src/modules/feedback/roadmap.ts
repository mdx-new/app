/**
 * The public roadmap, and the decisions that put things on it.
 *
 * A roadmap is a promise, so it is built from decisions rather than from a separate list
 * that can drift away from the requests. Moving a request to "planned" is what puts it in a
 * column; there is no second place to keep in step. Every move writes down who made it and
 * what they said, which is the difference between a roadmap and a wish list.
 */
import type { FeedbackPost, FeedbackStatus, RoadmapColumn, RoadmapView } from '@mdxnew/api-contract';
import { invalid } from '../../platform/http/errors.ts';
import type { Events } from './events.ts';
import type { Posts } from './posts.ts';
import { STATUSES } from './posts.ts';
import type { FeedbackSettingsStore } from './settings.ts';

const COLUMN_TITLES: Record<RoadmapColumn, string> = {
  now: 'Now',
  next: 'Next',
  later: 'Later',
};

/** Only these statuses belong on a roadmap. A shipped or declined request is history. */
const ON_ROADMAP: FeedbackStatus[] = ['planned', 'in_progress'];

export interface DecideInput {
  status: FeedbackStatus;
  /** Left out, a planned request lands in "next" rather than nowhere. */
  roadmap?: RoadmapColumn | null;
  note?: string | null;
  actor: string;
}

export function createRoadmap(deps: { posts: Posts; events: Events; settings: FeedbackSettingsStore }) {
  const { posts, events, settings } = deps;

  return {
    /** The columns as the public sees them, plus what has already shipped. */
    async view(projectId: string, options: { voter?: string } = {}): Promise<RoadmapView> {
      const config = await settings.get(projectId);
      const onRoadmap = await posts.list(projectId, {
        status: ON_ROADMAP,
        visible: true,
        sort: 'votes',
        limit: 500,
        ...(options.voter ? { voter: options.voter } : {}),
      });
      const shipped = await posts.list(projectId, {
        status: ['shipped'],
        visible: true,
        sort: 'new',
        limit: 20,
        ...(options.voter ? { voter: options.voter } : {}),
      });
      return {
        columns: config.roadmapColumns.map((id) => ({
          id,
          title: COLUMN_TITLES[id],
          posts: onRoadmap.filter((post) => post.roadmap === id),
        })),
        shipped,
      };
    },

    /**
     * Records a decision. The status and the column are set together, because a request
     * that is "planned" but in no column would be invisible on the roadmap it was promised
     * on.
     */
    async decide(projectId: string, postId: string, input: DecideInput): Promise<FeedbackPost> {
      if (!STATUSES.includes(input.status)) throw invalid('That is not a status a request can have.');
      const before = await posts.get(projectId, postId);
      if (before.status === 'duplicate')
        throw invalid('That request was merged into another one. Decide the original instead.');

      const config = await settings.get(projectId);
      let roadmap: RoadmapColumn | null = null;
      if (ON_ROADMAP.includes(input.status)) {
        const wanted = input.roadmap ?? before.roadmap ?? 'next';
        if (!config.roadmapColumns.includes(wanted))
          throw invalid(`"${wanted}" is not one of this project's roadmap columns.`, { field: 'roadmap' });
        roadmap = wanted;
      } else if (input.roadmap) {
        throw invalid('Only a planned or in-progress request sits on the roadmap.', { field: 'roadmap' });
      }

      const note = input.note?.trim() || null;
      const decided = await posts.decide(projectId, postId, {
        status: input.status,
        roadmap,
        note,
        actor: input.actor,
      });

      // One row per thing that changed, so the history reads as a list of moves.
      if (before.status !== decided.status) {
        await events.record(projectId, {
          postId,
          kind: 'status',
          actor: input.actor,
          detail: { from: before.status, to: decided.status, ...(note ? { note } : {}) },
        });
      }
      if (before.roadmap !== decided.roadmap) {
        await events.record(projectId, {
          postId,
          kind: 'roadmap',
          actor: input.actor,
          detail: { from: before.roadmap, to: decided.roadmap },
        });
      }
      return decided;
    },

    /** Lets a moderated request through, so the community can see and vote for it. */
    async approve(projectId: string, postId: string, actor: string): Promise<FeedbackPost> {
      const approved = await posts.update(projectId, postId, { visible: true });
      await events.record(projectId, { postId, kind: 'approved', actor, detail: {} });
      return approved;
    },
  };
}

export type Roadmap = ReturnType<typeof createRoadmap>;
