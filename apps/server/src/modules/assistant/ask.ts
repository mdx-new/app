/**
 * Answering one reader's question.
 *
 * The order is the one in architecture/07-agents.md §3, and each step exists to stop a
 * specific failure:
 *
 *   1 limits      a reader cannot spend the operator's budget
 *   2 scope       the pages come from the reader's own view, so nothing private leaks
 *   3 retrieve    search the page they are on first, then the whole version
 *   4 gate        no evidence means no model call and no cost
 *   5 answer      the model names its sources, then writes
 *   6 check       a citation to a page we did not retrieve throws the answer away
 *   7 stream      text with numbered links to the pages it used
 *   8 record      usage always; the question itself only if the operator turned it on
 */

import {
  type AgentTool,
  createProvider,
  type ModelPort,
  runAssistant,
  type SourceDoc,
  tool,
} from '@mdxnew/agent-core';
import type { AssistantEvent, AssistantSettings, AssistantSource } from '@mdxnew/api-contract';
import type { Hit } from '@mdxnew/search';
import { z } from 'zod';
import { newId } from '../../platform/ids.ts';
import type { Platform } from '../../platform/index.ts';
import type { ReadingAccess } from '../access/index.ts';
import type { Reading, SiteView } from '../delivery/index.ts';
import { createRetrieval } from '../retrieval/index.ts';
import { createQuestions, type Questions, type UnansweredKind } from './questions.ts';
import type { AssistantSettingsStore } from './settings.ts';

/** How many pages are offered to the model, and how much of each. */
const MAX_SOURCES = 6;
const MAX_SOURCE_CHARS = 2_000;
const MAX_TOTAL_CHARS = 9_000;
/** A question longer than this is refused rather than truncated, so nobody is misquoted. */
export const MAX_QUESTION_CHARS = 1_000;
/** Questions one address may ask in ten minutes. */
const PER_ADDRESS = 20;
/** Questions one project may answer in ten minutes, across all readers. */
const PER_PROJECT = 200;
/** Answers being written at once for one project. */
const CONCURRENT = 4;
/** The most matching lines the assistant's grep returns, and the longest each may be. */
const MAX_GREP_LINES = 20;
const MAX_GREP_LINE_CHARS = 240;
/** How many earlier turns a follow-up may carry, and how long each text may be. */
const MAX_HISTORY_TURNS = 2;
const MAX_HISTORY_QUESTION_CHARS = 500;
const MAX_HISTORY_ANSWER_CHARS = 1_000;

/** One earlier question and answer, as the browser sends them back. */
export interface HistoryTurn {
  question: string;
  answer: string;
}

export interface AskInput {
  projectId: string;
  environment: string;
  reader: ReadingAccess;
  question: string;
  /** The page the reader is looking at; searched first. */
  route?: string;
  /**
   * The last exchange or two from the browser, exactly as sent. It is not trusted:
   * `boundedHistory` checks it before use, and it never widens what the reader may read.
   */
  history?: unknown;
  /** Who to charge the rate limit to. */
  address: string;
  signal?: AbortSignal;
}

export interface AskDependencies {
  platform: Platform;
  view: Reading;
  settings: AssistantSettingsStore;
  /** Counts one use of a named allowance. */
  hit(key: string, max: number, windowMs: number): Promise<boolean>;
  /**
   * Builds the model connection. The default talks to the provider over HTTP; a test
   * supplies a scripted one, and a self-hoster could supply their own transport.
   */
  provider?(config: AssistantSettings, apiKey: string | null): ModelPort;
  /** The to-do list of unanswered questions. Built from the database when left out. */
  questions?: Questions;
}

