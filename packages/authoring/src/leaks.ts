/**
 * The leak guard: noticing when text an agent read from a restricted page is proposed for
 * one more people can read.
 *
 * A run keeps a ledger of what it read: the page's address, its access labels and the text
 * the agent was shown. When the run proposes a change, the lines the change would add are
 * compared with the restricted entries. A line long enough to be more than a common phrase
 * that appears in restricted material is a possible leak, unless the page it lands in keeps
 * every one of the source's labels, in which case it is no more public than where it came
 * from.
 *
 * This only warns. A person confirms, because an agent may have a real reason to quote a
 * restricted page into another one, and a proposal that is silently dropped teaches nobody
 * anything.
 */
import type { ChangeSet } from './changeset.ts';
import { readFrontMatter } from './frontmatter.ts';

/** Text an agent was shown, and who may read where it came from. */
export interface ReadMaterial {
  /** The page's address, such as /team/runbook. */
  route: string;
  /** The access labels on the page. An empty list means everyone may read it. */
  audiences: string[];
  /** The text the agent was shown. */
  text: string;
}

/** A restricted page whose text a change would copy. */
export interface LeakSource {
  route: string;
  audiences: string[];
}

/** A line shorter than this is too ordinary to call copied text. */
export const LEAK_LINE = 20;

/** How every leak note begins, so a caller can tell one from an ordinary note. */
export const LEAK_NOTE_START = 'This change copies text from ';

/**
 * A line as it is compared: the words that remain once Markdown decoration is gone, with
 * runs of whitespace made one space.
 *
 * An agent quoting a restricted line rarely copies it bare: it may put it in a quote or a
 * list, make it bold, or wrap it in code. Those markers are not words, so they are removed
 * before comparing. Only the decoration goes: the words stay in their order, so a match is
 * still a contiguous run of words rather than a bag of common ones.
 */
