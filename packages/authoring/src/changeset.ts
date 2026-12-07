/**
 * A change set: every edit an agent makes, as one reviewable unit.
 *
 * An agent never writes a file directly. It proposes a change set, which is checked,
 * shown as a diff, and only then applied. That is what makes a multi-file edit safe: the
 * whole set is validated before anything is written, and if one file cannot be written the
 * others are put back.
 *
 * Nothing here knows who is asking or whether they are allowed to. That is the caller's
 * job, because only the caller knows about people, tokens and approvals.
 */
import { type Workspace, WorkspaceError } from './workspace.ts';

export type ChangeOperation =
  | { kind: 'create'; path: string; content: string }
  | { kind: 'update'; path: string; content: string }
  | { kind: 'delete'; path: string }
  | { kind: 'move'; from: string; to: string };

export interface ChangeSet {
  id: string;
  /** One line a person reads in a list. */
  title: string;
  /** Why the change was made, in the agent's words. */
  summary: string;
  operations: ChangeOperation[];
  /** Warnings the agent should pass on, such as links that will break. */
  notes: string[];
  createdAt: number;
}

export interface FileChange {
  path: string;
  operation: ChangeOperation['kind'];
  before: string | null;
  after: string | null;
  diff: string;
}

export interface ChangePreview {
  files: FileChange[];
  additions: number;
  deletions: number;
}

export class ChangeSetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChangeSetError';
  }
}

let counter = 0;

/** A change set with an id that is unique within this process. */
export function changeSet(input: {
  title: string;
  summary?: string;
  operations: ChangeOperation[];
  notes?: string[];
  id?: string;
  createdAt?: number;
}): ChangeSet {
  if (!input.title.trim()) throw new ChangeSetError('A change set needs a title.');
  if (input.operations.length === 0) throw new ChangeSetError('A change set needs at least one change.');
  counter += 1;
  return {
    id: input.id ?? `change_${Date.now().toString(36)}_${counter.toString(36)}`,
    title: input.title.trim(),
    summary: input.summary?.trim() ?? '',
    operations: input.operations,
    notes: input.notes ?? [],
    createdAt: input.createdAt ?? Date.now(),
  };
}

/** Every path the set touches, in the order it touches them. */
export function touchedPaths(set: ChangeSet): string[] {
  return set.operations.flatMap((operation) =>
    operation.kind === 'move' ? [operation.from, operation.to] : [operation.path],
  );
}

/**
 * Checks the set against the workspace without writing anything.
 *
 * The rules are the ones a person would apply by hand: a new file must not already exist,
 * an edit must have something to edit, and no two operations may fight over one path.
 */
export async function checkChanges(workspace: Workspace, set: ChangeSet): Promise<void> {
  const seen = new Set<string>();
  for (const operation of set.operations) {
    const paths = operation.kind === 'move' ? [operation.from, operation.to] : [operation.path];
    for (const file of paths) {
      if (seen.has(file)) throw new ChangeSetError(`"${file}" is changed twice in one change set.`);
      seen.add(file);
    }
    if (operation.kind === 'create') {
      if (await workspace.exists(operation.path)) {
        throw new ChangeSetError(`"${operation.path}" already exists. Use update_page to change it.`);
      }
    } else if (operation.kind === 'update' || operation.kind === 'delete') {
      if (!(await workspace.exists(operation.path))) {
        throw new ChangeSetError(`"${operation.path}" does not exist.`);
      }
    } else {
      if (!(await workspace.exists(operation.from))) {
        throw new ChangeSetError(`"${operation.from}" does not exist.`);
      }
      if (await workspace.exists(operation.to)) {
        throw new ChangeSetError(`"${operation.to}" already exists.`);
      }
    }
  }
}

/** What the set would do, as a diff a person can read before approving it. */
export async function previewChanges(workspace: Workspace, set: ChangeSet): Promise<ChangePreview> {
  await checkChanges(workspace, set);
  const files: FileChange[] = [];
  let additions = 0;
  let deletions = 0;

  for (const operation of set.operations) {
    if (operation.kind === 'create') {
      const diff = diffLines('', operation.content, operation.path);
      additions += countLines(operation.content);
      files.push({ path: operation.path, operation: 'create', before: null, after: operation.content, diff });
    } else if (operation.kind === 'update') {
      const before = (await workspace.read(operation.path)) ?? '';
      const diff = diffLines(before, operation.content, operation.path);
      const counts = countDiff(diff);
      additions += counts.additions;
      deletions += counts.deletions;
      files.push({ path: operation.path, operation: 'update', before, after: operation.content, diff });
    } else if (operation.kind === 'delete') {
      const before = (await workspace.read(operation.path)) ?? '';
      const diff = diffLines(before, '', operation.path);
      deletions += countLines(before);
      files.push({ path: operation.path, operation: 'delete', before, after: null, diff });
    } else {
      const before = (await workspace.read(operation.from)) ?? '';
      files.push({
        path: operation.to,
        operation: 'move',
        before,
        after: before,
        diff: `rename ${operation.from} -> ${operation.to}\n`,
      });
    }
  }

  return { files, additions, deletions };
}

