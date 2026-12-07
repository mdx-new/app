/**
 * Finding the request someone is about to write again.
 *
 * This is deliberately not a model call. A suggestion box that answers in two seconds and
 * costs nothing is used on every keystroke; one that waits for a language model is used
 * once. The method is plain word overlap: two requests that share most of their meaningful
 * words are probably the same request. It is easy to explain ("these 4 words matched"), it
 * never sends a reader's words to a third party, and it can be tested exactly.
 *
 * The cost of being wrong is low in both directions. A missed duplicate is a request that
 * gets merged later by a person; a false suggestion is a line the reader ignores.
 */
import type { DuplicateCandidate, FeedbackPost } from '@mdxnew/api-contract';

/**
 * Words that say nothing about *which* request this is. The first group is ordinary
 * English; the second is the vocabulary of asking for things at all, which appears in
 * almost every request and would otherwise make every pair look similar.
 */
const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'are',
  'but',
  'not',
  'you',
  'your',
  'yours',
  'our',
  'ours',
  'with',
  'that',
  'this',
  'these',
  'those',
  'from',
  'have',
  'has',
  'had',
  'was',
  'were',
  'will',
  'would',
  'can',
  'could',
  'should',
  'shall',
  'may',
  'might',
  'must',
  'when',
  'where',
  'which',
  'while',
  'who',
  'whom',
  'whose',
  'why',
  'how',
  'what',
  'all',
  'any',
  'some',
  'more',
  'most',
  'much',
  'many',
  'very',
  'just',
  'also',
  'only',
  'over',
  'such',
  'same',
  'each',
  'other',
  'been',
  'being',
  'does',
  'did',
  'doing',
  'done',
  'because',
  'before',
  'after',
  'into',
  'onto',
  'than',
  'then',
  'them',
  'they',
  'their',
  'there',
  'here',
  'now',
  'new',
  'old',
  'way',
  'thing',
  'things',
  'something',
  'anything',
  'everything',
  'about',
  'above',
  'again',
  'against',
  'between',
  'both',
  'during',
  'through',
  'under',
  'until',
  'upon',
  'without',
  'within',
  'its',
  'it',
  'is',
  'be',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'as',
  'or',
  'if',
  'so',
  'we',
  'us',
  'me',
  'my',
  'he',
  'she',
  'his',
  'her',
  'do',
  'get',
  'got',
  'use',
  'used',
  'using',
  'make',
  'made',
  'like',
  'want',
  'wanted',
  'need',
  'needed',
  'able',
  'let',
  'lets',
  'please',
  'thanks',
  // The vocabulary of asking, which every request shares.
  'add',
  'added',
  'allow',
  'allows',
  'support',
  'supports',
  'option',
  'options',
  'feature',
  'features',
  'request',
  'requests',
  'docs',
  'documentation',
  'page',
  'pages',
  'site',
  'able',
]);

/** A word as it is compared: lower case, no plural, no punctuation. */
function normalize(word: string): string {
  const lower = word.toLowerCase();
  // "tables" and "table" are the same idea; "css" and "cs" are not, so only long words lose
  // their final s.
  return lower.length > 4 && lower.endsWith('s') && !lower.endsWith('ss') ? lower.slice(0, -1) : lower;
}

/** The meaningful words of a piece of text, without repeats. */
export function tokens(text: string): Set<string> {
  const found = new Set<string>();
  for (const raw of text.split(/[^A-Za-z0-9+#.-]+/)) {
    // A version number or a product name such as "v2" or "c++" is worth keeping.
    const word = normalize(raw.replace(/^[.-]+|[.-]+$/g, ''));
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    found.add(word);
  }
  return found;
}

/** How much two sets share, from 0 (nothing) to 1 (identical). */
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

export interface DuplicateInput {
  title: string;
  body?: string;
}

export interface DuplicateOptions {
  /** Below this, a suggestion is noise. 0.34 means roughly a third of the wording shared. */
  threshold?: number;
  limit?: number;
  /** How many words two requests must have in common before they can be called similar. */
  minShared?: number;
}

/**
 * The requests that look like the one being written, best first.
 *
 * The title counts for more than the description, because a title is the request and a
 * description is the argument for it. Two requests titled "dark mode" and "dark theme" are
 * the same request even when one has three paragraphs and the other has none.
 */
export function findDuplicates(
  candidates: FeedbackPost[],
  input: DuplicateInput,
  options: DuplicateOptions = {},
): DuplicateCandidate[] {
  const threshold = options.threshold ?? 0.34;
  const minShared = options.minShared ?? 2;
  const limit = options.limit ?? 5;

  const title = tokens(input.title);
  const body = tokens(input.body ?? '');
  if (title.size === 0) return [];

  const scored: DuplicateCandidate[] = [];
  for (const post of candidates) {
    const otherTitle = tokens(post.title);
    const otherBody = tokens(post.body);
    const titleScore = jaccard(title, otherTitle);
    // A request with no description is compared on its title alone rather than punished.
    const bodyScore = body.size && otherBody.size ? jaccard(body, otherBody) : 0;
    const score = body.size && otherBody.size ? 0.65 * titleScore + 0.35 * bodyScore : titleScore;

    const shared: string[] = [];
    for (const word of title) if (otherTitle.has(word)) shared.push(word);
    for (const word of body) if (otherBody.has(word) && !shared.includes(word)) shared.push(word);

    if (score < threshold || shared.length < minShared) continue;
    scored.push({ post, score: Math.round(score * 100) / 100, shared: shared.slice(0, 8) });
  }

  return scored.sort((a, b) => b.score - a.score || b.post.votes - a.post.votes).slice(0, limit);
}
