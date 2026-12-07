/**
 * The record of what agents did.
 *
 * Every token made, every change proposed, applied, rejected or turned into a pull request
 * is written down with who did it and whether it worked. The point is not debugging: it is
 * that a person can answer "what has this agent been doing to my documentation?" without
 * reading a log file, and that a refused action leaves a trace too.
 *
 * Entries are never edited or deleted. A project that is deleted takes its entries with it,
 * which is the only way they disappear.
 */
import type { AuditEntry } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { newId } from '../../platform/ids.ts';

export type AuditOutcome = AuditEntry['outcome'];

export interface AuditInput {
  actor: string;
  /** A short name such as `change.proposed` or `token.revoked`. */
  action: string;
  /** What it was about: a change id, a token id, a branch. */
  subject?: string | null;
  detail?: Record<string, unknown>;
  outcome?: AuditOutcome;
}

export function createAudit(db: Db) {
  return {
    async record(projectId: string, input: AuditInput): Promise<void> {
      await db
        .insertInto('agent_audit')
        .values({
          id: newId(),
          project_id: projectId,
          actor: input.actor,
          action: input.action,
          subject: input.subject ?? null,
          detail: JSON.stringify(input.detail ?? {}),
          outcome: input.outcome ?? 'ok',
          created_at: Date.now(),
        })
        .execute();
    },

    /** The newest entries first, for the dashboard and for `GET /audit`. */
    async list(projectId: string, options: { limit?: number } = {}): Promise<AuditEntry[]> {
      const rows = await db
        .selectFrom('agent_audit')
        .selectAll()
        .where('project_id', '=', projectId)
        .orderBy('created_at', 'desc')
        .limit(Math.min(options.limit ?? 50, 200))
        .execute();
      return rows.map((row) => ({
        id: row.id,
        actor: row.actor,
        action: row.action,
        subject: row.subject,
        detail: parseDetail(row.detail),
        outcome: row.outcome,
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

export type Audit = ReturnType<typeof createAudit>;
