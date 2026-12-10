/** The addresses of the dashboard. All of them start with /_studio. */

import type { PageTemplateKind } from '@mdxnew/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Navigate,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { auth } from './api.ts';
import { useSession } from './data.ts';
import { AccessScreen } from './screens/access.tsx';
import { AssistantScreen } from './screens/assistant.tsx';
import { AuthLayout, SetupScreen, SignInScreen } from './screens/auth.tsx';
import { ChangelogScreen } from './screens/changelog.tsx';
import { ChangesScreen } from './screens/changes.tsx';
import { EditorScreen } from './screens/editor.tsx';
import { FeedbackScreen } from './screens/feedback.tsx';
import { MembersScreen } from './screens/members.tsx';
import { NavigationScreen } from './screens/navigation.tsx';
import { OverviewScreen } from './screens/overview.tsx';
import { PagesScreen } from './screens/pages.tsx';
import { ProjectLayout } from './screens/project.tsx';
import { ProjectsScreen } from './screens/projects.tsx';
import { ReleasesScreen } from './screens/releases.tsx';
import { RepositoryScreen } from './screens/repository.tsx';
import { RoadmapScreen } from './screens/roadmap.tsx';
import { SettingsScreen } from './screens/settings.tsx';
import { ThemeScreen } from './screens/theme.tsx';
import { TokensScreen } from './screens/tokens.tsx';
import { Shell } from './shell.tsx';
import { Button } from './ui/button.tsx';
import { Page } from './ui/page.tsx';
import { Empty, Loaded } from './ui/states.tsx';

/** Lets in only signed-in members, and sends everyone else to the right place. */
function SignedIn() {
  const session = useSession();
  const search = useRouterState({ select: (state) => state.location.search }) as { error?: string };
  return (
    <Loaded query={session}>
      {(data) => {
        const { user } = data;
        if (!user) {
          return data.needsSetup ? (
            <Navigate to="/setup" />
          ) : (
            <Navigate to="/sign-in" search={{ error: search.error }} />
          );
        }
        if (data.organizations.length === 0) return <NoOrganization email={user.email} />;
        return (
          <Shell session={{ ...data, user }}>
            <Outlet />
          </Shell>
        );
      }}
    </Loaded>
  );
}

function NoOrganization({ email }: { email: string }) {
  const client = useQueryClient();
  return (
    <AuthLayout
      title="You are not in an organization"
      intro={`You are signed in as ${email}. Ask an admin to invite this address, then reload this page.`}
    >
      <Button
        onClick={async () => {
          await auth('/sign-out', {}).catch(() => {});
          client.clear();
          location.assign('/_studio/sign-in');
        }}
      >
        Sign out
      </Button>
    </AuthLayout>
  );
}

function NotFound() {
  return (
    <Page title="Page not found" narrow>
      <Empty
        title="There is nothing at this address"
        actions={
          <Link className="ds-btn ds-btn--secondary" to="/">
            See all projects
          </Link>
        }
      >
        Check the address, or start from your projects.
      </Empty>
    </Page>
  );
}

const root = createRootRoute({ component: Outlet, notFoundComponent: NotFound });
const setup = createRoute({ getParentRoute: () => root, path: 'setup', component: SetupScreen });
const signIn = createRoute({
  getParentRoute: () => root,
  path: 'sign-in',
  component: SignInScreen,
  validateSearch: (search: Record<string, unknown>): { error?: string } => ({
    error: typeof search.error === 'string' ? search.error : undefined,
  }),
});

const app = createRoute({
  getParentRoute: () => root,
  id: 'app',
  component: SignedIn,
  notFoundComponent: NotFound,
});
const home = createRoute({ getParentRoute: () => app, path: '/', component: ProjectsScreen });
// Unknown addresses still show the navigation, so there is a way back.
const unknown = createRoute({ getParentRoute: () => app, path: '$', component: NotFound });
const members = createRoute({ getParentRoute: () => app, path: 'members', component: MembersScreen });
const project = createRoute({
  getParentRoute: () => app,
  path: 'projects/$projectId',
  component: ProjectLayout,
});
const screen = <P extends string>(path: P, component: () => React.JSX.Element) =>
  createRoute({ getParentRoute: () => project, path, component });

const TEMPLATES = new Set<PageTemplateKind>([
  'quickstart',
  'api-endpoint',
  'how-to',
  'tutorial',
  'reference',
  'explanation',
  'migration',
  'troubleshooting',
  'changelog',
  'blank',
]);

// The page to edit is part of the address, so it can be bookmarked and reloaded.
const edit = createRoute({
  getParentRoute: () => project,
  path: 'edit',
  component: EditorScreen,
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    route?: string;
    version?: string;
    create?: boolean;
    title?: string;
    template?: PageTemplateKind;
  } => ({
    route: typeof search.route === 'string' ? search.route : undefined,
    version: typeof search.version === 'string' ? search.version : undefined,
    create: search.create === true || search.create === 'true' || search.create === '1' ? true : undefined,
    title: typeof search.title === 'string' ? search.title : undefined,
    template:
      typeof search.template === 'string' && TEMPLATES.has(search.template as PageTemplateKind)
        ? (search.template as PageTemplateKind)
        : undefined,
  }),
});

const tree = root.addChildren([
  setup,
  signIn,
  app.addChildren([
    home,
    members,
    unknown,
    project.addChildren([
      screen('/', OverviewScreen),
      screen('pages', PagesScreen),
      screen('navigation', NavigationScreen),
      screen('changes', ChangesScreen),
      screen('theme', ThemeScreen),
      edit,
      screen('releases', ReleasesScreen),
      screen('feedback', FeedbackScreen),
      screen('roadmap', RoadmapScreen),
      screen('changelog', ChangelogScreen),
      screen('repository', RepositoryScreen),
      screen('assistant', AssistantScreen),
      screen('access', AccessScreen),
      screen('tokens', TokensScreen),
      screen('settings', SettingsScreen),
    ]),
  ]),
]);

export const router = createRouter({
  routeTree: tree,
  basepath: '/_studio',
  defaultNotFoundComponent: NotFound,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
