/**
 * Where a proposed change waits for a person.
 *
 * An agent proposes; a person approves. That is the whole safety story, so the proposal has
 * to survive longer than the agent's run: it is written down, listed, and applied later by
 * whoever is allowed to. The same interface is backed by a folder (the command line) and by
 * the database (a server), so the tools above it do not care which.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applyChanges, type ChangeSet, previewChanges } from './changeset.ts';
import type { Workspace } from './workspace.ts';

export type ChangeStatus = 'proposed' | 'applied' | 'rejected';

export interface StoredChange {
  set: ChangeSet;
  status: ChangeStatus;
  /** Who proposed it, when the caller knows. */
  actor?: string;
  createdAt: number;
  decidedAt?: number;
  appliedAt?: number;
}

export interface ChangeStore {
  save(set: ChangeSet, actor?: string): Promise<StoredChange>;
  list(): Promise<StoredChange[]>;
  get(id: string): Promise<StoredChange | null>;
  /** Writes the change to the documentation folder. */
  apply(id: string): Promise<StoredChange>;
  reject(id: string): Promise<StoredChange>;
}

export class ChangeStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChangeStoreError';
  }
}

/**
 * A store that keeps each proposal as one JSON file.
 *
 * `autoApply` is for a person who started the tool saying "write as you go": the proposal
 * is still recorded, so there is a history, but it is applied at once. Without it, nothing
 * is written until `apply` is called.
 */
export function fileChangeStore(
  workspace: Workspace,
  options: { dir: string; autoApply?: boolean },
): ChangeStore {
  const folder = path.resolve(options.dir);
  const fileOf = (id: string) => path.join(folder, `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

  const read = async (id: string): Promise<StoredChange | null> => {
    try {
      return JSON.parse(await readFile(fileOf(id), 'utf8')) as StoredChange;
    } catch {
      return null;
    }
  };

  const write = async (stored: StoredChange): Promise<StoredChange> => {
    await mkdir(folder, { recursive: true });
    await writeFile(fileOf(stored.set.id), JSON.stringify(stored, null, 2), 'utf8');
    return stored;
  };

  const store: ChangeStore = {
    async save(set, actor) {
      const stored: StoredChange = {
        set,
        status: 'proposed',
        ...(actor ? { actor } : {}),
        createdAt: Date.now(),
      };
      await write(stored);
      if (options.autoApply) return store.apply(set.id);
      return stored;
    },

    async list() {
      let names: string[];
      try {
        names = await readdir(folder);
      } catch {
        return [];
      }
      const all: StoredChange[] = [];
      for (const name of names.filter((entry) => entry.endsWith('.json'))) {
        try {
          all.push(JSON.parse(await readFile(path.join(folder, name), 'utf8')) as StoredChange);
        } catch {
          // A half-written file is skipped rather than breaking the list.
        }
      }
      return all.sort((a, b) => b.createdAt - a.createdAt);
    },

    get: read,

    async apply(id) {
      const stored = await read(id);
      if (!stored) throw new ChangeStoreError(`There is no change called ${id}.`);
      if (stored.status === 'applied') return stored;
      if (stored.status === 'rejected') throw new ChangeStoreError(`Change ${id} was rejected.`);
      await applyChanges(workspace, stored.set);
      return write({ ...stored, status: 'applied', decidedAt: Date.now(), appliedAt: Date.now() });
    },

    async reject(id) {
      const stored = await read(id);
      if (!stored) throw new ChangeStoreError(`There is no change called ${id}.`);
      if (stored.status === 'applied') throw new ChangeStoreError(`Change ${id} was already applied.`);
      return write({ ...stored, status: 'rejected', decidedAt: Date.now() });
    },
  };

  return store;
}

/** What a proposal looks like in a list: enough to decide whether to read it. */
export function describeChange(stored: StoredChange): string {
  const files = stored.set.operations.length;
  const when = new Date(stored.createdAt).toISOString().replace('T', ' ').slice(0, 16);
  return `${stored.set.id}  ${stored.status.padEnd(8)}  ${when}  ${files} file(s)  ${stored.set.title}`;
}

/** The diff a person reads before approving. */
export async function changePreview(workspace: Workspace, set: ChangeSet): Promise<string> {
  const preview = await previewChanges(workspace, set);
  const lines = [
    `${set.title}`,
    set.summary ? `\n${set.summary}` : '',
    ...(set.notes.length ? ['', ...set.notes.map((note) => `Note: ${note}`)] : []),
    '',
    ...preview.files.map((file) => file.diff),
    `${preview.files.length} file(s), +${preview.additions} -${preview.deletions}`,
  ];
  return lines.filter((line) => line !== undefined).join('\n');
}
