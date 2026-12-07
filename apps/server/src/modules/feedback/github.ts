/**
 * The bridge to GitHub issues.
 *
 * A team that already works in GitHub should not have to look somewhere else to see what
 * people are asking for. So a request can become an issue, and the issue's fate comes back:
 * closing it as completed marks the request shipped, closing it as not planned declines it,
 * and reopening it puts it back in the queue. The mapping is deliberately narrow, because
 * guessing what a closed issue means would put words in the team's mouth.
 *
 * Nothing here is required. A project without the GitHub App still has a board; it just
 * keeps the conversation in one place.
 */
import type { FeedbackPost } from '@mdxnew/api-contract';
import { conflict } from '../../platform/http/errors.ts';
import type { Events } from './events.ts';
import type { Posts } from './posts.ts';
import type { FeedbackSettingsStore } from './settings.ts';

/** The four calls the board needs, bound to one project's repository. */
export interface IssuePort {
  createIssue(input: {
    title: string;
    body: string;
    labels: string[];
  }): Promise<{ number: number; url: string }>;
  commentOnIssue(number: number, body: string): Promise<void>;
  setIssueState(number: number, state: 'open' | 'closed'): Promise<void>;
}

export interface IssueSyncDeps {
  posts: Posts;
  events: Events;
  settings: FeedbackSettingsStore;
  /** Null when the project is not connected through the GitHub App. */
  portFor(projectId: string): Promise<IssuePort | null>;
  /** Where a reader can see the request, for the link in the issue. */
  boardUrl(projectId: string): Promise<string>;
}

/** The issue title says what kind of thing it is, so a repository's issue list stays readable. */
const prefix = (post: FeedbackPost) => (post.kind === 'bug' ? '[Bug]' : '[Request]');

export function createIssueSync(deps: IssueSyncDeps) {
  const { posts, events, settings, portFor, boardUrl } = deps;

  async function port(projectId: string): Promise<IssuePort> {
    const found = await portFor(projectId);
    if (!found) {
      throw conflict(
        'This project is not connected through the GitHub App, so an issue cannot be opened. Connect GitHub in the repository settings first.',
      );
    }
    return found;
  }

  return {
    /** Opens an issue for a request, once. */
    async open(projectId: string, postId: string, actor: string): Promise<FeedbackPost> {
      const post = await posts.get(projectId, postId);
      if (post.issue) throw conflict('That request already has an issue.');
      const config = await settings.get(projectId);
      const url = await boardUrl(projectId);
      const created = await (await port(projectId)).createIssue({
        title: `${prefix(post)} ${post.title}`,
        body: [
          post.body || '_No description was given._',
          '',
          '---',
          `Asked by **${post.authorName}** on the [feedback board](${url}).`,
          `Votes: **${post.votes}**`,
        ].join('\n'),
        labels: [post.kind === 'bug' ? config.labels.bug : config.labels.feature].filter(Boolean),
      });
      await posts.setIssue(projectId, postId, created);
      await events.record(projectId, {
        postId,
        kind: 'issue',
        actor,
        detail: { action: 'opened', number: created.number, url: created.url },
      });
      return posts.get(projectId, postId);
    },

    /**
     * Tells the issue what was decided. Called after a status change, so the two places
     * never disagree for long. A failure here is not allowed to undo the decision: the
     * board is the source of truth, and the issue is a copy of it.
     */
    async syncDecision(projectId: string, postId: string, actor: string): Promise<void> {
      const post = await posts.get(projectId, postId);
      if (!post.issue) return;
      const found = await portFor(projectId);
      if (!found) return;
      const closing = post.status === 'shipped' || post.status === 'declined';
      try {
        if (closing) {
          const reason =
            post.status === 'shipped'
              ? 'This shipped.'
              : `This was declined.${post.decisionNote ? ` ${post.decisionNote}` : ''}`;
          await found.commentOnIssue(post.issue.number, reason);
          await found.setIssueState(post.issue.number, 'closed');
        } else if (post.status === 'open' || post.status === 'planned' || post.status === 'in_progress') {
          await found.setIssueState(post.issue.number, 'open');
        }
        await events.record(projectId, {
          postId,
          kind: 'issue',
          actor,
          detail: { action: closing ? 'closed' : 'reopened', number: post.issue.number },
        });
      } catch (error) {
        await events.record(projectId, {
          postId,
          kind: 'issue',
          actor,
          detail: {
            action: 'sync-failed',
            number: post.issue.number,
            message: error instanceof Error ? error.message : 'unknown',
          },
        });
      }
    },

    /**
     * What GitHub says happened to an issue, applied to the request it belongs to.
     *
     * `state_reason` is the part that carries meaning: GitHub asks the person closing the
     * issue whether it was completed or not planned, and that answer is the decision.
     */
    async fromWebhook(
      projectId: string,
      event: { number: number; action: string; stateReason: string | null; actor: string },
    ): Promise<string> {
      const post = await posts.byIssue(projectId, event.number);
      if (!post) return 'no request for that issue';
      const current = await posts.get(projectId, post.id);
      if (current.status === 'duplicate') return 'request was merged';

      if (event.action === 'reopened') {
        if (current.status === 'shipped' || current.status === 'declined') {
          await posts.decide(projectId, post.id, {
            status: 'open',
            roadmap: null,
            note: 'Reopened on GitHub',
            actor: event.actor,
          });
          await events.record(projectId, {
            postId: post.id,
            kind: 'status',
            actor: event.actor,
            detail: { from: current.status, to: 'open', source: 'github' },
          });
          return 'reopened';
        }
        return 'already open';
      }

      if (event.action !== 'closed') return 'ignored';
      // A duplicate on GitHub is a merge, which needs a person to choose the survivor.
      if (event.stateReason === 'duplicate') {
        await events.record(projectId, {
          postId: post.id,
          kind: 'issue',
          actor: event.actor,
          detail: { action: 'closed-as-duplicate', number: event.number },
        });
        return 'duplicate needs a person';
      }
      const status = event.stateReason === 'not_planned' ? 'declined' : 'shipped';
      if (current.status === status) return 'already decided';
      await posts.decide(projectId, post.id, {
        status,
        roadmap: null,
        note: `Closed on GitHub as ${event.stateReason ?? 'completed'}`,
        actor: event.actor,
      });
      await events.record(projectId, {
        postId: post.id,
        kind: 'status',
        actor: event.actor,
        detail: { from: current.status, to: status, source: 'github' },
      });
      return status;
    },
  };
}

export type IssueSync = ReturnType<typeof createIssueSync>;
