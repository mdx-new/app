/** All projects of the current organization. */
import { roleAtLeast } from '@mdxnew/access-policy';
import type { Project } from '@mdxnew/api-contract';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { api } from '../api.ts';
import { keys, useProjects } from '../data.ts';
import { formatDate } from '../format.ts';
import { useWorkspace } from '../shell.tsx';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { TextField } from '../ui/field.tsx';
import { Icon } from '../ui/icon.tsx';
import { Page } from '../ui/page.tsx';
import { Empty, Loaded } from '../ui/states.tsx';

/** Every project of the organization, with the role the reader has in each. */
export function ProjectsScreen() {
  const { org } = useWorkspace();
  const projects = useProjects(org.id);
  const [creating, setCreating] = useState(false);
  const canCreate = roleAtLeast(org.role, 'admin');
  const create = (
    <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
      New project
    </Button>
  );

  return (
    <Page
      title="Projects"
      description={`Documentation sites in ${org.name}.`}
      actions={canCreate && projects.data?.length ? create : undefined}
      narrow
    >
      <Loaded query={projects}>
        {(list) =>
          list.length === 0 ? (
            <div className="ds-panel">
              <Empty title="No projects yet" actions={canCreate && create}>
                {canCreate
                  ? 'Create a project, then publish a folder of Markdown or MDX files to it.'
                  : 'An admin of this organization can create the first one.'}
              </Empty>
            </div>
          ) : (
            <ul className="ds-panel ds-divide st-list">
              {list.map((project) => (
                <li key={project.id}>
                  <Link className="ds-item" to="/projects/$projectId" params={{ projectId: project.id }}>
                    <span className="project-glyph">{project.name.slice(0, 1).toUpperCase()}</span>
                    <span className="ds-item-main">
                      <span className="ds-item-title">{project.name}</span>
                      <span className="ds-item-sub">
                        {project.domain ?? project.slug} · created {formatDate(project.createdAt)}
                      </span>
                    </span>
                    <Icon name="chevron-right" small />
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {creating && <NewProject orgId={org.id} onClose={() => setCreating(false)} />}
    </Page>
  );
}

function NewProject({ orgId, onClose }: { orgId: string; onClose(): void }) {
  const [name, setName] = useState('');
  const navigate = useNavigate();
  const create = useAction(() => api.post<Project>(`/organizations/${orgId}/projects`, { name }), {
    refresh: [keys.projects(orgId)],
    done: 'Project created',
    inline: true,
    onDone: (project) => {
      onClose();
      void navigate({ to: '/projects/$projectId', params: { projectId: project.id } });
    },
  });

  return (
    <Dialog
      title="New project"
      action="Create project"
      busy={create.busy}
      onClose={onClose}
      onAction={create.run}
    >
      <TextField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint="Usually the product the pages describe. You can change it later."
        error={create.errorFor('name') ?? create.errorFor()}
        autoFocus
        required
        maxLength={80}
      />
    </Dialog>
  );
}
