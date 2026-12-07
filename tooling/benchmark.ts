/**
 * Builds a made-up documentation site of any size and reports time, memory and the
 * JavaScript a reader downloads, against the targets in product/01 §5.
 *
 *   pnpm benchmark          1,000 pages
 *   pnpm benchmark 10000    10,000 pages
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from '../packages/engine/src/index.ts';
import { search } from '../packages/search/src/query.ts';

const count = Number(process.argv[2] ?? 1000);
if (!Number.isInteger(count) || count < 1) throw new Error('Give a number of pages.');

const root = mkdtempSync(path.join(tmpdir(), 'docs-benchmark-'));
const write = (file: string, content: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), content);
};

const WORDS = 'event delivery signature retry endpoint webhook request response limit token'.split(' ');
const sentence = (seed: number) =>
  `${Array.from({ length: 14 }, (_, i) => WORDS[(seed * 7 + i * 3) % WORDS.length]).join(' ')}.`;
const pageFile = (n: number) => `docs/section-${Math.floor(n / 50)}/page-${n}.mdx`;
const page = (n: number) => `---
title: Page ${n}
description: ${sentence(n)}
---

${sentence(n + 1)} ${sentence(n + 2)} See [the next page](./page-${n % 50 === 49 || n === count - 1 ? n : n + 1}.mdx).

## Setup

${sentence(n + 3)}

\`\`\`ts
const result = await client.send({ id: ${n}, type: 'invoice.paid' });
\`\`\`

<Callout type="tip">${sentence(n + 4)}</Callout>

## Options

| Name | Meaning |
| --- | --- |
| \`limit\` | ${sentence(n + 5)} |
`;

try {
  write('docs.config.json', JSON.stringify({ name: 'Benchmark' }));
  write('docs/index.md', '# Home\n\nStart here.\n');
  for (let n = 0; n < count; n++) write(pageFile(n), page(n));

  const cold = await build({ root });
  const peak = process.resourceUsage().maxRSS / 1024;
  const problems = cold.diagnostics.filter((d) => d.severity === 'error').length;

  write(pageFile(1), `${page(1)}\nOne more sentence.\n`);
  const incremental = await build({ root });

  const assets = path.join(root, 'dist/site/_docs');
  const javascript = readdirSync(assets)
    .filter((name) => /^(site|theme)\.\w+\.js$/.test(name))
    .reduce((total, name) => total + gzipSync(readFileSync(path.join(assets, name))).length, 0);

  // What a reader's browser downloads for its first search, and how long answering takes.
  const folder = path.join(assets, 'search');
  const listed = JSON.parse(readFileSync(path.join(folder, 'index.json'), 'utf8')) as {
    partitions: { version: string; files: Record<string, string> }[];
  };
  const fetched = new Map<string, unknown>();
  let downloaded = 0;
  const sources = listed.partitions.map((part) => ({
    version: part.version,
    read: async (name: string) => {
      const file = part.files[name]!;
      if (!fetched.has(file)) {
        const content = readFileSync(path.join(folder, file));
        downloaded += gzipSync(content).length;
        if (process.env.SHOW) console.log('   ', name, gzipSync(content).length, content.length);
        fetched.set(file, JSON.parse(content.toString('utf8')));
      }
      return fetched.get(file);
    },
  }));
  await search(sources, 'webhook signature');
  const firstSearch = downloaded;
  const started = performance.now();
  const questions = 20;
  for (let i = 0; i < questions; i++) await search(sources, 'webhook signature retry');
  const answer = (performance.now() - started) / questions;

  const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
  console.log(`Pages              ${cold.stats.pages} (${problems} errors)`);
  console.log(`Cold build         ${seconds(cold.stats.milliseconds)}   target for 10,000: under 60 s`);
  console.log(`Peak memory        ${peak.toFixed(0)} MB   target: under 2048 MB`);
  console.log(
    `One page changed   ${seconds(incremental.stats.milliseconds)}, ${incremental.stats.rendered} page redrawn`,
  );
  console.log(`JavaScript, gzip   ${(javascript / 1024).toFixed(1)} KB   target: under 30 KB`);
  console.log(`First search, gzip ${(firstSearch / 1024).toFixed(0)} KB   target: under 100 KB`);
  console.log(`Answering a search ${answer.toFixed(1)} ms   target: under 50 ms`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