export function normaliseLine(line: string): string {
  return line
    .split('\n')
    .map((one) =>
      one
        // Inline HTML tags, such as <span> or <br/>.
        .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
        // A blockquote or list marker at the start of the line.
        .replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?/, '')
        // Emphasis, strong, strikethrough and code markers.
        .replace(/[*_~`]+/g, ''),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Whether `line` appears in `text` as whole words.
 *
 * Both sides are already normalized to single spaces, so the only way a substring match
 * can lie is by starting or ending inside a word.
 */
function containsLine(text: string, line: string): boolean {
  for (let at = text.indexOf(line); at !== -1; at = text.indexOf(line, at + 1)) {
    const end = at + line.length;
    const startsWell = at === 0 || text[at - 1] === ' ';
    const endsWell = end === text.length || text[end] === ' ';
    if (startsWell && endsWell) return true;
  }
  return false;
}

/** The access labels a page declares in its own front matter. */
export function pageAudiences(text: string): string[] {
  const value = readFrontMatter(text).data.audience;
  const items = Array.isArray(value) ? value : [value];
  return items
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

/** The sort the access rules use, so two labels in a different order are the same set. */
function unique(list: string[]): string[] {
  return [...new Set(list)].sort();
}

/**
 * One layer of access applied to what the layers above allowed.
 *
 * The same rule as `narrowAudience` in @mdxnew/access-policy, which the build uses: a layer
 * that names no audience changes nothing; a layer that names one replaces the inherited set
 * with its own, unless it names one the layer above does not allow, in which case the
 * inherited set is kept (the build reports that as an error).
 */
function narrow(current: string[], next: string[] | undefined): string[] {
  if (!next?.length) return current;
  if (current.length === 0) return unique(next);
  const extra = next.filter((label) => !current.includes(label));
  return extra.length > 0 ? current : unique(next);
}

/**
 * The folders above a page whose `_meta.json` can narrow it, from the documentation root
 * down to the page's own folder. A page under `_versions/<id>/` starts at the version's
 * folder, which is the layer the build reads its settings from.
 */
export function audienceFolders(path: string, contentDir: string): string[] {
  const prefix = `${contentDir.replace(/\/$/, '')}/`;
  let rest = path.startsWith(prefix) ? path.slice(prefix.length) : path;
  const versioned = /^_versions\/[^/]+\/(.+)$/.exec(rest);
  if (versioned) rest = versioned[1]!;
  const cut = rest.lastIndexOf('/');
  const segments = cut === -1 ? [] : rest.slice(0, cut).split('/').filter(Boolean);
  return ['', ...segments.map((_, index) => segments.slice(0, index + 1).join('/'))];
}

/** What the access labels of a page are worked out from. */
export interface AccessLayers {
  /** `access.default` from docs.config.json: what everyone may read by default. */
  defaultAudiences: string[];
  /** The audience each folder's `_meta.json` declares, by folder path inside the documentation. */
  folderAudiences: Record<string, string[] | undefined>;
  /** The audience the page declares in its own front matter. */
  pageAudiences: string[];
}

/**
 * The access labels in force for a page: the project default, narrowed by every folder's
 * `_meta.json` from the content root down, then by the page's own front matter.
 *
 * This is the build's rule (packages/engine/src/content.ts), repeated here because the leak
 * guard has to judge a page the same way a reader does. Reading only the front matter would
 * call a page public when its folder or the whole project is restricted.
 */
export function effectiveAudiences(path: string, contentDir: string, layers: AccessLayers): string[] {
  let access = [...layers.defaultAudiences];
  for (const folder of audienceFolders(path, contentDir))
    access = narrow(access, layers.folderAudiences[folder]);
  return narrow(access, layers.pageAudiences);
}

/** The text a change would add, by the file it lands in. A move keeps the text it had. */
export function addedText(
  set: ChangeSet,
  before: Record<string, string> = {},
): { path: string; text: string }[] {
  const added: { path: string; text: string }[] = [];
  for (const operation of set.operations) {
    if (operation.kind === 'create' || operation.kind === 'update') {
      added.push({ path: operation.path, text: operation.content });
    } else if (operation.kind === 'move') {
      // The new side of a move is the file as it was, under its new name.
      added.push({ path: operation.to, text: before[operation.from] ?? '' });
    }
  }
  return added;
}

export interface LeakCheck {
  /** The text the change would add, by file: see addedText. */
  added: { path: string; text: string }[];
  /** What the run read. */
  read: ReadMaterial[];
  /**
   * The audience of the page each file belongs to, when it has one. A file that is not a
   * page, or a page with no audience, is left out, and then any restricted source counts.
   */
  targetAudiences: Record<string, string[] | undefined>;
}

/** The restricted pages whose text a change would copy somewhere more public. */
export function leakSources({ added, read, targetAudiences }: LeakCheck): LeakSource[] {
  const restricted = read
    .filter((entry) => entry.audiences.length > 0)
    .map((entry) => ({ ...entry, text: normaliseLine(entry.text) }));
  if (restricted.length === 0) return [];

  const found = new Map<string, LeakSource>();
  for (const { path: file, text } of added) {
    const target = targetAudiences[file];
    const lines = text
      .split('\n')
      .map(normaliseLine)
      .filter((line) => line.length >= LEAK_LINE);
    if (lines.length === 0) continue;
    for (const source of restricted) {
      // A target that keeps every label of the source is no more public than the source.
      if (target && source.audiences.every((label) => target.includes(label))) continue;
      if (!lines.some((line) => containsLine(source.text, line))) continue;
      found.set(source.route, { route: source.route, audiences: source.audiences });
    }
  }
  return [...found.values()];
}

/** Labels as a person reads them: "staff", "staff and partner", "a, b and c". */
function labels(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The note a reviewer reads for one flagged source. */
export function leakNote(source: LeakSource): string {
  return `${LEAK_NOTE_START}${source.route}, which only ${labels(source.audiences)} may read.`;
}

/** Whether a note came from the leak guard rather than from the agent. */
export function isLeakNote(note: string): boolean {
  return note.startsWith(LEAK_NOTE_START);
}
