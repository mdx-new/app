/**
 * `docs validate`, `docs links`, `docs coverage`, `docs stale`, `docs page` and `docs changes`:
 * the same work an agent does over MCP, for a person at a terminal and for a script in CI.
 *
 * Every command reads the folder directly, so nothing here needs a server. Edits go through
 * a change set, which means the same rules apply whether a person or an agent asked: the
 * whole set is checked before anything is written, and the diff is shown first.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  type AuthoringOptions,
  applyChanges,
  type ChangeSet,
  coverageReport,
  createPageChange,
  deletePageChange,
  fileChangeStore,
  fileWorkspace,
  movePageChange,
  previewChanges,
  readMeta,
  setNavigationChange,
  stalePages,
  updatePageChange,
  validateWorkspace,
} from '@mdxnew/authoring';
import { loadProject, openContent } from '@mdxnew/engine';
import { bold, dim, green, red, summary, yellow } from '../report.ts';

export interface AuthoringCommandOptions {
  root: string;
  json: boolean;
  strict: boolean;
  version?: string;
  /** Where proposals wait. Defaults to `.docs-changes` in the project. */
  changes?: string;
  /** Write the change now instead of leaving it for approval. */
  apply?: boolean;
  /** Show what would happen and write nothing. */
  dryRun?: boolean;
}

/**
 * The settings every authoring call needs, read from the project itself.
 *
 * The content folder is made relative to the project root on purpose: a change set names
 * files the way a commit does (`docs/guide/install.mdx`), so the same set can be written to
 * the folder, shown as a diff, or sent to GitHub without rewriting any paths.
 */
async function optionsOf(root: string): Promise<AuthoringOptions> {
  const project = loadProject(root);
  const content = await openContent(project);
  const contentDir = path.relative(project.root, project.contentDir).split(path.sep).join('/');
  return { contentDir: contentDir || '.', defaultVersion: content.defaultVersion };
}

const changesDir = (options: AuthoringCommandOptions) =>
  options.changes ? path.resolve(options.root, options.changes) : path.join(options.root, '.docs-changes');

/** `docs validate`: every problem, including links that lead nowhere. */
export async function validateCommand(options: AuthoringCommandOptions): Promise<number> {
  const report = await validateWorkspace(options.root);
  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const problem of report.errors) console.log(red(`${problem.file}: ${problem.message}`));
    for (const problem of report.warnings) console.log(yellow(`${problem.file}: ${problem.message}`));
    for (const link of report.brokenLinks) {
      console.log(red(`${link.file}:${link.line} links to ${link.target}, which does not exist.`));
    }
    console.log(`Checked ${report.pages} pages. ${summary(report.errors.length, report.warnings.length)}`);
  }
  const failed =
    report.errors.length > 0 ||
    report.brokenLinks.length > 0 ||
    (options.strict && report.warnings.length > 0);
  return failed ? 1 : 0;
}

/** `docs links`: only the links that lead nowhere, which is what a move breaks. */
export async function linksCommand(options: AuthoringCommandOptions): Promise<number> {
  const report = await validateWorkspace(options.root);
  if (options.json) {
    console.log(JSON.stringify(report.brokenLinks, null, 2));
    return report.brokenLinks.length ? 1 : 0;
  }
  if (report.brokenLinks.length === 0) {
    console.log(green('Every link leads somewhere.'));
    return 0;
  }
  for (const link of report.brokenLinks) {
    console.log(red(`${link.file}:${link.line} -> ${link.target}`));
  }
  console.log(`${report.brokenLinks.length} broken link(s).`);
  return 1;
}

/** `docs coverage`: how much of the documentation is finished, and what is missing. */
export async function coverageCommand(options: AuthoringCommandOptions): Promise<number> {
  const report = await coverageReport(options.root);
  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  console.log(`${bold('Coverage')} ${Math.round(report.score * 100)}% of ${report.pages} pages`);
  const list = (label: string, routes: string[]) => {
    if (routes.length === 0) return;
    console.log(`\n${label} (${routes.length})`);
    for (const route of routes) console.log(`  ${route}`);
  };
  list('No description', report.missingDescription);
  list('No section headings', report.missingHeading);
  list('Not in the sidebar', report.notInNavigation);
  list('Too short to help', report.stubs);
  list('No source file named', report.withoutSources);
  const versions = Object.entries(report.byVersion);
  if (versions.length > 1) {
    console.log(`\n${bold('By version')}`);
    for (const [version, pages] of versions) console.log(`  ${version}: ${pages} pages`);
  }
  return 0;
}

