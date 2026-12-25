import { describe, expect, it } from 'vitest';
import { readOpeningTag, setTagText, tagText } from '../src/index.ts';

describe('opening tags', () => {
  it('changes one setting and leaves the rest as typed', () => {
    const tag = `<Tab  title='npm "x"' sync={a > b ? "}" : 1}\n  open>`;
    expect(tagText(tag, 'title')).toBe('npm "x"');
    expect(setTagText(tag, 'title', 'pnpm')).toBe(`<Tab  title="pnpm" sync={a > b ? "}" : 1}\n  open>`);
    expect(setTagText(tag, 'icon', 'a "b" & c')).toBe(
      `<Tab  title='npm "x"' sync={a > b ? "}" : 1}\n  open icon="a &quot;b&quot; & c">`,
    );
    expect(setTagText(tag, 'title', '')).toBe(`<Tab sync={a > b ? "}" : 1}\n  open>`);
  });

  it('never replaces a setting that holds code', () => {
    const tag = '<Card title={name} />';
    expect(tagText(tag, 'title')).toBeNull();
    expect(setTagText(tag, 'title', 'x')).toBe(tag);
  });

  it('gives up on anything unusual', () => {
    expect(readOpeningTag('<Tab title=')).toBeNull();
    expect(readOpeningTag('<Tab {...rest>')).toBeNull();
    expect(readOpeningTag('text')).toBeNull();
  });
});
