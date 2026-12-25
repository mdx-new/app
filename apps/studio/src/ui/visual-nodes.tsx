/**
 * Custom Tiptap views for MDX.new's page elements.
 *
 * Protected blocks and inline expressions show their source safely and let writers edit them
 * behind a syntax check. Pictures display their address without calling external sites. All
 * styling lives in `studio.css` so the dashboard's strict `style-src 'self'` policy holds.
 */
import {
  ALERT_KINDS,
  Alert,
  Component,
  InlineSource,
  type Opened,
  Picture,
  PlainCodeBlock,
  PlainListItem,
  readOpeningTag,
  SourceBlock,
  setTagBool,
  setTagText,
  tagBool,
  tagText,
} from '@mdxnew/editor';
import { TextSelection } from '@tiptap/pm/state';
import { NodeViewContent, type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import {
  createContext,
  type KeyboardEvent as ReactKeyboardEvent,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from './button.tsx';
import { Dialog } from './dialog.tsx';
import { SelectField, TextField } from './field.tsx';
import { Icon } from './icon.tsx';
import {
  componentSpec,
  deleteBlockAtPos,
  labelForSource,
  moveSiblingBlock,
  safeLinkError,
  summarizeTagProps,
  validateInlineSource,
  validateSourceBlock,
} from './visual-helpers.ts';

export interface VisualNodeContextValue {
  page: Opened | null;
  onShowInWrite(source: string, pos: number | undefined): void;
}

export const VisualNodeContext = createContext<VisualNodeContextValue>({
  page: null,
  onShowInWrite: () => {},
});

/** Stops ProseMirror from stealing keystrokes or clicks inside node chrome controls. */
function stopNodeEvent({ event }: { event: Event }): boolean {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-node-chrome="true"]')) return true;
  return /^(INPUT|TEXTAREA|SELECT|BUTTON|OPTION)$/.test(target.tagName.toUpperCase());
}

function useBlockActions(props: NodeViewProps) {
  const move = (step: -1 | 1) => {
    const pos = props.getPos();
    if (pos === undefined) return;
    const tr = moveSiblingBlock(props.editor.state, pos, step);
    if (tr) props.editor.view.dispatch(tr);
  };
  const remove = () => {
    const pos = props.getPos();
    if (pos === undefined) return;
    const tr = deleteBlockAtPos(props.editor.state, pos);
    if (tr) props.editor.view.dispatch(tr);
  };
  return { move, remove };
}

function SourceBlockView(props: NodeViewProps) {
  const { page, onShowInWrite } = useContext(VisualNodeContext);
  const { move, remove } = useBlockActions(props);
  const raw = String(props.node.attrs.source ?? '');
  const label = labelForSource(raw);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(raw);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const openEditor = () => {
    setDraft(raw);
    setError(null);
    setEditing(true);
  };

  const apply = () => {
    if (draft === raw) {
      setEditing(false);
      return;
    }
    if (!page) {
      setError('Cannot validate source while the page is reloading.');
      return;
    }
    const checked = validateSourceBlock(draft, page, props.editor.schema);
    if (!checked.ok) {
      setError(checked.line ? `Line ${checked.line}: ${checked.error}` : checked.error);
      return;
    }
    if (checked.verbatim) {
      props.updateAttributes({ source: draft });
      setEditing(false);
      setError(null);
      return;
    }
    const pos = props.getPos();
    if (pos === undefined) return;
    const tr = props.editor.state.tr.replaceWith(pos, pos + props.node.nodeSize, checked.nodes);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size))));
    props.editor.view.dispatch(tr.scrollIntoView());
    setEditing(false);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setEditing(false);
      setError(null);
    } else if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      apply();
    }
  };

  return (
    <NodeViewWrapper className="st-ve-protected" contentEditable={false} data-node-chrome="true">
      <div className="st-ve-node-head">
        <span className="st-ve-node-kind">
          <Icon name="lock" small />
          {label}
        </span>
        <div className="st-ve-node-actions">
          {!editing && (
            <Button
              variant="ghost"
              small
              icon="pencil"
              onClick={openEditor}
              aria-label={`Edit ${label.toLowerCase()} source`}
            >
              Edit source
            </Button>
          )}
          <Button
            variant="ghost"
            small
            icon="file-text"
            className="ds-btn--icon"
            aria-label={`Show ${label.toLowerCase()} in Write view`}
            title="Show in Write view"
            onClick={() => onShowInWrite(raw, props.getPos())}
          />
          <Button
            variant="ghost"
            small
            icon="chevron-up"
            className="ds-btn--icon"
            aria-label={`Move ${label.toLowerCase()} up`}
            onClick={() => move(-1)}
          />
          <Button
            variant="ghost"
            small
            icon="chevron-down"
            className="ds-btn--icon"
            aria-label={`Move ${label.toLowerCase()} down`}
            onClick={() => move(1)}
          />
          <Button
            variant="ghost"
            small
            icon="trash"
            className="ds-btn--icon"
            aria-label={`Delete ${label.toLowerCase()}`}
            onClick={remove}
          />
        </div>
      </div>
      {editing ? (
        <div className="st-ve-source-edit">
          <textarea
            ref={inputRef}
            className="st-visual-area st-ve-source-input"
            aria-label={`Source for ${label.toLowerCase()}`}
            value={draft}
            rows={Math.min(Math.max(draft.split('\n').length + 1, 3), 16)}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
            onKeyDown={onKeyDown}
          />
          {error && (
            <p className="ds-error" role="alert">
              {error}
            </p>
          )}
          <div className="st-ve-source-buttons">
            <Button variant="primary" small onClick={apply}>
              Apply
            </Button>
            <Button
              variant="ghost"
              small
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <pre className="st-visual-source">{raw}</pre>
      )}
    </NodeViewWrapper>
  );
}

