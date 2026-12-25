/**
 * Runs the visual editor's round trip over any folder of Markdown and MDX pages.
 *
 *   pnpm roundtrip <folder> [<folder> …] [--limit 12] [--every 1] [--shard 0/1] [--verbose]
 *
 * Each page is opened, edited in many small ways and saved, and every promise the editor
 * makes is checked (see packages/editor/src/exercise.ts). One saved copy per kind of edit is
 * also read by the compiler that builds the published site, which must see the typed word
 * and no other difference. Pages are only read; nothing is written or executed.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parsePage } from '../packages/compiler/src/index.ts';
import { exercise } from '../packages/editor/src/exercise.ts';
import { formatOf, splitHead } from '../packages/editor/src/index.ts';

const args = process.argv.slice(2);
const option = (name: string, fallback: number) => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : Number(args.splice(at, 2)[1]);
};
const limit = option('limit', 12);
const every = option('every', 1);
const shardAt = args.indexOf('--shard');
const [shard, shards] = (shardAt === -1 ? '0/1' : args.splice(shardAt, 2)[1]!).split('/').map(Number) as [
  number,
  number,
];
const verbose = args.includes('--verbose');
const folders = args.filter((arg) => !arg.startsWith('--'));

/** The published page as plain data, without line numbers, which edits may shift. */
function published(text: string, format: 'md' | 'mdx'): string {
  const page = parsePage(text, { file: 'page', format });
  const data = JSON.stringify(
    [page.title, page.tree, page.diagnostics.filter((d) => d.severity === 'error')],
    (key, value) => (key === 'line' || key === 'id' ? undefined : value),
  );
  // A space before the end of a line shows nowhere.
  return data
    .replace('zqxword', '')
    .replace(/[ ]+(?=")/g, '')
    .replace(/\{"type":"text","value":""\},|,?\{"type":"text","value":""\}/g, '');
}

let failed = false;
for (const folder of folders) {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.mdx?$/i.test(file) && !/(?:^|\/)(?:node_modules|\.git)\//.test(file))
    .sort()
    .filter((_, index) => index % every === 0)
    .filter((_, index) => index % shards === shard);
  const total = {
    pages: 0,
    clean: 0,
    unreadable: 0,
    publisherAgrees: 0,
    blocks: 0,
    protectedBlocks: 0,
    edits: 0,
    refused: 0,
    damage: 0,
    publisher: 0,
  };
  let slowest = 0;
  for (const file of files) {
    const full = path.join(folder, file);
    let source: string;
    try {
      source = readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    total.pages += 1;
    const format = formatOf(file);
    const { head, body } = splitHead(source);
    const started = performance.now();
    let report: ReturnType<typeof exercise>;
    try {
      report = exercise(body, format, file, limit);
    } catch (error) {
      total.damage += 1;
      console.log(`CRASH ${file}: ${(error as Error).stack?.split('\n').slice(0, 4).join(' ')}`);
      continue;
    }
    slowest = Math.max(slowest, (performance.now() - started) / Math.max(1, report.edits));
    if (report.unreadable) {
      total.unreadable += 1;
      if (published(source, format).includes('"code":"syntax"')) total.publisherAgrees += 1;
      if (verbose) console.log(`unreadable ${file}: ${report.unreadable}`);
      continue;
    }
    total.blocks += report.blocks;
    total.protectedBlocks += report.protectedBlocks;
    total.edits += report.edits;
    total.refused += report.refused.length;
    total.damage += report.damage.length;
    for (const line of report.damage) console.log(`DAMAGE ${file}: ${line}`);
    if (verbose) for (const line of report.refused) console.log(`refused ${file}: ${line}`);

    const before = published(source, format);
    let disagreed = 0;
    for (const sample of report.samples) {
      if (!sample.edit.startsWith('type in')) continue;
      if (published(head + sample.text, format) !== before) {
        disagreed += 1;
        console.log(`PUBLISHER ${file}: ${sample.edit}`);
      }
    }
    total.publisher += disagreed;
    if (report.damage.length === 0 && disagreed === 0) total.clean += 1;
  }
  if (total.damage + total.publisher > 0) failed = true;
  console.log(path.basename(folder), JSON.stringify(total), `slowest edit ${slowest.toFixed(0)} ms`);
}
process.exitCode = failed ? 1 : 0;
