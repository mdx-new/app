/**
 * Toolbar, table controls, link dialog, insert menu, and slash menu for the visual editor.
 *
 * Every button has an accessible name, arrow keys move across toolbar buttons, and menus
 * stay positioned through CSS classes rather than inline styles so the strict CSP holds.
 */
import type { Editor } from '@tiptap/core';
import { Fragment, type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button } from './button.tsx';
import { Dialog } from './dialog.tsx';
import { TextField } from './field.tsx';
import { filterInsertItems, type InsertItem } from './insert-blocks.ts';
import { MOD } from './markdown.tsx';
import { blockAtPos, deleteBlockAtPos, moveSiblingBlock, safeLinkError } from './visual-helpers.ts';

function blockTypeValue(editor: Editor): string {
  for (let level = 1; level <= 6; level++) {
    if (editor.isActive('heading', { level })) return `h${level}`;
  }
  if (editor.isActive('blockquote')) return 'quote';
  if (editor.isActive('codeBlock')) return 'code';
  return 'paragraph';
}

function setBlockType(editor: Editor, kind: string): void {
  const chain = editor.chain().focus();
  if (kind === 'paragraph') chain.setParagraph().run();
  else if (kind === 'quote') chain.toggleBlockquote().run();
  else if (kind === 'code') chain.toggleCodeBlock().run();
  else if (/^h[1-6]$/.test(kind)) {
    const level = Number(kind[1]) as 1 | 2 | 3 | 4 | 5 | 6;
    chain.setHeading({ level }).run();
  }
}

