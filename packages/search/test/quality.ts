/**
 * How well search answers realistic questions on the documentation that is already in
 * this repository, rather than on made-up pages with a handful of words.
 *
 * Each query lists the page or section a reader would expect to find. The score is the
 * rank of the first expected result: MRR (mean of 1/rank) and how often it is in the
 * first one, three or five results.
 *
 * Run it directly to see every query:
 *
 *   pnpm exec tsx packages/search/test/quality.ts
 *
 * The test beside it (quality.test.ts) keeps the overall score from falling far.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parsePage } from '../../compiler/src/index.ts';
import { buildIndex, type IndexedPage, type PartitionSource, search, sectionsOf } from '../src/index.ts';

/** One question, and the pages (or `page#heading`) a reader would expect. */
export interface Query {
  query: string;
  expect: string[];
}

/** The documentation in this repository: our own guides and the Kestrel sample site. */
const ROOTS = ['apps/docs/docs', 'examples/kestrel/docs'];

const repository = path.resolve(import.meta.dirname, '../../..');

function files(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : 1,
  )) {
    // Older versions of the sample site are left out: they repeat the same pages.
    if (entry.name === '_versions') continue;
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...files(full));
    else if (/\.mdx?$/.test(entry.name)) found.push(full);
  }
  return found;
}

/** `/get-started/authentication`, with `index` pages at the folder's own address. */
function routeOf(root: string, file: string): string {
  const relative = path.relative(root, file).replace(/\.mdx?$/, '');
  const parts = relative.split(path.sep);
  if (parts.at(-1) === 'index') parts.pop();
  return `/${parts.join('/')}`;
}

export function corpus(): IndexedPage[] {
  return ROOTS.flatMap((root) => {
    const folder = path.join(repository, root);
    return files(folder).map((file) => {
      const parsed = parsePage(readFileSync(file, 'utf8'), {
        file,
        format: file.endsWith('.mdx') ? 'mdx' : 'md',
      });
      const front = parsed.frontMatter;
      return {
        route: routeOf(folder, file),
        version: 'v1',
        title: front.title ?? parsed.title ?? routeOf(folder, file),
        description: front.description ?? '',
        tags: front.tags ?? [],
        access: [],
        sections: sectionsOf(parsed.tree),
      };
    });
  });
}

export const QUERIES: Query[] = [
  // Page-level questions.
  { query: 'private pages', expect: ['/self-hosting', '/configuration'] },
  { query: 'redirects', expect: ['/hosting', '/import-a-site'] },
  { query: 'rate limit', expect: ['/reference/limits', '/assistant', '/self-hosting'] },
  { query: 'MDX.new', expect: ['/'] },
  { query: 'how do I change the logo', expect: ['/customize'] },
  { query: 'environment variables for the server', expect: ['/configuration'] },
  { query: 'hide a page from search', expect: ['/configuration#page-front-matter'] },
  { query: 'theme preset', expect: ['/customize'] },
  { query: 'docker compose', expect: ['/self-hosting'] },
  { query: 'base path', expect: ['/hosting', '/configuration'] },
  { query: 'GitHub Pages', expect: ['/hosting'] },
  { query: 'nginx', expect: ['/hosting'] },
  { query: 'S3 storage', expect: ['/self-hosting', '/hosting'] },
  { query: 'backup', expect: ['/self-hosting'] },
  { query: 'APP_SECRET', expect: ['/configuration', '/self-hosting'] },
  { query: 'PostgreSQL', expect: ['/self-hosting', '/configuration'] },
  { query: 'github webhook secret', expect: ['/connect-a-repository'] },
  { query: 'pull request', expect: ['/authoring'] },
  { query: 'audit log', expect: ['/authoring'] },
  { query: 'agent token', expect: ['/authoring'] },
  { query: 'MCP tools', expect: ['/agents', '/authoring'] },
  { query: 'llms.txt', expect: ['/agents'] },
  { query: 'API key for the assistant', expect: ['/assistant'] },
  { query: 'monthly cap', expect: ['/assistant'] },
  { query: 'font', expect: ['/customize'] },
  { query: 'theme folder', expect: ['/customize'] },
  { query: 'import mkdocs', expect: ['/import-a-site'] },
  { query: 'Mintlify', expect: ['/import-a-site'] },
  { query: 'GitBook', expect: ['/import-a-site'] },
  { query: 'Docusaurus', expect: ['/import-a-site'] },
  { query: 'version numbers', expect: ['/versions'] },
  { query: 'upgrade', expect: ['/versions', '/self-hosting'] },
  { query: 'feedback roadmap', expect: ['/feedback'] },
  { query: 'changelog', expect: ['/feedback'] },
  { query: 'votes', expect: ['/feedback'] },
  { query: 'margin notes', expect: ['/write-pages'] },
  { query: 'keyboard shortcuts', expect: ['/write-pages'] },
  { query: 'edit in the dashboard', expect: ['/edit-in-the-dashboard'] },
  { query: 'local development', expect: ['/local-development'] },
  { query: 'portability', expect: ['/portability'] },
  { query: 'offline bundle', expect: ['/portability', '/agents'] },
  { query: 'postgres backup', expect: ['/self-hosting#backups'] },
  { query: 'cloudflare pages', expect: ['/hosting#cloudflare-pages'] },
  { query: 'retry schedule', expect: ['/webhooks/retries#the-schedule'] },
  { query: 'rotating my api key', expect: ['/get-started/authentication'] },
  { query: 'rotate key', expect: ['/get-started/authentication'] },
  { query: 'too many requests', expect: ['/reference/errors', '/reference/limits'] },
  { query: 'run code examples', expect: ['/write-pages#examples-that-are-checked'] },
  { query: 'sign in with google', expect: ['/configuration#sign-in-providers'] },
  { query: 'eject footer', expect: ['/customize#replace-a-part-of-the-layout'] },
  { query: 'agent scopes', expect: ['/authoring#permissions'] },
  { query: 'stale pages', expect: ['/authoring#keeping-docs-in-step-with-code'] },
  { query: 'logo links footer', expect: ['/customize#logo-links-and-footer'] },
  { query: 'server settings', expect: ['/configuration#server-settings'] },
  { query: 'email settings', expect: ['/configuration#email'] },
  { query: 'page front matter', expect: ['/configuration#page-front-matter'] },
  { query: 'github app permissions', expect: ['/connect-a-repository#create-the-app-once-per-server'] },
  { query: 'postgres password', expect: ['/self-hosting#postgresql'] },
  // The sample site.
  { query: 'verify signature', expect: ['/webhooks/signatures'] },
  { query: 'HMAC', expect: ['/webhooks/signatures'] },
  { query: 'retry backoff', expect: ['/webhooks/retries'] },
  { query: 'rate limits', expect: ['/reference/limits'] },
  { query: 'bearer token', expect: ['/get-started/authentication'] },
  { query: 'quickstart', expect: ['/get-started/quickstart'] },
  { query: 'error codes', expect: ['/reference/errors'] },
  { query: 'on-call runbook', expect: ['/internal/runbook'] },
  // Words typed with mistakes.
  { query: 'authentcation', expect: ['/get-started/authentication'] },
  { query: 'confguration', expect: ['/configuration'] },
  { query: 'signatrue', expect: ['/webhooks/signatures'] },
  { query: 'reidrects', expect: ['/hosting', '/import-a-site'] },
  { query: 'postgress', expect: ['/self-hosting', '/configuration'] },
  // Questions whose answer is a section, not the top of a page.
  { query: 'webhook url', expect: ['/connect-a-repository#create-the-app-once-per-server'] },
  { query: 'restore backup', expect: ['/self-hosting#restore'] },
  { query: 'nojekyll', expect: ['/hosting#github-pages'] },
  { query: 'cloudfront', expect: ['/hosting#amazon-s3-and-cloudfront'] },
  { query: 'duplicate request', expect: ['/feedback#finding-the-duplicate-before-it-is-written'] },
  { query: 'apply scope', expect: ['/authoring#permissions'] },
  { query: 'turn on the assistant', expect: ['/assistant#turn-it-on'] },
  {
    query: 'trusted proxies',
    expect: ['/self-hosting#put-it-on-the-internet', '/configuration#addresses-and-network'],
  },
];

