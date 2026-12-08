/**
 * The Visual pane of the page editor.
 *
 * Every block of the page is shown as a unit, in order. Text blocks get an
 * auto-growing textarea; code, components, HTML and anything else the editor
 * cannot represent are shown as read-only source with a link to the Write
 * pane. Blank runs are folded away, and the front matter is edited as a small
 * metadata form.
 *
 * Every change goes back through the block model, so a block nobody touched
 * stays byte-identical. After a change the page is split again and the caret
 * is put back in the block it was in.
 */
import { type RefObject, useCallback, useLayoutEffect, useRef } from 'react';
import {
  applyEdit,
  deleteBlock,
  type Edit,
  insertParagraphAfter,
  moveBlock,
  readFrontMatter,
} from './block-edits.ts';
import { Button } from './button.tsx';
import { TextField } from './field.tsx';
import { type Block, type BlockKind, replaceBlock, setFrontMatter, splitBlocks } from './markdown-blocks.ts';

/** The kinds a writer edits as text in place. */
const EDITABLE = new Set<BlockKind>(['heading', 'paragraph', 'list', 'quote', 'table']);

const LABELS: Record<BlockKind, string> = {
  frontmatter: 'Metadata',
  heading: 'Heading',
  paragraph: 'Paragraph',
  list: 'List',
  quote: 'Quote',
  code: 'Code',
  table: 'Table',
  component: 'Component',
  html: 'HTML',
  blank: 'Blank',
  other: 'Source',
};

/** The browser's caret, and the text it belongs to, to be put back after a re-split. */
interface Caret {
  start: number;
  end: number;
  /** The document the offsets are meant for; ignored once the text moves on. */
  after: string;
}

/**
 * Writes a region change through the source textarea's editing command, so the
 * browser keeps an undo entry for it. Falls back to setRangeText where the
 * command is refused, which is also what happens in a browser without it.
 */
