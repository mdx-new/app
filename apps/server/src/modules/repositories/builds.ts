/**
 * Building a project from its repository: queued as a job, run in a separate process and
 * recorded with a log a person can read.
 */
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Build, BuildDetail, BuildStatus } from '@mdxnew/api-contract';
import type { Diagnostic } from '@mdxnew/content-model';
import { checkout, type GitHubApp } from '@mdxnew/git';
import { notFound } from '../../platform/http/errors.ts';
import { newId } from '../../platform/ids.ts';
import type { Platform } from '../../platform/index.ts';
import { PRODUCTION, type Publishing } from '../publishing/index.ts';
import type { Connections } from './connections.ts';
import { runBuild } from './runner.ts';

const JOB = 'repository.build';
const KEEP_BUILDS = 50;
const MAX_LOG = 100_000;

export interface BuildRequest {
  environment: string;
  branch: string;
  /** Empty means "whatever is newest on the branch". */
  commit?: string;
  createdBy: string;
}

export interface BuildsDeps {
  platform: Platform;
  publishing: Publishing;
  connections: Connections;
  github: GitHubApp | null;
  /** Where readers will see an environment, for the link on GitHub. */
  siteUrl(projectId: string, environment: string): Promise<string>;
}

export function createBuilds({ platform, publishing, connections, github, siteUrl }: BuildsDeps) {
  const { database, jobs, config, log } = platform;
  const { db } = database;
  const folder = (projectId: string) => path.resolve(config.dataDir, 'repos', projectId);

  const select = () =>
    db
      .selectFrom('build')
      .select([
        'id',
        'project_id as projectId',
        'commit_sha as commit',
        'branch',
        'environment',
        'status',
        'checks',
        'release_id as releaseId',
        'created_by as createdBy',
        'created_at as createdAt',
        'finished_at as finishedAt',
      ]);

  type Row = Awaited<ReturnType<ReturnType<typeof select>['execute']>>[number];
  const toBuild = ({
    projectId,
    checks,
    status,
    createdBy,
    ...rest
  }: Row): Omit<Build, 'createdByName'> & { createdBy: string } => ({
    ...rest,
    ...(JSON.parse(checks) as { errors: number; warnings: number }),
    status: status as BuildStatus,
    createdBy,
  });

  /** Tells GitHub how the build went. A missing permission must not fail the build. */
  async function report(
    projectId: string,
    environment: string,
    commit: string,
    state: 'pending' | 'success' | 'failure',
    description: string,
  ): Promise<void> {
    const repository = await connections.row(projectId);
    if (!github || repository?.provider !== 'github' || !commit) return;
    try {
      await github.setStatus(repository.installation_id!, repository.remote, commit, {
        state,
        description,
        context: environment === PRODUCTION ? 'docs/publish' : 'docs/preview',
        targetUrl: state === 'success' ? await siteUrl(projectId, environment) : config.adminUrl,
      });
    } catch (error) {
      log.warn({ error: String(error), repository: repository.remote }, 'could not set the commit status');
    }
  }

  async function queue(projectId: string, request: BuildRequest): Promise<string> {
    const id = newId();
    await db
      .insertInto('build')
      .values({
        id,
        project_id: projectId,
        commit_sha: request.commit ?? '',
        branch: request.branch,
        environment: request.environment,
        status: 'queued',
        log: '',
        checks: JSON.stringify({ errors: 0, warnings: 0 }),
        release_id: null,
        created_by: request.createdBy,
        created_at: Date.now(),
        finished_at: null,
      })
      .execute();
    await report(projectId, request.environment, request.commit ?? '', 'pending', 'Waiting to build');
    await jobs.enqueue(JOB, { buildId: id }, { maxAttempts: 1 });
    return id;
  }

  const finish = (
    id: string,
    result: {
      status: BuildStatus;
      log: string[];
      commit?: string;
      releaseId?: string;
      errors?: number;
      warnings?: number;
    },
  ) =>
    db
      .updateTable('build')
      .set({
        status: result.status,
        log: result.log.join('\n').slice(-MAX_LOG),
        checks: JSON.stringify({ errors: result.errors ?? 0, warnings: result.warnings ?? 0 }),
        release_id: result.releaseId ?? null,
        ...(result.commit ? { commit_sha: result.commit } : {}),
        finished_at: Date.now(),
      })
      .where('id', '=', id)
      .execute();

  /** Only the newest request for a place matters; older ones waiting would be overwritten. */
  async function superseded(row: Row): Promise<boolean> {
    const newer = await db
      .selectFrom('build')
      .select('id')
      .where('project_id', '=', row.projectId)
      .where('environment', '=', row.environment)
      .where('status', '=', 'queued')
      .where('id', '>', row.id)
      .executeTakeFirst();
    return Boolean(newer);
  }

  async function run(buildId: string): Promise<void> {
    const row = await select().where('id', '=', buildId).executeTakeFirst();
    if (!row || (row.status !== 'queued' && row.status !== 'running')) return;
    const lines: string[] = [];
    if (await superseded(row)) {
      await finish(buildId, { status: 'skipped', log: ['A newer build for the same place was waiting.'] });
      return;
    }
    await db.updateTable('build').set({ status: 'running' }).where('id', '=', buildId).execute();

    const base = folder(row.projectId);
    const workDir = path.join(base, `work-${buildId}`);
    const outDir = path.join(base, `out-${buildId}`);
    let commit = row.commit ?? '';
    const fail = async (message: string, counts = { errors: 1, warnings: 0 }) => {
      lines.push(message);
      await finish(buildId, { status: 'failed', log: lines, commit, ...counts });
      await report(row.projectId, row.environment, commit, 'failure', message);
    };

    try {
      const { remote, docsRoot } = await connections.remoteFor(row.projectId);
      ({ commit } = await checkout(
        {
          remote,
          branch: row.branch!,
          commit: row.commit || undefined,
          cacheDir: path.join(base, 'git'),
          workDir,
        },
        { allowLocal: config.allowLocalRepos },
      ));
      lines.push(`Fetched commit ${commit.slice(0, 7)} of ${row.branch}.`);
      const root = path.join(workDir, docsRoot);
      if (!existsSync(path.join(root, 'docs.config.json'))) {
        return await fail(
          `There is no docs.config.json in ${docsRoot || 'the top folder of the repository'}.`,
        );
      }
      const result = await runBuild({ root, outDir, cacheDir: path.join(base, 'cache') });
      if (!result.ok) return await fail(result.message);

      lines.push(...result.diagnostics.map(describe));
      const errors = result.diagnostics.filter((d) => d.severity === 'error').length;
      const warnings = result.diagnostics.filter((d) => d.severity === 'warning').length;
      if (errors) {
        return await fail(`The build found ${errors} error(s), so nothing was published.`, {
          errors,
          warnings,
        });
      }
      const published = await publishing.importBundle(row.projectId, {
        dir: path.join(outDir, 'bundle'),
        environment: row.environment,
        createdBy: row.createdBy,
      });
      lines.push(`Published ${published.pageCount} pages to ${row.environment}.`);
      await finish(buildId, {
        status: 'passed',
        log: lines,
        commit,
        releaseId: published.releaseId,
        errors,
        warnings,
      });
      await report(
        row.projectId,
        row.environment,
        commit,
        'success',
        `Published ${published.pageCount} pages`,
      );
    } catch (error) {
      await fail(error instanceof Error ? error.message : String(error));
    } finally {
      await rm(workDir, { recursive: true, force: true });
      await rm(outDir, { recursive: true, force: true });
      await prune(row.projectId);
    }
  }

  async function prune(projectId: string): Promise<void> {
    const old = await db
      .selectFrom('build')
      .select('id')
      .where('project_id', '=', projectId)
      .orderBy('id', 'desc')
      .offset(KEEP_BUILDS)
      .limit(1000)
      .execute();
    if (old.length) {
      await db
        .deleteFrom('build')
        .where(
          'id',
          'in',
          old.map((b) => b.id),
        )
        .execute();
    }
  }

  jobs.register(JOB, async (payload) => run((payload as { buildId: string }).buildId));

  return {
    queue,

    async list(projectId: string) {
      const rows = await select()
        .where('project_id', '=', projectId)
        .orderBy('id', 'desc')
        .limit(20)
        .execute();
      return rows.map(toBuild);
    },

    async detail(
      projectId: string,
      buildId: string,
    ): Promise<Omit<BuildDetail, 'createdByName'> & { createdBy: string }> {
      const row = await select()
        .where('project_id', '=', projectId)
        .where('id', '=', buildId)
        .executeTakeFirst();
      if (!row) throw notFound('That build');
      const { log: text } = await db
        .selectFrom('build')
        .select('log')
        .where('id', '=', buildId)
        .executeTakeFirstOrThrow();
      return { ...toBuild(row), log: text };
    },

    /** Forget waiting builds of a preview that no longer exists. */
    async cancelWaiting(projectId: string, environment: string): Promise<void> {
      await db
        .updateTable('build')
        .set({ status: 'skipped', finished_at: Date.now() })
        .where('project_id', '=', projectId)
        .where('environment', '=', environment)
        .where('status', '=', 'queued')
        .execute();
    },

    /** Removes the downloaded copy of a repository. */
    async forget(projectId: string): Promise<void> {
      await rm(folder(projectId), { recursive: true, force: true });
    },
  };
}
export type Builds = ReturnType<typeof createBuilds>;

function describe(d: Diagnostic): string {
  const where = d.file ? `${d.file}${d.line ? `:${d.line}` : ''} ` : '';
  return `${d.severity}: ${where}${d.message}${d.hint ? ` ${d.hint}` : ''}`;
}