export function VisualToolbar({
  editor,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenLink,
  onInsert,
}: {
  editor: Editor;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  onOpenLink(): void;
  onInsert(item: InsertItem): void;
}) {
  const [insertOpen, setInsertOpen] = useState(false);
  const insertRef = useRef<HTMLSpanElement>(null);
  const current = blockAtPos(editor.state.doc, editor.state.selection.from, true);
  const canMoveUp = Boolean(current && current.index > 0);
  const canMoveDown = Boolean(current && current.index < current.parentCount - 1);

  useEffect(() => {
    if (!insertOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!insertRef.current?.contains(event.target as Node)) setInsertOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [insertOpen]);

  const onArrow = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLSelectElement) return;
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

  const moveCurrent = (step: -1 | 1) => {
    const tr = moveSiblingBlock(editor.state, editor.state.selection.from, step, true);
    if (tr) editor.view.dispatch(tr);
    editor.view.focus();
  };

  const deleteCurrent = () => {
    const tr = deleteBlockAtPos(editor.state, editor.state.selection.from, true);
    if (tr) editor.view.dispatch(tr);
    editor.view.focus();
  };

  return (
    <div
      className="st-editor-tools st-md-tools"
      role="toolbar"
      aria-label="Visual formatting"
      aria-orientation="horizontal"
      onKeyDown={onArrow}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: toolbar button group, not a form fieldset */}
      <div className="st-md-group" role="group" aria-label="History">
        <Button
          variant="ghost"
          small
          icon="undo"
          className="ds-btn--icon"
          aria-label="Undo"
          title={`Undo (${MOD}Z)`}
          disabled={!canUndo}
          onClick={onUndo}
        />
        <Button
          variant="ghost"
          small
          icon="redo"
          className="ds-btn--icon"
          aria-label="Redo"
          title={`Redo (${MOD}Shift+Z)`}
          disabled={!canRedo}
          onClick={onRedo}
        />
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: toolbar control group */}
      <div className="st-md-group" role="group" aria-label="Block type">
        <select
          className="ds-select st-ve-mini-select"
          aria-label="Block style"
          value={blockTypeValue(editor)}
          onChange={(event) => setBlockType(editor, event.target.value)}
        >
          <option value="paragraph">Text</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="h4">Heading 4</option>
          <option value="h5">Heading 5</option>
          <option value="h6">Heading 6</option>
          <option value="quote">Quote</option>
          <option value="code">Code block</option>
        </select>
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: toolbar button group */}
      <div className="st-md-group" role="group" aria-label="Text style">
        <Button
          variant="ghost"
          small
          icon="bold"
          className="ds-btn--icon"
          aria-label="Bold"
          title={`Bold (${MOD}B)`}
          aria-pressed={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        />
        <Button
          variant="ghost"
          small
          icon="italic"
          className="ds-btn--icon"
          aria-label="Italic"
          title={`Italic (${MOD}I)`}
          aria-pressed={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        />
        <Button
          variant="ghost"
          small
          className="ds-btn--icon st-ve-strike-btn"
          aria-label="Strikethrough"
          title="Strikethrough"
          aria-pressed={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <s aria-hidden="true">S</s>
        </Button>
        <Button
          variant="ghost"
          small
          icon="code"
          className="ds-btn--icon"
          aria-label="Inline code"
          title="Inline code"
          aria-pressed={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()}
        />
        <Button
          variant="ghost"
          small
          icon="link"
          className="ds-btn--icon"
          aria-label="Link"
          title={`Link (${MOD}K)`}
          aria-pressed={editor.isActive('link')}
          onClick={onOpenLink}
        />
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: toolbar button group */}
      <div className="st-md-group" role="group" aria-label="Lists and insert">
        <Button
          variant="ghost"
          small
          icon="list"
          className="ds-btn--icon"
          aria-label="Bulleted list"
          title="Bulleted list"
          aria-pressed={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        />
        <Button
          variant="ghost"
          small
          icon="hash"
          className="ds-btn--icon"
          aria-label="Numbered list"
          title="Numbered list"
          aria-pressed={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        />
        <Button
          variant="ghost"
          small
          icon="grid"
          className="ds-btn--icon"
          aria-label="Insert table"
          title="Insert table"
          onClick={() => editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run()}
        />
        <span className="st-visual-insert" ref={insertRef}>
          <Button
            variant="ghost"
            small
            icon="plus"
            aria-label="Insert block or component"
            aria-haspopup="listbox"
            aria-expanded={insertOpen}
            onClick={() => setInsertOpen((value) => !value)}
          >
            Insert
          </Button>
          {insertOpen && (
            <InsertListbox
              onClose={() => {
                setInsertOpen(false);
                queueMicrotask(() => insertRef.current?.querySelector('button')?.focus());
              }}
              onSelect={(item) => {
                setInsertOpen(false);
                onInsert(item);
              }}
            />
          )}
        </span>
      </div>

      {/* biome-ignore lint/a11y/useSemanticElements: toolbar button group */}
      <div className="st-md-group" role="group" aria-label="Block order">
        <Button
          variant="ghost"
          small
          icon="chevron-up"
          className="ds-btn--icon"
          aria-label="Move current block up"
          title="Move block up"
          disabled={!canMoveUp}
          onClick={() => moveCurrent(-1)}
        />
        <Button
          variant="ghost"
          small
          icon="chevron-down"
          className="ds-btn--icon"
          aria-label="Move current block down"
          title="Move block down"
          disabled={!canMoveDown}
          onClick={() => moveCurrent(1)}
        />
        <Button
          variant="ghost"
          small
          icon="trash"
          className="ds-btn--icon"
          aria-label="Delete current block"
          title="Delete block"
          disabled={!current}
          onClick={deleteCurrent}
        />
      </div>
    </div>
  );
}

/** Contextual controls shown only while the caret is inside a table. */
export function TableBar({ editor }: { editor: Editor }) {
  if (!editor.isActive('table')) return null;
  return (
    <div className="st-ve-table-bar" role="toolbar" aria-label="Table controls">
      <Button variant="ghost" small onClick={() => editor.chain().focus().addRowAfter().run()}>
        Add row
      </Button>
      <Button variant="ghost" small onClick={() => editor.chain().focus().deleteRow().run()}>
        Delete row
      </Button>
      <Button variant="ghost" small onClick={() => editor.chain().focus().addColumnAfter().run()}>
        Add column
      </Button>
      <Button variant="ghost" small onClick={() => editor.chain().focus().deleteColumn().run()}>
        Delete column
      </Button>
      <Button variant="danger" small onClick={() => editor.chain().focus().deleteTable().run()}>
        Delete table
      </Button>
    </div>
  );
}

/** Native modal dialog for adding, editing, or removing a link. */
export function LinkDialog({
  initialHref,
  hasLink,
  onApply,
  onRemove,
  onClose,
}: {
  initialHref: string;
  hasLink: boolean;
  onApply(href: string): void;
  onRemove(): void;
  onClose(): void;
}) {
  const [href, setHref] = useState(initialHref);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const problem = safeLinkError(href);
    if (problem) {
      setError(problem);
      return;
    }
    onApply(href.trim());
    onClose();
  };

  return (
    <Dialog title={hasLink ? 'Edit link' : 'Add link'} action="Apply" onClose={onClose} onAction={submit}>
      <TextField
        label="Link address"
        placeholder="https://example.com or /guides/start"
        value={href}
        error={error ?? undefined}
        autoFocus
        onChange={(event) => {
          setHref(event.target.value);
          setError(null);
        }}
      />
      {hasLink && (
        <Button
          variant="danger"
          small
          onClick={() => {
            onRemove();
            onClose();
          }}
        >
          Remove link
        </Button>
      )}
    </Dialog>
  );
}

function optionId(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/[^a-z0-9-]/gi, '-')}`;
}

function InsertListbox({ onSelect, onClose }: { onSelect(item: InsertItem): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const items = filterInsertItems(query);
  const current = items[Math.min(active, Math.max(0, items.length - 1))];

  useEffect(() => {
    search.current?.focus();
  }, []);

  useEffect(() => {
    if (current)
      document.getElementById(optionId('st-ve-ins', current.id))?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((value) => Math.min(value + 1, Math.max(0, items.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((value) => Math.max(value - 1, 0));
    } else if (event.key === 'Enter' && current) {
      event.preventDefault();
      onSelect(current);
    }
  };

  let group = '';
  return (
    <div
      className="st-insert-menu"
      role="dialog"
      aria-label="Insert a block or component"
      onKeyDown={onKeyDown}
    >
      <input
        ref={search}
        className="ds-input st-insert-search"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="st-ve-insert-options"
        aria-autocomplete="list"
        aria-activedescendant={current ? optionId('st-ve-ins', current.id) : undefined}
        aria-label="Search blocks and components"
        placeholder="Search blocks and components"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      <div
        id="st-ve-insert-options"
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
                id={optionId('st-ve-ins', item.id)}
                role="option"
                aria-selected={position === active}
                className="st-insert-option"
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(position)}
                onClick={() => onSelect(item)}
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

/**
 * Slash command menu docked at the top of the editing surface via CSS (no inline style
 * positioning, so the dashboard's strict CSP holds and phone screens never clip it).
 */
export function SlashMenu({
  items,
  active,
  onHover,
  onSelect,
}: {
  items: InsertItem[];
  active: number;
  onHover(index: number): void;
  onSelect(item: InsertItem): void;
}) {
  useEffect(() => {
    const item = items[active];
    if (item) document.getElementById(optionId('st-ve-slash', item.id))?.scrollIntoView({ block: 'nearest' });
  }, [items, active]);

  let group = '';
  return (
    <div className="st-ve-slash-menu" role="listbox" aria-label="Slash commands">
      {items.length === 0 ? (
        <p className="st-insert-empty ds-muted t-small">No matching blocks or components.</p>
      ) : (
        items.map((item, position) => {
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
                id={optionId('st-ve-slash', item.id)}
                role="option"
                aria-selected={position === active}
                className="st-insert-option"
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => onHover(position)}
                onClick={() => onSelect(item)}
              >
                <span className="st-insert-label">{item.label}</span>
                {item.hint && <span className="st-insert-hint">{item.hint}</span>}
              </button>
            </Fragment>
          );
        })
      )}
    </div>
  );
}
