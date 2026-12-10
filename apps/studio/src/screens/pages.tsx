/** Every page of the live site, where it comes from and who may read it. */
import type { PageList, PageTemplateKind } from '@mdxnew/api-contract';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { usePages } from '../data.ts';
import { plural } from '../format.ts';
import { Button } from '../ui/button.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { SelectField, TextField } from '../ui/field.tsx';
import { Icon } from '../ui/icon.tsx';
import { Page } from '../ui/page.tsx';
import { Empty, Loaded } from '../ui/states.tsx';
import { useProject } from './project.tsx';

/** The most rows drawn at once; the table is a reading view, not a search. */
const SHOWN = 200;

/** One line per template, so the choice is understood before the page opens. */
const TEMPLATE_HINTS: Record<PageTemplateKind, string> = {
  quickstart: 'Prerequisites, package manager tabs, numbered setup steps, and next-step cards.',
  'api-endpoint': 'Parameters, response fields, and side-by-side cURL/TypeScript examples.',
  'how-to': 'Focused step-by-step workflow with verification and a troubleshooting note.',
  tutorial: 'End-to-end walkthrough with a file tree, code blocks, and test command.',
  reference: 'Structured configuration options, defaults, and environment variable tables.',
  explanation: 'Design background, lifecycle stages, and an architecture trade-offs table.',
  migration: 'Breaking changes summary, before/after tabs, and a rollback plan.',
  troubleshooting: 'Expandable error accordions pairing root causes with direct fixes.',
  changelog: 'Release notes grouped by Added, Improved, and Fixed.',
  blank: 'Empty page with title and description front matter only.',
};

/** Turns a page title into a clean URL path, such as "Getting Started" -> "/getting-started". */
function slugFromTitle(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `/${slug}` : '';
}

/**
 * The Pages screen: every published page with where it lives and who may read
 * it, plus "New page" for a reviewer.
 */
export function PagesScreen() {
  const { project, siteUrl, can } = useProject();
  const pages = usePages(project.id);
  const [creating, setCreating] = useState(false);

  return (
    <Page
      title="Pages"
      description="Published pages in this project. Open any page to edit or create a new one."
      actions={
        can('reviewer') && (
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            New page
          </Button>
        )
      }
    >
      <Loaded query={pages}>{(data) => <PageTable data={data} siteUrl={siteUrl} />}</Loaded>
      {creating && <NewPageDialog onClose={() => setCreating(false)} />}
    </Page>
  );
}

/**
 * Asks for a title, an address and a template, then opens the editor on the
 * starter text. The address follows the title until the writer edits it
 * (`routeTouched`), after which their choice is never overwritten.
 */
function NewPageDialog({ onClose }: { onClose(): void }) {
  const { project } = useProject();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [route, setRoute] = useState('');
  const [routeTouched, setRouteTouched] = useState(false);
  const [template, setTemplate] = useState<PageTemplateKind>('quickstart');
  const [error, setError] = useState<string | undefined>();

  const start = () => {
    const cleanTitle = title.trim();
    const rawRoute = (routeTouched ? route : slugFromTitle(title)).trim();
    const cleanRoute = rawRoute.startsWith('/') ? rawRoute : `/${rawRoute}`;
    if (!cleanTitle) {
      setError('Give the page a title.');
      return;
    }
    if (!/^\/[a-z0-9][a-z0-9/_-]*$/i.test(cleanRoute)) {
      setError('Use letters, numbers, dashes and slashes in the address, such as /guides/install.');
      return;
    }
    onClose();
    void navigate({
      to: '/projects/$projectId/edit',
      params: { projectId: project.id },
      search: { create: true, route: cleanRoute, title: cleanTitle, template },
    });
  };

  return (
    <Dialog title="New page" action="Start writing" onClose={onClose} onAction={start}>
      <TextField
        label="Title"
        placeholder="Webhooks"
        value={title}
        onChange={(e) => {
          const next = e.target.value;
          setTitle(next);
          if (!routeTouched) setRoute(slugFromTitle(next));
          setError(undefined);
        }}
        required
        autoFocus
        maxLength={160}
      />
      <TextField
        label="Address"
        placeholder="/guides/webhooks"
        hint="Where readers will open the page. Include a folder name to nest it."
        value={route}
        error={error}
        onChange={(e) => {
          setRouteTouched(true);
          setRoute(e.target.value);
          setError(undefined);
        }}
        required
        maxLength={200}
      />
      <SelectField
        label="Template"
        hint={TEMPLATE_HINTS[template]}
        value={template}
        onChange={(e) => setTemplate(e.target.value as PageTemplateKind)}
      >
        <option value="quickstart">Quickstart (5-minute setup)</option>
        <option value="api-endpoint">API endpoint (params, request &amp; response)</option>
        <option value="how-to">How-to guide (steps &amp; verification)</option>
        <option value="tutorial">Tutorial (hands-on walkthrough)</option>
        <option value="reference">Reference (options &amp; env table)</option>
        <option value="explanation">Explanation (architecture &amp; trade-offs)</option>
        <option value="migration">Migration guide (v1 to v2 &amp; rollback)</option>
        <option value="troubleshooting">Troubleshooting (errors &amp; fixes)</option>
        <option value="changelog">Changelog (release notes)</option>
        <option value="blank">Blank page</option>
      </SelectField>
    </Dialog>
  );
}

