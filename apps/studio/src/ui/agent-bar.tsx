/**
 * Global documentation agent bar (⌘J / Ctrl+J): open from any project screen to ask the
 * agent to edit pages, restyle the theme, organize navigation, or run an SEO audit.
 */
import type { AgentRunEvent } from '@mdxnew/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ApiError, api } from '../api.ts';
import { keys } from '../data.ts';
import { plural } from '../format.ts';
import { Button } from './button.tsx';
import { Icon } from './icon.tsx';
import { Callout } from './states.tsx';

/**
 * The one-click starting points. Each prompt is written to make the agent look
 * first (read pages, theme, nav) and then propose, which matches the tools it
 * has; keep them in step with what it can actually do.
 */
export const AGENT_RECIPES = [
  {
    label: 'Audit SEO and broken links',
    prompt:
      'Run an SEO audit and check for broken links, missing descriptions, and orphan pages. Propose fixes for the top issues.',
  },
  {
    label: 'Restyle to Minimal dark',
    prompt:
      'Update theme.json to the Minimal preset with dark default appearance and verify WCAG AA contrast.',
  },
  {
    label: 'Organize sidebar nav',
    prompt: 'Inspect the current pages and _meta.json files, and propose a cleaner sidebar navigation order.',
  },
  {
    label: 'Draft a Quickstart page',
    prompt:
      'Read the existing docs to learn the project name and features, then propose a concise Quickstart page at /quickstart.',
  },
] as const;

/** One tool call as the bar shows it: the event carries a start and then an end. */
type ToolCall = {
  /** Our own counter: the stream's events are paired, not given stable ids. */
  id: number;
  name: string;
  status: 'start' | 'ok' | 'error' | 'refused';
  result?: string;
};

const TOOL_STATUS = { start: 'running', ok: 'done', error: 'failed', refused: 'refused' } as const;
const OUTCOME = { answered: 'Done', stopped: 'Stopped', failed: 'Could not finish' } as const;

/** A tool's output on one line, short enough for the list. */
const short = (text: string, max = 120) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/**
 * The agent bar: a modal task box with recipes, the streamed answer, each tool
 * call as it happens, and links to whatever it proposed. Closing it while a
 * run is in flight is refused; Stop is the way to end one, and it aborts the
 * request rather than pretending the run finished.
 */
