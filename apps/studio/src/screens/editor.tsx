/**
 * Edits one page: the file on the left, the page as readers would see it on the right.
 * Saving does not publish. It proposes a change, which is reviewed under Changes.
 */
import type { PagePreview, PageSource } from '@mdxnew/api-contract';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '../api.ts';
import { keys } from '../data.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { TextField } from '../ui/field.tsx';
import { MarkdownToolbar } from '../ui/markdown.tsx';
import type { Block } from '../ui/markdown-blocks.ts';
import { Page } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { VisualEditor } from '../ui/visual-editor.tsx';
import { NeedsRole, useProject } from './project.tsx';

export function EditorScreen() {
  const { project, can } = useProject();
  const { route, version } = useSearch({ strict: false }) as { route?: string; version?: string };
  const source = useQuery({
    queryKey: [...keys.project(project.id), 'source', route, version],
    queryFn: () =>
      api.get<PageSource>(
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
      <Page title="Edit page" narrow>
        <Empty
          title={route ? 'This page cannot be edited here' : 'Choose a page first'}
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
    <Loaded query={source}>{(data) => <Editor key={`${data.path}@${data.commit}`} source={data} />}</Loaded>
  );
}

/** What is typed is kept on this device, so closing the tab loses nothing. */
function useDraft(key: string, original: string) {
  const [stored] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as { base: string; text: string } | null;
    } catch {
      return null;
    }
  });
  const [text, setText] = useState(stored && stored.text !== original ? stored.text : original);

  useEffect(() => {
    try {
      if (text === original) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify({ base: original, text }));
    } catch {
      // A private window may refuse; the text is still on the screen.
    }
  }, [key, original, text]);

  return {
    text,
    setText,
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

function Editor({ source }: { source: PageSource }) {
  const { project } = useProject();
  const draft = useDraft(draftKey(project.id, source), source.content);
  const dirty = draft.text !== source.content;
  const [pane, setPane] = useState<'write' | 'visual' | 'preview'>('write');
  const [proposing, setProposing] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  /** The block the Write pane should select, once it has been shown. */
  const [jumpTo, setJumpTo] = useState<[number, number] | null>(null);

  // A locked block in the Visual pane asks for the Write pane: show it, then select the block.
  useEffect(() => {
    if (!jumpTo) return;
    const [start, end] = jumpTo;
    setJumpTo(null);
    const node = area.current;
    if (!node) return;
    node.focus();
    node.setSelectionRange(start, end);
    const line = draft.text.slice(0, start).split('\n').length;
    const height = Number.parseFloat(getComputedStyle(node).lineHeight);
    node.scrollTop = Math.max(0, (line - 4) * height);
  }, [jumpTo, draft.text]);

  const editAsText = (block: Block) => {
    setPane('write');
    setJumpTo([block.start, block.end]);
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
    if (dirty) setProposing(true);
  };

  useEffect(() => {
    document.title = `${source.route} · Edit · Dashboard`;
    const onKey = (event: KeyboardEvent) => saveKey.current(event);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [source.route]);

  const problems = preview.data?.diagnostics ?? [];

  return (
    <div className="st-editor" data-pane={pane}>
      <div className="st-editor-bar">
        <h1 className="st-editor-path">
          <span className="ds-sr-only">Editing </span>
          {source.path}
        </h1>
        <span className="ds-muted t-small" role="status">
          {dirty ? 'Draft kept on this device' : `Same as ${source.branch || 'the repository'}`}
        </span>
        <span className="ds-spacer" />
        <fieldset className="ds-segmented st-editor-switch">
          <legend className="ds-sr-only">Show</legend>
          {(['write', 'visual', 'preview'] as const).map((name) => (
            <label key={name}>
              <input type="radio" name="pane" checked={pane === name} onChange={() => setPane(name)} />
              <span>{name === 'write' ? 'Write' : name === 'visual' ? 'Visual' : 'Preview'}</span>
            </label>
          ))}
        </fieldset>
        {dirty && (
          <Button variant="ghost" small onClick={() => draft.setText(source.content)}>
            Discard
          </Button>
        )}
        <Button variant="primary" small disabled={!dirty} onClick={() => setProposing(true)}>
          Propose change
        </Button>
      </div>

      {draft.restored && dirty && (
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
            onChange={(event) => draft.setText(event.target.value)}
          />
          <Checks problems={problems} area={area} />
        </section>
        <section className="st-editor-visual" aria-label="Visual">
          <VisualEditor text={draft.text} onChange={draft.setText} onEditAsText={editAsText} source={area} />
        </section>
        <section className="st-editor-preview" aria-label="Preview">
          {preview.error ? (
            <Empty title="The preview could not be drawn">{preview.error.message}</Empty>
          ) : (
            <PreviewFrame html={preview.data?.document} onKey={(event) => saveKey.current(event)} />
          )}
        </section>
      </div>

      {proposing && <Propose source={source} text={draft.text} onClose={() => setProposing(false)} />}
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

function Propose({ source, text, onClose }: { source: PageSource; text: string; onClose(): void }) {
  const { project } = useProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState(`Update ${source.route}`);
  const [summary, setSummary] = useState('');
  const save = useAction(
    () => api.post(`/projects/${project.id}/changes`, { path: source.path, content: text, title, summary }),
    {
      refresh: [[...keys.project(project.id), 'changes']],
      done: 'Change proposed',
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
      title="Propose this change"
      action="Propose change"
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
