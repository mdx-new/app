/**
 * The agent loop and the tools it runs.
 *
 * The model is faked with a script of events, so each test says exactly what the model
 * asked for and then checks what the loop did about it. The provider tests at the end use a
 * fake `fetch` to check that each company's streaming format is read correctly, because
 * that is the part most likely to drift.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { type AgentEvent, runAgent } from '../src/agent.ts';
import type { ModelEvent, ModelPort, ModelRequest } from '../src/model.ts';
import { anthropicProvider, googleProvider, openaiProvider } from '../src/providers.ts';
import { type AgentTool, tool } from '../src/tools.ts';

/** A model that answers each call with the next script in the list. */
function scripted(scripts: ModelEvent[][]): ModelPort & { calls: ModelRequest[] } {
  const calls: ModelRequest[] = [];
  let index = 0;
  return {
    provider: 'Scripted',
    model: 'scripted-1',
    calls,
    async *stream(request: ModelRequest): AsyncGenerator<ModelEvent> {
      calls.push(request);
      const script = scripts[Math.min(index++, scripts.length - 1)] ?? [];
      for (const event of script) yield event;
    },
  };
}

const say = (text: string): ModelEvent[] => [
  { type: 'text', text },
  { type: 'done', stopReason: 'end_turn' },
  { type: 'usage', inputTokens: 10, outputTokens: 5 },
];

const call = (id: string, name: string, args: unknown): ModelEvent[] => [
  { type: 'tool_call', call: { id, name, arguments: args } },
  { type: 'done', stopReason: 'tool_use' },
  { type: 'usage', inputTokens: 10, outputTokens: 5 },
];

async function collect(events: AsyncIterable<AgentEvent>): Promise<AgentEvent[]> {
  const all: AgentEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}

const done = (events: AgentEvent[]) => {
  const last = events.at(-1);
  if (last?.type !== 'done') throw new Error('the run did not finish');
  return last;
};

const text = (events: AgentEvent[]) =>
  events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');

const toolEvents = (events: AgentEvent[]) =>
  events.flatMap((event) => (event.type === 'tool' ? [event] : []));

const readTool = (seen: unknown[] = []): AgentTool =>
  tool({
    name: 'read_page',
    description: 'Read one page.',
    parameters: { route: z.string().describe('The page address.') },
    run: ({ route }) => {
      seen.push(route);
      return `# ${route}\n\nSome text.`;
    },
  });

describe('tool', () => {
  it('turns the arguments into JSON Schema for the model', () => {
    const entry = readTool();
    expect(entry.parameters).toMatchObject({
      type: 'object',
      properties: { route: { type: 'string', description: 'The page address.' } },
      required: ['route'],
    });
    expect(entry.parameters.$schema).toBeUndefined();
    expect(entry.writes).toBe(false);
  });

  it('answers with a sentence when the arguments are wrong', async () => {
    const result = await readTool().run({ route: 42 }, {});
    expect(result.isError).toBe(true);
    expect(result.text).toContain('route');
  });

  it('marks a tool that writes', () => {
    const entry = tool({
      name: 'write_page',
      description: 'Write one page.',
      parameters: { route: z.string() },
      writes: true,
      run: () => 'done',
    });
    expect(entry.writes).toBe(true);
  });
});

