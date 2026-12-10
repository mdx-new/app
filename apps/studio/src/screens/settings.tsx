/** A project's name and address, and deleting it. */
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { keys, useSession } from '../data.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { TextField } from '../ui/field.tsx';
import { Page } from '../ui/page.tsx';
import { NeedsRole, useProject } from './project.tsx';

/** The project's name and custom address, and its deletion (with a confirmation). */
export function SettingsScreen() {
  const { can } = useProject();
  if (!can('admin')) return <NeedsRole needed="admin" />;
  return (
    <Page
      title="Settings"
      description="Project name, custom domain, and deletion. Site configuration lives in docs.config.json and theme.json."
      narrow
    >
      <NameSetting />
      <DomainSetting />
      {can('owner') && <DeleteProject />}
    </Page>
  );
}

function useSave(done: string) {
  const { project } = useProject();
  return useAction(
    (changes: { name?: string; domain?: string | null }) => api.patch(`/projects/${project.id}`, changes),
    { refresh: [keys.project(project.id), keys.projects(project.orgId)], done, inline: true },
  );
}

function NameSetting() {
  const { project } = useProject();
  const [name, setName] = useState(project.name);
  const save = useSave('Name saved');

  return (
    <form
      className="set-row"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.run({ name });
      }}
    >
      <div>
        <h2>Project name</h2>
        <p>Shown in the dashboard. The name readers see comes from docs.config.json.</p>
      </div>
      <div className="set-body">
        <TextField
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={save.errorFor('name') ?? save.errorFor()}
          required
          maxLength={80}
        />
        <div>
          <Button type="submit" busy={save.busy} disabled={name.trim() === project.name || !name.trim()}>
            Save name
          </Button>
        </div>
      </div>
    </form>
  );
}

function DomainSetting() {
  const { project } = useProject();
  const [domain, setDomain] = useState(project.domain ?? '');
  const save = useSave('Domain saved');
  const docsHost = new URL(useSession().data?.docsUrl ?? location.origin).host;

  return (
    <form
      className="set-row"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.run({ domain: domain.trim() || null });
      }}
    >
      <div>
        <h2>Custom domain</h2>
        <p>Serve this project on your own address. Leave empty to use {docsHost}.</p>
      </div>
      <div className="set-body">
        <TextField
          label="Domain"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="docs.example.com"
          spellCheck={false}
          autoCapitalize="none"
          hint="At your domain provider, point this name at your server. Your server or proxy also needs a certificate for it."
          error={save.errorFor('domain') ?? save.errorFor()}
        />
        <div>
          <Button
            type="submit"
            busy={save.busy}
            disabled={domain.trim().toLowerCase() === (project.domain ?? '')}
          >
            Save domain
          </Button>
        </div>
      </div>
    </form>
  );
}

function DeleteProject() {
  const { project } = useProject();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const navigate = useNavigate();
  const remove = useAction(() => api.delete(`/projects/${project.id}`, { confirmName: typed }), {
    refresh: [keys.projects(project.orgId)],
    done: 'Project deleted',
    inline: true,
    onDone: () => void navigate({ to: '/' }),
  });

  return (
    <div className="set-row">
      <div>
        <h2>Delete project</h2>
        <p>Takes the site offline and removes its releases, tokens and reader access.</p>
      </div>
      <div className="set-body">
        <p className="ds-muted t-small">The files in your repository are not touched.</p>
        <div>
          <Button variant="danger" icon="trash" onClick={() => setOpen(true)}>
            Delete project
          </Button>
        </div>
      </div>
      {open && (
        <Dialog
          title={`Delete ${project.name}?`}
          action="Delete project"
          danger
          busy={remove.busy}
          disabled={typed !== project.name}
          onClose={() => {
            setOpen(false);
            setTyped('');
          }}
          onAction={() => typed === project.name && remove.run()}
        >
          <p>The published site goes offline at once. This cannot be undone.</p>
          <TextField
            label={`Type “${project.name}” to confirm`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            error={remove.errorFor()}
            autoFocus
          />
        </Dialog>
      )}
    </div>
  );
}
