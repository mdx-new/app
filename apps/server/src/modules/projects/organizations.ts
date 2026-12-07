/** Organizations, their members and pending invitations. */
import { canAssignRole, type Role } from '@mdxnew/access-policy';
import type { Organization } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { conflict, forbidden, notFound } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';

const INVITATION_MS = 14 * 24 * 60 * 60 * 1000;

export type { Organization };

export function slugify(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'docs'
  );
}

export function createOrganizations(db: Db) {
  async function freeSlug(table: 'organization' | 'project', name: string): Promise<string> {
    const base = slugify(name);
    for (let n = 1; ; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      const taken = await db.selectFrom(table).select('id').where('slug', '=', slug).executeTakeFirst();
      if (!taken) return slug;
    }
  }

  async function roleOf(orgId: string, userId: string): Promise<Role | null> {
    const row = await db
      .selectFrom('org_member')
      .select('role')
      .where('org_id', '=', orgId)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row?.role ?? null;
  }

  async function ownerCount(orgId: string): Promise<number> {
    const rows = await db
      .selectFrom('org_member')
      .select('user_id')
      .where('org_id', '=', orgId)
      .where('role', '=', 'owner')
      .execute();
    return rows.length;
  }

  return {
    freeSlug,
    roleOf,

    async create(name: string, ownerId: string): Promise<Organization> {
      const org = { id: newId(), name, slug: await freeSlug('organization', name) };
      await db.transaction().execute(async (trx) => {
        await trx
          .insertInto('organization')
          .values({ ...org, created_at: Date.now() })
          .execute();
        await trx
          .insertInto('org_member')
          .values({ org_id: org.id, user_id: ownerId, role: 'owner', created_at: Date.now() })
          .execute();
      });
      return org;
    },

    async listFor(userId: string): Promise<(Organization & { role: Role })[]> {
      return db
        .selectFrom('org_member')
        .innerJoin('organization', 'organization.id', 'org_member.org_id')
        .select(['organization.id', 'organization.slug', 'organization.name', 'org_member.role'])
        .where('org_member.user_id', '=', userId)
        .orderBy('organization.name')
        .execute();
    },

    /** The organization made at setup: the people who run this server. */
    async first(): Promise<Organization | null> {
      const row = await db
        .selectFrom('organization')
        .select(['id', 'slug', 'name'])
        .orderBy('created_at')
        .orderBy('id')
        .limit(1)
        .executeTakeFirst();
      return row ?? null;
    },

    async ownsAny(userId: string): Promise<boolean> {
      const row = await db
        .selectFrom('org_member')
        .select('org_id')
        .where('user_id', '=', userId)
        .where('role', '=', 'owner')
        .executeTakeFirst();
      return Boolean(row);
    },

    async rename(orgId: string, name: string): Promise<void> {
      await db.updateTable('organization').set({ name }).where('id', '=', orgId).execute();
    },

    async members(orgId: string) {
      return db
        .selectFrom('org_member')
        .innerJoin('user', 'user.id', 'org_member.user_id')
        .select(['org_member.user_id as userId', 'org_member.role', 'user.email', 'user.name', 'user.image'])
        .where('org_member.org_id', '=', orgId)
        .orderBy('user.email')
        .execute();
    },

    async invitations(orgId: string) {
      return db
        .selectFrom('invitation')
        .select(['id', 'email', 'role', 'created_at as createdAt', 'expires_at as expiresAt'])
        .where('org_id', '=', orgId)
        .where('accepted_at', 'is', null)
        .where('expires_at', '>', Date.now())
        .orderBy('email')
        .execute();
    },

    async invite(orgId: string, actor: { id: string; role: Role }, email: string, role: Role): Promise<void> {
      if (!canAssignRole(actor.role, null, role))
        throw forbidden('You cannot give a role stronger than yours.');
      const address = email.toLowerCase();
      const member = await db
        .selectFrom('org_member')
        .innerJoin('user', 'user.id', 'org_member.user_id')
        .select('user.id')
        .where('org_member.org_id', '=', orgId)
        .where('user.email', '=', address)
        .executeTakeFirst();
      if (member) throw conflict(`${address} is already a member.`);
      const now = Date.now();
      await db
        .insertInto('invitation')
        .values({
          id: newId(),
          org_id: orgId,
          email: address,
          role,
          invited_by: actor.id,
          created_at: now,
          expires_at: now + INVITATION_MS,
          accepted_at: null,
        })
        .onConflict((c) =>
          c
            .columns(['org_id', 'email'])
            .doUpdateSet({ role, invited_by: actor.id, expires_at: now + INVITATION_MS, accepted_at: null }),
        )
        .execute();
    },

    async cancelInvitation(orgId: string, invitationId: string): Promise<void> {
      await db.deleteFrom('invitation').where('org_id', '=', orgId).where('id', '=', invitationId).execute();
    },

    async hasPendingInvitation(email: string): Promise<boolean> {
      const row = await db
        .selectFrom('invitation')
        .select('id')
        .where('email', '=', email)
        .where('accepted_at', 'is', null)
        .where('expires_at', '>', Date.now())
        .executeTakeFirst();
      return Boolean(row);
    },

    async isMemberEmail(email: string): Promise<boolean> {
      const row = await db
        .selectFrom('org_member')
        .innerJoin('user', 'user.id', 'org_member.user_id')
        .select('user.id')
        .where('user.email', '=', email)
        .executeTakeFirst();
      return Boolean(row);
    },

    /**
     * Turns invitations into memberships once the person has proved they own the address
     * by signing in. Unverified addresses never match.
     */
    async acceptInvitations(user: { id: string; email: string; emailVerified: boolean }): Promise<number> {
      if (!user.emailVerified) return 0;
      const pending = await db
        .selectFrom('invitation')
        .selectAll()
        .where('email', '=', user.email)
        .where('accepted_at', 'is', null)
        .where('expires_at', '>', Date.now())
        .execute();
      for (const invitation of pending) {
        await db
          .insertInto('org_member')
          .values({
            org_id: invitation.org_id,
            user_id: user.id,
            role: invitation.role,
            created_at: Date.now(),
          })
          .onConflict((c) => c.columns(['org_id', 'user_id']).doNothing())
          .execute();
        await db
          .updateTable('invitation')
          .set({ accepted_at: Date.now() })
          .where('id', '=', invitation.id)
          .execute();
      }
      return pending.length;
    },

    async setRole(orgId: string, actor: Role, userId: string, role: Role): Promise<void> {
      const current = await roleOf(orgId, userId);
      if (!current) throw notFound('That member');
      if (!canAssignRole(actor, current, role))
        throw forbidden('You cannot change a role stronger than yours.');
      if (current === 'owner' && role !== 'owner' && (await ownerCount(orgId)) === 1) {
        throw conflict('An organization needs at least one owner. Make someone else an owner first.');
      }
      await db
        .updateTable('org_member')
        .set({ role })
        .where('org_id', '=', orgId)
        .where('user_id', '=', userId)
        .execute();
    },

    async removeMember(orgId: string, actor: { id: string; role: Role }, userId: string): Promise<void> {
      const current = await roleOf(orgId, userId);
      if (!current) throw notFound('That member');
      const leaving = actor.id === userId;
      if (!leaving && !canAssignRole(actor.role, current, null)) {
        throw forbidden('You cannot remove someone with a stronger role.');
      }
      if (current === 'owner' && (await ownerCount(orgId)) === 1) {
        throw conflict('An organization needs at least one owner.');
      }
      await db.deleteFrom('org_member').where('org_id', '=', orgId).where('user_id', '=', userId).execute();
    },
  };
}
export type Organizations = ReturnType<typeof createOrganizations>;
