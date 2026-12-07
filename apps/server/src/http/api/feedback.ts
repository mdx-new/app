/**
 * The feedback API: the board, decisions, the roadmap, changelogs and the numbers.
 *
 * Reading is a viewer's business; deciding is a reviewer's, because a decision is a promise
 * to the people who voted. Turning the board on at all is an admin's, because it puts a new
 * public page on the site.
 *
 * The literal paths (`/feedback/settings`, `/feedback/analytics`, `/feedback/duplicates`)
 * are registered before `/feedback/:postId`, so a request for the settings is never read as
 * a request for a post called "settings".
 */
import type { FeedbackKind, FeedbackStatus, RoadmapColumn } from '@mdxnew/api-contract';
import { z } from 'zod';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';

const kind = z.enum(['feature', 'bug']);
const status = z.enum(['open', 'planned', 'in_progress', 'shipped', 'declined']);
const column = z.enum(['now', 'next', 'later']);

/** The statuses a person may choose. `duplicate` is reached by merging, not by picking it. */
const DECIDABLE: FeedbackStatus[] = ['open', 'planned', 'in_progress', 'shipped', 'declined'];

export function feedbackRoutes(api: Api, services: Services): void {
  const { feedback } = services;
  const viewer = { kind: 'project', role: 'viewer' } as const;
  const reviewer = { kind: 'project', role: 'reviewer' } as const;
  const admin = { kind: 'project', role: 'admin' } as const;

  // ---- settings ---------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback/settings',
      summary: 'Whether this project has a feedback board, and how it behaves',
      policy: viewer,
    },
    async ({ project }) => ({ settings: await feedback.settings.get(project.id) }),
  );

  api.route(
    {
      method: 'put',
      path: '/projects/:projectId/feedback/settings',
      summary: 'Turn the board on or off and change how it behaves',
      policy: admin,
      body: z.object({
        enabled: z.boolean().optional(),
        allowAnonymous: z.boolean().optional(),
        moderation: z.boolean().optional(),
        roadmapColumns: z.array(column).min(1).max(3).optional(),
        githubIssues: z.boolean().optional(),
        labels: z.object({ feature: z.string().max(50), bug: z.string().max(50) }).optional(),
      }),
    },
    async ({ project, body, user }) => {
      const settings = await feedback.settings.update(project.id, body);
      await feedback.events.record(project.id, {
        kind: 'settings',
        actor: `user:${user.id}`,
        detail: { ...body },
      });
      return { settings };
    },
  );

  // ---- reading ----------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback',
      summary: 'Requests and bug reports, most voted first',
      policy: viewer,
      query: z.object({
        kind: kind.optional(),
        status: z.string().optional(),
        search: z.string().max(200).optional(),
        sort: z.enum(['votes', 'new', 'old', 'comments']).optional(),
        limit: z.coerce.number().int().min(1).max(500).optional(),
        /** Include requests waiting for approval. */
        waiting: z.enum(['true', 'false']).optional(),
      }),
    },
    async ({ project, query, user }) => {
      const statuses = query.status
        ?.split(',')
        .map((value) => value.trim())
        .filter((value): value is FeedbackStatus => DECIDABLE.includes(value as FeedbackStatus));
      return feedback.board(project.id, {
        voter: `user:${user.id}`,
        includeHidden: query.waiting === 'true',
        ...(query.kind ? { kind: query.kind as FeedbackKind } : {}),
        ...(statuses?.length ? { status: statuses } : {}),
        ...(query.search ? { search: query.search } : {}),
        ...(query.sort ? { sort: query.sort } : {}),
        ...(query.limit ? { limit: query.limit } : {}),
      });
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback/analytics',
      summary: 'How much feedback there is, how it is moving, and what people want most',
      policy: viewer,
    },
    async ({ project }) => feedback.analytics.summary(project.id),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback/duplicates',
      summary: 'Requests that look like the one being written',
      policy: viewer,
      query: z.object({
        title: z.string().min(1).max(200),
        body: z.string().max(20_000).optional(),
        kind: kind.optional(),
      }),
    },
    async ({ project, query }) => ({
      candidates: await feedback.duplicates(project.id, {
        title: query.title,
        ...(query.body ? { body: query.body } : {}),
        ...(query.kind ? { kind: query.kind as FeedbackKind } : {}),
      }),
    }),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback/:postId',
      summary: 'One request, with its comments and its history',
      policy: viewer,
    },
    async ({ project, param, user }) => {
      const post = await feedback.posts.get(project.id, param('postId'), `user:${user.id}`);
      return {
        post,
        comments: await feedback.comments.list(project.id, post.id, { includeInternal: true }),
        events: await feedback.events.list(project.id, { postId: post.id, limit: 100 }),
      };
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback/:postId/events',
      summary: 'What happened to a request, and why',
      policy: viewer,
    },
    async ({ project, param }) => ({
      events: await feedback.events.list(project.id, { postId: param('postId'), limit: 100 }),
    }),
  );

  // ---- writing ----------------------------------------------------------------------

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/feedback',
      summary: 'Record a request or a bug report on behalf of someone',
      policy: viewer,
      body: z.object({
        kind,
        title: z.string().trim().min(4).max(160),
        body: z.string().max(20_000).default(''),
        /** Who asked, when a team member is writing it down for them. */
        authorName: z.string().trim().min(1).max(80).optional(),
      }),
    },
    async ({ project, body, user }) => {
      const post = await feedback.submit({
        projectId: project.id,
        kind: body.kind,
        title: body.title,
        body: body.body,
        author: `user:${user.id}`,
        authorName: body.authorName ?? user.name,
        authorEmail: user.email,
      });
      return { post };
    },
  );

  api.route(
    {
      method: 'patch',
      path: '/projects/:projectId/feedback/:postId',
      summary: 'Change the wording of a request, or let a waiting one through',
      policy: reviewer,
      body: z.object({
        title: z.string().trim().min(4).max(160).optional(),
        body: z.string().max(20_000).optional(),
        visible: z.boolean().optional(),
      }),
    },
    async ({ project, param, body, user }) => {
      const post = await feedback.posts.update(project.id, param('postId'), body);
      if (body.visible === true) {
        await feedback.events.record(project.id, {
          postId: post.id,
          kind: 'approved',
          actor: `user:${user.id}`,
          detail: {},
        });
      }
      return { post };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/feedback/:postId/decision',
      summary: 'Decide where a request stands, and say why',
      policy: reviewer,
      body: z.object({
        status,
        roadmap: column.nullable().optional(),
        note: z.string().trim().max(2_000).nullable().optional(),
      }),
    },
    async ({ project, param, body, user }) => {
      const post = await feedback.decide(project.id, param('postId'), {
        status: body.status as FeedbackStatus,
        ...(body.roadmap !== undefined ? { roadmap: body.roadmap as RoadmapColumn | null } : {}),
        note: body.note ?? null,
        actor: `user:${user.id}`,
      });
      return { post };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/feedback/:postId/merge',
      summary: 'Merge a request into another one, moving its votes',
      policy: reviewer,
      body: z.object({ into: z.string().min(1) }),
    },
    async ({ project, param, body, user }) => {
      const result = await feedback.merge(project.id, param('postId'), body.into, `user:${user.id}`);
      return result;
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/feedback/:postId/issue',
      summary: 'Open a GitHub issue for a request',
      policy: reviewer,
    },
    async ({ project, param, user }) => ({
      post: await feedback.issues.open(project.id, param('postId'), `user:${user.id}`),
    }),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/feedback/:postId/comments',
      summary: 'The conversation on a request',
      policy: viewer,
    },
    async ({ project, param }) => ({
      comments: await feedback.comments.list(project.id, param('postId'), { includeInternal: true }),
    }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/feedback/:postId/comments',
      summary: 'Add a comment, or an internal note the community cannot see',
      policy: viewer,
      body: z.object({
        body: z.string().trim().min(1).max(10_000),
        /** Only a reviewer may write a note the community cannot see. */
        internal: z.boolean().optional(),
      }),
    },
    async ({ project, param, body, user, role }) => {
      const internal = body.internal === true && role !== 'viewer';
      const comment = await feedback.comments.add({
        projectId: project.id,
        postId: param('postId'),
        author: `user:${user.id}`,
        authorName: user.name,
        body: body.body,
        internal,
      });
      return { comment };
    },
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/feedback/comments/:commentId',
      summary: 'Remove a comment',
      policy: reviewer,
    },
    async ({ project, param }) => ({
      removed: await feedback.comments.remove(project.id, param('commentId')),
    }),
  );

  // ---- roadmap ----------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/roadmap',
      summary: 'What is planned, in progress and shipped',
      policy: viewer,
    },
    async ({ project, user }) => feedback.roadmap.view(project.id, { voter: `user:${user.id}` }),
  );

  // ---- changelog --------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/changelog',
      summary: 'Changelog entries, newest first',
      policy: viewer,
      query: z.object({ status: z.enum(['draft', 'published']).optional() }),
    },
    async ({ project, query }) => ({
      entries: await feedback.changelog.list(project.id, query.status ? { status: query.status } : {}),
    }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changelog',
      summary: 'Write a changelog entry',
      policy: reviewer,
      body: z.object({
        title: z.string().trim().min(4).max(160),
        body: z.string().max(40_000).default(''),
        version: z.string().trim().max(40).nullable().optional(),
        /** The requests this entry answers. */
        postIds: z.array(z.string()).max(100).optional(),
        status: z.enum(['draft', 'published']).optional(),
      }),
    },
    async ({ project, body, user }) => ({
      entry: await feedback.changelog.create({
        projectId: project.id,
        title: body.title,
        body: body.body,
        version: body.version ?? null,
        postIds: body.postIds ?? [],
        ...(body.status ? { status: body.status } : {}),
        createdBy: `user:${user.id}`,
      }),
    }),
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/changelog/:entryId',
      summary: 'One changelog entry',
      policy: viewer,
    },
    async ({ project, param }) => feedback.changelog.get(project.id, param('entryId')),
  );

  api.route(
    {
      method: 'patch',
      path: '/projects/:projectId/changelog/:entryId',
      summary: 'Edit a changelog entry',
      policy: reviewer,
      body: z.object({
        title: z.string().trim().min(4).max(160).optional(),
        body: z.string().max(40_000).optional(),
        version: z.string().trim().max(40).nullable().optional(),
        postIds: z.array(z.string()).max(100).optional(),
      }),
    },
    async ({ project, param, body }) => ({
      entry: await feedback.changelog.update(project.id, param('entryId'), body),
    }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/changelog/:entryId/publish',
      summary: 'Publish an entry, and mark the requests it answers as shipped',
      policy: reviewer,
    },
    async ({ project, param, user }) => ({
      entry: await feedback.changelog.publish(project.id, param('entryId'), `user:${user.id}`),
    }),
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/changelog/:entryId',
      summary: 'Delete a changelog entry',
      policy: reviewer,
    },
    async ({ project, param }) => ({
      removed: await feedback.changelog.remove(project.id, param('entryId')),
    }),
  );
}
