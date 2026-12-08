/**
 * Compares MDX.new with Docusaurus, Starlight, Fumadocs and Zensical on one
 * neutral documentation site: cold build time, peak memory and output size.
 *
 *   pnpm benchmark:compare            1,000 pages, one run per tool
 *   pnpm benchmark:compare 10000 --runs 3
 *   pnpm benchmark:compare --tools mdxnew,docusaurus --scratch /tmp/mdx-bench
 *
 * Every other tool is installed in a scratch folder outside this repository.
 * Installs and builds run one at a time. A tool that fails is named in the
 * results and the exit code stays 0, so this can run in CI.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { type Context, findTool, TOOLS } from './compare/tools.ts';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: 'string', default: '1' },
    tools: { type: 'string' },
    scratch: { type: 'string' },
    clean: { type: 'boolean', default: false },
    reuse: { type: 'boolean', default: false },
    'build-timeout': { type: 'string', default: '1200000' },
  },
});

const pages = Number(positionals[0] ?? 1000);
if (!Number.isInteger(pages) || pages < 1) throw new Error('Give a whole number of pages.');
const runs = Math.max(1, Number(values.runs));
const scratch = path.resolve(values.scratch ?? path.join(tmpdir(), 'mdx-bench'));
const buildTimeout = Number(values['build-timeout']);
const wanted = values.tools ? values.tools.split(',').map((id) => id.trim()) : TOOLS.map((t) => t.id);
const context: Context = { repo, scratch };

interface Measurement {
  seconds: number;
  memoryMb: number | null;
}

interface OutputStats {
  files: number;
  bytes: number;
  page: string | null;
  gzipPage: number;
  gzipAssets: number;
}

interface Result {
  id: string;
  name: string;
  version: string;
  measurements: Measurement[];
  output?: OutputStats;
  failure?: string;
}

const walk = (dir: string): string[] => {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walk(full));
    else if (entry.isFile()) found.push(full);
  }
  return found;
};

/** The page every tool writes, at whatever path it chooses. */
const representativePage = (files: string[], root: string): string | null => {
  const match = (file: string) =>
    /(^|\/)page-100(\/index)?\.html$/.test(path.relative(root, file).replaceAll(path.sep, '/'));
  return files.find(match) ?? files.find((f) => f.endsWith('.html')) ?? null;
};

/** Gzip size of the page's HTML plus the CSS and JavaScript it references. */
const pageWeight = (
  page: string,
  root: string,
  files: Set<string>,
): { gzipPage: number; gzipAssets: number } => {
  const html = readFileSync(page);
  const references = new Set<string>();
  const pattern = /(?:href|src)=["']([^"']+\.(?:css|js))(?:\?[^"']*)?["']/g;
  for (const found of html.toString('utf8').matchAll(pattern)) {
    const url = found[1]!;
    let file: string;
    if (url.startsWith('/')) file = path.join(root, url);
    else if (url.startsWith('http')) continue;
    else file = path.resolve(path.dirname(page), url);
    if (files.has(file)) references.add(file);
  }
  const gzipAssets = [...references].reduce((total, file) => total + gzipSync(readFileSync(file)).length, 0);
  return { gzipPage: gzipSync(html).length, gzipAssets };
};

const measureOutput = (root: string): OutputStats => {
  const files = walk(root);
  const set = new Set(files);
  const bytes = files.reduce((total, file) => total + statSync(file).size, 0);
  const page = representativePage(files, root);
  const weight = page ? pageWeight(page, root, set) : { gzipPage: 0, gzipAssets: 0 };
  return { files: files.length, bytes, page: page && path.relative(root, page), ...weight };
};

/** Runs one build, returning wall time and peak memory when the platform reports it. */
const buildOnce = (cwd: string, command: string[]): Measurement => {
  const timed = existsSync('/usr/bin/time');
  const argv = timed ? ['/usr/bin/time', '-l', ...command] : command;
  const started = performance.now();
  const result = spawnSync(argv[0]!, argv.slice(1), {
    cwd,
    encoding: 'utf8',
    timeout: buildTimeout,
    maxBuffer: 128 * 1024 * 1024,
  });
  const seconds = (performance.now() - started) / 1000;
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const tail = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n');
    throw new Error(`build exited with ${result.status}\n${tail}`);
  }
  let memoryMb: number | null = null;
  const text = result.stderr ?? '';
  // macOS prints the number before the label and counts bytes; Linux prints it after, in kilobytes.
  const rss =
    process.platform === 'darwin'
      ? /(\d+)\s+maximum resident set size/i.exec(text)
      : /maximum resident set size[^:]*:\s*(\d+)/i.exec(text);
  if (rss) memoryMb = (Number(rss[1]) * (process.platform === 'darwin' ? 1 : 1024)) / (1024 * 1024);
  return { seconds, memoryMb };
};

const median = (numbers: number[]): number => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const machine = (): string[] => {
  const read = (command: string, args: string[]) => {
    try {
      return execFileSync(command, args, { encoding: 'utf8' }).trim();
    } catch {
      return 'unknown';
    }
  };
  const lines = [
    `- OS: ${read('uname', ['-s'])} ${read('uname', ['-r'])} (${read('uname', ['-m'])})`,
    `- Node: ${process.version}`,
    `- Load average when the run ended: ${loadavg()[0]!.toFixed(1)} (a shared laptop; see the caveats)`,
  ];
  if (process.platform === 'darwin') {
    lines.push(`- CPU: ${read('sysctl', ['-n', 'machdep.cpu.brand_string'])}`);
    const bytes = Number(read('sysctl', ['-n', 'hw.memsize']));
    if (bytes > 0) lines.push(`- Memory: ${(bytes / 1024 ** 3).toFixed(0)} GB`);
  } else {
    lines.push(`- CPU: ${read('sh', ['-c', 'nproc'])} cores`);
  }
  return lines;
};

