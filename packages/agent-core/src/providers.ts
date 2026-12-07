/**
 * The four model providers, each a thin translation of one company's streaming format
 * into the events the rest of the code understands.
 *
 * They are written against the public HTTP APIs, so a self-hoster can point `baseUrl` at
 * a proxy, a gateway or a model running on their own machine.
 */
import {
  estimateTokens,
  failure,
  type ModelEvent,
  type ModelMessage,
  type ModelPort,
  type ModelRequest,
  sseData,
  type ToolCall,
} from './model.ts';

export interface ProviderOptions {
  apiKey: string;
  model: string;
  /** Overrides the provider's public address. */
  baseUrl?: string;
}

const trim = (url: string) => url.replace(/\/+$/, '');

/** Anthropic's Messages API. */
export function anthropicProvider(options: ProviderOptions): ModelPort {
  const base = trim(options.baseUrl ?? 'https://api.anthropic.com');
  return {
    provider: 'Anthropic',
    model: options.model,
    async *stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
      const response = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: options.model,
          max_tokens: request.maxOutputTokens,
          system: request.system,
          messages: anthropicMessages(request.messages),
          stream: true,
          ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          ...(request.tools?.length
            ? {
                tools: request.tools.map((tool) => ({
                  name: tool.name,
                  description: tool.description,
                  input_schema: tool.parameters,
                })),
              }
            : {}),
        }),
        signal: request.signal,
      });
      if (!response.ok) throw await failure(response, 'Anthropic');

      let inputTokens = 0;
      let outputTokens = 0;
      // A tool call arrives in pieces: its name at the start of a block, then its arguments
      // as a stream of JSON fragments. It is only complete when the block ends.
      let pending: { id: string; name: string; json: string } | null = null;
      for await (const data of sseData(response)) {
        if (!data || data === '[DONE]') continue;
        const event = JSON.parse(data) as {
          type: string;
          index?: number;
          content_block?: { type?: string; id?: string; name?: string };
          delta?: {
            type?: string;
            text?: string;
            stop_reason?: string;
            partial_json?: string;
          };
          message?: { usage?: { input_tokens?: number } };
          usage?: { output_tokens?: number };
        };
        if (event.type === 'message_start') inputTokens = event.message?.usage?.input_tokens ?? 0;
        else if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
          pending = {
            id: event.content_block.id ?? `call_${event.index ?? 0}`,
            name: event.content_block.name ?? '',
            json: '',
          };
        } else if (event.type === 'content_block_delta') {
          if (event.delta?.type === 'input_json_delta') {
            if (pending) pending.json += event.delta.partial_json ?? '';
          } else if (event.delta?.text) yield { type: 'text', text: event.delta.text };
        } else if (event.type === 'content_block_stop' && pending) {
          yield { type: 'tool_call', call: parseCall(pending.id, pending.name, pending.json) };
          pending = null;
        } else if (event.type === 'message_delta') {
          outputTokens = event.usage?.output_tokens ?? outputTokens;
          yield { type: 'done', stopReason: event.delta?.stop_reason ?? 'end_turn' };
        }
      }
      yield { type: 'usage', inputTokens, outputTokens };
    },
  };
}

