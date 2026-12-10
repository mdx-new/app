/** Letting the server build the site from a Git repository, and what happened each time. */
import type { Build, BuildDetail, GitHubChoices, RepositorySettings } from '@mdxnew/api-contract';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { keys } from '../data.ts';
import { formatDateTime, shortCommit, timeAgo } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Copyable } from '../ui/code.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded, Loading } from '../ui/states.tsx';
import { useProject } from './project.tsx';

const STATUS: Record<Build['status'], { label: string; tone: string }> = {
  queued: { label: 'Waiting', tone: 'ds-badge--outline' },
  running: { label: 'Building', tone: 'ds-badge--info' },
  passed: { label: 'Published', tone: 'ds-badge--success' },
  failed: { label: 'Failed', tone: 'ds-badge--danger' },
  skipped: { label: 'Skipped', tone: 'ds-badge--outline' },
};
const working = (build: Build) => build.status === 'queued' || build.status === 'running';

/** Connecting a repository (or deploying from CI) and reading its build history. */
export function RepositoryScreen() {
  const { project, can } = useProject();
  const settings = useQuery({
    queryKey: [...keys.project(project.id), 'repository'],
    queryFn: () => api.get<RepositorySettings>(`/projects/${project.id}/repository`),
  });
  const [changing, setChanging] = useState(false);

  return (
    <Page
      title="Repository"
      description="Connect a Git repository to build on every push, or deploy from CI with docs deploy."
      narrow
    >
      <Loaded query={settings}>
        {(data) => (
          <div className="ds-stack st-column">
            {data.repository && !changing ? (
              <Connected settings={data} onChange={() => setChanging(true)} />
            ) : can('admin') ? (
              <Connect
                settings={data}
                onDone={() => setChanging(false)}
                onCancel={changing ? () => setChanging(false) : undefined}
              />
            ) : (
              <div className="ds-panel">
                <Empty title="No repository is connected">
                  An admin of the organization can connect one.
                </Empty>
              </div>
            )}
            <Builds />
          </div>
        )}
      </Loaded>
    </Page>
  );
}

function Connected({ settings, onChange }: { settings: RepositorySettings; onChange(): void }) {
  const { project, can } = useProject();
  const repository = settings.repository!;
  const [disconnecting, setDisconnecting] = useState(false);
  const refresh = [keys.project(project.id)];
  const build = useAction(() => api.post(`/projects/${project.id}/builds`, {}), {
    refresh,
    done: 'Build started',
  });
  const disconnect = useAction(() => api.delete(`/projects/${project.id}/repository`), {
    refresh,
    done: 'Repository disconnected',
    onDone: () => setDisconnecting(false),
  });

  return (
    <Panel
      title="Connected repository"
      extra={
        can('reviewer') && (
          <Button variant="primary" small icon="play" busy={build.busy} onClick={() => build.run()}>
            Build now
          </Button>
        )
      }
    >
      <div className="ds-stack">
        <dl className="ds-kv">
          <dt>Repository</dt>
          <dd className="ds-mono">{repository.remote}</dd>
          <dt>Branch</dt>
          <dd className="ds-mono">{repository.branch}</dd>
          <dt>Folder</dt>
          <dd className="ds-mono">{repository.docsRoot || 'top of the repository'}</dd>
          <dt>Builds start</dt>
          <dd>
            {repository.provider === 'github'
              ? 'On every push to the branch. Pull requests get a preview for members.'
              : 'When you press “Build now”.'}
          </dd>
        </dl>
        <p className="ds-muted t-small">
          Server builds never run components or plugins from the repository. If your pages need them, publish
          from CI instead.
        </p>
        {can('admin') && (
          <div className="ds-row">
            <Button small onClick={onChange}>
              Change
            </Button>
            <Button small variant="ghost" onClick={() => setDisconnecting(true)}>
              Disconnect
            </Button>
          </div>
        )}
      </div>
      {disconnecting && (
        <Dialog
          title="Disconnect the repository?"
          action="Disconnect repository"
          danger
          busy={disconnect.busy}
          onClose={() => setDisconnecting(false)}
          onAction={disconnect.run}
        >
          <p>The published site stays as it is. Pushes will no longer change it.</p>
        </Dialog>
      )}
    </Panel>
  );
}

