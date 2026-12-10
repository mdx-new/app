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
import {
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  applyEdit,
  deleteBlock,
  type Edit,
  insertBlockAfter,
  insertFirstBlock,
  moveBlock,
  readFrontMatter,
} from './block-edits.ts';
import { Button } from './button.tsx';
import { TextField } from './field.tsx';
import { applyMark, detectMarks, type MarkKind, type MarkMarks, NO_MARKS } from './inline-marks.ts';
import { filterInsertItems, findInsertItem, type InsertItem } from './insert-blocks.ts';
import { MOD } from './markdown.tsx';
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
  // At a narrow width the source textarea sits in a hidden pane and cannot take focus.
  // The editing command would then land in whatever is focused (a block's box) and
  // corrupt the page, so the text is written directly instead - losing only the undo
  // entry that a visible pane keeps.
  const visible = area.getClientRects().length > 0;
  if (visible) {
    area.focus();
    area.setSelectionRange(edit.from, edit.to);
  }
  // execCommand is old, but it is still the only way to keep the browser's own undo.
  if (!visible || !document.execCommand('insertText', false, edit.text)) {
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
  const hasVisibleBlocks = blocks.some((block) => block.kind !== 'frontmatter' && block.kind !== 'blank');
  /** Offset of the block whose Insert menu is open, or -1 for the empty-page button. */
  const [insertAt, setInsertAt] = useState<number | null>(null);
  // Keep raw comma typing smooth while writing a valid YAML list to the file.
  const [tagsDraft, setTagsDraft] = useState(meta.tags);
  const lastTags = useRef(meta.tags);
  if (meta.tags !== lastTags.current) {
    lastTags.current = meta.tags;
    setTagsDraft(meta.tags);
  }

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
    if (key === 'tags') {
      setTagsDraft(value);
      const list = value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      lastTags.current = list.join(', ');
      onChange(setFrontMatter(text, { tags: list }));
      return;
    }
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
            value={tagsDraft}
            onChange={(event) => setMeta('tags', event.target.value)}
            onBlur={() => setTagsDraft(meta.tags)}
          />
        </section>

        {!hasVisibleBlocks && (
          <div className="st-visual-empty">
            <p className="ds-muted t-small">This page has no content yet.</p>
            <InsertControl
              label="first"
              open={insertAt === -1}
              onOpen={() => setInsertAt(-1)}
              onClose={() => setInsertAt(null)}
              onInsert={(id) => {
                const item = findInsertItem(id);
                if (item) apply(insertFirstBlock(text, item));
              }}
            />
          </div>
        )}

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
                  <InsertControl
                    label={lower}
                    open={insertAt === block.start}
                    onOpen={() => setInsertAt(block.start)}
                    onClose={() => setInsertAt(null)}
                    onInsert={(id) => {
                      const item = findInsertItem(id);
                      if (item) apply(insertBlockAfter(text, index, item));
                    }}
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

/**
 * The Insert button and its menu. The parent keeps which block's menu is open,
 * so only one is ever shown.
 */
function InsertControl({
  label,
  open,
  onOpen,
  onClose,
  onInsert,
}: {
  label: string;
  open: boolean;
  onOpen(): void;
  onClose(): void;
  onInsert(id: string): void;
}) {
  const trigger = useRef<HTMLSpanElement | null>(null);

  const close = () => {
    onClose();
    // The menu takes the focus, so give it back to the button that opened it.
    queueMicrotask(() => trigger.current?.querySelector('button')?.focus());
  };

  return (
    <span className="st-visual-insert" ref={trigger}>
      <Button
        variant="ghost"
        small
        icon="plus"
        className="ds-btn--icon"
        aria-label={`Insert a block after the ${label} block`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : onOpen())}
      />
      {open && (
        <InsertMenu
          onClose={close}
          onInsert={(id) => {
            // The caret goes to the new block, so the trigger is not focused back.
            onClose();
            onInsert(id);
          }}
        />
      )}
    </span>
  );
}

/** An option's id, so the search field can point at the active one. */
function optionId(id: string): string {
  return `st-insert-${id.replace(/[^a-z0-9-]/gi, '-')}`;
}

/**
 * A searchable list of blocks and components. The arrow keys move, Enter
 * inserts and Escape closes. The search field keeps the focus throughout, and
 * the active option is marked with `aria-activedescendant`.
 */
