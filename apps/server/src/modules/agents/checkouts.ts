/**
 * The copy of a project's repository that agents edit.
 *
 * An agent cannot edit a published release: releases are immutable, which is what makes a
 * site safe to serve. So the server keeps one checkout per project, refreshed before a run,
 * and every proposal is checked against that folder. The checkout is a normal clone made by
 * the same code that builds the site, so it obeys the same rules: no hooks, no submodules,
 * no symbolic links, and only the protocols the operator allows.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { type AuthoringOptions, fileWorkspace, type Workspace } from '@mdxnew/authoring';
import { loadProject } from '@mdxnew/engine';
import { checkout } from '@mdxnew/git';
import type { Platform } from '../../platform/index.ts';

/** What the repositories module must provide. Kept small so this module stays testable. */
export interface RepositorySource {
  remoteFor(projectId: string): Promise<{
    remote: { url: string; token?: string };
    branch: string;
    docsRoot: string;
  }>;
}

export interface Checkout {
  /** The folder holding docs.config.json. */
  root: string;
  /** The site's name, from docs.config.json. */
  name: string;
  /** The documentation folder, relative to the root. */
  contentDir: string;
  /** The version a page belongs to when it is not under `_versions/`. */
  defaultVersion: string;
  /** Who may read a page that says nothing else: `access.default` from docs.config.json. */
  accessDefault: string[];
  branch: string;
  commit: string;
}

/** Where a project's agent work lives. */
export function checkoutFolder(platform: Platform, projectId: string): string {
  return path.resolve(platform.config.dataDir, 'agent', projectId);
}

/**
 * One queue per project, so no two requests touch the same checkout at once.
 *
 * A single folder per project is shared by agent runs, previews, source reads and change
 * acceptance, and each of those may refresh it. The server assumes one process (as the
 * architecture does elsewhere), so a map of promises is enough to make them take turns.
 */
const queues = new Map<string, Promise<unknown>>();

/** Runs `work` after everything already queued for the project has finished. */
function serial<T>(projectId: string, work: () => Promise<T>): Promise<T> {
  const previous = queues.get(projectId) ?? Promise.resolve();
  // A failed refresh must not stop the next request, so the chain continues either way.
  const next = previous.then(work, work);
  const settled = next.catch(() => {});
  queues.set(projectId, settled);
  void settled.then(() => {
    if (queues.get(projectId) === settled) queues.delete(projectId);
  });
  return next;
}

/**
 * Removes a project's agent work, waiting for anything already using it.
 *
 * Other modules call this when a project is disconnected or deleted: the folder belongs to
 * this module, but the event that ends its life is theirs.
 */
export function forgetCheckout(platform: Platform, projectId: string): Promise<void> {
  return serial(projectId, async () => {
    await rm(checkoutFolder(platform, projectId), { recursive: true, force: true });
  });
}

