/** Loads the project in the address once, for all of its screens. */
import { roleAtLeast } from '@mdxnew/access-policy';
import type { ProjectDetail, Role } from '@mdxnew/api-contract';
import { Link, Outlet, useParams, useRouterState } from '@tanstack/react-router';
import { createContext, useContext, useEffect } from 'react';
import { ApiError } from '../api.ts';
import { useProjectDetail } from '../data.ts';
import { Page } from '../ui/page.tsx';
import { Empty, Loaded } from '../ui/states.tsx';

const ProjectContext = createContext<ProjectDetail | null>(null);

export function useProject() {
  const detail = useContext(ProjectContext);
  if (!detail) throw new Error('This screen must be inside a project.');
  return { ...detail, can: (role: Role) => roleAtLeast(detail.role, role) };
}

export function ProjectLayout() {
  const { projectId } = useParams({ strict: false }) as { projectId: string };
  const detail = useProjectDetail(projectId);
  const path = useRouterState({ select: (state) => state.location.pathname });

  // Publishing happens outside the dashboard, so each screen change checks for news.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a change of screen should ask again
  useEffect(() => {
    if (detail.isStale && !detail.isFetching) void detail.refetch();
  }, [path]);

  if (detail.error instanceof ApiError && detail.error.problem.status === 404) {
    return (
      <Page title="Project not found" narrow>
        <Empty
          title="There is no such project"
          actions={
            <Link className="ds-btn ds-btn--secondary" to="/">
              See all projects
            </Link>
          }
        >
          It may have been deleted, or your account is not a member of its organization.
        </Empty>
      </Page>
    );
  }
  return (
    <Loaded query={detail}>
      {(data) => (
        <ProjectContext.Provider value={data}>
          {/* Switching projects starts each screen fresh, with no half-typed text carried over. */}
          <div key={data.project.id}>
            <Outlet />
          </div>
        </ProjectContext.Provider>
      )}
    </Loaded>
  );
}

/** Shown when someone opens a screen their role cannot use. */
export function NeedsRole({ needed }: { needed: Role }) {
  return (
    <Page title="Not available to your role" narrow>
      <Empty title={`This needs the ${needed} role or higher`}>
        Ask an admin of the organization for access.
      </Empty>
    </Page>
  );
}
