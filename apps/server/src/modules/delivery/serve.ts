/**
 * Serves published documentation. Nothing here compiles or runs content: pages were
 * built beforehand, and this code only decides who may receive which stored file.
 */

import { themeSchema } from '@mdxnew/content-model';
import { matchRedirect } from '@mdxnew/engine';
import { fillChrome } from '@mdxnew/renderer';
import { siteCss } from '@mdxnew/theme';
import { type Context, Hono } from 'hono';
import { compress } from 'hono/compress';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { clientIp, withClientIp } from '../../platform/http/client-ip.ts';
import type { Platform } from '../../platform/index.ts';
import { hit } from '../../platform/ratelimit.ts';
import { checkPassword } from '../../platform/secrets.ts';
import type { Access, ReadingAccess } from '../access/index.ts';
import { type AgentTokens, allows, createAgentReport } from '../agents/index.ts';
import type { Assistant } from '../assistant/index.ts';
import type { Feedback } from '../feedback/index.ts';
import type { Identity, Tokens } from '../identity/index.ts';
import type { Projects } from '../projects/index.ts';
import { PRODUCTION } from '../publishing/index.ts';
import { askRoute } from './ask.ts';
import { feedbackRoute } from './feedback.ts';
import { GATE_CSP, messagePage, type PageLook, signInPage } from './gate.ts';
import { mcpRoute } from './mcp.ts';
import type { createSites, Site } from './sites.ts';
import type { Reading, SiteView } from './view.ts';

const PASSWORD_COOKIE = 'docs_pw';
const PASSWORD_DAYS = 14;

export interface DeliveryDependencies {
  platform: Platform;
  identity: Identity;
  tokens: Tokens;
  access: Access;
  projects: Projects;
  siteFor: ReturnType<typeof createSites>;
  view: Reading;
  assistant: Assistant;
  feedback: Feedback;
  /** The tokens agents use, so an MCP client can read with one instead of a cookie. */
  agentTokens: AgentTokens;
}

export interface Visit {
  site: Site;
  reader: ReadingAccess;
  /** The agent token that is reading, when an agent is. Never a person's identity. */
  agentTokenId?: string;
}