export function AgentBar({
  projectId,
  projectName,
  onClose,
}: {
  projectId: string;
  projectName: string;
  onClose(): void;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const inputId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  const nextToolId = useRef(0);

  const [task, setTask] = useState('');
  const [running, setRunning] = useState(false);
  const [streamed, setStreamed] = useState('');
  const [tools, setTools] = useState<ToolCall[]>([]);
  const [done, setDone] = useState<Extract<AgentRunEvent, { type: 'done' }> | null>(null);
  const [stopped, setStopped] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Opens the native modal once, and on unmount aborts a run still in flight,
  // so navigating away never leaves a request streaming in the background.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      controller.current?.abort();
    };
  }, []);

  const runTask = async (promptText: string) => {
    const asked = promptText.trim();
    if (!asked || running) return;
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setProblem(null);
    setDone(null);
    setStopped(false);
    setStreamed('');
    setTools([]);
    try {
      const stream = api.stream<AgentRunEvent>(
        `/projects/${projectId}/agent`,
        { task: asked, stream: true },
        abort.signal,
      );
      for await (const step of stream) {
        if (step.type === 'text') {
          setStreamed((current) => current + step.text);
        } else if (step.type === 'tool') {
          const id = nextToolId.current++;
          setTools((current) => {
            // A tool arrives as "start" and later as its end. The end replaces
            // the open row of the same name, so one call is one line, not two.
            const last = current[current.length - 1];
            if (step.status !== 'start' && last?.name === step.name && last.status === 'start') {
              return [...current.slice(0, -1), { ...step, id: last.id }];
            }
            return [...current, { ...step, id }];
          });
        } else if (step.type === 'done') {
          setDone(step);
        } else {
          setProblem(step.message);
        }
      }
    } catch (error) {
      if (abort.signal.aborted) setStopped(true);
      else
        setProblem(error instanceof ApiError ? error.problem.detail : 'The agent could not run. Try again.');
    } finally {
      setRunning(false);
      controller.current = null;
      // Whatever happened (even a stop), the changes list may have gained a
      // proposal, so it is refetched rather than assumed unchanged.
      await client.invalidateQueries({ queryKey: [...keys.project(projectId), 'changes'] });
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runTask(task);
  };

  const outcome = done?.outcome ?? (stopped ? 'stopped' : null);

  return (
    <dialog
      ref={dialogRef}
      className="ds-dialog ds-dialog--wide st-agent-modal"
      aria-labelledby="agent-bar-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!running) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === dialogRef.current && !running) onClose();
      }}
    >
      <div className="ds-dialog-head">
        <div className="st-agent-modal-head">
          <Icon name="agent" />
          <h2 id="agent-bar-title">Ask agent · {projectName}</h2>
        </div>
        <Button variant="ghost" small icon="x" aria-label="Close" disabled={running} onClick={onClose} />
      </div>

      <div className="ds-dialog-body ds-stack">
        <div className="st-agent-recipes">
          {AGENT_RECIPES.map((recipe) => (
            <button
              key={recipe.label}
              type="button"
              className="st-recipe-chip"
              disabled={running}
              onClick={() => setTask(recipe.prompt)}
            >
              {recipe.label}
            </button>
          ))}
        </div>

        <form className="ds-stack" onSubmit={onSubmit}>
          <div className="ds-field">
            <label htmlFor={inputId} className="ds-sr-only">
              Task for the agent
            </label>
            <textarea
              id={inputId}
              className="ds-textarea"
              rows={3}
              value={task}
              maxLength={4_000}
              disabled={running}
              autoFocus
              placeholder="Write pages, update theme.json, organize navigation, add redirects, or audit SEO…"
              onChange={(event) => setTask(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault();
                  void runTask(task);
                }
              }}
            />
            <p className="ds-hint">
              Every change becomes a reviewable proposal in Changes. Nothing writes directly to your live
              site.
            </p>
          </div>
          <div className="ds-row">
            <Button
              type="submit"
              variant="primary"
              icon="send"
              busy={running}
              disabled={running || !task.trim()}
            >
              Run agent
            </Button>
            {running && (
              <Button variant="danger" icon="x" onClick={() => controller.current?.abort()}>
                Stop
              </Button>
            )}
            <span className="ds-spacer" />
            <span className="ds-muted t-small">⌘↵ to run</span>
          </div>
        </form>

        {(running || streamed || tools.length > 0 || outcome || problem) && (
          <div className="st-agent-run">
            <div className="st-agent-text" aria-live="polite" aria-busy={running}>
              {streamed || (running ? 'Working…' : '')}
            </div>

            {tools.length > 0 && (
              <ul className="st-agent-tools" aria-label="Agent tool calls">
                {tools.map((entry) => (
                  <li key={entry.id} className="st-agent-tool">
                    <code>{entry.name}</code>
                    <span>{TOOL_STATUS[entry.status]}</span>
                    {entry.result && <span className="st-agent-result">{short(entry.result)}</span>}
                  </li>
                ))}
              </ul>
            )}

            {outcome && (
              <div className="st-agent-done">
                <p className="st-strong">{OUTCOME[outcome]}</p>
                {done?.reason && (
                  <Callout tone={outcome === 'failed' ? 'danger' : 'warning'}>{done.reason}</Callout>
                )}
                {done?.answer && done.answer !== streamed && <p className="st-agent-text">{done.answer}</p>}
                {done && done.changes.length > 0 && (
                  <div className="ds-stack">
                    <p className="ds-muted t-small">Proposed changes:</p>
                    <ul className="st-agent-changes">
                      {done.changes.map((change) => (
                        <li key={change.id}>
                          <button
                            type="button"
                            className="ds-link"
                            onClick={() => {
                              onClose();
                              void navigate({
                                to: '/projects/$projectId/changes',
                                params: { projectId },
                                hash: `change-${change.id}`,
                              });
                            }}
                          >
                            {change.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {done && (
                  <p className="ds-muted t-small">
                    {plural(done.steps, 'step')} · {done.inputTokens.toLocaleString()} in,{' '}
                    {done.outputTokens.toLocaleString()} out tokens
                  </p>
                )}
              </div>
            )}

            {problem && <Callout tone="danger">{problem}</Callout>}
          </div>
        )}
      </div>
    </dialog>
  );
}
