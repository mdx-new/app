/**
 * Tokens for agents: what lets Claude Code, Codex or a script act on a project.
 *
 * A token is shown once and only its hash is stored, exactly like a deploy token. What
 * makes it different is the list of scopes: an agent that may read cannot write, and an
 * agent that may write still cannot apply its own change unless it was given `apply`. That
 * is the whole permission story, and it is checked on every call rather than once at the
 * start, so revoking a token takes effect immediately.
 */
import type { AgentToken, AgentTokenScope } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { newId, newToken, sha256 } from '../../platform/ids.ts';

export type { AgentToken, AgentTokenScope };

export const AGENT_SCOPES: AgentTokenScope[] = ['read', 'write', 'apply', 'pull_request'];

export interface AgentPrincipal {
  tokenId: string;
  projectId: string;
  scopes: AgentTokenScope[];
}

/**
 * True when the token was given this scope, directly or through a stronger one: the list
 * runs weakest to strongest, so `pull_request` implies `apply`, which implies `write`,
 * which implies `read`. A `pull_request`-only token that could not read or propose would
 * be a scope that does nothing.
 */
export function allows(scopes: AgentTokenScope[], wanted: AgentTokenScope): boolean {
  const wantedAt = AGENT_SCOPES.indexOf(wanted);
  if (wantedAt === -1) return scopes.includes(wanted);
  return scopes.some((scope) => AGENT_SCOPES.indexOf(scope) >= wantedAt);
}

function scopesOf(text: string): AgentTokenScope[] {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is AgentTokenScope =>
      AGENT_SCOPES.includes(value as AgentTokenScope),
    );
  } catch {
    return [];
  }
}

export function createAgentTokens(db: Db) {
  const select = () => db.selectFrom('agent_token').selectAll();

  function present(row: {
    id: string;
    name: string;
    token_prefix: string;
    scopes: string;
    created_at: number;
    expires_at: number | null;
    last_used_at: number | null;
    revoked_at: number | null;
  }): AgentToken {
    return {
      id: row.id,
      name: row.name,
      prefix: row.token_prefix,
      scopes: scopesOf(row.scopes),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      lastUsedAt: row.last_used_at,
      revokedAt: row.revoked_at,
    };
  }

  return {
    /** Makes a token. The token itself is returned once and never again. */
    async create(input: {
      projectId: string;
      name: string;
      scopes: AgentTokenScope[];
      createdBy: string;
      expiresAt?: number | null;
    }): Promise<{ token: string; record: AgentToken }> {
      const { token, hash, shown } = newToken('docs_agent');
      const id = newId();
      const now = Date.now();
      const scopes = input.scopes.filter((scope) => AGENT_SCOPES.includes(scope));
      await db
        .insertInto('agent_token')
        .values({
          id,
          project_id: input.projectId,
          name: input.name,
          token_hash: hash,
          token_prefix: shown,
          scopes: JSON.stringify(scopes),
          created_by: input.createdBy,
          created_at: now,
          expires_at: input.expiresAt ?? null,
          last_used_at: null,
          revoked_at: null,
        })
        .execute();
      return {
        token,
        record: {
          id,
          name: input.name,
          prefix: shown,
          scopes,
          createdAt: now,
          expiresAt: input.expiresAt ?? null,
          lastUsedAt: null,
          revokedAt: null,
        },
      };
    },

    async list(projectId: string): Promise<AgentToken[]> {
      const rows = await select().where('project_id', '=', projectId).orderBy('created_at', 'desc').execute();
      return rows.map(present);
    },

    async revoke(projectId: string, id: string): Promise<boolean> {
      const result = await db
        .updateTable('agent_token')
        .set({ revoked_at: Date.now() })
        .where('project_id', '=', projectId)
        .where('id', '=', id)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      return Number(result.numUpdatedRows ?? 0) > 0;
    },

    /** Who is calling, from an `Authorization: Bearer docs_agent_...` header. */
    async verify(header: string | undefined): Promise<AgentPrincipal | null> {
      const match = /^Bearer (docs_agent_[A-Za-z0-9_-]+)$/.exec(header ?? '');
      if (!match) return null;
      const row = await select().where('token_hash', '=', sha256(match[1]!)).executeTakeFirst();
      if (!row || row.revoked_at !== null) return null;
      if (row.expires_at !== null && row.expires_at < Date.now()) return null;
      return { tokenId: row.id, projectId: row.project_id, scopes: scopesOf(row.scopes) };
    },

    /** Records that a token was used, so an unused one can be spotted and removed. */
    async touch(id: string): Promise<void> {
      await db.updateTable('agent_token').set({ last_used_at: Date.now() }).where('id', '=', id).execute();
    },
  };
}

export type AgentTokens = ReturnType<typeof createAgentTokens>;
