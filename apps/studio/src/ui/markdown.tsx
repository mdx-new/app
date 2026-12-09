/**
 * Formatting tools for the Markdown editor. Every action changes only the
 * selected text or the selected lines; the rest of the file is left alone.
 * Edits go through the browser's own editing command, so undo and the caret
 * survive them.
 */
import { type KeyboardEvent as ReactKeyboardEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { Button } from './button.tsx';

type Area = HTMLTextAreaElement;

/** Replaces one range of the text and leaves a chosen selection behind. */
function apply(area: Area, from: number, to: number, text: string, select: [number, number]): void {
  area.focus();
  const scroll = area.scrollTop;
  area.setSelectionRange(from, to);
  // execCommand is old, but it is still the only way to keep the browser's own undo.
  if (!document.execCommand('insertText', false, text)) {
    area.setRangeText(text, from, to, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  area.setSelectionRange(select[0], select[1]);
  area.scrollTop = scroll;
}

/** The whole lines the selection touches. A selection ending at a line start leaves that line out. */
function block(area: Area): { from: number; to: number; lines: string[] } {
  const { value } = area;
  const start = area.selectionStart;
  let end = area.selectionEnd;
  if (end > start && value[end - 1] === '\n') end -= 1;
  const from = value.lastIndexOf('\n', start - 1) + 1;
  const found = value.indexOf('\n', end);
  const to = found === -1 ? value.length : found;
  return { from, to, lines: value.slice(from, to).split('\n') };
}

/** Rewrites the selected lines and selects the result, so the same action can be repeated. */
function rewrite(area: Area, change: (lines: string[]) => string[]): void {
  const { from, to, lines } = block(area);
  const text = change(lines).join('\n');
  apply(area, from, to, text, [from, from + text.length]);
}

/** Puts markers round the selection, or takes them away when they are already there. */
function toggleWrap(area: Area, before: string, after: string, sample: string): void {
  const { value } = area;
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const selected = value.slice(start, end);
  const outside =
    start >= before.length &&
    value.slice(start - before.length, start) === before &&
    value.slice(end, end + after.length) === after;
  const inside =
    selected.length >= before.length + after.length &&
    selected.startsWith(before) &&
    selected.endsWith(after);
  if (outside) {
    apply(area, start - before.length, end + after.length, selected, [
      start - before.length,
      end - before.length,
    ]);
  } else if (inside) {
    const inner = selected.slice(before.length, selected.length - after.length);
    apply(area, start, end, inner, [start, start + inner.length]);
  } else {
    const inner = selected || sample;
    apply(area, start, end, before + inner + after, [
      start + before.length,
      start + before.length + inner.length,
    ]);
  }
}

/** Inserts a template, keeping the chosen text (or a sample) selected. */
function template(area: Area, before: string, after: string, sample: string): void {
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const chosen = area.value.slice(start, end) || sample;
  apply(area, start, end, before + chosen + after, [
    start + before.length,
    start + before.length + chosen.length,
  ]);
}

const BULLET = /^\s*[-*] /;
const NUMBER = /^\s*\d+\. /;

/** The leading spaces, so a list keeps its place in a nested outline. */
function indentOf(line: string): string {
  return line.match(/^\s*/)?.[0] ?? '';
}

function toggleBullets(area: Area): void {
  rewrite(area, (lines) => {
    const all = lines.every((line) => BULLET.test(line));
    return lines.map((line) => {
      const indent = indentOf(line);
      const body = line.slice(indent.length);
      if (all) return indent + body.replace(/^[-*] /, '');
      return `${indent}- ${body.replace(/^([-*]|\d+\.)\s+/, '')}`;
    });
  });
}

function toggleNumbers(area: Area): void {
  rewrite(area, (lines) => {
    const all = lines.every((line) => NUMBER.test(line));
    return lines.map((line, index) => {
      const indent = indentOf(line);
      const body = line.slice(indent.length);
      if (all) return indent + body.replace(/^\d+\. /, '');
      return `${indent}${index + 1}. ${body.replace(/^([-*]|\d+\.)\s+/, '')}`;
    });
  });
}

function toggleQuote(area: Area): void {
  rewrite(area, (lines) => {
    const all = lines.every((line) => /^\s*> /.test(line));
    return lines.map((line) => (all ? line.replace(/^(\s*)> ?/, '$1') : line.replace(/^(\s*)/, '$1> ')));
  });
}

/** Plain, then H2, then H3, then plain again. */
function cycleHeading(area: Area): void {
  rewrite(area, (lines) =>
    lines.map((line) => {
      const match = line.match(/^(#{1,6})\s+/);
      if (!match) return `## ${line}`;
      const rest = line.slice(match[0].length);
      const level = match[1]?.length ?? 0;
      if (level === 2) return `### ${rest}`;
      if (level === 3) return rest;
      return `## ${rest}`;
    }),
  );
}

function codeBlock(area: Area): void {
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const chosen = area.value.slice(start, end);
  const text = `\`\`\`\n${chosen}${chosen === '' || chosen.endsWith('\n') ? '' : '\n'}\`\`\``;
  const inner = start + 4;
  apply(area, start, end, text, [inner, inner + chosen.length]);
}

const TABLE = '| Column | Column |\n| --- | --- |\n| Text | Text |';

function insertTable(area: Area): void {
  const { value } = area;
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const before = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
  const after = value[end] && value[end] !== '\n' ? '\n' : '';
  const text = before + TABLE + after;
  const first = start + before.length + 2;
  apply(area, start, end, text, [first, first + 'Column'.length]);
}

const ADDRESS = /^(https?:\/\/|www\.|mailto:)\S+$/i;

/** Wraps an address, labels selected text, or offers a template. */
function insertLink(area: Area): void {
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const selected = area.value.slice(start, end);
  const address = selected.trim();
  if (address && ADDRESS.test(address)) {
    apply(area, start, end, `[${address}](${address})`, [start + 1, start + 1 + address.length]);
    return;
  }
  const label = selected || 'link text';
  const head = `[${label}](`;
  apply(area, start, end, `${head}url)`, [start + head.length, start + head.length + 3]);
}

interface Marks {
  bold: boolean;
  italic: boolean;
  code: boolean;
  heading: boolean;
  bullets: boolean;
  numbers: boolean;
  quote: boolean;
}

const NO_MARKS: Marks = {
  bold: false,
  italic: false,
  code: false,
  heading: false,
  bullets: false,
  numbers: false,
  quote: false,
};

/** What the selection is already formatted as, for the pressed state of the buttons. */
function readMarks(area: Area): Marks {
  const { value } = area;
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const selected = value.slice(start, end);
  const around = (marker: string) =>
    (selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker)) ||
    (value.slice(Math.max(0, start - marker.length), start) === marker &&
      value.slice(end, end + marker.length) === marker);
  const { lines } = block(area);
  return {
    bold: around('**'),
    italic: around('_'),
    code: around('`') && !around('```'),
    heading: lines.every((line) => /^#{1,6}\s/.test(line)),
    bullets: lines.every((line) => BULLET.test(line)),
    numbers: lines.every((line) => NUMBER.test(line)),
    quote: lines.every((line) => /^\s*> /.test(line)),
  };
}

interface Action {
  id: string;
  label: string;
  icon: string;
  /** The letter pressed with ⌘ or Ctrl. */
  key?: string;
  /** The button shows as pressed while the selection has this format. */
  mark?: keyof Marks;
  run(area: Area): void;
}

/** On a Mac the shortcut reads ⌘, elsewhere Ctrl. */
export const MOD =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl+';

const GROUPS: { label: string; actions: Action[] }[] = [
  {
    label: 'Text',
    actions: [
      {
        id: 'bold',
        label: 'Bold',
        icon: 'bold',
        key: 'b',
        mark: 'bold',
        run: (a) => toggleWrap(a, '**', '**', 'bold text'),
      },
      {
        id: 'italic',
        label: 'Italic',
        icon: 'italic',
        key: 'i',
        mark: 'italic',
        run: (a) => toggleWrap(a, '_', '_', 'italic text'),
      },
      {
        id: 'code',
        label: 'Inline code',
        icon: 'code',
        mark: 'code',
        run: (a) => toggleWrap(a, '`', '`', 'code'),
      },
      { id: 'link', label: 'Link', icon: 'link', key: 'k', run: insertLink },
    ],
  },
  {
    label: 'Blocks',
    actions: [
      { id: 'heading', label: 'Heading level', icon: 'heading', mark: 'heading', run: cycleHeading },
      { id: 'bullets', label: 'Bulleted list', icon: 'list', mark: 'bullets', run: toggleBullets },
      { id: 'numbers', label: 'Numbered list', icon: 'hash', mark: 'numbers', run: toggleNumbers },
      { id: 'quote', label: 'Quote', icon: 'quote', mark: 'quote', run: toggleQuote },
    ],
  },
  {
    label: 'Insert',
    actions: [
      { id: 'fence', label: 'Code block', icon: 'terminal', key: 'enter', run: codeBlock },
      { id: 'table', label: 'Table', icon: 'grid', run: insertTable },
      {
        id: 'callout',
        label: 'Callout',
        icon: 'alert',
        run: (a) => template(a, '> [!NOTE]\n> ', '\n', 'Worth knowing.'),
      },
      {
        id: 'sidenote',
        label: 'Side note',
        icon: 'message',
        run: (a) => template(a, '<Sidenote>', '</Sidenote>', 'A remark for the margin.'),
      },
    ],
  },
];

const ACTIONS = GROUPS.flatMap((group) => group.actions);

/** A toolbar that formats only the selected text of the textarea it is given. */
export function MarkdownToolbar({ area }: { area: RefObject<HTMLTextAreaElement | null> }) {
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const run = useRef<(id: string) => void>(() => {});

  run.current = (id) => {
    const node = area.current;
    if (!node) return;
    ACTIONS.find((action) => action.id === id)?.run(node);
    setMarks(readMarks(node));
  };

  useEffect(() => {
    const node = area.current;
    if (!node) return;
    const refresh = () => setMarks(readMarks(node));
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const action = ACTIONS.find((item) => item.key === event.key.toLowerCase());
      if (!action) return;
      event.preventDefault();
      run.current(action.id);
    };
    const names = ['select', 'input', 'keyup', 'mouseup', 'focus'] as const;
    for (const name of names) node.addEventListener(name, refresh);
    node.addEventListener('keydown', onKey);
    return () => {
      for (const name of names) node.removeEventListener(name, refresh);
      node.removeEventListener('keydown', onKey);
    };
  }, [area]);

  // Arrow keys move between the buttons, as a toolbar should.
  const onArrow = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step && event.key !== 'Home' && event.key !== 'End') return;
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])'),
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (index + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  return (
    <div
      className="st-editor-tools st-md-tools"
      role="toolbar"
      aria-label="Formatting"
      aria-orientation="horizontal"
      onKeyDown={onArrow}
    >
      {GROUPS.map((group) => (
        // biome-ignore lint/a11y/useSemanticElements: a group of toolbar buttons is not a form group
        <div key={group.label} className="st-md-group" role="group" aria-label={group.label}>
          {group.actions.map((action) => (
            <Button
              key={action.id}
              variant="ghost"
              small
              icon={action.icon}
              className="ds-btn--icon"
              aria-label={action.label}
              title={action.key ? `${action.label} (${MOD}${action.key.toUpperCase()})` : action.label}
              aria-pressed={action.mark ? marks[action.mark] : undefined}
              onClick={() => run.current(action.id)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
