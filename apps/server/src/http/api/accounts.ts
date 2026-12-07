/** Session, first-run setup, organizations, members and invitations. */
import { ROLES } from '@mdxnew/access-policy';
import type { MemberList, SessionInfo } from '@mdxnew/api-contract';
import { z } from 'zod';
import { forbidden, Problem } from '../../platform/http/errors.ts';
import { hit } from '../../platform/ratelimit.ts';
import type { Services } from '../../services.ts';
import type { Api } from '../route.ts';

const email = z.email('Enter a valid email address.').transform((v) => v.toLowerCase());
const role = z.enum(ROLES);
const name = z.string().trim().min(1, 'Enter a name.').max(80);

export function accountRoutes(api: Api, services: Services): void {
  const { identity, organizations, platform } = services;
  const { config, mailer, database } = platform;

  api.route(
    {
      method: 'get',
      path: '/session',
      summary: 'Who is signed in, and what they can see',
      policy: { kind: 'public' },
    },
    async ({ user }): Promise<SessionInfo> => {
      if (user) await organizations.acceptInvitations(user);
      const orgs = user ? await organizations.listFor(user.id) : [];
      return {
        user,
        organizations: orgs,
        canCreateOrganization: orgs.some((o) => o.role === 'owner'),
        needsSetup: await identity.needsSetup(),
        signIn: identity.methods(),
        docsUrl: config.docsUrl,
        adminUrl: config.adminUrl,
      };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/setup',
      summary: 'Create the first owner using the one-time setup token',
      policy: { kind: 'public' },
      body: z.object({ token: z.string().min(1, 'Paste the setup token.'), email, name, organization: name }),
    },
    async ({ body, c }) => {
      // Slow down guessing, even though the token is long and random.
      const limit = await hit(database.db, 'setup', 10, 60_000);
      if (!limit.allowed) throw new Problem(429, 'too_many_requests', 'Too many tries. Wait a minute.');
      if (!(await identity.useSetupToken(body.token))) {
        throw forbidden('That setup token is not valid. Restart the server to print a new one.');
      }
      const user = (await identity.findByEmail(body.email)) ?? (await identity.createUser(body));
      await organizations.create(body.organization, user.id);
      const origin = new URL(c.req.url).origin;
      return { signInUrl: await identity.createSignInLink(user.email, '/_studio/', origin) };
    },
  );

  api.route(
    {
      method: 'post',
      path: '/organizations',
      summary: 'Create another organization',
      policy: { kind: 'user' },
      body: z.object({ name }),
    },
    async ({ user, body }) => {
      // On a self-hosted server, a stranger who signs in must not be able to create spaces.
      if (!(await organizations.ownsAny(user.id)))
        throw forbidden('Only an existing owner can create an organization.');
      return organizations.create(body.name, user.id);
    },
  );

  api.route(
    {
      method: 'patch',
      path: '/organizations/:orgId',
      summary: 'Rename an organization',
      policy: { kind: 'org', role: 'admin' },
      body: z.object({ name }),
    },
    async ({ orgId, body }) => organizations.rename(orgId, body.name),
  );

  api.route(
    {
      method: 'get',
      path: '/organizations/:orgId/members',
      summary: 'Members and pending invitations',
      policy: { kind: 'org', role: 'viewer' },
    },
    async ({ orgId }): Promise<MemberList> => ({
      members: await organizations.members(orgId),
      invitations: await organizations.invitations(orgId),
      canSendMail: mailer.available,
    }),
  );

  api.route(
    {
      method: 'post',
      path: '/organizations/:orgId/invitations',
      summary: 'Invite someone by email',
      policy: { kind: 'org', role: 'admin' },
      body: z.object({ email, role }),
    },
    async ({ orgId, user, role: actorRole, body }) => {
      await organizations.invite(orgId, { id: user.id, role: actorRole }, body.email, body.role);
      let emailed = false;
      if (mailer.available) {
        await mailer.send({
          to: body.email,
          subject: 'You have been invited to a documentation project',
          text: `${user.name || user.email} invited you.\n\nSign in with this email address at ${config.adminUrl}/_studio/ to accept.`,
        });
        emailed = true;
      }
      return { emailed };
    },
  );

  api.route(
    {
      method: 'delete',
      path: '/organizations/:orgId/invitations/:invitationId',
      summary: 'Cancel an invitation',
      policy: { kind: 'org', role: 'admin' },
    },
    async ({ orgId, param }) => organizations.cancelInvitation(orgId, param('invitationId')),
  );

  api.route(
    {
      method: 'patch',
      path: '/organizations/:orgId/members/:userId',
      summary: 'Change a member’s role',
      policy: { kind: 'org', role: 'admin' },
      body: z.object({ role }),
    },
    async ({ orgId, role: actorRole, param, body }) =>
      organizations.setRole(orgId, actorRole, param('userId'), body.role),
  );

  api.route(
    {
      method: 'delete',
      path: '/organizations/:orgId/members/:userId',
      summary: 'Remove a member, or leave',
      policy: { kind: 'org', role: 'viewer' },
    },
    async ({ orgId, user, role: actorRole, param }) =>
      organizations.removeMember(orgId, { id: user.id, role: actorRole }, param('userId')),
  );
}
