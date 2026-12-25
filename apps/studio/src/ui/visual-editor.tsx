/**
 * The Visual pane of the page editor, powered by `@mdxnew/editor` and Tiptap 3.
 *
 * Every untouched part of the page is copied verbatim from the originally opened bytes.
 * Anything the editor cannot represent safely stays as a protected source block that can be
 * inspected and edited behind a syntax check. Every save is re-parsed and checked before it
 * replaces the draft; if it disagrees with what is on screen, the save is refused and the
 * draft is left alone.
 */
import {
  type Opened,
  openPage,
  type PageFormat,
  PageSyntaxError,
  pageExtensions,
  savePage,
} from '@mdxnew/editor';
import { EditorState, Selection, TextSelection } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { readFrontMatter } from './block-edits.ts';
import { Button } from './button.tsx';
import { TextField } from './field.tsx';
import { filterInsertItems, type InsertItem } from './insert-blocks.ts';
import { dominantEol } from './line-endings.ts';
import { setFrontMatter } from './markdown-blocks.ts';
import type { EditOrigin } from './page-history.ts';
import { Callout } from './states.tsx';
import {
  blockAtPos,
  joinHeadAndBody,
  type SlashQuery,
  slashQueryAt,
  snippetToNodes,
  splitHeadParts,
} from './visual-helpers.ts';
import { studioOwnNodes, VisualNodeContext } from './visual-nodes.tsx';
import { InsertListbox, LinkDialog, SlashMenu, TableBar, VisualToolbar } from './visual-toolbar.tsx';

export interface VisualEditorHandle {
  /** Writes any pending visual edit right away. Returns false if the save was refused. */
  flush(): boolean;
}

export interface VisualEditorProps {
  text: string;
  format: PageFormat;
  canUndo: boolean;
  canRedo: boolean;
  onCommit(next: string, origin: EditOrigin): void;
  onUndo(): void;
  onRedo(): void;
  /** Switches to Write view and selects the given raw character range (or line). */
  onEditAsText(start: number, end: number, line?: number): void;
  ref?: Ref<VisualEditorHandle>;
}

const SAVE_DELAY_MS = 120;

