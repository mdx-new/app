/** The frame around every signed-in screen: sidebar, top bar and the phone drawer. */

import { roleAtLeast } from '@mdxnew/access-policy';
import type { Organization, Role, SessionInfo } from '@mdxnew/api-contract';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import { createContext, type ReactNode, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { api, auth } from './api.ts';
import { keys, useChanges, useProjectDetail, useProjects } from './data.ts';
import { initials } from './format.ts';
import { useAction } from './ui/action.ts';
import { AgentBar } from './ui/agent-bar.tsx';
import { Dialog } from './ui/dialog.tsx';
import { TextField } from './ui/field.tsx';
import { Icon } from './ui/icon.tsx';
import { Logo } from './ui/logo.tsx';
import { Menu } from './ui/menu.tsx';

type OrgWithRole = Organization & { role: Role };
interface Workspace {
  session: SessionInfo & { user: NonNullable<SessionInfo['user']> };
  org: OrgWithRole;
}

const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('This screen must be inside the signed-in shell.');
  return workspace;
}

const ORG_KEY = 'studio.org';
const readStored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Only a convenience; the first organization is used next time.
  }
};

const phone = window.matchMedia('(max-width: 719px)');
const usePhone = () =>
  useSyncExternalStore(
    (change) => {
      phone.addEventListener('change', change);
      return () => phone.removeEventListener('change', change);
    },
    () => phone.matches,
  );

