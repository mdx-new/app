/**
 * Reads a whole project: which pages exist in which version, who may see them, the
 * sidebar and the redirects. Pages are rewritten one at a time by `resolve`, so the
 * trees of a large site are never all in memory.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { accessLabel, narrowAudience } from '@mdxnew/access-policy';
import { parsePage } from '@mdxnew/compiler';
import {
  closest,
  type Diagnostic,
  type FrontMatter,
  type Meta,
  type NavItem,
  plainText,
  type Root,
  resolveBlocks,
  type Theme,
  type ThemeOverride,
  themeOverrideSchema,
  walk,
} from '@mdxnew/content-model';
import { accentProblems } from '@mdxnew/theme';
import { AssetRegistry } from './assets.ts';
import { discover, type Layer, type SourceFile } from './files.ts';
import { dayOf, type FileHistory, type GitInfo, readGit } from './git.ts';
import { type Language, languagesOf } from './languages.ts';
import { rewriteLinks } from './links.ts';
import { buildNavigation, type NavPage, titleFromName } from './navigation.ts';
import { isInside, type Project, sha256, validate } from './project.ts';
import { parseRedirects, type Redirect } from './redirects.ts';
import { TOOL_FINGERPRINT } from './tool.ts';
import { filterVersion, inRange, layerFor, SINGLE_VERSION, type Version } from './versions.ts';

/** More restricted audiences on one page than this would multiply its copies too far. */
const MAX_BLOCK_AUDIENCES = 4;

/**
 * A file's stamp: its size and its modification and change times.
 *
 * The change time is in it as well as the modification time: a tool that restores a
 * file's date (cp -p, a build cache) still leaves a new change time behind on every
 * write, so a replaced file is noticed. A file whose content changed while all three
 * stayed the same would be missed; that needs a write that updates neither time, which
 * no ordinary filesystem does.
 */
export const stampOf = (file: string): string => {
  if (!existsSync(file)) return '';
  const { size, mtimeMs, ctimeMs } = statSync(file);
  return `${size}:${mtimeMs}:${ctimeMs}`;
};

/** What is remembered about a source file after reading it once. */
export interface FileRecord {
  frontMatter: FrontMatter;
  title: string | null;
  anchors: string[];
  words: number;
  /** The ranges of every <Version> block, to tell whether versions differ. */
  versionBlocks: { since?: string; until?: string }[];
  diagnostics: Diagnostic[];
}

export interface PageEntry {
  version: string;
  /** The language this page is written in, as its id. */
  language: string;
  key: string;
  route: string;
  /** Path inside the project, for error messages and "edit this page". */
  source: string;
  /** Changes when the page's text changes. */
  fingerprint: string;
  title: string;
  sidebarTitle?: string;
  description: string;
  icon?: string;
  tags: string[];
  access: string[];
  search: boolean;
  hidden: boolean;
  deprecated: boolean;
  method?: string;
  layout: 'docs' | 'wide' | 'plain';
  toc: { min: number; max: number } | null;
  words: number;
  history?: FileHistory;
  record: FileRecord;
  /** The look that applies here: the project's, changed by folder files and front matter. */
  theme: Theme;
  /** Changes whenever `theme` does, so a cached page is redrawn when its look changes. */
  themeKey: string;
  /** The page's tree before version filtering and link rewriting. */
  load(): Root;
  folder: string;
  directory: string;
}

/** A page made by the build rather than written by hand, such as an API operation. */
export interface GeneratedPage {
  version: string;
  key: string;
  source: string;
  title: string;
  sidebarTitle?: string;
  description?: string;
  tags?: string[];
  audience?: string[];
  method?: string;
  tree: Root;
}

export interface Variant {
  /** "public", or the audiences held, such as "staff". */
  label: string;
  tree: Root;
}

export interface ResolvedPage {
  blockAudiences: string[];
  variants: Variant[];
  diagnostics: Diagnostic[];
  /** The page with every <Audience> block still in place, for building the search index. */
  whole: Root;
}