function InsertMenu({ onInsert, onClose }: { onInsert(id: string): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const search = useRef<HTMLInputElement | null>(null);
  const items = filterInsertItems(query);
  const current: InsertItem | undefined = items[Math.min(active, items.length - 1)];

  useEffect(() => {
    search.current?.focus();
  }, []);

  useEffect(() => {
    if (current) document.getElementById(optionId(current.id))?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((value) => Math.min(value + 1, items.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((value) => Math.max(value - 1, 0));
    } else if (event.key === 'Enter' && current) {
      event.preventDefault();
      onInsert(current.id);
    }
  };

  let group = '';
  return (
    <div className="st-insert-menu" role="dialog" aria-label="Insert a block" onKeyDown={onKeyDown}>
      <input
        ref={search}
        className="ds-input st-insert-search"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="st-insert-options"
        aria-autocomplete="list"
        aria-activedescendant={current ? optionId(current.id) : undefined}
        aria-label="Search blocks and components"
        placeholder="Search blocks and components"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      <div
        id="st-insert-options"
        className="st-insert-options"
        role="listbox"
        aria-label="Blocks and components"
      >
        {items.map((item, position) => {
          const heading = item.group === group ? null : item.group;
          group = item.group;
          return (
            <Fragment key={item.id}>
              {heading && (
                <div className="st-insert-group" role="presentation">
                  {heading}
                </div>
              )}
              <button
                type="button"
                id={optionId(item.id)}
                role="option"
                aria-selected={position === active}
                className="st-insert-option"
                // Keep the focus in the search field, where the keys are handled.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(position)}
                onClick={() => onInsert(item.id)}
              >
                <span className="st-insert-label">{item.label}</span>
                {item.hint && <span className="st-insert-hint">{item.hint}</span>}
              </button>
            </Fragment>
          );
        })}
      </div>
      {items.length === 0 && <p className="st-insert-empty ds-muted t-small">Nothing matches.</p>}
    </div>
  );
}

/** The inline formats, in the order the toolbar shows them. */
const FORMATS: { kind: MarkKind; label: string; icon: string; key?: string }[] = [
  { kind: 'bold', label: 'Bold', icon: 'bold', key: 'b' },
  { kind: 'italic', label: 'Italic', icon: 'italic', key: 'i' },
  { kind: 'code', label: 'Inline code', icon: 'code', key: '`' },
  { kind: 'link', label: 'Link', icon: 'link', key: 'k' },
];

/** The format a keyboard shortcut asks for, if any. */
function shortcutFor(event: ReactKeyboardEvent<HTMLTextAreaElement>): MarkKind | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'b') return 'bold';
  if (key === 'i') return 'italic';
  if (key === 'k') return 'link';
  if (key === '`') return 'code';
  return null;
}

/**
 * A textarea that grows with its text, so a block is never cramped or cut off.
 * While it has the focus, a small toolbar above it formats the selection with
 * the same Markdown markers the Write pane's shortcuts use. Every change goes
 * back through the block's own replacement, so the rest of the page is untouched.
 */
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
  const tools = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [marks, setMarks] = useState<MarkMarks>(NO_MARKS);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text, which is read through the DOM
  useLayoutEffect(() => {
    const node = area.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight}px`;
  }, [value]);

  /** Reads the selection again, for the pressed state of the buttons. */
  const refresh = () => {
    const node = area.current;
    if (node) setMarks(detectMarks(node.value, node.selectionStart, node.selectionEnd));
  };

  /** Formats the selection in this block, through the block's replacement path. */
  const run = (kind: MarkKind) => {
    const node = area.current;
    if (!node) return;
    const edit = applyMark(node.value, node.selectionStart, node.selectionEnd, kind);
    setMarks(detectMarks(edit.text, edit.start, edit.end));
    if (edit.text !== node.value) {
      onChange(edit.text, edit.start, edit.end);
      return;
    }
    // Nothing changed (the address of a link was chosen): move the selection here.
    node.focus();
    node.setSelectionRange(edit.start, edit.end);
  };

  return (
    <>
      {focused && (
        <div
          ref={tools}
          className="st-visual-format"
          role="toolbar"
          aria-label={`Format ${label.toLowerCase()}`}
        >
          {FORMATS.map((item) => (
            <Button
              key={item.kind}
              variant="ghost"
              small
              icon={item.icon}
              className="ds-btn--icon"
              aria-label={item.label}
              title={item.key ? `${item.label} (${MOD}${item.key.toUpperCase()})` : item.label}
              aria-pressed={marks[item.kind]}
              onClick={() => run(item.kind)}
            />
          ))}
        </div>
      )}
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
        onFocus={() => {
          setFocused(true);
          refresh();
        }}
        onBlur={(event) => {
          // A toolbar button keeps the toolbar up, so its click still lands.
          if (!tools.current?.contains(event.relatedTarget as Node | null)) setFocused(false);
        }}
        onSelect={refresh}
        onKeyDown={(event) => {
          const kind = shortcutFor(event);
          if (!kind) return;
          event.preventDefault();
          run(kind);
        }}
        onChange={(event) =>
          onChange(event.target.value, event.target.selectionStart, event.target.selectionEnd)
        }
      />
    </>
  );
}
