/** Documentation projects: their names, addresses and reader-access settings. */
import type { GrantKind, Project } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { conflict, invalid } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';
import { hashPassword } from '../../platform/secrets.ts';
import type { Organizations } from './organizations.ts';

export type { GrantKind, Project };

const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+(:\d{2,5})?$/;

export function createProjects(db: Db, organizations: Organizations, reservedHosts: () => string[]) {
  const select = () =>
    db
      .selectFrom('project')
      .select(['id', 'org_id as orgId', 'slug', 'name', 'domain', 'created_at as createdAt']);

  const get = async (id: string): Promise<Project | null> =>
    (await select().where('id', '=', id).executeTakeFirst()) ?? null;

  return {
    get,

    async bySlug(slug: string): Promise<Project | null> {
      return (await select().where('slug', '=', slug).executeTakeFirst()) ?? null;
    },

    async byDomain(host: string): Promise<Project | null> {
      return (await select().where('domain', '=', host).executeTakeFirst()) ?? null;
    },

    /** The project shown on the bare docs address: the oldest one. */
    async first(): Promise<Project | null> {
      return (await select().orderBy('created_at').orderBy('id').limit(1).executeTakeFirst()) ?? null;
    },

    async domains(): Promise<string[]> {
      const rows = await db.selectFrom('project').select('domain').where('domain', 'is not', null).execute();
      return rows.map((r) => r.domain!);
    },

    async listFor(orgId: string): Promise<Project[]> {
      return select().where('org_id', '=', orgId).orderBy('name').execute();
    },

    async create(orgId: string, name: string): Promise<Project> {
      const now = Date.now();
      const project: Project = {
        id: newId(now),
        orgId,
        name,
        slug: await organizations.freeSlug('project', name),
        domain: null,
        createdAt: now,
      };
      await db
        .insertInto('project')
        .values({
          id: project.id,
          org_id: orgId,
          slug: project.slug,
          name,
          domain: null,
          settings: '{}',
          created_at: now,
          updated_at: now,
        })
        .execute();
      return project;
    },

    async update(projectId: string, changes: { name?: string; domain?: string | null }): Promise<void> {
      const set: { name?: string; domain?: string | null; updated_at: number } = { updated_at: Date.now() };
      if (changes.name !== undefined) set.name = changes.name;
      if (changes.domain !== undefined) {
        const domain = changes.domain?.trim().toLowerCase() || null;
        if (domain) {
          if (!HOSTNAME.test(domain))
            throw invalid('Enter a hostname such as docs.example.com.', { field: 'domain' });
          if (reservedHosts().includes(domain)) throw conflict('That address belongs to the server itself.');
          const other = await db
            .selectFrom('project')
            .select('id')
            .where('domain', '=', domain)
            .where('id', '!=', projectId)
            .executeTakeFirst();
          if (other) throw conflict('Another project already uses that domain.');
        }
        set.domain = domain;
      }
      await db.updateTable('project').set(set).where('id', '=', projectId).execute();
    },

    async remove(projectId: string): Promise<void> {
      await db.deleteFrom('project').where('id', '=', projectId).execute();
    },

    // ---- who may read ----------------------------------------------------------------

    /** Whether any project invites this address (or its domain) to read restricted pages. */
    async hasEmailGrant(email: string): Promise<boolean> {
      const row = await db
        .selectFrom('audience_grant')
        .select('id')
        .where((eb) =>
          eb.or([
            eb.and([eb('match_kind', '=', 'email'), eb('match_value', '=', email)]),
            eb.and([
              eb('match_kind', '=', 'email_domain'),
              eb('match_value', '=', email.split('@')[1] ?? ''),
            ]),
          ]),
        )
        .executeTakeFirst();
      return Boolean(row);
    },

    async grants(projectId: string) {
      return db
        .selectFrom('audience_grant')
        .select(['id', 'audience', 'match_kind as kind', 'match_value as value'])
        .where('project_id', '=', projectId)
        .orderBy('audience')
        .orderBy('match_value')
        .execute();
    },

    async addGrant(
      projectId: string,
      input: { audience: string; kind: GrantKind; value: string },
    ): Promise<void> {
      let value = input.value.trim().toLowerCase();
      if (input.kind === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) {
        throw invalid('Enter a full email address.', { field: 'value' });
      }
      if (input.kind === 'email_domain') {
        value = value.replace(/^@/, '');
        if (!HOSTNAME.test(value)) throw invalid('Enter a domain such as example.com.', { field: 'value' });
      }
      if (input.kind === 'password') value = 'site';
      await db
        .insertInto('audience_grant')
        .values({
          id: newId(),
          project_id: projectId,
          audience: input.audience,
          match_kind: input.kind,
          match_value: value,
          created_at: Date.now(),
        })
        .onConflict((c) => c.columns(['project_id', 'audience', 'match_kind', 'match_value']).doNothing())
        .execute();
    },

    async removeGrant(projectId: string, grantId: string): Promise<void> {
      await db
        .deleteFrom('audience_grant')
        .where('project_id', '=', projectId)
        .where('id', '=', grantId)
        .execute();
    },

    async passwordHash(projectId: string): Promise<{ hash: string; updatedAt: number } | null> {
      const row = await db
        .selectFrom('site_password')
        .selectAll()
        .where('project_id', '=', projectId)
        .executeTakeFirst();
      return row ? { hash: row.hash, updatedAt: row.updated_at } : null;
    },

    async setPassword(projectId: string, password: string | null): Promise<void> {
      if (password === null) {
        await db.deleteFrom('site_password').where('project_id', '=', projectId).execute();
        return;
      }
      const values = { project_id: projectId, hash: await hashPassword(password), updated_at: Date.now() };
      await db
        .insertInto('site_password')
        .values(values)
        .onConflict((c) =>
          c.column('project_id').doUpdateSet({ hash: values.hash, updated_at: values.updated_at }),
        )
        .execute();
    },
  };
}
export type Projects = ReturnType<typeof createProjects>;
