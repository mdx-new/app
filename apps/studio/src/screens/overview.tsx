/** One project at a glance: what is live, where to see it and what happened lately. */
import type { HistoryEvent } from '@mdxnew/api-contract';
import { Link } from '@tanstack/react-router';
import { useReleases, useSession } from '../data.ts';
import { formatDateTime, plural, shortCommit, timeAgo } from '../format.ts';
import { Copyable } from '../ui/code.tsx';
import { Icon } from '../ui/icon.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Empty, Loaded } from '../ui/states.tsx';
import { useProject } from './project.tsx';

/** The project's landing screen: what is live, a link to it, and recent history. */
export function OverviewScreen() {
  const { project, environments, siteUrl, can } = useProject();
  const live = environments.find((e) => e.name === 'production');
  const previews = environments.filter((e) => e.name !== 'production');
  const adminUrl = useSession().data?.adminUrl ?? location.origin;

  const command = [
    `export DOCS_SERVER_URL=${adminUrl}`,
    `export DOCS_PROJECT=${project.id}`,
    'export DOCS_TOKEN=<your deploy token>',
    'docs deploy',
  ].join('\n');

  const publishing = (
    <Panel title="Publish from your computer or CI">
      <div className="ds-stack">
        <p className="ds-muted t-small">
          Run this in the folder that holds your pages.{' '}
          {can('admin') ? '' : 'An admin can give you a deploy token. '}
          Or{' '}
          <Link className="ds-link" to="/projects/$projectId/repository" params={{ projectId: project.id }}>
            let the server build from a repository
          </Link>
          .
        </p>
        <Copyable title="Terminal" value={command} />
        {can('admin') && (
          <Link
            className="ds-btn ds-btn--secondary"
            to="/projects/$projectId/tokens"
            params={{ projectId: project.id }}
          >
            Create a deploy token
          </Link>
        )}
      </div>
    </Panel>
  );

  return (
    <Page
      title={project.name}
      description={
        live ? (
          <>
            Last published {timeAgo(live.updatedAt)}
            {live.branch && (
              <>
                {' '}
                from <span className="ds-mono">{live.branch}</span>
              </>
            )}
            {live.commit && (
              <>
                {' '}
                at <span className="ds-mono">{shortCommit(live.commit)}</span>
              </>
            )}
            .
          </>
        ) : (
          'Nothing is published yet.'
        )
      }
      actions={
        live && (
          <a className="ds-btn ds-btn--primary" href={siteUrl} target="_blank" rel="noreferrer">
            <Icon name="external" small />
            Open site
          </a>
        )
      }
    >
      {live ? (
        <div className="grid grid--main">
          <div className="ds-stack st-column">
            <Activity />
            {previews.length > 0 && (
              <Panel title="Previews" flush>
                <ul className="ds-divide st-list">
                  {previews.map((preview) => (
                    <li key={preview.name}>
                      <a className="ds-item" href={preview.url} target="_blank" rel="noreferrer">
                        <Icon name="git-branch" />
                        <span className="ds-item-main">
                          <span className="ds-item-title">{preview.name}</span>
                          <span className="ds-item-sub">
                            {plural(preview.pageCount ?? 0, 'page')} · updated {timeAgo(preview.updatedAt)} ·
                            members only
                          </span>
                        </span>
                        <Icon name="external" small />
                      </a>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
          <div className="ds-stack st-column">
            <Panel
              title="Live site"
              extra={
                <span className="ds-row t-small">
                  <span className="ds-dot ds-dot--success" />
                  Live
                </span>
              }
            >
              <dl className="ds-kv">
                <dt>Address</dt>
                <dd>
                  <a className="ds-link" href={siteUrl} target="_blank" rel="noreferrer">
                    {new URL(siteUrl).host}
                  </a>
                </dd>
                <dt>Pages</dt>
                <dd className="ds-num">
                  <Link
                    className="ds-link"
                    to="/projects/$projectId/pages"
                    params={{ projectId: project.id }}
                  >
                    {plural(live.pageCount ?? 0, 'page')}
                  </Link>
                </dd>
                <dt>Branch</dt>
                <dd className="ds-mono">{live.branch || 'not recorded'}</dd>
                <dt>Published</dt>
                <dd>{formatDateTime(live.updatedAt)}</dd>
              </dl>
            </Panel>
            {publishing}
          </div>
        </div>
      ) : (
        <div className="grid grid--main">
          <div className="ds-panel">
            <Empty title="Publish your first pages">
              Add a folder of Markdown or MDX files, then publish it with the command on this screen. The site
              appears here as soon as the upload finishes.
            </Empty>
          </div>
          {publishing}
        </div>
      )}
    </Page>
  );
}

export const describeEvent = (event: HistoryEvent) =>
  `${event.action === 'rollback' ? 'restored' : 'published'} ${
    event.commit ? shortCommit(event.commit) : plural(event.pageCount ?? 0, 'page')
  }`;

function Activity() {
  const { project } = useProject();
  const releases = useReleases(project.id);
  return (
    <Panel
      title="Recent activity"
      flush
      extra={
        <Link
          className="ds-link t-small"
          to="/projects/$projectId/releases"
          params={{ projectId: project.id }}
        >
          All releases
        </Link>
      }
    >
      <Loaded query={releases}>
        {({ history }) => (
          <ul className="ds-divide st-list">
            {history.slice(0, 8).map((event) => (
              <li className="ds-item" key={event.id}>
                <Icon name={event.action === 'rollback' ? 'undo' : 'upload'} />
                <span className="ds-item-main">
                  <span className="ds-item-title">
                    {event.actorName} {describeEvent(event)}
                  </span>
                  <span className="ds-item-sub">
                    {timeAgo(event.createdAt)}
                    {event.branch && ` · ${event.branch}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </Panel>
  );
}
