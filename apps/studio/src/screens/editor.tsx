/**
 * Edits one page: the file on the left, the visual blocks in the middle, the page as
 * readers would see it on the right. Saving does not publish. It proposes a change, which
 * is reviewed under Changes.
 */
import type { PagePreview, PageSource, PageTemplateKind } from '@mdxnew/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  lazy,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { api } from '../api.ts';
import { keys } from '../data.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { TextField } from '../ui/field.tsx';
import { appendBlockSafely, preserveLineEndings, rawOffsetToTextareaOffset } from '../ui/line-endings.ts';
import { MarkdownToolbar } from '../ui/markdown.tsx';
import { Page } from '../ui/page.tsx';
import {
  createHistory,
  type EditOrigin,
  recordHistory,
  redoHistory,
  undoHistory,
} from '../ui/page-history.ts';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import type { VisualEditorHandle } from '../ui/visual-editor.tsx';
import { NeedsRole, useProject } from './project.tsx';

const LazyVisualEditor = lazy(() => import('../ui/visual-editor.tsx'));

/**
 * The page editor, reached from Pages or from a "New page" dialog. Everything
 * it needs is in the address (`route`, `version`, and for a new page `create`,
 * `title`, `template`), so a half-written page can be bookmarked and reloaded;
 * it is remounted on a different file or commit so a draft never applies to
 * the wrong one.
 */
export function EditorScreen() {
  const { project, can } = useProject();
  const { route, version, create, title, template } = useSearch({ strict: false }) as {
    route?: string;
    version?: string;
    create?: boolean;
    title?: string;
    template?: PageTemplateKind;
  };
  const creating = Boolean(create);
  const source = useQuery({
    queryKey: [
      ...keys.project(project.id),
      creating ? 'new-source' : 'source',
      route,
      version,
      title,
      template,
    ],
    queryFn: () =>
      creating
        ? api.get<PageSource>(
            `/projects/${project.id}/source/new?${new URLSearchParams({
              route: route!,
              title: title || 'New page',
              template: template || 'blank',
              ...(version && { version }),
            })}`,
          )
        : api.get<PageSource>(
            `/projects/${project.id}/source?${new URLSearchParams({ route: route!, ...(version && { version }) })}`,
          ),
    enabled: Boolean(route) && can('reviewer'),
    // The text being edited must not change underneath the writer; reopening fetches afresh.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

  if (!can('reviewer')) return <NeedsRole needed="reviewer" />;
  if (!route || source.error) {
    return (
      <Page title={creating ? 'New page' : 'Edit page'} narrow>
        <Empty
          title={
            route
              ? creating
                ? 'This page cannot be created here'
                : 'This page cannot be edited here'
              : 'Choose a page first'
          }
          actions={
            <>
              <Link
                className="ds-btn ds-btn--secondary"
                to="/projects/$projectId/pages"
                params={{ projectId: project.id }}
              >
                See all pages
              </Link>
              <Link
                className="ds-btn ds-btn--ghost"
                to="/projects/$projectId/repository"
                params={{ projectId: project.id }}
              >
                Repository settings
              </Link>
            </>
          }
        >
          {source.error?.message ?? 'Open Pages and choose Edit beside the one you want to change.'}
        </Empty>
      </Page>
    );
  }
  return (
    <Loaded query={source}>
      {(data) => (
        <Editor
          key={`${creating ? 'new:' : ''}${data.path}@${data.commit}`}
          source={data}
          creating={creating}
        />
      )}
    </Loaded>
  );
}

/** What is typed is kept on this device, with exact snapshots for undo and redo across views. */
function useDraft(key: string, original: string) {
  const [stored] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as { base: string; text: string } | null;
    } catch {
      return null;
    }
  });
  const [history, setHistory] = useState(() =>
    createHistory(stored && stored.text !== original ? stored.text : original),
  );
  const text = history.present;

  useEffect(() => {
    try {
      if (text === original) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify({ base: original, text }));
    } catch {
      // A private window may refuse; the text is still on the screen.
    }
  }, [key, original, text]);

  const setText = useCallback((next: string, origin: EditOrigin = 'other') => {
    setHistory((prev) => recordHistory(prev, next, origin));
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => undoHistory(prev) ?? prev);
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => redoHistory(prev) ?? prev);
  }, []);

  return {
    text,
    setText,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    restored: Boolean(stored && stored.text !== original),
    /** True when the file moved on in the repository after the draft was started. */
    outdated: Boolean(stored && stored.base !== original),
  };
}

