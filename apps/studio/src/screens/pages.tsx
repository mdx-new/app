/** Every page of the live site, where it comes from and who may read it. */
import type { PageList } from '@mdxnew/api-contract';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { usePages } from '../data.ts';
import { plural } from '../format.ts';
import { Icon } from '../ui/icon.tsx';
import { Page } from '../ui/page.tsx';
import { Empty, Loaded } from '../ui/states.tsx';
import { useProject } from './project.tsx';

const SHOWN = 200;

export function PagesScreen() {
  const { project, siteUrl } = useProject();
  const pages = usePages(project.id);

  return (
    <Page
      title="Pages"
      description="What readers can open now. Edit a page here to propose a change, or edit the file in your repository."
    >
      <Loaded query={pages}>{(data) => <PageTable data={data} siteUrl={siteUrl} />}</Loaded>
    </Page>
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
