/**
 * The changelog: what shipped, written for the people who asked for it.
 *
 * An entry is a draft until it is published, and publishing it marks the requests it names
 * as shipped. That link is the point: the person who voted sees their idea move without
 * anyone having to remember to update two places.
 */
import type { ChangelogEntry, FeedbackPost } from '@mdxnew/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useChangelog } from '../data.ts';
import { formatDateTime, plural } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { TextField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { useProject } from './project.tsx';

/** The list of entries, and the form that publishes a new one. */
export function ChangelogScreen() {
  const { project, can } = useProject();
  const entries = useChangelog(project.id);

  return (
    <Page
      title="Changelog"
      description="Release notes for your readers. Publishing an entry marks linked requests as shipped."
    >
      <div className="ds-stack st-column">
        {can('reviewer') && <NewEntry />}
        <Loaded query={entries}>
          {(list) =>
            list.length === 0 ? (
              <div className="ds-panel">
                <Empty title="No entries yet">Write the first one when something ships.</Empty>
              </div>
            ) : (
              <Panel title="Entries" flush>
                <ul className="ds-divide st-list">
                  {list.map((entry) => (
                    <li className="ds-item" key={entry.id}>
                      <span className="ds-item-main">
                        <span className="ds-item-title">
                          {entry.title}{' '}
                          <span
                            className={`ds-badge ${entry.status === 'published' ? 'ds-badge--success' : 'ds-badge--outline'}`}
                          >
                            {entry.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                        </span>
                        <span className="ds-item-sub">
                          {entry.version ? `${entry.version} · ` : ''}
                          {entry.publishedAt
                            ? `published ${formatDateTime(entry.publishedAt)}`
                            : `written ${formatDateTime(entry.createdAt)}`}
                          {entry.posts.length > 0 && ` · answers ${plural(entry.posts.length, 'request')}`}
                        </span>
                        {entry.body && <span className="st-pre">{entry.body}</span>}
                      </span>
                      {can('reviewer') && <EntryActions entry={entry} />}
                    </li>
                  ))}
                </ul>
              </Panel>
            )
          }
        </Loaded>
      </div>
    </Page>
  );
}

function EntryActions({ entry }: { entry: ChangelogEntry }) {
  const { project } = useProject();
  const publish = useAction(() => api.post(`/projects/${project.id}/changelog/${entry.id}/publish`, {}), {
    refresh: [keys.project(project.id)],
    done: 'Published',
    inline: true,
  });
  const remove = useAction(() => api.delete(`/projects/${project.id}/changelog/${entry.id}`), {
    refresh: [keys.project(project.id)],
    done: 'Entry deleted',
    inline: true,
  });

  return (
    <span className="st-inline">
      {entry.status === 'draft' && (
        <Button small variant="primary" busy={publish.busy} onClick={() => publish.run()}>
          Publish
        </Button>
      )}
      <Button small busy={remove.busy} onClick={() => remove.run()}>
        Delete
      </Button>
      {publish.problem && <Callout tone="danger">{publish.problem.detail}</Callout>}
      {remove.problem && <Callout tone="danger">{remove.problem.detail}</Callout>}
    </span>
  );
}

/** Writing an entry, with the shipped requests it can answer. */
function NewEntry() {
  const { project } = useProject();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [version, setVersion] = useState('');
  const [postIds, setPostIds] = useState<string[]>([]);

  // Only requests that are not already shipped are worth offering.
  const candidates = useQuery({
    queryKey: [...keys.project(project.id), 'feedback', 'changelog-candidates'],
    queryFn: () => api.get<{ posts: FeedbackPost[] }>(`/projects/${project.id}/feedback?sort=new&limit=100`),
    select: (data) => data.posts.filter((post) => post.status !== 'shipped' && post.status !== 'duplicate'),
  });

  const create = useAction(
    () =>
      api.post(`/projects/${project.id}/changelog`, {
        title,
        body,
        version: version.trim() || null,
        postIds,
      }),
    {
      refresh: [keys.project(project.id)],
      done: 'Draft saved',
      inline: true,
      onDone: () => {
        setTitle('');
        setBody('');
        setVersion('');
        setPostIds([]);
      },
    },
  );

  return (
    <Panel title="Write an entry">
      <div className="ds-stack st-column">
        <TextField
          label="Title"
          value={title}
          maxLength={160}
          placeholder="What changed, in one line"
          onChange={(event) => setTitle(event.target.value)}
        />
        <TextField
          label="Version"
          value={version}
          maxLength={40}
          placeholder="Optional, such as 2.4.0"
          onChange={(event) => setVersion(event.target.value)}
        />
        <div className="ds-field">
          <label htmlFor="changelog-body">What changed</label>
          <textarea
            id="changelog-body"
            className="ds-textarea"
            value={body}
            maxLength={40000}
            placeholder="Plain words. What can someone do now that they could not before?"
            onChange={(event) => setBody(event.target.value)}
          />
        </div>
        <Loaded query={candidates}>
          {(posts) =>
            posts.length === 0 ? (
              <p className="ds-muted">No open request to answer yet.</p>
            ) : (
              <fieldset className="ds-field st-fieldset">
                <legend>Requests this answers</legend>
                <div className="st-scroll st-checks">
                  {posts.map((post) => (
                    <label className="ds-check" key={post.id}>
                      <input
                        type="checkbox"
                        checked={postIds.includes(post.id)}
                        onChange={(event) =>
                          setPostIds((current) =>
                            event.target.checked
                              ? [...current, post.id]
                              : current.filter((id) => id !== post.id),
                          )
                        }
                      />
                      {post.title}
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          }
        </Loaded>
        <div className="st-actions">
          <Button
            variant="primary"
            busy={create.busy}
            disabled={title.trim().length < 4}
            onClick={() => create.run()}
          >
            Save as a draft
          </Button>
        </div>
        {create.problem && <Callout tone="danger">{create.problem.detail}</Callout>}
      </div>
    </Panel>
  );
}