function InlineSourceView(props: NodeViewProps) {
  const { page } = useContext(VisualNodeContext);
  const raw = String(props.node.attrs.source ?? '');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(raw);
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    if (draft === raw) {
      setOpen(false);
      return;
    }
    if (!page) {
      setError('Cannot validate source while the page is reloading.');
      return;
    }
    const pos = props.getPos();
    let inlineContext: 'paragraph' | 'heading' | 'cell' = 'paragraph';
    if (pos !== undefined) {
      const $pos = props.editor.state.doc.resolve(pos);
      if ($pos.parent.type.name === 'heading') {
        inlineContext = 'heading';
      } else {
        for (let depth = $pos.depth; depth > 0; depth--) {
          const name = $pos.node(depth).type.name;
          if (name === 'tableCell' || name === 'tableHeader') inlineContext = 'cell';
        }
      }
    }
    const check = validateInlineSource(draft, page, props.editor.schema, inlineContext);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (check.verbatim) {
      props.updateAttributes({ source: draft });
    } else if (pos !== undefined) {
      const tr = props.editor.state.tr.replaceWith(pos, pos + props.node.nodeSize, check.content);
      props.editor.view.dispatch(tr.scrollIntoView());
    }
    setOpen(false);
  };

  return (
    <NodeViewWrapper as="span" className="st-ve-inline-wrap" contentEditable={false} data-node-chrome="true">
      <button
        type="button"
        className="st-ve-inline-chip"
        aria-label={`Edit protected inline source: ${raw}`}
        title="Protected inline source — click to edit"
        onClick={() => {
          setDraft(raw);
          setError(null);
          setOpen(true);
        }}
      >
        {raw}
      </button>
      {open && (
        <Dialog title="Edit inline source" action="Apply" onClose={() => setOpen(false)} onAction={apply}>
          <TextField
            label="Source"
            value={draft}
            className="ds-input ds-input--mono"
            error={error ?? undefined}
            autoFocus
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
          />
          <p className="ds-hint">
            This piece stays as source so expressions, tags, and IDs are never damaged.
          </p>
          <Button
            variant="danger"
            small
            onClick={() => {
              props.deleteNode();
              setOpen(false);
            }}
          >
            Remove
          </Button>
        </Dialog>
      )}
    </NodeViewWrapper>
  );
}

