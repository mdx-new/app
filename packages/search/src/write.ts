/** Builds the index files from the sections of every page. */
import {
  INDEX_FORMAT,
  type Partition,
  type Requirement,
  type SectionRecord,
  type TermShard,
} from './format.ts';
import type { Section } from './sections.ts';
import { terms } from './words.ts';

export interface IndexedPage {
  route: string;
  version: string;
  /** The language of the page, as its id. Left out, the site's language is used. */
  language?: string;
  title: string;
  description: string;
  tags: string[];
  /** Who may read the page at all. Empty means everyone. */
  access: string[];
  sections: Section[];
}

/** How much a word counts depending on where it appears. */
const WEIGHT = { title: 10, otherTitle: 1, heading: 4, tag: 3, description: 2, text: 1, code: 0.7, route: 1 };
const SECTIONS_PER_FILE = 100;
const SHARD_BYTES = 48_000;
const MAX_TEXT = 4_000;

interface Entry {
  record: SectionRecord;
  weights: Map<string, number>;
  length: number;
}

export function buildIndex(pages: IndexedPage[], language: string): Partition[] {
  const groups = new Map<
    string,
    { version: string; language: string; requires: Requirement; entries: Entry[] }
  >();

  for (const page of pages) {
    // One partition for each version, language and group of readers (architecture §9).
    const pageLanguage = page.language ?? language;
    // The page's own fields are counted for every section, so they are split into words
    // once per page rather than once per section.
    const shared = pageTerms(page, pageLanguage);
    for (const section of page.sections) {
      const requires = [...(page.access.length ? [[...page.access].sort()] : []), ...section.requires];
      const key = JSON.stringify([page.version, pageLanguage, requires]);
      let group = groups.get(key);
      if (!group) {
        group = { version: page.version, language: pageLanguage, requires, entries: [] };
        groups.set(key, group);
      }
      group.entries.push(entry(shared, section, pageLanguage));
    }
  }

  return [...groups.values()].map(({ version, language: partLanguage, requires, entries }) => ({
    version,
    language: partLanguage,
    requires,
    files: write(entries, partLanguage),
  }));
}

/** The words of a page's own fields, which every section of it counts. */
interface PageTerms {
  page: IndexedPage;
  title: string[];
  route: string[];
  description: string[];
  tags: string[];
}

function pageTerms(page: IndexedPage, language: string): PageTerms {
  return {
    page,
    title: terms(page.title, language),
    route: terms(page.route, language),
    description: terms(page.description, language),
    tags: terms(page.tags.join(' '), language),
  };
}

function entry(shared: PageTerms, section: Section, language: string): Entry {
  const weights = new Map<string, number>();
  let length = 0;
  const count = (list: string[], weight: number, lengthens: boolean) => {
    for (const term of list) {
      weights.set(term, (weights.get(term) ?? 0) + weight);
      if (lengthens) length++;
    }
  };
  const first = section.anchor === '' && section.requires.length === 0;
  count(shared.title, first ? WEIGHT.title : WEIGHT.otherTitle, false);
  // The address is what a reader sees and remembers, even when the title says it differently.
  count(shared.route, WEIGHT.route, false);
  if (first) {
    count(shared.description, WEIGHT.description, true);
    count(shared.tags, WEIGHT.tag, false);
  }
  count(terms(section.heading, language), WEIGHT.heading, true);
  count(terms(section.text, language), WEIGHT.text, true);
  count(terms(section.code, language), WEIGHT.code, true);

  const { page } = shared;
  const text = [first ? page.description : '', section.text || section.code].filter(Boolean).join(' ');
  return {
    record: {
      route: page.route,
      anchor: section.anchor,
      title: page.title,
      heading: section.heading,
      text: text.replace(/\s+/g, ' ').slice(0, MAX_TEXT),
      tags: page.tags,
    },
    weights,
    length: Math.max(length, 1),
  };
}

function write(entries: Entry[], language: string): Record<string, string> {
  const postings = new Map<string, number[]>();
  entries.forEach((item, id) => {
    for (const [term, weight] of item.weights) {
      let list = postings.get(term);
      if (!list) {
        list = [];
        postings.set(term, list);
      }
      list.push(id, Math.round(weight * 10), item.length);
    }
  });

  // Each section number is stored as the step from the one before it.
  for (const list of postings.values()) {
    for (let i = list.length - 3; i >= 3; i -= 3) list[i] = list[i]! - list[i - 3]!;
  }

  const files: Record<string, string> = {};
  const words = [...postings.keys()].sort();
  const shards: { first: string; file: string }[] = [];
  let shard: TermShard = Object.create(null);
  let size = 0;
  let first = '';
  const flush = () => {
    if (!size) return;
    const file = `terms-${shards.length}`;
    files[file] = JSON.stringify(shard);
    shards.push({ first, file });
    shard = Object.create(null);
    size = 0;
  };
  for (const word of words) {
    if (!size) first = word;
    shard[word] = postings.get(word)!;
    size += word.length + postings.get(word)!.length * 4;
    if (size >= SHARD_BYTES) flush();
  }
  flush();

  const sections: string[] = [];
  for (let start = 0; start < entries.length; start += SECTIONS_PER_FILE) {
    const file = `sections-${sections.length}`;
    files[file] = JSON.stringify(entries.slice(start, start + SECTIONS_PER_FILE).map((e) => e.record));
    sections.push(file);
  }

  files.words = JSON.stringify(words);
  files.meta = JSON.stringify({
    format: INDEX_FORMAT,
    language,
    count: entries.length,
    length: entries.reduce((total, e) => total + e.length, 0),
    shards,
    sections,
    perFile: SECTIONS_PER_FILE,
    words: 'words',
    tags: [...new Set(entries.flatMap((e) => e.record.tags))].sort(),
  });
  return files;
}
