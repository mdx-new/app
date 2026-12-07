/** Rewrites the links and images of a page to their addresses on the site, and finds broken ones. */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { closest, type Diagnostic, type Node, type Root } from '@mdxnew/content-model';
import { type AssetRegistry, CONTENT_TYPES, extensionOf } from './assets.ts';
import { keyOf } from './files.ts';
import { isInside, type Project } from './project.ts';

export interface LinkTarget {
  route: string;
  anchors: ReadonlySet<string>;
}

export interface LinkContext {
  project: Project;
  assets: AssetRegistry;
  /** The page being rewritten. */
  page: {
    version: string;
    key: string;
    source: string;
    /** Folder of the file, inside the content folder: "guides" or "". */
    folder: string;
    /** Folder of the file on disk, for finding images beside it. */
    directory: string;
    anchors: ReadonlySet<string>;
  };
  defaultVersion: string;
  versionIds: readonly string[];
  find(version: string, key: string): LinkTarget | undefined;
  keys(version: string): string[];
  diagnostics: Diagnostic[];
}

const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/\/)/i;
const UNSAFE = /^\s*(javascript|vbscript|data):/i;

export function rewriteLinks(tree: Root, context: LinkContext, access: string[]): Root {
  const visit = (node: Node, restriction: string[]): Node => {
    const line = node.line;
    let next = node;
    if (node.type === 'link') next = { ...node, url: resolve(node.url, 'link', restriction, line, context) };
    else if (node.type === 'image') {
      next = {
        ...node,
        url: resolve(node.url, 'asset', restriction, line, context),
        darkUrl: node.darkUrl ? resolve(node.darkUrl, 'asset', restriction, line, context) : undefined,
      };
    } else if (node.type === 'html') {
      // A link inside an HTML comment is not a link: it is never followed, and a page
      // that comments out a template should not fail the check because of it.
      next = {
        ...node,
        value: node.value
          .split(/(<!--[\s\S]*?-->)/)
          .map((part, at) =>
            at % 2 === 1
              ? part
              : part.replace(
                  /\b(src|href|poster)\s*=\s*(["'])(.*?)\2/gi,
                  (_match, name: string, quote: string, url: string) => {
                    const kind = name.toLowerCase() === 'href' ? 'link' : 'asset';
                    return `${name}=${quote}${resolve(url, kind, restriction, line, context)}${quote}`;
                  },
                ),
          )
          .join(''),
      };
    } else if (node.type === 'component') {
      const props = { ...node.props };
      for (const name of ['href', 'src', 'poster']) {
        const value = props[name];
        if (typeof value !== 'string' || node.name === 'iframe') continue;
        props[name] = resolve(value, name === 'href' ? 'link' : 'asset', restriction, line, context);
      }
      next = { ...node, props };
    }
    if (!('children' in next)) return next;
    // Files referred to inside an audience block are only as public as the block.
    const inner =
      next.type === 'component' && next.name === 'Audience' ? (next.props.for as string[]) : restriction;
    return { ...next, children: next.children.map((child) => visit(child, inner)) } as Node;
  };
  return visit(tree, access) as Root;
}

function resolve(
  url: string,
  kind: 'link' | 'asset',
  restriction: string[],
  line: number | undefined,
  context: LinkContext,
): string {
  const report = (code: string, message: string, hint?: string, severity: Diagnostic['severity'] = 'error') =>
    context.diagnostics.push({ severity, code, file: context.page.source, line, message, hint });

  if (UNSAFE.test(url)) {
    report('unsafe-link', `Links starting "${url.split(':')[0]}:" are not allowed.`);
    return '#';
  }
  if (EXTERNAL.test(url) || url === '') return url;

  const [, pathname = '', suffix = ''] = /^([^#?]*)(.*)$/.exec(url) ?? [];
  const hash = /#(.*)$/.exec(suffix)?.[1];
  const checkAnchor = (anchors: ReadonlySet<string>, where: string) => {
    if (!hash || anchors.has(decode(hash)) || hash === 'top') return;
    const suggestion = closest(decode(hash), [...anchors]);
    report(
      'broken-anchor',
      `There is no section "#${hash}" ${where}.`,
      suggestion ? `Did you mean "#${suggestion}"?` : undefined,
      'warning',
    );
  };

  if (pathname === '') {
    checkAnchor(context.page.anchors, 'on this page');
    return url;
  }

  if (kind === 'asset' || CONTENT_TYPES[extensionOf(pathname)]) {
    const file = findFile(decode(pathname), context);
    if (!file) {
      report('broken-file', `The file "${pathname}" does not exist.`);
      return url;
    }
    try {
      return withBase(context.project, context.assets.add(file, restriction).route) + suffix;
    } catch (error) {
      report('broken-file', `"${pathname}": ${(error as Error).message}`);
      return url;
    }
  }

  let version = context.page.version;
  let key: string;
  if (pathname.startsWith('/')) {
    let rest = pathname;
    const base = context.project.config.basePath.replace(/\/$/, '');
    if (base && (rest === base || rest.startsWith(`${base}/`))) rest = rest.slice(base.length);
    const segments = rest.split('/').filter(Boolean);
    if (segments[0] && context.versionIds.includes(segments[0])) {
      version = segments.shift()!;
    }
    key = keyOf(segments.join('/'));
  } else {
    const joined = path.posix.normalize(path.posix.join(context.page.folder || '.', pathname));
    if (joined.startsWith('..')) {
      report('broken-link', `"${url}" points outside the documentation folder.`);
      return url;
    }
    key = keyOf(joined === '.' ? '' : joined);
  }

  const target = context.find(version, key);
  if (!target) {
    const suggestion = closest(key, context.keys(version));
    const inVersion = context.versionIds.length > 1 ? ` in ${version}` : '';
    report(
      'broken-link',
      `"${url}" leads to a page that does not exist${inVersion}.`,
      suggestion !== null ? `Did you mean "/${suggestion}"?` : undefined,
    );
    return url;
  }
  checkAnchor(target.anchors, `on ${target.route}`);
  return withBase(context.project, target.route) + suffix;
}

function findFile(pathname: string, context: LinkContext): string | null {
  const { project, page } = context;
  if (!CONTENT_TYPES[extensionOf(pathname)]) return null;
  const candidates = pathname.startsWith('/')
    ? [path.join(project.contentDir, pathname), path.join(project.root, 'public', pathname)]
    : [path.resolve(page.directory, pathname), path.resolve(project.contentDir, page.folder, pathname)];
  for (const candidate of candidates) {
    const hidden = path
      .relative(project.root, candidate)
      .split(path.sep)
      .some((part) => part.startsWith('.'));
    if (!hidden && existsSync(candidate) && statSync(candidate).isFile() && isInside(project.root, candidate))
      return candidate;
  }
  return null;
}

export function withBase(project: Project, route: string): string {
  const base = project.config.basePath.replace(/\/$/, '');
  return route === '/' ? base || '/' : base + route;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