export interface Content {
  project: Project;
  git: GitInfo;
  versions: Version[];
  defaultVersion: string;
  /** Every language, the default first. A one-language site has one entry. */
  languages: Language[];
  defaultLanguage: string;
  pages: PageEntry[];
  /** The default language's sidebar, by version. */
  nav: Record<string, NavItem[]>;
  /** The sidebar of each other language, by language id and version. */
  languageNav: Record<string, Record<string, NavItem[]>>;
  redirects: Redirect[];
  assets: AssetRegistry;
  /** Problems found while reading. Link problems are reported by `resolve`. */
  diagnostics: Diagnostic[];
  find(version: string, key: string, language?: string): PageEntry | undefined;
  /** A language's home page in a version, or its prefix when it has none. */
  home(language: string, version?: string): string;
  resolve(page: PageEntry): ResolvedPage;
}

/**
 * A source file's record kept from a previous build, so an unchanged file is neither
 * read nor parsed again. Keyed by the file's path inside the project.
 */
export interface CachedRecord {
  /** The file's stamp when it was read (see `stampOf`). */
  stamp: string;
  /** What the parse depends on besides the file: the tool and the project's components. */
  parseKey: string;
  /** Fingerprint of the file's text, which the page cache keys on even when unread. */
  fingerprint: string;
  record: FileRecord;
}

/** Where earlier records are kept. The build reads it at the start and saves it at the end. */
export interface RecordCache {
  get(file: string): CachedRecord | undefined;
  set(file: string, value: CachedRecord): void;
}

export interface LoadOptions {
  generated?: GeneratedPage[];
  /** Folder titles for generated pages, per version. A _meta.json file wins over these. */
  generatedMetas?: Map<string, Map<string, Meta>>;
  /** Records from a previous run, keyed by file path. Updated in place. */
  cache?: RecordCache;
}

