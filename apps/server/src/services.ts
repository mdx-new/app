/** Creates the modules and hands each only what it needs. */
import { createProvider } from '@mdxnew/agent-core';
import { type Access, createAccess } from './modules/access/index.ts';
import { type Agents, createAgents } from './modules/agents/index.ts';
import { createAssistant, createAssistantSettings } from './modules/assistant/index.ts';
import { createDelivery, createReading, createSites, type Reading } from './modules/delivery/index.ts';
import { createFeedback } from './modules/feedback/index.ts';
import { createIdentity, createTokens, type Identity, type Tokens } from './modules/identity/index.ts';
import {
  createOrganizations,
  createProjects,
  type Organizations,
  type Project,
  type Projects,
} from './modules/projects/index.ts';
import { createPublishing, PRODUCTION, type Publishing } from './modules/publishing/index.ts';
import { createRepositories, type IssueHooks, type Repositories } from './modules/repositories/index.ts';
import type { Platform } from './platform/index.ts';
import { hit } from './platform/ratelimit.ts';

export interface Services {
  platform: Platform;
  identity: Identity;
  tokens: Tokens;
  organizations: Organizations;
  projects: Projects;
  access: Access;
  publishing: Publishing;
  repositories: Repositories;
  /** The reader assistant: settings, cost, and answering one question. */
  assistant: ReturnType<typeof createAssistant>;
  /** Agent tokens, proposed changes, the audit log and the built-in agent. */
  agents: Agents;
  /** The community feedback board: requests, votes, roadmap, changelogs and analytics. */
  feedback: ReturnType<typeof createFeedback>;
  assistantSettings: ReturnType<typeof createAssistantSettings>;
  /** A published site as one reader may see it. */
  view: Reading;
  delivery: ReturnType<typeof createDelivery>;
  /** The address where readers see a project (or one of its previews). */
  siteUrl(project: Project, environment?: string): Promise<string>;
}

export async function createServices(platform: Platform): Promise<Services> {
  const { db } = platform.database;
  const docs = new URL(platform.config.docsUrl);
  const admin = new URL(platform.config.adminUrl);
  const organizations = createOrganizations(db);
  const projects = createProjects(db, organizations, () => [docs.host, admin.host]);
  const issueHooks: IssueHooks = {};
  let access: Access | undefined;
  const identity = createIdentity(platform, {
    mayReceiveLink: (email) => access!.mayReceiveLink(email),
    projectHosts: () => projects.domains(),
  });
  access = createAccess({ identity, organizations, projects });
  await identity.migrate();

  const tokens = createTokens(db);
  const publishing = createPublishing(platform);
  const view = createReading(platform, publishing);
  const assistantSettings = createAssistantSettings(db, platform.secrets, {
    allowLocal: platform.config.allowLocalRepos,
  });
  const assistant = createAssistant({
    platform,
    view,
    settings: assistantSettings,
    hit: async (key, max, windowMs) => (await hit(db, key, max, windowMs)).allowed,
  });
  async function siteUrl(project: Project, environment = PRODUCTION): Promise<string> {
    if (environment !== PRODUCTION) return `${docs.protocol}//${environment}--${project.slug}.${docs.host}`;
    if (project.domain) return `${docs.protocol}//${project.domain}`;
    const first = await projects.first();
    return first?.id === project.id ? docs.origin : `${docs.protocol}//${project.slug}.${docs.host}`;
  }
  const repositories = createRepositories(
    platform,
    publishing,
    async (projectId, environment) => {
      const project = await projects.get(projectId);
      return project ? siteUrl(project, environment) : platform.config.adminUrl;
    },
    issueHooks,
  );

  // The feedback board opens issues through the same GitHub App, and GitHub tells it back
  // when an issue is closed. The two modules never import each other: this is the one place
  // that knows about both, which is what a composition root is for.
  const feedback = createFeedback({
    platform,
    portFor: (projectId) => repositories.issuePort(projectId),
    boardUrl: async (projectId) => {
      const project = await projects.get(projectId);
      return project ? `${await siteUrl(project)}/_feedback` : `${platform.config.adminUrl}/_studio`;
    },
  });
  issueHooks.onIssue = (event) => feedback.syncIssue(event.projectId, event);

  // The built-in agent uses the same model settings as the reader assistant, so a project
  // configures a model once. It is only offered when the assistant is turned on and has a
  // key, because an agent that cannot call a model would fail on every run. It is built
  // before delivery, which accepts an agent token as a reader credential.
  const agents = createAgents({
    platform,
    repositories,
    modelFor: async (projectId) => {
      const settings = await assistantSettings.get(projectId);
      if (!settings?.enabled) return null;
      const apiKey = await assistantSettings.key(projectId);
      if (!apiKey && settings.provider !== 'openai-compatible') return null;
      return createProvider({
        kind: settings.provider,
        apiKey: apiKey ?? '',
        model: settings.model,
        ...(settings.baseUrl ? { baseUrl: settings.baseUrl } : {}),
      });
    },
  });

  // Delivery serves the pages and the public board, so it is built after both exist.
  const delivery = createDelivery({
    platform,
    identity,
    tokens,
    access,
    projects,
    siteFor: createSites(projects, platform.config.docsUrl),
    view,
    assistant,
    feedback,
    agentTokens: agents.tokens,
  });

  return {
    platform,
    identity,
    tokens,
    organizations,
    projects,
    access,
    publishing,
    repositories,
    assistant,
    assistantSettings,
    agents,
    feedback,
    view,
    delivery,
    siteUrl,
  };
}