describe('runAgent', () => {
  it('answers without tools when the model does not ask for any', async () => {
    const port = scripted([say('Nothing to change.')]);
    const events = await collect(
      runAgent(port, { task: 'check the docs', tools: [readTool()] }, { system: 'You help.' }),
    );
    expect(text(events)).toBe('Nothing to change.');
    expect(done(events)).toMatchObject({ outcome: 'answered', steps: 1, answer: 'Nothing to change.' });
    expect(port.calls[0]?.tools?.map((entry) => entry.name)).toEqual(['read_page']);
  });

  it('runs a tool and lets the model answer with what it found', async () => {
    const seen: unknown[] = [];
    const port = scripted([call('c1', 'read_page', { route: '/guide' }), say('The guide says so.')]);
    const events = await collect(
      runAgent(port, { task: 'read the guide', tools: [readTool(seen)] }, { system: 'You help.' }),
    );

    expect(seen).toEqual(['/guide']);
    expect(toolEvents(events).map((event) => event.status)).toEqual(['start', 'ok']);
    expect(done(events)).toMatchObject({ outcome: 'answered', steps: 2, answer: 'The guide says so.' });

    // The second call carries the tool result, so the model can use it.
    const second = port.calls[1]?.messages ?? [];
    expect(second.at(-1)).toMatchObject({ role: 'tool', toolCallId: 'c1' });
    expect(second.at(-1)?.content).toContain('# /guide');
  });

  it('tells the model when a tool does not exist', async () => {
    const port = scripted([call('c1', 'delete_everything', {}), say('Sorry.')]);
    const events = await collect(
      runAgent(port, { task: 'go', tools: [readTool()] }, { system: 'You help.' }),
    );
    expect(toolEvents(events)[0]?.status).toBe('error');
    const result = port.calls[1]?.messages.at(-1);
    expect(result?.content).toContain('There is no tool called delete_everything');
    expect(result?.isError).toBe(true);
  });

  it('passes a tool failure back so the model can try again', async () => {
    const broken = tool({
      name: 'read_page',
      description: 'Read one page.',
      parameters: { route: z.string() },
      run: () => {
        throw new Error('the page is missing');
      },
    });
    const port = scripted([call('c1', 'read_page', { route: '/gone' }), say('It is missing.')]);
    const events = await collect(runAgent(port, { task: 'go', tools: [broken] }, { system: 'You help.' }));
    expect(toolEvents(events).map((event) => event.status)).toEqual(['start', 'error']);
    expect(port.calls[1]?.messages.at(-1)?.content).toContain('the page is missing');
    expect(done(events).outcome).toBe('answered');
  });

  it('asks before a tool that writes, and passes a refusal back', async () => {
    const written: string[] = [];
    const write = tool({
      name: 'write_page',
      description: 'Write one page.',
      parameters: { route: z.string() },
      writes: true,
      run: ({ route }) => {
        written.push(route);
        return 'written';
      },
    });
    const port = scripted([call('c1', 'write_page', { route: '/guide' }), say('I did not write it.')]);
    const asked: string[] = [];
    const events = await collect(
      runAgent(
        port,
        { task: 'write', tools: [write] },
        {
          system: 'You help.',
          approve: (entry) => {
            asked.push(entry.name);
            return false;
          },
        },
      ),
    );

    expect(asked).toEqual(['write_page']);
    expect(written).toEqual([]);
    expect(toolEvents(events)[0]?.status).toBe('refused');
    expect(port.calls[1]?.messages.at(-1)?.content).toContain('A person declined this change');
  });

  it('runs a write when it is approved', async () => {
    const written: string[] = [];
    const write = tool({
      name: 'write_page',
      description: 'Write one page.',
      parameters: { route: z.string() },
      writes: true,
      run: ({ route }) => {
        written.push(route);
        return 'written';
      },
    });
    const port = scripted([call('c1', 'write_page', { route: '/guide' }), say('Done.')]);
    await collect(
      runAgent(port, { task: 'write', tools: [write] }, { system: 'You help.', approve: () => true }),
    );
    expect(written).toEqual(['/guide']);
  });

  it('does not ask about a tool that only reads', async () => {
    const port = scripted([call('c1', 'read_page', { route: '/guide' }), say('Done.')]);
    let asked = 0;
    await collect(
      runAgent(
        port,
        { task: 'read', tools: [readTool()] },
        {
          system: 'You help.',
          approve: () => {
            asked += 1;
            return false;
          },
        },
      ),
    );
    expect(asked).toBe(0);
  });

  it('stops when it runs out of steps', async () => {
    const port = scripted([call('c1', 'read_page', { route: '/guide' })]);
    const events = await collect(
      runAgent(port, { task: 'loop', tools: [readTool()] }, { system: 'You help.', limits: { maxSteps: 3 } }),
    );
    expect(done(events)).toMatchObject({ outcome: 'stopped', reason: 'steps', steps: 3 });
  });

  it('stops when it runs out of tokens', async () => {
    const port = scripted([call('c1', 'read_page', { route: '/guide' })]);
    const events = await collect(
      runAgent(
        port,
        { task: 'loop', tools: [readTool()] },
        { system: 'You help.', limits: { maxTokens: 20 } },
      ),
    );
    expect(done(events)).toMatchObject({ outcome: 'stopped', reason: 'tokens' });
  });

  it('stops when the caller cancels', async () => {
    const controller = new AbortController();
    const port = scripted([call('c1', 'read_page', { route: '/guide' }), say('Done.')]);
    const events = await collect(
      runAgent(port, { task: 'go', tools: [readTool()] }, { system: 'You help.', signal: controller.signal }),
    );
    expect(done(events).outcome).toBe('answered');
    controller.abort();
    const cancelled = await collect(
      runAgent(port, { task: 'go', tools: [readTool()] }, { system: 'You help.', signal: controller.signal }),
    );
    expect(done(cancelled)).toMatchObject({ outcome: 'failed', reason: 'cancelled' });
  });

  it('reports a provider failure as a failed run', async () => {
    const port: ModelPort = {
      provider: 'Broken',
      model: 'broken-1',
      // biome-ignore lint/correctness/useYield: the failure is the point of this fake.
      async *stream() {
        throw new Error('the provider is down');
      },
    };
    const events = await collect(runAgent(port, { task: 'go', tools: [] }, { system: 'You help.' }));
    expect(done(events)).toMatchObject({ outcome: 'failed', reason: 'the provider is down' });
  });
});