export function loadContent(project: Project, options: LoadOptions = {}): Content {
  const diagnostics: Diagnostic[] = [...project.diagnostics];
  const { config } = project;
  const versions: Version[] = config.versions.length
    ? config.versions.map((v) => ({ ...v, label: v.label ?? v.id }))
    : [SINGLE_VERSION];
  const defaultVersion = versions[0]!.id;
  const languages = languagesOf(config);
  const defaultLanguage = languages[0]!;
  const discovered = discover(
    project,
    diagnostics,
    languages.filter((language) => !language.default).map((language) => language.id),
  );
  for (const language of languages) {
    if (!language.default && versions.some((version) => version.id === language.id))
      diagnostics.push({
        severity: 'error',
        code: 'duplicate-address',
        file: 'docs.config.json',
        message: `"${language.id}" is both a language and a version, so their pages would share addresses.`,
        hint: 'Rename one of them.',
      });
  }
  const git = readGit(project.root, project.contentDir);
  if (git.shallow)
    diagnostics.push({
      severity: 'warning',
      code: 'shallow-clone',
      file: '.',
      message: 'Only part of the Git history is here, so "last updated" dates are left out.',
      hint: 'In CI, check out the full history (fetch-depth: 0).',
    });

  const customComponents = [...project.components.keys()];
  const show = (absolute: string) => path.relative(project.root, absolute).split(path.sep).join('/');
  const records = new Map<string, { record: FileRecord; fingerprint: string }>();

  // ---- looks per folder --------------------------------------------------------------

  /** A folder's theme.json, read once. null when the folder has none. */
  const folderThemes = new Map<string, ThemeOverride | null>();
  const folderTheme = (directory: string): ThemeOverride | null => {
    const done = folderThemes.get(directory);
    if (done !== undefined) return done;
    const file = path.join(directory, 'theme.json');
    const theme =
      existsSync(file) && isInside(project.root, file)
        ? validate(themeOverrideSchema, readFileSync(file, 'utf8'), show(file), diagnostics)
        : null;
    folderThemes.set(directory, theme);
    return theme;
  };

  /** The folders above a page, from the content root down to the page's own folder. */
  const folderChain = (file: SourceFile): string[] => {
    const chain = [project.contentDir];
    let directory = project.contentDir;
    for (const part of path.relative(project.contentDir, path.dirname(file.absolute)).split(path.sep)) {
      if (!part) continue;
      directory = path.join(directory, part);
      chain.push(directory);
    }
    return chain;
  };

  /** Later settings win, key by key; accent colors and font files keep the parts left out. */
  const mergeTheme = (parent: Theme, child: ThemeOverride): Theme => {
    const merged: Theme = { ...parent, ...child };
    if (parent.accent || child.accent)
      merged.accent = { ...parent.accent, ...child.accent } as Theme['accent'];
    if (parent.fonts || child.fonts) merged.fonts = { ...parent.fonts, ...child.fonts };
    return merged;
  };

  // Most pages share the project's theme object, so its key is worked out once per object.
  const themeKeys = new Map<Theme, string>();
  const themeKeyOf = (theme: Theme): string => {
    let key = themeKeys.get(theme);
    if (key === undefined) {
      key = sha256(JSON.stringify(theme));
      themeKeys.set(theme, key);
    }
    return key;
  };

  /** The look of one page, after its folders and its own front matter. */
  const themeOf = (file: SourceFile, front: FrontMatter): Theme => {
    let theme = project.theme;
    for (const directory of folderChain(file)) {
      const override = folderTheme(directory);
      if (!override) continue;
      theme = mergeTheme(theme, override);
      // A custom accent gets the same readability warning as one in the project's theme.
      if (override.accent)
        for (const message of accentProblems({ ...theme, accent: override.accent }))
          diagnostics.push({
            severity: 'warning',
            code: 'low-contrast',
            file: show(path.join(directory, 'theme.json')),
            message,
          });
    }
    if (front.theme) theme = mergeTheme(theme, front.theme);
    if (front.appearance) theme = { ...theme, appearance: front.appearance };
    return theme;
  };

  // Everything a cached record depends on besides the file itself. A different tool or a
  // changed set of components must invalidate it, even when the file is untouched.
  const { math } = config;
  const parseKey = sha256([TOOL_FINGERPRINT, customComponents.join(), math].join('\0'));

  /**
   * Reads one source file, or reuses what an earlier build remembered about it.
   *
   * The cache is keyed by the file's path and accepted only when its stamp and parse key
   * both match, so a changed file, a new tool or a changed component set is read again.
   * Its failure mode is the one in `stampOf`'s comment: a content change that leaves
   * size, modification time and change time all the same would go unnoticed. The
   * fingerprint of the text is kept with the record because the page cache keys on it;
   * an unchanged file therefore costs one stat, not a read and a hash.
   */
  const readRecord = (file: SourceFile) => {
    const done = records.get(file.absolute);
    if (done) return done;
    const source = show(file.absolute);
    const stamp = stampOf(file.absolute);
    const kept = options.cache?.get(source);
    let entry: { record: FileRecord; fingerprint: string };
    if (kept && kept.stamp === stamp && kept.parseKey === parseKey) {
      entry = { record: kept.record, fingerprint: kept.fingerprint };
    } else {
      const text = readFileSync(file.absolute, 'utf8');
      const fingerprint = sha256([TOOL_FINGERPRINT, source, customComponents.join(), math, text].join('\0'));
      const settings = { file: source, format: file.format, customComponents, math };
      const record = recordOf(parsePage(text, settings));
      options.cache?.set(source, { stamp, parseKey, fingerprint, record });
      entry = { record, fingerprint };
    }
    diagnostics.push(...entry.record.diagnostics);
    records.set(file.absolute, entry);
    return entry;
  };

  // ---- who may see what ------------------------------------------------------------

  const reportedAudiences = new Set<string>();
  const checkAudiences = (names: string[] | undefined, file: string) => {
    for (const name of names ?? []) {
      if (config.audiences.includes(name) || reportedAudiences.has(`${file}\0${name}`)) continue;
      reportedAudiences.add(`${file}\0${name}`);
      const suggestion = closest(name, config.audiences);
      diagnostics.push({
        severity: 'error',
        code: 'unknown-audience',
        file,
        message: `"${name}" is not one of this site's audiences.`,
        hint: suggestion ? `Did you mean "${suggestion}"?` : 'List it under "audiences" in docs.config.json.',
      });
    }
  };
  checkAudiences(config.access.default, 'docs.config.json');

  /** Settings can only narrow who may read, never widen it. */
  const narrow = (current: string[], next: string[] | undefined, file: string): string[] => {
    if (!next?.length) return current;
    checkAudiences(next, file);
    const result = narrowAudience(current, next);
    if (result.ok) return result.value;
    diagnostics.push({
      severity: 'error',
      code: 'audience-widens',
      file,
      message: `This cannot be opened to "${result.extra.join(', ')}": its folder is limited to ${current.join(', ')}.`,
      hint: 'To show it to more readers, move it out of that folder.',
    });
    return current;
  };

  const folderAccess = (layer: Layer, key: string): string[] => {
    const segments = key ? key.split('/') : [];
    let access = config.access.default;
    for (let depth = 0; depth <= segments.length; depth++) {
      const folder = segments.slice(0, depth).join('/');
      access = narrow(access, layer.metas.get(folder)?.audience, `${folder ? `${folder}/` : ''}_meta.json`);
    }
    return access;
  };

  // ---- pages of each version ---------------------------------------------------------

  const pages: PageEntry[] = [];
  const index = new Map<string, PageEntry>();
  const nav: Record<string, NavItem[]> = {};
  const languageNav: Record<string, Record<string, NavItem[]>> = {};
  // The default language has no prefix; another one is addressed under its id.
  const routeOf = (version: string, key: string, language: string) =>
    `/${[version === defaultVersion ? '' : version, language === defaultLanguage.id ? '' : language, key]
      .filter(Boolean)
      .join('/')}`;

  const add = (page: PageEntry) => {
    const first = page.key.split('/')[0];
    if (page.language === defaultLanguage.id) {
      if (versions.length > 1 && first && versions.some((v) => v.id === first)) {
        diagnostics.push({
          severity: 'error',
          code: 'duplicate-address',
          file: page.source,
          message: `"${first}" is a version name, so a folder cannot be called that.`,
        });
        return;
      }
      if (first && languages.some((l) => !l.default && l.id === first)) {
        diagnostics.push({
          severity: 'error',
          code: 'duplicate-address',
          file: page.source,
          message: `"${first}" is a language name, so a folder cannot be called that.`,
        });
        return;
      }
    }
    if (index.has(`${page.version}\0${page.language}\0${page.key}`)) {
      diagnostics.push({
        severity: 'error',
        code: 'duplicate-address',
        file: page.source,
        message: `Two pages would have the address ${page.route}.`,
      });
      return;
    }
    pages.push(page);
    index.set(`${page.version}\0${page.language}\0${page.key}`, page);
  };

  /**
   * Reads one file of a language into a page, if the version has it. The key is relative
   * to the language's folder, so a page has the same key in every language.
   */
  const addFile = (
    file: SourceFile,
    key: string,
    layer: Layer,
    version: Version,
    language: Language,
    navPages: NavPage[],
  ) => {
    const { record, fingerprint } = readRecord(file);
    const front = record.frontMatter;
    for (const [name, value] of Object.entries({ since: front.since, until: front.until })) {
      if (value !== undefined && !versions.some((v) => v.id === value))
        diagnostics.push({
          severity: 'error',
          code: 'unknown-version',
          file: show(file.absolute),
          message: `"${name}: ${value}" is not a listed version.`,
        });
    }
    if (!inRange(versions, version.id, front.since, front.until)) return;

    const title = record.title ?? (key ? titleFromName(key.split('/').at(-1)!) : config.name);
    const source = show(file.absolute);
    const history = git.files.get(source);
    // A check only speaks for the day it names: a change on a later day retires it.
    const checked = front.checked;
    if (checked && history) {
      const changed = dayOf(history.updatedAt);
      if (changed > checked.at)
        diagnostics.push({
          severity: 'warning',
          code: 'stale-check',
          file: source,
          message: `This page was checked on ${checked.at}, but changed on ${changed}.`,
          hint: 'Read it again, then update or remove "checked".',
        });
    }
    const folder = path.posix.dirname(file.path);
    const theme = themeOf(file, front);
    if (front.theme?.accent)
      for (const message of accentProblems({ ...theme, accent: front.theme.accent }))
        diagnostics.push({ severity: 'warning', code: 'low-contrast', file: source, message });
    const page: PageEntry = {
      version: version.id,
      language: language.id,
      key,
      route: routeOf(version.id, key, language.id),
      source,
      fingerprint,
      title,
      sidebarTitle: front.sidebarTitle,
      description: front.description ?? '',
      icon: front.icon,
      tags: front.tags ?? [],
      access: narrow(folderAccess(layer, key), front.audience, source),
      search: front.search ?? true,
      hidden: front.hidden ?? false,
      deprecated:
        typeof front.deprecated === 'string'
          ? inRange(versions, version.id, front.deprecated)
          : (front.deprecated ?? false),
      layout: front.layout ?? 'docs',
      toc: front.toc === false ? null : typeof front.toc === 'object' ? front.toc : { min: 2, max: 3 },
      words: record.words,
      history,
      record,
      theme,
      themeKey: themeKeyOf(theme),
      folder: folder === '.' ? '' : folder,
      directory: path.dirname(file.absolute),
      load: () =>
        parsePage(readFileSync(file.absolute, 'utf8'), {
          file: source,
          format: file.format,
          customComponents,
          math,
        }).tree,
    };
    add(page);
    navPages.push(navPage(page, file.name));
  };

  versions.forEach((version, position) => {
    const layer = layerFor(discovered, versions, position);
    for (const [key, meta] of options.generatedMetas?.get(version.id) ?? [])
      layer.metas.set(key, { ...meta, ...layer.metas.get(key) });
    const navPages: NavPage[] = [];

    for (const [key, file] of layer.pages) addFile(file, key, layer, version, defaultLanguage, navPages);

    for (const generated of options.generated ?? []) {
      if (generated.version !== version.id) continue;
      const page = generatedEntry(
        generated,
        routeOf(version.id, generated.key, defaultLanguage.id),
        narrow(folderAccess(layer, generated.key), generated.audience, generated.source),
        project,
        defaultLanguage.id,
      );
      add(page);
      navPages.push(navPage(page, generated.key.split('/').at(-1) ?? ''));
    }

    nav[version.id] = buildNavigation({
      pages: navPages,
      metas: layer.metas,
      folderAccess: (key) => folderAccess(layer, key),
      diagnostics,
    });

    // Another language is a tree of its own, and in this slice it follows the newest
    // version: translations of an older version are not written separately.
    if (version.id !== defaultVersion) return;
    for (const language of languages) {
      if (language.default) continue;
      const other = discovered.languages.get(language.id);
      if (!other) continue;
      const otherNav: NavPage[] = [];
      for (const [key, file] of other.pages) addFile(file, key, other, version, language, otherNav);
      languageNav[language.id] = {
        ...(languageNav[language.id] ?? {}),
        [version.id]: buildNavigation({
          pages: otherNav,
          metas: other.metas,
          folderAccess: (key) => folderAccess(other, key),
          diagnostics,
        }),
      };
    }
  });

  if (!index.has(`${defaultVersion}\0${defaultLanguage.id}\0`))
    diagnostics.push({
      severity: 'warning',
      code: 'no-home-page',
      file: show(project.contentDir),
      message: 'There is no home page.',
      hint: 'Add an index.mdx at the top of the content folder.',
    });

  const redirectFile = path.join(project.root, 'redirects.txt');
  const redirects = existsSync(redirectFile)
    ? parseRedirects(readFileSync(redirectFile, 'utf8'), new Set(pages.map((p) => p.route)), diagnostics)
    : [];

  const assets = new AssetRegistry();
  const find = (version: string, key: string, language = defaultLanguage.id) =>
    index.get(`${version}\0${language}\0${key}`);
  const home = (language: string, version = defaultVersion) =>
    find(version, '', language)?.route ?? (language === defaultLanguage.id ? '/' : `/${language}`);

  const resolve = (page: PageEntry): ResolvedPage => {
    const problems: Diagnostic[] = [];
    const filtered = filterVersion(page.load(), versions, page.version);

    const audiences = new Set<string>();
    walk(filtered, (node) => {
      if (node.type !== 'component' || node.name !== 'Audience') return;
      for (const name of (node.props.only as string[] | undefined) ?? []) {
        audiences.add(name);
        if (!config.audiences.includes(name))
          problems.push({
            severity: 'error',
            code: 'unknown-audience',
            file: page.source,
            line: node.line,
            message: `"${name}" is not one of this site's audiences.`,
          });
      }
    });
    let blockAudiences = [...audiences].sort();
    if (blockAudiences.length > MAX_BLOCK_AUDIENCES) {
      problems.push({
        severity: 'error',
        code: 'too-many-audiences',
        file: page.source,
        message: `This page uses ${blockAudiences.length} audiences in blocks; the limit is ${MAX_BLOCK_AUDIENCES}.`,
        hint: 'Split it into separate pages.',
      });
      blockAudiences = blockAudiences.slice(0, MAX_BLOCK_AUDIENCES);
    }

    const rewritten = rewriteLinks(
      filtered,
      {
        project,
        assets,
        page: {
          version: page.version,
          key: page.key,
          source: page.source,
          folder: page.folder,
          directory: page.directory,
          anchors: new Set(page.record.anchors),
        },
        defaultVersion,
        versionIds: config.versions.map((v) => v.id),
        find: (version, key) => {
          const target = find(version, key, page.language);
          return target && { route: target.route, anchors: new Set(target.record.anchors) };
        },
        keys: (version) =>
          pages.filter((p) => p.version === version && p.language === page.language).map((p) => p.key),
        diagnostics: problems,
      },
      page.access,
    );

    // One copy of the page for each combination of audiences a reader might hold.
    const variants = subsets(blockAudiences).map((held) => ({
      label: accessLabel(held),
      tree: resolveBlocks(rewritten, 'Audience', ({ props }) =>
        ((props.only as string[] | undefined) ?? []).some((name) => held.includes(name)),
      ),
    }));
    return { blockAudiences, variants, whole: rewritten, diagnostics: problems };
  };

  return {
    project,
    git,
    versions,
    defaultVersion,
    languages,
    defaultLanguage: defaultLanguage.id,
    pages,
    nav,
    languageNav,
    redirects,
    assets,
    diagnostics: unique(project.settingsUnreadable ? project.diagnostics : diagnostics),
    find,
    home,
    resolve,
  };
}

