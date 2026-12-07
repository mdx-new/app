/**
 * The roadmap: what is being worked on, in the order the team chose.
 *
 * Moving a request between columns is the same decision as on the feedback screen, so it
 * asks for the same reason. A roadmap without reasons is a list of guesses.
 */
import type { FeedbackPost, RoadmapColumn, RoadmapView } from '@mdxnew/api-contract';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useRoadmap } from '../data.ts';
import { plural } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { SelectField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { useProject } from './project.tsx';

const COLUMN_LABEL: Record<RoadmapColumn, string> = { now: 'Now', next: 'Next', later: 'Later' };

export function RoadmapScreen() {
  const { project, can } = useProject();
  const roadmap = useRoadmap(project.id);

  return (
    <Page
      title="Roadmap"
      description="What is planned and what is next. Every item came from a request, and moving one asks for the reason the community will read."
    >
      <Loaded query={roadmap}>
        {(data) =>
          data.columns.every((column) => column.posts.length === 0) && data.shipped.length === 0 ? (
            <div className="ds-panel">
              <Empty title="The roadmap is empty">
                Plan a request on the feedback screen and it appears here.
              </Empty>
            </div>
          ) : (
            <div className="ds-stack st-column">
              <div className="st-stats">
                {data.columns.map((column) => (
                  <div className="ds-panel st-stat" key={column.id}>
                    <div className="ds-muted t-small">{column.title}</div>
                    <div className="st-stat-value">{column.posts.length}</div>
                    <div className="ds-muted t-small">
                      {plural(
                        column.posts.reduce((sum, post) => sum + post.votes, 0),
                        'vote',
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {data.columns.map((column) => (
                <Panel key={column.id} title={column.title}>
                  {column.posts.length === 0 ? (
                    <p className="ds-muted">Nothing here yet.</p>
                  ) : (
                    <ul className="ds-divide st-list">
                      {column.posts.map((post) => (
                        <li className="ds-item" key={post.id}>
                          <span className="ds-item-main">
                            <span className="ds-item-title">{post.title}</span>
                            <span className="ds-item-sub">
                              {plural(post.votes, 'vote')} · {post.authorName}
                              {post.decisionNote ? ` · ${post.decisionNote}` : ''}
                            </span>
                          </span>
                          {can('reviewer') && <Move post={post} columns={data} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              ))}

              <Panel title="Shipped">
                {data.shipped.length === 0 ? (
                  <p className="ds-muted">Nothing has shipped yet.</p>
                ) : (
                  <ul className="ds-divide st-list">
                    {data.shipped.map((post) => (
                      <li className="ds-item" key={post.id}>
                        <span className="ds-item-main">
                          <span className="ds-item-title">{post.title}</span>
                          <span className="ds-item-sub">
                            {plural(post.votes, 'vote')}
                            {post.decisionNote ? ` · ${post.decisionNote}` : ''}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          )
        }
      </Loaded>
    </Page>
  );
}

/** Moves one request to another column, keeping it planned. */
function Move({ post, columns }: { post: FeedbackPost; columns: RoadmapView }) {
  const { project } = useProject();
  const [column, setColumn] = useState<RoadmapColumn>(post.roadmap ?? 'next');

  const move = useAction(
    () =>
      api.post(`/projects/${project.id}/feedback/${post.id}/decision`, {
        status: post.status,
        roadmap: column,
        note: post.decisionNote,
      }),
    { refresh: [keys.project(project.id)], done: `Moved to ${COLUMN_LABEL[column]}`, inline: true },
  );

  return (
    <span className="st-move">
      <SelectField
        label={`Column for ${post.title}`}
        hideLabel
        value={column}
        onChange={(event) => setColumn(event.target.value as RoadmapColumn)}
      >
        {columns.columns.map((option) => (
          <option key={option.id} value={option.id}>
            {option.title}
          </option>
        ))}
      </SelectField>
      <Button small busy={move.busy} disabled={column === post.roadmap} onClick={() => move.run()}>
        Move
      </Button>
      {move.problem && <Callout tone="danger">{move.problem.detail}</Callout>}
    </span>
  );
}
