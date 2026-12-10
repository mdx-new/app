/**
 * Visual sidebar & navigation editor: reorder pages and folders, rename section titles,
 * and propose clean _meta.json diffs for review without writing JSON by hand.
 */
import type { NavigationFolder, NavigationSource } from '@mdxnew/api-contract';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { keys } from '../data.ts';
import { plural } from '../format.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { TextField } from '../ui/field.tsx';
import { Icon } from '../ui/icon.tsx';
import { Page, Panel } from '../ui/page.tsx';
import { Empty, Loaded } from '../ui/states.tsx';
import { NeedsRole, useProject } from './project.tsx';

/**
 * Whether the sidebar is unchanged. The folders are plain JSON data, so a
 * serialized comparison is exact, and it decides whether Reset and Propose
 * are offered at all.
 */
function sameFolders(a: NavigationFolder[], b: NavigationFolder[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The Navigation screen: reads the sidebar tree as the repository has it, or
 * says why it cannot (with a way back to the repository settings). A reviewer
 * is needed because it reads the repository and queues a change.
 */
export function NavigationScreen() {
  const { project, can } = useProject();
  const source = useQuery({
    queryKey: [...keys.project(project.id), 'navigation'],
    queryFn: () => api.get<NavigationSource>(`/projects/${project.id}/navigation`),
    enabled: can('reviewer'),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

  if (!can('reviewer')) return <NeedsRole needed="reviewer" />;
  if (source.error) {
    return (
      <Page title="Navigation" narrow>
        <Empty
          title="Navigation cannot be edited here yet"
          actions={
            <Link
              className="ds-btn ds-btn--secondary"
              to="/projects/$projectId/repository"
              params={{ projectId: project.id }}
            >
              Repository settings
            </Link>
          }
        >
          {source.error.message}
        </Empty>
      </Page>
    );
  }

  return <Loaded query={source}>{(data) => <NavigationWorkspace key={data.commit} source={data} />}</Loaded>;
}

/**
 * One folder's section, edited as a local copy until it is proposed. The
 * screen is remounted on a new commit (its key), so an edit made against an
 * old commit can never be proposed on top of a newer tree.
 */
function NavigationWorkspace({ source }: { source: NavigationSource }) {
  const [folders, setFolders] = useState<NavigationFolder[]>(() => source.folders);
  const [proposing, setProposing] = useState(false);
  const dirty = !sameFolders(folders, source.folders);

  useEffect(() => {
    document.title = 'Navigation · Dashboard';
  }, []);

  const updateFolder = (index: number, fn: (folder: NavigationFolder) => NavigationFolder) => {
    setFolders((current) => current.map((item, i) => (i === index ? fn(item) : item)));
  };

  /**
   * Swaps an entry with its neighbour. `order` is rewritten from the entries
   * every time, so the saved `_meta.json` order can never disagree with what
   * the editor shows.
   */
  const moveEntry = (folderIndex: number, fromIndex: number, delta: -1 | 1) => {
    updateFolder(folderIndex, (folder) => {
      const target = fromIndex + delta;
      if (target < 0 || target >= folder.entries.length) return folder;
      const entries = [...folder.entries];
      const [moved] = entries.splice(fromIndex, 1);
      entries.splice(target, 0, moved!);
      return {
        ...folder,
        entries,
        order: entries.map((e) => e.slug),
      };
    });
  };

  return (
    <Page
      title="Navigation"
      description="Arrange sidebar folders and page order visually. Changes become a reviewable _meta.json proposal."
      actions={
        <div className="ds-row">
          {dirty && (
            <Button variant="ghost" onClick={() => setFolders(source.folders)}>
              Reset
            </Button>
          )}
          <Button variant="primary" disabled={!dirty} onClick={() => setProposing(true)}>
            Propose navigation change
          </Button>
        </div>
      }
    >
      <div className="ds-stack st-column">
        {folders.length === 0 ? (
          <div className="ds-panel">
            <Empty title="No documentation folders found">
              Add pages in your repository to configure sidebar order here.
            </Empty>
          </div>
        ) : (
          folders.map((folder, folderIndex) => (
            <Panel
              key={folder.metaPath}
              title={folder.folder ? `/${folder.folder}` : 'Top-level sidebar'}
              extra={<span className="ds-mono ds-muted t-small">{folder.metaPath}</span>}
            >
              <div className="ds-stack">
                <div className="st-nav-meta-row">
                  <TextField
                    label="Section label"
                    placeholder={folder.folder || 'Documentation'}
                    value={folder.title}
                    onChange={(e) =>
                      updateFolder(folderIndex, (item) => ({ ...item, title: e.target.value }))
                    }
                    maxLength={80}
                  />
                  {folder.folder && (
                    <label className="st-check st-nav-collapse">
                      <input
                        type="checkbox"
                        checked={folder.collapsed}
                        onChange={(e) =>
                          updateFolder(folderIndex, (item) => ({ ...item, collapsed: e.target.checked }))
                        }
                      />
                      <span>Collapsed by default</span>
                    </label>
                  )}
                </div>

                {folder.entries.length === 0 ? (
                  <p className="ds-muted t-small">No pages or subfolders in this section.</p>
                ) : (
                  <ul className="st-nav-list" aria-label={`Order for ${folder.folder || 'top level'}`}>
                    {folder.entries.map((entry, entryIndex) => (
                      <li key={entry.slug} className="st-nav-item">
                        <Icon name={entry.kind === 'folder' ? 'layers' : 'file-text'} small />
                        <span className="st-nav-label">
                          <b>{entry.label}</b>
                          <span className="ds-mono ds-muted t-small">{entry.route ?? entry.slug}</span>
                        </span>
                        <span className="ds-badge ds-badge--outline">
                          {entry.kind === 'folder' ? 'Folder' : 'Page'}
                        </span>
                        <span className="st-nav-arrows">
                          <Button
                            variant="ghost"
                            small
                            icon="chevron-up"
                            aria-label={`Move ${entry.label} up`}
                            disabled={entryIndex === 0}
                            onClick={() => moveEntry(folderIndex, entryIndex, -1)}
                          />
                          <Button
                            variant="ghost"
                            small
                            icon="chevron-down"
                            aria-label={`Move ${entry.label} down`}
                            disabled={entryIndex === folder.entries.length - 1}
                            onClick={() => moveEntry(folderIndex, entryIndex, 1)}
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="ds-muted t-small">
                  {plural(folder.entries.length, 'entry', 'entries')} · Order writes to{' '}
                  <code>{folder.metaPath}</code>
                </p>
              </div>
            </Panel>
          ))
        )}
      </div>

      {proposing && <ProposeNavigation folders={folders} onClose={() => setProposing(false)} />}
    </Page>
  );
}

/**
 * The dialog that turns the edited tree into one proposed change. It posts only
 * what changed per folder (title, collapsed, order), then refreshes the changes
 * list and this screen and goes to Changes, so the proposal is reviewed like
 * any other edit.
 */
function ProposeNavigation({ folders, onClose }: { folders: NavigationFolder[]; onClose(): void }) {
  const { project } = useProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState('Update sidebar navigation');
  const [summary, setSummary] = useState('');

  const save = useAction(
    () =>
      api.post(`/projects/${project.id}/navigation/propose`, {
        title,
        summary,
        folders: folders.map((f) => ({
          folder: f.folder,
          title: f.title.trim() || undefined,
          collapsed: f.collapsed || undefined,
          order: f.entries.map((e) => e.slug),
        })),
      }),
    {
      refresh: [
        [...keys.project(project.id), 'changes'],
        [...keys.project(project.id), 'navigation'],
      ],
      done: 'Navigation change proposed',
      inline: true,
      onDone: () => {
        void navigate({ to: '/projects/$projectId/changes', params: { projectId: project.id } });
      },
    },
  );

  return (
    <Dialog
      title="Propose navigation change"
      action="Propose change"
      busy={save.busy}
      onClose={onClose}
      onAction={() => save.run()}
    >
      <TextField
        label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={save.errorFor('title') ?? save.errorFor()}
        required
        autoFocus
        maxLength={120}
      />
      <div className="ds-field">
        <label htmlFor="nav-why">Why (optional)</label>
        <textarea
          id="nav-why"
          className="ds-input st-why"
          rows={3}
          maxLength={2000}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
      </div>
    </Dialog>
  );
}
