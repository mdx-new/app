/**
 * Answering a search. The same code runs in the reader's browser (static sites) and on
 * the server (private sites), so results are the same in both places.
 *
 * It is given only the partitions the reader may see, and never learns about others.
 */
import type { PartitionMeta, SectionRecord, TermShard } from './format.ts';
import { words, written } from './words.ts';

/** One partition the caller may see. `read` returns the parsed contents of one file. */
export interface PartitionSource {
  version: string;
  read(file: string): Promise<unknown>;
}

export interface SearchOptions {
  limit?: number;
  /** Only sections of pages with this tag. */
  tag?: string;
}

export interface Hit {
  route: string;
  anchor: string;
  version: string;
  title: string;
  heading: string;
  snippet: string;
  /** Character ranges of the snippet that matched. */
  marks: [number, number][];
  tags: string[];
  score: number;
}

const MAX_TERMS = 12;
const MAX_EXPANSIONS = 40;
const SNIPPET = 160;
/**
 * How much a section gains for holding the whole question as one phrase. It is added to
 * every section with the phrase, so their order does not change, and it is small next
 * to a title match (a title word counts ten times a body word). The value comes from the
 * quality check: below it "webhook url" does not reach first, above about 1.6
 * "docker compose" is pulled to a section that only mentions Docker Compose in passing.
 */
const PHRASE = 1.35;
/**
 * How much a section gains when its heading is exactly the question: "server settings"
 * should reach the section called "Server settings" before the top of the same page.
 */
const EXACT = 0.5;
/**
 * How much the first section of a page gains when the page's title is exactly the
 * question. "MDX.new" is the name in many titles, so the home page needs this to win.
 */
const TITLE_EXACT = 1;
/** How many ranked sections are re-read to look for a phrase: enough to matter, not all. */
const RERANK = 120;

