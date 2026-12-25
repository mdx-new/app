/**
 * Draws one page that has not been saved yet, the way the published site would draw it:
 * the same parser, the same renderer and the project's own theme. The dashboard editor
 * shows the result beside the text being written, with the problems a build would report.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parsePage } from '@mdxnew/compiler';
import type { Diagnostic, Theme } from '@mdxnew/content-model';
import { escapeHtml, renderBody } from '@mdxnew/renderer';
import { siteCss } from '@mdxnew/theme';
import { type FileRecord, type RecordCache, recordOf, stampOf } from './content.ts';
import { openContent } from './open.ts';
import { type Project, sha256 } from './project.ts';
import { TOOL_FINGERPRINT } from './tool.ts';

export interface Preview {
  /** A whole HTML page, to be shown in a frame that runs no scripts. */
  document: string;
  /** Problems with this page, with line numbers. */
  diagnostics: Diagnostic[];
}

/**
 * `cache` remembers the other pages between calls, so a preview does not re-read them all.
 */
export async function previewPage(
  project: Project,
  page: { path: string; content: string; stylesheet: string },
  cache?: Map<string, FileRecord>,
): Promise<Preview> {
  const parsed = parsePage(page.content, {
    file: page.path,
    format: page.path.endsWith('.md') ? 'md' : 'mdx',
    customComponents: [...project.components.keys()],
    math: project.config.math,
  });
  const { tree, linkProblems } = await resolveAmongOtherPages(
    project,
    page.path,
    parsed,
    parsedRecords(project, cache),
  );
  const { html } = await renderBody(tree);
  const description = parsed.frontMatter.description;
  const document =
    `<!doctype html><html lang="${escapeHtml(project.config.language)}" class="no-js">` +
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>Preview</title><link rel="stylesheet" href="${escapeHtml(page.stylesheet)}"></head>` +
    '<body class="dx-preview"><main class="dx-main"><article class="dx-article">' +
    `<header class="ds-prose dx-head"><h1>${escapeHtml(parsed.title ?? 'Untitled page')}</h1>` +
    (typeof description === 'string' ? `<p class="lede">${escapeHtml(description)}</p>` : '') +
    `</header><div class="ds-prose dx-body">${html}</div></article></main></body></html>`;
  return { document, diagnostics: [...parsed.diagnostics, ...linkProblems] };
}

/**
 * The editor keeps a plain map of parsed records between previews, keyed by the
 * fingerprint of a file's text (what earlier builds used). It is adapted here to the
 * file-keyed cache the content loader now asks for: an entry is found by reading the
 * file, and is only offered while its stamp is current, so a changed file is read again.
 */
function parsedRecords(project: Project, cache?: Map<string, FileRecord>): RecordCache | undefined {
  if (!cache) return undefined;
  const components = [...project.components.keys()];
  const parseKey = sha256([TOOL_FINGERPRINT, components.join()].join('\0'));
  return {
    get(file) {
      const absolute = path.join(project.root, file);
      let text: string;
      try {
        text = readFileSync(absolute, 'utf8');
      } catch {
        return undefined;
      }
      const fingerprint = sha256([TOOL_FINGERPRINT, file, components.join(), text].join('\0'));
      const record = cache.get(fingerprint);
      return record ? { stamp: stampOf(absolute), parseKey, fingerprint, record } : undefined;
    },
    set(_file, value) {
      cache.set(value.fingerprint, value.record);
    },
  };
}

/**
 * Checks the unsaved page's links against the rest of the site, and leaves only the parts
 * that belong to its version.
 */
async function resolveAmongOtherPages(
  project: Project,
  path: string,
  parsed: ReturnType<typeof parsePage>,
  cache?: RecordCache,
) {
  // Drawing a preview must not make the server download anything.
  const noDownloads = () => Promise.reject(new Error('Not downloaded for previews.'));
  const content = await openContent(project, { cache, fetch: noDownloads });
  const entry = content.pages.find((other) => other.source === path);
  if (!entry) return { tree: parsed.tree, linkProblems: [] };

  const resolved = content.resolve({ ...entry, record: recordOf(parsed), load: () => parsed.tree });
  // Without every API reference page, a "missing page" may simply not have been loaded.
  const unsure = content.diagnostics.some((problem) => problem.code === 'openapi');
  return {
    tree: resolved.whole,
    linkProblems: resolved.diagnostics.filter((problem) => !unsure || problem.code !== 'broken-link'),
  };
}

/** There are no scripts in a preview, so notes are shown open and links do nothing. */
const PREVIEW_RULES = `
.dx-preview .dx-main { padding: var(--sp-6) var(--sp-6) var(--sp-12); margin-inline: auto; max-width: calc(var(--measure) + var(--sp-12)); }
.dx-preview .dx-note { display: block; }
.dx-preview a { pointer-events: none; }
`;

/** The project's own stylesheet, with its fonts fetched from `fonts`. */
export function previewCss(theme: Theme, fonts: string): string {
  return siteCss(theme).replaceAll('url("fonts/', `url("${fonts}/`) + PREVIEW_RULES;
}