describe('providers read tool calls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const sse = (events: unknown[]) =>
    new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });

  it('reads an Anthropic tool_use block', async () => {
    let sent: Record<string, unknown> = {};
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return sse([
        { type: 'message_start', message: { usage: { input_tokens: 12 } } },
        {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'tool_use', id: 'tu1', name: 'read_page' },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: '{"route":' },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: '"/guide"}' },
        },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 7 } },
      ]);
    });

    const events: ModelEvent[] = [];
    for await (const event of anthropicProvider({ apiKey: 'k', model: 'm' }).stream({
      system: 's',
      messages: [{ role: 'user', content: 'go' }],
      maxOutputTokens: 100,
      tools: [{ name: 'read_page', description: 'Read.', parameters: { type: 'object' } }],
    })) {
      events.push(event);
    }

    const callEvent = events.find((event) => event.type === 'tool_call');
    expect(callEvent).toMatchObject({
      type: 'tool_call',
      call: { id: 'tu1', name: 'read_page', arguments: { route: '/guide' } },
    });
    expect(sent.tools).toEqual([
      { name: 'read_page', description: 'Read.', input_schema: { type: 'object' } },
    ]);
  });

  it('sends an Anthropic tool result as a user turn', async () => {
    let sent: { messages?: unknown[] } = {};
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return sse([{ type: 'message_delta', delta: { stop_reason: 'end_turn' } }]);
    });
    for await (const _ of anthropicProvider({ apiKey: 'k', model: 'm' }).stream({
      system: 's',
      messages: [
        { role: 'user', content: 'go' },
        { role: 'assistant', content: '', toolCalls: [{ id: 'tu1', name: 'read_page', arguments: {} }] },
        { role: 'tool', toolCallId: 'tu1', content: 'the page' },
      ],
      maxOutputTokens: 100,
    })) {
      // The request is what matters here.
    }
    expect(sent.messages).toEqual([
      { role: 'user', content: 'go' },
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: 'tu1', name: 'read_page', input: {} }],
      },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'the page' }] },
    ]);
  });

  it('reads an OpenAI tool call split across fragments', async () => {
    let sent: { tools?: unknown[] } = {};
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return sse([
        {
          choices: [
            {
              delta: {
                tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_page', arguments: '{"rou' } }],
              },
            },
          ],
        },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'te":"/guide"}' } }] } }] },
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      ]);
    });

    const events: ModelEvent[] = [];
    for await (const event of openaiProvider({ apiKey: 'k', model: 'm' }).stream({
      system: 's',
      messages: [{ role: 'user', content: 'go' }],
      maxOutputTokens: 100,
      tools: [{ name: 'read_page', description: 'Read.', parameters: { type: 'object' } }],
    })) {
      events.push(event);
    }

    expect(events.find((event) => event.type === 'tool_call')).toMatchObject({
      call: { id: 'call_1', name: 'read_page', arguments: { route: '/guide' } },
    });
    expect(sent.tools).toEqual([
      {
        type: 'function',
        function: { name: 'read_page', description: 'Read.', parameters: { type: 'object' } },
      },
    ]);
  });

  it('reads a Google function call', async () => {
    let sent: { tools?: unknown[] } = {};
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return sse([
        {
          candidates: [
            { content: { parts: [{ functionCall: { name: 'read_page', args: { route: '/guide' } } }] } },
          ],
        },
      ]);
    });

    const events: ModelEvent[] = [];
    for await (const event of googleProvider({ apiKey: 'k', model: 'm' }).stream({
      system: 's',
      messages: [{ role: 'user', content: 'go' }],
      maxOutputTokens: 100,
      tools: [{ name: 'read_page', description: 'Read.', parameters: { type: 'object' } }],
    })) {
      events.push(event);
    }

    expect(events.find((event) => event.type === 'tool_call')).toMatchObject({
      call: { name: 'read_page', arguments: { route: '/guide' } },
    });
    expect(sent.tools).toEqual([
      {
        functionDeclarations: [{ name: 'read_page', description: 'Read.', parameters: { type: 'object' } }],
      },
    ]);
  });
});
