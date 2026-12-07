/** Secrets for machines: publishing from CI, and agents reading private pages. */
import type { ApiToken, NewToken, TokenKind } from '@mdxnew/api-contract';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useTokens } from '../data.ts';
import { formatDate, timeAgo } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Copyable } from '../ui/code.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { NeedsRole, useProject } from './project.tsx';

const KINDS: Record<TokenKind, string> = { deploy: 'Publish', read: 'Read' };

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
      description="A token lets a machine act on this project without signing in. Publish tokens upload your pages from CI. Read tokens let an agent read private pages."
      actions={tokens.data?.length ? create : undefined}
    >
      <Loaded query={tokens}>
        {(list) =>
          list.length === 0 ? (
            <div className="ds-panel">
              <Empty title="No tokens yet" actions={create}>
                Create a publish token to upload pages from your computer or CI.
              </Empty>
            </div>
          ) : (
            <div className="ds-table-wrap">
              <table className="ds-table st-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Can</th>
                    <th scope="col">Starts with</th>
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
                      <td className="st-nowrap" data-label="Can">
                        {KINDS[token.kind]}
                        {token.audiences.length > 0 && ` (${token.audiences.join(', ')})`}
                      </td>
                      <td className="ds-mono ds-muted" data-label="Starts with">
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
      <Dialog
        title="Copy your token now"
        action="I have copied it"
        noCancel
        onClose={onClose}
        onAction={onClose}
        wide
      >
        <Callout tone="warning">
          This is the only time the token is shown. Store it somewhere safe, such as your CI secrets.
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
        hint="Where it will be used, such as “GitHub Actions”."
        error={create.errorFor('name')}
        autoFocus
        required
        maxLength={80}
      />
      <SelectField label="Can" value={kind} onChange={(e) => setKind(e.target.value as TokenKind)}>
        <option value="deploy">Publish pages to this project</option>
        <option value="read">Read pages of this project</option>
      </SelectField>
      {kind === 'read' && (
        <TextField
          label="Audiences"
          value={audiences}
          onChange={(e) => setAudiences(e.target.value)}
          hint="Private audiences it may read, separated by commas. Leave empty for public pages only."
          error={create.errorFor('audiences') ?? create.errorFor('audiences.0')}
        />
      )}
      <SelectField label="Expires after" value={days} onChange={(e) => setDays(e.target.value)}>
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
      title={`Revoke “${token.name}”?`}
      action="Revoke token"
      danger
      busy={revoke.busy}
      onClose={onClose}
      onAction={revoke.run}
    >
      <p>Anything that still uses it will be refused from now on. This cannot be undone.</p>
    </Dialog>
  );
}
