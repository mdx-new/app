/**
 * The record of what happened to a request, and why.
 *
 * A status is a fact about now. The question a community actually asks is "why is this
 * planned and mine is not?", and that can only be answered by what was said at the time.
 * So every decision writes a row: who moved it, from what to what, and the note they left.
 * Rows are never edited, and a deleted project takes its rows with it.
 */
import type { FeedbackEvent } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { newId } from '../../platform/ids.ts';

export interface EventInput {
  postId?: string | null;
  /** `created`, `status`, `roadmap`, `merged`, `issue`, `changelog`, `approved`, `comment`. */
  kind: string;
  actor: string;
  detail?: Record<string, unknown>;
}

export function createEvents(db: Db) {
  return {
    async record(projectId: string, input: EventInput): Promise<void> {
      await db
        .insertInto('feedback_event')
        .values({
          id: newId(),
          project_id: projectId,
          post_id: input.postId ?? null,
          kind: input.kind,
          actor: input.actor,
          detail: JSON.stringify(input.detail ?? {}),
          created_at: Date.now(),
        })
        .execute();
    },

    /** Newest first. One request's history, or the whole project's. */
    async list(
      projectId: string,
      options: { postId?: string; limit?: number } = {},
    ): Promise<FeedbackEvent[]> {
      let query = db.selectFrom('feedback_event').selectAll().where('project_id', '=', projectId);
      if (options.postId) query = query.where('post_id', '=', options.postId);
      const rows = await query
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(Math.min(options.limit ?? 50, 200))
        .execute();
      return rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        actor: row.actor,
        detail: parseDetail(row.detail),
        createdAt: row.created_at,
      }));
    },
  };
}

/** A detail column that cannot be read is shown as empty rather than breaking the list. */
function parseDetail(text: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export type Events = ReturnType<typeof createEvents>;