function PageTable({ data, siteUrl }: { data: PageList; siteUrl: string }) {
  const { project, can } = useProject();
  const [search, setSearch] = useState('');
  const [version, setVersion] = useState('');
  const versions = [...new Set(data.pages.map((p) => p.version))];

  if (data.pages.length === 0) {
    return (
      <div className="ds-panel">
        <Empty title="No pages are published">Publish the project to see its pages here.</Empty>
      </div>
    );
  }

  const words = search.trim().toLowerCase();
  const found = data.pages.filter(
    (page) =>
      (!version || page.version === version) &&
      (!words || `${page.title} ${page.route} ${page.source}`.toLowerCase().includes(words)),
  );
  const address = (route: string) => `${siteUrl}${data.basePath.replace(/\/$/, '')}${route}`;

  return (
    <div className="ds-stack">
      <div className="st-toolbar">
        <div className="ds-search st-grow">
          <Icon name="search" small />
          <input
            className="ds-input"
            type="search"
            aria-label="Filter pages"
            placeholder="Filter by title, address or file"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {versions.length > 1 && (
          <select
            className="ds-select st-auto"
            aria-label="Version"
            value={version}
            onChange={(e) => setVersion(e.target.value)}
          >
            <option value="">All versions</option>
            {versions.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        )}
      </div>
      <p className="ds-muted t-small" role="status">
        {plural(found.length, 'page')}
        {found.length > SHOWN && `, showing the first ${SHOWN}. Filter to see others.`}
      </p>
      {found.length > 0 && (
        <div className="ds-table-wrap">
          <table className="ds-table st-table">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Address</th>
                <th scope="col">File</th>
                {versions.length > 1 && <th scope="col">Version</th>}
                <th scope="col">Who can read</th>
                {can('reviewer') && (
                  <th scope="col">
                    <span className="ds-sr-only">Edit</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {found.slice(0, SHOWN).map((page) => (
                <tr key={page.route}>
                  <td data-label="Title">{page.title}</td>
                  <td data-label="Address">
                    <a
                      className="ds-link ds-mono st-nowrap"
                      href={address(page.route)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {page.route}
                    </a>
                  </td>
                  <td className="ds-mono ds-muted st-nowrap" data-label="File">
                    {page.source}
                  </td>
                  {versions.length > 1 && <td data-label="Version">{page.version}</td>}
                  <td className="st-nowrap" data-label="Who can read">
                    {page.audiences.length === 0 ? (
                      <span className="ds-muted">Everyone</span>
                    ) : (
                      page.audiences.map((audience) => (
                        <span key={audience} className="ds-badge ds-badge--outline st-badge">
                          <Icon name="lock" small />
                          {audience}
                        </span>
                      ))
                    )}
                  </td>
                  {can('reviewer') && (
                    <td className="st-end">
                      {/* Pages made from an API description have no hand-written file to edit. */}
                      {/\.mdx?$/i.test(page.source) && (
                        <Link
                          className="ds-btn ds-btn--ghost ds-btn--sm"
                          to="/projects/$projectId/edit"
                          params={{ projectId: project.id }}
                          search={{ route: page.route, version: page.version }}
                          aria-label={`Edit ${page.title} (${page.route})`}
                        >
                          <Icon name="pencil" small />
                          Edit
                        </Link>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
