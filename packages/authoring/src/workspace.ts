/**
 * Where an agent's changes go: a folder of documentation files.
 *
 * Everything an agent may touch is reached through this interface, so there is one place
 * that decides what a path is allowed to be. A path is always relative to the project
 * root, always inside the documentation folder, and never a way out of it: `..`, absolute
 * paths and symbolic links that lead elsewhere are refused before any file is opened.
 *
 * The same interface is backed by a real folder (the CLI, a server checkout) and by a map
 * in memory (tests, and previewing a change set without writing anything).
 */
import type { Dirent } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isInside } from '@mdxnew/engine';

export interface Workspace {
  /** The folder holding docs.config.json. */
  root: string;
  /** The documentation folder inside it, such as `docs`. */
  contentDir: string;
  /** The file's text, or null when it does not exist. */
  read(file: string): Promise<string | null>;
  write(file: string, content: string): Promise<void>;
  remove(file: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  exists(file: string): Promise<boolean>;
  /** Every file inside the documentation folder, relative to the project root, sorted. */
  list(): Promise<string[]>;
}

/** A path that is not allowed, with a message a person can act on. */
export class WorkspaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

/**
 * Turns what a caller typed into a safe path inside the documentation folder.
 *
 * Agents paste all sorts of things: `/guide/install`, `docs/guide/install.mdx`, or a path
 * with `..` in it. Only the last is refused; the others are normalised.
 */
export function safePath(workspace: Pick<Workspace, 'root' | 'contentDir'>, file: string): string {
  const value = file.trim().replace(/\\/g, '/');
  if (!value) throw new WorkspaceError('A file path is required.');
  if (path.isAbsolute(value) || /^[A-Za-z]:/.test(value)) {
    throw new WorkspaceError(`"${file}" is an absolute path. Use a path inside ${workspace.contentDir}/.`);
  }
  const normal = path.posix.normalize(value).replace(/^\.\//, '');
  if (normal === '..' || normal.startsWith('../')) {
    throw new WorkspaceError(`"${file}" leads outside the documentation folder.`);
  }
  const absolute = path.resolve(workspace.root, normal);
  if (!isInside(workspace.root, absolute)) {
    throw new WorkspaceError(`"${file}" leads outside the project.`);
  }
  // theme.json and redirects.txt live at the project root so the visual theme editor
  // and documentation agent can propose changes through the same review flow.
  if (normal === 'theme.json' || normal === 'redirects.txt') return normal;
  const content = path.resolve(workspace.root, workspace.contentDir);
  if (!isInside(content, absolute)) {
    throw new WorkspaceError(`"${file}" is outside the documentation folder (${workspace.contentDir}/).`);
  }
  return normal;
}

/** A workspace backed by a real folder. */
export function fileWorkspace(root: string, contentDir = 'docs'): Workspace {
  const at = (file: string) => path.resolve(root, safePath({ root, contentDir }, file));

  return {
    root,
    contentDir,

    async read(file) {
      try {
        return await readFile(at(file), 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },

    async write(file, content) {
      const target = at(file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, 'utf8');
    },

    async remove(file) {
      await rm(at(file), { force: true });
    },

    async move(from, to) {
      const source = at(from);
      const target = at(to);
      await mkdir(path.dirname(target), { recursive: true });
      await rename(source, target);
    },

    async exists(file) {
      // A path that is not allowed is a mistake, not a missing file, so it is reported
      // rather than answered with "no".
      const target = at(file);
      try {
        return (await stat(target)).isFile();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
        throw error;
      }
    },

    async list() {
      const base = path.resolve(root, contentDir);
      const found: string[] = [];
      const walk = async (folder: string) => {
        let entries: Dirent[];
        try {
          entries = await readdir(folder, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          const full = path.join(folder, entry.name);
          if (entry.isDirectory()) await walk(full);
          else if (entry.isFile()) found.push(path.relative(root, full).split(path.sep).join('/'));
        }
      };
      await walk(base);
      return found.sort();
    },
  };
}

/** A workspace held in memory. Used by tests and by a dry run that must write nothing. */
export function memoryWorkspace(
  files: Record<string, string>,
  options: { root?: string; contentDir?: string } = {},
): Workspace & { snapshot(): Record<string, string> } {
  const root = options.root ?? '/project';
  const contentDir = options.contentDir ?? 'docs';
  const store = new Map(Object.entries(files));
  const at = (file: string) => safePath({ root, contentDir }, file);

  return {
    root,
    contentDir,

    async read(file) {
      return store.get(at(file)) ?? null;
    },
    async write(file, content) {
      store.set(at(file), content);
    },
    async remove(file) {
      store.delete(at(file));
    },
    async move(from, to) {
      const source = at(from);
      const target = at(to);
      const content = store.get(source);
      if (content === undefined) throw new WorkspaceError(`"${from}" does not exist.`);
      store.delete(source);
      store.set(target, content);
    },
    async exists(file) {
      return store.has(at(file));
    },
    async list() {
      return [...store.keys()].sort();
    },
    snapshot() {
      return Object.fromEntries(store);
    },
  };
}
