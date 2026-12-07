/**
 * Talking to a model, without depending on any model company's library.
 *
 * One small interface, four adapters (Anthropic, OpenAI, Google, and any address that
 * speaks the OpenAI shape, which covers Ollama and vLLM). Everything is plain `fetch`, so
 * the server keeps a small dependency surface and a self-hoster can point it at a model
 * running on their own machine.
 *
 * A provider is always named explicitly. There is no "guess the provider from the model
 * name" path, because that guess is wrong exactly when it matters.
 */

export interface ModelMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  /** What the assistant asked to run, when it asked for anything. */
  toolCalls?: ToolCall[];
  /** For a tool result: which call it answers. */
  toolCallId?: string;
  /** True when the tool failed, so the model can try something else. */
  isError?: boolean;
}

/** One thing the model asked a tool to do. */
export interface ToolCall {
  /** The provider's id for this call, needed to send the result back. */
  id: string;
  name: string;
  /** The arguments, parsed when the model wrote valid JSON. */
  arguments: unknown;
  /** The arguments as written, kept so a malformed call can be reported. */
  raw?: string;
}

/** What a model is told a tool can do. `parameters` is JSON Schema. */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelRequest {
  /** Instructions that apply to the whole conversation. */
  system: string;
  messages: ModelMessage[];
  /** A hard ceiling on the answer, so one question cannot cost a fortune. */
  maxOutputTokens: number;
  temperature?: number;
  /** Tools the model may ask to run. Left out, it answers in prose only. */
  tools?: ToolDefinition[];
  signal?: AbortSignal;
}

export type ModelEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; call: ToolCall }
  | { type: 'usage'; inputTokens: number; outputTokens: number }
  | { type: 'done'; stopReason: string };

export interface ModelPort {
  /** Shown to the reader, so they know who receives their question. */
  readonly provider: string;
  readonly model: string;
  stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}

/** A provider that refused or failed, with a message a person can act on. */
export class ModelError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * A rough count of tokens, used only to keep a request inside a budget. Four characters
 * per token is close enough for English prose and deliberately pessimistic for code.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Reads a server-sent event stream and yields the payload of each `data:` line. */
export async function* sseData(response: Response): AsyncGenerator<string> {
  const body = response.body;
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        for (const line of event.split('\n')) {
          if (line.startsWith('data:')) yield line.slice(5).trim();
        }
        boundary = buffer.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** Turns a failed response into a sentence that says what to fix. */
export async function failure(response: Response, provider: string): Promise<ModelError> {
  let detail = '';
  try {
    const text = await response.text();
    const parsed = JSON.parse(text) as { error?: { message?: string } | string };
    detail = typeof parsed.error === 'string' ? parsed.error : (parsed.error?.message ?? text.slice(0, 300));
  } catch {
    detail = '';
  }
  const hint =
    response.status === 401 || response.status === 403
      ? ' The key was refused.'
      : response.status === 404
        ? ' The model name or address may be wrong.'
        : response.status === 429
          ? ' The provider is rate limiting; try again shortly.'
          : '';
  return new ModelError(`${provider} answered ${response.status}.${hint} ${detail}`.trim(), response.status);
}
