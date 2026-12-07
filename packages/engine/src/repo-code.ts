/**
 * Code that comes with the repository: components, layout replacements and plugins.
 * It runs only in trusted builds (your own machine or CI), never for content that
 * arrived from somewhere else.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sha256 } from './project.ts';

const require = createRequire(import.meta.url);

/** Compiles one TypeScript/JSX file and imports it. */
export async function importRepoModule(
  file: string,
  cacheDir: string,
): Promise<{ module: unknown; hash: string }> {
  const result = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    logLevel: 'silent',
    plugins: [
      {
        // The component and the build must share one copy of React.
        name: 'shared-react',
        setup(setup) {
          setup.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (args) => ({
            path: pathToFileURL(require.resolve(args.path)).href,
            external: true,
          }));
        },
      },
    ],
  });
  const code = result.outputFiles[0]!.text;
  const hash = sha256(code).slice(0, 16);
  const folder = path.join(cacheDir, 'code');
  mkdirSync(folder, { recursive: true });
  // The name carries the hash, so a changed file is imported fresh.
  const target = path.join(folder, `${path.basename(file).replace(/\W+/g, '-')}-${hash}.mjs`);
  writeFileSync(target, code);
  return { module: await import(pathToFileURL(target).href), hash };
}

export type StaticComponent = (props: Record<string, unknown>) => string;

/** Wraps a React component so it can be drawn to plain HTML. */
export async function loadComponent(
  file: string,
  cacheDir: string,
): Promise<{ render: StaticComponent; hash: string }> {
  const { module, hash } = await importRepoModule(file, cacheDir);
  const Component = (module as { default?: unknown }).default;
  if (typeof Component !== 'function') throw new Error('It needs a default export that is a component.');
  return {
    hash,
    render: ({ childrenHtml, ...props }) => {
      const children = childrenHtml
        ? // biome-ignore lint/security/noDangerouslySetInnerHtml: this is our renderer's own escaped output
          createElement('div', { dangerouslySetInnerHTML: { __html: String(childrenHtml) } })
        : undefined;
      return renderToStaticMarkup(createElement(Component as (p: object) => null, props, children));
    },
  };
}
