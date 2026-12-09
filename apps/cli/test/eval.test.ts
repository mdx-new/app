/**
 * `docs eval`: scoring how well a small documentation folder answers test questions.
 *
 * It uses the same search the assistant uses, so these tests need no server, no model
 * and no network.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Fixture, fixture } from '../../../packages/engine/test/fixture.ts';
import { evalCommand } from '../src/commands/eval.ts';

let site: Fixture;
const printed: string[] = [];

beforeAll(() => {
  site = fixture({
    'docs.config.json': { name: 'Kestrel', url: 'https://docs.kestrel.example' },
    'docs/index.md': '# Welcome\n\nKestrel sends webhooks.\n',
    'docs/guide/install.md': '# Install\n\nRun `npm install kestrel` to add the command.\n',
    'docs/guide/webhooks.md': '# Webhooks\n\n## Retries\n\nA failed webhook is retried three times.\n',
  });
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    printed.push(args.map(String).join(' '));
  });
});

afterAll(() => {
  site.dispose();
  vi.restoreAllMocks();
});

const lastPrint = () => printed.at(-1) ?? '';

/** Writes an eval file into the fixture and returns its full path. */
function evalFile(name: string, text: string): string {
  const file = path.join(site.root, name);
  writeFileSync(file, text);
  return file;
}

describe('docs eval', () => {
  it('scores an obvious question as a hit', async () => {
    const file = evalFile('one.yaml', '- question: npm install kestrel\n  pages:\n    - /guide/install\n');
    expect(await evalCommand({ root: site.root, file, json: false, min: 0.8 })).toBe(0);
    expect(lastPrint()).toContain('MRR 1.000');
    expect(lastPrint()).toContain('hits@1 100%');
  });

  it('misses a wrong expectation', async () => {
    const file = evalFile('wrong.yaml', '- question: npm install kestrel\n  pages: [/guide/webhooks]\n');
    expect(await evalCommand({ root: site.root, file, json: true, min: 0 })).toBe(0);
    const report = JSON.parse(lastPrint()) as {
      mrr: number;
      questions: { rank: number; first: string }[];
    };
    expect(report.questions[0]?.rank).toBe(0);
    expect(report.questions[0]?.first).toBe('/guide/install');
    expect(report.mrr).toBe(0);
  });

  it('honours --min, so a CI job can fail on a low score', async () => {
    const file = evalFile(
      'half.yaml',
      [
        '- question: npm install kestrel',
        '  pages: [/guide/install]',
        '- question: npm install kestrel',
        '  pages: [/guide/webhooks]',
        '',
      ].join('\n'),
    );
    // One question is first and one is missed, so MRR is 0.5.
    expect(await evalCommand({ root: site.root, file, json: false, min: 0.8 })).toBe(1);
    expect(lastPrint()).toContain('fail');
    expect(await evalCommand({ root: site.root, file, json: false, min: 0.4 })).toBe(0);
  });

  it('refuses a malformed file, naming the line and field', async () => {
    const notAList = evalFile('not-a-list.yaml', '- question: Where?\n  pages: /guide/install\n');
    await expect(evalCommand({ root: site.root, file: notAList, json: false, min: 0.8 })).rejects.toThrow(
      /not-a-list\.yaml:2: pages must be a list/,
    );

    const noQuestion = evalFile('no-question.yaml', '- pages:\n    - /guide/install\n');
    await expect(evalCommand({ root: site.root, file: noQuestion, json: false, min: 0.8 })).rejects.toThrow(
      /no-question\.yaml:1: question is missing/,
    );
  });
});
