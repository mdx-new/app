/**
 * The import trial: imports real public documentation sites and counts the pages that need no
 * hand editing. README.md says what that means and how the comparison works.
 *
 *   pnpm import-trial fetch                    clone the pinned commits, outside this repository
 *   pnpm import-trial run [site …]             import, build and score (all sites by default)
 *   pnpm import-trial run --group holdout      only the sites kept aside while fixing
 *   pnpm import-trial run --save after.json    also write the scores, without any page text
 *   pnpm import-trial show <site> [check]      the failures of the last run
 *   pnpm import-trial report before.json after.json   the comparison, as Markdown
 *
 * The clones are untrusted: they are read as text, and nothing in them is run or installed.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

interface Site {
  id: string;
  repo: string;
  commit: string;
  tool: 'mkdocs' | 'mintlify' | 'docusaurus' | 'nextra' | 'gitbook';
  /** The project's folder inside the repository. */
  root: string;
  live: string;
  group: 'main' | 'holdout';
}

interface Score {
  pages: number;
  passed: number;
  failedBy: Record<string, number>;
  onlyFailure: Record<string, number>;
  siteErrors: string[];
  headingAddresses?: number;
  headingAddressesKept?: number;
  detail?: Record<string, Record<string, string>>;
}

const here = import.meta.dirname;
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    scratch: { type: 'string', default: path.join(homedir(), '.cache/mdxnew-import-trial') },
    group: { type: 'string' },
    save: { type: 'string' },
    /** How many sites are worked on at once. */
    jobs: { type: 'string', default: '3' },
    limit: { type: 'string', default: '20' },
  },
});
const [command = 'run', ...names] = positionals;
const scratch = path.resolve(values.scratch);
const folder = (...parts: string[]) => path.join(scratch, ...parts);
const sites = JSON.parse(readFileSync(path.join(here, 'sites.json'), 'utf8')) as Site[];

function chosen(): Site[] {
  const unknown = names.filter((name) => !sites.some((site) => site.id === name));
  if (unknown.length) throw new Error(`There is no site called ${unknown.join(', ')} in sites.json.`);
  return sites.filter(
    (site) => (!names.length || names.includes(site.id)) && (!values.group || site.group === values.group),
  );
}

/** Runs a program and resolves with its exit code, passing its errors through. */
function run(program: string, args: string[], cwd = here): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

/** Works through a list with a few helpers at a time, and keeps the order of the answers. */
async function inParallel<In, Out>(list: In[], work: (item: In) => Promise<Out>): Promise<Out[]> {
  const out: Out[] = [];
  let next = 0;
  const helper = async () => {
    while (next < list.length) {
      const at = next++;
      out[at] = await work(list[at]!);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Number(values.jobs)) }, helper));
  return out;
}

// ---- getting the sites -----------------------------------------------------------------------

/** A link in the clone that points outside it could show a file of this computer, so it goes. */
function removeOutsideLinks(root: string): void {
  const real = realpathSync(root);
  const visit = (at: string) => {
    for (const name of readdirSync(at)) {
      const full = path.join(at, name);
      const info = lstatSync(full);
      if (info.isSymbolicLink()) {
        let target = '';
        try {
          target = realpathSync(full);
        } catch {
          // A broken link leads nowhere, so it can stay.
        }
        if (target && target !== real && !target.startsWith(real + path.sep)) rmSync(full);
      } else if (info.isDirectory() && name !== '.git') visit(full);
    }
  };
  visit(root);
}

async function fetchSite(site: Site): Promise<void> {
  const target = folder('repos', site.id);
  // Hooks and large-file filters are switched off, so a clone cannot start a program.
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', target, ...args], {
      stdio: ['ignore', 'pipe', 'inherit'],
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' },
    });
  if (!existsSync(target)) {
    mkdirSync(target, { recursive: true });
    git('init', '--quiet');
    git('remote', 'add', 'origin', `https://github.com/${site.repo}`);
  }
  let head = '';
  try {
    head = git('rev-parse', '--verify', '--quiet', 'HEAD').trim();
  } catch {
    // A new folder has no commit yet.
  }
  if (head !== site.commit) {
    git('fetch', '--quiet', '--depth', '1', 'origin', site.commit);
    git('checkout', '--quiet', '--detach', site.commit);
  }
  removeOutsideLinks(target);
  console.log(`${site.id}: ${site.commit.slice(0, 10)}`);
}

/** The reference renderers' own libraries, installed once and outside this repository. */
function prepareTools(): void {
  const python = folder('venv/bin/python');
  if (!existsSync(python)) {
    mkdirSync(scratch, { recursive: true });
    execFileSync('python3', ['-m', 'venv', folder('venv')], { stdio: 'inherit' });
    execFileSync(python, ['-m', 'pip', 'install', '--quiet', '-r', path.join(here, 'requirements.txt')], {
      stdio: 'inherit',
    });
  }
  const node = folder('node');
  if (!existsSync(path.join(node, 'node_modules'))) {
    mkdirSync(node, { recursive: true });
    writeFileSync(path.join(node, 'package.json'), readFileSync(path.join(here, 'reference-package.json')));
    execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: node,
      stdio: 'inherit',
    });
  }
}

// ---- scoring ---------------------------------------------------------------------------------