/**
 * Writes the set, or writes nothing at all.
 *
 * Every file is read first, so a failure halfway through can put back what was already
 * changed. A half-applied edit is worse than a refused one: the next build would show a
 * site that matches neither the old state nor the new one.
 */
export async function applyChanges(workspace: Workspace, set: ChangeSet): Promise<string[]> {
  await checkChanges(workspace, set);
  const snapshot = new Map<string, string | null>();
  for (const file of touchedPaths(set)) snapshot.set(file, await workspace.read(file));

  const written: string[] = [];
  try {
    for (const operation of set.operations) {
      if (operation.kind === 'create' || operation.kind === 'update') {
        await workspace.write(operation.path, operation.content);
        written.push(operation.path);
      } else if (operation.kind === 'delete') {
        await workspace.remove(operation.path);
        written.push(operation.path);
      } else {
        await workspace.move(operation.from, operation.to);
        written.push(operation.to);
      }
    }
  } catch (error) {
    for (const [file, content] of snapshot) {
      try {
        if (content === null) await workspace.remove(file);
        else await workspace.write(file, content);
      } catch {
        // Putting one file back failed; keep restoring the rest and report the first error.
      }
    }
    throw error instanceof WorkspaceError ? error : new ChangeSetError((error as Error).message);
  }
  return written;
}

const countLines = (text: string) => (text ? text.replace(/\n$/, '').split('\n').length : 0);

function countDiff(diff: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
    else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
  }
  return { additions, deletions };
}

/** Above this many lines a page is shown as replaced rather than compared line by line. */
const DIFF_LIMIT = 1500;

/**
 * A unified diff, with three lines of context.
 *
 * Documentation pages are small, so a straightforward longest-common-subsequence is fast
 * enough and easy to trust. A very large file falls back to "everything changed", which is
 * still honest and still reviewable.
 */
export function diffLines(before: string, after: string, file: string): string {
  const a = before ? before.replace(/\n$/, '').split('\n') : [];
  const b = after ? after.replace(/\n$/, '').split('\n') : [];
  const header = `--- a/${file}\n+++ b/${file}\n`;

  if (a.length > DIFF_LIMIT || b.length > DIFF_LIMIT) {
    const removed = a.map((line) => `-${line}`).join('\n');
    const added = b.map((line) => `+${line}`).join('\n');
    return `${header}@@ -1,${a.length} +1,${b.length} @@\n${[removed, added].filter(Boolean).join('\n')}\n`;
  }

  // table[i][j] is the length of the longest common subsequence of a[i:] and b[j:].
  const table: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  type Row = { type: 'same' | 'add' | 'del'; text: string; aLine: number; bLine: number };
  const rows: Row[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', text: a[i]!, aLine: i + 1, bLine: j + 1 });
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      rows.push({ type: 'del', text: a[i]!, aLine: i + 1, bLine: j + 1 });
      i++;
    } else {
      rows.push({ type: 'add', text: b[j]!, aLine: i + 1, bLine: j + 1 });
      j++;
    }
  }
  while (i < a.length) rows.push({ type: 'del', text: a[i]!, aLine: ++i, bLine: j + 1 });
  while (j < b.length) rows.push({ type: 'add', text: b[j]!, aLine: i + 1, bLine: ++j });

  const changed = rows.map((row, index) => (row.type === 'same' ? -1 : index)).filter((index) => index >= 0);
  if (changed.length === 0) return `${header}`;

  // Group nearby changes into hunks, with three unchanged lines around each.
  const CONTEXT = 3;
  const hunks: { start: number; end: number }[] = [];
  for (const index of changed) {
    const start = Math.max(0, index - CONTEXT);
    const end = Math.min(rows.length - 1, index + CONTEXT);
    const last = hunks.at(-1);
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
    else hunks.push({ start, end });
  }

  const out = [header.trimEnd()];
  for (const hunk of hunks) {
    const slice = rows.slice(hunk.start, hunk.end + 1);
    const aStart = slice[0]!.aLine;
    const bStart = slice[0]!.bLine;
    const aCount = slice.filter((row) => row.type !== 'add').length;
    const bCount = slice.filter((row) => row.type !== 'del').length;
    out.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
    for (const row of slice) {
      out.push(`${row.type === 'same' ? ' ' : row.type === 'add' ? '+' : '-'}${row.text}`);
    }
  }
  return `${out.join('\n')}\n`;
}