/** OpenAI's chat completions, and every server that copies its shape. */
export function openaiProvider(options: ProviderOptions & { label?: string }): ModelPort {
  const base = trim(options.baseUrl ?? 'https://api.openai.com/v1');
  return {
    provider: options.label ?? 'OpenAI',
    model: options.model,
    async *stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
      const response = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          model: options.model,
          max_tokens: request.maxOutputTokens,
          messages: [{ role: 'system', content: request.system }, ...openaiMessages(request.messages)],
          stream: true,
          stream_options: { include_usage: true },
          ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          ...(request.tools?.length
            ? {
                tools: request.tools.map((tool) => ({
                  type: 'function',
                  function: {
                    name: tool.name,
                    description: tool.description,
                    parameters: tool.parameters,
                  },
                })),
              }
            : {}),
        }),
        signal: request.signal,
      });
      if (!response.ok) throw await failure(response, options.label ?? 'OpenAI');

      let inputTokens = 0;
      let outputTokens = 0;
      let stopReason = 'stop';
      // Tool calls are streamed by index, and the arguments arrive in fragments.
      const pending = new Map<number, { id: string; name: string; json: string }>();
      for await (const data of sseData(response)) {
        if (!data || data === '[DONE]') continue;
        const event = JSON.parse(data) as {
          choices?: {
            delta?: {
              content?: string;
              tool_calls?: {
                index?: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }[];
            };
            finish_reason?: string | null;
          }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
        };
        const choice = event.choices?.[0];
        if (choice?.delta?.content) yield { type: 'text', text: choice.delta.content };
        for (const part of choice?.delta?.tool_calls ?? []) {
          const index = part.index ?? 0;
          const current = pending.get(index) ?? { id: '', name: '', json: '' };
          pending.set(index, {
            id: part.id ?? current.id,
            name: part.function?.name ?? current.name,
            json: current.json + (part.function?.arguments ?? ''),
          });
        }
        if (choice?.finish_reason) stopReason = choice.finish_reason;
        if (event.usage) {
          inputTokens = event.usage.prompt_tokens ?? inputTokens;
          outputTokens = event.usage.completion_tokens ?? outputTokens;
        }
      }
      for (const [index, call] of [...pending.entries()].sort((a, b) => a[0] - b[0])) {
        yield { type: 'tool_call', call: parseCall(call.id || `call_${index}`, call.name, call.json) };
      }
      yield { type: 'done', stopReason };
      yield { type: 'usage', inputTokens, outputTokens };
    },
  };
}

/** Google's Gemini API. */
export function googleProvider(options: ProviderOptions): ModelPort {
  const base = trim(options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta');
  return {
    provider: 'Google',
    model: options.model,
    async *stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
      const url = `${base}/models/${encodeURIComponent(options.model)}:streamGenerateContent?alt=sse`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: googleContents(request.messages),
          generationConfig: {
            maxOutputTokens: request.maxOutputTokens,
            ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          },
          ...(request.tools?.length
            ? {
                tools: [
                  {
                    functionDeclarations: request.tools.map((tool) => ({
                      name: tool.name,
                      description: tool.description,
                      parameters: tool.parameters,
                    })),
                  },
                ],
              }
            : {}),
        }),
        signal: request.signal,
      });
      if (!response.ok) throw await failure(response, 'Google');

      let inputTokens = 0;
      let outputTokens = 0;
      let stopReason = 'stop';
      for await (const data of sseData(response)) {
        if (!data) continue;
        const event = JSON.parse(data) as {
          candidates?: {
            content?: {
              parts?: { text?: string; functionCall?: { name?: string; args?: unknown } }[];
            };
            finishReason?: string;
          }[];
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        };
        const candidate = event.candidates?.[0];
        let callIndex = 0;
        for (const part of candidate?.content?.parts ?? []) {
          if (part.text) yield { type: 'text', text: part.text };
          if (part.functionCall?.name) {
            // Google has no call id, so one is made from the name and its place in the answer.
            yield {
              type: 'tool_call',
              call: {
                id: `call_${part.functionCall.name}_${callIndex++}`,
                name: part.functionCall.name,
                arguments: part.functionCall.args ?? {},
              },
            };
          }
        }
        if (candidate?.finishReason) stopReason = candidate.finishReason;
        if (event.usageMetadata) {
          inputTokens = event.usageMetadata.promptTokenCount ?? inputTokens;
          outputTokens = event.usageMetadata.candidatesTokenCount ?? outputTokens;
        }
      }
      yield { type: 'done', stopReason };
      yield { type: 'usage', inputTokens, outputTokens };
    },
  };
}

/** Reads the arguments a model wrote, keeping the raw text when they are not JSON. */
function parseCall(id: string, name: string, json: string): ToolCall {
  if (!json.trim()) return { id, name, arguments: {} };
  try {
    return { id, name, arguments: JSON.parse(json) };
  } catch {
    return { id, name, arguments: {}, raw: json };
  }
}

