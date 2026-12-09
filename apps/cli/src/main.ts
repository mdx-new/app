/** The `docs` command. Nothing here sends usage data anywhere. */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CONFIG_FILE, loadProject } from '@mdxnew/engine';
import {
  AGENT_HELP,
  grepCommand,
  listCommand,
  readCommand,
  searchCommand,
  versionsCommand,
} from './commands/agent-tools.ts';
import {
  AUTHORING_HELP,
  type AuthoringCommandOptions,
  changesCommand,
  coverageCommand,
  linksCommand,
  navCommand,
  pageCommand,
  staleCommand,
  validateCommand,
} from './commands/authoring.ts';
import { backup } from './commands/backup.ts';
import { buildCommand } from './commands/build.ts';
import { bundleCommand } from './commands/bundle.ts';
import { check } from './commands/check.ts';
import { deploy } from './commands/deploy.ts';
import { dev } from './commands/dev.ts';
import { evalCommand } from './commands/eval.ts';
import { eject, newPage, pinVersion } from './commands/files.ts';
import { importCommand } from './commands/import.ts';
import { init } from './commands/init.ts';
import { mcpCommand } from './commands/mcp.ts';
import { preview } from './commands/preview.ts';
import { pullRequestCommand } from './commands/pull-request.ts';
import { serve } from './commands/serve.ts';
import { checkAgent, skillCommand, skillSettings } from './commands/skill.ts';
import { themeAdd, themeEject } from './commands/theme.ts';
import { red, UsageError } from './report.ts';

const HELP = `docs: build and publish documentation from Markdown files

  docs init [folder]              start a new project            --ci github|gitlab
  docs import mkdocs <folder>     bring a MkDocs project over    --into <folder> --force
  docs import mintlify <folder>   bring a Mintlify project over
  docs import gitbook <folder>    bring a GitBook space over
  docs import docusaurus <folder> bring a Docusaurus site over
  docs import nextra <folder>    bring a Nextra site over
  docs import readme <folder>    bring a ReadMe project over
                                  the new project goes to <folder>-mdxnew unless --into is given
  docs dev                        preview with live reload       --port
  docs check                      find broken links and mistakes --strict --json
  docs build                      write the site to dist/        --server --strict --base /path
  docs preview                    serve the built site           --port
  docs deploy                     publish to your server         --environment
  docs pr <change id>             open a pull request for a change an agent proposed
  docs skill                      the instructions an agent needs to write these docs
                                  add --install to write them for Claude Code and Codex
  docs serve                      run the server (settings from the environment)
  docs backup <folder>            copy a server's database and files
  docs new <type> <path>          add a page (tutorial, how-to, reference, explanation)
  docs eject <part>               replace Navbar, Sidebar, Toc, Footer or Search
  docs theme add <folder>         install a theme folder someone shared   --force
  docs theme eject [folder]       write your theme out as a folder to share
  docs version                    which version this is
  docs version pin <v> <page>     keep an older version of a page unchanged
  docs bundle                     one folder that works offline
  docs eval <file>                score how well the docs answer test questions  --json --min

${AUTHORING_HELP}

${AGENT_HELP}

Every command accepts --root <folder> (the folder with ${CONFIG_FILE}).
`;

