/**
 * Changelogs: what shipped, written for the people who asked for it.
 *
 * An entry is a draft until someone publishes it, because a changelog that appears the
 * moment a branch merges is a changelog nobody proofreads. Publishing an entry that names
 * requests marks those requests shipped, so the person who voted for one sees it move
 * without anyone having to remember to update two places.
 */
import type { ChangelogEntry } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { invalid, notFound } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';
import type { Events } from './events.ts';
import type { Posts } from './posts.ts';

const TITLE_MAX = 160;
const BODY_MAX = 40_000;

export interface CreateEntryInput {
  projectId: string;
  title: string;
  body: string;
  version?: string | null;
  /** The requests this entry answers. */
  postIds?: string[];
  status?: 'draft' | 'published';
  createdBy: string;
}

function readIds(text: string): string[] {
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function createChangelog(deps: { db: Db; posts: Posts; events: Events }) {
  const { db, posts, events } = deps;

  /** Fills in the titles of the requests an entry answers, so a reader sees their idea. */
  async function toEntry(
    projectId: string,
    row: {
      id: string;
      title: string;
      body: string;
      version: string | null;
      status: 'draft' | 'published';
      post_ids: string;
      published_at: number | null;
      created_by: string;
      created_at: number;
      updated_at: number;
    },
  ): Promise<ChangelogEntry> {
    const ids = readIds(row.post_ids);
    const linked: { id: string; title: string }[] = [];
    for (const id of ids) {
      const found = await db
        .selectFrom('feedback_post')
        .select(['id', 'title'])
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .executeTakeFirst();
      if (found) linked.push({ id: found.id, title: found.title });
    }
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      version: row.version,
      status: row.status,
      posts: linked,
      publishedAt: row.published_at,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async function row(projectId: string, id: string) {
    const found = await db
      .selectFrom('changelog_entry')
      .selectAll()
      .where('project_id', '=', projectId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!found) throw notFound('That changelog entry');
    return found;
  }

  return {
    async list(
      projectId: string,
      options: { status?: 'draft' | 'published'; limit?: number } = {},
    ): Promise<ChangelogEntry[]> {
      let query = db.selectFrom('changelog_entry').selectAll().where('project_id', '=', projectId);
      if (options.status) query = query.where('status', '=', options.status);
      const rows = await query
        .orderBy('created_at', 'desc')
        .limit(Math.min(options.limit ?? 50, 200))
        .execute();
      const entries: ChangelogEntry[] = [];
      for (const found of rows) entries.push(await toEntry(projectId, found));
      return entries;
    },

    async get(projectId: string, id: string): Promise<ChangelogEntry> {
      return toEntry(projectId, await row(projectId, id));
    },

    async create(input: CreateEntryInput): Promise<ChangelogEntry> {
      const title = input.title.trim();
      if (title.length < 4)
        throw invalid('Give the entry a title of at least 4 characters.', { field: 'title' });
      if (title.length > TITLE_MAX)
        throw invalid(`Keep the title under ${TITLE_MAX} characters.`, { field: 'title' });
      if (input.body.length > BODY_MAX) throw invalid('That entry is too long.', { field: 'body' });
      const now = Date.now();
      const id = newId(now);
      const status = input.status ?? 'draft';
      await db
        .insertInto('changelog_entry')
        .values({
          id,
          project_id: input.projectId,
          title,
          body: input.body.trim(),
          version: input.version?.trim() || null,
          status,
          post_ids: JSON.stringify(input.postIds ?? []),
          published_at: status === 'published' ? now : null,
          created_by: input.createdBy,
          created_at: now,
          updated_at: now,
        })
        .execute();
      const entry = await this.get(input.projectId, id);
      if (status === 'published') await this.markShipped(input.projectId, entry, input.createdBy);
      return entry;
    },

    async update(
      projectId: string,
      id: string,
      changes: { title?: string; body?: string; version?: string | null; postIds?: string[] },
    ): Promise<ChangelogEntry> {
      const set: Record<string, unknown> = { updated_at: Date.now() };
      if (changes.title !== undefined) {
        const title = changes.title.trim();
        if (title.length < 4)
          throw invalid('Give the entry a title of at least 4 characters.', { field: 'title' });
        if (title.length > TITLE_MAX)
          throw invalid(`Keep the title under ${TITLE_MAX} characters.`, { field: 'title' });
        set.title = title;
      }
      if (changes.body !== undefined) {
        if (changes.body.length > BODY_MAX) throw invalid('That entry is too long.', { field: 'body' });
        set.body = changes.body.trim();
      }
      if (changes.version !== undefined) set.version = changes.version?.trim() || null;
      if (changes.postIds !== undefined) set.post_ids = JSON.stringify(changes.postIds);
      await db
        .updateTable('changelog_entry')
        .set(set)
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      return this.get(projectId, id);
    },

    /** Makes an entry public, and marks the requests it names as shipped. */
    async publish(projectId: string, id: string, actor: string): Promise<ChangelogEntry> {
      const found = await row(projectId, id);
      if (found.status === 'published') return toEntry(projectId, found);
      const now = Date.now();
      await db
        .updateTable('changelog_entry')
        .set({ status: 'published', published_at: now, updated_at: now })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .execute();
      const entry = await this.get(projectId, id);
      await this.markShipped(projectId, entry, actor);
      return entry;
    },

    /** The link between "we wrote about it" and "it is done". */
    async markShipped(projectId: string, entry: ChangelogEntry, actor: string): Promise<void> {
      for (const linked of entry.posts) {
        const post = await posts.get(projectId, linked.id);
        if (post.status === 'shipped' || post.status === 'duplicate') continue;
        await posts.decide(projectId, linked.id, {
          status: 'shipped',
          roadmap: null,
          note: `Shipped in "${entry.title}"`,
          actor,
        });
        await events.record(projectId, {
          postId: linked.id,
          kind: 'changelog',
          actor,
          detail: { entryId: entry.id, title: entry.title, from: post.status, to: 'shipped' },
        });
      }
    },

    async remove(projectId: string, id: string): Promise<boolean> {
      const result = await db
        .deleteFrom('changelog_entry')
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .executeTakeFirst();
      return Number(result.numDeletedRows ?? 0) > 0;
    },
  };
}

export type Changelog = ReturnType<typeof createChangelog>;
