/**
 * The feedback dashboard: what people asked for, what the team decided, and why.
 *
 * The screen is built around one question a team actually asks: "what should we do next?"
 * So the numbers come first, then the requests sorted by votes, then the decision for the
 * one that is open. A decision always asks for a reason, because the reason is what the
 * community reads when their request is declined.
 */
import type {
  FeedbackAnalytics,
  FeedbackComment,
  FeedbackEvent,
  FeedbackKind,
  FeedbackPost,
  FeedbackSettings,
  FeedbackStatus,
  RoadmapColumn,
} from '@mdxnew/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useFeedback, useFeedbackAnalytics, useFeedbackSettings } from '../data.ts';
import { formatDateTime, plural, timeAgo } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { useProject } from './project.tsx';

/** The words the community sees for each status ("duplicate" reads "Merged"). */
const STATUS_LABEL: Record<FeedbackStatus, string> = {
  open: 'Open',
  planned: 'Planned',
  in_progress: 'In progress',
  shipped: 'Shipped',
  declined: 'Declined',
  duplicate: 'Merged',
};

const STATUS_TONE: Record<FeedbackStatus, string> = {
  open: 'ds-badge--outline',
  planned: 'ds-badge--info',
  in_progress: 'ds-badge--warning',
  shipped: 'ds-badge--success',
  declined: 'ds-badge--outline',
  duplicate: 'ds-badge--outline',
};

const COLUMN_LABEL: Record<RoadmapColumn, string> = { now: 'Now', next: 'Next', later: 'Later' };

/**
 * The screen proper: the board is off -> how to turn it on; on -> the numbers,
 * the sorted requests, and the detail of whichever one is open.
 */
export function FeedbackScreen() {
  const { project, can } = useProject();
  const settings = useFeedbackSettings(project.id);

  return (
    <Page title="Feedback" description="Feature requests and bug reports from your readers, ranked by votes.">
      <Loaded query={settings}>
        {(config) =>
          config.enabled ? (
            <Board settings={config} />
          ) : can('admin') ? (
            <TurnOn settings={config} />
          ) : (
            <Callout tone="info">
              The feedback board is off. An admin of the organization can turn it on.
            </Callout>
          )
        }
      </Loaded>
    </Page>
  );
}

/** The board is off by default, so turning it on is a deliberate act with a clear effect. */
function TurnOn({ settings }: { settings: FeedbackSettings }) {
  const { project } = useProject();
  const turnOn = useAction(
    () => api.put(`/projects/${project.id}/feedback/settings`, { ...settings, enabled: true }),
    {
      refresh: [keys.project(project.id)],
      done: 'The feedback board is on',
    },
  );

  return (
    <div className="ds-stack st-column">
      <Panel title="Enable feedback board">
        <div className="ds-stack">
          <p>
            Adds a public board at <code className="ds-mono">/_feedback</code> where readers can submit
            requests, report bugs, and vote.
          </p>
          <p className="ds-muted">
            Supports moderation and optional GitHub issue sync. Nothing is public until you turn it on.
          </p>
          <div className="st-panel-actions">
            <Button variant="primary" busy={turnOn.busy} onClick={() => turnOn.run()}>
              Enable feedback board
            </Button>
          </div>
          {turnOn.problem && <Callout tone="danger">{turnOn.problem.detail}</Callout>}
        </div>
      </Panel>
    </div>
  );
}

/**
 * The board itself: requests by votes, each opening its detail, with the
 * decision panel for the one that is open. Voting is the community's; the
 * status is the team's.
 */
