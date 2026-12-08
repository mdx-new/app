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

/** A line as it is compared: trimmed, with runs of whitespace made one space. */
export function normaliseLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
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
      if (!lines.some((line) => source.text.includes(line))) continue;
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
