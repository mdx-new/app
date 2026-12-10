/** API tokens for CI deploys, private reads, and coding agents, plus agent activity. */
import type {
  AgentChange,
  AgentToken,
  AgentTokenScope,
  ApiToken,
  AuditEntry,
  Member,
  NewToken,
  TokenKind,
} from '@mdxnew/api-contract';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useAgentTokens, useAuditLog, useChanges, useMembers, useTokens } from '../data.ts';
import { formatDate, timeAgo } from '../format.ts';
import { useWorkspace } from '../shell.tsx';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Copyable } from '../ui/code.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { NeedsRole, useProject } from './project.tsx';

/** The two API-token kinds, in the words the screen uses for them. */
const KINDS: Record<TokenKind, string> = { deploy: 'Publish', read: 'Read' };

/** Each scope implies the ones before it: a token that can write can also read. */
const SCOPES: { value: AgentTokenScope; label: string; hint: string }[] = [
  { value: 'read', label: 'Read', hint: 'pages, search, and MCP tools' },
  { value: 'write', label: 'Write', hint: 'propose changes to pages' },
  { value: 'apply', label: 'Apply', hint: 'accept changes automatically' },
  { value: 'pull_request', label: 'Pull request', hint: 'open pull requests for changes' },
];
const scopeLabel = (scope: AgentTokenScope): string =>
  SCOPES.find((one) => one.value === scope)?.label ?? scope;

/**
 * Audit actions in plain words. A code with no entry falls back to itself,
 * so a new action is readable (if terse) before this map catches up.
 */
const ACTION_LABELS: Record<string, string> = {
  'agent.run': 'Ran documentation agent',
  'agent.finished': 'Finished agent run',
  'change.proposed': 'Proposed change',
  'change.applied': 'Accepted change',
  'change.rejected': 'Rejected change',
  'change.pull_request': 'Opened pull request',
  'change.leak_confirmed': 'Confirmed restricted text',
  'token.created': 'Created agent token',
  'token.revoked': 'Revoked agent token',
};

/**
 * Token management (admin only): API tokens for publishing and reading, agent
 * tokens with their scopes, and recent agent activity from the audit log and
 * proposed changes.
 */
