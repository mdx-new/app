/**
 * Turns "who is asking" into "what they may read". This is the only place that creates a
 * Reader for a project, so there is no second path where a rule can be forgotten.
 */
import type { Reader } from '@mdxnew/access-policy';
import type { Identity, TokenPrincipal, User } from '../identity/index.ts';
import type { Organizations, Project, Projects } from '../projects/index.ts';

export interface Caller {
  user: User | null;
  token: TokenPrincipal | null;
  /** True when a valid site-password cookie for this project was presented. */
  password: boolean;
}

export interface ReadingAccess extends Reader {
  /** True when the caller is identified at all (decides "sign in" versus "not found"). */
  identified: boolean;
  member: boolean;
}

export function createAccess(deps: { identity: Identity; organizations: Organizations; projects: Projects }) {
  const { identity, organizations, projects } = deps;

  async function readerFor(project: Project, caller: Caller): Promise<ReadingAccess> {
    const audiences = new Set<string>();

    // A token speaks only for its own project, and only for the audiences it was given.
    if (caller.token) {
      const own = caller.token.projectId === project.id && caller.token.kind === 'read';
      return { all: false, audiences: own ? caller.token.audiences : [], identified: own, member: false };
    }

    const { user } = caller;
    if (user) {
      await organizations.acceptInvitations(user);
      if (await organizations.roleOf(project.orgId, user.id)) {
        return { all: true, audiences: [], identified: true, member: true };
      }
    }

    const grants = await projects.grants(project.id);
    const providers = user ? await identity.providersOf(user.id) : [];
    // Email rules count only for addresses the person has proved they own.
    const email = user?.emailVerified ? user.email : null;
    for (const grant of grants) {
      const matches =
        (grant.kind === 'email' && email === grant.value) ||
        (grant.kind === 'email_domain' && email?.split('@')[1] === grant.value) ||
        (grant.kind === 'idp' && providers.includes(grant.value)) ||
        (grant.kind === 'password' && caller.password);
      if (matches) audiences.add(grant.audience);
    }
    return {
      all: false,
      audiences: [...audiences].sort(),
      identified: Boolean(user) || caller.password,
      member: false,
    };
  }

  /** Whether an address has any reason to receive a sign-in link. */
  async function mayReceiveLink(email: string): Promise<boolean> {
    if (await organizations.isMemberEmail(email)) return true;
    if (await organizations.hasPendingInvitation(email)) return true;
    return projects.hasEmailGrant(email);
  }

  return { readerFor, mayReceiveLink };
}
export type Access = ReturnType<typeof createAccess>;
