/** Projects, reader access, tokens, builds being uploaded, releases and rollback. */
import type { AccessSettings, NewToken, PageList, ProjectDetail, ReleaseList } from '@mdxnew/api-contract';
import { z } from 'zod';
import { invalid, notFound } from '../../platform/http/errors.ts';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';
import { actorNames } from './actors.ts';

const name = z.string().trim().min(1, 'Enter a name.').max(80);
const audience = z
  .string()
  .trim()
  .regex(/^[a-z0-9][a-z0-9_-]*$/i, 'Use letters, numbers, dashes or underscores.');
const environment = z.string().default('production');

export function projectRoutes(api: Api, services: Services): void {
  const { projects, publishing, tokens, platform } = services;
  const viewer = { kind: 'project', role: 'viewer' } as const;
  const reviewer = { kind: 'project', role: 'reviewer' } as const;
  const admin = { kind: 'project', role: 'admin' } as const;

  api.route(
    {
      method: 'get',
      path: '/organizations/:orgId/projects',
      summary: 'Projects',
      policy: { kind: 'org', role: 'viewer' },
    },
    async ({ orgId }) => ({ projects: await projects.listFor(orgId) }),
  );

  api.route(
    {
      method: 'post',
      path: '/organizations/:orgId/projects',
      summary: 'Create a project',
      policy: { kind: 'org', role: 'admin' },
      body: z.object({ name }),
    },
    async ({ orgId, body }) => projects.create(orgId, body.name),
  );

  api.route(
    { method: 'get', path: '/projects/:projectId', summary: 'One project and what is live', policy: viewer },
    async ({ project, role }): Promise<ProjectDetail> => {
      const environments = await publishing.environments(project.id);
      return {
        project,
        role,
        environments: await Promise.all(
          environments.map(async (e) => ({ ...e, url: await services.siteUrl(project, e.name) })),
        ),
        siteUrl: await services.siteUrl(project),
      };
    },
  );

  api.route(
    {
      method: 'patch',
      path: '/projects/:projectId',
      summary: 'Rename a project or set its domain',
      policy: admin,
      body: z.object({ name: name.optional(), domain: z.string().nullable().optional() }),
    },
    async ({ project, body }) => {
      await projects.update(project.id, body);
      if (body.domain !== undefined) await services.identity.refreshHosts();
    },
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId',
      summary: 'Delete a project. The files in your repository are not touched.',
      policy: { kind: 'project', role: 'owner' },
      body: z.object({ confirmName: z.string() }),
    },
    async ({ project, body }) => {
      if (body.confirmName !== project.name) throw invalid('Type the project name exactly to delete it.');
      await services.repositories.disconnect(project.id);
      await projects.remove(project.id);
      await services.identity.refreshHosts();
    },
  );

  // ---- reader access -------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/access',
      summary: 'Who may read restricted pages',
      policy: admin,
    },
    async ({ project }): Promise<AccessSettings> => {
      const live = await publishing.current(project.id);
      return {
        audiences: live?.manifest.audiences ?? [],
        grants: await projects.grants(project.id),
        hasPassword: Boolean(await projects.passwordHash(project.id)),
      };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/access/grants',
      summary: 'Give an email, domain, sign-in provider or the site password an audience',
      policy: admin,
      body: z.object({
        audience,
        kind: z.enum(['email', 'email_domain', 'idp', 'password']),
        value: z.string().default(''),
      }),
    },
    async ({ project, body }) => projects.addGrant(project.id, body),
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/access/grants/:grantId',
      summary: 'Remove a grant',
      policy: admin,
    },
    async ({ project, param }) => projects.removeGrant(project.id, param('grantId')),
  );

  api.route(
    {
      method: 'put',
      path: '/projects/:projectId/access/password',
      summary: 'Set or remove the shared site password',
      policy: admin,
      body: z.object({ password: z.string().min(8, 'Use at least 8 characters.').max(200).nullable() }),
    },
    async ({ project, body }) => projects.setPassword(project.id, body.password),
  );

  // ---- tokens --------------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/tokens',
      summary: 'Tokens (never their secret value)',
      policy: admin,
    },
    async ({ project }) => ({ tokens: await tokens.list(project.id) }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/tokens',
      summary: 'Create a token. Its value is shown only once.',
      policy: admin,
      body: z.object({
        name,
        kind: z.enum(['deploy', 'read']),
        audiences: z.array(audience).default([]),
        expiresInDays: z.int().min(1).max(730).optional(),
      }),
    },
    async ({ project, user, body }): Promise<NewToken> =>
      tokens.create({
        projectId: project.id,
        name: body.name,
        kind: body.kind,
        audiences: body.kind === 'read' ? body.audiences : [],
        createdBy: user.id,
        expiresAt: body.expiresInDays ? Date.now() + body.expiresInDays * 86_400_000 : null,
      }),
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/tokens/:tokenId',
      summary: 'Revoke a token',
      policy: admin,
    },
    async ({ project, param }) => {
      if (!(await tokens.revoke(project.id, param('tokenId')))) throw notFound('That token');
    },
  );

  // ---- receiving builds ----------------------------------------------------------------

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/ingest',
      summary: 'Start uploading a build; the reply lists the files the server still needs',
      policy: { kind: 'deploy' },
      body: z.object({ environment, manifest: z.unknown() }),
    },
    async ({ project, actor, body }) =>
      publishing.startUpload(project.id, {
        environment: body.environment,
        manifest: body.manifest,
        createdBy: actor,
      }),
  );

  api.route(
    {
      method: 'put',
      path: '/projects/:projectId/ingest/:uploadId/files/:hash',
      summary: 'Upload one file of a build (raw bytes)',
      policy: { kind: 'deploy' },
    },
    async ({ project, param, c }) => {
      const content = Buffer.from(await c.req.arrayBuffer());
      await publishing.upload(project.id, param('uploadId'), param('hash'), content);
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/ingest/:uploadId/commit',
      summary: 'Finish the upload and publish it to its environment',
      policy: { kind: 'deploy' },
    },
    async ({ project, param }) => {
      const result = await publishing.commitUpload(project.id, param('uploadId'), { source: 'ci' });
      platform.log.info({ project: project.slug, ...result }, 'release published');
      return { ...result, url: await services.siteUrl(project, result.environment) };
    },
  );

  // ---- releases ------------------------------------------------------------------------

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/releases',
      summary: 'Releases, environments and history',
      policy: viewer,
      query: z.object({ environment }),
    },
    async ({ project, query }): Promise<ReleaseList> => {
      const releases = await publishing.releases(project.id);
      const history = await publishing.history(project.id, query.environment);
      const nameOf = await actorNames(services, project.id, [
        ...releases.map((r) => r.createdBy),
        ...history.map((h) => h.actor),
      ]);
      return {
        releases: releases.map((r) => ({ ...r, createdByName: nameOf(r.createdBy) })),
        environments: await publishing.environments(project.id),
        history: history.map((h) => ({ ...h, actorName: nameOf(h.actor) })),
      };
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/pages',
      summary: 'Pages in the live release',
      policy: viewer,
      query: z.object({ environment }),
    },
    async ({ project, query }): Promise<PageList> => ({
      pages: await publishing.pages(project.id, query.environment),
      basePath: await publishing.basePath(project.id, query.environment),
    }),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/environments/:environment/publish',
      summary: 'Point an environment at a release (a person, reviewer or higher)',
      policy: reviewer,
      body: z.object({ releaseId: z.string() }),
    },
    async ({ project, param, user, body }) =>
      publishing.publish(project.id, param('environment'), body.releaseId, user.id),
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/environments/:environment/rollback',
      summary: 'Restore an earlier release (a person, reviewer or higher)',
      policy: reviewer,
      body: z.object({ releaseId: z.string(), confirmAccessChanges: z.boolean().default(false) }),
    },
    async ({ project, param, user, body }) =>
      publishing.rollback(
        project.id,
        param('environment'),
        body.releaseId,
        user.id,
        body.confirmAccessChanges,
      ),
  );
}