export interface Result extends Query {
  /** 1-based place of the first expected result, or 0 when none was found. */
  rank: number;
  top: string;
}

export interface Report {
  results: Result[];
  mrr: number;
  hits: { 1: number; 3: number; 5: number };
}

/** Runs every query against an index of the repository's documentation. */
export async function evaluate(pages: IndexedPage[] = corpus(), queries: Query[] = QUERIES): Promise<Report> {
  const index = buildIndex(pages, 'en');
  const sources: PartitionSource[] = index.map((part) => ({
    version: part.version,
    read: async (name) => JSON.parse(part.files[name]!),
  }));

  const results: Result[] = [];
  for (const { query, expect } of queries) {
    const hits = await search(sources, query);
    const rank =
      hits.findIndex((hit) => {
        const where = hit.anchor ? `${hit.route}#${hit.anchor}` : hit.route;
        return expect.some((wanted) => (wanted.includes('#') ? wanted === where : wanted === hit.route));
      }) + 1;
    results.push({ query, expect, rank, top: hits[0] ? `${hits[0].route}#${hits[0].anchor}` : '' });
  }

  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    results,
    mrr: mean(results.map((result) => (result.rank ? 1 / result.rank : 0))),
    hits: {
      1: results.filter((result) => result.rank === 1).length / results.length,
      3: results.filter((result) => result.rank > 0 && result.rank <= 3).length / results.length,
      5: results.filter((result) => result.rank > 0 && result.rank <= 5).length / results.length,
    },
  };
}

/** A compact line per query, then the totals. */
export function format(report: Report): string {
  const percent = (value: number) => `${(value * 100).toFixed(0)}%`;
  const lines = report.results.map(
    (result) =>
      `${result.rank ? `#${String(result.rank).padEnd(2)}` : 'miss'} ${result.query.padEnd(34)} ` +
      `${result.expect.join(' | ')}${result.rank ? '' : `   (first was ${result.top || 'nothing'})`}`,
  );
  lines.push(
    `MRR ${report.mrr.toFixed(3)}   ` +
      `hits@1 ${percent(report.hits[1])}   hits@3 ${percent(report.hits[3])}   ` +
      `hits@5 ${percent(report.hits[5])}   (${report.results.length} queries)`,
  );
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(format(await evaluate()));
}
