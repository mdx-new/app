/** The connected repository, its builds, and the messages GitHub sends us. */
import type { Build, BuildDetail, GitHubChoices, RepositorySettings } from '@mdxnew/api-contract';
import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { forbidden, invalid, Problem } from '../../platform/http/errors.ts';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';
import { actorNames } from './actors.ts';

export const WEBHOOK_PATH = '/_webhooks/github';

const branch = z.string().trim().min(1, 'Enter a branch name.').max(200);
const docsRoot = z.string().max(300).default('');
const connection = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('github'),
    installationId: z.string().regex(/^\d+$/, 'Choose an installation.'),
    repository: z.string().trim().min(3, 'Choose a repository.').max(200),
    branch,
    docsRoot,
  }),
  z.object({
    provider: z.literal('generic'),
    remote: z.string().trim().min(1, 'Enter the repository address.').max(500),
    token: z.string().max(500).optional(),
    branch,
    docsRoot,
  }),
]);

export function repositoryRoutes(api: Api, services: Services): void {
  const { repositories, organizations, platform } = services;
  const { connections, builds } = repositories;
  const viewer = { kind: 'project', role: 'viewer' } as const;
  const admin = { kind: 'project', role: 'admin' } as const;

  /**
   * The GitHub App can read every repository it was installed on, whoever installed it.
   * So only the organization that runs this server may choose from them.
   */
  const mayUseGitHub = async (orgId: string) => (await organizations.first())?.id === orgId;
  const requireGitHub = async (orgId: string) => {
    if (!(await mayUseGitHub(orgId))) {
      throw forbidden('Only the organization that set up this server can use its GitHub App.');
    }
  };

  api.route(
    {
      method: 'get',
      path: '/organizations/:orgId/github',
      summary: 'Repositories the GitHub App can read',
      policy: { kind: 'org', role: 'admin' },
    },
    async ({ orgId }): Promise<GitHubChoices> => {
      await requireGitHub(orgId);
      return connections.choices();
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/repository',
      summary: 'The connected repository',
      policy: viewer,
    },
    async ({ project }): Promise<RepositorySettings> => ({
      repository: await connections.get(project.id),
      github: {
        configured: repositories.githubConfigured,
        allowed: repositories.githubConfigured && (await mayUseGitHub(project.orgId)),
        webhookUrl: `${platform.config.adminUrl}${WEBHOOK_PATH}`,
      },
    }),
  );

  api.route(
    {
      method: 'put',
      path: '/projects/:projectId/repository',
      summary: 'Connect a repository and build it',
      policy: admin,
      body: connection,
    },
    async ({ project, user, body }) => {
      if (body.provider === 'github') await requireGitHub(project.orgId);
      await connections.connect(project.id, body);
      await builds.queue(project.id, { environment: 'production', branch: body.branch, createdBy: user.id });
    },
  );

  api.route(
    {
      method: 'delete',
      path: '/projects/:projectId/repository',
      summary: 'Disconnect the repository. Published pages stay.',
      policy: admin,
    },
    async ({ project }) => repositories.disconnect(project.id),
  );

  api.route(
    { method: 'get', path: '/projects/:projectId/builds', summary: 'Recent server builds', policy: viewer },
    async ({ project }): Promise<{ builds: Build[] }> => {
      const list = await builds.list(project.id);
      const nameOf = await actorNames(
        services,
        project.id,
        list.map((b) => b.createdBy),
      );
      return { builds: list.map(({ createdBy, ...b }) => ({ ...b, createdByName: nameOf(createdBy) })) };
    },
  );

  api.route(
    {
      method: 'get',
      path: '/projects/:projectId/builds/:buildId',
      summary: 'One build and its log',
      policy: viewer,
    },
    async ({ project, param }): Promise<BuildDetail> => {
      const { createdBy, ...build } = await builds.detail(project.id, param('buildId'));
      const nameOf = await actorNames(services, project.id, [createdBy]);
      return { ...build, createdByName: nameOf(createdBy) };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/projects/:projectId/builds',
      summary: 'Build and publish the newest commit (a person, reviewer or higher)',
      policy: { kind: 'project', role: 'reviewer' },
    },
    async ({ project, user }) => {
      const repository = await connections.get(project.id);
      if (!repository) throw new Problem(409, 'no_repository', 'Connect a repository first.');
      return {
        id: await builds.queue(project.id, {
          environment: 'production',
          branch: repository.branch,
          createdBy: user.id,
        }),
      };
    },
  );
}

/** GitHub cannot sign in, so each message proves itself with a signature instead. */
export function webhookRoute(app: Hono, services: Services): void {
  const { repositories } = services;
  app.post(
    WEBHOOK_PATH,
    bodyLimit({
      maxSize: 25 * 1024 * 1024,
      onError: () => {
        throw new Problem(413, 'too_large', 'That message is too large.');
      },
    }),
    async (c) => {
      const body = Buffer.from(await c.req.arrayBuffer());
      if (!repositories.isFromGitHub(body, c.req.header('x-hub-signature-256'))) {
        throw new Problem(401, 'bad_signature', 'The signature does not match.');
      }
      const event = c.req.header('x-github-event');
      const delivery = c.req.header('x-github-delivery');
      if (!event || !delivery) throw invalid('This is not a GitHub webhook.');
      let payload: unknown;
      try {
        payload = JSON.parse(body.toString('utf8'));
      } catch {
        throw invalid('The message is not JSON. Set the webhook content type to application/json.');
      }
      return c.json({ result: await repositories.webhooks.receive(event, delivery, payload) }, 202);
    },
  );
}
