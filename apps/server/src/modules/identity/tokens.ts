/**
 * API tokens for machines: "deploy" tokens upload builds from CI; "read" tokens let an
 * agent read private docs over MCP. A token is shown once; only its hash is stored.
 */
import type { ApiToken } from '@mdxnew/api-contract';
import type { Db } from '../../platform/db/index.ts';
import { newId, newToken, sha256 } from '../../platform/ids.ts';

export type { ApiToken };

export interface TokenPrincipal {
  tokenId: string;
  projectId: string;
  kind: 'deploy' | 'read';
  audiences: string[];
}

export function createTokens(db: Db) {
  return {
    async create(input: {
      projectId: string;
      name: string;
      kind: 'deploy' | 'read';
      audiences: string[];
      createdBy: string;
      expiresAt?: number | null;
    }): Promise<{ token: string; id: string }> {
      const { token, hash, shown } = newToken(input.kind === 'deploy' ? 'docs_deploy' : 'docs_read');
      const id = newId();
      await db
        .insertInto('api_token')
        .values({
          id,
          project_id: input.projectId,
          name: input.name,
          kind: input.kind,
          token_hash: hash,
          token_prefix: shown,
          audiences: JSON.stringify(input.audiences),
          created_by: input.createdBy,
          created_at: Date.now(),
          expires_at: input.expiresAt ?? null,
          last_used_at: null,
          revoked_at: null,
        })
        .execute();
      return { token, id };
    },

    async list(projectId: string): Promise<ApiToken[]> {
      const rows = await db
        .selectFrom('api_token')
        .selectAll()
        .where('project_id', '=', projectId)
        .where('revoked_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute();
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        prefix: r.token_prefix,
        audiences: JSON.parse(r.audiences),
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        lastUsedAt: r.last_used_at,
      }));
    },

    /** Names of all tokens, revoked ones too, so old releases still say who published them. */
    async names(projectId: string): Promise<Map<string, string>> {
      const rows = await db
        .selectFrom('api_token')
        .select(['id', 'name'])
        .where('project_id', '=', projectId)
        .execute();
      return new Map(rows.map((r) => [r.id, r.name]));
    },

    async revoke(projectId: string, tokenId: string): Promise<boolean> {
      const result = await db
        .updateTable('api_token')
        .set({ revoked_at: Date.now() })
        .where('project_id', '=', projectId)
        .where('id', '=', tokenId)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      return result.numUpdatedRows === 1n;
    },

    /** Reads an "Authorization: Bearer ..." header. */
    async verify(header: string | null | undefined): Promise<TokenPrincipal | null> {
      const match = header?.match(/^Bearer\s+(\S+)$/i);
      if (!match) return null;
      const row = await db
        .selectFrom('api_token')
        .selectAll()
        .where('token_hash', '=', sha256(match[1]!))
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (!row || (row.expires_at !== null && row.expires_at < Date.now())) return null;
      // Recording every call would be a write per request; once a minute is enough.
      if ((row.last_used_at ?? 0) < Date.now() - 60_000) {
        await db
          .updateTable('api_token')
          .set({ last_used_at: Date.now() })
          .where('id', '=', row.id)
          .execute();
      }
      return {
        tokenId: row.id,
        projectId: row.project_id,
        kind: row.kind,
        audiences: JSON.parse(row.audiences),
      };
    },
  };
}
export type Tokens = ReturnType<typeof createTokens>;
