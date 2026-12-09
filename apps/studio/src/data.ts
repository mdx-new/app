/** Everything the screens read from the server, and the keys used to refresh it. */
import type {
  AccessSettings,
  AgentChange,
  AgentReport,
  AgentToken,
  ApiToken,
  AuditEntry,
  ChangeComment,
  ChangelogEntry,
  FeedbackAnalytics,
  FeedbackBoard,
  FeedbackSettings,
  MemberList,
  PageList,
  Project,
  ProjectDetail,
  ReleaseList,
  RoadmapView,
  SessionInfo,
} from '@mdxnew/api-contract';
import { QueryCache, QueryClient, useQuery } from '@tanstack/react-query';
import { ApiError, api } from './api.ts';

/** A build made outside a Git repository has "local" where the commit and branch go. */
const known = <T extends { commit: string | null; branch: string | null }>(item: T): T => ({
  ...item,
  commit: item.commit === 'local' ? '' : item.commit,
  branch: item.branch === 'local' ? '' : item.branch,
});

export const keys = {
  session: ['session'],
  projects: (orgId: string) => ['org', orgId, 'projects'],
  members: (orgId: string) => ['org', orgId, 'members'],
  /** Everything about one project starts with this, so one call refreshes it all. */
  project: (id: string) => ['project', id],
};

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      // The session ended while a screen was open: ask who is signed in again.
      if (error instanceof ApiError && error.problem.status === 401 && query.queryKey[0] !== 'session') {
        void queryClient.invalidateQueries({ queryKey: keys.session });
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      // A "no" from the server will not become a "yes" by asking again.
      retry: (failures, error) =>
        failures < 2 &&
        !(error instanceof ApiError && error.problem.status >= 400 && error.problem.status < 500),
    },
  },
});

export const useSession = () =>
  useQuery({ queryKey: keys.session, queryFn: () => api.get<SessionInfo>('/session') });

export const useProjects = (orgId: string) =>
  useQuery({
    queryKey: keys.projects(orgId),
    queryFn: () => api.get<{ projects: Project[] }>(`/organizations/${orgId}/projects`),
    select: (data) => data.projects,
  });

export const useMembers = (orgId: string) =>
  useQuery({
    queryKey: keys.members(orgId),
    queryFn: () => api.get<MemberList>(`/organizations/${orgId}/members`),
  });

export const useProjectDetail = (id: string) =>
  useQuery({
    queryKey: keys.project(id),
    queryFn: () => api.get<ProjectDetail>(`/projects/${id}`),
    enabled: id !== '',
    select: (data) => ({ ...data, environments: data.environments.map(known) }),
    // Until the first publish, look now and then: it happens in a terminal, not here.
    refetchInterval: (query) => (query.state.data?.environments.length === 0 ? 5_000 : false),
  });

export const useReleases = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'releases'],
    queryFn: () => api.get<ReleaseList>(`/projects/${id}/releases`),
    select: (data) => ({ ...data, releases: data.releases.map(known), history: data.history.map(known) }),
  });

export const usePages = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'pages'],
    queryFn: () => api.get<PageList>(`/projects/${id}/pages`),
  });

export const useChanges = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'changes'],
    queryFn: () => api.get<{ changes: AgentChange[] }>(`/projects/${id}/changes`),
    select: (data) => data.changes,
    enabled: id !== '',
  });

/** The conversation on one change. Only asked for once the card is open. */
export const useChangeComments = (projectId: string, changeId: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.project(projectId), 'changes', changeId, 'comments'],
    queryFn: () =>
      api.get<{ comments: ChangeComment[] }>(`/projects/${projectId}/changes/${changeId}/comments`),
    select: (data) => data.comments,
    enabled,
  });

/** What agents read through MCP: totals by tool, top pages and recent failures. */
export const useAgentReport = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'agent-report'],
    queryFn: () => api.get<AgentReport>(`/projects/${id}/agent-report`),
    enabled: id !== '',
  });

export const useAccess = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.project(id), 'access'],
    queryFn: () => api.get<AccessSettings>(`/projects/${id}/access`),
    enabled,
  });

export const useTokens = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.project(id), 'tokens'],
    queryFn: () => api.get<{ tokens: ApiToken[] }>(`/projects/${id}/tokens`),
    select: (data) => data.tokens,
    enabled,
  });

export const useAgentTokens = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.project(id), 'agent-tokens'],
    queryFn: () => api.get<{ tokens: AgentToken[] }>(`/projects/${id}/agent-tokens`),
    select: (data) => data.tokens,
    enabled,
  });

export const useAuditLog = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.project(id), 'audit'],
    queryFn: () => api.get<{ entries: AuditEntry[] }>(`/projects/${id}/audit`),
    select: (data) => data.entries,
    enabled,
  });

/** A reader's question the assistant could not answer, kept as a to-do for the writers. */
export interface UnansweredQuestion {
  id: string;
  question: string;
  kind: 'no-pages' | 'abstained' | 'failed';
  asks: number;
  firstAskedAt: number;
  lastAskedAt: number;
}

export const useQuestions = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.project(id), 'questions'],
    queryFn: () => api.get<{ questions: UnansweredQuestion[] }>(`/projects/${id}/questions`),
    select: (data) => data.questions,
    enabled,
  });

// ---- the feedback board ----------------------------------------------------------------

/** The board, filtered. The query string is part of the key, so each filter is cached apart. */
export const useFeedback = (id: string, query: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'feedback', query],
    queryFn: () => api.get<FeedbackBoard>(`/projects/${id}/feedback${query}`),
  });

export const useFeedbackSettings = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'feedback-settings'],
    queryFn: () => api.get<{ settings: FeedbackSettings }>(`/projects/${id}/feedback/settings`),
    select: (data) => data.settings,
  });

export const useFeedbackAnalytics = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'feedback-analytics'],
    queryFn: () => api.get<FeedbackAnalytics>(`/projects/${id}/feedback/analytics`),
  });

export const useRoadmap = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'roadmap'],
    queryFn: () => api.get<RoadmapView>(`/projects/${id}/roadmap`),
  });

export const useChangelog = (id: string) =>
  useQuery({
    queryKey: [...keys.project(id), 'changelog'],
    queryFn: () => api.get<{ entries: ChangelogEntry[] }>(`/projects/${id}/changelog`),
    select: (data) => data.entries,
  });
