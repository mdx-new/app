/** Commands that move a look in and out as a folder: `docs theme add`, `docs theme eject`. */
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { isInside, loadProject } from '@mdxnew/engine';
import { bold, shortPath, UsageError } from '../report.ts';

const THEME_DIR = 'theme';

/** Installs a theme folder someone shared into the project's theme/. */
export function themeAdd(options: { root: string; source?: string; force: boolean }): string {
  if (!options.source) throw new UsageError('Usage: docs theme add <folder> [--force]');
  const source = path.resolve(options.source);
  if (!existsSync(path.join(source, 'theme.json')))
    throw new UsageError(`${shortPath(source)} has no theme.json, so it is not a theme folder.`);
  const target = path.join(loadProject(options.root).root, THEME_DIR);
  // Copying a folder into itself would never finish.
  if (isInside(source, target) || isInside(target, source))
    throw new UsageError('A theme cannot be added into itself.');
  const installed = path.join(target, 'theme.json');
  if (existsSync(installed) && !options.force)
    throw new UsageError(`${shortPath(installed)} already exists. Use --force to replace it.`);
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true, force: true });
  console.log(`${bold('Added')} ${shortPath(source)} as ${shortPath(target)}`);
  return target;
}

/** Writes the current look out as a folder that anyone can copy into their project. */
export function themeEject(options: { root: string; target?: string; here: string; force: boolean }): string {
  const project = loadProject(options.root);
  const folder = path.join(project.root, THEME_DIR);
  const fromFolder = existsSync(path.join(folder, 'theme.json'));
  const settings = fromFolder ? path.join(folder, 'theme.json') : path.join(project.root, 'theme.json');
  if (!existsSync(settings))
    throw new UsageError('There is no theme to eject: the project has no theme.json or theme/theme.json.');
  const target = path.resolve(options.here, options.target ?? 'theme-export');
  if (existsSync(target) && !options.force)
    throw new UsageError(`${shortPath(target)} already exists. Use --force to replace it.`);
  const source = path.dirname(settings);
  // A folder inside the theme would be copied into itself while it is being walked.
  if (fromFolder && isInside(source, target))
    throw new UsageError('Choose a folder outside theme/: it cannot be written into itself.');
  if (path.join(target, 'theme.json') === settings)
    throw new UsageError(`${shortPath(settings)} is already the theme there. Choose another folder.`);
  // With --force the old copy goes, so nothing stale is left in the shared folder.
  if (options.force) rmSync(target, { recursive: true, force: true });

  mkdirSync(target, { recursive: true });
  copyFileSync(settings, path.join(target, 'theme.json'));
  const copied = new Set(['theme.json']);
  const copy = (from: string, relative: string) => {
    if (copied.has(relative)) return;
    const to = path.join(target, relative);
    if (!isInside(target, to)) return;
    mkdirSync(path.dirname(to), { recursive: true });
    copyFileSync(from, to);
    copied.add(relative);
  };

  // The files the settings name, usually fonts, keep their places beside theme.json.
  const theme = JSON.parse(readFileSync(settings, 'utf8')) as { fonts?: Record<string, string> };
  for (const named of Object.values(theme.fonts ?? {})) {
    const from = path.resolve(source, named);
    if (existsSync(from)) copy(from, path.relative(target, path.resolve(target, named)));
  }
  // A theme folder may hold more than theme.json: CSS, JavaScript, images. Layout code
  // (the parts replaced with `docs eject`) is not part of the look, so it stays behind.
  if (fromFolder)
    for (const file of filesIn(folder)) {
      const relative = path.relative(folder, file);
      if (!/\.(tsx|jsx)$/.test(relative)) copy(file, relative);
    }
  console.log(`${bold('Wrote')} ${shortPath(target)}`);
  return target;
}

function filesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return filesIn(full);
    return entry.isFile() ? [full] : [];
  });
}
