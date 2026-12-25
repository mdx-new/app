import { describe, expect, it } from 'vitest';
import {
  appendBlockSafely,
  dominantEol,
  preserveLineEndings,
  rawOffsetToTextareaOffset,
  splitHeadParts,
} from '../../src/ui/line-endings.ts';

describe('dominantEol', () => {
  it('picks the line ending used most often', () => {
    expect(dominantEol('a\r\nb\r\nc\n')).toBe('\r\n');
    expect(dominantEol('a\nb\nc\r\n')).toBe('\n');
    expect(dominantEol('a\rb\r')).toBe('\r');
    expect(dominantEol('single line')).toBe('\n');
  });
});

describe('preserveLineEndings', () => {
  it('returns the original string unchanged when textarea text matches', () => {
    const raw = '# Title\r\n\r\nBody line.\r\n';
    expect(preserveLineEndings(raw, raw.replace(/\r\n/g, '\n'))).toBe(raw);
  });

  it('keeps untouched CRLF endings when editing one word', () => {
    const raw = '# Title\r\n\r\nFirst line.\r\nSecond line.\r\n';
    const next = '# Title\n\nUpdated line.\nSecond line.\n';
    expect(preserveLineEndings(raw, next)).toBe('# Title\r\n\r\nUpdated line.\r\nSecond line.\r\n');
  });

  it('keeps mixed endings outside the changed span and uses the dominant ending for new lines', () => {
    const raw = 'one\r\ntwo\r\nthree\nfour\r\n';
    const next = 'one\ntwo\nplus\nthree\nfour\n';
    expect(preserveLineEndings(raw, next)).toBe('one\r\ntwo\r\nplus\r\nthree\nfour\r\n');
  });

  it('handles deleting a CRLF line ending cleanly', () => {
    expect(preserveLineEndings('a\r\nb\r\nc', 'ab\nc')).toBe('ab\r\nc');
  });
});

describe('rawOffsetToTextareaOffset', () => {
  it('counts CRLF as one character', () => {
    const raw = 'ab\r\ncd\r\nef';
    expect(rawOffsetToTextareaOffset(raw, 0)).toBe(0);
    expect(rawOffsetToTextareaOffset(raw, 4)).toBe(3);
    expect(rawOffsetToTextareaOffset(raw, 8)).toBe(6);
  });
});

describe('appendBlockSafely', () => {
  it('preserves trailing spaces and blank lines', () => {
    expect(appendBlockSafely('Line with hard break  \n', '![diagram](a.svg)')).toBe(
      'Line with hard break  \n\n![diagram](a.svg)\n',
    );
    expect(appendBlockSafely('Already spaced\n\n', '![diagram](a.svg)')).toBe(
      'Already spaced\n\n![diagram](a.svg)\n',
    );
    expect(appendBlockSafely('No newline', '![diagram](a.svg)')).toBe('No newline\n\n![diagram](a.svg)\n');
    expect(appendBlockSafely('CRLF page\r\n', '![diagram](a.svg)')).toBe(
      'CRLF page\r\n\r\n![diagram](a.svg)\r\n',
    );
    expect(appendBlockSafely('', '![diagram](a.svg)')).toBe('![diagram](a.svg)\n');
  });
});

describe('splitHeadParts', () => {
  it('keeps BOM separate and flags TOML front matter as non-YAML', () => {
    expect(splitHeadParts('\uFEFF---\ntitle: Hi\n---\nBody\n')).toEqual({
      bom: '\uFEFF',
      frontMatter: '---\ntitle: Hi\n---\n',
      body: 'Body\n',
      isYaml: true,
    });
    expect(splitHeadParts('+++\ntitle = "Hi"\n+++\nBody\n')).toEqual({
      bom: '',
      frontMatter: '+++\ntitle = "Hi"\n+++\n',
      body: 'Body\n',
      isYaml: false,
    });
  });
});
