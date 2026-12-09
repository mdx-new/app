import { describe, expect, it } from 'vitest';
import { applyMark, detectMarks, linkEdit, NO_MARKS, toggleMark } from '../../src/ui/inline-marks.ts';

describe('toggleMark', () => {
  it('wraps the selection and keeps it selected inside the markers', () => {
    const edit = toggleMark('One two three', 4, 7, 'bold');
    expect(edit).toEqual({ text: 'One **two** three', start: 6, end: 9 });
  });

  it('takes the markers away on a second press', () => {
    const once = toggleMark('One two three', 4, 7, 'bold');
    const twice = toggleMark(once.text, once.start, once.end, 'bold');
    expect(twice).toEqual({ text: 'One two three', start: 4, end: 7 });
  });

  it('unwraps when the selection includes the markers', () => {
    expect(toggleMark('One **two** three', 4, 11, 'bold')).toEqual({
      text: 'One two three',
      start: 4,
      end: 7,
    });
  });

  it('unwraps when the caret sits between the markers', () => {
    expect(toggleMark('****', 2, 2, 'bold')).toEqual({ text: '', start: 0, end: 0 });
  });

  it('inserts the markers with the caret between them when nothing is selected', () => {
    expect(toggleMark('word', 2, 2, 'bold')).toEqual({ text: 'wo****rd', start: 4, end: 4 });
    expect(toggleMark('word', 2, 2, 'italic')).toEqual({ text: 'wo__rd', start: 3, end: 3 });
    expect(toggleMark('word', 2, 2, 'code')).toEqual({ text: 'wo``rd', start: 3, end: 3 });
  });

  it('wraps a selection that begins the text', () => {
    expect(toggleMark('word', 0, 4, 'italic')).toEqual({ text: '_word_', start: 1, end: 5 });
  });

  it('leaves every other character as it was', () => {
    const source = '> A quote with two words.\n';
    const edit = toggleMark(source, 15, 18, 'code');
    expect(edit.text).toBe('> A quote with `two` words.\n');
    expect(edit.text.slice(0, 14)).toBe(source.slice(0, 14));
    expect(edit.text.slice(edit.end + 1)).toBe(source.slice(18));
  });
});

describe('detectMarks', () => {
  it('finds nothing in plain text', () => {
    expect(detectMarks('hello', 0, 4)).toEqual(NO_MARKS);
  });

  it('sees bold with the selection inside or around the markers', () => {
    expect(detectMarks('A **bold** word', 4, 8).bold).toBe(true);
    expect(detectMarks('A **bold** word', 2, 10).bold).toBe(true);
  });

  it('does not take a double underscore for italic', () => {
    const marks = detectMarks('__x__', 2, 3);
    expect(marks.italic).toBe(false);
    expect(detectMarks('_x_', 1, 2).italic).toBe(true);
  });

  it('does not take a fence for inline code', () => {
    expect(detectMarks('`code`', 1, 5).code).toBe(true);
    expect(detectMarks('```code```', 3, 7).code).toBe(false);
  });

  it('sees a link from its label, its address or the whole of it', () => {
    const text = '[label](https://x)';
    expect(detectMarks(text, 1, 6).link).toBe(true);
    expect(detectMarks(text, 8, 17).link).toBe(true);
    expect(detectMarks(text, 0, text.length).link).toBe(true);
    expect(detectMarks('no link here', 0, 2).link).toBe(false);
  });
});

describe('linkEdit', () => {
  it('makes the selected text the label and selects the address', () => {
    const edit = linkEdit('See the page.', 4, 7);
    expect(edit.text).toBe('See [the](url) page.');
    expect(edit.text.slice(edit.start, edit.end)).toBe('url');
  });

  it('uses a placeholder label when nothing is selected', () => {
    const edit = linkEdit('text', 0, 0);
    expect(edit.text).toBe('[link text](url)text');
    expect(edit.text.slice(edit.start, edit.end)).toBe('url');
  });

  it('selects the address of the link the caret is already in', () => {
    const text = '[label](https://x)';
    const edit = linkEdit(text, 3, 3);
    expect(edit.text).toBe(text);
    expect(text.slice(edit.start, edit.end)).toBe('https://x');
  });
});

describe('applyMark', () => {
  it('runs the link action for link and the toggle for the rest', () => {
    expect(applyMark('a b', 2, 3, 'link').text).toBe('a [b](url)');
    expect(applyMark('a b', 2, 3, 'italic').text).toBe('a _b_');
  });
});
