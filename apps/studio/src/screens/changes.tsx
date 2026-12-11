/**
 * Changes waiting for a person: edits made here and drafts proposed by agents. The mark
 * beside each one says where it came from, as it does everywhere in the product.
 */
import type { AgentChange, AgentRunEvent, ChangeFile, Member, PagePreview } from '@mdxnew/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type FormEvent, Fragment, useId, useRef, useState } from 'react';
import { ApiError, api } from '../api.ts';
import { keys, useAgentReport, useChangeComments, useChanges, useMembers } from '../data.ts';
import { plural, timeAgo } from '../format.ts';
import { useWorkspace } from '../shell.tsx';
import { useAction } from '../ui/action.ts';
import { AGENT_RECIPES } from '../ui/agent-bar.tsx';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Diff } from '../ui/diff.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { useToast } from '../ui/toast.tsx';
import { useProject } from './project.tsx';

/**
 * Everything waiting for review: the agent panel (for a reviewer), what
 * agents read recently, and each proposed change with its diff, preview,
 * comments and accept/decline actions.
 */
export function ChangesScreen() {
  const { project, can } = useProject();
  const changes = useChanges(project.id);

  return (
    <Page title="Changes" description="Review edits from writers and agents before opening a pull request.">
      <div className="ds-stack st-column">
        {can('reviewer') && <AgentPanel />}
        <AgentReads />
        <Loaded query={changes}>
          {(list) =>
            list.length === 0 ? (
              <div className="ds-panel">
                <Empty
                  title="No changes yet"
                  actions={
                    <Link
                      className="ds-btn ds-btn--secondary"
                      to="/projects/$projectId/pages"
                      params={{ projectId: project.id }}
                    >
                      Choose a page to edit
                    </Link>
                  }
                >
                  Edits from the visual editor, theme editor, and agents appear here for review.
                </Empty>
              </div>
            ) : (
              <ul className="st-changes">
                {list.map((change, index) => (
                  <li key={change.id} id={`change-${change.id}`}>
                    <Change change={change} open={index === 0 && change.status === 'proposed'} />
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </div>
    </Page>
  );
}

/** One tool call, as the run reports it: first that it started, then how it ended. */
type ToolCall = {
  /** Counts up, so a call keeps its place in the list when its result arrives. */
  id: number;
  name: string;
  status: 'start' | 'ok' | 'error' | 'refused';
  result?: string;
};

/** The stream also carries an error event when the run throws; the contract types the rest. */

const TOOL_STATUS = { start: 'running', ok: 'done', error: 'failed', refused: 'refused' } as const;
const OUTCOME = { answered: 'Answered', stopped: 'Stopped', failed: 'Could not finish' } as const;

/** A result on one line, cut short: the whole of it is in the change it made, if any. */
const short = (text: string, max = 120) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/**
 * The built-in documentation agent, asked from here. Its words appear as they are
 * written and its tool calls as they happen; what it proposes lands in the list below.
 */
/**
 * Starts an agent run from this screen and streams it: the task box, the
 * recipes, each tool call, and the outcome. It is the same run the ⌘J bar
 * starts, kept here so a reviewer can act without leaving the list.
 */
function AgentPanel() {
  const { project } = useProject();
  const client = useQueryClient();
  const taskId = useId();
  const [task, setTask] = useState('');
  const [running, setRunning] = useState(false);
  const [streamed, setStreamed] = useState('');
  const [tools, setTools] = useState<ToolCall[]>([]);
  const [done, setDone] = useState<Extract<AgentRunEvent, { type: 'done' }> | null>(null);
  const [stopped, setStopped] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const nextToolId = useRef(0);

  const run = async (event: FormEvent) => {
    event.preventDefault();
    const asked = task.trim();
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
        `/projects/${project.id}/agent`,
        { task: asked, stream: true },
        abort.signal,
      );
      for await (const step of stream) {
        if (step.type === 'text') {
          setStreamed((current) => current + step.text);
        } else if (step.type === 'tool') {
          const id = nextToolId.current++;
          setTools((current) => {
            const last = current[current.length - 1];
            // A start and then the same call with its result are one line, not two.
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
      // However the run ended, the box is usable again.
      setRunning(false);
      controller.current = null;
      // New proposals appear in the list once the run has finished.
      await client.invalidateQueries({ queryKey: [...keys.project(project.id), 'changes'] });
    }
  };

  const outcome = done?.outcome ?? (stopped ? 'stopped' : null);

  return (
    <section className="ds-panel" aria-label="Documentation agent">
      <div className="ds-panel-head">
        <h2>Ask the agent</h2>
      </div>
      <div className="ds-panel-body ds-stack">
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
        <form className="ds-stack" onSubmit={(event) => void run(event)}>
          <div className="ds-field">
            <label htmlFor={taskId}>What should the agent do?</label>
            <textarea
              id={taskId}
              className="ds-textarea"
              rows={3}
              value={task}
              maxLength={4_000}
              disabled={running}
              placeholder="Ask the agent to write or update pages…"
              onChange={(event) => setTask(event.target.value)}
            />
            <p className="ds-hint">
              Reads your docs and proposes changes below. Nothing publishes automatically.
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
              Run
            </Button>
            {running && (
              <Button variant="danger" icon="x" onClick={() => controller.current?.abort()}>
                Stop
              </Button>
            )}
          </div>
        </form>

        <div className="st-agent-run">
          <div className="st-agent-text" aria-live="polite" aria-busy={running}>
            {streamed || (running ? 'The agent is working…' : '')}
          </div>

          {tools.length > 0 && (
            <ul className="st-agent-tools" aria-label="What the agent did">
              {tools.map((tool) => (
                <li key={tool.id} className="st-agent-tool">
                  <code>{tool.name}</code>
                  <span>{TOOL_STATUS[tool.status]}</span>
                  {tool.result && <span className="st-agent-result">{short(tool.result)}</span>}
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
                <>
                  <p className="ds-muted t-small">Proposed changes:</p>
                  <ul className="st-agent-changes">
                    {done.changes.map((change) => (
                      <li key={change.id}>
                        <a href={`#change-${change.id}`}>{change.title}</a>
                      </li>
                    ))}
                  </ul>
                </>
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
      </div>
    </section>
  );
}

/** Who made an MCP call, in words. A token is shown by its id, never a person. */
const CALLER = { anonymous: 'A reader', member: 'A member', agent: 'An agent' } as const;

/**
 * What agents read through the remote MCP server: which tools they called, the pages
 * they looked at most, and the recent calls that failed or asked something. Only the
 * project's members see this, and nothing in it identifies a reader.
 */
/**
 * The agent report: which pages agents read, what they asked and where they
 * failed. It answers "is the agent working from the right pages?" without
 * needing the server log, and it is read-only.
 */
function AgentReads() {
  const { project } = useProject();
  const report = useAgentReport(project.id);

  return (
    <Panel title="What agents read">
      <Loaded query={report}>
        {(data) =>
          data.calls === 0 ? (
            <p className="ds-muted">
              Nothing yet. When an agent reads this documentation over MCP, its tools and the pages it read
              are summarized here. Calls are kept for 90 days.
            </p>
          ) : (
            <div className="ds-stack st-column">
              <dl className="ds-kv">
                {data.totals.map((row) => (
                  <Fragment key={row.tool}>
                    <dt>
                      <code>{row.tool}</code>
                    </dt>
                    <dd>
                      {plural(row.calls, 'call')}
                      {row.failed > 0 && (
                        <>
                          {' '}
                          <span className="ds-badge ds-badge--danger">{row.failed} failed</span>
                        </>
                      )}
                    </dd>
                  </Fragment>
                ))}
              </dl>

              {data.pages.length > 0 && (
                <div>
                  <h3 className="st-strong">Most-read pages</h3>
                  <ol className="st-agent-pages">
                    {data.pages.map((page) => (
                      <li key={page.route}>
                        <code>{page.route}</code>{' '}
                        <span className="ds-muted">{plural(page.reads, 'call')}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {data.recent.length > 0 && (
                <div className="ds-table-wrap">
                  <table className="ds-table st-table">
                    <caption className="ds-sr-only">Recent calls that failed or asked something</caption>
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Who</th>
                        <th scope="col">Tool</th>
                        <th scope="col">Asked</th>
                        <th scope="col">Outcome</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent.map((call) => (
                        <tr key={call.id}>
                          <td className="st-nowrap" data-label="When">
                            {timeAgo(call.createdAt)}
                          </td>
                          <td data-label="Who">
                            {CALLER[call.caller]}
                            {call.tokenId && <span className="ds-muted"> · {call.tokenId.slice(0, 8)}</span>}
                          </td>
                          <td className="ds-mono" data-label="Tool">
                            {call.tool}
                          </td>
                          <td data-label="Asked">
                            <code>{call.question ?? '–'}</code>
                          </td>
                          <td data-label="Outcome">
                            {call.failed ? (
                              <span className="ds-badge ds-badge--danger">Failed</span>
                            ) : (
                              <span className="ds-badge ds-badge--success">Answered</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        }
      </Loaded>
    </Panel>
  );
}

/** Whose work a change is, in words and as a provenance mark. */
function useAuthor(actor: string): { name: string; agent: boolean } {
  const { org, session } = useWorkspace();
  const members = useMembers(org.id).data?.members ?? [];
  // A suggestion sent from a published page: an anonymous reader, not an agent.
  if (actor.startsWith('reader:')) return { name: 'A reader', agent: false };
  if (!actor.startsWith('user:')) return { name: 'An agent', agent: true };
  const id = actor.slice('user:'.length);
  if (id === session.user.id) return { name: 'You', agent: false };
  return { name: members.find((m) => m.userId === id)?.name || 'A member', agent: false };
}

const STATUS = {
  proposed: { label: 'Waiting for review', badge: 'ds-badge ds-badge--warning' },
  applied: { label: 'Accepted', badge: 'ds-badge ds-badge--success' },
  rejected: { label: 'Rejected', badge: 'ds-badge' },
} as const;

/**
 * The first words of a note from the leak guard. The server writes these notes, so this
 * matches the wording in `leaks.ts` rather than a field the change does not have.
 */
const LEAK_NOTE_START = 'This change copies text from ';

/**
 * One change: who made it, its files, the discussion, and the decision. The
 * actions shown depend on what the reader may do (accept needs the apply
 * scope of a token, or a reviewer), and a declined or accepted change is
 * shown with its outcome rather than the buttons.
 */
function Change({ change, open }: { change: AgentChange; open: boolean }) {
  const { project, can } = useProject();
  const author = useAuthor(change.actor);
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  // The thread is fetched only once the card is opened, so a long list stays cheap.
  const [shown, setShown] = useState(open);
  const refresh = [[...keys.project(project.id), 'changes']];
  const url = `/projects/${project.id}/changes/${change.id}`;
  const accept = useAction((body: { confirmLeak?: boolean }) => api.post(`${url}/apply`, body), {
    refresh,
    done: 'Pull request opened',
    inline: true,
  });
  const leakNotes = change.notes.filter((note) => note.startsWith(LEAK_NOTE_START));
  const reject = useAction(() => api.post(`${url}/reject`, {}), { refresh, done: 'Change rejected' });
  const status = STATUS[change.status];
  const pip = change.status === 'applied' ? 'verified' : author.agent ? 'ai' : 'edited';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(change.files.map((file) => file.diff).join(''));
      toast('Diff copied. Apply it with “git apply”.');
    } catch {
      toast('Copying is blocked by the browser.', 'danger');
    }
  };

  return (
    <details className="st-change" open={open} onToggle={(event) => setShown(event.currentTarget.open)}>
      <summary>
        <span className={`ds-pip ds-pip--${pip}`} aria-hidden="true" />
        <span className="st-change-title">
          <b>{change.title}</b>
          <span className="ds-muted t-small">
            {author.name} · {timeAgo(change.createdAt)} · {plural(change.files.length, 'file')} · +
            {change.additions} −{change.deletions}
          </span>
        </span>
        <span className={status.badge}>{status.label}</span>
      </summary>
      <div className="st-change-body">
        <div className="ds-stack st-column">
          {change.summary && <p>{change.summary}</p>}
          {change.files.map((file) => (
            <ChangeFileView key={file.path} changeId={change.id} file={file} />
          ))}
          {accept.problem && <Callout tone="warning">{accept.problem.detail}</Callout>}
          <div className="st-actions">
            {change.status === 'proposed' && can('reviewer') && (
              <>
                <Button
                  variant="primary"
                  busy={accept.busy}
                  onClick={() => (leakNotes.length > 0 ? setConfirming(true) : accept.run({}))}
                >
                  Accept and open pull request
                </Button>
                <Button variant="danger" busy={reject.busy} onClick={() => reject.run()}>
                  Reject
                </Button>
              </>
            )}
            <Button variant="ghost" icon="copy" onClick={copy}>
              Copy diff
            </Button>
            {change.pullRequestUrl && (
              <a
                className="ds-btn ds-btn--ghost"
                href={change.pullRequestUrl}
                target="_blank"
                rel="noreferrer"
              >
                Pull request #{change.pullRequestNumber}
              </a>
            )}
          </div>
          <ChangeThread changeId={change.id} enabled={shown} canReview={can('reviewer')} />
        </div>
        {change.notes.length > 0 && (
          <aside className="st-margin" aria-label="Notes from the author">
            {change.notes.map((note) => (
              <p className="st-margin-note" key={note}>
                {note}
              </p>
            ))}
          </aside>
        )}
      </div>
      {confirming && (
        <Dialog
          title="This change may share restricted text"
          action="Accept anyway"
          danger
          busy={accept.busy}
          onClose={() => setConfirming(false)}
          onAction={() => {
            setConfirming(false);
            accept.run({ confirmLeak: true });
          }}
        >
          <p>Some text in this change also appears in pages that only certain readers can see:</p>
          <ul>
            {leakNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <p>Accept only if everyone who can read the page it lands in may read that text.</p>
        </Dialog>
      )}
    </details>
  );
}

/** True when a changed file can be rendered visually for review. */
/** Only rendered content (Markdown and the theme) gets a preview; the rest is diff-only. */
function canPreviewFile(file: ChangeFile): boolean {
  if (file.operation !== 'create' && file.operation !== 'update') return false;
  return /\.(md|mdx)$/i.test(file.path) || file.path === 'theme.json';
}

/** One file in a proposed change: unified diff by default, or a live rendered preview on demand. */
/**
 * One file of a change, as a diff or as the page it would produce. The
 * preview is fetched from the server only when asked for, so opening a
 * change stays cheap.
 */
function ChangeFileView({ changeId, file }: { changeId: string; file: ChangeFile }) {
  const { project } = useProject();
  const previewable = canPreviewFile(file);
  const [view, setView] = useState<'diff' | 'preview'>('diff');
  const [mode, setMode] = useState<'light' | 'dark'>('light');

  const preview = useQuery({
    queryKey: [...keys.project(project.id), 'changes', changeId, 'preview', file.path],
    queryFn: () =>
      api.get<PagePreview>(
        `/projects/${project.id}/changes/${changeId}/preview?${new URLSearchParams({ path: file.path })}`,
      ),
    enabled: previewable && view === 'preview',
    gcTime: 0,
  });

  if (!previewable) return <Diff file={file.path} diff={file.diff} />;

  return (
    <div className="st-file-view">
      <div className="st-file-bar">
        <span className="ds-mono t-small">{file.path}</span>
        <span className="ds-spacer" />
        {view === 'preview' && (
          <fieldset className="ds-segmented">
            <legend className="ds-sr-only">Preview mode</legend>
            {(['light', 'dark'] as const).map((choice) => (
              <label key={choice}>
                <input
                  type="radio"
                  name={`mode-${changeId}-${file.path}`}
                  checked={mode === choice}
                  onChange={() => setMode(choice)}
                />
                <span>{choice === 'light' ? 'Light' : 'Dark'}</span>
              </label>
            ))}
          </fieldset>
        )}
        <fieldset className="ds-segmented">
          <legend className="ds-sr-only">View {file.path}</legend>
          {(['diff', 'preview'] as const).map((choice) => (
            <label key={choice}>
              <input
                type="radio"
                name={`view-${changeId}-${file.path}`}
                checked={view === choice}
                onChange={() => setView(choice)}
              />
              <span>{choice === 'diff' ? 'Diff' : 'Preview'}</span>
            </label>
          ))}
        </fieldset>
      </div>

      {view === 'diff' ? (
        <Diff file={file.path} diff={file.diff} />
      ) : preview.isPending ? (
        <p className="ds-muted t-small st-editor-drawing">Loading preview…</p>
      ) : preview.error ? (
        <Callout tone="warning">{preview.error.message}</Callout>
      ) : (
        <div className="st-change-preview">
          {preview.data.diagnostics.length > 0 && (
            <Callout tone="warning">
              {preview.data.diagnostics.map((d) => (
                <p key={`${d.line ?? ''}-${d.message}`}>
                  {d.line ? `Line ${d.line}: ` : ''}
                  {d.message}
                </p>
              ))}
            </Callout>
          )}
          <iframe
            className="st-change-preview-frame"
            title={`Preview of ${file.path}`}
            sandbox="allow-same-origin"
            srcDoc={preview.data.document.replace('<html ', `<html data-theme="${mode}" `)}
          />
        </div>
      )}
    </div>
  );
}

/** A member's name as the change author's is shown: "You" for yourself, then their name. */
function memberName(id: string, members: Member[], currentUserId: string): string {
  if (id === currentUserId) return 'You';
  return members.find((member) => member.userId === id)?.name || 'A member';
}

/**
 * The conversation under a change: comments in order, and a small form to add one.
 *
 * Anyone who may read the change may comment, because a proposal is decided together.
 * A comment is deleted by its author or by a reviewer. A thread longer than a few
 * comments folds into a details element, so a busy change does not push the next one
 * far down the page.
 */
function ChangeThread({
  changeId,
  enabled,
  canReview,
}: {
  changeId: string;
  enabled: boolean;
  canReview: boolean;
}) {
  const { project } = useProject();
  const { org, session } = useWorkspace();
  const members = useMembers(org.id).data?.members ?? [];
  const comments = useChangeComments(project.id, changeId, enabled);
  const [body, setBody] = useState('');
  const thread = [...keys.project(project.id), 'changes', changeId, 'comments'];
  const url = `/projects/${project.id}/changes/${changeId}/comments`;
  const add = useAction(() => api.post(url, { body }), {
    refresh: [thread],
    done: 'Comment added',
    inline: true,
    onDone: () => setBody(''),
  });
  const remove = useAction((commentId: string) => api.delete(`${url}/${commentId}`), {
    refresh: [thread],
    done: 'Comment deleted',
  });

  const list = (comments.data ?? []).map((comment) => (
    <li className="st-comment" key={comment.id}>
      <span className="st-comment-head">
        <b>{memberName(comment.author, members, session.user.id)}</b>
        <span className="ds-muted t-small">{timeAgo(comment.createdAt)}</span>
        {(canReview || comment.author === session.user.id) && (
          <Button
            variant="ghost"
            small
            icon="trash"
            aria-label="Delete comment"
            busy={remove.busy}
            onClick={() => remove.run(comment.id)}
          />
        )}
      </span>
      <span className="st-pre">{comment.body}</span>
    </li>
  ));

  return (
    <section className="st-thread" aria-label="Comments">
      <h3 className="st-panel-title">{plural(comments.data?.length ?? 0, 'comment')}</h3>
      {enabled && comments.isPending ? (
        <p className="ds-muted">Loading comments…</p>
      ) : list.length === 0 ? (
        <p className="ds-muted">No comments yet.</p>
      ) : list.length > 3 ? (
        <details className="st-thread-more">
          <summary>Show all {list.length} comments</summary>
          <ul className="st-comments">{list}</ul>
        </details>
      ) : (
        <ul className="st-comments">{list}</ul>
      )}
      <form
        className="st-comment-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (body.trim()) add.run();
        }}
      >
        <label className="ds-sr-only" htmlFor={`comment-${changeId}`}>
          Add a comment
        </label>
        <textarea
          id={`comment-${changeId}`}
          className="ds-textarea"
          rows={2}
          value={body}
          maxLength={2_000}
          placeholder="Ask a question or say what you think…"
          onChange={(event) => setBody(event.target.value)}
        />
        <div className="st-actions">
          <Button type="submit" small icon="send" busy={add.busy} disabled={!body.trim()}>
            Comment
          </Button>
        </div>
        {add.problem && (
          <p className="ds-error" role="alert">
            {add.problem.detail}
          </p>
        )}
      </form>
    </section>
  );
}
