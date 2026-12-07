/**
 * Changes waiting for a person: edits made here and drafts proposed by agents. The mark
 * beside each one says where it came from, as it does everywhere in the product.
 */
import type { AgentChange } from '@mdxnew/api-contract';
import { Link } from '@tanstack/react-router';
import { api } from '../api.ts';
import { keys, useChanges, useMembers } from '../data.ts';
import { plural, timeAgo } from '../format.ts';
import { useWorkspace } from '../shell.tsx';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Diff } from '../ui/diff.tsx';
import { Page } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { useToast } from '../ui/toast.tsx';
import { useProject } from './project.tsx';

export function ChangesScreen() {
  const { project } = useProject();
  const changes = useChanges(project.id);

  return (
    <Page
      title="Changes"
      description="Edits waiting for review. Nothing reaches your published branch until its pull request is merged."
    >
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
                Edits made in the dashboard and drafts from your agents are listed here.
              </Empty>
            </div>
          ) : (
            <ul className="st-changes">
              {list.map((change, index) => (
                <li key={change.id}>
                  <Change change={change} open={index === 0 && change.status === 'proposed'} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Page>
  );
}

/** Whose work a change is, in words and as a provenance mark. */
function useAuthor(actor: string): { name: string; agent: boolean } {
  const { org, session } = useWorkspace();
  const members = useMembers(org.id).data?.members ?? [];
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

function Change({ change, open }: { change: AgentChange; open: boolean }) {
  const { project, can } = useProject();
  const author = useAuthor(change.actor);
  const toast = useToast();
  const refresh = [[...keys.project(project.id), 'changes']];
  const url = `/projects/${project.id}/changes/${change.id}`;
  const accept = useAction(() => api.post(`${url}/apply`, {}), {
    refresh,
    done: 'Pull request opened',
    inline: true,
  });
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
    <details className="st-change" open={open}>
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
            <Diff key={file.path} file={file.path} diff={file.diff} />
          ))}
          {accept.problem && <Callout tone="warning">{accept.problem.detail}</Callout>}
          <div className="st-actions">
            {change.status === 'proposed' && can('reviewer') && (
              <>
                <Button variant="primary" busy={accept.busy} onClick={() => accept.run()}>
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
    </details>
  );
}
