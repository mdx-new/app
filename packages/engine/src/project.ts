/** Reads docs.config.json and theme.json. Settings are plain data and are never executed. */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import {
  type Config,
  closest,
  configSchema,
  type Diagnostic,
  type Theme,
  themeSchema,
} from '@mdxnew/content-model';
import type { z } from 'zod';

export const CONFIG_FILE = 'docs.config.json';

export interface Project {
  /** Folder that holds docs.config.json. Nothing outside it is ever read. */
  root: string;
  contentDir: string;
  config: Config;
  theme: Theme;
  /** Names of the React components in components/. */
  components: Map<string, string>;
  diagnostics: Diagnostic[];
  /** Changes whenever any setting changes, so cached work is redone. */
  fingerprint: string;
  /**
   * True when docs.config.json exists but could not be read. Everything else is then
   * checked against stand-in settings, so only the settings problem is worth reporting.
   */
  settingsUnreadable: boolean;
}

export function sha256(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/** True when `target` is `root` or somewhere inside it, after following links. */
export function isInside(root: string, target: string): boolean {
  const relative = path.relative(realLocation(root), realLocation(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Where a path really leads, also for files and folders that do not exist yet. */
function realLocation(target: string): string {
  const absolute = path.resolve(target);
  if (existsSync(absolute)) return realpathSync(absolute);
  const parent = path.dirname(absolute);
  return parent === absolute ? absolute : path.join(realLocation(parent), path.basename(absolute));
}

export interface LoadProjectOptions {
  /** Overrides `basePath` from the settings, for a build that knows where it will be served. */
  basePath?: string;
}

export function loadProject(directory: string, options: LoadProjectOptions = {}): Project {
  const root = path.resolve(directory);
  const diagnostics: Diagnostic[] = [];

  const configText = readOptional(path.join(root, CONFIG_FILE));
  if (configText === null)
    diagnostics.push({
      severity: 'error',
      code: 'no-config',
      file: CONFIG_FILE,
      message: `There is no ${CONFIG_FILE} in ${root}.`,
      hint: 'Run `docs init` to create one.',
    });
  const parsed = validate(configSchema, configText ?? '{"name":"Documentation"}', CONFIG_FILE, diagnostics);
  const base = parsed ?? configSchema.parse({ name: 'Documentation' });
  // The same rule as the settings file, so a bad path is refused with the same words.
  const override =
    options.basePath === undefined
      ? undefined
      : configSchema.shape.basePath.parse(options.basePath.replace(/\/+$/, '') || '/');
  const config = override === undefined ? base : { ...base, basePath: override };

  const themeText = readOptional(path.join(root, 'theme.json'));
  const theme = validate(themeSchema, themeText ?? '{}', 'theme.json', diagnostics) ?? themeSchema.parse({});

  let contentDir = path.resolve(root, config.contentDir);
  if (existsSync(root) && !isInside(root, contentDir)) {
    diagnostics.push({
      severity: 'error',
      code: 'content-outside-project',
      file: CONFIG_FILE,
      message: `contentDir "${config.contentDir}" is outside the project folder.`,
    });
    contentDir = path.join(root, 'docs');
  }

  return {
    root,
    contentDir,
    config,
    theme,
    components: findComponents(root),
    diagnostics,
    settingsUnreadable: configText !== null && parsed === null,
    fingerprint: sha256(`${configText}\n${themeText}\n${override ?? ''}`),
  };
}

function readOptional(file: string): string | null {
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

function findComponents(root: string): Map<string, string> {
  const folder = path.join(root, 'components');
  const found = new Map<string, string>();
  if (!existsSync(folder) || !isInside(root, folder)) return found;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const match = /^([A-Z][A-Za-z0-9]*)\.(tsx|jsx|ts|js)$/.exec(entry.name);
    if (entry.isFile() && match) found.set(match[1]!, path.join(folder, entry.name));
  }
  return found;
}

export function validate<T extends z.ZodType>(
  schema: T,
  text: string,
  file: string,
  diagnostics: Diagnostic[],
): z.output<T> | null {
  const lineOf = (needle: string) => {
    const index = text.split('\n').findIndex((line) => line.includes(needle));
    return index === -1 ? undefined : index + 1;
  };

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const position = /position (\d+)/.exec((error as Error).message)?.[1];
    diagnostics.push({
      severity: 'error',
      code: 'invalid-json',
      file,
      line: position ? text.slice(0, Number(position)).split('\n').length : undefined,
      message: `This is not valid JSON: ${(error as Error).message}`,
      hint: 'Check for a missing quote or an extra comma.',
    });
    return null;
  }

  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  for (const issue of parsed.error.issues) {
    if (issue.code === 'unrecognized_keys') {
      const shape = (schema as unknown as { shape?: Record<string, unknown> }).shape;
      for (const key of issue.keys) {
        const suggestion = issue.path.length === 0 && shape ? closest(key, Object.keys(shape)) : null;
        diagnostics.push({
          severity: 'error',
          code: 'unknown-setting',
          file,
          line: lineOf(`"${key}"`),
          message: `Unknown setting "${[...issue.path, key].join('.')}".`,
          hint: suggestion ? `Did you mean "${suggestion}"?` : undefined,
        });
      }
      continue;
    }
    const where = issue.path.join('.');
    diagnostics.push({
      severity: 'error',
      code: 'invalid-setting',
      file,
      line: lineOf(`"${String(issue.path.at(-1))}"`),
      message: where ? `"${where}": ${issue.message}` : issue.message,
    });
  }
  return null;
}