export function createDelivery(deps: DeliveryDependencies) {
  const { platform, identity, tokens, access, projects, siteFor, view, assistant, feedback, agentTokens } =
    deps;
  const { config, secrets, database } = platform;
  const secure = config.docsUrl.startsWith('https:');
  let defaultCss: string | undefined;

  // What agents read through MCP is written down for the dashboard's report. A failed
  // write is logged, never shown to the agent whose call it was.
  const ledger = createAgentReport(database.db, {
    onError: (error) => platform.log.error({ err: error }, 'An MCP call could not be recorded'),
  });

  /** Who is asking, for one project. */
  async function visit(c: Context): Promise<Visit | 'unknown-site' | 'bad-token'> {
    const url = new URL(c.req.url);
    const site = await siteFor(url.host);
    if (!site) return 'unknown-site';
    const authorization = c.req.header('authorization');
    let token = null;
    let agent = null;
    if (authorization?.startsWith('Bearer ')) {
      // Two kinds of machine credential: a project's deploy/read token, or an agent's.
      token = await tokens.verify(authorization);
      if (!token) agent = await agentTokens.verify(authorization);
      if (!token && !agent) return 'bad-token';
    }
    // An agent token speaks only for its own project. It was made by that project's
    // admin, so with the read scope it reads everything, like a member would.
    if (agent) {
      const allowed = agent.projectId === site.project.id && allows(agent.scopes, 'read');
      await agentTokens.touch(agent.tokenId);
      return {
        site,
        reader: { all: allowed, audiences: [], identified: allowed, member: allowed },
        agentTokenId: agent.tokenId,
      };
    }
    const reader = await access.readerFor(site.project, {
      token,
      user: token ? null : await identity.userFor(c.req.raw.headers),
      password: token ? false : await hasPasswordCookie(c, site.project.id),
    });
    return { site, reader };
  }

  async function hasPasswordCookie(c: Context, projectId: string): Promise<boolean> {
    const value = getCookie(c, PASSWORD_COOKIE);
    const payload = value ? secrets.verify(value) : null;
    if (!payload) return false;
    const [project, version, expires] = payload.split(':');
    const password = await projects.passwordHash(projectId);
    // Changing the password signs out everyone who used the old one.
    return project === projectId && password?.updatedAt === Number(version) && Date.now() < Number(expires);
  }

  /** Previews are for the people working on the docs. */
  const mayEnter = ({ site, reader }: Visit) => site.environment === PRODUCTION || reader.member;

  async function lookFor(site: Site | null): Promise<PageLook> {
    // Only public files are used, so an anonymous view is enough.
    const published = site
      ? await view(site.project.id, site.environment, { all: false, audiences: [] })
      : null;
    const base = published?.manifest.basePath.replace(/\/$/, '') ?? '';
    const find = (pattern: RegExp) => published?.manifest.files.find((f) => pattern.test(f.path))?.path;
    const css = find(/^\/_docs\/site\.\w+\.css$/);
    const theme = find(/^\/_docs\/theme\.\w+\.js$/);
    return {
      siteName: published?.manifest.name ?? site?.project.name ?? 'Documentation',
      css: [css ? base + css : '/_docs/gate.css'],
      themeScript: theme ? base + theme : undefined,
    };
  }

  function html(c: Context, body: string, status: 200 | 401 | 404 | 429, csp = GATE_CSP) {
    c.header('content-security-policy', csp);
    c.header('cache-control', 'private, no-store');
    return c.html(body, status);
  }

  /** The same answer for "does not exist" and "not allowed", so neither can be told apart. */
  async function nothingHere(c: Context, current: Visit, published: SiteView | null, next: string) {
    const gated = !mayEnter(current) || published?.manifest.restricted;
    if (gated && !current.reader.identified) {
      return html(c, await gate(current.site, next), 401);
    }
    const look = await lookFor(current.site);
    const missing = mayEnter(current) ? published?.file('/404.html') : undefined;
    if (published && missing) {
      const page = (await published.read(missing.hash)).toString('utf8');
      const filled = fillChrome(page, {
        nav: published.nav(published.manifest.defaultVersion),
        route: '/404',
        basePath: published.manifest.basePath,
      });
      return html(c, filled, 404, pageCsp(published.manifest.csp));
    }
    return html(
      c,
      messagePage(look, 'Page not found', 'There is no page at this address.', ['/', 'Go to the home page']),
      404,
    );
  }

  async function gate(site: Site, next: string, error?: string): Promise<string> {
    const methods = identity.methods();
    const grants = await projects.grants(site.project.id);
    return signInPage(await lookFor(site), {
      next,
      error,
      password:
        grants.some((g) => g.kind === 'password') && Boolean(await projects.passwordHash(site.project.id)),
      magicLink: methods.magicLink,
      providers: methods.providers,
    });
  }

  const pageCsp = (csp: string) => `${csp || "default-src 'self'"}; frame-ancestors 'self'`;

  const app = new Hono();
  app.use('*', compress());
  app.use('*', async (c, next) => {
    await next();
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'strict-origin-when-cross-origin');
    if (secure) c.header('strict-transport-security', 'max-age=31536000');
  });

  // ---- signing in ----------------------------------------------------------------------

  app.get('/_docs/gate.css', (c) => {
    defaultCss ??= siteCss(themeSchema.parse({}));
    return c.body(defaultCss, 200, {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'public, max-age=300',
    });
  });

  /** Only our own pages may submit these forms, and "next" must stay on this site. */
  async function form(c: Context) {
    const origin = c.req.header('origin');
    if (origin && new URL(origin).host !== new URL(c.req.url).host) return null;
    const site = await siteFor(new URL(c.req.url).host);
    if (!site) return null;
    const body = await c.req.parseBody();
    const field = (name: string) => (typeof body[name] === 'string' ? (body[name] as string) : '');
    return { site, field, next: localPath(field('next')) };
  }

  async function limited(c: Context, kind: string, max: number): Promise<boolean> {
    const key = `${kind}:${clientIp(c, config.trustedProxies)}`;
    return !(await hit(database.db, key, max, 10 * 60 * 1000)).allowed;
  }

  const tooMany = async (c: Context, site: Site) =>
    html(c, messagePage(await lookFor(site), 'Too many tries', 'Wait ten minutes, then try again.'), 429);

  app.post('/_docs/auth/password', async (c) => {
    const input = await form(c);
    if (!input) return c.text('Bad request', 400);
    const { site, field, next } = input;
    if (await limited(c, `password:${site.project.id}`, 10)) return tooMany(c, site);
    const password = await projects.passwordHash(site.project.id);
    if (!password || !(await checkPassword(field('password'), password.hash))) {
      return html(c, await gate(site, next, 'That password is not right.'), 401);
    }
    const expires = Date.now() + PASSWORD_DAYS * 86_400_000;
    setCookie(c, PASSWORD_COOKIE, secrets.sign(`${site.project.id}:${password.updatedAt}:${expires}`), {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: PASSWORD_DAYS * 86_400,
    });
    return c.redirect(next, 303);
  });

  app.post('/_docs/auth/link', async (c) => {
    const input = await form(c);
    if (!input) return c.text('Bad request', 400);
    const { site, field, next } = input;
    if (await limited(c, 'link', 10)) return tooMany(c, site);
    const url = new URL(c.req.url);
    const email = field('email').trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+$/.test(email)) await identity.sendSignInLink(email, next, url.origin);
    // The same answer whether or not a mail was sent, so addresses cannot be probed.
    return html(
      c,
      messagePage(
        await lookFor(site),
        'Check your email',
        'If that address has access, a sign-in link is on its way. It works once and expires in 15 minutes.',
      ),
      200,
    );
  });

  app.get('/_docs/auth/provider/:id', async (c) => {
    const response = await identity.startProviderSignIn(
      c.req.param('id'),
      localPath(c.req.query('next') ?? '/'),
      withClientIp(c, config.trustedProxies),
    );
    return response ?? c.text('That sign-in method is not set up.', 404);
  });

  app.post('/_docs/auth/sign-out', async (c) => {
    const input = await form(c);
    if (!input) return c.text('Bad request', 400);
    for (const cookie of await identity.signOut(c.req.raw.headers))
      c.header('set-cookie', cookie, { append: true });
    deleteCookie(c, PASSWORD_COOKIE, { path: '/' });
    return c.redirect(input.next, 303);
  });

  // ---- content -------------------------------------------------------------------------

  // The agent-facing server. Registered before the page routes so /_mcp is never a page.
  mcpRoute(app, { view, visit, mayEnter, limited, ledger });

  // The reader assistant, also before the page routes so /_ask is never a page.
  askRoute(app, { platform, assistant, visit, mayEnter });

  // The community feedback board, at /_feedback. Registered before the page routes for the
  // same reason: an underscore path can never be a documentation page.
  feedbackRoute(app, { platform, feedback, identity, visit, mayEnter, limited, lookFor });

  app.on(['GET', 'HEAD'], '*', async (c) => {
    const url = new URL(c.req.url);
    const current = await visit(c);
    if (current === 'bad-token')
      return c.json({ title: 'invalid_token', status: 401, detail: 'That token is not valid.' }, 401);
    if (current === 'unknown-site') {
      return html(
        c,
        messagePage(
          await lookFor(null),
          'No documentation here',
          'This address is not connected to a project.',
        ),
        404,
      );
    }

    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return c.text('Bad address', 400);
    }
    const next = localPath(url.pathname + url.search);

    // An anonymous view still holds the public files, which the sign-in page needs.
    const published = await view(current.site.project.id, current.site.environment, current.reader);
    if (!published) {
      return html(
        c,
        messagePage(
          await lookFor(current.site),
          'Nothing published yet',
          'This documentation has not been published.',
        ),
        404,
      );
    }
    const { manifest } = published;

    const base = manifest.basePath.replace(/\/$/, '');
    if (base) {
      if (pathname === '/') return c.redirect(`${base}/`, 302);
      if (pathname !== base && !pathname.startsWith(`${base}/`))
        return nothingHere(c, current, published, next);
      pathname = pathname.slice(base.length) || '/';
    }
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

    // The stylesheet, scripts and fonts are the same for everyone and hold no content.
    const isShared = path.startsWith('/_docs/');
    if (!mayEnter(current) && !isShared) return nothingHere(c, current, published, next);
    if (current.site.environment !== PRODUCTION) c.header('x-robots-tag', 'noindex');

    if (path === '/_search') {
      const version = url.searchParams.get('version') ?? manifest.defaultVersion;
      if (version !== 'all' && !manifest.versions.some((v) => v.id === version))
        return c.json({ title: 'unknown_version', status: 400, detail: 'There is no such version.' }, 400);
      const found = await published.search(url.searchParams.get('q') ?? '', {
        version,
        tag: url.searchParams.get('tag') ?? undefined,
      });
      c.header('cache-control', 'private, no-store');
      return c.json(found);
    }

    const target = matchRedirect(manifest.redirects, path);
    if (target) return c.redirect(target.startsWith('/') ? base + target : target, 301);

    const send = (body: string | Buffer, type: string, options: { hash?: string; personal: boolean }) => {
      c.header('content-type', type);
      c.header(
        'cache-control',
        options.personal
          ? 'private, no-store'
          : path.startsWith('/_docs/') && /\.[0-9a-f]{10}\./.test(path)
            ? 'public, max-age=31536000, immutable'
            : 'public, max-age=0, must-revalidate',
      );
      if (options.hash && !options.personal) {
        const tag = `"${options.hash.slice(0, 32)}"`;
        c.header('etag', tag);
        if (c.req.header('if-none-match')?.includes(tag)) return c.body(null, 304);
      }
      return c.body(typeof body === 'string' ? body : new Uint8Array(body));
    };
    // Anything on a site with private content may differ between readers.
    const personal = manifest.restricted || current.site.environment !== PRODUCTION;

    const agents = /^(?:\/([^/]+))?\/(llms|llms-full)\.txt$/.exec(path);
    if (agents && personal) {
      const version = agents[1] ?? manifest.defaultVersion;
      if (!manifest.versions.some((v) => v.id === version)) return nothingHere(c, current, published, next);
      const origin = url.origin;
      const text =
        agents[2] === 'llms' ? published.llms(version, origin) : await published.llmsFull(version, origin);
      return send(text, 'text/plain; charset=utf-8', { personal: true });
    }

    const wantsMarkdown = path.endsWith('.md') || c.req.header('accept')?.includes('text/markdown');
    const route = path.endsWith('.md') ? path.slice(0, -3).replace(/^\/index$/, '/') : path;
    const page = published.page(route);
    if (page) {
      c.header('vary', 'Accept');
      if (wantsMarkdown) {
        const markdown = await published.markdown(page);
        return send(markdown, 'text/markdown; charset=utf-8', { personal });
      }
      let body = await published.html(page);
      if (manifest.restricted) {
        body = fillChrome(body, {
          nav: published.nav(page.version),
          route: page.route,
          basePath: manifest.basePath,
        });
      }
      c.header('content-security-policy', pageCsp(manifest.csp));
      const hash = page.variants.public?.html;
      return send(body, 'text/html; charset=utf-8', { hash, personal });
    }

    const file = published.file(path);
    if (file && path !== '/404.html') {
      // Uploaded SVG and HTML can never act as part of the site.
      if (/svg|html/.test(file.type))
        c.header('content-security-policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
      return send(await published.read(file.hash), file.type, {
        hash: file.hash,
        personal: file.access.length > 0,
      });
    }

    return nothingHere(c, current, published, next);
  });

  app.all('*', (c) => c.text('Method not allowed', 405));

  return {
    app,
    visit,
    /**
     * The checks a public form shares with a page: who may enter, the site's look, the rate
     * limit, and the answer a missing page gets. The suggestion form is registered by the
     * composition root, because turning it into a proposal needs the change pipeline, which
     * delivery does not own.
     */
    shared: { mayEnter, lookFor, limited, nothingHere },
  };
}

/** Keeps "return here afterwards" addresses on this site. */
export function localPath(value: string): string {
  return /^\/(?![/\\])[^\s\\]*$/.test(value) && value.length <= 2000 ? value : '/';
}
