/** A fixed-window counter kept in the database, so the limit holds across restarts. */
import { sql } from 'kysely';
import type { Db } from './db/index.ts';

export interface Limit {
  allowed: boolean;
  retryAfterSeconds: number;
}

export async function hit(db: Db, key: string, max: number, windowMs: number): Promise<Limit> {
  const now = Date.now();
  const windowStart = now - (now % windowMs);
  const result = await sql<{ count: number }>`
    insert into rate_limit (key, window_start, count) values (${key}, ${windowStart}, 1)
    on conflict (key) do update set
      count = case when rate_limit.window_start = ${windowStart} then rate_limit.count + 1 else 1 end,
      window_start = ${windowStart}
    returning count
  `.execute(db);
  const count = Number(result.rows[0]?.count ?? 1);
  // Occasionally prune stale windows (>24h old) so the table stays bounded under traffic.
  if (count === 1 && now % 97 === 0) {
    await db
      .deleteFrom('rate_limit')
      .where('window_start', '<', now - 86_400_000)
      .execute()
      .catch(() => {});
  }
  return { allowed: count <= max, retryAfterSeconds: Math.ceil((windowStart + windowMs - now) / 1000) };
}
