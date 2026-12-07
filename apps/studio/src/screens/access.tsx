/** Who may read the pages that name an audience. */
import type { AccessSettings, Grant, GrantKind, SignInProvider } from '@mdxnew/api-contract';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { keys, useAccess, useSession } from '../data.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Icon } from '../ui/icon.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Callout, Empty, Loaded } from '../ui/states.tsx';
import { NeedsRole, useProject } from './project.tsx';

const KINDS: Record<GrantKind, string> = {
  email: 'One email address',
  email_domain: 'Everyone with an address at a domain',
  idp: 'Everyone who signs in with a provider',
  password: 'Anyone who knows the site password',
};

export function AccessScreen() {
  const { project, can } = useProject();
  const access = useAccess(project.id, can('admin'));
  if (!can('admin')) return <NeedsRole needed="admin" />;

  return (
    <Page
      title="Reader access"
      description="A page is public unless it names an audience, for example “audience: customer” at the top of the file. Here you say who belongs to each audience. Members of your organization can always read everything."
      narrow
    >
      <Loaded query={access}>{(data) => <Settings access={data} />}</Loaded>
    </Page>
  );
}

function Settings({ access }: { access: AccessSettings }) {
  const providers = useSession().data?.signIn.providers ?? [];
  const names = [...new Set([...access.audiences, ...access.grants.map((g) => g.audience)])].sort();
  const passwordUsed = access.grants.some((g) => g.kind === 'password');

  return (
    <div className="ds-stack st-column">
      {passwordUsed && !access.hasPassword && (
        <Callout tone="warning">
          An audience is open to anyone with the site password, but no password is set. Set one below.
        </Callout>
      )}
      <Panel title="Audiences" flush>
        {names.length === 0 ? (
          <Empty title="Every page is public">
            When a published page names an audience, it appears here. You can also add people to an audience
            below before you publish.
          </Empty>
        ) : (
          <ul className="ds-divide st-list">
            {names.map((audience) => (
              <Audience
                key={audience}
                name={audience}
                used={access.audiences.includes(audience)}
                grants={access.grants.filter((g) => g.audience === audience)}
                providers={providers}
              />
            ))}
          </ul>
        )}
      </Panel>
      <AddReaders audiences={names} providers={providers} />
      <SitePassword hasPassword={access.hasPassword} />
    </div>
  );
}

function describe(grant: Grant, providers: SignInProvider[]): string {
  if (grant.kind === 'email') return grant.value;
  if (grant.kind === 'email_domain') return `Anyone at ${grant.value}`;
  if (grant.kind === 'password') return 'Anyone with the site password';
  return `Anyone signing in with ${providers.find((p) => p.id === grant.value)?.label ?? grant.value}`;
}

function Audience({
  name,
  used,
  grants,
  providers,
}: {
  name: string;
  used: boolean;
  grants: Grant[];
  providers: SignInProvider[];
}) {
  const { project } = useProject();
  const remove = useAction((id: string) => api.delete(`/projects/${project.id}/access/grants/${id}`), {
    refresh: [keys.project(project.id)],
    done: 'Access removed',
  });

  return (
    <li className="st-audience">
      <div className="ds-row">
        <h3 className="ds-mono">{name}</h3>
        {!used && <span className="ds-badge ds-badge--outline">No published page uses it</span>}
      </div>
      {grants.length === 0 ? (
        <p className="ds-muted t-small">Only members of your organization can read these pages.</p>
      ) : (
        <ul className="st-list">
          {grants.map((grant) => (
            <li className="ds-row" key={grant.id}>
              <span className="st-grow st-break">{describe(grant, providers)}</span>
              <Button
                variant="ghost"
                small
                aria-label={`Remove ${describe(grant, providers)} from ${name}`}
                onClick={() => remove.run(grant.id)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function AddReaders({ audiences, providers }: { audiences: string[]; providers: SignInProvider[] }) {
  const { project } = useProject();
  const [audience, setAudience] = useState('');
  const [kind, setKind] = useState<GrantKind>('email_domain');
  const [value, setValue] = useState('');
  const add = useAction(
    () =>
      api.post(`/projects/${project.id}/access/grants`, {
        audience,
        kind,
        value: kind === 'idp' ? value || providers[0]?.id : value,
      }),
    {
      refresh: [keys.project(project.id)],
      done: 'Access added',
      inline: true,
      onDone: () => setValue(''),
    },
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.run();
  };

  return (
    <Panel title="Add readers">
      <form className="ds-stack st-form" onSubmit={submit}>
        <TextField
          label="Audience"
          list="audiences"
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          hint="The word your pages use, such as “customer” or “staff”."
          error={add.errorFor('audience')}
          required
        />
        <datalist id="audiences">
          {audiences.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <SelectField
          label="Who"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as GrantKind);
            setValue('');
            add.reset();
          }}
        >
          {(Object.keys(KINDS) as GrantKind[])
            .filter((k) => k !== 'idp' || providers.length > 0)
            .map((k) => (
              <option key={k} value={k}>
                {KINDS[k]}
              </option>
            ))}
        </SelectField>
        {(kind === 'email' || kind === 'email_domain') && (
          <TextField
            label={kind === 'email' ? 'Email address' : 'Domain'}
            type={kind === 'email' ? 'email' : 'text'}
            placeholder={kind === 'email' ? 'sam@example.com' : 'example.com'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            error={add.errorFor('value')}
            required
          />
        )}
        {kind === 'idp' && (
          <SelectField
            label="Provider"
            value={value || providers[0]?.id}
            onChange={(e) => setValue(e.target.value)}
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </SelectField>
        )}
        {add.errorFor() && <Callout tone="danger">{add.errorFor()}</Callout>}
        <div>
          <Button type="submit" variant="primary" busy={add.busy}>
            Add readers
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function SitePassword({ hasPassword }: { hasPassword: boolean }) {
  const { project } = useProject();
  const [password, setPassword] = useState('');
  const [removing, setRemoving] = useState(false);
  const refresh = [keys.project(project.id)];
  const url = `/projects/${project.id}/access/password`;
  const save = useAction(() => api.put(url, { password }), {
    refresh,
    done: 'Password saved. Anyone signed in with the old one has to enter the new one.',
    inline: true,
    onDone: () => setPassword(''),
  });
  const remove = useAction(() => api.put(url, { password: null }), {
    refresh,
    done: 'Password removed',
    onDone: () => setRemoving(false),
  });

  return (
    <Panel
      title="Site password"
      extra={
        <span className="ds-row t-small">
          <Icon name="lock" small />
          {hasPassword ? 'A password is set' : 'No password'}
        </span>
      }
    >
      <form
        className="ds-stack st-form"
        onSubmit={(event) => {
          event.preventDefault();
          save.run();
        }}
      >
        <TextField
          label={hasPassword ? 'New password' : 'Password'}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint="One password shared by everyone you give it to. At least 8 characters."
          error={save.errorFor('password') ?? save.errorFor()}
          required
          minLength={8}
          maxLength={200}
        />
        <div className="ds-row">
          <Button type="submit" busy={save.busy}>
            {hasPassword ? 'Change password' : 'Set password'}
          </Button>
          {hasPassword && (
            <Button variant="ghost" onClick={() => setRemoving(true)}>
              Remove password
            </Button>
          )}
        </div>
      </form>
      {removing && (
        <Dialog
          title="Remove the site password?"
          action="Remove password"
          danger
          busy={remove.busy}
          onClose={() => setRemoving(false)}
          onAction={remove.run}
        >
          <p>People who read with the password lose access at once.</p>
        </Dialog>
      )}
    </Panel>
  );
}
