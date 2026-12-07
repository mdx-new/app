/**
 * The reader assistant: one question in, a stream of events out.
 *
 * It makes two model calls, never more:
 *
 *   1. a short one that names which of the retrieved pages it will use;
 *   2. the answer itself, given only those pages.
 *
 * The first call is what makes abstention cheap and honest. If the model cannot name a
 * page, we stop before paying for an answer, and the reader gets the closest pages
 * instead of a confident invention. If it names a page we did not retrieve, the answer
 * is thrown away.
 *
 * Every run has a ceiling on calls, tokens and time. A question that would exceed one is
 * cut off rather than allowed to run up a bill.
 */

import type { ModelPort } from './model.ts';
import {
  abstainMessage,
  answerPrompt,
  checkCitations,
  chooseSources,
  planPrompt,
  type SiteIdentity,
  type SourceDoc,
  sanitizeAnswer,
  systemPrompt,
} from './prompt.ts';

export interface AssistantLimits {
  /** Model calls allowed for one question. Two is the design; the ceiling is a guard. */
  maxSteps: number;
  /** Tokens for the whole run, input and output together. */
  maxTokens: number;
  /** Tokens for a single answer. */
  maxOutputTokens: number;
  /** Wall-clock ceiling for the whole run. */
  timeoutMs: number;
  temperature?: number;
}

export const DEFAULT_LIMITS: AssistantLimits = {
  maxSteps: 2,
  maxTokens: 12_000,
  maxOutputTokens: 700,
  timeoutMs: 30_000,
};

export interface AssistantInput {
  question: string;
  /** Pages retrieved for this reader, already numbered. */
  sources: SourceDoc[];
  /** Pages to offer when we cannot answer. */
  suggested: { title: string; url: string }[];
}

export type AssistantOutcome = 'answered' | 'abstained' | 'failed';

export type AssistantEvent =
  | { type: 'sources'; sources: SourceDoc[] }
  | { type: 'text'; text: string }
  | { type: 'abstain'; message: string; suggested: { title: string; url: string }[] }
  | {
      type: 'done';
      outcome: AssistantOutcome;
      provider: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      /**
       * The finished answer, cleaned of remote images and unknown links. The caller
       * replaces the streamed text with this, so what the reader keeps is the checked
       * version rather than the raw stream.
       */
      answer?: string;
      /** Why the run stopped early, when it did. */
      reason?: string;
    };

export interface AssistantOptions {
  site: SiteIdentity;
  limits?: Partial<AssistantLimits>;
  /** Cancels the run when the reader closes the panel or the request is aborted. */
  signal?: AbortSignal;
}

/** Runs one question. The caller writes the events out as they arrive. */
export async function* runAssistant(
  port: ModelPort,
  input: AssistantInput,
  options: AssistantOptions,
): AsyncGenerator<AssistantEvent> {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const site = options.site;
  const deadline = Date.now() + limits.timeoutMs;
  const controller = new AbortController();
  const stop = () => controller.abort();
  options.signal?.addEventListener('abort', stop, { once: true });
  // A signal that was already aborted never fires the listener, so check it once here.
  if (options.signal?.aborted) controller.abort();

  let inputTokens = 0;
  let outputTokens = 0;
  let steps = 0;
  let reason: string | undefined;

  const spent = () => inputTokens + outputTokens;
  const outOfTime = () => Date.now() > deadline;
  const outOfTokens = () => spent() >= limits.maxTokens;

  /** Why the run must stop now, if it must. */
  const stopReason = (): string | undefined => {
    if (controller.signal.aborted) return 'cancelled';
    if (outOfTime()) return 'time';
    if (outOfTokens()) return 'tokens';
    return undefined;
  };

  const finish = (outcome: AssistantOutcome, answer?: string): AssistantEvent => ({
    type: 'done',
    outcome,
    provider: port.provider,
    model: port.model,
    inputTokens,
    outputTokens,
    ...(answer ? { answer } : {}),
    ...(reason ? { reason } : {}),
  });

  const abstain = (): AssistantEvent => ({
    type: 'abstain',
    message: abstainMessage(input.suggested),
    suggested: input.suggested,
  });

  try {
    // Step 4 of the design: no evidence means no model call and no cost.
    if (!input.sources.length) {
      yield abstain();
      yield finish('abstained');
      return;
    }

    // Step 5a: which pages will you use?
    steps += 1;
    let plan = '';
    for await (const event of port.stream({
      system: systemPrompt(site),
      messages: [{ role: 'user', content: planPrompt(input.question, input.sources) }],
      maxOutputTokens: 64,
      temperature: 0,
      signal: controller.signal,
    })) {
      if (event.type === 'text') plan += event.text;
      else if (event.type === 'usage') {
        inputTokens += event.inputTokens;
        outputTokens += event.outputTokens;
      }
      const stopped = stopReason();
      if (stopped) break;
    }

    const stopped = stopReason();
    if (stopped) {
      reason = stopped;
      // Running out of budget is a refusal to spend, not a broken provider, so the reader
      // gets the same honest "I could not answer" as any other abstention.
      if (stopped === 'cancelled') {
        yield finish('failed');
        return;
      }
      yield abstain();
      yield finish('abstained');
      return;
    }

    const chosen = chooseSources(plan, input.sources);
    if (!chosen.length) {
      yield abstain();
      yield finish('abstained');
      return;
    }

    // Step 5b: the answer, from those pages only.
    if (steps >= limits.maxSteps) {
      reason = 'steps';
      yield abstain();
      yield finish('abstained');
      return;
    }
    steps += 1;

    yield { type: 'sources', sources: chosen };

    let answer = '';
    for await (const event of port.stream({
      system: systemPrompt(site),
      messages: [{ role: 'user', content: answerPrompt(input.question, chosen) }],
      maxOutputTokens: limits.maxOutputTokens,
      ...(limits.temperature === undefined ? {} : { temperature: limits.temperature }),
      signal: controller.signal,
    })) {
      if (event.type === 'text') {
        answer += event.text;
        yield { type: 'text', text: event.text };
      } else if (event.type === 'usage') {
        inputTokens += event.inputTokens;
        outputTokens += event.outputTokens;
      }
      const cut = stopReason();
      if (cut) {
        reason = cut;
        controller.abort();
        break;
      }
    }

    if (reason === 'cancelled') {
      yield finish('failed');
      return;
    }
    if (reason) {
      // The stream was cut short, so the partial text is replaced by the abstention.
      yield abstain();
      yield finish('abstained');
      return;
    }

    // Step 6: an answer that cites a page we never retrieved is not shown.
    //
    // The text has already been streamed, so the caller replaces it with the abstention
    // when this event arrives. Buffering the whole answer instead would cost the reader
    // the first-token time that makes the panel feel alive.
    const check = checkCitations(answer, chosen);
    if (check.unknown.length) {
      reason = 'citation';
      yield abstain();
      yield finish('abstained');
      return;
    }

    const cleaned = sanitizeAnswer(answer, site, chosen);
    if (!cleaned) {
      reason = 'empty';
      yield abstain();
      yield finish('abstained');
      return;
    }

    yield finish('answered', cleaned);
  } catch (error) {
    const aborted = controller.signal.aborted || options.signal?.aborted;
    reason = aborted ? 'cancelled' : error instanceof Error ? error.message : 'unknown';
    yield finish('failed');
  } finally {
    options.signal?.removeEventListener('abort', stop);
  }
}