export function createCheckouts(platform: Platform, repositories: RepositorySource) {
  const { config } = platform;
  const folder = (projectId: string) => checkoutFolder(platform, projectId);

  /** The settings an authoring call needs, read from the checkout itself. */
  function settingsOf(root: string): {
    name: string;
    contentDir: string;
    defaultVersion: string;
    accessDefault: string[];
  } {
    const project = loadProject(root);
    const contentDir = path.relative(project.root, project.contentDir).split(path.sep).join('/');
    // The first configured version is the default, which is the rule the engine uses.
    const defaultVersion = project.config.versions[0]?.id ?? 'latest';
    return {
      name: project.config.name,
      contentDir: contentDir || '.',
      defaultVersion,
      accessDefault: [...project.config.access.default],
    };
  }

  /**
   * The checkout as it is, or null when the project has never been fetched.
   *
   * The site is not always at the top of the repository, so the folder is worked out from
   * the connection's `docsRoot`. A project with no connection has no checkout, which is
   * why a failure to read the connection is answered with null rather than thrown.
   */
  async function currentNow(projectId: string): Promise<Checkout | null> {
    let docsRoot: string;
    try {
      ({ docsRoot } = await repositories.remoteFor(projectId));
    } catch {
      return null;
    }
    const root = path.join(folder(projectId), 'work', docsRoot);
    if (!existsSync(path.join(root, 'docs.config.json'))) return null;
    const settings = settingsOf(root);
    return { root, ...settings, branch: '', commit: '' };
  }

  /** The folder agents edit, or null when there is nothing to edit. */
  async function workspaceNow(projectId: string): Promise<Workspace | null> {
    const current = await currentNow(projectId);
    return current ? fileWorkspace(current.root, current.contentDir) : null;
  }

  /** Removes staging folders a previous crash left behind. Only called while holding the queue. */
  async function cleanLeftovers(base: string): Promise<void> {
    let names: string[];
    try {
      names = await readdir(base);
    } catch {
      return;
    }
    await Promise.all(
      names
        .filter((name) => name.startsWith('work.staging-') || name.startsWith('work.replaced-'))
        .map((name) => rm(path.join(base, name), { recursive: true, force: true })),
    );
  }

  /** Fetches the repository again and returns the folder. Only called while holding the queue. */
  async function refreshNow(projectId: string): Promise<Checkout> {
    const { remote, branch, docsRoot } = await repositories.remoteFor(projectId);
    const base = folder(projectId);
    const workDir = path.join(base, 'work');
    const staging = path.join(base, `work.staging-${randomUUID()}`);
    const replaced = path.join(base, `work.replaced-${randomUUID()}`);
    await cleanLeftovers(base);
    let commit: string;
    try {
      ({ commit } = await checkout(
        {
          remote,
          branch,
          cacheDir: path.join(base, 'git'),
          workDir: staging,
        },
        { allowLocal: config.allowLocalRepos },
      ));
      const stagedRoot = path.join(staging, docsRoot);
      if (!existsSync(path.join(stagedRoot, 'docs.config.json'))) {
        throw new Error(`There is no docs.config.json in ${docsRoot || 'the top folder of the repository'}.`);
      }
      // Swap the finished copy in instead of deleting first: a reader sees either the old
      // folder or the new one, never a half-filled one, and an interrupted fetch leaves the
      // old copy in place.
      if (existsSync(workDir)) await rename(workDir, replaced);
      try {
        await rename(staging, workDir);
      } catch (error) {
        // Put the old copy back rather than leaving the project with none.
        if (existsSync(replaced)) await rename(replaced, workDir);
        throw error;
      }
    } finally {
      await rm(staging, { recursive: true, force: true });
      await rm(replaced, { recursive: true, force: true });
    }
    const root = path.join(workDir, docsRoot);
    return { root, ...settingsOf(root), branch, commit };
  }

  return {
    /** Where the checkout is, whether or not it exists yet. */
    folder,

    /** The checkout as it is, or null when the project has never been fetched. */
    current(projectId: string): Promise<Checkout | null> {
      return serial(projectId, () => currentNow(projectId));
    },

    /** The folder agents edit, or null when there is nothing to edit. */
    workspaceFor(projectId: string): Promise<Workspace | null> {
      return serial(projectId, () => workspaceNow(projectId));
    },

    /**
     * The folder agents edit, fetching it first when it has never been fetched.
     *
     * A proposal is checked against real files, so the checkout has to exist before the
     * first proposal of a project. Fetching once here is cheaper than making every caller
     * remember to do it, and it keeps the error a person sees about the repository rather
     * than about a missing folder.
     */
    ensure(projectId: string): Promise<Workspace | null> {
      return serial(projectId, async () => {
        const current = await workspaceNow(projectId);
        if (current) return current;
        await refreshNow(projectId);
        return workspaceNow(projectId);
      });
    },

    /** The settings for authoring calls, or null when there is no checkout. */
    optionsFor(projectId: string): Promise<AuthoringOptions | null> {
      return serial(projectId, async () => {
        const current = await currentNow(projectId);
        return current ? { contentDir: current.contentDir, defaultVersion: current.defaultVersion } : null;
      });
    },

    /**
     * Fetches the project's repository again and answers with the folder.
     *
     * Called before a run rather than on every tool call: an agent that reads ten pages
     * should not fetch ten times, and a person reviewing the result wants one consistent
     * copy of the files.
     */
    refresh(projectId: string): Promise<Checkout> {
      return serial(projectId, () => refreshNow(projectId));
    },

    /**
     * Refreshes the checkout and then runs `work` on it, all before anything else may
     * touch the folder.
     *
     * Used when a decision is made against the files it is checked against, such as
     * accepting a change: the check and the commit that follows must see the same copy.
     */
    withFresh<T>(projectId: string, work: (checkout: Checkout) => Promise<T>): Promise<T> {
      return serial(projectId, async () => work(await refreshNow(projectId)));
    },

    /** Removes the checkout, for a project that was disconnected or deleted. */
    forget(projectId: string): Promise<void> {
      return forgetCheckout(platform, projectId);
    },
  };
}

export type Checkouts = ReturnType<typeof createCheckouts>;
