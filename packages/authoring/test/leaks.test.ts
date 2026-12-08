/**
 * The leak guard: which copied lines count, which pages are restricted, and when a target
 * is more public than the page the text came from.
 *
 * The cases that must NOT flag matter as much as the ones that must: a guard that cries
 * wolf on ordinary prose would be confirmed without reading, which is worse than none.
 */
import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '../src/index.ts';
import { addedText, isLeakNote, leakNote, leakSources, normaliseLine, pageAudiences } from '../src/index.ts';

const LINE = 'The backup key is kept in the on-call vault, behind the second door.';

const set = (operations: ChangeSet['operations']): ChangeSet => ({
  id: 'change_test',
  title: 'Test change',
  summary: '',
  operations,
  notes: [],
  createdAt: 0,
});

const check = (input: Parameters<typeof leakSources>[0]) => leakSources(input);

describe('page audiences', () => {
  it('reads a label written as a string or as a list', () => {
    expect(pageAudiences('---\naudience: staff\n---\n\n# Page\n')).toEqual(['staff']);
    expect(pageAudiences('---\naudience: [staff, partner]\n---\n\n# Page\n')).toEqual(['staff', 'partner']);
    expect(pageAudiences('# Page with no front matter\n')).toEqual([]);
    expect(pageAudiences('---\naudience: []\n---\n')).toEqual([]);
  });
});

describe('added text', () => {
  it('takes the content of a create or an update, and the new side of a move', () => {
    const added = addedText(
      set([
        { kind: 'create', path: 'docs/a.md', content: 'one' },
        { kind: 'update', path: 'docs/b.md', content: 'two' },
        { kind: 'move', from: 'docs/c.md', to: 'docs/d.md' },
        { kind: 'delete', path: 'docs/e.md' },
      ]),
      { 'docs/c.md': 'three' },
    );
    expect(added).toEqual([
      { path: 'docs/a.md', text: 'one' },
      { path: 'docs/b.md', text: 'two' },
      { path: 'docs/d.md', text: 'three' },
    ]);
  });
});

describe('the leak guard', () => {
  it('flags a long line copied from a restricted page into a public one', () => {
    const sources = check({
      added: [{ path: 'docs/guide/backup.md', text: `# Backup\n\n${LINE}\n` }],
      read: [{ route: '/team/runbook', audiences: ['staff'], text: `# Runbook\n\n${LINE}\n` }],
      targetAudiences: {},
    });
    expect(sources).toEqual([{ route: '/team/runbook', audiences: ['staff'] }]);
    expect(leakNote(sources[0]!)).toBe(
      'This change copies text from /team/runbook, which only staff may read.',
    );
    expect(isLeakNote(leakNote(sources[0]!))).toBe(true);
    expect(isLeakNote('Confirm the count with the API team.')).toBe(false);
  });

  it('is not fooled by different spacing', () => {
    const sources = check({
      added: [{ path: 'docs/a.md', text: `  ${LINE.replaceAll(' ', '   ')}  \n` }],
      read: [{ route: '/team/runbook', audiences: ['staff'], text: LINE }],
      targetAudiences: {},
    });
    expect(sources).toHaveLength(1);
    expect(normaliseLine('  a   b\t c ')).toBe('a b c');
  });

  it('does not flag a target that keeps every label of the source', () => {
    expect(
      check({
        added: [{ path: 'docs/team/notes.md', text: LINE }],
        read: [{ route: '/team/runbook', audiences: ['staff'], text: LINE }],
        targetAudiences: { 'docs/team/notes.md': ['staff'] },
      }),
    ).toEqual([]);
    // A target that has one label but not all of them is more public.
    expect(
      check({
        added: [{ path: 'docs/team/notes.md', text: LINE }],
        read: [{ route: '/team/runbook', audiences: ['staff', 'partner'], text: LINE }],
        targetAudiences: { 'docs/team/notes.md': ['staff'] },
      }),
    ).toHaveLength(1);
  });

  it('never flags a source anyone may read', () => {
    expect(
      check({
        added: [{ path: 'docs/a.md', text: LINE }],
        read: [{ route: '/guide/public', audiences: [], text: LINE }],
        targetAudiences: {},
      }),
    ).toEqual([]);
  });

  it('needs a line long enough to be more than a common phrase', () => {
    expect(
      check({
        added: [{ path: 'docs/a.md', text: 'See the runbook.' }],
        read: [{ route: '/team/runbook', audiences: ['staff'], text: 'See the runbook.' }],
        targetAudiences: {},
      }),
    ).toEqual([]);
  });

  it('names each source page once, however many lines match', () => {
    const second = 'Escalate to the on-call channel before touching anything.';
    const sources = check({
      added: [{ path: 'docs/a.md', text: `${LINE}\n${second}\n` }],
      read: [
        { route: '/team/runbook', audiences: ['staff'], text: `${LINE}\n${second}` },
        { route: '/team/runbook', audiences: ['staff'], text: LINE },
      ],
      targetAudiences: {},
    });
    expect(sources).toEqual([{ route: '/team/runbook', audiences: ['staff'] }]);
  });
});
