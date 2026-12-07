/** Commands that add one file to a project: `docs new`, `docs eject`, `docs version pin`. */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isInside, loadProject, openContent, type Project } from '@mdxnew/engine';
import { SLOT_NAMES } from '@mdxnew/renderer';
import { bold, shortPath, UsageError } from '../report.ts';
import { PAGE_TYPES, type PageType, pageTemplate, slotTemplate } from '../templates.ts';

export function newPage(options: { root: string; type?: string; target?: string; title?: string }): string {
  const { type, target } = options;
  if (!PAGE_TYPES.includes(type as PageType) || !target) {
    throw new UsageError(
      `Usage: docs new <${PAGE_TYPES.join('|')}> <path>, for example: docs new how-to guides/install`,
    );
  }
  const project = loadProject(options.root);
  const relative = /\.mdx?$/.test(target) ? target : `${target}.mdx`;
  const file = path.resolve(project.contentDir, relative);
  const title =
    options.title ??
    path
      .basename(relative)
      .replace(/\.mdx?$/, '')
      .replace(/^\d+[-_.]/, '')
      .replace(/[-_]+/g, ' ')
      .replace(/^\w/, (letter) => letter.toUpperCase());
  return create(project, project.contentDir, file, pageTemplate(type as PageType, title));
}

export function eject(options: { root: string; slot?: string }): string {
  const slot = SLOT_NAMES.find((name) => name.toLowerCase() === options.slot?.toLowerCase());
  if (!slot) throw new UsageError(`Usage: docs eject <${SLOT_NAMES.join('|')}>`);
  const project = loadProject(options.root);
  return create(project, project.root, path.join(project.root, 'theme', `${slot}.tsx`), slotTemplate(slot));
}

/**
 * Keeps an older version's text as it is now, before you change the shared page. The
 * copy goes into that version's overlay folder.
 */
export async function pinVersion(options: {
  root: string;
  version?: string;
  page?: string;
}): Promise<string> {
  if (!options.version || !options.page) throw new UsageError('Usage: docs version pin <version> <page>');
  const project = loadProject(options.root);
  const content = await openContent(project);
  const ids = content.versions.map((v) => v.id);
  const index = ids.indexOf(options.version);
  if (index < 0)
    throw new UsageError(`There is no version "${options.version}". Versions: ${ids.join(', ')}.`);
  if (index === 0)
    throw new UsageError(`${options.version} is the newest version, so it has no overlay folder.`);

  // The page may be named by its file path or by its address.
  const wanted = options.page.replace(/^\//, '');
  const page = content.pages.find(
    (p) =>
      p.version === options.version && (p.source === wanted || p.key === wanted || p.route === options.page),
  );
  if (!page) throw new UsageError(`Version ${options.version} has no page "${options.page}".`);

  const source = path.join(project.root, page.source);
  const insideContent = path.relative(project.contentDir, source);
  if (insideContent.startsWith('..')) throw new UsageError('Only pages in the content folder can be pinned.');
  if (insideContent.startsWith(`_versions${path.sep}${options.version}${path.sep}`)) {
    throw new UsageError(`${page.source} already belongs to ${options.version}.`);
  }
  // A page shared from another overlay keeps its path inside the new overlay.
  const relative = insideContent.replace(/^_versions[/\\][^/\\]+[/\\]/, '');
  const target = path.join(project.contentDir, '_versions', options.version, relative);
  if (existsSync(target)) throw new UsageError(`${shortPath(target)} already exists.`);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(source, target);
  console.log(`${bold('Pinned')} ${page.source} for ${options.version}\n  ${shortPath(target)}`);
  return target;
}

function create(project: Project, folder: string, file: string, content: string): string {
  const outside = path.relative(folder, file).startsWith('..');
  mkdirSync(folder, { recursive: true });
  if (outside || !isInside(project.root, path.dirname(file))) {
    throw new UsageError('That path is outside the project.');
  }
  if (existsSync(file)) throw new UsageError(`${shortPath(file)} already exists.`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content, { flag: 'wx' });
  console.log(`${bold('Created')} ${shortPath(file)}`);
  return file;
}
