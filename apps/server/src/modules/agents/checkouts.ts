/**
 * The copy of a project's repository that agents edit.
 *
 * An agent cannot edit a published release: releases are immutable, which is what makes a
 * site safe to serve. So the server keeps one checkout per project, refreshed before a run,
 * and every proposal is checked against that folder. The checkout is a normal clone made by
 * the same code that builds the site, so it obeys the same rules: no hooks, no submodules,
 * no symbolic links, and only the protocols the operator allows.
 */
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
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
  branch: string;
  commit: string;
}

export function createCheckouts(platform: Platform, repositories: RepositorySource) {
  const { config } = platform;
  const folder = (projectId: string) => path.resolve(config.dataDir, 'agent', projectId);

  /** The settings an authoring call needs, read from the checkout itself. */
  function settingsOf(root: string): { name: string; contentDir: string; defaultVersion: string } {
    const project = loadProject(root);
    const contentDir = path.relative(project.root, project.contentDir).split(path.sep).join('/');
    // The first configured version is the default, which is the rule the engine uses.
    const defaultVersion = project.config.versions[0]?.id ?? 'latest';
    return { name: project.config.name, contentDir: contentDir || '.', defaultVersion };
  }

  return {
    /** Where the checkout is, whether or not it exists yet. */
    folder,

    /**
     * The checkout as it is, or null when the project has never been fetched.
     *
     * The site is not always at the top of the repository, so the folder is worked out from
     * the connection's `docsRoot`. A project with no connection has no checkout, which is
     * why a failure to read the connection is answered with null rather than thrown.
     */
    async current(projectId: string): Promise<Checkout | null> {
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
    },

    /** The folder agents edit, or null when there is nothing to edit. */
    async workspaceFor(projectId: string): Promise<Workspace | null> {
      const current = await this.current(projectId);
      return current ? fileWorkspace(current.root, current.contentDir) : null;
    },

    /**
     * The folder agents edit, fetching it first when it has never been fetched.
     *
     * A proposal is checked against real files, so the checkout has to exist before the
     * first proposal of a project. Fetching once here is cheaper than making every caller
     * remember to do it, and it keeps the error a person sees about the repository rather
     * than about a missing folder.
     */
    async ensure(projectId: string): Promise<Workspace | null> {
      const current = await this.workspaceFor(projectId);
      if (current) return current;
      await this.refresh(projectId);
      return this.workspaceFor(projectId);
    },

    /** The settings for authoring calls, or null when there is no checkout. */
    async optionsFor(projectId: string): Promise<AuthoringOptions | null> {
      const current = await this.current(projectId);
      return current ? { contentDir: current.contentDir, defaultVersion: current.defaultVersion } : null;
    },

    /**
     * Fetches the project's repository again and answers with the folder.
     *
     * Called before a run rather than on every tool call: an agent that reads ten pages
     * should not fetch ten times, and a person reviewing the result wants one consistent
     * copy of the files.
     */
    async refresh(projectId: string): Promise<Checkout> {
      const { remote, branch, docsRoot } = await repositories.remoteFor(projectId);
      const base = folder(projectId);
      const workDir = path.join(base, 'work');
      const { commit } = await checkout(
        {
          remote,
          branch,
          cacheDir: path.join(base, 'git'),
          workDir,
        },
        { allowLocal: config.allowLocalRepos },
      );
      const root = path.join(workDir, docsRoot);
      if (!existsSync(path.join(root, 'docs.config.json'))) {
        throw new Error(`There is no docs.config.json in ${docsRoot || 'the top folder of the repository'}.`);
      }
      return { root, ...settingsOf(root), branch, commit };
    },

    /** Removes the checkout, for a project that was disconnected or deleted. */
    async forget(projectId: string): Promise<void> {
      await rm(folder(projectId), { recursive: true, force: true });
    },
  };
}

export type Checkouts = ReturnType<typeof createCheckouts>;