/** What the rest of the build needs to remember about a parsed file. */
export function recordOf(parsed: ReturnType<typeof parsePage>): FileRecord {
  const anchors: string[] = [];
  const versionBlocks: FileRecord['versionBlocks'] = [];
  walk(parsed.tree, (node) => {
    if (node.type === 'heading') anchors.push(node.id);
    if (node.type === 'component') {
      if (node.name === 'Version') versionBlocks.push(node.props as { since?: string; until?: string });
      if (typeof node.props.id === 'string') anchors.push(node.props.id);
    }
    if (node.type === 'html') {
      for (const match of node.value.matchAll(/\b(?:id|name)\s*=\s*["']([^"']+)["']/g))
        anchors.push(match[1]!);
    }
  });
  return {
    frontMatter: parsed.frontMatter,
    title: parsed.title,
    anchors,
    words: plainText(parsed.tree).split(/\s+/).filter(Boolean).length,
    versionBlocks,
    diagnostics: parsed.diagnostics,
  };
}

function navPage(page: PageEntry, sortName: string): NavPage {
  return {
    key: page.key,
    route: page.route,
    sortName,
    title: page.title,
    sidebarTitle: page.sidebarTitle,
    icon: page.icon,
    access: page.access,
    hidden: page.hidden,
    deprecated: page.deprecated,
    method: page.method,
  };
}

