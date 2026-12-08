/**
 * How management API routes are declared. A route cannot be added without saying who may
 * call it: the policy is a required field, checked before the handler runs. The same
 * definitions produce the OpenAPI document, so the documentation cannot drift.
 */
import { type Role, roleAtLeast } from '@mdxnew/access-policy';
import type { AgentTokenScope } from '@mdxnew/api-contract';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { type AgentPrincipal, allows } from '../modules/agents/index.ts';
import type { TokenPrincipal, User } from '../modules/identity/index.ts';
import type { Project } from '../modules/projects/index.ts';
import { forbidden, invalid, notFound, Problem, unauthorized } from '../platform/http/errors.ts';

export type Policy =
  /** Anyone, signed in or not. */
  | { kind: 'public' }
  /** Any signed-in person. */
  | { kind: 'user' }
  /** A member of the organization in the path, with at least this role. */
  | { kind: 'org'; role: Role }
  /** A member of the organization that owns the project in the path. */
  | { kind: 'project'; role: Role }
  /**
   * The same, or an agent token of that project with the given scope. For routes an
   * automation may use: a person still needs the role, a token needs the scope.
   */
  | { kind: 'project-agent'; role: Role; scope: AgentTokenScope }
  /** Uploading a build: a deploy token of this project, or a member who is at least a reviewer. */
  | { kind: 'deploy' };