/** Runs one command and returns the exit code. */
export async function run(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      out: { type: 'string' },
      base: { type: 'string' },
      port: { type: 'string' },
      host: { type: 'string' },
      strict: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      server: { type: 'boolean', default: false },
      untrusted: { type: 'boolean', default: false },
      environment: { type: 'string', default: 'production' },
      version: { type: 'string' },
      limit: { type: 'string' },
      min: { type: 'string' },
      bundle: { type: 'string' },
      project: { type: 'string' },
      ci: { type: 'string' },
      into: { type: 'string' },
      force: { type: 'boolean', default: false },
      name: { type: 'string' },
      title: { type: 'string' },
      description: { type: 'string' },
      body: { type: 'string' },
      file: { type: 'string' },
      after: { type: 'string' },
      order: { type: 'string' },
      remove: { type: 'string' },
      changes: { type: 'string' },
      apply: { type: 'boolean', default: false },
      write: { type: 'boolean', default: false },
      install: { type: 'boolean', default: false },
      agent: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command, ...rest] = positionals;
  if (!command || command === 'help' || values.help) {
    console.log(HELP);
    return 0;
  }

  // `pnpm cli` runs from the repository root, so paths are read from where you typed.
  const here = process.env.INIT_CWD ?? process.cwd();
  if (command === 'init') {
    init({ root: path.resolve(here, rest[0] ?? values.root ?? '.'), name: values.name, ci: values.ci });
    return 0;
  }

  if (command === 'serve') {
    await serve(process.env);
    return 0;
  }

  if (command === 'backup') {
    await backup({ env: process.env, here, target: rest[0] });
    return 0;
  }

  // `docs version` needs no project: it says which copy of the tool is running.
  if (command === 'version' && rest[0] === undefined) {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json');
    const { version } = JSON.parse(readFileSync(file, 'utf8')) as { version?: string };
    console.log(version ?? 'unknown');
    return 0;
  }

  // An import reads a MkDocs project, which has no docs.config.json, so it is handled
  // before the check that a project root is present.
  if (command === 'import') {
    return importCommand(rest[0], rest[1] === undefined ? undefined : path.resolve(here, rest[1]), {
      into: values.into === undefined ? undefined : path.resolve(here, values.into),
      force: values.force,
      json: values.json,
    });
  }

  const root = path.resolve(here, values.root ?? '.');
  // A bundle holds everything, so the folder is not needed when one is given.
  if (!values.bundle && !existsSync(path.join(root, CONFIG_FILE))) {
    throw new UsageError(`There is no ${CONFIG_FILE} in ${root}. Run \`docs init\` first, or pass --root.`);
  }
  const outDir = path.resolve(root, values.out ?? 'dist');
  const port = (fallback: number) => {
    const number = values.port === undefined ? fallback : Number(values.port);
    if (!Number.isInteger(number) || number < 0 || number > 65535)
      throw new UsageError('--port must be a number.');
    return number;
  };
  const host = values.host ?? '127.0.0.1';
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1))
    throw new UsageError('--limit must be a whole number of at least 1.');
  const authoringOptions: AuthoringCommandOptions = {
    root,
    json: values.json,
    strict: values.strict,
    version: values.version,
    changes: values.changes,
    apply: values.apply,
    dryRun: values['dry-run'],
  };
  const agentOptions = {
    root,
    json: values.json,
    version: values.version,
    limit,
    bundle: values.bundle ? path.resolve(here, values.bundle) : undefined,
  };

  switch (command) {
    case 'dev':
      await dev({ root, port: port(4321), host });
      return 0;
    case 'check':
      return check({ root, strict: values.strict, json: values.json });
    case 'skill': {
      const project = loadProject(root);
      return skillCommand({
        root,
        ...skillSettings(project),
        install: values.install,
        agent: checkAgent(values.agent),
      });
    }
    case 'build':
      return buildCommand({
        root,
        outDir,
        basePath: values.base,
        server: values.server,
        strict: values.strict,
        untrusted: values.untrusted,
      });
    case 'preview':
      await preview({ outDir, port: port(4322), host });
      return 0;
    case 'deploy':
      return deploy({
        root,
        outDir,
        server: process.env.DOCS_SERVER_URL,
        project: values.project ?? process.env.DOCS_PROJECT,
        token: process.env.DOCS_TOKEN,
        environment: values.environment,
        untrusted: values.untrusted,
      });
    case 'new':
      newPage({ root, type: rest[0], target: rest[1], title: values.title });
      return 0;
    case 'eject':
      eject({ root, slot: rest[0] });
      return 0;
    case 'theme':
      if (rest[0] === 'add') {
        themeAdd({ root, source: rest[1], force: values.force });
        return 0;
      }
      if (rest[0] === 'eject') {
        themeEject({ root, target: rest[1], here, force: values.force });
        return 0;
      }
      throw new UsageError('Usage: docs theme add <folder>, or docs theme eject [folder]');
    case 'version': {
      if (rest[0] !== 'pin')
        throw new UsageError('Usage: docs version, or docs version pin <version> <page>');
      await pinVersion({ root, version: rest[1], page: rest[2] });
      return 0;
    }
    case 'validate':
      return validateCommand(authoringOptions);
    case 'links':
      return linksCommand(authoringOptions);
    case 'coverage':
      return coverageCommand(authoringOptions);
    case 'stale':
      return staleCommand(rest, authoringOptions);
    case 'page':
      return pageCommand(rest[0], rest.slice(1), {
        ...authoringOptions,
        title: values.title,
        description: values.description,
        body: values.body,
        file: values.file,
        after: values.after,
      });
    case 'nav':
      return navCommand(rest[0], rest.slice(1), {
        ...authoringOptions,
        order: values.order,
        remove: values.remove,
      });
    case 'changes':
      return changesCommand(rest[0], rest.slice(1), authoringOptions);
    case 'pr':
      return pullRequestCommand({
        changeId: rest[0] ?? '',
        server: process.env.DOCS_SERVER_URL,
        project: process.env.DOCS_PROJECT,
        token: process.env.DOCS_TOKEN,
      });
    case 'search':
      return searchCommand(rest.join(' '), agentOptions);
    case 'read':
      return readCommand(rest[0] ?? '', agentOptions);
    case 'list':
      return listCommand(agentOptions);
    case 'grep':
      return grepCommand(rest[0] ?? '', agentOptions);
    case 'versions':
      return versionsCommand(agentOptions);
    case 'mcp':
      await mcpCommand({
        root,
        bundle: agentOptions.bundle,
        write: values.write,
        apply: values.apply,
        changes: values.changes,
      });
      return 0;
    case 'bundle':
      return bundleCommand({
        root,
        outDir,
        strict: values.strict,
        untrusted: values.untrusted,
      });
    case 'eval': {
      const min = values.min === undefined ? 0.8 : Number(values.min);
      if (!Number.isFinite(min) || min < 0 || min > 1)
        throw new UsageError('--min must be a number from 0 to 1.');
      return evalCommand({
        root,
        file: rest[0] === undefined ? '' : path.resolve(here, rest[0]),
        json: values.json,
        version: values.version,
        min,
        limit,
      });
    }
    default:
      throw new UsageError(`There is no command "${command}". Run \`docs help\`.`);
  }
}

if (import.meta.main || process.env.DOCS_BIN === '1') {
  run(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: Error & { code?: string }) => {
      const expected = error instanceof UsageError || error.code?.startsWith('ERR_PARSE_ARGS');
      console.error(red(expected ? error.message : (error.stack ?? error.message)));
      process.exitCode = 1;
    },
  );
}