function writeThrough(area: HTMLTextAreaElement, edit: Edit): void {
  const scroll = area.scrollTop;
  const active = document.activeElement;
  area.focus();
  area.setSelectionRange(edit.from, edit.to);
  // execCommand is old, but it is still the only way to keep the browser's own undo.
  if (!document.execCommand('insertText', false, edit.text)) {
    area.setRangeText(edit.text, edit.from, edit.to, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  area.scrollTop = scroll;
  // Give the focus back unless the re-split has already put it in a block.
  if (active instanceof HTMLElement && active !== area && active.isConnected) {
    queueMicrotask(() => {
      if (document.activeElement === area) active.focus();
    });
  }
}

/** Whether a block has a neighbour it may move past. */
function canMove(blocks: Block[], index: number, step: -1 | 1): boolean {
  let at = index + step;
  while (at >= 0 && at < blocks.length && blocks[at]!.kind === 'blank') at += step;
  const other = blocks[at];
  return Boolean(other) && other!.kind !== 'frontmatter';
}

export function VisualEditor({
  text,
  onChange,
  onEditAsText,
  source,
}: {
  text: string;
  onChange(next: string): void;
  /** Switches to the Write pane, with the block selected. */
  onEditAsText(block: Block): void;
  /** The Write pane's textarea, where block edits are written for undo. */
  source: RefObject<HTMLTextAreaElement | null>;
}) {
  const areas = useRef(new Map<number, HTMLTextAreaElement>());
  const caret = useRef<Caret | null>(null);
  const blocks = splitBlocks(text);
  const meta = readFrontMatter(text);

  const register = useCallback((start: number, node: HTMLTextAreaElement | null) => {
    if (node) areas.current.set(start, node);
    else areas.current.delete(start);
  }, []);

  // Puts the caret back after the text has been split into new blocks.
  useLayoutEffect(() => {
    const want = caret.current;
    if (!want) return;
    if (want.after !== text) {
      caret.current = null;
      return;
    }
    caret.current = null;
    const all = splitBlocks(text);
    const exact = all.find((block) => block.start <= want.start && want.start < block.end);
    // The block became locked (a fence was typed, say): leave the focus alone.
    if (exact && !areas.current.has(exact.start)) return;
    const shown = all.filter((block) => areas.current.has(block.start));
    if (shown.length === 0) return;
    const block = exact ?? [...shown].reverse().find((item) => item.start <= want.start) ?? shown[0]!;
    const area = areas.current.get(block.start);
    if (!area) return;
    const length = area.value.length;
    const start = Math.min(Math.max(want.start - block.start, 0), length);
    const end = Math.min(Math.max(want.end - block.start, start), length);
    area.focus();
    area.setSelectionRange(start, end);
  });

  /** A textarea change: rewrite that one block and keep the caret in it. */
  const editText = (index: number, block: Block, value: string, start: number, end: number) => {
    if (value === block.text) return;
    const next = replaceBlock(text, index, value);
    caret.current = { start: block.start + start, end: block.start + end, after: next };
    onChange(next);
  };

  /** A block action: write its region through the source textarea, for undo. */
  const apply = (edit: Edit | null) => {
    const area = source.current;
    if (!edit || !area) return;
    const after = applyEdit(text, edit);
    const start = edit.focus ?? edit.from;
    caret.current = { start, end: edit.select?.[1] ?? start, after };
    writeThrough(area, edit);
  };

  const setMeta = (key: 'title' | 'description' | 'tags', value: string) => {
    onChange(setFrontMatter(text, { [key]: value }));
  };

  return (
    <div className="st-visual">
      <div className="st-visual-scroll">
        <section className="st-visual-meta" aria-label="Page metadata">
          <h2 className="st-visual-heading">Metadata</h2>
          <TextField
            label="Title"
            value={meta.title}
            onChange={(event) => setMeta('title', event.target.value)}
          />
          <TextField
            label="Description"
            value={meta.description}
            onChange={(event) => setMeta('description', event.target.value)}
          />
          <TextField
            label="Tags"
            hint="Separated by commas."
            value={meta.tags}
            onChange={(event) => setMeta('tags', event.target.value)}
          />
        </section>

        {blocks.map((block, index) => {
          if (block.kind === 'frontmatter' || block.kind === 'blank') return null;
          const label = LABELS[block.kind];
          const lower = label.toLowerCase();
          return (
            <div className="st-visual-block" key={block.start} data-kind={block.kind}>
              <div className="st-visual-top">
                <span className="st-visual-label">{label}</span>
                <div className="st-visual-actions">
                  <Button
                    variant="ghost"
                    small
                    icon="chevron-up"
                    className="ds-btn--icon"
                    aria-label={`Move ${lower} block up`}
                    disabled={!canMove(blocks, index, -1)}
                    onClick={() => apply(moveBlock(text, index, -1))}
                  />
                  <Button
                    variant="ghost"
                    small
                    icon="chevron-down"
                    className="ds-btn--icon"
                    aria-label={`Move ${lower} block down`}
                    disabled={!canMove(blocks, index, 1)}
                    onClick={() => apply(moveBlock(text, index, 1))}
                  />
                  <Button
                    variant="ghost"
                    small
                    icon="plus"
                    className="ds-btn--icon"
                    aria-label={`Add a paragraph after the ${lower} block`}
                    onClick={() => apply(insertParagraphAfter(text, index))}
                  />
                  <Button
                    variant="ghost"
                    small
                    icon="trash"
                    className="ds-btn--icon"
                    aria-label={`Delete ${lower} block`}
                    onClick={() => apply(deleteBlock(text, index))}
                  />
                </div>
              </div>
              {EDITABLE.has(block.kind) ? (
                <BlockArea
                  value={block.text}
                  start={block.start}
                  label={`${label} block`}
                  register={register}
                  onChange={(value, start, end) => editText(index, block, value, start, end)}
                />
              ) : (
                <div className="st-visual-locked">
                  <pre className="st-visual-source">{block.text.replace(/\n$/, '')}</pre>
                  <button
                    type="button"
                    className="st-visual-link"
                    aria-label={`Edit ${lower} as text`}
                    onClick={() => onEditAsText(block)}
                  >
                    Edit as text
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A textarea that grows with its text, so a block is never cramped or cut off. */
function BlockArea({
  value,
  start,
  label,
  register,
  onChange,
}: {
  value: string;
  start: number;
  label: string;
  register(start: number, node: HTMLTextAreaElement | null): void;
  onChange(value: string, start: number, end: number): void;
}) {
  const area = useRef<HTMLTextAreaElement | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text, which is read through the DOM
  useLayoutEffect(() => {
    const node = area.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={(node) => {
        area.current = node;
        register(start, node);
      }}
      className="st-visual-area"
      aria-label={label}
      spellCheck
      rows={1}
      value={value}
      onChange={(event) =>
        onChange(event.target.value, event.target.selectionStart, event.target.selectionEnd)
      }
    />
  );
}
