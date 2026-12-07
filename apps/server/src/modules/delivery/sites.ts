/**
 * Which project does a web address belong to?
 *
 *   docs.example.com                 the first project
 *   {project}.docs.example.com       a project
 *   {preview}--{project}.docs...     a preview of a project (members only)
 *   any other address                a project's own domain
 */
import type { Project, Projects } from '../projects/index.ts';
import { PRODUCTION } from '../publishing/index.ts';

export interface Site {
  project: Project;
  environment: string;
}

export function createSites(projects: Projects, docsUrl: string) {
  const docsHost = new URL(docsUrl).host;

  return async function siteFor(host: string): Promise<Site | null> {
    const production = (project: Project | null) => (project ? { project, environment: PRODUCTION } : null);

    if (host === docsHost) return production(await projects.first());
    if (host.endsWith(`.${docsHost}`)) {
      const label = host.slice(0, -(docsHost.length + 1));
      if (label.includes('.')) return null;
      const separator = label.indexOf('--');
      if (separator === -1) return production(await projects.bySlug(label));
      const project = await projects.bySlug(label.slice(separator + 2));
      return project ? { project, environment: label.slice(0, separator) } : null;
    }
    return production(await projects.byDomain(host));
  };
}
