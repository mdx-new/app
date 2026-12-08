/** Small path helpers shared by the importers. */
import path from 'node:path';

/** Whether `target` is `root` itself or below it, after both are made absolute. */
export function inside(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
