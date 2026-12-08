/** Search quality on real documentation: see quality.ts for the queries and the score. */
import { describe, expect, it } from 'vitest';
import { evaluate } from './quality.ts';

describe('search quality', () => {
  it('finds what a reader would expect for realistic questions', async () => {
    const report = await evaluate();
    // A loose floor: it fails on a large regression, not on small differences.
    // The score when this was written: MRR 0.965, hits@1 94%, hits@3 99%, hits@5 100%.
    expect(report.mrr).toBeGreaterThanOrEqual(0.85);
    expect(report.hits[3]).toBeGreaterThanOrEqual(0.9);
    expect(report.hits[5]).toBeGreaterThanOrEqual(0.95);
  });
});