function PictureView(props: NodeViewProps) {
  const src = String(props.node.attrs.src ?? '');
  const alt = String(props.node.attrs.alt ?? '');
  const title =
    props.node.attrs.title === null || props.node.attrs.title === undefined
      ? ''
      : String(props.node.attrs.title);
  const [open, setOpen] = useState(false);
  const [draftSrc, setDraftSrc] = useState(src);
  const [draftAlt, setDraftAlt] = useState(alt);
  const [draftTitle, setDraftTitle] = useState(title);
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    const urlError = safeLinkError(draftSrc, { allowMailto: false });
    if (urlError) {
      setError(urlError);
      return;
    }
    props.updateAttributes({
      src: draftSrc.trim(),
      alt: draftAlt,
      title: draftTitle === '' ? null : draftTitle,
    });
    setOpen(false);
  };

  return (
    <NodeViewWrapper as="span" className="st-ve-inline-wrap" contentEditable={false} data-node-chrome="true">
      <button
        type="button"
        className="st-ve-picture"
        aria-label={`Edit image ${alt || src}`}
        title="Images are not fetched while editing. Click to edit details."
        onClick={() => {
          setDraftSrc(src);
          setDraftAlt(alt);
          setDraftTitle(title);
          setError(null);
          setOpen(true);
        }}
      >
        <Icon name="image" small />
        <span className="st-ve-picture-label">{alt || 'Image'}</span>
        <span className="st-ve-picture-src">{src}</span>
      </button>
      {open && (
        <Dialog title="Edit image" action="Apply" onClose={() => setOpen(false)} onAction={apply}>
          <TextField
            label="Address or path"
            value={draftSrc}
            className="ds-input ds-input--mono"
            error={error ?? undefined}
            autoFocus
            onChange={(event) => {
              setDraftSrc(event.target.value);
              setError(null);
            }}
          />
          <TextField
            label="Alt text"
            hint="Describes the image for readers who cannot see it."
            value={draftAlt}
            onChange={(event) => setDraftAlt(event.target.value)}
          />
          <TextField
            label="Title (optional)"
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
          />
          <p className="ds-hint">
            Preview shows the rendered image without loading external files in the editor.
          </p>
          <Button
            variant="danger"
            small
            onClick={() => {
              props.deleteNode();
              setOpen(false);
            }}
          >
            Remove image
          </Button>
        </Dialog>
      )}
    </NodeViewWrapper>
  );
}

