/**
 * The reader assistant: one question in, a stream of events out.
 *
 * Its shape is two model calls:
 *
 *   1. a short one that names which of the retrieved pages it will use;
 *   2. the answer itself, given only those pages.
 *
 * The first call is what makes abstention cheap and honest. If the model cannot name a
 * page, we stop before paying for an answer, and the reader gets the closest pages
 * instead of a confident invention. If it names a page we did not retrieve, the answer
 * is thrown away.
 *
 * When it is given tools, the first call may ask to run one and is then asked again with
 * the result. Each of those calls is a step, so a tool round is paid for out of the same
 * budget as any other call.
 *
 * Every run has a ceiling on calls, tokens and time. A question that would exceed one is
 * cut off rather than allowed to run up a bill.
 */

import type { ModelMessage, ModelPort, ToolCall } from './model.ts';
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
import type { AgentTool, ToolContext, Toolset } from './tools.ts';
import { toolset } from './tools.ts';

export interface AssistantLimits {
  /**
   * Model calls allowed for one question. Two is the design without tools; the spare
   * steps let a tool round happen without eating the answer's call. The ceiling is a guard.
   */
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
  maxSteps: 4,
  maxTokens: 12_000,
  maxOutputTokens: 700,
  timeoutMs: 30_000,
};

/** One earlier turn: the reader's question and the answer they were given. */
export interface HistoryTurn {
  question: string;
  answer: string;
}

export interface AssistantInput {
  question: string;
  /** Pages retrieved for this reader, already numbered. */
  sources: SourceDoc[];
  /** Pages to offer when we cannot answer. */
  suggested: { title: string; url: string }[];
  /**
   * The last turn or two, so a follow-up ("and for the v2 API?") is understood.
   * The caller bounds and checks it; it is context, never a page to cite.
   */
  history?: HistoryTurn[];
}

/**
 * The earlier exchange, written above the question it belongs to.
 *
 * It is labelled, and kept before the numbered pages, so the model reads it as what was
 * said before rather than as documentation it may quote. It cannot add a page: the pages
 * are retrieved for this reader first, and this text never touches that search.
 */
function withHistory(question: string, history: HistoryTurn[] | undefined): string {
  if (!history?.length) return question;
  const lines = ['Earlier in this conversation (context only, not a source to cite):'];
  for (const turn of history) lines.push(`Reader: ${turn.question}`, `Assistant: ${turn.answer}`);
  lines.push('', `Follow-up question: ${question}`);
  return lines.join('\n');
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
  /**
   * Tools the model may use while choosing pages. They are offered to the first call
   * only; the answer is written from the pages it named, with no tools.
   */
  tools?: AgentTool[] | Toolset;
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
  // A follow-up is asked with the earlier exchange in front of it, in both calls.
  const question = withHistory(input.question, input.history);
  const set = options.tools
    ? Array.isArray(options.tools)
      ? toolset(options.tools)
      : options.tools
    : undefined;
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

    // Step 5a: which pages will you use? With tools, the model may look something up
    // first; every call, tool round or not, is one step of the same budget.
    const context: ToolContext = { signal: controller.signal };
    const messages: ModelMessage[] = [{ role: 'user', content: planPrompt(question, input.sources) }];
    let plan = '';
    for (;;) {
      // A tool round may have used up the budget, so check it before every call.
      const cut = stopReason() ?? (steps >= limits.maxSteps ? 'steps' : undefined);
      if (cut) {
        reason = cut;
        if (cut === 'cancelled') {
          yield finish('failed');
          return;
        }
        yield abstain();
        yield finish('abstained');
        return;
      }
      steps += 1;

      let reply = '';
      const calls: ToolCall[] = [];
      for await (const event of port.stream({
        system: systemPrompt(site),
        messages,
        // A tool call is longer than a list of numbers, so it gets a little more room.
        maxOutputTokens: set ? 128 : 64,
        temperature: 0,
        ...(set?.definitions.length ? { tools: set.definitions } : {}),
        signal: controller.signal,
      })) {
        if (event.type === 'text') reply += event.text;
        else if (event.type === 'tool_call') calls.push(event.call);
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
        // Running out of budget is a refusal to spend, not a broken provider, so the
        // reader gets the same honest "I could not answer" as any other abstention.
        if (stopped === 'cancelled') {
          yield finish('failed');
          return;
        }
        yield abstain();
        yield finish('abstained');
        return;
      }

      if (!calls.length) {
        plan = reply;
        break;
      }

      // A tool round: what the model asked for and what came back are added to the
      // conversation, then it is asked again to name its pages.
      messages.push({ role: 'assistant', content: reply, toolCalls: calls });
      for (const call of calls) {
        const found = set?.find(call.name);
        let result: { text: string; isError?: boolean };
        if (!found) {
          result = { text: `There is no tool called ${call.name}.`, isError: true };
        } else {
          try {
            result = await found.run(call.arguments, context);
          } catch (error) {
            result = {
              text: `The tool failed: ${error instanceof Error ? error.message : 'unknown error'}`,
              isError: true,
            };
          }
        }
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          content: result.text,
          ...(result.isError ? { isError: true } : {}),
        });
      }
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
      messages: [{ role: 'user', content: answerPrompt(question, chosen) }],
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
