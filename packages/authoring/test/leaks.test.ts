/**
 * The leak guard: which copied lines count, which pages are restricted, and when a target
 * is more public than the page the text came from.
 *
 * The cases that must NOT flag matter as much as the ones that must: a guard that cries
 * wolf on ordinary prose would be confirmed without reading, which is worse than none.
 */
import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '../src/index.ts';
import {
  type AccessLayers,
  addedText,
  audienceFolders,
  effectiveAudiences,
  isLeakNote,
  leakNote,
  leakSources,
  normaliseLine,
  pageAudiences,
} from '../src/index.ts';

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

describe('effective audiences', () => {
  const layers = (over: Partial<AccessLayers> = {}): AccessLayers => ({
    defaultAudiences: [],
    folderAudiences: {},
    pageAudiences: [],
    ...over,
  });

  it('starts from the project default', () => {
    expect(
      effectiveAudiences('docs/guide/install.md', 'docs', layers({ defaultAudiences: ['staff'] })),
    ).toEqual(['staff']);
    expect(effectiveAudiences('docs/guide/install.md', 'docs', layers())).toEqual([]);
  });

  it('narrows by each folder from the root down', () => {
    expect(
      effectiveAudiences('docs/team/runbook.md', 'docs', layers({ folderAudiences: { team: ['staff'] } })),
    ).toEqual(['staff']);
    expect(
      effectiveAudiences(
        'docs/team/deep/runbook.md',
        'docs',
        layers({ folderAudiences: { 'team/deep': ['partner'] } }),
      ),
    ).toEqual(['partner']);
    // A folder with no audience of its own does not undo the one above it.
    expect(
      effectiveAudiences(
        'docs/team/deep/runbook.md',
        'docs',
        layers({ folderAudiences: { team: ['staff'] } }),
      ),
    ).toEqual(['staff']);
  });

  it('lets the page narrow further, but never widen', () => {
    expect(
      effectiveAudiences(
        'docs/team/runbook.md',
        'docs',
        layers({
          folderAudiences: { team: ['staff', 'partner'] },
          pageAudiences: ['staff'],
        }),
      ),
    ).toEqual(['staff']);
    // Naming an audience the folder does not allow keeps the folder's labels.
    expect(
      effectiveAudiences(
        'docs/team/runbook.md',
        'docs',
        layers({ folderAudiences: { team: ['staff'] }, pageAudiences: ['partner'] }),
      ),
    ).toEqual(['staff']);
  });

  it('keeps the inherited labels when a folder names one the parent does not allow', () => {
    expect(
      effectiveAudiences(
        'docs/team/runbook.md',
        'docs',
        layers({ defaultAudiences: ['staff'], folderAudiences: { team: ['partner'] } }),
      ),
    ).toEqual(['staff']);
  });

  it('reads a versioned page from its version folder', () => {
    expect(audienceFolders('docs/_versions/2.0/team/runbook.md', 'docs')).toEqual(['', 'team']);
    expect(
      effectiveAudiences(
        'docs/_versions/2.0/team/runbook.md',
        'docs',
        layers({ folderAudiences: { team: ['staff'] } }),
      ),
    ).toEqual(['staff']);
  });

  it('lists the folders above a page from the root down', () => {
    expect(audienceFolders('docs/team/deep/runbook.md', 'docs')).toEqual(['', 'team', 'team/deep']);
    expect(audienceFolders('docs/index.md', 'docs')).toEqual(['']);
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

  it('sees through the Markdown an agent may wrap a copied line in', () => {
    for (const marked of [
      `> ${LINE}`,
      `- ${LINE}`,
      `1. ${LINE}`,
      `**${LINE}**`,
      `_${LINE}_`,
      `\`${LINE}\``,
      `<span>${LINE}</span>`,
    ]) {
      const sources = check({
        added: [{ path: 'docs/a.md', text: `${marked}\n` }],
        read: [{ route: '/team/runbook', audiences: ['staff'], text: LINE }],
        targetAudiences: {},
      });
      expect(sources, marked).toHaveLength(1);
    }
  });

  it('does not flag an ordinary long sentence that is not in the restricted page', () => {
    const ordinary = 'Remember to confirm the count with the API team before you publish.';
    expect(
      check({
        added: [{ path: 'docs/a.md', text: ordinary }],
        read: [{ route: '/team/runbook', audiences: ['staff'], text: LINE }],
        targetAudiences: {},
      }),
    ).toEqual([]);
    expect(normaliseLine('- a  b')).toBe('a b');
  });

  it('treats the project default as a restriction, like a folder or front matter', () => {
    const audiences = effectiveAudiences('docs/guide/install.md', 'docs', {
      defaultAudiences: ['staff'],
      folderAudiences: {},
      pageAudiences: [],
    });
    expect(audiences).toEqual(['staff']);
    expect(
      check({
        added: [{ path: 'docs/public/out.md', text: LINE }],
        read: [{ route: '/guide/install', audiences, text: LINE }],
        targetAudiences: { 'docs/public/out.md': [] },
      }),
    ).toHaveLength(1);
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
