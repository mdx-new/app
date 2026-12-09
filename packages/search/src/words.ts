/**
 * Turning text into the words that are searched. The index and the query must do this
 * in exactly the same way, so there is one function for both.
 */

export interface Word {
  /** The form that is stored and compared. */
  term: string;
  start: number;
  end: number;
}

const segmenters = new Map<string, Intl.Segmenter>();

function segmenterFor(language: string): Intl.Segmenter {
  let segmenter = segmenters.get(language);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(language, { granularity: 'word' });
    segmenters.set(language, segmenter);
  }
  return segmenter;
}

/** Lower case, without the accents of Latin letters, so "café" is found by "cafe". */
const fold = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase();

/**
 * A light English stem: the common endings that hide the same word, folded the same way
 * on both sides of the index. It is deliberately small - each rule is one a reader could
 * explain - and it leaves short words and other languages alone, so "retries" finds
 * "retry", "tokens" finds "token" and "rotating" finds "rotate".
 */
function stem(term: string, language: string): string {
  if (!language.startsWith('en') || term.length < 4 || !/^[a-z]+$/.test(term)) return term;

  // Plurals and the third person.
  if (term === 'news') return term; // not the plural of "new"
  if (term.endsWith('ies') && term.length > 4) return `${term.slice(0, -3)}y`; // retries -> retry
  if (term.endsWith('ied') && term.length > 4) return `${term.slice(0, -3)}y`; // tried -> try
  if (/(ss|us|is)$/.test(term)) return term; // class, status, analysis
  if (/(ch|sh|x|ss)es$/.test(term)) return term.slice(0, -2); // matches, boxes, classes
  if (term.endsWith('s') && !term.endsWith('ss')) return term.slice(0, -1); // tokens -> token

  // -ing and -ed.
  for (const ending of ['ing', 'ed']) {
    if (!term.endsWith(ending)) continue;
    const base = term.slice(0, -ending.length);
    if (base.length < 3) return term; // "doing" keeps its whole form
    // A doubled consonant is one sound: "runn" -> "run", "stopp" -> "stop". "ll", "ss"
    // and "zz" are really written twice in English, and a three-letter base ("add") is
    // left alone so that "adding" still matches "add".
    if (base.length >= 4 && /([bdfgmnprt])\1$/.test(base)) return base.slice(0, -1);
    // English rarely writes these without the e: "rotat" is "rotate", "troubl" is
    // "trouble", "siz" is "size".
    if (/(at|bl|iz)$/.test(base)) return `${base}e`;
    return base;
  }
  return term;
}

/** Developer words such as `sendEvent` or `invoice.paid` are also found by their parts. */
const PARTS = /\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lu}+|\p{N}+|[^\p{Lu}\p{Ll}\p{N}._:/-]+/gu;

/**
 * Plain English-style text is split by a simple rule, which is many times faster than the
 * language-aware splitter. Anything else (accents, Chinese, Japanese, Thai) uses that.
 */
const SIMPLE = /[A-Za-z0-9_]+(?:(?:['.]|(?<=[0-9]),(?=[0-9]))[A-Za-z0-9_]+)*/g;

function* pieces(text: string, language: string): Generator<{ segment: string; index: number }> {
  // Plain ASCII text is the common case: the fast rule can then run over the whole text
  // in one pass, without splitting it into chunks first. It never matches whitespace, so
  // the words and their places come out exactly as they would chunk by chunk.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: "every character is ASCII"
  if (/^[\x00-\x7f]*$/.test(text)) {
    for (const word of text.matchAll(SIMPLE)) yield { segment: word[0], index: word.index };
    return;
  }
  for (const chunk of text.matchAll(/\S+/g)) {
    // biome-ignore lint/suspicious/noControlCharactersInRegex: "every character is ASCII"
    if (/^[\x00-\x7f]*$/.test(chunk[0])) {
      for (const word of chunk[0].matchAll(SIMPLE))
        yield { segment: word[0], index: chunk.index + word.index };
      continue;
    }
    for (const part of segmenterFor(language).segment(chunk[0])) {
      if (part.isWordLike) yield { segment: part.segment, index: chunk.index + part.index };
    }
  }
}

/** The stored forms of one written word, with where each sits inside it. */
function forms(segment: string, language: string): Word[] {
  const found: Word[] = [];
  const add = (value: string, offset: number) => {
    const term = stem(fold(value), language);
    if (term) found.push({ term, start: offset, end: offset + value.length });
  };
  add(segment, 0);
  const parts = [...segment.matchAll(PARTS)];
  if (parts.length > 1) for (const part of parts) add(part[0], part.index);
  return found;
}

// The same words come up again and again, so their forms are worked out once.
const known = new Map<string, Word[]>();
const MAX_KNOWN = 50_000;

export function words(text: string, language = 'en'): Word[] {
  const found: Word[] = [];
  for (const { segment, index } of pieces(text, language)) {
    if (segment.length > 60) continue;
    const key = `${language} ${segment}`;
    let own = known.get(key);
    if (!own) {
      own = forms(segment, language);
      if (known.size >= MAX_KNOWN) known.clear();
      known.set(key, own);
    }
    for (const { term, start, end } of own) found.push({ term, start: index + start, end: index + end });
  }
  return found;
}

export const terms = (text: string, language?: string) => words(text, language).map((w) => w.term);

/**
 * The words as they were written, without splitting developer names into their parts:
 * `GITHUB_WEBHOOK_SECRET` is one word here, not `github`, `webhook` and `secret`.
 * Phrases use this, because `webhook url` is only a phrase next to `Webhook URL`.
 */
export function written(text: string, language = 'en'): string[] {
  const found: string[] = [];
  for (const { segment } of pieces(text, language)) {
    if (segment.length > 60) continue;
    found.push(stem(fold(segment), language));
  }
  return found;
}
