/** Small path helpers shared by the importers. */
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

/** Whether `target` is `root` itself or below it, after both are made absolute. */
export function inside(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Whether `target` exists and its real path (following symlinks) stays inside `root`'s real path. */
export function insideReal(root: string, target: string): boolean {
  if (!inside(root, target) || !existsSync(target)) return false;
  try {
    return inside(realpathSync(root), realpathSync(target));
  } catch {
    return false;
  }
}