type Provider = 'github' | 'generic';

function Connect({
  settings,
  onDone,
  onCancel,
}: {
  settings: RepositorySettings;
  onDone(): void;
  onCancel?(): void;
}) {
  const { project } = useProject();
  const current = settings.repository;
  const [provider, setProvider] = useState<Provider>(
    current?.provider ?? (settings.github.allowed ? 'github' : 'generic'),
  );
  const [remote, setRemote] = useState(current?.provider === 'generic' ? current.remote : '');
  const [token, setToken] = useState('');
  const [chosen, setChosen] = useState(
    current?.provider === 'github' ? `${current.installationId}:${current.remote}` : '',
  );
  const [branch, setBranch] = useState(current?.branch ?? 'main');
  const [docsRoot, setDocsRoot] = useState(current?.docsRoot ?? '');

  const choices = useQuery({
    queryKey: ['org', project.orgId, 'github'],
    queryFn: () => api.get<GitHubChoices>(`/organizations/${project.orgId}/github`),
    enabled: provider === 'github' && settings.github.allowed,
  });

  const connect = useAction(
    () => {
      const [installationId, repository] = chosen.split(':');
      return api.put(`/projects/${project.id}/repository`, {
        provider,
        branch,
        docsRoot,
        ...(provider === 'github' ? { installationId, repository } : { remote, token: token || undefined }),
      });
    },
    {
      refresh: [keys.project(project.id)],
      done: 'Repository connected. The first build has started.',
      inline: true,
      onDone,
    },
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    connect.run();
  };

  return (
    <Panel title={current ? 'Change the repository' : 'Connect a repository'}>
      <form className="ds-stack st-form" onSubmit={submit}>
        <SelectField
          label="Where is it?"
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as Provider);
            connect.reset();
          }}
        >
          <option value="github">GitHub, through this server’s GitHub App</option>
          <option value="generic">Any Git host, with its https address</option>
        </SelectField>

        {provider === 'github' ? (
          !settings.github.allowed ? (
            <GitHubSetup settings={settings} />
          ) : choices.data ? (
            <SelectField
              label="Repository"
              value={chosen}
              required
              onChange={(e) => {
                setChosen(e.target.value);
                const found = choices.data.installations
                  .flatMap((i) => i.repositories.map((r) => ({ value: `${i.id}:${r.fullName}`, ...r })))
                  .find((r) => r.value === e.target.value);
                if (found) setBranch(found.defaultBranch);
              }}
              error={connect.errorFor('repository')}
              hint={
                <>
                  Not listed?{' '}
                  <a className="ds-link" href={choices.data.installUrl} target="_blank" rel="noreferrer">
                    Give the App access on GitHub
                  </a>
                  , then reload.
                </>
              }
            >
              <option value="">Choose a repository</option>
              {choices.data.installations.map((installation) => (
                <optgroup key={installation.id} label={installation.account}>
                  {installation.repositories.map((r) => (
                    <option key={r.fullName} value={`${installation.id}:${r.fullName}`}>
                      {r.fullName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </SelectField>
          ) : choices.error ? (
            <Callout tone="danger">{choices.error.message}</Callout>
          ) : (
            <Loading />
          )
        ) : (
          <>
            <TextField
              label="Repository address"
              value={remote}
              onChange={(e) => setRemote(e.target.value)}
              placeholder="https://git.example.com/team/docs.git"
              spellCheck={false}
              autoCapitalize="none"
              error={connect.errorFor('remote')}
              required
            />
            <TextField
              label="Access token"
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              hint={
                current?.hasToken
                  ? 'A token is stored. Leave empty to keep it.'
                  : 'Only needed for a private repository. Give it read access only. It is stored encrypted.'
              }
            />
          </>
        )}

        {(provider === 'generic' || settings.github.allowed) && (
          <>
            <TextField
              label="Branch to publish"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              spellCheck={false}
              autoCapitalize="none"
              error={connect.errorFor('branch')}
              required
            />
            <TextField
              label="Folder"
              value={docsRoot}
              onChange={(e) => setDocsRoot(e.target.value)}
              spellCheck={false}
              autoCapitalize="none"
              placeholder="Leave empty for the top"
              hint="The folder that holds docs.config.json."
              error={connect.errorFor('docsRoot')}
            />
            {connect.errorFor() && <Callout tone="danger">{connect.errorFor()}</Callout>}
            <div className="ds-row">
              <Button type="submit" variant="primary" busy={connect.busy}>
                Connect and build
              </Button>
              {onCancel && (
                <Button variant="ghost" onClick={onCancel}>
                  Cancel
                </Button>
              )}
            </div>
          </>
        )}
      </form>
    </Panel>
  );
}

function GitHubSetup({ settings }: { settings: RepositorySettings }) {
  if (settings.github.configured) {
    return (
      <Callout tone="info">
        Only the organization that set up this server can use its GitHub App. Use the repository’s https
        address instead.
      </Callout>
    );
  }
  return (
    <>
      <Callout tone="info">
        This server has no GitHub App yet. The person who runs it can create one, set GITHUB_APP_ID,
        GITHUB_APP_PRIVATE_KEY_FILE and GITHUB_WEBHOOK_SECRET, and restart. The App needs read access to
        contents and pull requests, write access to commit statuses, and the Push and Pull request events.
      </Callout>
      <Copyable title="Webhook URL for the App" value={settings.github.webhookUrl} />
    </>
  );
}

function Builds() {
  const { project } = useProject();
  const client = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const builds = useQuery({
    queryKey: [...keys.project(project.id), 'builds'],
    queryFn: () => api.get<{ builds: Build[] }>(`/projects/${project.id}/builds`),
    select: (data) => data.builds,
    // Follow a build while it runs; otherwise look now and then for pushes.
    refetchInterval: (query) => (query.state.data?.builds.some(working) ? 1000 : 15_000),
  });

  // When a build finishes, what is live may have changed.
  const busy = builds.data?.some(working) ?? false;
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) void client.invalidateQueries({ queryKey: keys.project(project.id) });
    wasBusy.current = busy;
  }, [busy, client, project.id]);

  if (!builds.data?.length) return null;
  return (
    <section aria-label="Server builds">
      <div className="ds-table-wrap">
        <table className="ds-table st-table">
          <thead>
            <tr>
              <th scope="col">Build</th>
              <th scope="col">Result</th>
              <th scope="col">Where</th>
              <th scope="col">Started by</th>
              <th scope="col">
                <span className="ds-sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {builds.data.map((build) => (
              <tr key={build.id}>
                <td className="st-nowrap" data-label="Build">
                  <div className="ds-mono">{shortCommit(build.commit) || build.branch}</div>
                  <div className="ds-muted t-small" title={formatDateTime(build.createdAt)}>
                    {timeAgo(build.createdAt)}
                  </div>
                </td>
                <td data-label="Result">
                  <span className={`ds-badge ${STATUS[build.status].tone}`}>
                    {STATUS[build.status].label}
                  </span>
                </td>
                <td data-label="Where">
                  {build.environment === 'production' ? 'Live site' : build.environment}
                </td>
                <td data-label="Started by">{build.createdByName}</td>
                <td className="st-end">
                  <Button small variant="ghost" onClick={() => setOpen(build.id)}>
                    View log
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <BuildLog id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function BuildLog({ id, onClose }: { id: string; onClose(): void }) {
  const { project } = useProject();
  const build = useQuery({
    queryKey: [...keys.project(project.id), 'builds', id],
    queryFn: () => api.get<BuildDetail>(`/projects/${project.id}/builds/${id}`),
    refetchInterval: (query) => (query.state.data && working(query.state.data) ? 1000 : false),
  });
  return (
    <Dialog title="Build log" action="Close" noCancel wide onClose={onClose} onAction={onClose}>
      <Loaded query={build}>
        {(data) => (
          <pre className="st-log">
            {data.log || (working(data) ? 'Still building…' : 'Nothing was written.')}
          </pre>
        )}
      </Loaded>
    </Dialog>
  );
}