const mb = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

const results: Result[] = [];

for (const id of wanted) {
  const tool = findTool(id);
  const dir = path.join(scratch, id);
  console.log(`\n=== ${tool.name} ===`);
  const result: Result = { id, name: tool.name, version: 'unknown', measurements: [] };
  try {
    if (!values.reuse) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    // The project files come first: npm install reads package.json.
    const prepared = tool.prepare(dir, pages, context);
    if (tool.install && !values.reuse) {
      console.log(`installing in ${dir}`);
      tool.install(dir);
    }
    result.version = prepared.version();
    for (let run = 1; run <= runs; run++) {
      prepared.clean();
      console.log(`build ${run}/${runs}: ${prepared.build.join(' ')}`);
      const measurement = buildOnce(prepared.cwd, prepared.build);
      console.log(
        `  ${measurement.seconds.toFixed(2)} s${measurement.memoryMb === null ? '' : `, ${measurement.memoryMb.toFixed(0)} MB`}`,
      );
      result.measurements.push(measurement);
    }
    result.output = measureOutput(prepared.outputDir);
    console.log(
      `  output ${result.output.files} files, ${mb(result.output.bytes)}, page ${kb(result.output.gzipPage)} + assets ${kb(result.output.gzipAssets)} gzip`,
    );
  } catch (error) {
    result.failure = error instanceof Error ? error.message : String(error);
    console.log(`failed: ${result.failure.split('\n')[0]}`);
  }
  results.push(result);
}

const now = new Date();
const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const times = (r: Result) => {
  if (!r.measurements.length) return 'failed';
  const seconds = r.measurements.map((m) => m.seconds);
  const low = Math.min(...seconds).toFixed(2);
  const high = Math.max(...seconds).toFixed(2);
  return `${median(seconds).toFixed(2)} s${seconds.length > 1 ? ` (${low}–${high})` : ''}`;
};
const memories = (r: Result) => {
  const known = r.measurements.map((m) => m.memoryMb).filter((m): m is number => m !== null);
  return known.length ? `${median(known).toFixed(0)} MB` : 'not reported';
};

const lines = [
  '# Build comparison: MDX.new against Docusaurus, Starlight, Fumadocs and Zensical',
  '',
  `Generated ${date} by \`tooling/compare.ts\`. Re-run with \`pnpm benchmark:compare ${pages}\`.`,
  '',
  '## Machine',
  '',
  ...machine(),
  '',
  '## Method',
  '',
  `- One neutral site of ${pages} pages (plus a home page), the same Markdown for every tool: headings, paragraphs, fenced code, tables, internal links, an image and an admonition. Admonition syntax is each tool's own; everything else is identical.`,
  `- Each tool is installed in a scratch folder outside the repository and built on its own, one at a time, ${runs === 1 ? 'once' : `${runs} times`} (the table shows the median). Cold means the output and the tool's caches are deleted before every run.`,
  '- Install time is not counted. Wall time is around the whole build command.',
  '- Peak memory is the maximum resident set size reported by `/usr/bin/time -l` (macOS). It is the whole process, including the toolchain that ran the build.',
  '- Output is every file the tool wrote. The page figure is gzipped HTML for `page-100` plus the CSS and JavaScript that page references, each gzipped once.',
  '',
  '## Results',
  '',
  '| Tool | Version | Cold build | Peak memory | Output files | Output size | Page HTML+CSS+JS (gzip) |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...results.map((r) => {
    const output = r.output;
    return `| ${r.name} | ${r.version} | ${times(r)} | ${memories(r)} | ${output?.files ?? 'failed'} | ${output ? mb(output.bytes) : 'failed'} | ${output ? kb(output.gzipPage + output.gzipAssets) : 'failed'} |`;
  }),
  '',
  '## What is comparable, and what is not',
  '',
  'The content is the same, but the tools are not doing the same work.',
  '',
  '- Each tool runs with its default theme and default plugins. That means different amounts of client JavaScript, different search, different syntax highlighting and different image handling. MDX.new optimises images and writes a search index; Docusaurus and Starlight ship their own larger bundles; Zensical is a Python static site generator with a much smaller client.',
  '- Minification, code splitting and caching differ. Docusaurus and Next.js cache heavily between runs; the caches are deleted first, but their internal caches still work differently within one build.',
  '- Peak memory includes the runtime that ran the build (Node or Python), not only the site generator.',
  "- Starlight and Fumadocs are frameworks around Astro and Next.js, so their numbers are partly those frameworks' numbers.",
  '- The machine is a shared laptop running other programs, so timings vary between runs (the bracket shows the lowest and highest of the runs). Differences smaller than about twice are noise; only large gaps mean much.',
  '- MDX.new ran through `tsx` from this repository, which adds its startup cost, rather than as a compiled binary.',
  '- One machine, no browser, no user traffic. These are build numbers, not reader speed. Read them as a rough order of magnitude, not a ranking.',
  '',
];

for (const result of results) {
  if (result.failure) lines.push(`- **${result.name} could not be built:** ${result.failure.split('\n')[0]}`);
}

const out = path.join(repo, 'tooling/compare/RESULTS.md');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`\nWrote ${path.relative(repo, out)}`);

if (values.clean) {
  rmSync(scratch, { recursive: true, force: true });
  console.log(`Removed ${scratch}`);
} else {
  console.log(`Scratch folder kept at ${scratch} (pass --clean to remove it)`);
}