export function TokensScreen() {
  const { project, can } = useProject();
  const tokens = useTokens(project.id, can('admin'));
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<ApiToken | null>(null);
  if (!can('admin')) return <NeedsRole needed="admin" />;

  const create = (
    <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
      New token
    </Button>
  );

  return (
    <Page
      title="Tokens"
      description="API tokens for CI deploys, private reads, and coding agents."
      actions={tokens.data?.length ? create : undefined}
    >
      <div className="ds-stack st-column">
        <Loaded query={tokens}>
          {(list) =>
            list.length === 0 ? (
              <div className="ds-panel">
                <Empty title="No tokens yet" actions={create}>
                  Create a token to deploy from CI or read private docs from a script.
                </Empty>
              </div>
            ) : (
              <div className="ds-table-wrap">
                <table className="ds-table st-table">
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Access</th>
                      <th scope="col">Prefix</th>
                      <th scope="col">Last used</th>
                      <th scope="col">Expires</th>
                      <th scope="col">
                        <span className="ds-sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((token) => (
                      <tr key={token.id}>
                        <td data-label="Name">{token.name}</td>
                        <td className="st-nowrap" data-label="Access">
                          {KINDS[token.kind]}
                          {token.audiences.length > 0 && ` (${token.audiences.join(', ')})`}
                        </td>
                        <td className="ds-mono ds-muted" data-label="Prefix">
                          {token.prefix}…
                        </td>
                        <td className="st-nowrap" data-label="Last used">
                          {token.lastUsedAt ? timeAgo(token.lastUsedAt) : 'Never'}
                        </td>
                        <td className="st-nowrap" data-label="Expires">
                          {!token.expiresAt ? (
                            'Never'
                          ) : token.expiresAt < Date.now() ? (
                            <span className="ds-badge ds-badge--warning">Expired</span>
                          ) : (
                            formatDate(token.expiresAt)
                          )}
                        </td>
                        <td className="st-end">
                          <Button small variant="danger" onClick={() => setRevoking(token)}>
                            Revoke
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Loaded>
        <AgentTokens />
        <Audit />
      </div>
      {creating && <CreateToken onClose={() => setCreating(false)} />}
      {revoking && <RevokeToken token={revoking} onClose={() => setRevoking(null)} />}
    </Page>
  );
}

function CreateToken({ onClose }: { onClose(): void }) {
  const { project } = useProject();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TokenKind>('deploy');
  const [audiences, setAudiences] = useState('');
  const [days, setDays] = useState('90');
  const [secret, setSecret] = useState('');
  const create = useAction(
    () =>
      api.post<NewToken>(`/projects/${project.id}/tokens`, {
        name,
        kind,
        audiences: audiences.split(/[\s,]+/).filter(Boolean),
        expiresInDays: days ? Number(days) : undefined,
      }),
    { refresh: [keys.project(project.id)], inline: true, onDone: ({ token }) => setSecret(token) },
  );

  if (secret) {
    return (
      <Dialog title="Copy your token now" action="Done" noCancel onClose={onClose} onAction={onClose} wide>
        <Callout tone="warning">
          This token is shown once. Save it in your CI secrets or password manager.
        </Callout>
        <Copyable title={name} value={secret} />
      </Dialog>
    );
  }

  return (
    <Dialog
      title="New token"
      action="Create token"
      busy={create.busy}
      onClose={onClose}
      onAction={create.run}
    >
      <TextField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint="For example, GitHub Actions."
        error={create.errorFor('name')}
        autoFocus
        required
        maxLength={80}
      />
      <SelectField label="Access" value={kind} onChange={(e) => setKind(e.target.value as TokenKind)}>
        <option value="deploy">Publish pages</option>
        <option value="read">Read pages</option>
      </SelectField>
      {kind === 'read' && (
        <TextField
          label="Audiences"
          value={audiences}
          onChange={(e) => setAudiences(e.target.value)}
          hint="Comma-separated private audiences. Leave blank for public pages only."
          error={create.errorFor('audiences') ?? create.errorFor('audiences.0')}
        />
      )}
      <SelectField label="Expiration" value={days} onChange={(e) => setDays(e.target.value)}>
        <option value="30">30 days</option>
        <option value="90">90 days</option>
        <option value="365">1 year</option>
        <option value="">Never</option>
      </SelectField>
      {create.errorFor() && <Callout tone="danger">{create.errorFor()}</Callout>}
    </Dialog>
  );
}

function RevokeToken({ token, onClose }: { token: ApiToken; onClose(): void }) {
  const { project } = useProject();
  const revoke = useAction(() => api.delete(`/projects/${project.id}/tokens/${token.id}`), {
    refresh: [keys.project(project.id)],
    done: 'Token revoked',
    onDone: onClose,
  });
  return (
    <Dialog
      title={`Revoke "${token.name}"?`}
      action="Revoke token"
      danger
      busy={revoke.busy}
      onClose={onClose}
      onAction={revoke.run}
    >
      <p>Any integration using this token will lose access immediately. This cannot be undone.</p>
    </Dialog>
  );
}

// ---- agent tokens ------------------------------------------------------------------------

/** Tokens for MCP clients and coding agents, scoped by permission. */
function AgentTokens() {
  const { project } = useProject();
  const tokens = useAgentTokens(project.id, true);
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<AgentToken | null>(null);
  const hasTokens = Boolean(tokens.data?.length);
  const create = (
    <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
      New agent token
    </Button>
  );

  return (
    <Panel title="Agent tokens" extra={hasTokens ? create : undefined} flush={hasTokens}>
      <Loaded query={tokens}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No agent tokens yet" actions={create}>
              Connect Claude Code, Cursor, or another MCP client to read docs and propose edits.
            </Empty>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table st-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Permissions</th>
                    <th scope="col">Prefix</th>
                    <th scope="col">Last used</th>
                    <th scope="col">Expires</th>
                    <th scope="col">
                      <span className="ds-sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((token) => (
                    <tr key={token.id}>
                      <td data-label="Name">{token.name}</td>
                      <td data-label="Permissions">{token.scopes.map(scopeLabel).join(', ')}</td>
                      <td className="ds-mono ds-muted" data-label="Prefix">
                        {token.prefix}…
                      </td>
                      <td className="st-nowrap" data-label="Last used">
                        {token.lastUsedAt ? timeAgo(token.lastUsedAt) : 'Never'}
                      </td>
                      <td className="st-nowrap" data-label="Expires">
                        {token.revokedAt ? (
                          <span className="ds-badge">Revoked</span>
                        ) : !token.expiresAt ? (
                          'Never'
                        ) : token.expiresAt < Date.now() ? (
                          <span className="ds-badge ds-badge--warning">Expired</span>
                        ) : (
                          formatDate(token.expiresAt)
                        )}
                      </td>
                      <td className="st-end">
                        {!token.revokedAt && (
                          <Button small variant="danger" onClick={() => setRevoking(token)}>
                            Revoke
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Loaded>
      {creating && <CreateAgentToken onClose={() => setCreating(false)} />}
      {revoking && <RevokeAgentToken token={revoking} onClose={() => setRevoking(null)} />}
    </Panel>
  );
}

function CreateAgentToken({ onClose }: { onClose(): void }) {
  const { project } = useProject();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<AgentTokenScope[]>(['read']);
  const [days, setDays] = useState('90');
  const [secret, setSecret] = useState('');
  const create = useAction(
    () =>
      api.post<{ id: string; token: string; record: AgentToken }>(`/projects/${project.id}/agent-tokens`, {
        name,
        scopes,
        expiresInDays: days ? Number(days) : undefined,
      }),
    { refresh: [keys.project(project.id)], inline: true, onDone: ({ token }) => setSecret(token) },
  );

  if (secret) {
    return (
      <Dialog
        title="Copy your agent token now"
        action="Done"
        noCancel
        onClose={onClose}
        onAction={onClose}
        wide
      >
        <Callout tone="warning">
          This token is shown once. Paste it into your MCP client or agent configuration.
        </Callout>
        <Copyable title={name} value={secret} />
      </Dialog>
    );
  }

  return (
    <Dialog
      title="New agent token"
      action="Create token"
      busy={create.busy}
      onClose={onClose}
      onAction={create.run}
    >
      <TextField
        label="Name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        hint="For example, Claude Code or Docs bot."
        error={create.errorFor('name')}
        autoFocus
        required
        maxLength={80}
      />
      <fieldset className="ds-field st-fieldset">
        <legend>Permissions</legend>
        <div className="st-checks">
          {SCOPES.map((one) => (
            <label className="ds-check" key={one.value}>
              <input
                type="checkbox"
                checked={scopes.includes(one.value)}
                onChange={(event) =>
                  setScopes((current) =>
                    event.target.checked
                      ? [...current, one.value]
                      : current.filter((scope) => scope !== one.value),
                  )
                }
              />
              {one.label} <span className="ds-muted">({one.hint})</span>
            </label>
          ))}
        </div>
      </fieldset>
      {scopes.length === 0 && <Callout tone="warning">Select at least one permission.</Callout>}
      <SelectField label="Expiration" value={days} onChange={(event) => setDays(event.target.value)}>
        <option value="30">30 days</option>
        <option value="90">90 days</option>
        <option value="365">1 year</option>
        <option value="">Never</option>
      </SelectField>
      {create.errorFor() && <Callout tone="danger">{create.errorFor()}</Callout>}
    </Dialog>
  );
}

function RevokeAgentToken({ token, onClose }: { token: AgentToken; onClose(): void }) {
  const { project } = useProject();
  const revoke = useAction(() => api.delete(`/projects/${project.id}/agent-tokens/${token.id}`), {
    refresh: [keys.project(project.id)],
    done: 'Agent token revoked',
    onDone: onClose,
  });
  return (
    <Dialog
      title={`Revoke "${token.name}"?`}
      action="Revoke token"
      danger
      busy={revoke.busy}
      onClose={onClose}
      onAction={revoke.run}
    >
      <p>Any agent using this token will lose access immediately. This cannot be undone.</p>
    </Dialog>
  );
}

// ---- the audit log -----------------------------------------------------------------------

function renderActor(actor: string, members: Member[], tokens: AgentToken[], currentUserId: string) {
  if (actor.startsWith('user:')) {
    const id = actor.slice(5);
    if (id === currentUserId) return <span>You</span>;
    const member = members.find((m) => m.userId === id);
    return <span>{member?.name || member?.email || 'Team member'}</span>;
  }
  if (actor.startsWith('agent:')) {
    const id = actor.slice(6);
    const token = tokens.find((t) => t.id === id);
    return (
      <span className="st-actor">
        <span>{token?.name || 'Agent token'}</span>
        <span className="ds-badge ds-badge--outline">Agent</span>
      </span>
    );
  }
  if (actor === 'reader' || actor.startsWith('reader:')) return <span>Reader</span>;
  return <span>{actor}</span>;
}

function renderAction(entry: AuditEntry, projectId: string, changes: AgentChange[]) {
  const label = ACTION_LABELS[entry.action] ?? entry.action.replace(/[._]/g, ' ');
  if (!entry.subject) return label;
  if (entry.action.startsWith('change.')) {
    const matched = changes.find((c) => c.id === entry.subject);
    return (
      <>
        <span>{label}</span>
        <span className="ds-muted"> · </span>
        <Link
          className="ds-link"
          to="/projects/$projectId/changes"
          params={{ projectId }}
          hash={`change-${entry.subject}`}
        >
          {matched?.title ?? `#${entry.subject.slice(0, 8)}`}
        </Link>
      </>
    );
  }
  return (
    <>
      <span>{label}</span>
      <span className="ds-muted ds-mono"> · {entry.subject.slice(0, 8)}</span>
    </>
  );
}

/** Recent activity for tokens, changes, and agent runs, newest first. */
function Audit() {
  const { project } = useProject();
  const { org, session } = useWorkspace();
  const entries = useAuditLog(project.id, true);
  const members = useMembers(org.id).data?.members ?? [];
  const tokens = useAgentTokens(project.id, true).data ?? [];
  const changes = useChanges(project.id).data ?? [];
  const hasEntries = Boolean(entries.data?.length);

  const outcome = (entry: AuditEntry) =>
    entry.outcome === 'ok' ? (
      <span className="ds-badge ds-badge--success">Done</span>
    ) : entry.outcome === 'refused' ? (
      <span className="ds-badge ds-badge--warning">Refused</span>
    ) : (
      <span className="ds-badge ds-badge--danger">Failed</span>
    );

  return (
    <Panel title="Activity" flush={hasEntries}>
      <Loaded query={entries}>
        {(list) =>
          list.length === 0 ? (
            <p className="ds-muted">No activity recorded yet.</p>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table st-table st-audit-table">
                <thead>
                  <tr>
                    <th scope="col" className="st-col-when">
                      When
                    </th>
                    <th scope="col" className="st-col-who">
                      Who
                    </th>
                    <th scope="col">Action</th>
                    <th scope="col" className="st-col-outcome">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((entry) => (
                    <tr key={entry.id}>
                      <td className="st-nowrap ds-muted" data-label="When">
                        {timeAgo(entry.createdAt)}
                      </td>
                      <td data-label="Who">{renderActor(entry.actor, members, tokens, session.user.id)}</td>
                      <td data-label="Action">{renderAction(entry, project.id, changes)}</td>
                      <td className="st-end" data-label="Status">
                        {outcome(entry)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Loaded>
    </Panel>
  );
}