export async function search(
  sources: PartitionSource[],
  query: string,
  options: SearchOptions = {},
): Promise<Hit[]> {
  const parts = await Promise.all(
    sources.map(async (source) => ({ source, meta: (await source.read('meta')) as PartitionMeta })),
  );
  if (!parts.length) return [];
  const language = parts[0]!.meta.language;
  const typed = query.slice(0, 200);
  // The whole words only; their camelCase parts would make a precise question vague.
  const asked = words(typed, language)
    .filter(
      (word, i, all) =>
        !all.some(
          (o, j) =>
            j !== i && o.start <= word.start && o.end >= word.end && o.end - o.start > word.end - word.start,
        ),
    )
    .slice(0, MAX_TERMS);
  if (!asked.length) return [];
  // A word still being typed also matches words that start with it.
  const unfinished = /[\p{L}\p{N}]$/u.test(typed) ? asked.length - 1 : -1;

  const total = parts.reduce((sum, p) => sum + p.meta.count, 0);
  const average = parts.reduce((sum, p) => sum + p.meta.length, 0) / Math.max(total, 1);

  /** Per section: its score and how many of the asked words it has. */
  const scores = new Map<string, { part: number; id: number; score: number; words: number }>();
  const matched = new Set<string>();

  for (const [index, word] of asked.entries()) {
    const prefix = index === unfinished;
    let found = await lookup(parts, word.term, (term) => (term === word.term ? 1 : 0.7), prefix);
    if (!found.length) {
      const near = await corrections(parts, word.term);
      found = (await Promise.all(near.map((term) => lookup(parts, term, () => 0.5, false)))).flat();
    }

    const holders = new Map<string, number>();
    for (const { term, postings } of found) holders.set(term, (holders.get(term) ?? 0) + postings.length / 3);

    const best = new Map<string, { part: number; id: number; score: number }>();
    for (const { part, term, postings, boost } of found) {
      matched.add(term);
      const rarity = Math.log(1 + (total - holders.get(term)! + 0.5) / (holders.get(term)! + 0.5));
      for (let i = 0, id = 0; i < postings.length; i += 3) {
        id += postings[i]!;
        const weight = postings[i + 1]! / 10;
        const length = postings[i + 2]!;
        // BM25: frequent words in short sections count for more, with diminishing returns.
        const score = boost * rarity * ((weight * 2.2) / (weight + 1.2 * (0.25 + 0.75 * (length / average))));
        const key = `${part}:${id}`;
        if (score > (best.get(key)?.score ?? 0)) best.set(key, { part, id, score });
      }
    }
    for (const [key, value] of best) {
      const sum = scores.get(key) ?? { ...value, score: 0, words: 0 };
      sum.score += value.score;
      sum.words++;
      scores.set(key, sum);
    }
  }

  // A section with every word beats one that repeats a single word.
  const ranked = [...scores.values()]
    .map((s) => ({ ...s, score: s.score * (s.words / asked.length) ** 2 }))
    .sort((a, b) => b.score - a.score || a.part - b.part || a.id - b.id);

  // Words typed next to each other, in order: a section that says "Webhook URL" should
  // come before one that only lists GITHUB_WEBHOOK_SECRET and GITHUB_API_URL apart.
  const pairs = asked.slice(0, -1).map((word, i) => [word.term, asked[i + 1]!.term] as const);

  const limit = options.limit ?? 20;
  const chosen: Candidate[] = [];
  const seen = new Set<string>();
  for (const { part, id, score } of ranked.slice(0, RERANK)) {
    const { source, meta } = parts[part]!;
    const file = meta.sections[Math.floor(id / meta.perFile)]!;
    const record = ((await source.read(file)) as SectionRecord[])[id % meta.perFile]!;
    if (options.tag && !record.tags.includes(options.tag)) continue;
    // The same section can be in two partitions: its public text and its restricted text.
    const key = `${record.route}#${record.anchor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chosen.push({
      part,
      id,
      version: source.version,
      score:
        score +
        (phrase(record, pairs, language) ? PHRASE : 0) +
        (exact(record.heading, asked, language) ? EXACT : 0) +
        (record.anchor === '' && exactTitle(record.title, asked, language) ? TITLE_EXACT : 0),
      record,
    });
  }
  chosen.sort((a, b) => b.score - a.score || a.part - b.part || a.id - b.id);

  return chosen.slice(0, limit).map(({ version, score, record }) => ({
    route: record.route,
    anchor: record.anchor,
    version,
    title: record.title,
    heading: record.heading,
    tags: record.tags,
    score,
    ...snippet(record.text, matched, language),
  }));
}

/** Whether the heading is the question itself, word for word. */
function exact(heading: string, asked: readonly { term: string }[], language: string): boolean {
  const held = written(heading, language);
  return held.length === asked.length && held.every((term, i) => term === asked[i]!.term);
}

/** Whether the page's title is the question itself, word for word. */
function exactTitle(title: string, asked: readonly { term: string }[], language: string): boolean {
  const held = written(title, language);
  return held.length === asked.length && held.every((term, i) => term === asked[i]!.term);
}

/** Whether the section holds the whole question, its words next to each other in order. */
function phrase(
  record: SectionRecord,
  pairs: readonly (readonly [string, string])[],
  language: string,
): boolean {
  if (!pairs.length) return false;
  // The empty string between heading and text keeps a phrase from spanning the two.
  const found = [...written(record.heading, language), '', ...written(record.text, language)];
  for (let start = 0; start + pairs.length < found.length; start++) {
    const held = pairs.every(
      ([first, second], at) => found[start + at] === first && found[start + at + 1] === second,
    );
    if (held) return true;
  }
  return false;
}

interface Loaded {
  source: PartitionSource;
  meta: PartitionMeta;
}

interface Found {
  part: number;
  term: string;
  postings: number[];
  boost: number;
}

/** A section being considered for the results, with its score after the phrase bonus. */
interface Candidate {
  part: number;
  id: number;
  score: number;
  version: string;
  record: SectionRecord;
}

/** The sections holding a word, and with `prefix` the words that begin with it. */
async function lookup(
  parts: Loaded[],
  term: string,
  boost: (found: string) => number,
  prefix: boolean,
): Promise<Found[]> {
  const found = await Promise.all(
    parts.map(async ({ source, meta }, part) => {
      const { shards } = meta;
      // Files are in order: the word can only be in the last one starting at or before it.
      let start = 0;
      while (start + 1 < shards.length && shards[start + 1]!.first <= term) start++;
      const results: Found[] = [];
      for (let i = start; i < shards.length; i++) {
        if (i > start && !(prefix && shards[i]!.first.startsWith(term))) break;
        const shard = (await source.read(shards[i]!.file)) as TermShard;
        const names = prefix
          ? Object.keys(shard).filter((name) => name.startsWith(term))
          : Object.hasOwn(shard, term)
            ? [term]
            : [];
        for (const name of names)
          results.push({ part, term: name, postings: shard[name]!, boost: boost(name) });
        if (results.length >= MAX_EXPANSIONS) break;
      }
      return results.slice(0, MAX_EXPANSIONS);
    }),
  );
  return found.flat();
}

/** Words close enough to a misspelt one: one mistake, or two in a long word. */
async function corrections(parts: Loaded[], term: string): Promise<string[]> {
  if (term.length < 4) return [];
  const allowed = term.length >= 8 ? 2 : 1;
  const lists = await Promise.all(
    parts.map(({ source, meta }) => source.read(meta.words) as Promise<string[]>),
  );
  const near = new Map<string, number>();
  for (const list of lists) {
    for (const word of list) {
      if (Math.abs(word.length - term.length) > allowed || near.has(word)) continue;
      const distance = editDistance(term, word, allowed);
      if (distance <= allowed) near.set(word, distance);
    }
  }
  return [...near]
    .sort((a, b) => a[1] - b[1])
    .slice(0, 5)
    .map(([word]) => word);
}

/** Letters added, removed, changed or swapped to turn one word into the other. */
export function editDistance(a: string, b: string, limit: number): number {
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        value = Math.min(value, before[j - 2]! + 1);
      row.push(value);
    }
    if (Math.min(...row) > limit) return limit + 1;
    before = previous;
    previous = row;
  }
  return previous[b.length]!;
}

/** A short piece of the text around the first match, and where the matches are in it. */
function snippet(text: string, matched: Set<string>, language: string): Pick<Hit, 'snippet' | 'marks'> {
  const found = words(text, language).filter((w) => matched.has(w.term));
  let start = 0;
  if (found.length && found[0]!.start > SNIPPET / 2) {
    start = text.lastIndexOf(' ', found[0]!.start - SNIPPET / 3) + 1;
  }
  let end = Math.min(text.length, start + SNIPPET);
  if (end < text.length) end = text.lastIndexOf(' ', end) > start ? text.lastIndexOf(' ', end) : end;
  const lead = start > 0 ? '…' : '';
  const marks: [number, number][] = [];
  for (const word of found) {
    if (word.start < start || word.end > end) continue;
    const range: [number, number] = [word.start - start + lead.length, word.end - start + lead.length];
    const last = marks.at(-1);
    if (last && range[0] < last[1]) last[1] = Math.max(last[1], range[1]);
    else marks.push(range);
  }
  return { snippet: `${lead}${text.slice(start, end)}${end < text.length ? '…' : ''}`, marks };
}