export function VisualEditor({
  text,
  format,
  canUndo,
  canRedo,
  onCommit,
  onUndo,
  onRedo,
  onEditAsText,
  ref,
}: VisualEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef('');
  const lastBodyRef = useRef('');
  const openedRef = useRef<Opened | null>(null);
  const lastEmittedRef = useRef(text);
  const suppressRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef(false);
  const [openedState, setOpenedState] = useState<Opened | null>(null);
  const [syntaxError, setSyntaxError] = useState<{ message: string; line: number | null } | null>(null);
  const [refusal, setRefusal] = useState<{ block: number } | null>(null);
  const refusalRef = useRef(false);
  const [, setTick] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [insertOpen, setInsertOpen] = useState(false);

  // Slash command state mirrored into refs so ProseMirror's key handler stays synchronous.
  const [slash, setSlash] = useState<SlashQuery | null>(null);
  const [slashActive, setSlashActive] = useState(0);
  const dismissedSlashRef = useRef<number | null>(null);
  const slashRef = useRef<SlashQuery | null>(null);
  const slashActiveRef = useRef(0);
  const slashItems = useMemo(() => (slash ? filterInsertItems(slash.query) : []), [slash]);
  const slashItemsRef = useRef<InsertItem[]>([]);
  slashRef.current = slash;
  slashActiveRef.current = slashActive;
  slashItemsRef.current = slashItems;

  const historyRef = useRef({ canUndo, canRedo, onUndo, onRedo });
  historyRef.current = { canUndo, canRedo, onUndo, onRedo };

  const extensions = useMemo(() => pageExtensions(studioOwnNodes()), []);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  const clearPendingTimer = useCallback(() => {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const runSaveRef = useRef<() => boolean>(() => true);
  const insertSlashRef = useRef<(item: InsertItem, range: SlashQuery) => void>(() => {});
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const editor = useEditor({
    extensions,
    injectCSS: false,
    content: '',
    editorProps: {
      attributes: {
        class: 'st-ve-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Visual page editor',
        spellcheck: 'true',
      },
      handleKeyDown: (_view, event) => {
        const activeSlash = slashRef.current;
        if (activeSlash) {
          const items = slashItemsRef.current;
          if (event.key === 'Escape') {
            event.preventDefault();
            dismissedSlashRef.current = activeSlash.from;
            setSlash(null);
            return true;
          }
          if (event.key === 'ArrowDown' && items.length > 0) {
            event.preventDefault();
            setSlashActive((value) => Math.min(value + 1, items.length - 1));
            return true;
          }
          if (event.key === 'ArrowUp' && items.length > 0) {
            event.preventDefault();
            setSlashActive((value) => Math.max(value - 1, 0));
            return true;
          }
          if ((event.key === 'Enter' || event.key === 'Tab') && items.length > 0) {
            const chosen = items[Math.min(slashActiveRef.current, items.length - 1)];
            if (chosen) {
              event.preventDefault();
              insertSlashRef.current(chosen, activeSlash);
              return true;
            }
          }
        }

        const mod = event.metaKey || event.ctrlKey;
        if (!mod || event.altKey) return false;
        const key = event.key.toLowerCase();
        const instance = editorRef.current;
        if (key === 'k' && !event.shiftKey) {
          event.preventDefault();
          setLinkOpen(true);
          return true;
        }
        if (
          key === 'z' &&
          !event.shiftKey &&
          instance &&
          !instance.can().undo() &&
          historyRef.current.canUndo
        ) {
          event.preventDefault();
          historyRef.current.onUndo();
          return true;
        }
        if (
          ((key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey)) &&
          instance &&
          !instance.can().redo() &&
          historyRef.current.canRedo
        ) {
          event.preventDefault();
          historyRef.current.onRedo();
          return true;
        }
        return false;
      },
    },
    onSelectionUpdate: ({ editor: current }) => {
      setTick((value) => value + 1);
      const next = slashQueryAt(current.state);
      if (!next) {
        dismissedSlashRef.current = null;
        setSlash(null);
      } else if (dismissedSlashRef.current !== next.from) {
        setSlash((prev) => {
          if (prev?.from !== next.from || prev?.query !== next.query) setSlashActive(0);
          return next;
        });
      }
    },
    onUpdate: ({ editor: current }) => {
      setTick((value) => value + 1);
      const nextSlash = slashQueryAt(current.state);
      if (!nextSlash) {
        dismissedSlashRef.current = null;
        setSlash(null);
      } else if (dismissedSlashRef.current !== nextSlash.from) {
        setSlash((prev) => {
          if (prev?.from !== nextSlash.from || prev?.query !== nextSlash.query) setSlashActive(0);
          return nextSlash;
        });
      }
      if (suppressRef.current || !openedRef.current) return;
      pendingRef.current = true;
      clearPendingTimer();
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        runSaveRef.current();
      }, SAVE_DELAY_MS);
    },
  });
  editorRef.current = editor;

  runSaveRef.current = () => {
    clearPendingTimer();
    const opened = openedRef.current;
    if (!editor || editor.isDestroyed || !opened) return true;
    if (!pendingRef.current) return !refusalRef.current;
    pendingRef.current = false;
    const saved = savePage(opened, editor.state.doc);
    if (!saved.ok) {
      refusalRef.current = true;
      setRefusal({ block: saved.block });
      return false;
    }
    refusalRef.current = false;
    setRefusal(null);
    const full = joinHeadAndBody(headRef.current, saved.text);
    lastBodyRef.current = saved.text;
    if (full !== lastEmittedRef.current) {
      lastEmittedRef.current = full;
      commitRef.current(full, 'visual');
    }
    return true;
  };

  useImperativeHandle(ref, () => ({
    flush: () => runSaveRef.current(),
  }));

  useEffect(() => () => clearPendingTimer(), [clearPendingTimer]);

  /** Loads `body` into Tiptap without firing a save or recording an empty-doc undo step. */
  const loadBody = useCallback(
    (body: string) => {
      if (!editor || editor.isDestroyed) return;
      clearPendingTimer();
      pendingRef.current = false;
      dismissedSlashRef.current = null;
      setSlash(null);
      setInsertOpen(false);
      try {
        const opened = openPage(body, format, editor.schema);
        openedRef.current = opened;
        lastBodyRef.current = body;
        refusalRef.current = false;
        setOpenedState(opened);
        setSyntaxError(null);
        setRefusal(null);
        suppressRef.current = true;
        try {
          // Reset state cleanly so old ProseMirror history cannot resurrect blocks into a new doc.
          const freshState = EditorState.create({ doc: opened.doc, plugins: editor.state.plugins });
          const positioned = freshState.apply(
            freshState.tr
              .setSelection(Selection.near(freshState.doc.resolve(0)))
              .setMeta('addToHistory', false),
          );
          editor.view.updateState(positioned);
        } finally {
          suppressRef.current = false;
        }
      } catch (error) {
        openedRef.current = null;
        refusalRef.current = false;
        setOpenedState(null);
        setRefusal(null);
        if (error instanceof PageSyntaxError) {
          const headLines = (headRef.current.match(/\r\n|\n|\r/g) ?? []).length;
          setSyntaxError({
            message: error.message,
            line: error.line === null ? null : error.line + headLines,
          });
        } else {
          setSyntaxError({ message: (error as Error).message, line: null });
        }
      }
    },
    [editor, format, clearPendingTimer],
  );

  // Initial load once the editor instance is ready.
  const loadedOnceRef = useRef(false);
  useEffect(() => {
    if (!editor || loadedOnceRef.current) return;
    loadedOnceRef.current = true;
    const parts = splitHeadParts(text);
    headRef.current = parts.bom + parts.frontMatter;
    lastEmittedRef.current = text;
    loadBody(parts.body);
  }, [editor, loadBody, text]);

  // Keep Tiptap synced when Write view, Metadata, Discard, SVG upload, or cross-view undo changes `text`.
  useEffect(() => {
    if (!editor || !loadedOnceRef.current) return;
    if (text === lastEmittedRef.current) return;
    const parts = splitHeadParts(text);
    headRef.current = parts.bom + parts.frontMatter;
    lastEmittedRef.current = text;
    if (openedRef.current && !pendingRef.current && !refusalRef.current && parts.body === lastBodyRef.current)
      return;
    loadBody(parts.body);
  }, [editor, loadBody, text]);

  const insertSnippet = useCallback(
    (item: InsertItem, slashRange?: SlashQuery) => {
      const opened = openedRef.current;
      if (!editor || !opened) return;
      const nodes = snippetToNodes(item.text, opened, editor.schema);
      if (!nodes) return;
      const { state } = editor;
      const tr = state.tr;

      if (slashRange) {
        const onlyInline = nodes.length === 1 && nodes[0]!.type.name === 'paragraph';
        tr.delete(slashRange.from, slashRange.to);
        const block = blockAtPos(tr.doc, Math.min(slashRange.from, tr.doc.content.size));
        const emptied = Boolean(
          block && block.node.type.name === 'paragraph' && block.node.content.size === 0,
        );
        if (onlyInline && !emptied) {
          tr.insert(slashRange.from, nodes[0]!.content);
        } else if (block && emptied) {
          tr.replaceWith(block.from, block.to, nodes);
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(block.from + 1, tr.doc.content.size))));
        } else if (block) {
          tr.insert(block.to, nodes);
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(block.to + 1, tr.doc.content.size))));
        }
        setSlash(null);
      } else {
        const block = blockAtPos(state.doc, state.selection.from, true);
        if (block && block.node.type.name === 'paragraph' && block.node.content.size === 0) {
          tr.replaceWith(block.from, block.to, nodes);
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(block.from + 1, tr.doc.content.size))));
        } else if (block) {
          tr.insert(block.to, nodes);
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(block.to + 1, tr.doc.content.size))));
        } else {
          const end = tr.doc.content.size;
          tr.insert(end, nodes);
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(end + 1, tr.doc.content.size))));
        }
      }

      editor.view.dispatch(tr.scrollIntoView());
      editor.view.focus();
    },
    [editor],
  );
  insertSlashRef.current = insertSnippet;

  const head = splitHeadParts(text);
  const meta = useMemo(
    () => (head.isYaml ? readFrontMatter(head.frontMatter) : null),
    [head.isYaml, head.frontMatter],
  );
  const [tagsDraft, setTagsDraft] = useState(meta?.tags ?? '');
  const lastTagsRef = useRef(meta?.tags ?? '');
  if (meta && meta.tags !== lastTagsRef.current) {
    lastTagsRef.current = meta.tags;
    setTagsDraft(meta.tags);
  }

  const updateMeta = (key: 'title' | 'description' | 'tags', value: string) => {
    const saved = runSaveRef.current();
    const parts = splitHeadParts(lastEmittedRef.current);
    if (!parts.isYaml) return;
    const fields =
      key === 'tags'
        ? {
            tags: value
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean),
          }
        : { [key]: value };
    if (key === 'tags') {
      setTagsDraft(value);
      lastTagsRef.current = (fields.tags as string[]).join(', ');
    }
    let nextFull: string;
    if (parts.frontMatter === '') {
      const eol = dominantEol(parts.body);
      const created = setFrontMatter('', fields).replace(/\n/g, eol);
      nextFull = parts.bom + created + parts.body;
    } else {
      nextFull = parts.bom + setFrontMatter(parts.frontMatter, fields) + parts.body;
    }
    const changed = nextFull !== lastEmittedRef.current;
    const nextParts = splitHeadParts(nextFull);
    headRef.current = nextParts.bom + nextParts.frontMatter;
    lastEmittedRef.current = nextFull;
    // Only reset Tiptap's local undo stack when the body is cleanly saved and metadata changed,
    // so a refused visual edit keeps its undo step and no-op keystrokes keep local history.
    if (saved && !refusalRef.current && changed && editor && !editor.isDestroyed) {
      suppressRef.current = true;
      try {
        const reset = EditorState.create({
          doc: editor.state.doc,
          selection: editor.state.selection,
          plugins: editor.state.plugins,
        });
        editor.view.updateState(reset);
      } finally {
        suppressRef.current = false;
      }
    }
    commitRef.current(nextFull, 'meta');
  };

  const handleShowInWrite = useCallback(
    (rawSource: string, pos: number | undefined) => {
      runSaveRef.current();
      const body = lastBodyRef.current;
      const base = lastEmittedRef.current.endsWith(body)
        ? lastEmittedRef.current.length - body.length
        : headRef.current.length;
      // When the body matches the originally opened snapshot, prefer the exact parsed offset.
      const opened = openedRef.current;
      if (opened && pos !== undefined && body === opened.source && editor && !editor.isDestroyed) {
        let index = 0;
        let matchIndex = -1;
        editor.state.doc.descendants((node, at) => {
          if (node.type.name === 'sourceBlock' && node.attrs.source === rawSource) {
            if (at === pos) matchIndex = index;
            index += 1;
          }
        });
        let seen = 0;
        for (const [node, place] of opened.places) {
          if (node.type.name === 'sourceBlock' && node.attrs.source === rawSource) {
            if (seen === matchIndex) {
              onEditAsText(base + place.from, base + place.to);
              return;
            }
            seen += 1;
          }
        }
      }
      const found = body.indexOf(rawSource);
      if (found !== -1) {
        onEditAsText(base + found, base + found + rawSource.length);
        return;
      }
      const firstLine = rawSource
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
      const lineAt = firstLine ? body.indexOf(firstLine) : -1;
      if (lineAt !== -1 && firstLine) {
        onEditAsText(base + lineAt, base + lineAt + firstLine.length);
        return;
      }
      onEditAsText(base, base);
    },
    [editor, onEditAsText],
  );

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const onFocusOut = (event: FocusEvent) => {
      if (!node.contains(event.relatedTarget as Node | null)) runSaveRef.current();
    };
    node.addEventListener('focusout', onFocusOut);
    return () => node.removeEventListener('focusout', onFocusOut);
  }, []);

  const localCanUndo = Boolean(editor?.can().undo());
  const localCanRedo = Boolean(editor?.can().redo());

  const handleUndo = () => {
    if (editor?.can().undo()) {
      editor.chain().focus().undo().run();
      return;
    }
    onUndo();
  };

  const handleRedo = () => {
    if (editor?.can().redo()) {
      editor.chain().focus().redo().run();
      return;
    }
    onRedo();
  };

  const nodeContext = useMemo(
    () => ({ page: openedState, onShowInWrite: handleShowInWrite }),
    [openedState, handleShowInWrite],
  );

  return (
    <VisualNodeContext.Provider value={nodeContext}>
      <div ref={containerRef} className="st-visual st-ve">
        {editor && !syntaxError && (
          <>
            <VisualToolbar
              editor={editor}
              canUndo={localCanUndo || canUndo}
              canRedo={localCanRedo || canRedo}
              insertOpen={insertOpen}
              onToggleInsert={() => setInsertOpen((value) => !value)}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onOpenLink={() => setLinkOpen(true)}
            />
            <TableBar editor={editor} />
          </>
        )}

        <div className="st-ve-body">
          {insertOpen && !syntaxError && (
            <InsertListbox
              onClose={() => {
                setInsertOpen(false);
                queueMicrotask(() =>
                  containerRef.current
                    ?.querySelector<HTMLButtonElement>('[aria-label="Insert block or component"]')
                    ?.focus(),
                );
              }}
              onSelect={(item) => {
                setInsertOpen(false);
                insertSnippet(item);
              }}
            />
          )}
          {slash && !syntaxError && (
            <SlashMenu
              items={slashItems}
              active={Math.min(slashActive, Math.max(0, slashItems.length - 1))}
              onHover={setSlashActive}
              onSelect={(item) => insertSnippet(item, slash)}
            />
          )}

          <div className="st-visual-scroll st-ve-scroll">
            <section className="st-visual-meta" aria-label="Page metadata">
              <h2 className="st-visual-heading">Metadata</h2>
              {head.isYaml && meta ? (
                <>
                  <TextField
                    label="Title"
                    value={meta.title}
                    onChange={(event) => updateMeta('title', event.target.value)}
                  />
                  <TextField
                    label="Description"
                    value={meta.description}
                    onChange={(event) => updateMeta('description', event.target.value)}
                  />
                  <TextField
                    label="Tags"
                    hint="Separated by commas."
                    value={tagsDraft}
                    onChange={(event) => updateMeta('tags', event.target.value)}
                    onBlur={() => setTagsDraft(meta.tags)}
                  />
                </>
              ) : (
                <p className="ds-muted t-small">
                  This page uses non-YAML front matter. Edit it in Write view so nothing is rewritten.
                </p>
              )}
            </section>

            {syntaxError && (
              <Callout tone="warning">
                <p>
                  This page could not be opened visually because of a syntax issue
                  {syntaxError.line ? ` on line ${syntaxError.line}` : ''}: {syntaxError.message}
                </p>
                <div className="st-ve-callout-actions">
                  <Button
                    variant="secondary"
                    small
                    onClick={() => onEditAsText(0, 0, syntaxError.line ?? undefined)}
                  >
                    Open in Write
                  </Button>
                </div>
              </Callout>
            )}

            {refusal && (
              <Callout tone="warning">
                <p>
                  That change was not saved because it could not be written back safely without altering other
                  text (block {refusal.block + 1}). Your file is unchanged.
                </p>
                <div className="st-ve-callout-actions">
                  <Button
                    variant="secondary"
                    small
                    onClick={() => {
                      editor?.chain().focus().undo().run();
                      refusalRef.current = false;
                      setRefusal(null);
                    }}
                  >
                    Undo last visual change
                  </Button>
                  <Button variant="ghost" small onClick={() => onEditAsText(0, 0)}>
                    Open in Write
                  </Button>
                </div>
              </Callout>
            )}

            {!syntaxError && (
              <div className="st-ve-surface">
                <EditorContent editor={editor} />
              </div>
            )}

            <p className="st-ve-hint ds-muted t-small">
              Type <code>/</code> at the start of a line to insert a block or component.
            </p>
          </div>
        </div>

        {linkOpen && editor && (
          <LinkDialog
            initialHref={String(editor.getAttributes('link').href ?? '')}
            hasLink={editor.isActive('link')}
            onApply={(href) => {
              if (editor.state.selection.empty && !editor.isActive('link')) {
                editor
                  .chain()
                  .focus()
                  .insertContent({
                    type: 'text',
                    text: href,
                    marks: [{ type: 'link', attrs: { href } }],
                  })
                  .run();
              } else {
                editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
              }
            }}
            onRemove={() => editor.chain().focus().extendMarkRange('link').unsetLink().run()}
            onClose={() => {
              setLinkOpen(false);
              editor.view.focus();
            }}
          />
        )}
      </div>
    </VisualNodeContext.Provider>
  );
}

export default VisualEditor;
