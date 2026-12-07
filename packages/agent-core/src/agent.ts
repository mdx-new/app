/**
 * The agent loop: a task in, a conversation with tools, an answer out.
 *
 * The shape is the one every tool-using agent has, and it is deliberately small:
 *
 *   1. ask the model what to do next, given the task and everything so far;
 *   2. if it asked for tools, run them and add their answers to the conversation;
 *   3. repeat until it answers without asking for anything, or a limit is reached.
 *
 * Three things make it safe to point at a real documentation folder. Every run has a
 * ceiling on steps, tokens and time, so a confused model cannot loop forever. A tool that
 * writes asks for approval first, so a person can refuse one edit without stopping the run.
 * And a tool that fails answers with a sentence rather than an exception, so the model can
 * correct itself instead of the whole run dying.
 */
import type { ModelEvent, ModelMessage, ModelPort, ToolCall } from './model.ts';
import type { AgentTool, ToolContext, Toolset } from './tools.ts';
import { toolset } from './tools.ts';

export interface AgentLimits {
  /** Model calls allowed for one task. Each call may run several tools. */
  maxSteps: number;
  /** Tokens for the whole run, input and output together. */
  maxTokens: number;
  /** Tokens for a single reply. */
  maxOutputTokens: number;
  /** Wall-clock ceiling for the whole run. */
  timeoutMs: number;
  temperature?: number;
}

export const DEFAULT_AGENT_LIMITS: AgentLimits = {
  maxSteps: 12,
  maxTokens: 80_000,
  maxOutputTokens: 2_000,
  timeoutMs: 180_000,
};

export type AgentOutcome = 'answered' | 'stopped' | 'failed';

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool'; call: ToolCall; status: 'start' | 'ok' | 'error' | 'refused'; result?: string }
  | {
      type: 'done';
      outcome: AgentOutcome;
      provider: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      steps: number;
      /** The last thing the model said, which is the answer when it finished on its own. */
      answer: string;
      /** Why the run stopped early, when it did. */
      reason?: string;
    };

export interface AgentInput {
  /** What the person asked for, in their words. */
  task: string;
  tools: AgentTool[] | Toolset;
}

export interface AgentOptions {
  /** Instructions that apply to the whole run: who the agent is, what it may do. */
  system: string;
  limits?: Partial<AgentLimits>;
  signal?: AbortSignal;
  /**
   * Asked before a tool that writes runs. Answer false to refuse it.
   *
   * The refusal is passed back to the model as a tool result, so it can explain itself or
   * try a smaller change rather than the run ending.
   */
  approve?: (call: ToolCall, tool: AgentTool) => Promise<boolean> | boolean;
}

/** Runs one task. The caller writes the events out as they arrive. */
export async function* runAgent(
  port: ModelPort,
  input: AgentInput,
  options: AgentOptions,
): AsyncGenerator<AgentEvent> {
  const limits = { ...DEFAULT_AGENT_LIMITS, ...options.limits };
  const set = Array.isArray(input.tools) ? toolset(input.tools) : input.tools;
  const deadline = Date.now() + limits.timeoutMs;
  const controller = new AbortController();
  const stop = () => controller.abort();
  options.signal?.addEventListener('abort', stop, { once: true });
  if (options.signal?.aborted) controller.abort();

  const context: ToolContext = { signal: controller.signal };
  const messages: ModelMessage[] = [{ role: 'user', content: input.task }];
  let inputTokens = 0;
  let outputTokens = 0;
  let steps = 0;
  let answer = '';
  let reason: string | undefined;

  const spent = () => inputTokens + outputTokens;
  const stopReason = (): string | undefined => {
    if (controller.signal.aborted) return 'cancelled';
    if (Date.now() > deadline) return 'time';
    if (spent() >= limits.maxTokens) return 'tokens';
    return undefined;
  };

  const finish = (outcome: AgentOutcome): AgentEvent => ({
    type: 'done',
    outcome,
    provider: port.provider,
    model: port.model,
    inputTokens,
    outputTokens,
    steps,
    answer,
    ...(reason ? { reason } : {}),
  });

  try {
    while (steps < limits.maxSteps) {
      const cut = stopReason();
      if (cut) {
        reason = cut;
        yield finish(cut === 'cancelled' ? 'failed' : 'stopped');
        return;
      }
      steps += 1;

      let text = '';
      const calls: ToolCall[] = [];
      for await (const event of port.stream({
        system: options.system,
        messages,
        maxOutputTokens: limits.maxOutputTokens,
        ...(limits.temperature === undefined ? {} : { temperature: limits.temperature }),
        ...(set.definitions.length ? { tools: set.definitions } : {}),
        signal: controller.signal,
      })) {
        const event_ = event as ModelEvent;
        if (event_.type === 'text') {
          text += event_.text;
          yield { type: 'text', text: event_.text };
        } else if (event_.type === 'tool_call') {
          calls.push(event_.call);
        } else if (event_.type === 'usage') {
          inputTokens += event_.inputTokens;
          outputTokens += event_.outputTokens;
        }
        const stopped = stopReason();
        if (stopped) {
          reason = stopped;
          controller.abort();
          break;
        }
      }

      if (reason === 'cancelled') {
        yield finish('failed');
        return;
      }
      if (reason) {
        // The reply was cut short, so it is not an answer and no tool call in it is trusted.
        yield finish('stopped');
        return;
      }

      answer = text || answer;
      if (calls.length === 0) {
        yield finish('answered');
        return;
      }

      messages.push({ role: 'assistant', content: text, toolCalls: calls });

      for (const call of calls) {
        const found = set.find(call.name);
        if (!found) {
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            content: `There is no tool called ${call.name}. The tools are: ${set.tools
              .map((entry) => entry.name)
              .join(', ')}.`,
            isError: true,
          });
          yield { type: 'tool', call, status: 'error', result: 'no such tool' };
          continue;
        }

        if (found.writes && options.approve && !(await options.approve(call, found))) {
          messages.push({
            role: 'tool',
            toolCallId: call.id,
            content: 'A person declined this change. Nothing was written. Ask what to do instead.',
            isError: true,
          });
          yield { type: 'tool', call, status: 'refused' };
          continue;
        }

        yield { type: 'tool', call, status: 'start' };
        let result: { text: string; isError?: boolean };
        try {
          result = await found.run(call.arguments, context);
        } catch (error) {
          result = {
            text: `The tool failed: ${error instanceof Error ? error.message : 'unknown error'}`,
            isError: true,
          };
        }
        messages.push({
          role: 'tool',
          toolCallId: call.id,
          content: result.text,
          ...(result.isError ? { isError: true } : {}),
        });
        yield {
          type: 'tool',
          call,
          status: result.isError ? 'error' : 'ok',
          result: result.text.slice(0, 500),
        };
      }
    }

    reason = 'steps';
    yield finish('stopped');
  } catch (error) {
    reason = controller.signal.aborted ? 'cancelled' : error instanceof Error ? error.message : 'unknown';
    yield finish('failed');
  } finally {
    options.signal?.removeEventListener('abort', stop);
  }
}