/** The value, once it has stopped changing for a moment. */
function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

function goToLine(area: HTMLTextAreaElement, line: number): void {
  const lines = area.value.split('\n');
  const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0);
  area.focus();
  area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  const height = Number.parseFloat(getComputedStyle(area).lineHeight);
  area.scrollTop = Math.max(0, (line - 4) * height);
}

/** A draft belongs to one page in one version: the same path can exist in several. */
const draftKey = (projectId: string, source: PageSource) =>
  `studio.draft:${projectId}:${source.version}:${source.path}`;

function Editor({ source, creating }: { source: PageSource; creating: boolean }) {
  const { project } = useProject();
  const draft = useDraft(draftKey(project.id, source), source.content);
  const modified = draft.text !== source.content;
  const canPropose = creating || modified;
  const [pane, setPane] = useState<'write' | 'visual' | 'preview'>(creating ? 'visual' : 'write');
  const [proposing, setProposing] = useState(false);
  const [uploadingSvg, setUploadingSvg] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const visual = useRef<VisualEditorHandle>(null);
  /** The block or line the Write pane should select, once it has been shown. */
  const [jumpTo, setJumpTo] = useState<{ start: number; end: number; line?: number } | null>(null);
  const format = /\.mdx$/i.test(source.path) ? 'mdx' : 'md';

  // A protected block or syntax error asks for the Write pane: show it, then select it.
  useEffect(() => {
    if (!jumpTo) return;
    const { start, end, line } = jumpTo;
    setJumpTo(null);
    const node = area.current;
    if (!node) return;
    if (line) {
      goToLine(node, line);
      return;
    }
    const normStart = rawOffsetToTextareaOffset(draft.text, start);
    const normEnd = rawOffsetToTextareaOffset(draft.text, end);
    node.focus();
    node.setSelectionRange(normStart, normEnd);
    const atLine = node.value.slice(0, normStart).split('\n').length;
    const height = Number.parseFloat(getComputedStyle(node).lineHeight);
    node.scrollTop = Math.max(0, (atLine - 4) * height);
  }, [jumpTo, draft.text]);

  const flushVisual = () => visual.current?.flush() ?? true;

  const switchPane = (next: 'write' | 'visual' | 'preview') => {
    if (next !== pane) flushVisual();
    setPane(next);
  };

  const openPropose = () => {
    if (!flushVisual()) return;
    setProposing(true);
  };

  const editAsText = useCallback((start: number, end: number, line?: number) => {
    setPane('write');
    setJumpTo({ start, end, line });
  }, []);

  const onWriteKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey && draft.canUndo) {
      event.preventDefault();
      draft.undo();
    } else if (((key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey)) && draft.canRedo) {
      event.preventDefault();
      draft.redo();
    }
  };

  const settled = useSettled(draft.text, 400);
  const preview = useQuery({
    queryKey: [...keys.project(project.id), 'preview', source.path, settled],
    queryFn: () =>
      api.post<PagePreview>(`/projects/${project.id}/preview`, { path: source.path, content: settled }),
    placeholderData: keepPreviousData,
    gcTime: 0,
  });

  // ⌘S or Ctrl+S proposes the change, wherever the focus is, including the preview.
  const saveKey = useRef((_event: KeyboardEvent) => {});
  saveKey.current = (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
    // While the propose dialog is open the key belongs to it, not to a second dialog.
    if (proposing) return;
    event.preventDefault();
    if (!flushVisual()) return;
    if (canPropose) setProposing(true);
  };

  useEffect(() => {
    document.title = `${source.route} · ${creating ? 'New page' : 'Edit'} · Dashboard`;
    const onKey = (event: KeyboardEvent) => saveKey.current(event);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [source.route, creating]);

  const problems = preview.data?.diagnostics ?? [];

  return (
    <div className="st-editor" data-pane={pane}>
      <div className="st-editor-bar">
        <h1 className="st-editor-path">
          <span className="ds-sr-only">{creating ? 'Creating ' : 'Editing '}</span>
          {source.path}
        </h1>
        <span className="ds-muted t-small" role="status">
          {creating
            ? 'New page · draft kept on this device'
            : modified
              ? 'Draft kept on this device'
              : `Same as ${source.branch || 'the repository'}`}
        </span>
        <span className="ds-spacer" />
        <fieldset className="ds-segmented st-editor-switch">
          <legend className="ds-sr-only">Show</legend>
          {(['write', 'visual', 'preview'] as const).map((name) => (
            <label key={name}>
              <input type="radio" name="pane" checked={pane === name} onChange={() => switchPane(name)} />
              <span>{name === 'write' ? 'Write' : name === 'visual' ? 'Visual' : 'Preview'}</span>
            </label>
          ))}
        </fieldset>
        <Button
          variant="ghost"
          small
          onClick={() => {
            flushVisual();
            setUploadingSvg(true);
          }}
        >
          Upload SVG
        </Button>
        {modified && (
          <Button variant="ghost" small onClick={() => draft.setText(source.content, 'other')}>
            Discard
          </Button>
        )}
        <Button variant="primary" small disabled={!canPropose} onClick={openPropose}>
          {creating ? 'Propose page' : 'Propose change'}
        </Button>
      </div>

      {draft.restored && modified && (
        <div className="st-editor-notice">
          <Callout tone={draft.outdated ? 'warning' : 'info'}>
            {draft.outdated
              ? 'Your unsaved draft is back, but the file has changed in the repository since you started it. Compare carefully, or discard the draft.'
              : 'Your unsaved draft is back.'}
          </Callout>
        </div>
      )}

      <div className="st-editor-panes">
        <section className="st-editor-write" aria-label="Write">
          <MarkdownToolbar area={area} />
          <textarea
            ref={area}
            className="st-editor-text"
            aria-label="Page source in Markdown"
            spellCheck
            value={draft.text}
            onKeyDown={onWriteKeyDown}
            onChange={(event) => draft.setText(preserveLineEndings(draft.text, event.target.value), 'write')}
          />
          <Checks problems={problems} area={area} />
        </section>
        <section className="st-editor-visual" aria-label="Visual">
          <Suspense fallback={<p className="ds-muted t-small st-editor-drawing">Opening visual editor…</p>}>
            <LazyVisualEditor
              ref={visual}
              text={draft.text}
              format={format}
              canUndo={draft.canUndo}
              canRedo={draft.canRedo}
              onCommit={draft.setText}
              onUndo={draft.undo}
              onRedo={draft.redo}
              onEditAsText={editAsText}
            />
          </Suspense>
        </section>
        <section className="st-editor-preview" aria-label="Preview">
          {preview.error ? (
            <Empty title="The preview could not be drawn">{preview.error.message}</Empty>
          ) : (
            <PreviewFrame html={preview.data?.document} onKey={(event) => saveKey.current(event)} />
          )}
        </section>
      </div>

      {proposing && (
        <Propose source={source} text={draft.text} creating={creating} onClose={() => setProposing(false)} />
      )}
      {uploadingSvg && (
        <UploadSvgDialog
          onInserted={(markdown) => draft.setText(appendBlockSafely(draft.text, markdown), 'other')}
          onClose={() => setUploadingSvg(false)}
        />
      )}
    </div>
  );
}

