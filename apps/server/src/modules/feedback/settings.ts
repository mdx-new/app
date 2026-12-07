/**
 * Whether a project has a feedback board, and how it behaves.
 *
 * The board is off until someone turns it on. A documentation site that suddenly grew a
 * public suggestion box would be a surprise, and a board nobody asked for collects spam
 * rather than feedback.
 */
import type { FeedbackSettings, RoadmapColumn } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';

export const ROADMAP_COLUMNS: RoadmapColumn[] = ['now', 'next', 'later'];

export const DEFAULT_SETTINGS: FeedbackSettings = {
  enabled: false,
  allowAnonymous: true,
  moderation: false,
  roadmapColumns: ROADMAP_COLUMNS,
  githubIssues: false,
  labels: { feature: 'enhancement', bug: 'bug' },
};

/** A stored row that cannot be read falls back to the default rather than breaking a page. */
function readJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function createFeedbackSettings(db: Db) {
  return {
    /** The settings for one project, with the defaults filled in. */
    async get(projectId: string): Promise<FeedbackSettings> {
      const row = await db
        .selectFrom('feedback_settings')
        .selectAll()
        .where('project_id', '=', projectId)
        .executeTakeFirst();
      if (!row) return { ...DEFAULT_SETTINGS };
      const columns = readJson<RoadmapColumn[]>(row.roadmap_columns, ROADMAP_COLUMNS).filter((column) =>
        ROADMAP_COLUMNS.includes(column),
      );
      return {
        enabled: row.enabled === 1,
        allowAnonymous: row.allow_anonymous === 1,
        moderation: row.moderation === 1,
        // An empty list would leave the roadmap with no columns at all.
        roadmapColumns: columns.length ? columns : ROADMAP_COLUMNS,
        githubIssues: row.github_issues === 1,
        labels: { ...DEFAULT_SETTINGS.labels, ...readJson(row.labels, {}) },
      };
    },

    async update(projectId: string, changes: Partial<FeedbackSettings>): Promise<FeedbackSettings> {
      const current = await this.get(projectId);
      const next: FeedbackSettings = {
        ...current,
        ...changes,
        labels: { ...current.labels, ...(changes.labels ?? {}) },
        roadmapColumns: changes.roadmapColumns?.length ? changes.roadmapColumns : current.roadmapColumns,
      };
      const now = Date.now();
      await db
        .insertInto('feedback_settings')
        .values({
          project_id: projectId,
          enabled: next.enabled ? 1 : 0,
          allow_anonymous: next.allowAnonymous ? 1 : 0,
          moderation: next.moderation ? 1 : 0,
          roadmap_columns: JSON.stringify(next.roadmapColumns),
          github_issues: next.githubIssues ? 1 : 0,
          labels: JSON.stringify(next.labels),
          updated_at: now,
        })
        .onConflict((c) =>
          c.column('project_id').doUpdateSet({
            enabled: next.enabled ? 1 : 0,
            allow_anonymous: next.allowAnonymous ? 1 : 0,
            moderation: next.moderation ? 1 : 0,
            roadmap_columns: JSON.stringify(next.roadmapColumns),
            github_issues: next.githubIssues ? 1 : 0,
            labels: JSON.stringify(next.labels),
            updated_at: now,
          }),
        )
        .execute();
      return next;
    },

    /** Every project with a board, for the daily numbers job. */
    async enabledProjects(): Promise<string[]> {
      const rows = await db
        .selectFrom('feedback_settings')
        .select('project_id')
        .where('enabled', '=', 1)
        .execute();
      return rows.map((row) => row.project_id);
    },
  };
}

export type FeedbackSettingsStore = ReturnType<typeof createFeedbackSettings>;