export interface Guard {
  userFor(headers: Headers): Promise<User | null>;
  orgRole(orgId: string, userId: string): Promise<Role | null>;
  /** Turns a pending invitation into a membership, once the address is proved. */
  acceptInvitations(user: User): Promise<number>;
  project(projectId: string): Promise<Project | null>;
  token(header: string | undefined): Promise<TokenPrincipal | null>;
  /** An agent token from the Authorization header, if it is one. */
  agentToken(header: string | undefined): Promise<AgentPrincipal | null>;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface Definition<P extends Policy, B extends z.ZodType, Q extends z.ZodType> {
  method: Method;
  path: string;
  summary: string;
  policy: P;
  body?: B;
  query?: Q;
}

type PolicyContext<P extends Policy> = P extends { kind: 'public' }
  ? { user: User | null }
  : P extends { kind: 'user' }
    ? { user: User }
    : P extends { kind: 'org' }
      ? { user: User; role: Role; orgId: string }
      : P extends { kind: 'project' }
        ? { user: User; role: Role; project: Project }
        : P extends { kind: 'project-agent' }
          ? { user: User | null; role: Role | null; project: Project; actor: string }
          : { actor: string; project: Project };

export type Input<P extends Policy, B extends z.ZodType, Q extends z.ZodType> = PolicyContext<P> & {
  c: Context;
  body: z.output<B>;
  query: z.output<Q>;
  param(name: string): string;
};

export const API_PREFIX = '/api/v1';

export function createApi(app: Hono, guard: Guard) {
  const documented: Definition<Policy, z.ZodType, z.ZodType>[] = [];

  async function authorize(c: Context, policy: Policy): Promise<Record<string, unknown>> {
    if (policy.kind === 'deploy') return authorizeDeploy(c);
    if (policy.kind === 'project-agent') return authorizeProjectAgent(c, policy);
    const user = await guard.userFor(c.req.raw.headers);
    if (policy.kind === 'public') return { user };
    if (!user) throw unauthorized();
    if (policy.kind === 'user') return { user };

    const project = policy.kind === 'project' ? await projectFrom(c) : null;
    const orgId = project ? project.orgId : c.req.param('orgId');
    let role = orgId ? await guard.orgRole(orgId, user.id) : null;
    if (!role && orgId) {
      // Someone who signed in but has not opened the dashboard yet may still have a pending
      // invitation. Accepting it here means an API client works without that extra call.
      await guard.acceptInvitations(user);
      role = await guard.orgRole(orgId, user.id);
    }
    // Not being a member looks exactly like the thing not existing.
    if (!role) throw notFound(project ? 'That project' : 'That organization');
    if (!roleAtLeast(role, policy.role)) throw forbidden(`This needs the ${policy.role} role or higher.`);
    return { user, role, orgId, project };
  }

  /**
   * A person with the role, or an agent token of this project with the scope. A token
   * speaks only for its own project, and never for one it was not made for - which is
   * answered as "no such project", like every other refusal.
   */
  async function authorizeProjectAgent(
    c: Context,
    policy: { role: Role; scope: AgentTokenScope },
  ): Promise<Record<string, unknown>> {
    const project = await projectFrom(c);
    const user = await guard.userFor(c.req.raw.headers);
    if (user) {
      let role = await guard.orgRole(project.orgId, user.id);
      if (!role) {
        await guard.acceptInvitations(user);
        role = await guard.orgRole(project.orgId, user.id);
      }
      if (!role) throw notFound('That project');
      if (!roleAtLeast(role, policy.role)) throw forbidden(`This needs the ${policy.role} role or higher.`);
      return { user, role, project, actor: `user:${user.id}` };
    }
    const agent = await guard.agentToken(c.req.header('authorization'));
    if (!agent) throw unauthorized();
    if (agent.projectId !== project.id) throw notFound('That project');
    if (!allows(agent.scopes, policy.scope))
      throw forbidden(`This token may not ${policy.scope.replaceAll('_', ' ')} here.`);
    return { user: null, role: null, project, actor: `agent:${agent.tokenId}` };
  }

  async function projectFrom(c: Context): Promise<Project> {
    const id = c.req.param('projectId');
    const project = id ? await guard.project(id) : null;
    if (!project) throw notFound('That project');
    return project;
  }

  async function authorizeDeploy(c: Context): Promise<Record<string, unknown>> {
    const token = await guard.token(c.req.header('authorization'));
    if (token) {
      if (token.kind !== 'deploy' || token.projectId !== c.req.param('projectId'))
        throw notFound('That project');
      return { actor: `token:${token.tokenId}`, project: await projectFrom(c) };
    }
    const user = await guard.userFor(c.req.raw.headers);
    if (!user) throw unauthorized();
    const project = await projectFrom(c);
    const role = await guard.orgRole(project.orgId, user.id);
    if (!role) throw notFound('That project');
    // An upload goes straight to readers when it commits, so it is a reviewer's call.
    if (!roleAtLeast(role, 'reviewer'))
      throw forbidden('Uploading to this project needs the reviewer role or higher.');
    return { actor: user.id, project };
  }

  async function parseBody(c: Context, schema: z.ZodType): Promise<unknown> {
    const json = await c.req.json().catch(() => {
      throw invalid('The request body must be JSON.');
    });
    return parse(schema, json);
  }

  function parse(schema: z.ZodType, value: unknown): unknown {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    const issue = result.error.issues[0]!;
    const field = issue.path.join('.');
    throw invalid(field ? `${field}: ${issue.message}` : issue.message, { field });
  }

  function route<
    P extends Policy,
    B extends z.ZodType = z.ZodUndefined,
    Q extends z.ZodType = z.ZodUndefined,
  >(definition: Definition<P, B, Q>, handler: (input: Input<P, B, Q>) => unknown): void {
    documented.push(definition as unknown as Definition<Policy, z.ZodType, z.ZodType>);
    app.on(definition.method.toUpperCase(), `${API_PREFIX}${definition.path}`, async (c) => {
      const context = await authorize(c, definition.policy);
      const input = {
        ...context,
        c,
        body: definition.body ? await parseBody(c, definition.body) : undefined,
        query: definition.query ? parse(definition.query, c.req.query()) : undefined,
        param(name: string) {
          const value = c.req.param(name);
          if (!value) throw new Problem(500, 'internal_error', `Route is missing the ${name} parameter.`);
          return value;
        },
      } as unknown as Input<P, B, Q>;
      const result = await handler(input);
      if (result instanceof Response) return result;
      if (result === undefined) return c.body(null, 204);
      return c.json(result as object);
    });
  }

  function openapi() {
    const paths: Record<string, Record<string, unknown>> = {};
    for (const d of documented) {
      const path = `${API_PREFIX}${d.path}`.replace(/:(\w+)/g, '{$1}');
      const operation: Record<string, unknown> = {
        summary: d.summary,
        'x-policy': d.policy,
        parameters: [...d.path.matchAll(/:(\w+)/g)].map((m) => ({
          name: m[1],
          in: 'path',
          required: true,
          schema: { type: 'string' },
        })),
        responses: {
          '200': { description: 'Success' },
          default: { description: 'application/problem+json' },
        },
      };
      if (d.body) {
        operation.requestBody = {
          required: true,
          content: {
            'application/json': { schema: z.toJSONSchema(d.body, { io: 'input', unrepresentable: 'any' }) },
          },
        };
      }
      paths[path] = { ...paths[path], [d.method]: operation };
    }
    return { openapi: '3.1.0', info: { title: 'Docs server API', version: '1' }, paths };
  }

  return { route, openapi, documented };
}
export type Api = ReturnType<typeof createApi>;
