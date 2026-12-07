/**
 * The community feedback board: requests, votes, comments, the roadmap, changelogs and the
 * record of why each decision was made.
 *
 * The module owns one idea: the people who use the documentation get a say in what it does
 * next, and the team can answer them in public without losing the thread. Everything here
 * serves that. A vote is one row per person, so a number means people. A decision writes
 * down its reason, so "why is this planned?" has an answer. A changelog entry marks the
 * requests it answers as shipped, so the person who asked sees the result.
 *
 * It is a platform feature rather than a separate product: each project has its own board,
 * because the GitHub integration that makes it useful is the per-project App the server
 * already has.
 */
import type {
  DuplicateCandidate,
  FeedbackBoard,
  FeedbackKind,
  FeedbackPost,
  FeedbackStatus,
  RoadmapColumn,
} from '@mdxnew/api-contract';
import type { Platform } from '../../platform/index.ts';
import { createAnalytics } from './analytics.ts';
import { createChangelog } from './changelog.ts';
import { createComments } from './comments.ts';
import { findDuplicates } from './duplicates.ts';
import { createEvents } from './events.ts';
import { createIssueSync, type IssuePort } from './github.ts';
import { createPosts, PUBLIC_STATUSES } from './posts.ts';
import { createRoadmap } from './roadmap.ts';
import { createFeedbackSettings } from './settings.ts';
import { createVotes } from './votes.ts';

export type {
  ChangelogEntry,
  DuplicateCandidate,
  FeedbackAnalytics,
  FeedbackBoard,
  FeedbackComment,
  FeedbackEvent,
  FeedbackKind,
  FeedbackPost,
  FeedbackSettings,
  FeedbackStatus,
  RoadmapColumn,
  RoadmapView,
} from '@mdxnew/api-contract';
export { createAnalytics, dayOf } from './analytics.ts';
export { createChangelog } from './changelog.ts';
export { createComments } from './comments.ts';
export { findDuplicates, jaccard, tokens } from './duplicates.ts';
export { createEvents } from './events.ts';
export { createIssueSync, type IssuePort } from './github.ts';
export { createPosts, PUBLIC_STATUSES, STATUSES } from './posts.ts';
export { createRoadmap } from './roadmap.ts';
export { createFeedbackSettings, DEFAULT_SETTINGS, ROADMAP_COLUMNS } from './settings.ts';
export { createVotes } from './votes.ts';

/** The job that saves one row of numbers per project per day. */
export const ROLLUP_JOB = 'feedback.rollup';

export interface FeedbackDependencies {
  platform: Platform;
  /** The GitHub calls, or null when the project is not connected through the App. */
  portFor(projectId: string): Promise<IssuePort | null>;
  /** Where a reader sees this project's board, for links in issues and emails. */
  boardUrl(projectId: string): Promise<string>;
}

export interface SubmitInput {
  projectId: string;
  kind: FeedbackKind;
  title: string;
  body: string;
  author: string;
  authorName: string;
  authorEmail?: string | null;
}

export interface BoardOptions {
  /** Who is asking, so each request can say whether they voted for it. */
  voter?: string;
  /** True for the dashboard: includes requests waiting for approval. */
  includeHidden?: boolean;
  kind?: FeedbackKind;
  status?: FeedbackStatus[];
  search?: string;
  sort?: 'votes' | 'new' | 'old' | 'comments';
  limit?: number;
}