/** Anthropic wants tool results as a user turn holding `tool_result` blocks. */
function anthropicMessages(messages: ModelMessage[]): unknown[] {
  const out: unknown[] = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      const block = {
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
        ...(message.isError ? { is_error: true } : {}),
      };
      // Consecutive results belong in one turn, which is what the API expects.
      const last = out.at(-1) as { role?: string; content?: unknown[] } | undefined;
      if (last?.role === 'user' && Array.isArray(last.content)) last.content.push(block);
      else out.push({ role: 'user', content: [block] });
      continue;
    }
    if (message.role === 'assistant' && message.toolCalls?.length) {
      out.push({
        role: 'assistant',
        content: [
          ...(message.content ? [{ type: 'text', text: message.content }] : []),
          ...message.toolCalls.map((call) => ({
            type: 'tool_use',
            id: call.id,
            name: call.name,
            input: call.arguments ?? {},
          })),
        ],
      });
      continue;
    }
    out.push({ role: message.role, content: message.content });
  }
  return out;
}

/** OpenAI wants tool results as their own `tool` turns. */
function openaiMessages(messages: ModelMessage[]): unknown[] {
  return messages.map((message) => {
    if (message.role === 'tool') {
      return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
    }
    if (message.role === 'assistant' && message.toolCalls?.length) {
      return {
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
        })),
      };
    }
    return { role: message.role, content: message.content };
  });
}

/** Google wants tool results as a user turn holding `functionResponse` parts. */
function googleContents(messages: ModelMessage[]): unknown[] {
  const out: unknown[] = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      const part = {
        functionResponse: {
          name: message.toolCallId?.replace(/^call_/, '').replace(/_\d+$/, '') ?? 'tool',
          response: { result: message.content },
        },
      };
      const last = out.at(-1) as { role?: string; parts?: unknown[] } | undefined;
      if (last?.role === 'user' && Array.isArray(last.parts)) last.parts.push(part);
      else out.push({ role: 'user', parts: [part] });
      continue;
    }
    if (message.role === 'assistant' && message.toolCalls?.length) {
      out.push({
        role: 'model',
        parts: [
          ...(message.content ? [{ text: message.content }] : []),
          ...message.toolCalls.map((call) => ({
            functionCall: { name: call.name, args: call.arguments ?? {} },
          })),
        ],
      });
      continue;
    }
    out.push({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    });
  }
  return out;
}

export type ProviderKind = 'anthropic' | 'openai' | 'google' | 'openai-compatible';

export interface ProviderConfig {
  kind: ProviderKind;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

/** Builds the provider a project chose. */
export function createProvider(config: ProviderConfig): ModelPort {
  switch (config.kind) {
    case 'anthropic':
      return anthropicProvider(config);
    case 'openai':
      return openaiProvider(config);
    case 'google':
      return googleProvider(config);
    case 'openai-compatible':
      return openaiProvider({ ...config, label: 'Your model server' });
  }
}

/** A provider that answers from a fixed script, for tests and for trying the interface. */
export function scriptedProvider(
  replies: string[],
  options: { provider?: string; model?: string } = {},
): ModelPort & { calls: ModelRequest[] } {
  const calls: ModelRequest[] = [];
  let index = 0;
  return {
    provider: options.provider ?? 'Scripted',
    model: options.model ?? 'scripted-1',
    calls,
    async *stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
      calls.push(request);
      const reply = replies[Math.min(index++, replies.length - 1)] ?? '';
      // Sent in two pieces, so a caller that streams is exercised properly.
      const half = Math.ceil(reply.length / 2);
      if (half) yield { type: 'text', text: reply.slice(0, half) };
      if (reply.length > half) yield { type: 'text', text: reply.slice(half) };
      yield { type: 'done', stopReason: 'end_turn' };
      yield {
        type: 'usage',
        inputTokens: estimateTokens(request.system + request.messages.map((m) => m.content).join('')),
        outputTokens: estimateTokens(reply),
      };
    },
  };
}
