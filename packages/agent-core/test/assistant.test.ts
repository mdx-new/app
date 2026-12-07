import { describe, expect, it } from 'vitest';
import { type AssistantEvent, runAssistant } from '../src/assistant.ts';
import type { SourceDoc } from '../src/prompt.ts';
import { scriptedProvider } from '../src/providers.ts';

const site = { name: 'Kestrel', origin: 'https://docs.kestrel.dev' };

const sources: SourceDoc[] = [
  {
    number: 1,
    route: '/guides/deploy',
    title: 'Deploying',
    heading: 'Rolling back',
    url: 'https://docs.kestrel.dev/guides/deploy#rolling-back',
    text: 'Run kestrel rollback to return to the previous release.',
  },
  {
    number: 2,
    route: '/reference/cli',
    title: 'Command line',
    heading: '',
    url: 'https://docs.kestrel.dev/reference/cli',
    text: 'kestrel rollback --to <release>',
  },
];

const suggested = [{ title: 'Deploying', url: 'https://docs.kestrel.dev/guides/deploy' }];

async function collect(events: AsyncIterable<AssistantEvent>): Promise<AssistantEvent[]> {
  const all: AssistantEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}

const text = (events: AssistantEvent[]) =>
  events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');

const done = (events: AssistantEvent[]) => {
  const last = events.at(-1);
  if (last?.type !== 'done') throw new Error('the run did not finish');
  return last;
};

describe('runAssistant', () => {
  it('answers from the pages the model chose', async () => {
    const port = scriptedProvider(['1', 'Run `kestrel rollback` to go back one release [1].']);
    const events = await collect(
      runAssistant(port, { question: 'how do I roll back?', sources, suggested }, { site }),
    );

    expect(events[0]).toEqual({ type: 'sources', sources: [sources[0]] });
    expect(text(events)).toContain('kestrel rollback');
    expect(done(events)).toMatchObject({ outcome: 'answered', provider: 'Scripted' });
    expect(done(events).answer).toContain('[1]');
  });

  it('makes exactly two model calls', async () => {
    const port = scriptedProvider(['1', 'Answer [1].']);
    await collect(runAssistant(port, { question: 'q', sources, suggested }, { site }));
    expect(port.calls).toHaveLength(2);
    expect(port.calls[0]!.maxOutputTokens).toBe(64);
    expect(port.calls[1]!.maxOutputTokens).toBe(700);
  });

  it('abstains without a model call when nothing was retrieved', async () => {
    const port = scriptedProvider(['1', 'Answer [1].']);
    const events = await collect(runAssistant(port, { question: 'q', sources: [], suggested }, { site }));

    expect(port.calls).toHaveLength(0);
    expect(events[0]).toMatchObject({ type: 'abstain' });
    expect(done(events).outcome).toBe('abstained');
  });

  it('abstains when the model cannot name a page', async () => {
    const port = scriptedProvider(['NONE', 'Answer [1].']);
    const events = await collect(runAssistant(port, { question: 'q', sources, suggested }, { site }));

    expect(port.calls).toHaveLength(1);
    expect(events.some((event) => event.type === 'text')).toBe(false);
    expect(done(events).outcome).toBe('abstained');
  });

  it('throws away an answer that cites a page it was not given', async () => {
    const port = scriptedProvider(['1', 'The answer is in [7].']);
    const events = await collect(runAssistant(port, { question: 'q', sources, suggested }, { site }));

    expect(events.at(-2)).toMatchObject({ type: 'abstain' });
    expect(done(events)).toMatchObject({ outcome: 'abstained', reason: 'citation' });
  });

  it('replaces the streamed text with the cleaned answer', async () => {
    const port = scriptedProvider(['1', 'See ![x](https://tracker.example/p.gif) [1].']);
    const events = await collect(runAssistant(port, { question: 'q', sources, suggested }, { site }));

    expect(text(events)).toContain('tracker.example');
    expect(done(events).answer).toBe('See  [1].');
  });

  it('stops when the token budget is spent', async () => {
    const port = scriptedProvider(['1', 'A very long answer [1].']);
    const events = await collect(
      runAssistant(port, { question: 'q', sources, suggested }, { site, limits: { maxTokens: 1 } }),
    );

    expect(done(events).outcome).toBe('abstained');
    expect(done(events).reason).toBe('tokens');
  });

  it('reports a provider failure instead of throwing', async () => {
    const port = {
      provider: 'Broken',
      model: 'broken-1',
      // biome-ignore lint/correctness/useYield: the failure happens before any event.
      async *stream(): AsyncGenerator<never> {
        throw new Error('the key was refused');
      },
    };
    const events = await collect(runAssistant(port, { question: 'q', sources, suggested }, { site }));

    expect(done(events)).toMatchObject({ outcome: 'failed', reason: 'the key was refused' });
  });

  it('stops when the reader cancels', async () => {
    const controller = new AbortController();
    const port = scriptedProvider(['1', 'Answer [1].']);
    controller.abort();
    const events = await collect(
      runAssistant(port, { question: 'q', sources, suggested }, { site, signal: controller.signal }),
    );

    expect(done(events).outcome).toBe('failed');
    expect(done(events).reason).toBe('cancelled');
  });
});
