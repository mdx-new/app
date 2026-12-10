/**
 * The composition root of the modular monolith: the one place where modules are wired to
 * HTTP. Modules never construct each other.
 */
import { bodyLimit } from 'hono/body-limit';
import { accountRoutes } from './http/api/accounts.ts';
import { agentRoutes } from './http/api/agents.ts';
import { assistantRoutes } from './http/api/assistant.ts';
import { editorRoutes } from './http/api/editor.ts';
import { feedbackRoutes } from './http/api/feedback.ts';
import { projectRoutes } from './http/api/projects.ts';
import { repositoryRoutes, WEBHOOK_PATH, webhookRoute } from './http/api/repositories.ts';
import { createBaseApp } from './http/base.ts';
import { API_PREFIX, createApi } from './http/route.ts';
import { ASK_PATH } from './modules/delivery/ask.ts';
import { FEEDBACK_PATH } from './modules/delivery/feedback.ts';
import { SUGGEST_PATH, suggestRoute } from './modules/delivery/suggest.ts';
import { AUTH_PATH } from './modules/identity/auth.ts';
import { withClientIp } from './platform/http/client-ip.ts';
import { forbidden, Problem, problemResponse } from './platform/http/errors.ts';
import { STUDIO_PATH, serveStudio } from './platform/http/studio.ts';
import type { Platform } from './platform/index.ts';
import { createServices } from './services.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function createApp(platform: Platform) {
  const { config } = platform;
  const services = await createServices(platform);
  const app = createBaseApp(platform);
  const adminHost = new URL(config.adminUrl).host;

  // These public paths read a request body before any settings check or rate limit, so each
  // gets a ceiling here, in front of everything that parses it. The sizes are generous beside
  // what the forms allow: a request is at most 20,000 characters, a question 1,000.
  const publicLimits: [string, number, string][] = [
    [ASK_PATH, 64 * 1024, 'That question is too long.'],
    [`${FEEDBACK_PATH}/*`, 256 * 1024, 'That form is too large.'],
    [SUGGEST_PATH, 256 * 1024, 'That suggestion is too large.'],
    ['/_docs/auth/*', 256 * 1024, 'That form is too large.'],
    [`${AUTH_PATH}/*`, 256 * 1024, 'That sign-in request is too large.'],
  ];
  for (const [path, maxSize, message] of publicLimits) {
    app.use(
      path,
      bodyLimit({
        maxSize,
        onError: (c) => problemResponse(c, new Problem(413, 'too_large', message)),
      }),
    );
  }

  // A reader's suggestion is only a proposed change, and the change pipeline belongs to
  // the agents module, so the form is wired here where delivery and agents are both known.
  // It is registered before the middleware below, which hands every other path to delivery.
  suggestRoute(app, {
    platform,
    view: services.view,
    visit: services.delivery.visit,
    ...services.delivery.shared,
    changes: services.agents.changes,
  });

  // Every address except the admin one serves documentation. When both share one address,
  // the management paths (which all start with names no page can have) come first.
  app.use('*', async (c, next) => {
    const { host, pathname } = new URL(c.req.url);
    const management = config.singleOrigin
      ? pathname.startsWith(`${API_PREFIX}/`) ||
        pathname === STUDIO_PATH ||
        pathname.startsWith(`${STUDIO_PATH}/`)
      : host === adminHost;
    if (management || pathname.startsWith(`${AUTH_PATH}/`) || pathname === WEBHOOK_PATH) return next();
    return services.delivery.app.fetch(c.req.raw, c.env);
  });

  app.use(
    `${API_PREFIX}/*`,
    bodyLimit({
      maxSize: 30 * 1024 * 1024,
      onError: () => {
        throw new Problem(413, 'too_large', 'That request is larger than 30 MB.');
      },
    }),
  );

  app.use(`${API_PREFIX}/*`, async (c, next) => {
    const url = new URL(c.req.url);
    // Browsers attach cookies to cross-site requests, so changes must come from our own pages.
    if (!SAFE_METHODS.has(c.req.method) && c.req.header('cookie')) {
      const secFetchSite = c.req.header('sec-fetch-site');
      if (secFetchSite === 'cross-site') {
        throw forbidden('Cross-site requests to the API are not allowed.');
      }
      const origin = c.req.header('origin');
      let originHost: string | null = null;
      if (origin) {
        try {
          originHost = new URL(origin).host;
        } catch {
          originHost = null;
        }
      }
      if (!originHost || originHost !== url.host) {
        throw forbidden('This request did not come from the dashboard.');
      }
    }
    await next();
    c.header('cache-control', 'no-store');
    c.header('cross-origin-resource-policy', 'same-origin');
  });

  app.on(['GET', 'POST'], `${AUTH_PATH}/*`, (c) =>
    services.identity.handle(withClientIp(c, config.trustedProxies)),
  );

  const api = createApi(app, {
    userFor: (headers) => services.identity.userFor(headers),
    orgRole: (orgId, userId) => services.organizations.roleOf(orgId, userId),
    acceptInvitations: (user) => services.organizations.acceptInvitations(user),
    project: (id) => services.projects.get(id),
    token: (header) => services.tokens.verify(header),
    agentToken: async (header) => {
      const agent = await services.agents.tokens.verify(header);
      if (agent) await services.agents.tokens.touch(agent.tokenId);
      return agent;
    },
  });
  accountRoutes(api, services);
  projectRoutes(api, services);
  assistantRoutes(api, services);
  agentRoutes(api, services);
  editorRoutes(api, services);
  feedbackRoutes(api, services);
  repositoryRoutes(api, services);
  webhookRoute(app, services);
  app.get(`${API_PREFIX}/openapi.json`, (c) => c.json(api.openapi()));

  const studio = serveStudio(app, config.studioDir);
  if (!studio.built) platform.log.warn(`The dashboard is not built (looked in ${config.studioDir}).`);
  app.get('/', (c) => c.redirect(`${STUDIO_PATH}/`));

  return { app, api, services };
}
export type App = Awaited<ReturnType<typeof createApp>>;
