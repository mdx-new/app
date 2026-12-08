/**
 * The questions the assistant could not answer, kept as a to-do list for the writers.
 *
 * Only a run that ended without an answer is written here, and the question is redacted
 * before it is stored, so this table never keeps an address, a key or a token. The same
 * question asked again is one row with a higher count, because the writers care that
 * eleven people asked, not that there are eleven rows.
 *
 * Rows expire after three months: longer than a stored conversation's month, because a
 * documentation gap may take a while to fix, but still finite. Expiry is enforced when the
 * list is read or a question is recorded, so the table cleans itself without needing a job.
 */
import type { Db } from '../../platform/db/index.ts';
import type { Database } from '../../platform/db/schema.ts';
import { newId } from '../../platform/ids.ts';

/** How an unanswered question ended. */
export type UnansweredKind = Database['unanswered_question']['kind'];

/** Kept for three months from the last time it was asked. */
const KEEP_MS = 90 * 86_400_000;
/** The list is a to-do list, not an archive: the newest few hundred are enough. */
const MAX_LISTED = 200;

export function createQuestions(db: Db) {
  /** Removes rows whose time is up. Called before reading or writing, so it cannot drift. */
  async function prune(now: number): Promise<void> {
    await db.deleteFrom('unanswered_question').where('delete_after', '<', now).execute();
  }

  /**
   * Notes one question the assistant could not answer, or counts it again if it is known.
   * The text must already be redacted by the caller.
   */
  async function record(
    projectId: string,
    question: string,
    kind: UnansweredKind,
    now = Date.now(),
  ): Promise<void> {
    if (!question) return;
    await prune(now);
    await db
      .insertInto('unanswered_question')
      .values({
        id: newId(now),
        project_id: projectId,
        question,
        kind,
        asks: 1,
        first_asked_at: now,
        last_asked_at: now,
        delete_after: now + KEEP_MS,
      })
      .onConflict((c) =>
        c.columns(['project_id', 'question']).doUpdateSet((eb) => ({
          // The latest ending wins: a question that now fails differently is still one row.
          kind,
          asks: eb('asks', '+', 1),
          last_asked_at: now,
          delete_after: now + KEEP_MS,
        })),
      )
      .execute();
  }

  /** The unanswered questions of one project, most recently asked first. */
  async function list(projectId: string, now = Date.now()) {
    await prune(now);
    return db
      .selectFrom('unanswered_question')
      .selectAll()
      .where('project_id', '=', projectId)
      .orderBy('last_asked_at', 'desc')
      .limit(MAX_LISTED)
      .execute();
  }

  /** Dismisses one question. False when it was already gone. */
  async function dismiss(projectId: string, questionId: string): Promise<boolean> {
    const result = await db
      .deleteFrom('unanswered_question')
      .where('project_id', '=', projectId)
      .where('id', '=', questionId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  return { record, list, dismiss };
}

export type Questions = ReturnType<typeof createQuestions>;
