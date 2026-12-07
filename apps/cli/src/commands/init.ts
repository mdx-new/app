/**
 * `docs init`: a new documentation project made of ordinary files. Existing files are
 * never overwritten, so it is safe to run inside a repository that already has some.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { configSchema, frontMatterSchema, metaSchema, themeSchema } from '@mdxnew/content-model';
import { z } from 'zod';
import { bold, dim, shortPath, UsageError } from '../report.ts';
import { agentGuide, ciTemplates, starterPages } from '../templates.ts';

export const CI_PROVIDERS = ['github', 'gitlab'] as const;

export function init(options: { root: string; name?: string; ci?: string }): void {
  const root = path.resolve(options.root);
  if (options.ci && !CI_PROVIDERS.includes(options.ci as (typeof CI_PROVIDERS)[number])) {
    throw new UsageError(`--ci can be ${CI_PROVIDERS.join(' or ')}.`);
  }
  mkdirSync(root, { recursive: true });

  const name = options.name ?? readableName(path.basename(root));
  const files: Record<string, string> = {
    'docs.config.json': json({ $schema: './.schemas/config.json', name }),
    'theme.json': json({ $schema: './.schemas/theme.json', preset: 'proof' }),
    'AGENTS.md': agentGuide(name),
    ...starterPages(name),
    ...(options.ci ? ciTemplates[options.ci as keyof typeof ciTemplates] : {}),
  };

  const created: string[] = [];
  const kept: string[] = [];
  const write = (relative: string, content: string, overwrite = false) => {
    const target = path.join(root, relative);
    if (existsSync(target) && !overwrite) return void kept.push(relative);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
    created.push(relative);
  };
  for (const [relative, content] of Object.entries(files)) write(relative, content);
  // The schemas describe this version of the tool, so they are always refreshed.
  for (const [relative, schema] of Object.entries(jsonSchemas())) write(relative, schema, true);
  ignore(root, ['dist/', '.docs-cache/', 'node_modules/', '.env*']);

  console.log(`${bold('Created')} a documentation project in ${shortPath(root)}`);
  for (const file of created) console.log(`  ${file}`);
  if (kept.length) console.log(dim(`Kept your existing ${kept.join(', ')}.`));
  console.log(`\nNext:  ${root === process.cwd() ? '' : `cd ${shortPath(root)} && `}docs dev`);
}

/** Editors read these to suggest settings and flag mistakes while you type. */
export function jsonSchemas(): Record<string, string> {
  const schema = (type: z.ZodType) => json(z.toJSONSchema(type, { io: 'input', unrepresentable: 'any' }));
  return {
    '.schemas/config.json': schema(configSchema),
    '.schemas/theme.json': schema(themeSchema),
    '.schemas/meta.json': schema(metaSchema),
    '.schemas/front-matter.json': schema(frontMatterSchema),
  };
}

function ignore(root: string, lines: string[]): void {
  const file = path.join(root, '.gitignore');
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const present = new Set(existing.split('\n').map((line) => line.trim()));
  const missing = lines.filter((line) => !present.has(line));
  if (!missing.length) return;
  const separator = existing && !existing.endsWith('\n') ? '\n' : '';
  appendFileSync(file, `${separator}${missing.join('\n')}\n`);
}

const readableName = (folder: string) =>
  folder.replace(/[-_]+/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase()) || 'Documentation';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
