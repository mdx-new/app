import { describe, expect, it } from 'vitest';
import { BUILT_IN_COMPONENTS } from '../../../../packages/content-model/src/components.ts';
import { filterInsertItems, findInsertItem, INSERT_ITEMS } from '../../src/ui/insert-blocks.ts';

describe('INSERT_ITEMS', () => {
  it('offers the block kinds first, in a stable order', () => {
    expect(INSERT_ITEMS.slice(0, 7).map((item) => item.id)).toEqual([
      'paragraph',
      'heading',
      'list',
      'quote',
      'code',
      'table',
      'callout',
    ]);
  });

  it('offers every built-in component, each with its example', () => {
    const components = INSERT_ITEMS.filter((item) => item.group === 'Components');
    expect(components.map((item) => item.label)).toEqual(Object.keys(BUILT_IN_COMPONENTS));
    expect(findInsertItem('component:Callout')?.text).toBe(
      '<Callout type="warning" title="Rate limits">Slow down.</Callout>',
    );
  });

  it('selects the first attribute value, so typing replaces it', () => {
    const callout = findInsertItem('component:Callout')!;
    expect(callout.text.slice(callout.select[0], callout.select[1])).toBe('warning');
  });

  it('gives a component without an example a tag to edit', () => {
    const tab = findInsertItem('component:Tab')!;
    expect(tab.text).toBe('<Tab>…</Tab>');
    expect(tab.text.slice(tab.select[0], tab.select[1])).toBe('…');
  });

  it('selects the placeholder in each block template', () => {
    for (const id of ['paragraph', 'heading', 'list', 'quote', 'code', 'table', 'callout']) {
      const item = findInsertItem(id)!;
      expect(item.select[1]).toBeGreaterThan(item.select[0]);
    }
  });
});

describe('filterInsertItems', () => {
  it('returns everything for an empty query', () => {
    expect(filterInsertItems('  ')).toHaveLength(INSERT_ITEMS.length);
  });

  it('matches the label, group or hint, ignoring case', () => {
    expect(filterInsertItems('CALLOUT').map((item) => item.id)).toContain('callout');
    expect(filterInsertItems('callout').map((item) => item.id)).toContain('component:Callout');
    expect(filterInsertItems('components').every((item) => item.group === 'Components')).toBe(true);
  });

  it('needs every word to match', () => {
    expect(filterInsertItems('code group').map((item) => item.id)).toEqual(['component:CodeGroup']);
  });

  it('returns nothing when no word matches', () => {
    expect(filterInsertItems('zzz')).toEqual([]);
  });
});