function ComponentSettingsDialog({
  name,
  openTag,
  onApply,
  onClose,
  onShowInWrite,
}: {
  name: string;
  openTag: string;
  onApply(nextOpen: string): void;
  onClose(): void;
  onShowInWrite(): void;
}) {
  const [draft, setDraft] = useState(openTag);
  const parsed = readOpeningTag(draft);
  const info = componentSpec(name);
  const entries = info ? Object.entries(info.spec.props) : [];

  return (
    <Dialog
      title={`${name} settings`}
      action="Apply"
      onClose={onClose}
      onAction={() => {
        onApply(draft);
        onClose();
      }}
    >
      {info && <p className="ds-muted t-small">{info.spec.description}</p>}
      {!parsed ? (
        <>
          <p className="ds-error">This opening tag uses syntax the form cannot edit safely.</p>
          <Button
            variant="secondary"
            small
            onClick={() => {
              onClose();
              onShowInWrite();
            }}
          >
            Edit in Write view
          </Button>
        </>
      ) : entries.length === 0 ? (
        <p className="ds-muted t-small">This component has no settings.</p>
      ) : (
        entries.map(([prop, kind]) => {
          if (kind === 'boolean') {
            const current = tagBool(draft, prop);
            if (current === null) {
              return (
                <TextField
                  key={prop}
                  label={prop}
                  value="{code}"
                  disabled
                  hint="Set by code. Edit this in Write view."
                />
              );
            }
            return (
              <label key={prop} className="st-check">
                <input
                  type="checkbox"
                  checked={current}
                  onChange={(event) => setDraft((prev) => setTagBool(prev, prop, event.target.checked))}
                />
                <span>{prop}</span>
              </label>
            );
          }
          if (kind === 'number') {
            return (
              <TextField
                key={prop}
                label={prop}
                value={tagText(draft, prop) ?? '{number}'}
                disabled
                hint="Set as a number expression in Write view (for example, cols={2})."
              />
            );
          }
          const current = tagText(draft, prop);
          if (current === null) {
            return (
              <TextField
                key={prop}
                label={prop}
                value="{code}"
                disabled
                hint="Set by code. Edit this in Write view."
              />
            );
          }
          if (Array.isArray(kind)) {
            const unknown = current !== '' && !kind.includes(current);
            return (
              <SelectField
                key={prop}
                label={prop}
                value={current}
                onChange={(event) => setDraft((prev) => setTagText(prev, prop, event.target.value))}
              >
                <option value="">Default</option>
                {unknown && <option value={current}>{current}</option>}
                {kind.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </SelectField>
            );
          }
          return (
            <TextField
              key={prop}
              label={prop}
              value={current}
              onChange={(event) => setDraft((prev) => setTagText(prev, prop, event.target.value))}
            />
          );
        })
      )}
    </Dialog>
  );
}

function ComponentView(props: NodeViewProps) {
  const { onShowInWrite } = useContext(VisualNodeContext);
  const { move, remove } = useBlockActions(props);
  const name = String(props.node.attrs.name ?? 'Component');
  const openTag = String(props.node.attrs.open ?? '');
  const parsed = readOpeningTag(openTag);
  const summary = parsed ? summarizeTagProps(parsed.settings) : '';
  const hasProps = Boolean(componentSpec(name) && Object.keys(componentSpec(name)!.spec.props).length > 0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <NodeViewWrapper className="st-ve-component" data-component-name={name}>
      <div className="st-ve-node-head" contentEditable={false} data-node-chrome="true">
        <span className="st-ve-node-kind">
          <Icon name="component" small />
          <strong>{name}</strong>
          {summary && <span className="st-ve-node-summary">{summary}</span>}
        </span>
        <div className="st-ve-node-actions">
          {hasProps && (
            <Button
              variant="ghost"
              small
              icon="sliders"
              className="ds-btn--icon"
              aria-label={`${name} settings`}
              title={`${name} settings`}
              onClick={() => setSettingsOpen(true)}
            />
          )}
          <Button
            variant="ghost"
            small
            icon="chevron-up"
            className="ds-btn--icon"
            aria-label={`Move ${name} up`}
            onClick={() => move(-1)}
          />
          <Button
            variant="ghost"
            small
            icon="chevron-down"
            className="ds-btn--icon"
            aria-label={`Move ${name} down`}
            onClick={() => move(1)}
          />
          <Button
            variant="ghost"
            small
            icon="trash"
            className="ds-btn--icon"
            aria-label={`Delete ${name}`}
            onClick={remove}
          />
        </div>
      </div>
      <NodeViewContent className="st-ve-component-body" />
      {settingsOpen && (
        <ComponentSettingsDialog
          name={name}
          openTag={openTag}
          onApply={(nextOpen) => {
            if (nextOpen !== openTag) props.updateAttributes({ open: nextOpen });
          }}
          onClose={() => setSettingsOpen(false)}
          onShowInWrite={() => onShowInWrite(openTag, props.getPos())}
        />
      )}
    </NodeViewWrapper>
  );
}

function AlertView(props: NodeViewProps) {
  const { move, remove } = useBlockActions(props);
  const kind = String(props.node.attrs.kind ?? 'NOTE');
  return (
    <NodeViewWrapper className="st-ve-alert" data-alert-kind={kind}>
      <div className="st-ve-node-head" contentEditable={false} data-node-chrome="true">
        <span className="st-ve-node-kind">
          <Icon name="alert" small />
          <select
            className="ds-select st-ve-mini-select"
            aria-label="Callout type"
            value={kind}
            onChange={(event) => props.updateAttributes({ kind: event.target.value })}
          >
            {ALERT_KINDS.map((option) => (
              <option key={option} value={option}>
                {option[0] + option.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </span>
        <div className="st-ve-node-actions">
          <Button
            variant="ghost"
            small
            icon="chevron-up"
            className="ds-btn--icon"
            aria-label="Move callout up"
            onClick={() => move(-1)}
          />
          <Button
            variant="ghost"
            small
            icon="chevron-down"
            className="ds-btn--icon"
            aria-label="Move callout down"
            onClick={() => move(1)}
          />
          <Button
            variant="ghost"
            small
            icon="trash"
            className="ds-btn--icon"
            aria-label="Delete callout"
            onClick={remove}
          />
        </div>
      </div>
      <NodeViewContent className="st-ve-alert-body" />
    </NodeViewWrapper>
  );
}

function CodeBlockView(props: NodeViewProps) {
  const { move, remove } = useBlockActions(props);
  const info = String(props.node.attrs.info ?? '');
  return (
    <NodeViewWrapper className="st-ve-code">
      <div className="st-ve-node-head" contentEditable={false} data-node-chrome="true">
        <span className="st-ve-node-kind">
          <Icon name="terminal" small />
          <input
            type="text"
            className="ds-input ds-input--mono st-ve-code-info"
            aria-label="Code language and label"
            placeholder="Language (e.g. ts)"
            value={info}
            onChange={(event) => props.updateAttributes({ info: event.target.value })}
          />
        </span>
        <div className="st-ve-node-actions">
          <Button
            variant="ghost"
            small
            icon="chevron-up"
            className="ds-btn--icon"
            aria-label="Move code block up"
            onClick={() => move(-1)}
          />
          <Button
            variant="ghost"
            small
            icon="chevron-down"
            className="ds-btn--icon"
            aria-label="Move code block down"
            onClick={() => move(1)}
          />
          <Button
            variant="ghost"
            small
            icon="trash"
            className="ds-btn--icon"
            aria-label="Delete code block"
            onClick={remove}
          />
        </div>
      </div>
      <pre className="st-ve-code-pre">
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

function ListItemView(props: NodeViewProps) {
  const checked = props.node.attrs.checked as boolean | null;
  if (checked === null || checked === undefined) {
    return (
      <NodeViewWrapper as="li">
        <NodeViewContent />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="li" className="st-ve-task-item" data-checked={String(checked)}>
      <span className="st-ve-task-box" contentEditable={false} data-node-chrome="true">
        <input
          type="checkbox"
          checked={checked}
          aria-label={checked ? 'Mark task incomplete' : 'Mark task complete'}
          onChange={(event) => props.updateAttributes({ checked: event.target.checked })}
        />
      </span>
      <NodeViewContent className="st-ve-task-body" />
    </NodeViewWrapper>
  );
}

/** Builds the dashboard's React-rendered versions of `@mdxnew/editor`'s custom nodes. */
export function studioOwnNodes() {
  return {
    sourceBlock: SourceBlock.extend({
      addNodeView() {
        return ReactNodeViewRenderer(SourceBlockView, { stopEvent: stopNodeEvent });
      },
    }),
    inlineSource: InlineSource.extend({
      addNodeView() {
        return ReactNodeViewRenderer(InlineSourceView, { as: 'span', stopEvent: stopNodeEvent });
      },
    }),
    picture: Picture.extend({
      addNodeView() {
        return ReactNodeViewRenderer(PictureView, { as: 'span', stopEvent: stopNodeEvent });
      },
    }),
    component: Component.extend({
      addNodeView() {
        return ReactNodeViewRenderer(ComponentView, { stopEvent: stopNodeEvent });
      },
    }),
    alert: Alert.extend({
      addNodeView() {
        return ReactNodeViewRenderer(AlertView, { stopEvent: stopNodeEvent });
      },
    }),
    codeBlock: PlainCodeBlock.extend({
      addNodeView() {
        return ReactNodeViewRenderer(CodeBlockView, { stopEvent: stopNodeEvent });
      },
    }),
    listItem: PlainListItem.extend({
      addNodeView() {
        return ReactNodeViewRenderer(ListItemView, { as: 'li', stopEvent: stopNodeEvent });
      },
    }),
  };
}
