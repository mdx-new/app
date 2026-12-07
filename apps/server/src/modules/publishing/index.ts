/**
 * Receiving builds, recording releases and choosing which release readers see.
 *
 * A build is uploaded in three steps so only changed files travel:
 *   1. send the manifest; the server answers with the files it does not have;
 *   2. upload those files (each is checked against its fingerprint);
 *   3. commit: the server records a release and points an environment at it.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { accessLabel, parseAccessLabel } from '@mdxnew/access-policy';
import type { Exposure, Release } from '@mdxnew/api-contract';
import { type Manifest, manifestHashes, manifestSchema } from '@mdxnew/content-model';
import { conflict, invalid, notFound, Problem } from '../../platform/http/errors.ts';
import { newId, sha256 } from '../../platform/ids.ts';
import type { Platform } from '../../platform/index.ts';

export const PRODUCTION = 'production';
const ENVIRONMENT = /^(production|[a-z0-9][a-z0-9-]{0,39})$/;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const KEEP_RELEASES = 20;
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

export type { Exposure, Release };

export function createPublishing(platform: Platform) {
  const { blobs, database } = platform;
  const { db } = database;
  // Parsed manifests are reused across requests; releases never change once written.
  const manifests = new Map<string, Manifest>();

  async function readManifest(blob: string): Promise<Manifest> {
    const cached = manifests.get(blob);
    if (cached) return cached;
    const content = await blobs.get(blob);
    if (!content)
      throw new Problem(500, 'missing_release', 'The files for this release are missing from storage.');
    const manifest = manifestSchema.parse(JSON.parse(content.toString('utf8')));
    manifests.set(blob, manifest);
    if (manifests.size > 20) manifests.delete(manifests.keys().next().value!);
    return manifest;
  }

  const releaseColumns = [
    'id',
    'commit_sha as commit',
    'branch',
    'source',
    'page_count as pageCount',
    'created_by as createdBy',
    'created_at as createdAt',
  ] as const;

  async function releaseRow(projectId: string, releaseId: string) {
    const row = await db
      .selectFrom('release')
      .selectAll()
      .where('project_id', '=', projectId)
      .where('id', '=', releaseId)
      .executeTakeFirst();
    if (!row) throw notFound('That release');
    return row;
  }

  /** The release an environment currently shows, with its manifest. */
  async function current(projectId: string, environment = PRODUCTION) {
    const row = await db
      .selectFrom('environment')
      .innerJoin('release', 'release.id', 'environment.release_id')
      .select(['release.id', 'release.manifest_blob'])
      .where('environment.project_id', '=', projectId)
      .where('environment.name', '=', environment)
      .executeTakeFirst();
    return row ? { releaseId: row.id, manifest: await readManifest(row.manifest_blob) } : null;
  }

  async function point(input: {
    projectId: string;
    environment: string;
    releaseId: string;
    action: 'publish' | 'rollback';
    actor: string;
    message?: string;
  }): Promise<void> {
    const now = Date.now();
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto('environment')
        .values({
          project_id: input.projectId,
          name: input.environment,
          release_id: input.releaseId,
          updated_at: now,
        })
        .onConflict((c) =>
          c.columns(['project_id', 'name']).doUpdateSet({ release_id: input.releaseId, updated_at: now }),
        )
        .execute();
      await trx
        .insertInto('environment_event')
        .values({
          id: newId(now),
          project_id: input.projectId,
          environment: input.environment,
          release_id: input.releaseId,
          action: input.action,
          actor: input.actor,
          message: input.message ?? null,
          created_at: now,
        })
        .execute();
    });
  }

  function checkEnvironment(name: string): void {
    if (!ENVIRONMENT.test(name)) throw invalid('Environment names use small letters, numbers and dashes.');
  }

  function checkManifest(input: unknown): Manifest {
    const result = manifestSchema.safeParse(input);
    if (!result.success) {
      const issue = result.error.issues[0]!;
      throw invalid(`The build manifest is not valid: ${issue.path.join('.')} ${issue.message}`);
    }
    return result.data;
  }

  /** Records a release from a manifest whose files are all stored already. */
  async function createRelease(input: {
    projectId: string;
    manifest: Manifest;
    source: 'ci' | 'server';
    createdBy: string;
  }): Promise<string> {
    const { manifest, projectId } = input;
    const missing: string[] = [];
    for (const hash of manifestHashes(manifest)) if (!(await blobs.has(hash))) missing.push(hash);
    if (missing.length) throw conflict(`${missing.length} files of this build have not been uploaded.`);

    const manifestBlob = await blobs.put(JSON.stringify(manifest));
    const id = newId();
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto('release')
        .values({
          id,
          project_id: projectId,
          commit_sha: manifest.commit,
          branch: manifest.branch,
          source: input.source,
          manifest_blob: manifestBlob,
          bundle_format: manifest.format,
          page_count: manifest.pages.length,
          created_by: input.createdBy,
          created_at: Date.now(),
        })
        .execute();
      // Kept so the dashboard can list pages without opening the manifest.
      for (let i = 0; i < manifest.pages.length; i += 200) {
        await trx
          .insertInto('release_page')
          .values(
            manifest.pages.slice(i, i + 200).map((p) => ({
              release_id: id,
              route: p.route,
              source_path: p.source,
              version: p.version,
              title: p.title,
              audiences: accessLabel(p.access),
            })),
          )
          .execute();
      }
    });
    return id;
  }

  /** Pages that readers would gain access to by switching to the older release. */
  async function exposures(projectId: string, environment: string, releaseId: string): Promise<Exposure[]> {
    const live = await current(projectId, environment);
    if (!live) return [];
    const target = await readManifest((await releaseRow(projectId, releaseId)).manifest_blob);
    const now = new Map(live.manifest.pages.map((p) => [p.route, p]));
    return target.pages.flatMap((page) => {
      const present = now.get(page.route);
      const wider = present
        ? present.access.length > 0 &&
          (page.access.length === 0 || page.access.some((a) => !present.access.includes(a)))
        : page.access.length === 0;
      if (!wider) return [];
      return [
        {
          route: page.route,
          title: page.title,
          from: present ? accessLabel(present.access) : 'removed',
          to: accessLabel(page.access),
        },
      ];
    });
  }

  /** Deletes releases nobody can reach any more, and the files only they used. */
  async function collectGarbage(): Promise<{ releases: number; files: number }> {
    const live = new Set(
      (await db.selectFrom('environment').select('release_id').execute()).map((r) => r.release_id),
    );
    const all = await db
      .selectFrom('release')
      .select(['id', 'project_id', 'manifest_blob', 'created_at'])
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .execute();
    const perProject = new Map<string, number>();
    const drop = all.filter((r) => {
      const n = (perProject.get(r.project_id) ?? 0) + 1;
      perProject.set(r.project_id, n);
      return n > KEEP_RELEASES && !live.has(r.id);
    });
    if (drop.length === 0) return { releases: 0, files: 0 };

    const dropped = new Set(drop.map((r) => r.id));
    const keep = new Set<string>();
    for (const r of all.filter((x) => !dropped.has(x.id))) {
      keep.add(r.manifest_blob);
      for (const h of manifestHashes(await readManifest(r.manifest_blob))) keep.add(h);
    }
    // Uploads still in progress also protect their files.
    for (const u of await db.selectFrom('ingest_upload').select('manifest').execute()) {
      for (const h of manifestHashes(checkManifest(JSON.parse(u.manifest)))) keep.add(h);
    }
    let files = 0;
    for (const r of drop) {
      for (const h of [r.manifest_blob, ...manifestHashes(await readManifest(r.manifest_blob))]) {
        if (!keep.has(h) && (await blobs.has(h))) {
          await blobs.delete(h);
          files++;
        }
      }
      await db.deleteFrom('release').where('id', '=', r.id).execute();
    }
    return { releases: drop.length, files };
  }

  platform.jobs.register('releases.collect-garbage', async () => {
    await collectGarbage();
  });

  return {
    current,
    readManifest,
    createRelease,
    exposures,
    collectGarbage,

    // ---- upload ----------------------------------------------------------------------

    async startUpload(
      projectId: string,
      input: { environment: string; manifest: unknown; createdBy: string },
    ) {
      checkEnvironment(input.environment);
      const manifest = checkManifest(input.manifest);
      await db
        .deleteFrom('ingest_upload')
        .where('created_at', '<', Date.now() - UPLOAD_TTL_MS)
        .execute();
      const missing: string[] = [];
      for (const hash of manifestHashes(manifest)) if (!(await blobs.has(hash))) missing.push(hash);
      const id = newId();
      await db
        .insertInto('ingest_upload')
        .values({
          id,
          project_id: projectId,
          environment: input.environment,
          manifest: JSON.stringify(manifest),
          meta: '{}',
          created_by: input.createdBy,
          created_at: Date.now(),
        })
        .execute();
      return { uploadId: id, missing };
    },

    async upload(projectId: string, uploadId: string, hash: string, content: Buffer): Promise<void> {
      const row = await db
        .selectFrom('ingest_upload')
        .select('manifest')
        .where('id', '=', uploadId)
        .where('project_id', '=', projectId)
        .executeTakeFirst();
      if (!row) throw notFound('That upload');
      if (content.length > MAX_FILE_BYTES) throw new Problem(413, 'too_large', 'Files are limited to 25 MB.');
      // Only files named by the manifest are accepted, and only if the contents match.
      if (!manifestHashes(checkManifest(JSON.parse(row.manifest))).includes(hash)) {
        throw invalid('That file is not part of this build.');
      }
      if (sha256(content) !== hash)
        throw invalid('The file does not match its fingerprint. Upload it again.');
      await blobs.put(content);
    },

    async commitUpload(projectId: string, uploadId: string, options: { source: 'ci' | 'server' }) {
      const row = await db
        .selectFrom('ingest_upload')
        .selectAll()
        .where('id', '=', uploadId)
        .where('project_id', '=', projectId)
        .executeTakeFirst();
      if (!row) throw notFound('That upload');
      const manifest = checkManifest(JSON.parse(row.manifest));
      const releaseId = await createRelease({
        projectId,
        manifest,
        source: options.source,
        createdBy: row.created_by,
      });
      await point({
        projectId,
        environment: row.environment,
        releaseId,
        action: 'publish',
        actor: row.created_by,
      });
      await db.deleteFrom('ingest_upload').where('id', '=', uploadId).execute();
      await platform.jobs.enqueue('releases.collect-garbage', {}, { uniqueKey: 'releases.collect-garbage' });
      return { releaseId, environment: row.environment };
    },

    // ---- builds made on this server --------------------------------------------------

    /** Stores a bundle the server built itself and publishes it, like an upload from CI. */
    async importBundle(projectId: string, input: { dir: string; environment: string; createdBy: string }) {
      checkEnvironment(input.environment);
      const manifest = checkManifest(
        JSON.parse(await readFile(path.join(input.dir, 'manifest.json'), 'utf8')),
      );
      for (const hash of manifestHashes(manifest)) {
        if (await blobs.has(hash)) continue;
        const content = await readFile(path.join(input.dir, 'blobs', hash));
        if (sha256(content) !== hash) throw invalid('A built file does not match its fingerprint.');
        await blobs.put(content);
      }
      const releaseId = await createRelease({
        projectId,
        manifest,
        source: 'server',
        createdBy: input.createdBy,
      });
      await point({
        projectId,
        environment: input.environment,
        releaseId,
        action: 'publish',
        actor: input.createdBy,
      });
      await platform.jobs.enqueue('releases.collect-garbage', {}, { uniqueKey: 'releases.collect-garbage' });
      return { releaseId, pageCount: manifest.pages.length };
    },

    /** Takes a preview offline, for example when its pull request is closed. */
    async removeEnvironment(projectId: string, environment: string): Promise<void> {
      if (environment === PRODUCTION) throw invalid('The live site cannot be removed this way.');
      await db
        .deleteFrom('environment')
        .where('project_id', '=', projectId)
        .where('name', '=', environment)
        .execute();
    },

    // ---- releases and environments ---------------------------------------------------

    async releases(projectId: string): Promise<Release[]> {
      return db
        .selectFrom('release')
        .select(releaseColumns)
        .where('project_id', '=', projectId)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(50)
        .execute();
    },

    async environments(projectId: string) {
      return db
        .selectFrom('environment')
        .leftJoin('release', 'release.id', 'environment.release_id')
        .select([
          'environment.name',
          'environment.release_id as releaseId',
          'environment.updated_at as updatedAt',
          'release.commit_sha as commit',
          'release.branch',
          'release.page_count as pageCount',
        ])
        .where('environment.project_id', '=', projectId)
        .orderBy('environment.name')
        .execute();
    },

    async history(projectId: string, environment = PRODUCTION) {
      return db
        .selectFrom('environment_event')
        .leftJoin('release', 'release.id', 'environment_event.release_id')
        .select([
          'environment_event.id',
          'environment_event.release_id as releaseId',
          'environment_event.action',
          'environment_event.actor',
          'environment_event.message',
          'environment_event.created_at as createdAt',
          'release.commit_sha as commit',
          'release.branch',
          'release.page_count as pageCount',
        ])
        .where('environment_event.project_id', '=', projectId)
        .where('environment_event.environment', '=', environment)
        .orderBy('environment_event.created_at', 'desc')
        .orderBy('environment_event.id', 'desc')
        .limit(30)
        .execute();
    },

    async pages(projectId: string, environment = PRODUCTION) {
      const live = await current(projectId, environment);
      if (!live) return [];
      const rows = await db
        .selectFrom('release_page')
        .select(['route', 'source_path as source', 'version', 'title', 'audiences'])
        .where('release_id', '=', live.releaseId)
        .orderBy('route')
        .execute();
      return rows.map((r) => ({ ...r, audiences: parseAccessLabel(r.audiences) }));
    },

    /** The path the live site is served under. */
    async basePath(projectId: string, environment = PRODUCTION): Promise<string> {
      return (await current(projectId, environment))?.manifest.basePath ?? '/';
    },

    /** Point an environment at an existing release (for example, promote a preview). */
    async publish(projectId: string, environment: string, releaseId: string, actor: string): Promise<void> {
      checkEnvironment(environment);
      await releaseRow(projectId, releaseId);
      await point({ projectId, environment, releaseId, action: 'publish', actor });
    },

    /**
     * Go back to an older release. An old release carries old access rules, so if any
     * page would become more visible the caller must confirm having seen the list.
     */
    async rollback(
      projectId: string,
      environment: string,
      releaseId: string,
      actor: string,
      confirmAccessChanges: boolean,
    ): Promise<void> {
      checkEnvironment(environment);
      const exposed = await exposures(projectId, environment, releaseId);
      if (exposed.length > 0 && !confirmAccessChanges) {
        throw new Problem(
          409,
          'access_would_widen',
          `Restoring this release would let more people see ${exposed.length} page(s). Review them and confirm.`,
          { pages: exposed },
        );
      }
      await point({ projectId, environment, releaseId, action: 'rollback', actor });
    },
  };
}
export type Publishing = ReturnType<typeof createPublishing>;