/** Draws the original, or reuses the last drawing when neither the site nor the renderer changed. */
async function drawOriginal(site: Site): Promise<string> {
  const script = site.tool === 'mkdocs' ? 'reference_mkdocs.py' : 'reference-mdx.mjs';
  const stamp = createHash('sha256')
    .update(readFileSync(path.join(here, script)))
    .update(JSON.stringify(site))
    .digest('hex')
    .slice(0, 16);
  mkdirSync(folder('ref'), { recursive: true });
  const file = folder('ref', `${site.id}-${stamp}.json`);
  if (existsSync(file)) return file;
  const repo = folder('repos', site.id);
  const root = path.join(repo, site.root);
  const code =
    site.tool === 'mkdocs'
      ? await run(folder('venv/bin/python'), ['-I', path.join(here, script), root, repo, file])
      : await run(process.execPath, [path.join(here, script), site.tool, root, repo, file, folder('node')]);
  if (code !== 0) throw new Error(`The original of ${site.id} could not be drawn.`);
  return file;
}

async function scoreSite(site: Site): Promise<Score> {
  const out = folder('out', site.id);
  const tsx = path.resolve(here, '../../node_modules/.bin/tsx');
  const original = drawOriginal(site);
  const repo = folder('repos', site.id);
  const root = path.join(repo, site.root);
  // An import that hangs is a failure to report, not a reason to wait forever.
  const build = [tsx, path.join(here, 'build-site.ts'), site.tool, root, out, folder('cache', site.id), repo];
  const code = await run('timeout', ['900', ...build]);
  if (code !== 0 && !existsSync(path.join(out, 'build.json')))
    writeFileSync(
      path.join(out, 'failed.txt'),
      code === 124 ? 'not finished after 15 minutes' : `exit ${code}`,
    );
  mkdirSync(folder('scores'), { recursive: true });
  const file = folder('scores', `${site.id}.json`);
  const args = ['-I', path.join(here, 'score.py'), await original, out, file];
  if ((await run(folder('venv/bin/python'), args)) !== 0) throw new Error(`${site.id} could not be scored.`);
  return JSON.parse(readFileSync(file, 'utf8')) as Score;
}

const percent = (score: { passed: number; pages: number }) =>
  `${score.pages ? ((100 * score.passed) / score.pages).toFixed(1) : '0.0'}%`;

const add = (scores: Score[]) => ({
  pages: scores.reduce((sum, one) => sum + one.pages, 0),
  passed: scores.reduce((sum, one) => sum + one.passed, 0),
});

type Saved = Record<string, Omit<Score, 'detail'>>;

/** The table in RESULTS.md: every site before and after, then the totals. */
function report(before: Saved, after: Saved): string {
  const lines: string[] = [];
  for (const group of ['main', 'holdout'] as const) {
    const list = sites.filter((site) => site.group === group && after[site.id]);
    if (!list.length) continue;
    lines.push(`### ${group === 'main' ? 'The 20 sites' : 'Sites kept aside while fixing'}`, '');
    lines.push(
      '| Site | Tool | Pages | Before | After | What still fails (pages) |',
      '|---|---|---:|---:|---:|---|',
    );
    for (const site of list) {
      const now = after[site.id]!;
      const then = before[site.id];
      const failing = Object.entries(now.failedBy)
        .slice(0, 4)
        .map(([name, count]) => `${name} ${count}`)
        .join(', ');
      lines.push(
        `| [${site.id}](https://github.com/${site.repo}/tree/${site.commit}) | ${site.tool} | ${now.pages} | ${then ? percent(then) : 'n/a'} | **${percent(now)}** | ${failing || 'nothing'} |`,
      );
    }
    const total = add(list.map((site) => after[site.id]!) as Score[]);
    const earlier = add(list.flatMap((site) => before[site.id] ?? []) as Score[]);
    const reached = (saved: Saved) =>
      list.filter((site) => saved[site.id] && saved[site.id]!.passed >= 0.95 * saved[site.id]!.pages).length;
    lines.push(
      `| **All pages** | | ${total.pages} | ${percent(earlier)} | **${percent(total)}** | |`,
      '',
      `Sites with at least 95% of pages passing: ${reached(before)} of ${list.length} before, **${reached(after)} of ${list.length}** after.`,
      '',
    );
  }
  return lines.join('\n');
}

async function main(): Promise<void> {
  if (command === 'fetch') {
    prepareTools();
    await inParallel(chosen(), fetchSite);
  } else if (command === 'run') {
    prepareTools();
    const list = chosen();
    const scores = await inParallel(list, async (site) => {
      const score = await scoreSite(site);
      const worst = Object.entries(score.failedBy)
        .slice(0, 7)
        .map(([name, count]) => `${name} ${count}`)
        .join(', ');
      console.log(
        `${site.id.padEnd(30)}${percent(score).padStart(7)}  ${score.passed}/${score.pages}  ${worst}`,
      );
      return score;
    });
    const total = add(scores);
    console.log(`${'all'.padEnd(30)}${percent(total).padStart(7)}  ${total.passed}/${total.pages}`);
    if (values.save) {
      const saved: Saved = {};
      for (const [at, site] of list.entries()) {
        const { detail: _, ...score } = scores[at]!;
        saved[site.id] = { ...score, siteErrors: score.siteErrors.map((one) => one.slice(0, 80)) };
      }
      writeFileSync(values.save, `${JSON.stringify(saved, null, 2)}\n`);
    }
  } else if (command === 'show') {
    const [site, check] = names;
    const score = JSON.parse(readFileSync(folder('scores', `${site}.json`), 'utf8')) as Score;
    const found = Object.entries(score.detail ?? {}).flatMap(([page, failed]) =>
      Object.entries(failed)
        .filter(([name]) => !check || name === check)
        .map(([name, why]) => `${page} [${name}] ${why}`),
    );
    console.log(found.slice(0, Number(values.limit)).join('\n'));
  } else if (command === 'report') {
    const [before, after] = names.map((file) => JSON.parse(readFileSync(file, 'utf8')) as Saved);
    console.log(report(before!, after!));
  } else throw new Error(`"${command}" is not one of fetch, run, show or report.`);
}

void main();
