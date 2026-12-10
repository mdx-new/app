/** The people of an organization: their roles, and invitations that are still open. */
import { canAssignRole, ROLES, roleAtLeast } from '@mdxnew/access-policy';
import type { Member, MemberList, Role } from '@mdxnew/api-contract';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { keys, useMembers, useSession } from '../data.ts';
import { formatDate, initials } from '../format.ts';
import { useWorkspace } from '../shell.tsx';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Loaded } from '../ui/states.tsx';

const ROLE_HELP: Record<Role, string> = {
  viewer: 'Reads everything and sees the dashboard.',
  editor: 'Also writes and edits pages.',
  reviewer: 'Also publishes and restores releases.',
  admin: 'Also manages projects, members, access and tokens.',
  owner: 'Everything, including deleting projects.',
};
const roleName = (role: Role) => role[0]!.toUpperCase() + role.slice(1);

/** The member list with role controls, plus pending invitations. */
export function MembersScreen() {
  const { org } = useWorkspace();
  const members = useMembers(org.id);

  return (
    <Page title="Members" description={`Roles and invitations for ${org.name}.`} narrow>
      <Loaded query={members}>{(data) => <Lists data={data} />}</Loaded>
    </Page>
  );
}

function Lists({ data }: { data: MemberList }) {
  const { org, session } = useWorkspace();
  const manages = roleAtLeast(org.role, 'admin');
  const [removing, setRemoving] = useState<Member | null>(null);
  const refresh = [keys.members(org.id)];

  const setRole = useAction(
    ({ userId, role }: { userId: string; role: Role }) =>
      api.patch(`/organizations/${org.id}/members/${userId}`, { role }),
    { refresh: [...refresh, keys.session], done: 'Role changed' },
  );
  const cancel = useAction((id: string) => api.delete(`/organizations/${org.id}/invitations/${id}`), {
    refresh,
    done: 'Invitation cancelled',
  });

  return (
    <div className="ds-stack st-column">
      <Panel title="Members" flush>
        <ul className="ds-divide st-list">
          {data.members.map((member) => {
            const self = member.userId === session.user.id;
            const editable = manages && canAssignRole(org.role, member.role, member.role);
            return (
              <li className="st-member" key={member.userId}>
                <span className="ds-avatar">{initials(member.name, member.email)}</span>
                <span className="ds-item-main">
                  <span className="ds-item-title">
                    {member.name || member.email}
                    {self && <span className="ds-muted"> (you)</span>}
                  </span>
                  <span className="ds-item-sub">{member.email}</span>
                </span>
                {editable ? (
                  <select
                    className="ds-select"
                    aria-label={`Role of ${member.email}`}
                    value={member.role}
                    onChange={(e) => setRole.run({ userId: member.userId, role: e.target.value as Role })}
                  >
                    {ROLES.filter((role) => canAssignRole(org.role, member.role, role)).map((role) => (
                      <option key={role} value={role}>
                        {roleName(role)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="ds-muted">{roleName(member.role)}</span>
                )}
                {editable || self ? (
                  <Button
                    variant="ghost"
                    small
                    aria-label={self ? 'Leave organization' : `Remove ${member.email}`}
                    onClick={() => setRemoving(member)}
                  >
                    {self ? 'Leave' : 'Remove'}
                  </Button>
                ) : (
                  <span />
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      {data.invitations.length > 0 && (
        <Panel title="Invited" flush>
          <ul className="ds-divide st-list">
            {data.invitations.map((invitation) => (
              <li className="ds-item" key={invitation.id}>
                <span className="ds-item-main">
                  <span className="ds-item-title">{invitation.email}</span>
                  <span className="ds-item-sub">
                    {roleName(invitation.role)} · expires {formatDate(invitation.expiresAt)}
                  </span>
                </span>
                {manages && (
                  <Button
                    variant="ghost"
                    small
                    aria-label={`Cancel the invitation for ${invitation.email}`}
                    onClick={() => cancel.run(invitation.id)}
                  >
                    Cancel
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {manages && <Invite canSendMail={data.canSendMail} />}
      {manages && <Rename />}
      {removing && <RemoveMember member={removing} onClose={() => setRemoving(null)} />}
    </div>
  );
}

function Invite({ canSendMail }: { canSendMail: boolean }) {
  const { org } = useWorkspace();
  const adminUrl = useSession().data?.adminUrl ?? location.origin;
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [notice, setNotice] = useState('');
  const invite = useAction(
    () => api.post<{ emailed: boolean }>(`/organizations/${org.id}/invitations`, { email, role }),
    {
      refresh: [keys.members(org.id)],
      inline: true,
      onDone: ({ emailed }) => {
        setNotice(
          emailed
            ? `An invitation was emailed to ${email}.`
            : `${email} is invited. Ask them to sign in with that address at ${adminUrl}/_studio/.`,
        );
        setEmail('');
      },
    },
  );

  return (
    <Panel title="Invite someone">
      <form
        className="ds-stack st-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          setNotice('');
          invite.run();
        }}
      >
        {!canSendMail && (
          <Callout tone="info">
            This server cannot send email, so you will need to tell the person yourself.
          </Callout>
        )}
        <TextField
          label="Email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={invite.errorFor('email') ?? invite.errorFor()}
          required
        />
        <SelectField
          label="Role"
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          hint={ROLE_HELP[role]}
        >
          {ROLES.filter((r) => canAssignRole(org.role, null, r)).map((r) => (
            <option key={r} value={r}>
              {roleName(r)}
            </option>
          ))}
        </SelectField>
        <div>
          <Button type="submit" variant="primary" busy={invite.busy}>
            Send invitation
          </Button>
        </div>
        {notice && (
          <p className="ds-muted t-small" role="status">
            {notice}
          </p>
        )}
      </form>
    </Panel>
  );
}

function Rename() {
  const { org } = useWorkspace();
  const [name, setName] = useState(org.name);
  const save = useAction(() => api.patch(`/organizations/${org.id}`, { name }), {
    refresh: [keys.session],
    done: 'Name saved',
    inline: true,
  });
  return (
    <Panel title="Organization name">
      <form
        className="ds-stack st-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          save.run();
        }}
      >
        <TextField
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={save.errorFor('name') ?? save.errorFor()}
          required
          maxLength={80}
        />
        <div>
          <Button type="submit" busy={save.busy} disabled={name.trim() === org.name || !name.trim()}>
            Save name
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function RemoveMember({ member, onClose }: { member: Member; onClose(): void }) {
  const { org, session } = useWorkspace();
  const self = member.userId === session.user.id;
  const remove = useAction(() => api.delete(`/organizations/${org.id}/members/${member.userId}`), {
    refresh: self ? [keys.session] : [keys.members(org.id)],
    done: self ? `You left ${org.name}` : 'Member removed',
    inline: true,
    onDone: onClose,
  });
  return (
    <Dialog
      title={self ? `Leave ${org.name}?` : `Remove ${member.name || member.email}?`}
      action={self ? 'Leave organization' : 'Remove member'}
      danger
      busy={remove.busy}
      onClose={onClose}
      onAction={remove.run}
    >
      <p>
        {self ? 'You lose' : 'They lose'} access to this organization’s projects. An admin can send a new
        invitation later.
      </p>
      {remove.errorFor() && <Callout tone="danger">{remove.errorFor()}</Callout>}
    </Dialog>
  );
}
