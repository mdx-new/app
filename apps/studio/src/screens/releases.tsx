/** Every upload the server kept, and the way back to an earlier one. */
import type { Exposure, ReleaseList } from '@mdxnew/api-contract';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useReleases } from '../data.ts';
import { formatDateTime, plural, shortCommit, timeAgo } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Icon } from '../ui/icon.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { describeEvent } from './overview.tsx';
import { useProject } from './project.tsx';

type Release = ReleaseList['releases'][number];

/** The kept releases, newest first, each restorable after a confirmation. */
export function ReleasesScreen() {
  const { project } = useProject();
  const releases = useReleases(project.id);

  return (
    <Page
      title="Releases"
      description="Every publish is saved for instant rollbacks. The latest 20 releases are kept."
    >
      <Loaded query={releases}>{(data) => <ReleaseTable data={data} />}</Loaded>
    </Page>
  );
}

const label = (release: Release) =>
  release.commit ? shortCommit(release.commit) : `from ${formatDateTime(release.createdAt)}`;

function ReleaseTable({ data }: { data: ReleaseList }) {
  const { can } = useProject();
  const [chosen, setChosen] = useState<Release | null>(null);
  const liveId = data.environments.find((e) => e.name === 'production')?.releaseId;
  const live = data.releases.find((r) => r.id === liveId);

  if (data.releases.length === 0) {
    return (
      <div className="ds-panel">
        <Empty title="No releases yet">The first publish creates one.</Empty>
      </div>
    );
  }

  return (
    <div className="ds-stack st-column">
      <div className="ds-table-wrap">
        <table className="ds-table st-table">
          <thead>
            <tr>
              <th scope="col">Release</th>
              <th scope="col">Published by</th>
              <th scope="col">Pages</th>
              <th scope="col">Where it shows</th>
              {can('reviewer') && (
                <th scope="col">
                  <span className="ds-sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {data.releases.map((release) => {
              const shown = data.environments.filter((e) => e.releaseId === release.id);
              const newer = live ? release.createdAt > live.createdAt : true;
              return (
                <tr key={release.id}>
                  <td className="st-nowrap" data-label="Release">
                    <div className="ds-mono">
                      {release.commit ? shortCommit(release.commit) : 'No commit'}
                    </div>
                    <div className="ds-muted t-small">
                      {release.branch && `${release.branch} · `}
                      <time
                        dateTime={new Date(release.createdAt).toISOString()}
                        title={formatDateTime(release.createdAt)}
                      >
                        {timeAgo(release.createdAt)}
                      </time>
                    </div>
                  </td>
                  <td data-label="Published by">{release.createdByName}</td>
                  <td className="ds-num" data-label="Pages">
                    {release.pageCount}
                  </td>
                  <td className="st-nowrap" data-label="Shows">
                    {shown.map((environment) => (
                      <span
                        key={environment.name}
                        className={`ds-badge st-badge ${environment.name === 'production' ? 'ds-badge--success' : 'ds-badge--outline'}`}
                      >
                        {environment.name === 'production' ? 'Live' : `Preview: ${environment.name}`}
                      </span>
                    ))}
                  </td>
                  {can('reviewer') && (
                    <td className="st-end">
                      {release.id !== liveId && (
                        <Button small onClick={() => setChosen(release)}>
                          {newer ? 'Publish' : 'Restore'}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Panel title="History of the live site" flush>
        <ul className="ds-divide st-list">
          {data.history.map((event) => (
            <li className="ds-item" key={event.id}>
              <Icon name={event.action === 'rollback' ? 'undo' : 'upload'} />
              <span className="ds-item-main">
                <span className="ds-item-title">
                  {event.actorName} {describeEvent(event)}
                </span>
                <span className="ds-item-sub">{formatDateTime(event.createdAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      {chosen && (
        <SwitchRelease
          release={chosen}
          newer={live ? chosen.createdAt > live.createdAt : true}
          onClose={() => setChosen(null)}
        />
      )}
    </div>
  );
}

/**
 * Changing what readers see. An older release carries older access rules, so the server
 * refuses to widen access until the person has seen which pages would open up.
 */
function SwitchRelease({ release, newer, onClose }: { release: Release; newer: boolean; onClose(): void }) {
  const { project } = useProject();
  const [exposed, setExposed] = useState<Exposure[] | null>(null);
  const verb = newer ? 'Publish' : 'Restore';

  const change = useAction(
    () =>
      api.post(`/projects/${project.id}/environments/production/${newer ? 'publish' : 'rollback'}`, {
        releaseId: release.id,
        ...(newer ? {} : { confirmAccessChanges: exposed !== null }),
      }),
    {
      refresh: [keys.project(project.id)],
      done: `${verb === 'Publish' ? 'Published' : 'Restored'} release ${label(release)}`,
      inline: true,
      onDone: onClose,
    },
  );

  // The first refusal lists the pages; pressing the button again confirms them.
  const refused = change.problem?.code === 'access_would_widen' ? change.problem.pages : undefined;
  if (refused && !exposed) setExposed(refused);

  return (
    <Dialog
      title={`${verb} release ${label(release)}?`}
      action={exposed ? 'Restore and widen access' : `${verb} release`}
      danger={exposed !== null}
      busy={change.busy}
      onClose={onClose}
      onAction={() => change.run()}
      wide={exposed !== null}
    >
      <p>
        Readers will see these {plural(release.pageCount, 'page')} right away. The current release stays in
        the list, so you can switch back.
      </p>
      {exposed && (
        <>
          <Callout tone="warning">
            {plural(exposed.length, 'page')} would become visible to more people than now. Check the list
            before you continue.
          </Callout>
          <ul className="ds-panel ds-divide st-list st-scroll">
            {exposed.map((page) => (
              <li className="ds-item ds-item--dense" key={page.route}>
                <span className="ds-item-main">
                  <span className="ds-item-title">{page.title}</span>
                  <span className="ds-item-sub">
                    {page.route} · {audienceName(page.from)} now, {audienceName(page.to)} after
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {change.problem && !refused && <Callout tone="danger">{change.problem.detail}</Callout>}
    </Dialog>
  );
}

const audienceName = (label: string) =>
  label === 'public'
    ? 'everyone'
    : label === 'removed'
      ? 'not published'
      : `${label.split('+').join(' or ')} only`;