/** The text under one heading, so a citation points at a section rather than a whole page. */
export function sectionText(markdown: string, heading: string): string {
  if (!heading) return markdown;
  const lines = markdown.split('\n');
  const wanted = heading.trim().toLowerCase();
  const start = lines.findIndex(
    (line) =>
      /^#{1,6}\s/.test(line) &&
      line
        .replace(/^#+\s*/, '')
        .trim()
        .toLowerCase() === wanted,
  );
  if (start === -1) return markdown;
  const level = lines[start]!.match(/^#+/)![0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const match = lines[i]!.match(/^(#{1,6})\s/);
    if (match && match[1]!.length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n').trim();
}

/** Cuts a long line so one match cannot fill the answer budget. */
function shorten(line: string): string {
  return line.length > MAX_GREP_LINE_CHARS ? `${line.slice(0, MAX_GREP_LINE_CHARS - 1)}…` : line;
}

/**
 * The grep_docs tool, over the same reader-scoped source the MCP server uses.
 *
 * The source is built from `published`, which already holds only the pages this reader
 * may open, so a private page cannot appear even when a pattern matches it. The output
 * is bounded twice - a fixed number of matching lines, and a fixed length for each -
 * so a broad pattern cannot spend the answer budget on one tool result. The version is
 * fixed to the one the reader is reading, so the tool cannot look somewhere the answer
 * would not come from.
 */
function grepTool(published: SiteView, origin: string, version: string): AgentTool {
  const source = createRetrieval(published, origin);
  return tool({
    name: 'grep_docs',
    description: `Find a regular expression in the text of ${source.name}. Returns the page route, the line number and the line, at most ${MAX_GREP_LINES} lines. Useful for exact names, flags and error messages.`,
    parameters: {
      pattern: z.string().min(1).describe('A regular expression, for example "API_KEY|token".'),
      ignoreCase: z.boolean().optional().describe('Ignore letter case. Default true.'),
    },
    async run({ pattern, ignoreCase }) {
      let matches: Awaited<ReturnType<typeof source.grep>>;
      try {
        matches = await source.grep(pattern, {
          version,
          limit: MAX_GREP_LINES,
          ignoreCase: ignoreCase ?? true,
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { text: `"${pattern}" is not a valid pattern: ${reason}`, isError: true };
      }
      if (!matches.length) return `No page contains "${pattern}".`;
      return [
        `${matches.length} matching line${matches.length === 1 ? '' : 's'} for "${pattern}" (at most ${MAX_GREP_LINES} are shown):`,
        ...matches.map((match) => `${match.route}:${match.line}: ${shorten(match.text.trim())}`),
      ].join('\n');
    },
  });
}

/** Turns search results into the numbered pages the model is given. */
async function gather(
  published: SiteView,
  origin: string,
  hits: Hit[],
): Promise<{ sources: SourceDoc[]; suggested: AssistantSource[] }> {
  const base = published.manifest.basePath.replace(/\/$/, '');
  const site = origin.replace(/\/$/, '');
  const seen = new Set<string>();
  const sources: SourceDoc[] = [];
  let total = 0;

  for (const hit of hits) {
    if (sources.length >= MAX_SOURCES || total >= MAX_TOTAL_CHARS) break;
    const key = `${hit.route}#${hit.anchor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const page = published.page(hit.route);
    if (!page) continue;
    const markdown = await published.markdown(page);
    const text = sectionText(markdown, hit.heading).slice(0, MAX_SOURCE_CHARS).trim();
    if (!text) continue;
    total += text.length;
    sources.push({
      number: sources.length + 1,
      route: hit.route,
      title: hit.title,
      heading: hit.heading,
      url: `${site}${base}${hit.route}${hit.anchor ? `#${hit.anchor}` : ''}`,
      text,
    });
  }

  const suggested = hits.slice(0, 3).map((hit) => ({
    number: 0,
    title: hit.title,
    heading: hit.heading,
    url: `${site}${base}${hit.route}${hit.anchor ? `#${hit.anchor}` : ''}`,
  }));
  return { sources, suggested };
}

/** Removes the things a stored question must never keep. */
export function redact(text: string): string {
  return text
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    .replace(/\b(sk|pk|rk|ghp|gho|ghs|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}/g, '[key]')
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, '[token]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[token]');
}

/** Cuts text to a length, marking that it was cut. */
function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * The earlier exchange, made small and safe.
 *
 * The browser is not trusted, so the list is checked here whatever it sends: an entry
 * that is not a question and an answer is dropped, only the newest turns are kept, and
 * each text is cut to a fixed length. A malformed history is quietly dropped rather
 * than refusing the reader's question, which may still be a good one on its own.
 *
 * The result is used for this request and then forgotten. It is never written down, so
 * the redaction and retention rules for stored questions do not come into it - there is
 * nothing to store.
 */
export function boundedHistory(raw: unknown): HistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: HistoryTurn[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { question, answer } = entry as { question?: unknown; answer?: unknown };
    if (typeof question !== 'string' || typeof answer !== 'string') continue;
    const asked = question.trim();
    const said = answer.trim();
    if (!asked || !said) continue;
    turns.push({
      question: clip(asked, MAX_HISTORY_QUESTION_CHARS),
      answer: clip(said, MAX_HISTORY_ANSWER_CHARS),
    });
  }
  return turns.slice(-MAX_HISTORY_TURNS);
}

export function createAssistant(deps: AskDependencies) {
  const { platform, view, settings, hit } = deps;
  const questions = deps.questions ?? createQuestions(platform.database.db);
  const running = new Map<string, number>();

  /** Builds the provider for a project, or explains why it cannot. */
  async function providerFor(projectId: string): Promise<ModelPort | { problem: string }> {
    const config = await settings.get(projectId);
    if (!config) return { problem: 'The assistant is not set up for this documentation.' };
    if (!config.enabled) return { problem: 'The assistant is turned off for this documentation.' };
    const apiKey = await settings.key(projectId);
    // A local model server often needs no key at all, so only the hosted providers insist.
    if (!apiKey && config.provider !== 'openai-compatible') {
      return { problem: 'The assistant has no model key. An administrator needs to add one.' };
    }
    if (deps.provider) return deps.provider(config, apiKey);
    return createProvider({
      kind: config.provider,
      apiKey: apiKey ?? '',
      model: config.model,
      ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
    });
  }

  /** True when the monthly cap has been reached. */
  async function overCap(projectId: string): Promise<boolean> {
    const usage = await settings.usage(projectId);
    return usage.capMicros !== null && usage.costMicros >= usage.capMicros;
  }

  /**
   * Adds a question to the writers' to-do list. A failure here is logged, never thrown:
   * the reader's answer has already been sent, and a full to-do list is not their problem.
   */
  async function noteUnanswered(projectId: string, question: string, kind: UnansweredKind): Promise<void> {
    try {
      await questions.record(projectId, redact(question), kind);
    } catch (error) {
      platform.log.error({ err: error }, 'The assistant could not record an unanswered question');
    }
  }

  async function* ask(input: AskInput): AsyncGenerator<AssistantEvent> {
    const question = input.question.trim();
    if (!question) {
      yield { type: 'error', message: 'Type a question first.' };
      return;
    }
    if (question.length > MAX_QUESTION_CHARS) {
      yield { type: 'error', message: `Questions are limited to ${MAX_QUESTION_CHARS} characters.` };
      return;
    }
    // Whatever the browser sent, only a short, well-formed exchange goes on.
    const history = boundedHistory(input.history);

    const provider = await providerFor(input.projectId);
    if ('problem' in provider) {
      yield { type: 'error', message: provider.problem };
      return;
    }

    if (await overCap(input.projectId)) {
      yield {
        type: 'error',
        message: 'The assistant has reached its monthly spending limit. It will answer again next month.',
      };
      return;
    }

    const addressKey = `ask:${input.projectId}:${input.address}`;
    if (!(await hit(addressKey, PER_ADDRESS, 10 * 60 * 1000))) {
      yield { type: 'error', message: 'That is a lot of questions. Wait a few minutes and try again.' };
      return;
    }
    if (!(await hit(`ask-project:${input.projectId}`, PER_PROJECT, 10 * 60 * 1000))) {
      yield { type: 'error', message: 'The assistant is busy. Try again in a few minutes.' };
      return;
    }

    const active = running.get(input.projectId) ?? 0;
    if (active >= CONCURRENT) {
      yield { type: 'error', message: 'The assistant is answering other questions. Try again shortly.' };
      return;
    }
    running.set(input.projectId, active + 1);

    try {
      const published = await view(input.projectId, input.environment, input.reader);
      if (!published) {
        yield { type: 'error', message: 'Nothing has been published yet.' };
        return;
      }

      // Step 3: the page the reader is on first, then the version they are reading. A
      // reader on an older version gets an answer from that version, not the newest one.
      const current = input.route ? published.page(input.route) : undefined;
      const version = current?.version ?? published.manifest.defaultVersion;
      const here = input.route
        ? (await published.search(question, { version, limit: 2 })).hits.filter(
            (found) => found.route === input.route,
          )
        : [];
      const elsewhere = (await published.search(question, { version, limit: MAX_SOURCES })).hits;
      const hits = [...here, ...elsewhere.filter((found) => !here.includes(found))];

      const origin = new URL(platform.config.docsUrl).origin;
      const { sources, suggested } = await gather(published, origin, hits);

      const config = (await settings.get(input.projectId))!;
      let outcome: 'answered' | 'abstained' | 'failed' = 'failed';
      let inputTokens = 0;
      let outputTokens = 0;
      let answer = '';

      for await (const event of runAssistant(
        provider,
        { question, sources, suggested, ...(history.length ? { history } : {}) },
        {
          site: { name: published.manifest.name, origin },
          // The same source the MCP server reads from, so the access rules cannot drift.
          tools: [grepTool(published, origin, version)],
          ...(input.signal ? { signal: input.signal } : {}),
        },
      )) {
        if (event.type === 'sources') {
          yield {
            type: 'sources',
            sources: event.sources.map((source) => ({
              number: source.number,
              title: source.title,
              heading: source.heading,
              url: source.url,
            })),
          };
        } else if (event.type === 'text') {
          yield { type: 'text', text: event.text };
        } else if (event.type === 'abstain') {
          yield {
            type: 'abstain',
            message: event.message,
            suggested: event.suggested.map((page, index) => ({
              number: index + 1,
              title: page.title,
              heading: '',
              url: page.url,
            })),
          };
        } else {
          outcome = event.outcome;
          inputTokens = event.inputTokens;
          outputTokens = event.outputTokens;
          answer = event.answer ?? '';
          yield {
            type: 'done',
            outcome: event.outcome,
            provider: event.provider,
            model: event.model,
            inputTokens,
            outputTokens,
            ...(event.answer ? { answer: event.answer } : {}),
            ...(event.reason ? { reason: event.reason } : {}),
          };
        }
      }

      // Step 8: the cost is recorded whatever happened, because the tokens were spent.
      const costMicros = Math.round(
        (inputTokens * config.inputPriceMicros + outputTokens * config.outputPriceMicros) / 1_000_000,
      );
      await settings.record(input.projectId, {
        inputTokens,
        outputTokens,
        costMicros,
        outcome: outcome === 'failed' ? 'error' : outcome,
      });

      if (config.storeConversations && outcome !== 'failed') {
        const now = Date.now();
        await platform.database.db
          .insertInto('conversation')
          .values({
            id: newId(),
            project_id: input.projectId,
            question: redact(question),
            answer: redact(answer),
            citations: JSON.stringify(sources.map((source) => source.url)),
            created_at: now,
            // Kept for a month, then removed by the cleanup job.
            delete_after: now + 30 * 86_400_000,
          })
          .execute();
      }

      // A question the docs could not answer becomes a to-do for the writers. An answered
      // one is never written, and a refused request never reaches this point.
      const unanswered: UnansweredKind | null =
        outcome === 'answered'
          ? null
          : sources.length === 0
            ? 'no-pages'
            : outcome === 'failed'
              ? 'failed'
              : 'abstained';
      if (unanswered) await noteUnanswered(input.projectId, question, unanswered);
    } catch (error) {
      platform.log.error({ err: error }, 'The assistant could not answer a question');
      await noteUnanswered(input.projectId, question, 'failed');
      yield {
        type: 'error',
        message: 'The assistant could not answer just now. The documentation search still works.',
      };
    } finally {
      const left = (running.get(input.projectId) ?? 1) - 1;
      if (left <= 0) running.delete(input.projectId);
      else running.set(input.projectId, left);
    }
  }

  return { ask, providerFor, overCap };
}

export type Assistant = ReturnType<typeof createAssistant>;
