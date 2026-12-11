/**
 * Cold build times for the same 1,000-page site, measured by `pnpm benchmark:compare 1000`
 * and recorded in tooling/compare/RESULTS.md (generated 2026-12-07, Apple M5 laptop with
 * 16 GB, Node 26.8.2). Each figure is the median of three runs. Update this file from
 * that report, never by hand, and keep the caveats on the page in step with it.
 */
export interface BenchmarkRow {
  tool: string;
  version: string;
  /** Seconds for a cold build of 1,000 pages. */
  seconds: number;
  /** Peak memory of the whole build process, in megabytes. */
  memoryMb: number;
  /** Gzipped HTML, CSS and JavaScript one page loads, in kilobytes. */
  pageKb: number;
}

export const BENCHMARK_DATE = '2026-12-07';

export const BENCHMARK: BenchmarkRow[] = [
  { tool: 'MDX.new', version: 'this repository', seconds: 1.47, memoryMb: 267, pageKb: 29.5 },
  { tool: 'Zensical', version: '0.1.5', seconds: 4.32, memoryMb: 451, pageKb: 92.0 },
  { tool: 'Starlight', version: '0.43.2', seconds: 5.4, memoryMb: 990, pageKb: 34.7 },
  { tool: 'Docusaurus', version: '3.10.2', seconds: 14.72, memoryMb: 2695, pageKb: 238.2 },
  { tool: 'Fumadocs', version: '16.20.0', seconds: 15.48, memoryMb: 967, pageKb: 296.0 },
];