/** What the parser found, listed like notes in a margin. Choosing one goes to its line. */
function Checks({
  problems,
  area,
}: {
  problems: PagePreview['diagnostics'];
  area: RefObject<HTMLTextAreaElement | null>;
}) {
  return (
    <div className="st-checks-panel" aria-live="polite">
      {problems.length === 0 ? (
        <p className="ds-muted t-small">No problems found on this page.</p>
      ) : (
        <ul>
          {problems.map((problem) => (
            <li key={`${problem.line}-${problem.message}`} data-severity={problem.severity}>
              <button type="button" onClick={() => problem.line && goToLine(area.current!, problem.line)}>
                <b>
                  {problem.severity === 'error' ? 'Error' : 'Check'}
                  {problem.line ? `, line ${problem.line}` : ''}
                </b>{' '}
                {problem.message} {problem.hint}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function watchTheme(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

/** The preview runs no scripts. Its scroll position is kept while the page is redrawn. */
function PreviewFrame({ html, onKey }: { html?: string; onKey(event: KeyboardEvent): void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const scroll = useRef(0);
  // Follows the dashboard's light and dark switch as it is used.
  const theme = useSyncExternalStore(watchTheme, () => document.documentElement.dataset.theme);
  const source = html && (theme ? html.replace('<html ', `<html data-theme="${theme}" `) : html);
  // A load can fire more than once for one preview, so the listeners of the last load are
  // removed before new ones are added, and removed for good when the frame goes.
  const detach = useRef<() => void>(() => {});
  useEffect(() => () => detach.current(), []);

  if (!source) return <p className="ds-muted t-small st-editor-drawing">Drawing the preview…</p>;
  return (
    <iframe
      ref={frame}
      title="Preview of the page"
      sandbox="allow-same-origin"
      srcDoc={source}
      onLoad={() => {
        detach.current();
        const view = frame.current?.contentWindow;
        if (!view) return;
        const onScroll = () => {
          scroll.current = view.scrollY;
        };
        view.addEventListener('keydown', onKey);
        view.addEventListener('scroll', onScroll);
        detach.current = () => {
          view.removeEventListener('keydown', onKey);
          view.removeEventListener('scroll', onScroll);
        };
        view.scrollTo(0, scroll.current);
      }}
    />
  );
}

function Propose({
  source,
  text,
  creating,
  onClose,
}: {
  source: PageSource;
  text: string;
  creating: boolean;
  onClose(): void;
}) {
  const { project } = useProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState(`${creating ? 'Add' : 'Update'} ${source.route}`);
  const [summary, setSummary] = useState('');
  const save = useAction(
    () =>
      api.post(`/projects/${project.id}/changes`, {
        path: source.path,
        content: text,
        title,
        summary,
        operation: creating ? 'create' : 'update',
      }),
    {
      refresh: [[...keys.project(project.id), 'changes']],
      done: creating ? 'New page proposed' : 'Change proposed',
      inline: true,
      onDone: () => {
        try {
          localStorage.removeItem(draftKey(project.id, source));
        } catch {
          // Nothing to clean up where storage is refused.
        }
        void navigate({ to: '/projects/$projectId/changes', params: { projectId: project.id } });
      },
    },
  );

  return (
    <Dialog
      title={creating ? 'Propose this page' : 'Propose this change'}
      action={creating ? 'Propose page' : 'Propose change'}
      busy={save.busy}
      onClose={onClose}
      onAction={() => save.run()}
    >
      <TextField
        label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={save.errorFor('title') ?? save.errorFor()}
        required
        autoFocus
        maxLength={120}
      />
      <div className="ds-field">
        <label htmlFor="change-why">Why (optional)</label>
        <textarea
          id="change-why"
          className="ds-input st-why"
          rows={3}
          maxLength={2000}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
      </div>
    </Dialog>
  );
}

function UploadSvgDialog({ onInserted, onClose }: { onInserted(markdown: string): void; onClose(): void }) {
  const { project } = useProject();
  const [name, setName] = useState('');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState<string | undefined>();

  const upload = useAction(
    () =>
      api.post<{ markdown: string }>(`/projects/${project.id}/media/svg`, {
        name: name.trim(),
        svg,
      }),
    {
      refresh: [[...keys.project(project.id), 'changes']],
      done: 'SVG proposed and inserted into draft',
      inline: true,
      onDone: (res) => {
        onInserted(res.markdown);
        onClose();
      },
    },
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.svg')) {
      setError('Choose a .svg file.');
      return;
    }
    if (file.size > 500_000) {
      setError('SVG files must be under 500 KB.');
      return;
    }
    setError(undefined);
    if (!name.trim()) setName(file.name.replace(/\.svg$/i, ''));
    setSvg(await file.text());
  };

  return (
    <Dialog
      title="Upload sanitized SVG"
      action="Upload & insert"
      busy={upload.busy}
      onClose={onClose}
      onAction={() => {
        if (!name.trim() || !svg.trim()) {
          setError('Choose an SVG file and give it a name.');
          return;
        }
        upload.run();
      }}
    >
      <div className="ds-field">
        <label htmlFor="svg-file">SVG file</label>
        <input
          id="svg-file"
          type="file"
          accept=".svg,image/svg+xml"
          className="ds-input"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <p className="ds-hint">
          Scripts, event handlers, and external references are stripped automatically. Saved as a proposal
          under <code>docs/_assets/</code>.
        </p>
      </div>
      <TextField
        label="Asset name"
        placeholder="architecture-flow"
        value={name}
        error={error ?? upload.errorFor('name') ?? upload.errorFor('svg') ?? upload.errorFor()}
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
        required
        maxLength={120}
      />
    </Dialog>
  );
}
