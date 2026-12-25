/** The smallest set of changes that turns one list into another, found with Myers' method. */

export interface Hunk {
  oldFrom: number;
  oldTo: number;
  newFrom: number;
  newTo: number;
}

/** Past this many differences the middle is treated as one change, which is always correct. */
const LIMIT = 200;

/** Changes with fewer than `join` equal parts between them are reported as one. */
export function diff<T>(old: T[], now: T[], same: (a: T, b: T) => boolean, join = 1): Hunk[] {
  let start = 0;
  while (start < old.length && start < now.length && same(old[start]!, now[start]!)) start += 1;
  let oldEnd = old.length;
  let newEnd = now.length;
  while (oldEnd > start && newEnd > start && same(old[oldEnd - 1]!, now[newEnd - 1]!)) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  if (start === oldEnd && start === newEnd) return [];
  const whole = { oldFrom: start, oldTo: oldEnd, newFrom: start, newTo: newEnd };
  if (start === oldEnd || start === newEnd) return [whole];
  const pairs = matches(old, now, whole, same);
  if (!pairs) return [whole];

  const hunks: Hunk[] = [];
  let [i, j] = [start, start];
  for (const [a, b] of [...pairs, [oldEnd, newEnd] as const]) {
    if (a > i || b > j) {
      const last = hunks.at(-1);
      if (last && i - last.oldTo < join) {
        last.oldTo = a;
        last.newTo = b;
      } else hunks.push({ oldFrom: i, oldTo: a, newFrom: j, newTo: b });
    }
    i = a + 1;
    j = b + 1;
  }
  return hunks;
}

/** The pairs of positions that stay the same between the two ends of `span`. */
function matches<T>(
  old: T[],
  now: T[],
  span: Hunk,
  same: (a: T, b: T) => boolean,
): [number, number][] | null {
  const n = span.oldTo - span.oldFrom;
  const m = span.newTo - span.newFrom;
  const furthest = new Map<number, number>([[1, 0]]);
  const history: Map<number, number>[] = [];
  for (let d = 0; d <= Math.min(n + m, LIMIT); d++) {
    history.push(new Map(furthest));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && furthest.get(k - 1)! < furthest.get(k + 1)!);
      let x = down ? furthest.get(k + 1)! : furthest.get(k - 1)! + 1;
      while (x < n && x - k < m && same(old[span.oldFrom + x]!, now[span.newFrom + x - k]!)) x += 1;
      furthest.set(k, x);
      if (x >= n && x - k >= m) return retrace(history, n, m, span);
    }
  }
  return null;
}

function retrace(history: Map<number, number>[], n: number, m: number, span: Hunk): [number, number][] {
  const pairs: [number, number][] = [];
  let x = n;
  let y = m;
  for (let d = history.length - 1; d >= 0; d--) {
    const furthest = history[d]!;
    const k = x - y;
    const down = k === -d || (k !== d && furthest.get(k - 1)! < furthest.get(k + 1)!);
    const before = down ? k + 1 : k - 1;
    const fromX = furthest.get(before)!;
    const fromY = fromX - before;
    while (x > fromX && y > fromY && x > 0 && y > 0) {
      x -= 1;
      y -= 1;
      pairs.push([span.oldFrom + x, span.newFrom + y]);
    }
    x = fromX;
    y = fromY;
  }
  return pairs.reverse();
}