export function createFeedback(deps: FeedbackDependencies) {
  const { platform } = deps;
  const { db } = platform.database;
  const settings = createFeedbackSettings(db);
  const posts = createPosts(db);
  const votes = createVotes(db);
  const comments = createComments(db);
  const events = createEvents(db);
  const roadmap = createRoadmap({ posts, events, settings });
  const changelog = createChangelog({ db, posts, events });
  const analytics = createAnalytics({ db, posts, votes });
  const issues = createIssueSync({
    posts,
    events,
    settings,
    portFor: deps.portFor,
    boardUrl: deps.boardUrl,
  });

  /** Writes today's numbers for every project with a board. */
  async function rollupAll(): Promise<number> {
    const projects = await settings.enabledProjects();
    for (const projectId of projects) await analytics.rollup(projectId);
    return projects.length;
  }

  platform.jobs.register(ROLLUP_JOB, async () => {
    await rollupAll();
  });

  return {
    settings,
    posts,
    votes,
    comments,
    events,
    roadmap,
    changelog,
    analytics,
    issues,

    /**
     * The board as one reader sees it. A request waiting for approval is left out unless
     * the caller is the team, and a merged request is left out because its votes now
     * belong to the request it was merged into.
     */
    async board(projectId: string, options: BoardOptions = {}): Promise<FeedbackBoard> {
      const config = await settings.get(projectId);
      const listed = await posts.list(projectId, {
        status: options.status ?? PUBLIC_STATUSES,
        sort: options.sort ?? 'votes',
        limit: options.limit ?? 100,
        ...(options.kind ? { kind: options.kind } : {}),
        ...(options.search ? { search: options.search } : {}),
        ...(options.voter ? { voter: options.voter } : {}),
        ...(options.includeHidden ? {} : { visible: true }),
      });
      return { posts: listed, settings: config, counts: await posts.counts(projectId) };
    },

    /** Requests that look like the one being written, so it is not written twice. */
    async duplicates(
      projectId: string,
      input: { title: string; body?: string; kind?: FeedbackKind },
      options: { limit?: number } = {},
    ): Promise<DuplicateCandidate[]> {
      const candidates = await posts.list(projectId, {
        status: ['open', 'planned', 'in_progress'],
        visible: true,
        sort: 'votes',
        limit: 500,
      });
      const sameKind = input.kind ? candidates.filter((post) => post.kind === input.kind) : candidates;
      return findDuplicates(sameKind, input, options);
    },

    /**
     * Records a request. When the project asked for GitHub issues, one is opened straight
     * away; a failure there is written down but does not lose the request, because the
     * board is where the person wrote it.
     */
    async submit(input: SubmitInput): Promise<FeedbackPost> {
      const config = await settings.get(input.projectId);
      const created = await posts.create({
        ...input,
        visible: !config.moderation,
      });
      await events.record(input.projectId, {
        postId: created.id,
        kind: 'created',
        actor: input.author,
        detail: { kind: created.kind, title: created.title, waiting: !created.visible },
      });
      if (config.githubIssues) {
        try {
          await issues.open(input.projectId, created.id, input.author);
        } catch (error) {
          await events.record(input.projectId, {
            postId: created.id,
            kind: 'issue',
            actor: input.author,
            detail: {
              action: 'open-failed',
              message: error instanceof Error ? error.message : 'unknown',
            },
          });
        }
      }
      return posts.get(input.projectId, created.id);
    },

    /** A decision, with the issue told about it afterwards. */
    async decide(
      projectId: string,
      postId: string,
      input: { status: FeedbackStatus; roadmap?: RoadmapColumn | null; note?: string | null; actor: string },
    ): Promise<FeedbackPost> {
      const decided = await roadmap.decide(projectId, postId, input);
      await issues.syncDecision(projectId, postId, input.actor);
      return decided;
    },

    /** Merges a request into another, moving its votes and comments. */
    async merge(projectId: string, postId: string, intoId: string, actor: string) {
      const result = await posts.merge(projectId, postId, intoId, actor);
      await events.record(projectId, {
        postId,
        kind: 'merged',
        actor,
        detail: { into: intoId, movedVotes: result.movedVotes },
      });
      await events.record(projectId, {
        postId: intoId,
        kind: 'merged',
        actor,
        detail: { from: postId, movedVotes: result.movedVotes },
      });
      return result;
    },

    rollupAll,

    /** Applies what GitHub says happened to an issue. */
    syncIssue(
      projectId: string,
      event: { number: number; action: string; stateReason: string | null; actor: string },
    ) {
      return issues.fromWebhook(projectId, event);
    },
  };
}

export type Feedback = ReturnType<typeof createFeedback>;
