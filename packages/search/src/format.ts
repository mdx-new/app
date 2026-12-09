/**
 * How an index is stored. It is cut into several small files so that a browser only
 * downloads the parts a question needs.
 *
 * A site has one partition for each version and each group of people who may read
 * something. A reader is only ever given the partitions they may see, so private words
 * cannot show up in results, spelling suggestions or filters.
 */

export const INDEX_FORMAT = 1;

/** Every list must be satisfied, by holding any one of its audiences. Empty means public. */
export type Requirement = string[][];

export interface PartitionMeta {
  format: typeof INDEX_FORMAT;
  language: string;
  /** Number of sections, and their combined length in words: used for ranking. */
  count: number;
  length: number;
  /** Word files in alphabetical order, each named with the first word it holds. */
  shards: { first: string; file: string }[];
  /** Files with the text of the sections, `perFile` in each. */
  sections: string[];
  perFile: number;
  /** The file listing every word, used only to correct typing mistakes. */
  words: string;
  tags: string[];
}

/**
 * For each word, three numbers per section that has it: how far its number is from the
 * previous one (small numbers compress well), the weight times ten, and the section length.
 */
export type TermShard = Record<string, number[]>;

export interface SectionRecord {
  route: string;
  /** The heading's address on the page; empty for the part above the first heading. */
  anchor: string;
  title: string;
  heading: string;
  text: string;
  tags: string[];
}

export interface Partition {
  version: string;
  /** The language of the pages in this part, as its id. Older builds leave it out. */
  language?: string;
  requires: Requirement;
  /** File name to contents. "meta" lists the others. */
  files: Record<string, string>;
}
