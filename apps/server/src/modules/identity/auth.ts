/**
 * Sign-in, built on Better Auth and kept behind this file so nothing else depends on it.
 *
 * Safety choices (architecture/02-technology-selection.md §5):
 *  - sign-in providers come only from the operator's configuration;
 *  - accounts are never linked automatically just because the email matches;
 *  - sign-in links are only emailed to people who already have a reason to sign in,
 *    so the server cannot be used to send mail to strangers;
 *  - no usage data is sent to anyone.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { User } from '@mdxnew/api-contract';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { genericOAuth, magicLink } from 'better-auth/plugins';
import { CLIENT_IP_HEADER } from '../../platform/http/client-ip.ts';
import { newId, newToken, sha256 } from '../../platform/ids.ts';
import type { Platform } from '../../platform/index.ts';

export type { User };

export interface SignInRules {
  /** May a sign-in link be emailed to this address? */
  mayReceiveLink(email: string): Promise<boolean>;
  /** Hostnames of projects with their own domain. */
  projectHosts(): Promise<string[]>;
}

/** Starts with an underscore so it can never collide with a documentation page. */
export const AUTH_PATH = '/_auth';

export function createIdentity(platform: Platform, rules: SignInRules) {
  const { config, database, mailer, log } = platform;
  const docsHost = new URL(config.docsUrl).host;
  const adminHost = new URL(config.adminUrl).host;
  const protocol = config.docsUrl.startsWith('https:') ? ('https' as const) : ('http' as const);
  // Lets server code ask for a sign-in link to hand to the browser instead of emailing it.
  const capture = new AsyncLocalStorage<{ url?: string }>();

  const github = config.oidcProviders.find((p) => p.id === 'github');
  const oidc = config.oidcProviders.filter((p) => p.id !== 'github');

  function build(extraHosts: string[]) {
    return betterAuth({
      appName: 'Docs',
      basePath: AUTH_PATH,
      // Each hostname gets its own host-only cookie; the list stops forged Host headers.
      baseURL: {
        allowedHosts: [adminHost, docsHost, `*.${docsHost}`, ...extraHosts],
        protocol,
        fallback: config.adminUrl,
      },
      secret: config.appSecret,
      database: { db: database.db, type: database.kind },
      telemetry: { enabled: false },
      logger: { level: 'error', log: (level, message) => log[level === 'info' ? 'info' : 'warn'](message) },
      account: { accountLinking: { enabled: false } },
      session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
      advanced: {
        cookiePrefix: 'docs',
        trustedProxyHeaders: config.trustedProxies > 0,
        ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      },
      rateLimit: {
        enabled: true,
        window: 60,
        max: 100,
        customRules: { '/sign-in/magic-link': { window: 60, max: 5 } },
      },
      socialProviders: github
        ? { github: { clientId: github.clientId, clientSecret: github.clientSecret } }
        : {},
      plugins: [
        magicLink({
          expiresIn: 60 * 15,
          storeToken: 'hashed',
          sendMagicLink: async ({ email, url }) => {
            const wanted = capture.getStore();
            if (wanted) {
              wanted.url = url;
              return;
            }
            // The reply to the browser is the same either way, so addresses cannot be probed.
            if (!(await rules.mayReceiveLink(email.toLowerCase()))) return;
            await mailer.send({
              to: email,
              subject: 'Your sign-in link',
              text: `Open this link to sign in. It works once and expires in 15 minutes.\n\n${url}\n\nIf you did not ask for it, ignore this message.`,
            });
          },
        }),
        genericOAuth({
          config: oidc.map((p) => ({
            providerId: p.id,
            discoveryUrl: p.discoveryUrl,
            clientId: p.clientId,
            clientSecret: p.clientSecret,
            scopes: p.scopes,
            pkce: true,
          })),
        }),
      ],
    });
  }

  let hostsKey = '';
  let auth = build([]);

  /** Rebuilds when a project domain is added or removed. */
  async function refreshHosts(): Promise<void> {
    const hosts = (await rules.projectHosts()).sort();
    if (hosts.join(',') === hostsKey) return;
    hostsKey = hosts.join(',');
    auth = build(hosts);
  }

  const toUser = (u: {
    id: string;
    email: string;
    emailVerified: boolean;
    name: string;
    image?: string | null;
  }): User => ({
    id: u.id,
    email: u.email.toLowerCase(),
    emailVerified: u.emailVerified,
    name: u.name,
    image: u.image ?? null,
  });

  return {
    refreshHosts,

    async migrate() {
      const { runMigrations } = await getMigrations(auth.options);
      await runMigrations();
      await refreshHosts();
    },

    handle: (request: Request) => auth.handler(request),

    async userFor(headers: Headers): Promise<User | null> {
      if (!headers.get('cookie')) return null;
      const session = await auth.api.getSession({ headers });
      return session ? toUser(session.user) : null;
    },

    /** Emails a sign-in link, if the address has a reason to receive one. */
    async sendSignInLink(email: string, callbackPath: string, origin: string): Promise<void> {
      await auth.api.signInMagicLink({
        body: { email, callbackURL: callbackPath },
        headers: new Headers({ host: new URL(origin).host, origin }),
      });
    },

    /** Sends the browser to a sign-in provider. Null when no such provider is configured. */
    async startProviderSignIn(id: string, callbackPath: string, request: Request): Promise<Response | null> {
      const provider = config.oidcProviders.find((p) => p.id === id);
      if (!provider) return null;
      const headers = new Headers(request.headers);
      headers.set('origin', new URL(request.url).origin);
      // OIDC providers registered by the plugin are signed in to the same way as GitHub.
      const response = await auth.api.signInSocial({
        body: { provider: provider.id, callbackURL: callbackPath },
        headers,
        asResponse: true,
      });
      const { url } = (await response.json()) as { url?: string };
      if (!url) return null;
      const redirect = new Headers({ location: url, 'cache-control': 'no-store' });
      // The provider's answer is only accepted by the browser that started it.
      for (const cookie of response.headers.getSetCookie()) redirect.append('set-cookie', cookie);
      return new Response(null, { status: 302, headers: redirect });
    },

    /** Ends the session and returns the cookies that clear it in the browser. */
    async signOut(headers: Headers): Promise<string[]> {
      if (!headers.get('cookie')) return [];
      const response = await auth.api.signOut({ headers, asResponse: true });
      return response.headers.getSetCookie();
    },

    /** Sign-in options to show on the sign-in page. */
    methods() {
      return {
        magicLink: mailer.available,
        providers: config.oidcProviders.map((p) => ({ id: p.id, label: p.label, social: p.id === 'github' })),
      };
    },

    /** Which sign-in providers a user has used, for "everyone from this provider" grants. */
    async providersOf(userId: string): Promise<string[]> {
      const context = await auth.$context;
      const accounts = await context.internalAdapter.findAccounts(userId);
      return accounts.map((a) => a.providerId);
    },

    async findByEmail(email: string): Promise<User | null> {
      const context = await auth.$context;
      const found = await context.internalAdapter.findUserByEmail(email.toLowerCase());
      return found ? toUser(found.user) : null;
    },

    async findById(userId: string): Promise<User | null> {
      const context = await auth.$context;
      const user = await context.internalAdapter.findUserById(userId);
      return user ? toUser(user) : null;
    },

    async countUsers(): Promise<number> {
      const row = await database.db
        .selectFrom('user')
        .select((eb) => eb.fn.countAll<number>().as('n'))
        .executeTakeFirstOrThrow();
      return Number(row.n);
    },

    async createUser(input: { email: string; name: string }): Promise<User> {
      const context = await auth.$context;
      const user = await context.internalAdapter.createUser(
        { email: input.email.toLowerCase(), name: input.name, emailVerified: true },
        undefined as never,
      );
      return toUser(user);
    },

    /** A one-time sign-in address, used only to finish first-run setup. */
    async createSignInLink(email: string, callbackPath: string, origin: string): Promise<string> {
      const host = new URL(origin).host;
      const box: { url?: string } = {};
      await capture.run(box, () =>
        auth.api.signInMagicLink({
          body: { email, callbackURL: callbackPath },
          headers: new Headers({ host, origin }),
        }),
      );
      if (!box.url) throw new Error('Could not create a sign-in link');
      return box.url;
    },

    // ---- first-run setup -------------------------------------------------------------

    /** Prints a one-time setup token while no account exists. */
    async prepareSetup(): Promise<string | null> {
      const { db } = database;
      const done = await db
        .selectFrom('setup_token')
        .select('id')
        .where('used_at', 'is not', null)
        .executeTakeFirst();
      if (done) return null;
      const { token, hash } = newToken('setup');
      await db.deleteFrom('setup_token').execute();
      await db
        .insertInto('setup_token')
        .values({ id: newId(), token_hash: hash, created_at: Date.now(), used_at: null })
        .execute();
      return token;
    },

    async needsSetup(): Promise<boolean> {
      const used = await database.db
        .selectFrom('setup_token')
        .select('id')
        .where('used_at', 'is not', null)
        .executeTakeFirst();
      return !used;
    },

    /** Consumes the setup token. Only the first caller succeeds. */
    async useSetupToken(token: string): Promise<boolean> {
      const result = await database.db
        .updateTable('setup_token')
        .set({ used_at: Date.now() })
        .where('token_hash', '=', sha256(token))
        .where('used_at', 'is', null)
        .executeTakeFirst();
      return result.numUpdatedRows === 1n;
    },
  };
}
export type Identity = ReturnType<typeof createIdentity>;
