/** Loads a project's content, including the pages generated from its OpenAPI files. */
import type { Diagnostic, Meta } from '@mdxnew/content-model';
import { apiReference } from '@mdxnew/openapi';
import { type Content, type GeneratedPage, type LoadOptions, loadContent } from './content.ts';
import type { Project } from './project.ts';

export interface OpenOptions extends LoadOptions {
  /** Used to download API descriptions given as web addresses. */
  fetch?: typeof fetch;
}

export async function openContent(project: Project, options: OpenOptions = {}): Promise<Content> {
  const generated: GeneratedPage[] = [...(options.generated ?? [])];
  const metas = new Map<string, Map<string, Meta>>();
  const problems: Diagnostic[] = [];
  const all = project.config.versions.length ? project.config.versions.map((v) => v.id) : ['latest'];

  for (const source of project.config.openapi) {
    // A reference tied to no version belongs to every version, like a page does.
    const versions = source.version ? [source.version] : all;
    try {
      const reference = await apiReference({
        spec: source.spec,
        path: source.path,
        title: source.title,
        root: project.root,
        fetch: options.fetch,
      });
      for (const version of versions) {
        generated.push(
          ...reference.pages.map((page) => ({
            ...page,
            version,
            source: source.spec,
            audience: source.audience,
          })),
        );
        metas.set(version, new Map([...(metas.get(version) ?? []), ...reference.metas]));
      }
    } catch (error) {
      problems.push({
        severity: 'error',
        code: 'openapi',
        file: source.spec,
        message: (error as Error).message,
      });
    }
  }

  const content = loadContent(project, { ...options, generated, generatedMetas: metas });
  content.diagnostics.push(...problems);
  return content;
}