export function Shell({ session, children }: { session: Workspace['session']; children: ReactNode }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const projectId = /\/projects\/([^/]+)/.exec(path)?.[1];
  // The organization follows the project being viewed; otherwise it is the last one chosen.
  const detail = useProjectDetail(projectId ?? '').data;
  const [chosen, setChosen] = useState(() => readStored(ORG_KEY));
  const wanted = (projectId && detail?.project.orgId) || chosen;
  const org = session.organizations.find((o) => o.id === wanted) ?? session.organizations[0]!;

  const [drawer, setDrawer] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const isPhone = usePhone();
  const canUseAgent = Boolean(projectId && detail && roleAtLeast(detail.role, 'reviewer'));

  useEffect(() => {
    if (!canUseAgent) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setAgentOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canUseAgent]);

  useEffect(() => {
    store(ORG_KEY, org.id);
  }, [org.id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: moving to another screen closes the drawer
  useEffect(() => setDrawer(false), [path]);

  useEffect(() => {
    document.body.dataset.drawer = drawer ? 'open' : '';
    if (!drawer) return;
    const onEscape = (event: KeyboardEvent) => event.key === 'Escape' && setDrawer(false);
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [drawer]);

  return (
    <WorkspaceContext.Provider value={{ session, org }}>
      <a className="st-skip" href="#main">
        Skip to content
      </a>
      {drawer && (
        <button
          type="button"
          className="app-scrim"
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <div className="app">
        {/* A closed drawer is off screen, so keyboard focus must not be able to reach it. */}
        <aside className="app-side" inert={isPhone && !drawer}>
          <Sidebar org={org} projectId={projectId} onOrg={setChosen} />
        </aside>
        <div className="app-body">
          <header className="app-top">
            <button
              type="button"
              className="ds-btn ds-btn--ghost ds-btn--icon app-menu-btn"
              aria-label="Open navigation"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <Icon name="menu" />
            </button>
            <Crumbs org={org} path={path} projectName={projectId ? detail?.project.name : undefined} />
            <span className="ds-spacer" />
            {canUseAgent && (
              <button
                type="button"
                className="ds-btn ds-btn--secondary ds-btn--sm st-agent-trigger"
                aria-keyshortcuts="Meta+J Control+J"
                onClick={() => setAgentOpen(true)}
              >
                <Icon name="agent" small />
                <span>Ask agent</span>
                <kbd className="ds-kbd hide-mobile">⌘J</kbd>
              </button>
            )}
            <ThemeToggle />
            <AccountMenu />
          </header>
          <main className="app-main" id="main" tabIndex={-1}>
            {children}
          </main>
        </div>
      </div>
      {agentOpen && projectId && detail && (
        <AgentBar
          projectId={projectId}
          projectName={detail.project.name}
          onClose={() => setAgentOpen(false)}
        />
      )}
    </WorkspaceContext.Provider>
  );
}

const PROJECT_SCREENS = [
  { to: '/projects/$projectId', label: 'Overview', icon: 'home', role: 'viewer' },
  { to: '/projects/$projectId/pages', label: 'Pages', icon: 'file-text', role: 'viewer' },
  { to: '/projects/$projectId/navigation', label: 'Navigation', icon: 'layers', role: 'reviewer' },
  { to: '/projects/$projectId/changes', label: 'Changes', icon: 'git-pull-request', role: 'viewer' },
  { to: '/projects/$projectId/theme', label: 'Theme', icon: 'palette', role: 'reviewer' },
  { to: '/projects/$projectId/releases', label: 'Releases', icon: 'history', role: 'viewer' },
  { to: '/projects/$projectId/feedback', label: 'Feedback', icon: 'message', role: 'viewer' },
  { to: '/projects/$projectId/roadmap', label: 'Roadmap', icon: 'columns', role: 'viewer' },
  { to: '/projects/$projectId/changelog', label: 'Changelog', icon: 'tag', role: 'viewer' },
  { to: '/projects/$projectId/repository', label: 'Repository', icon: 'git-branch', role: 'viewer' },
  { to: '/projects/$projectId/assistant', label: 'Assistant', icon: 'agent', role: 'viewer' },
  { to: '/projects/$projectId/access', label: 'Reader access', icon: 'lock', role: 'admin' },
  { to: '/projects/$projectId/tokens', label: 'Tokens', icon: 'key', role: 'admin' },
  { to: '/projects/$projectId/settings', label: 'Settings', icon: 'sliders', role: 'admin' },
] as const;

const SCREEN_NAMES: Record<string, string> = {
  pages: 'Pages',
  navigation: 'Navigation',
  changes: 'Changes',
  theme: 'Theme',
  edit: 'Edit page',
  releases: 'Releases',
  feedback: 'Feedback',
  roadmap: 'Roadmap',
  changelog: 'Changelog',
  repository: 'Repository',
  assistant: 'Assistant',
  access: 'Reader access',
  tokens: 'Tokens',
  settings: 'Settings',
};

function Sidebar({
  org,
  projectId,
  onOrg,
}: {
  org: OrgWithRole;
  projectId?: string;
  onOrg(id: string): void;
}) {
  const detail = useProjectDetail(projectId ?? '').data;
  const siteUrl = projectId && detail?.environments.length ? detail.siteUrl : null;
  const waiting = useChanges(projectId ?? '').data?.filter((c) => c.status === 'proposed').length ?? 0;
  const editing = useRouterState({ select: (state) => state.location.pathname.endsWith('/edit') });

  return (
    <>
      <Link className="brand" to="/" aria-label="MDX.new, all projects">
        <Logo />
      </Link>
      <Switcher org={org} current={projectId ? detail?.project.name : undefined} onOrg={onOrg} />
      <nav className="ds-nav" aria-label="Main">
        {projectId ? (
          PROJECT_SCREENS.filter((s) => detail && roleAtLeast(detail.role, s.role)).map((screen) => (
            <Link
              key={screen.to}
              className="ds-nav-item"
              to={screen.to}
              params={{ projectId }}
              activeOptions={{ exact: true }}
              aria-label={
                screen.label === 'Changes' && waiting ? `Changes, ${waiting} waiting` : screen.label
              }
              title={screen.label}
              // The editor is reached through Pages, so Pages stays marked while it is open.
              {...(screen.label === 'Pages' && editing && { 'aria-current': 'true' as const })}
            >
              <Icon name={screen.icon} />
              <span>{screen.label}</span>
              {/* Drawn by the stylesheet; the link's name already says how many are waiting. */}
              {screen.label === 'Changes' && waiting > 0 && <span className="count" data-count={waiting} />}
            </Link>
          ))
        ) : (
          <Link
            className="ds-nav-item"
            to="/"
            activeOptions={{ exact: true }}
            aria-label="Projects"
            title="Projects"
          >
            <Icon name="layers" />
            <span>Projects</span>
          </Link>
        )}
        <div className="ds-nav-label">Organization</div>
        <Link className="ds-nav-item" to="/members" aria-label="Members" title="Members">
          <Icon name="users" />
          <span>Members</span>
        </Link>
      </nav>
      {siteUrl && (
        <div className="side-foot">
          <a
            className="ds-nav-item"
            href={siteUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="View published site"
            title="View published site"
          >
            <Icon name="external" />
            <span>View published site</span>
          </a>
        </div>
      )}
    </>
  );
}

function Switcher({ org, current, onOrg }: { org: OrgWithRole; current?: string; onOrg(id: string): void }) {
  const { session } = useWorkspace();
  const projects = useProjects(org.id).data ?? [];
  const [creating, setCreating] = useState(false);
  const label = current ?? org.name;

  return (
    <>
      <Menu
        label={`${label}: switch project or organization`}
        className="project-switch"
        trigger={
          <>
            <span
              className="project-glyph"
              aria-hidden="true"
              data-letter={label.slice(0, 1).toUpperCase()}
            />
            <span className="ds-truncate ds-grow">{label}</span>
            <Icon name="chevrons-up-down" small />
          </>
        }
      >
        {(close) => (
          <>
            <div className="ds-menu-label">Projects</div>
            {projects.map((project) => (
              <Link
                key={project.id}
                role="menuitem"
                className="ds-menu-item"
                to="/projects/$projectId"
                params={{ projectId: project.id }}
                onClick={close}
              >
                {project.name}
              </Link>
            ))}
            <Link role="menuitem" className="ds-menu-item" to="/" onClick={close}>
              <Icon name="layers" small />
              All projects
            </Link>
            <hr />
            <div className="ds-menu-label">Organizations</div>
            {session.organizations.map((item) => (
              <Link
                key={item.id}
                role="menuitem"
                className="ds-menu-item"
                to="/"
                aria-current={item.id === org.id ? 'true' : undefined}
                onClick={() => {
                  onOrg(item.id);
                  close();
                }}
              >
                {item.name}
                {item.id === org.id && <Icon name="check" small />}
              </Link>
            ))}
            {session.canCreateOrganization && (
              <button
                type="button"
                role="menuitem"
                className="ds-menu-item"
                onClick={() => {
                  close();
                  setCreating(true);
                }}
              >
                <Icon name="plus" small />
                New organization
              </button>
            )}
          </>
        )}
      </Menu>
      {creating && <NewOrganization onClose={() => setCreating(false)} onCreated={onOrg} />}
    </>
  );
}

function NewOrganization({ onClose, onCreated }: { onClose(): void; onCreated(id: string): void }) {
  const [name, setName] = useState('');
  const create = useAction(() => api.post<Organization>('/organizations', { name }), {
    refresh: [keys.session],
    done: 'Organization created',
    inline: true,
    onDone: (org) => {
      onCreated(org.id);
      onClose();
    },
  });
  return (
    <Dialog
      title="New organization"
      action="Create organization"
      busy={create.busy}
      onClose={onClose}
      onAction={create.run}
    >
      <TextField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint="A company or team. Its members share its projects."
        error={create.errorFor('name') ?? create.errorFor()}
        autoFocus
        required
        maxLength={80}
      />
    </Dialog>
  );
}

function Crumbs({ org, path, projectName }: { org: OrgWithRole; path: string; projectName?: string }) {
  const screen = SCREEN_NAMES[path.split('/')[3] ?? ''] ?? 'Overview';
  const current = projectName ? screen : path.endsWith('/members') ? 'Members' : 'Projects';
  return (
    <nav className="ds-crumbs" aria-label="Breadcrumb">
      <span className="hide-mobile ds-truncate">{projectName ?? org.name}</span>
      <span className="hide-mobile">
        <Icon name="chevron-right" />
      </span>
      <span aria-current="page">{current}</span>
    </nav>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState(
    () =>
      document.documentElement.dataset.theme ??
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  );
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"
      aria-label={`Use ${next} theme`}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        store('studio.theme', next);
        setTheme(next);
      }}
    >
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

function AccountMenu() {
  const { session } = useWorkspace();
  const client = useQueryClient();
  const { user } = session;
  const signOut = useMutation({
    mutationFn: () => auth('/sign-out', {}),
    // Forget everything that was loaded, so the next person sees none of it.
    onSettled: () => {
      client.clear();
      location.assign('/_studio/sign-in');
    },
  });

  return (
    <Menu
      // The initials shown on the button are part of its spoken name, so voice control works.
      label={`${initials(user.name, user.email)}, account: ${user.email}`}
      className="st-avatar-btn"
      align="right"
      trigger={
        <span className="ds-avatar" aria-hidden="true">
          {initials(user.name, user.email)}
        </span>
      }
    >
      {() => (
        <>
          <div className="ds-menu-label">
            {user.name && <div>{user.name}</div>}
            <div>{user.email}</div>
          </div>
          <button type="button" role="menuitem" className="ds-menu-item" onClick={() => signOut.mutate()}>
            <Icon name="log-out" small />
            Sign out
          </button>
        </>
      )}
    </Menu>
  );
}