/**
 * `docs stale <file>...`: which pages mention the files that changed.
 *
 * This is what a pull request check runs: give it the files the branch touched and it says
 * which documentation is now out of date, and which new code has no page at all.
 */
export async function staleCommand(files: string[], options: AuthoringCommandOptions): Promise<number> {
  const changed = files.length > 0 ? files : readStdin();
  if (changed.length === 0) {
    console.error(red('Give the files that changed: docs stale src/api.ts'));
    return 1;
  }
  const stale = await stalePages(options.root, changed);
  if (options.json) {
    console.log(JSON.stringify(stale, null, 2));
    return stale.length ? 1 : 0;
  }
  if (stale.length === 0) {
    console.log(green('No page mentions those files.'));
    return 0;
  }
  for (const page of stale) {
    console.log(`${bold(page.route)} ${dim(`(${page.file})`)}`);
    for (const file of page.changed) console.log(`  mentions ${file}`);
  }
  console.log(`\n${stale.length} page(s) may need updating.`);
  return 1;
}

/** A list of paths from a pipe, one per line, so `git diff --name-only | docs stale` works. */
function readStdin(): string[] {
  if (process.stdin.isTTY) return [];
  try {
    return readFileSync(0, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Prints a change set the way a reviewer reads it, then writes it if asked. */
async function finish(
  set: ChangeSet,
  options: AuthoringCommandOptions,
  workspace: ReturnType<typeof fileWorkspace>,
): Promise<number> {
  const preview = await previewChanges(workspace, set);
  if (options.json) {
    console.log(JSON.stringify({ change: set, preview }, null, 2));
  } else {
    console.log(bold(set.title));
    if (set.summary) console.log(dim(set.summary));
    for (const file of preview.files) console.log(`\n${file.diff}`);
    for (const note of set.notes) console.log(yellow(`Note: ${note}`));
    console.log(`\n${preview.files.length} file(s), +${preview.additions} -${preview.deletions}`);
  }
  if (options.dryRun) return 0;

  if (options.apply) {
    await applyChanges(workspace, set);
    if (!options.json) console.log(green('Written.'));
    return 0;
  }
  const store = fileChangeStore(workspace, { dir: changesDir(options) });
  const stored = await store.save(set, 'cli');
  if (!options.json) {
    console.log(
      dim(`Proposed as ${stored.set.id}. Run \`docs changes apply ${stored.set.id}\` to write it.`),
    );
  }
  return 0;
}

/** `docs page create|update|delete|move`: the four edits, each as a change set. */
export async function pageCommand(
  action: string | undefined,
  args: string[],
  options: AuthoringCommandOptions & {
    title?: string;
    description?: string;
    body?: string;
    file?: string;
    after?: string;
  },
): Promise<number> {
  const authoring = await optionsOf(options.root);
  const workspace = fileWorkspace(options.root, authoring.contentDir);
  const text =
    options.body ??
    (options.file ? readFileSync(path.resolve(options.root, options.file), 'utf8') : undefined);

  let set: ChangeSet;
  if (action === 'create') {
    const route = args[0];
    if (!route) throw new Error('Usage: docs page create <route> --title "..." --body "..."');
    if (!options.title) throw new Error('A new page needs a title: --title "Install"');
    set = await createPageChange(workspace, authoring, {
      route,
      title: options.title,
      ...(options.description ? { description: options.description } : {}),
      body: text ?? `# ${options.title}\n`,
      ...(options.version ? { version: options.version } : {}),
      ...(options.after ? { after: options.after } : {}),
    });
  } else if (action === 'update') {
    const route = args[0];
    if (!route) throw new Error('Usage: docs page update <route> --body "..."');
    set = await updatePageChange(workspace, authoring, {
      route,
      ...(text !== undefined ? { body: text } : {}),
      ...(options.title ? { title: options.title } : {}),
      ...(options.description ? { description: options.description } : {}),
      ...(options.version ? { version: options.version } : {}),
    });
  } else if (action === 'delete') {
    const route = args[0];
    if (!route) throw new Error('Usage: docs page delete <route>');
    set = await deletePageChange(workspace, authoring, {
      route,
      ...(options.version ? { version: options.version } : {}),
    });
  } else if (action === 'move') {
    const [from, to] = args;
    if (!from || !to) throw new Error('Usage: docs page move <from> <to>');
    set = await movePageChange(workspace, authoring, {
      from,
      to,
      ...(options.version ? { version: options.version } : {}),
    });
  } else {
    throw new Error('Usage: docs page create|update|delete|move ...');
  }
  return finish(set, options, workspace);
}

/**
 * `docs nav set [folder] --order "install,configure"`: the sidebar order for one folder.
 *
 * Names are file names without the extension, which is what `_meta.json` holds. `--remove`
 * takes one name out and leaves the rest as they are, which is the common case after a
 * page is deleted.
 */
export async function navCommand(
  action: string | undefined,
  args: string[],
  options: AuthoringCommandOptions & { order?: string; remove?: string },
): Promise<number> {
  const usage = 'Usage: docs nav set [folder] --order "install,configure" | --remove <name>';
  if (action !== 'set') throw new Error(usage);
  if (options.order === undefined && options.remove === undefined) throw new Error(usage);
  const folder = (args[0] ?? '').replace(/^\/+|\/+$/g, '');
  const authoring = await optionsOf(options.root);
  const workspace = fileWorkspace(options.root, authoring.contentDir);
  const version = options.version ?? authoring.defaultVersion;
  const meta = await readMeta(workspace, folder, version, authoring);
  let order = [...(meta.order ?? [])];
  if (options.order !== undefined) {
    order = options.order
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
  }
  if (options.remove !== undefined) order = order.filter((name) => name !== options.remove);
  const set = await setNavigationChange(workspace, authoring, { folder, order, version });
  return finish(set, options, workspace);
}

/** `docs changes list|show|apply|reject`: the proposals waiting for a person. */
export async function changesCommand(
  action: string | undefined,
  args: string[],
  options: AuthoringCommandOptions,
): Promise<number> {
  const authoring = await optionsOf(options.root);
  const workspace = fileWorkspace(options.root, authoring.contentDir);
  const store = fileChangeStore(workspace, { dir: changesDir(options) });

  if (action === 'list' || action === undefined) {
    const all = await store.list();
    if (options.json) {
      console.log(JSON.stringify(all, null, 2));
      return 0;
    }
    if (all.length === 0) {
      console.log(dim('No changes are waiting.'));
      return 0;
    }
    for (const stored of all) {
      const when = new Date(stored.createdAt).toISOString().slice(0, 16).replace('T', ' ');
      console.log(`${bold(stored.set.id)} ${stored.status} ${dim(when)} ${stored.set.title}`);
    }
    return 0;
  }

  const id = args[0];
  if (!id) throw new Error(`Usage: docs changes ${action} <id>`);

  if (action === 'show') {
    const stored = await store.get(id);
    if (!stored) throw new Error(`There is no change called ${id}.`);
    if (options.json) {
      console.log(JSON.stringify(stored, null, 2));
      return 0;
    }
    console.log(`${bold(stored.set.title)} ${dim(stored.status)}`);
    if (stored.set.summary) console.log(stored.set.summary);
    for (const note of stored.set.notes) console.log(yellow(`Note: ${note}`));
    for (const operation of stored.set.operations) {
      const where = operation.kind === 'move' ? `${operation.from} -> ${operation.to}` : operation.path;
      console.log(`  ${operation.kind} ${where}`);
    }
    return 0;
  }

  if (action === 'apply') {
    const stored = await store.apply(id);
    if (options.json) {
      console.log(JSON.stringify(stored, null, 2));
      return 0;
    }
    console.log(green(`Applied ${stored.set.id}: ${stored.set.title}`));
    return 0;
  }

  if (action === 'reject') {
    const stored = await store.reject(id);
    if (options.json) {
      console.log(JSON.stringify(stored, null, 2));
      return 0;
    }
    console.log(`Rejected ${stored.set.id}. Nothing was written.`);
    return 0;
  }

  throw new Error('Usage: docs changes list|show|apply|reject <id>');
}

/** Printed by `docs help` so the commands are discoverable. */
export const AUTHORING_HELP = `${bold('Writing and checking')}
  docs validate                   every problem, including broken links  --json --strict
  docs links                      only the links that lead nowhere       --json
  docs coverage                   what the documentation is missing      --json
  docs stale <file>...            pages that mention changed files       --json
  docs page create <route>        add a page                             --title --body --file --apply
  docs page update <route>        change a page                          --body --file --title --apply
  docs page delete <route>        remove a page                          --apply
  docs page move <from> <to>      move a page and its sidebar entry      --apply
  docs nav set [folder]           the sidebar order for one folder       --order --remove --apply
  docs changes list               proposals waiting for a person         --json
  docs changes show <id>          one proposal, in full                  --json
  docs changes apply <id>         write a proposal
  docs changes reject <id>        throw a proposal away
${dim('Without --apply a change is proposed in .docs-changes/ and nothing is written.')}`;