function generatedEntry(
  generated: GeneratedPage,
  route: string,
  access: string[],
  project: Project,
  language: string,
): PageEntry {
  const record = recordOf({
    frontMatter: {},
    title: generated.title,
    tree: generated.tree,
    diagnostics: [],
  });
  return {
    version: generated.version,
    language,
    key: generated.key,
    route,
    source: generated.source,
    fingerprint: sha256(JSON.stringify([TOOL_FINGERPRINT, generated.tree, generated.title])),
    title: generated.title,
    sidebarTitle: generated.sidebarTitle,
    description: generated.description ?? '',
    tags: generated.tags ?? [],
    access,
    search: true,
    hidden: false,
    deprecated: false,
    method: generated.method,
    layout: 'docs',
    toc: { min: 2, max: 3 },
    words: record.words,
    record,
    theme: project.theme,
    themeKey: sha256(JSON.stringify(project.theme)),
    load: () => generated.tree,
    folder: path.posix.dirname(generated.key).replace(/^\.$/, ''),
    directory: project.contentDir,
  };
}

/** Whether a reader would see something different on this page in another version. */
export function differsBetween(versions: Version[], a: PageEntry, b: PageEntry): boolean {
  if (a.fingerprint !== b.fingerprint) return true;
  return a.record.versionBlocks.some(
    ({ since, until }) =>
      inRange(versions, a.version, since, until) !== inRange(versions, b.version, since, until),
  );
}

function subsets(items: string[]): string[][] {
  return items.reduce<string[][]>((all, item) => all.concat(all.map((set) => [...set, item])), [[]]);
}

function unique(diagnostics: Diagnostic[]): Diagnostic[] {
  const seen = new Map(diagnostics.map((d) => [`${d.file}\0${d.line}\0${d.code}\0${d.message}`, d]));
  return [...seen.values()];
}
