/**
 * Exact file snapshots for undo and redo across Write, Visual, Metadata, and SVG upload.
 *
 * Kept separate from `@mdxnew/editor` imports so the dashboard shell does not pull the
 * visual editor into its main bundle.
 */
export type EditOrigin = 'write' | 'visual' | 'meta' | 'other';

export interface PageHistory {
  past: string[];
  present: string;
  future: string[];
  lastOrigin: EditOrigin | null;
  lastTime: number;
}

const MAX_HISTORY = 100;
const MERGE_MS = 700;

export function createHistory(initial: string): PageHistory {
  return { past: [], present: initial, future: [], lastOrigin: null, lastTime: 0 };
}

export function recordHistory(
  history: PageHistory,
  next: string,
  origin: EditOrigin,
  now = Date.now(),
): PageHistory {
  if (next === history.present) return history;
  // Undoing back to the previous snapshot inside Tiptap pops instead of stacking duplicates.
  if (origin === 'visual' && history.past.length > 0 && history.past.at(-1) === next) {
    return {
      past: history.past.slice(0, -1),
      present: next,
      future: [history.present, ...history.future].slice(0, MAX_HISTORY),
      lastOrigin: origin,
      lastTime: now,
    };
  }
  const canMerge =
    history.past.length > 0 &&
    ((origin === 'visual' && history.lastOrigin === 'visual') ||
      (origin === 'write' && history.lastOrigin === 'write' && now - history.lastTime < MERGE_MS) ||
      (origin === 'meta' && history.lastOrigin === 'meta' && now - history.lastTime < MERGE_MS));
  if (canMerge) {
    return { ...history, present: next, future: [], lastOrigin: origin, lastTime: now };
  }
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: [],
    lastOrigin: origin,
    lastTime: now,
  };
}

export function undoHistory(history: PageHistory): PageHistory | null {
  if (history.past.length === 0) return null;
  const previous = history.past.at(-1)!;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY),
    lastOrigin: null,
    lastTime: 0,
  };
}

export function redoHistory(history: PageHistory): PageHistory | null {
  if (history.future.length === 0) return null;
  const next = history.future[0]!;
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: history.future.slice(1),
    lastOrigin: null,
    lastTime: 0,
  };
}