function Board({ settings }: { settings: FeedbackSettings }) {
  const { project, can } = useProject();
  const [kind, setKind] = useState<'all' | FeedbackKind>('all');
  const [status, setStatus] = useState<'all' | FeedbackStatus>('all');
  const [search, setSearch] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);

  const query = [
    kind === 'all' ? '' : `kind=${kind}`,
    status === 'all' ? '' : `status=${status}`,
    search.trim() ? `search=${encodeURIComponent(search.trim())}` : '',
    waiting ? 'waiting=true' : '',
  ]
    .filter(Boolean)
    .join('&');
  const board = useFeedback(project.id, query ? `?${query}` : '');
  const analytics = useFeedbackAnalytics(project.id);

  return (
    <div className="ds-stack st-column">
      <Loaded query={analytics}>{(data) => <Numbers data={data} />}</Loaded>

      <Panel
        title="Requests"
        extra={
          <label className="ds-check st-inline">
            <input type="checkbox" checked={waiting} onChange={(event) => setWaiting(event.target.checked)} />
            Waiting for approval
          </label>
        }
      >
        <div className="st-filters">
          <SelectField
            label="Kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as 'all' | FeedbackKind)}
          >
            <option value="all">Everything</option>
            <option value="feature">Feature requests</option>
            <option value="bug">Bug reports</option>
          </SelectField>
          <SelectField
            label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value as 'all' | FeedbackStatus)}
          >
            <option value="all">Any status</option>
            {(['open', 'planned', 'in_progress', 'shipped', 'declined'] as FeedbackStatus[]).map((value) => (
              <option key={value} value={value}>
                {STATUS_LABEL[value]}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Search"
            type="search"
            value={search}
            placeholder="Words in the title or description"
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <Loaded query={board}>
          {(data) =>
            data.posts.length === 0 ? (
              <Empty title="Nothing here yet">
                {waiting
                  ? 'No request is waiting for approval.'
                  : 'When someone asks for something on the board, it appears here.'}
              </Empty>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table st-table">
                  <thead>
                    <tr>
                      <th scope="col">Request</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="ds-num">
                        Votes
                      </th>
                      <th scope="col" className="ds-num">
                        Comments
                      </th>
                      <th scope="col">Issue</th>
                      <th scope="col">
                        <span className="ds-sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.posts.map((post) => (
                      <tr key={post.id}>
                        <td data-label="Request">
                          <div className="st-strong">{post.title}</div>
                          <div className="ds-muted t-small">
                            {post.kind === 'bug' ? 'Bug' : 'Request'} · {post.authorName} ·{' '}
                            <time dateTime={new Date(post.createdAt).toISOString()}>
                              {timeAgo(post.createdAt)}
                            </time>
                            {!post.visible && ' · waiting for approval'}
                          </div>
                        </td>
                        <td data-label="Status">
                          <span className={`ds-badge ${STATUS_TONE[post.status]}`}>
                            {STATUS_LABEL[post.status]}
                          </span>
                          {post.roadmap && (
                            <span className="ds-muted t-small"> {COLUMN_LABEL[post.roadmap]}</span>
                          )}
                        </td>
                        <td className="ds-num" data-label="Votes">
                          {post.votes}
                        </td>
                        <td className="ds-num" data-label="Comments">
                          {post.comments}
                        </td>
                        <td data-label="Issue">
                          {post.issue ? (
                            <a href={post.issue.url} rel="noreferrer noopener">
                              #{post.issue.number}
                            </a>
                          ) : (
                            <span className="ds-muted">None</span>
                          )}
                        </td>
                        <td className="st-end">
                          <Button small onClick={() => setChosen(post.id)}>
                            Open
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Loaded>
      </Panel>

      {chosen && (
        <Detail
          postId={chosen}
          settings={settings}
          canDecide={can('reviewer')}
          onClose={() => setChosen(null)}
        />
      )}

      {can('admin') && <SettingsPanel settings={settings} />}
    </div>
  );
}

function Numbers({ data }: { data: FeedbackAnalytics }) {
  const median = data.medianDecisionDays === null ? '—' : `${data.medianDecisionDays.toFixed(1)} days`;
  return (
    <div className="st-stats">
      <Stat label="Requests" value={String(data.totals.posts)} note={`${data.byKind.bug} bugs`} />
      <Stat label="Votes" value={String(data.totals.votes)} note={`${data.votesLast30Days} in 30 days`} />
      <Stat
        label="Shipped"
        value={String(data.totals.shipped)}
        note={`${data.totals.open} waiting for a decision`}
      />
      <Stat label="Time to a decision" value={median} note="median, from request to answer" />
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="ds-panel st-stat">
      <div className="ds-muted t-small">{label}</div>
      <div className="st-stat-value">{value}</div>
      <div className="ds-muted t-small">{note}</div>
    </div>
  );
}

interface DetailAnswer {
  post: FeedbackPost;
  comments: FeedbackComment[];
  events: FeedbackEvent[];
}

function Detail({
  postId,
  settings,
  canDecide,
  onClose,
}: {
  postId: string;
  settings: FeedbackSettings;
  canDecide: boolean;
  onClose(): void;
}) {
  const { project } = useProject();
  const detail = useQuery({
    queryKey: [...keys.project(project.id), 'feedback-post', postId],
    queryFn: () => api.get<DetailAnswer>(`/projects/${project.id}/feedback/${postId}`),
  });

  return (
    <Loaded query={detail}>
      {(data) => (
        <Panel
          title={data.post.title}
          extra={
            <Button small onClick={onClose}>
              Close
            </Button>
          }
        >
          <div className="ds-stack st-column">
            <p className="ds-muted t-small">
              {data.post.kind === 'bug' ? 'Bug report' : 'Feature request'} by {data.post.authorName} ·{' '}
              {formatDateTime(data.post.createdAt)} · {plural(data.post.votes, 'vote')}
            </p>
            {data.post.body && <p className="st-pre">{data.post.body}</p>}

            {canDecide ? (
              <Decision post={data.post} settings={settings} />
            ) : (
              <Callout tone="info">
                A reviewer decides what happens to a request. You can read it and comment.
              </Callout>
            )}

            <Comments post={data.post} comments={data.comments} canDecide={canDecide} />
            <History events={data.events} />
          </div>
        </Panel>
      )}
    </Loaded>
  );
}

/**
 * The team's decision on one request. A reason is required (the community
 * reads it), and a status that ships anything asks which release, so the
 * changelog and the board cannot disagree.
 */
function Decision({ post, settings }: { post: FeedbackPost; settings: FeedbackSettings }) {
  const { project } = useProject();
  const [status, setStatus] = useState<FeedbackStatus>(post.status === 'duplicate' ? 'open' : post.status);
  const [roadmap, setRoadmap] = useState<RoadmapColumn | ''>(post.roadmap ?? '');
  const [note, setNote] = useState(post.decisionNote ?? '');
  const onRoadmap = status === 'planned' || status === 'in_progress';

  const decide = useAction(
    () =>
      api.post(`/projects/${project.id}/feedback/${post.id}/decision`, {
        status,
        roadmap: onRoadmap ? roadmap || null : null,
        note: note.trim() || null,
      }),
    {
      refresh: [keys.project(project.id)],
      done: `Moved to ${STATUS_LABEL[status].toLowerCase()}`,
      inline: true,
    },
  );

  const issue = useAction(() => api.post(`/projects/${project.id}/feedback/${post.id}/issue`, {}), {
    refresh: [keys.project(project.id)],
    done: 'Issue opened',
    inline: true,
  });

  const approve = useAction(
    () => api.patch(`/projects/${project.id}/feedback/${post.id}`, { visible: true }),
    { refresh: [keys.project(project.id)], done: 'Approved', inline: true },
  );

  return (
    <div className="ds-panel">
      <h3 className="st-panel-title">Decision</h3>
      <div className="st-filters">
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value as FeedbackStatus)}
        >
          {(['open', 'planned', 'in_progress', 'shipped', 'declined'] as FeedbackStatus[]).map((value) => (
            <option key={value} value={value}>
              {STATUS_LABEL[value]}
            </option>
          ))}
        </SelectField>
        {onRoadmap && (
          <SelectField
            label="Roadmap column"
            value={roadmap}
            onChange={(event) => setRoadmap(event.target.value as RoadmapColumn | '')}
          >
            <option value="">Next (default)</option>
            {settings.roadmapColumns.map((column) => (
              <option key={column} value={column}>
                {COLUMN_LABEL[column]}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <div className="ds-field">
        <label htmlFor={`note-${post.id}`}>Why</label>
        <textarea
          id={`note-${post.id}`}
          className="ds-textarea"
          value={note}
          maxLength={2000}
          placeholder="The community reads this. Say what changed your mind."
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="st-actions">
        <Button variant="primary" busy={decide.busy} onClick={() => decide.run()}>
          Save decision
        </Button>
        {!post.visible && (
          <Button busy={approve.busy} onClick={() => approve.run()}>
            Approve and publish
          </Button>
        )}
        {!post.issue && (
          <Button busy={issue.busy} onClick={() => issue.run()}>
            Open a GitHub issue
          </Button>
        )}
        {post.issue && (
          <a className="ds-btn ds-btn--ghost" href={post.issue.url} rel="noreferrer noopener">
            Issue #{post.issue.number}
          </a>
        )}
      </div>
      {decide.problem && <Callout tone="danger">{decide.problem.detail}</Callout>}
      {issue.problem && <Callout tone="danger">{issue.problem.detail}</Callout>}
      {approve.problem && <Callout tone="danger">{approve.problem.detail}</Callout>}
    </div>
  );
}

function Comments({
  post,
  comments,
  canDecide,
}: {
  post: FeedbackPost;
  comments: FeedbackComment[];
  canDecide: boolean;
}) {
  const { project } = useProject();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);

  const add = useAction(
    () =>
      api.post(`/projects/${project.id}/feedback/${post.id}/comments`, {
        body,
        internal: internal && canDecide,
      }),
    {
      refresh: [keys.project(project.id)],
      done: 'Comment added',
      inline: true,
      onDone: () => setBody(''),
    },
  );

  return (
    <div className="ds-panel">
      <h3 className="st-panel-title">{plural(comments.length, 'comment')}</h3>
      {comments.length === 0 ? (
        <p className="ds-muted">No comments yet.</p>
      ) : (
        <ul className="ds-divide st-list">
          {comments.map((comment) => (
            <li className="ds-item" key={comment.id}>
              <span className="ds-item-main">
                <span className="ds-item-title">
                  {comment.authorName}
                  {comment.internal && <span className="ds-badge ds-badge--outline"> Internal</span>}
                </span>
                <span className="ds-item-sub">{formatDateTime(comment.createdAt)}</span>
                <span className="st-pre">{comment.body}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="ds-field">
        <label htmlFor={`comment-${post.id}`}>Add a comment</label>
        <textarea
          id={`comment-${post.id}`}
          className="ds-textarea"
          value={body}
          maxLength={10000}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>
      <div className="st-actions">
        <Button busy={add.busy} disabled={!body.trim()} onClick={() => add.run()}>
          Comment
        </Button>
        {canDecide && (
          <label className="ds-check st-inline">
            <input
              type="checkbox"
              checked={internal}
              onChange={(event) => setInternal(event.target.checked)}
            />
            Only the team sees this
          </label>
        )}
      </div>
      {add.problem && <Callout tone="danger">{add.problem.detail}</Callout>}
    </div>
  );
}

function History({ events }: { events: FeedbackEvent[] }) {
  if (events.length === 0) return null;
  return (
    <div className="ds-panel">
      <h3 className="st-panel-title">History</h3>
      <ul className="ds-divide st-list">
        {events.map((event) => (
          <li className="ds-item ds-item--dense" key={event.id}>
            <span className="ds-item-main">
              <span className="ds-item-title">{describe(event)}</span>
              <span className="ds-item-sub">
                {event.actor} · {formatDateTime(event.createdAt)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One line a person can read, from the stored detail. */
/** One past event as a sentence, for the history list. */
function describe(event: FeedbackEvent): string {
  const detail = event.detail as Record<string, unknown>;
  const from = typeof detail.from === 'string' ? detail.from : null;
  const to = typeof detail.to === 'string' ? detail.to : null;
  const note = typeof detail.note === 'string' ? detail.note : null;
  switch (event.kind) {
    case 'created':
      return 'Request written';
    case 'status':
      return `Status ${from ?? '?'} → ${to ?? '?'}${note ? `: ${note}` : ''}`;
    case 'roadmap':
      return `Roadmap ${from ?? 'none'} → ${to ?? 'none'}`;
    case 'merged':
      return detail.into ? 'Merged into another request' : 'Another request was merged here';
    case 'issue':
      return `GitHub issue ${String(detail.action ?? 'updated')}`;
    case 'changelog':
      return `Shipped in "${String(detail.title ?? 'a changelog entry')}"`;
    case 'approved':
      return 'Approved and published';
    case 'settings':
      return 'Board settings changed';
    default:
      return event.kind;
  }
}

/** How the board behaves: on or off, who may post, moderation and the GitHub link. */
function SettingsPanel({ settings }: { settings: FeedbackSettings }) {
  const { project } = useProject();
  const [moderation, setModeration] = useState(settings.moderation);
  const [allowAnonymous, setAllowAnonymous] = useState(settings.allowAnonymous);
  const [githubIssues, setGithubIssues] = useState(settings.githubIssues);

  const save = useAction(
    () =>
      api.put(`/projects/${project.id}/feedback/settings`, {
        ...settings,
        moderation,
        allowAnonymous,
        githubIssues,
      }),
    { refresh: [keys.project(project.id)], done: 'Settings saved', inline: true },
  );

  return (
    <Panel title="Board settings">
      <div className="ds-stack st-column">
        <label className="ds-check">
          <input
            type="checkbox"
            checked={allowAnonymous}
            onChange={(event) => setAllowAnonymous(event.target.checked)}
          />
          Readers who are not signed in may post and vote
        </label>
        <label className="ds-check">
          <input
            type="checkbox"
            checked={moderation}
            onChange={(event) => setModeration(event.target.checked)}
          />
          New requests wait for approval before anyone else sees them
        </label>
        <label className="ds-check">
          <input
            type="checkbox"
            checked={githubIssues}
            onChange={(event) => setGithubIssues(event.target.checked)}
          />
          Open a GitHub issue for every new request
        </label>
        <div className="st-actions">
          <Button variant="primary" busy={save.busy} onClick={() => save.run()}>
            Save settings
          </Button>
        </div>
        {save.problem && <Callout tone="danger">{save.problem.detail}</Callout>}
      </div>
    </Panel>
  );
}
