/**
 * One adapter per compared tool. Each adapter writes a project in a scratch
 * folder, installs its own dependencies there (never into this repository),
 * and says how to build it and where the output goes.
 *
 * Installs and builds run one at a time, so the machine stays usable.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateSite } from './site.ts';

/** The pinned versions. Recorded in the results; change them deliberately. */
export const PINS = {
  docusaurus: '3.10.2',
  starlight: '0.43.2',
  astro: '7.4.14',
  fumadocsCore: '16.20.0',
  fumadocsUi: '16.20.0',
  fumadocsMdx: '16.0.0',
  next: '16.5.1',
  react: '19.2.0',
  zensical: '0.1.5',
} as const;

export interface Prepared {
  /** Where the build runs. */
  cwd: string;
  /** Command, as argv. */
  build: string[];
  outputDir: string;
  /** What the tool calls its version, for the results table. Read after install. */
  version: () => string;
  /** Removes output and caches so the next build is cold. */
  clean: () => void;
}

export interface Tool {
  id: string;
  name: string;
  /** Installs dependencies in `dir`. Throws with a readable message on failure. */
  install?: (dir: string) => void;
  /** Writes config and content, then returns how to build. */
  prepare: (dir: string, pages: number, context: Context) => Prepared;
}

export interface Context {
  repo: string;
  scratch: string;
}

const write = (file: string, content: string) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const run = (command: string, args: string[], cwd: string) => {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
};

const npmInstall = (dir: string) =>
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], dir);

/** Reads the version npm actually installed, so the results are not just the pin. */
export function installedVersion(dir: string, name: string): string {
  try {
    const file = path.join(dir, 'node_modules', name, 'package.json');
    return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
  } catch {
    return 'unknown';
  }
}

const remove = (...paths: string[]) => {
  for (const p of paths) rmSync(p, { recursive: true, force: true });
};

const MDXNEW: Tool = {
  id: 'mdxnew',
  name: 'MDX.new',
  prepare: (dir, pages, context) => {
    write(path.join(dir, 'docs.config.json'), json({ name: 'Benchmark' }));
    generateSite(path.join(dir, 'docs'), path.join(dir, 'public'), {
      pages,
      frontmatter: true,
      extension: 'mdx',
      admonition: (text) => `<Callout type="tip">${text}</Callout>`,
    });
    return {
      cwd: context.repo,
      build: [
        path.join(context.repo, 'node_modules/.bin/tsx'),
        'apps/cli/src/main.ts',
        'build',
        '--root',
        dir,
      ],
      outputDir: path.join(dir, 'dist/site'),
      version: () => 'this repository',
      clean: () => remove(path.join(dir, 'dist'), path.join(dir, '.docs-cache')),
    };
  },
};

const DOCUSAURUS: Tool = {
  id: 'docusaurus',
  name: 'Docusaurus',
  install: npmInstall,
  prepare: (dir, pages) => {
    write(
      path.join(dir, 'package.json'),
      json({
        name: 'bench-docusaurus',
        private: true,
        dependencies: {
          '@docusaurus/core': PINS.docusaurus,
          '@docusaurus/preset-classic': PINS.docusaurus,
          react: PINS.react,
          'react-dom': PINS.react,
        },
      }),
    );
    write(
      path.join(dir, 'docusaurus.config.js'),
      `module.exports = {
  title: 'Benchmark',
  url: 'https://example.com',
  baseUrl: '/',
  onBrokenLinks: 'ignore',
  onBrokenMarkdownLinks: 'ignore',
  presets: [['classic', { docs: { path: 'docs', routeBasePath: '/', sidebarPath: false }, blog: false, pages: false }]],
};
`,
    );
    generateSite(path.join(dir, 'docs'), path.join(dir, 'static'), {
      pages,
      frontmatter: true,
      extension: 'md',
      admonition: (text) => `:::tip\n${text}\n:::`,
    });
    return {
      cwd: dir,
      build: [path.join(dir, 'node_modules/.bin/docusaurus'), 'build'],
      outputDir: path.join(dir, 'build'),
      version: () => installedVersion(dir, '@docusaurus/core'),
      clean: () =>
        remove(path.join(dir, 'build'), path.join(dir, '.docusaurus'), path.join(dir, 'node_modules/.cache')),
    };
  },
};

const STARLIGHT: Tool = {
  id: 'starlight',
  name: 'Starlight',
  install: npmInstall,
  prepare: (dir, pages) => {
    write(
      path.join(dir, 'package.json'),
      json({
        name: 'bench-starlight',
        private: true,
        dependencies: { astro: PINS.astro, '@astrojs/starlight': PINS.starlight, sharp: '^0.34.0' },
      }),
    );
    write(
      path.join(dir, 'src/content.config.ts'),
      `import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

export const collections = { docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }) };
`,
    );
    write(
      path.join(dir, 'astro.config.mjs'),
      `import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://example.com',
  integrations: [starlight({ title: 'Benchmark' })],
});
`,
    );
    generateSite(path.join(dir, 'src/content/docs'), path.join(dir, 'public'), {
      pages,
      frontmatter: true,
      extension: 'md',
      admonition: (text) => `:::tip\n${text}\n:::`,
    });
    return {
      cwd: dir,
      build: [path.join(dir, 'node_modules/.bin/astro'), 'build'],
      outputDir: path.join(dir, 'dist'),
      version: () => installedVersion(dir, '@astrojs/starlight'),
      clean: () =>
        remove(
          path.join(dir, 'dist'),
          path.join(dir, '.astro'),
          path.join(dir, 'node_modules/.astro'),
          path.join(dir, 'node_modules/.vite'),
        ),
    };
  },
};

const ZENSICAL: Tool = {
  id: 'zensical',
  name: 'Zensical',
  install: (dir) => {
    run('uv', ['venv', path.join(dir, '.venv'), '--python', 'python3'], dir);
    run(
      'uv',
      ['pip', 'install', '--python', path.join(dir, '.venv/bin/python'), `zensical==${PINS.zensical}`],
      dir,
    );
  },
  prepare: (dir, pages) => {
    write(
      path.join(dir, 'mkdocs.yml'),
      `site_name: Benchmark
docs_dir: docs
site_dir: site
`,
    );
    generateSite(path.join(dir, 'docs'), path.join(dir, 'docs'), {
      pages,
      frontmatter: false,
      extension: 'md',
      admonition: (text) => `!!! tip\n    ${text}`,
    });
    return {
      cwd: dir,
      build: [path.join(dir, '.venv/bin/zensical'), 'build'],
      outputDir: path.join(dir, 'site'),
      version: () => PINS.zensical,
      clean: () => remove(path.join(dir, 'site'), path.join(dir, '.cache')),
    };
  },
};

const FUMADOCS: Tool = {
  id: 'fumadocs',
  name: 'Fumadocs',
  install: npmInstall,
  prepare: (dir, pages) => {
    write(
      path.join(dir, 'package.json'),
      json({
        name: 'bench-fumadocs',
        private: true,
        dependencies: {
          next: PINS.next,
          react: PINS.react,
          'react-dom': PINS.react,
          'fumadocs-core': PINS.fumadocsCore,
          'fumadocs-ui': PINS.fumadocsUi,
          'fumadocs-mdx': PINS.fumadocsMdx,
        },
        devDependencies: { '@types/node': '^26.6.11', '@types/react': '^19.2.0', typescript: '^5.9.0' },
      }),
    );
    write(
      path.join(dir, 'next.config.mjs'),
      `import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
export default withMDX({ output: 'export' });
`,
    );
    // fumadocs-mdx 16 expands the macro call at the bundler step; there is no source.config.ts.
    write(
      path.join(dir, 'lib/source.ts'),
      `import { defineDocs } from 'fumadocs-mdx/macro';
import { loader } from 'fumadocs-core/source';

const docs = defineDocs({ dir: 'content/docs' });

export const source = loader({ baseUrl: '/docs', source: docs.toFumadocsSource() });
`,
    );
    write(
      path.join(dir, 'app/layout.tsx'),
      `import type { ReactNode } from 'react';
import { RootProvider } from 'fumadocs-ui/provider/next';
import './global.css';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  );
}
`,
    );
    write(
      path.join(dir, 'app/global.css'),
      `@import 'fumadocs-ui/css/neutral.css';
@import 'fumadocs-ui/css/preset.css';
`,
    );
    write(
      path.join(dir, 'app/docs/layout.tsx'),
      `import type { ReactNode } from 'react';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { source } from '@/lib/source';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout tree={source.pageTree} nav={{ title: 'Benchmark' }}>
      {children}
    </DocsLayout>
  );
}
`,
    );
    write(
      path.join(dir, 'app/docs/[[...slug]]/page.tsx'),
      `import { notFound } from 'next/navigation';
import { DocsBody, DocsPage } from 'fumadocs-ui/page';
import { source } from '@/lib/source';
import { getMDXComponents } from '@/mdx-components';

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  const page = source.getPage(slug);
  if (!page) notFound();
  const data = await page.data.load();
  const MDX = data.body;
  return (
    <DocsPage toc={data.toc}>
      <DocsBody>
        <MDX components={getMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

export function generateStaticParams() {
  return source.generateParams();
}
`,
    );
    write(
      path.join(dir, 'mdx-components.tsx'),
      `import defaultMdxComponents from 'fumadocs-ui/mdx';
import { Callout } from 'fumadocs-ui/components/callout';
import type { MDXComponents } from 'mdx/types';

export function getMDXComponents(components?: MDXComponents) {
  return { ...defaultMdxComponents, Callout, ...components } satisfies MDXComponents;
}
`,
    );
    write(
      path.join(dir, 'tsconfig.json'),
      json({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          jsx: 'preserve',
          strict: true,
          skipLibCheck: true,
          esModuleInterop: true,
          baseUrl: '.',
          paths: { '@/*': ['./*'] },
          plugins: [{ name: 'next' }],
        },
        include: ['**/*.ts', '**/*.tsx', '.next/types/**/*.ts'],
      }),
    );
    generateSite(path.join(dir, 'content/docs'), path.join(dir, 'public'), {
      pages,
      frontmatter: true,
      extension: 'mdx',
      admonition: (text) => `<Callout type="info">${text}</Callout>`,
    });
    // Fumadocs reads a meta file for the sidebar, one per folder.
    for (let n = 0; n < pages; n += 50) {
      write(
        path.join(dir, `content/docs/section-${Math.floor(n / 50)}/meta.json`),
        json({ title: `Section ${Math.floor(n / 50)}` }),
      );
    }
    write(path.join(dir, 'content/docs/meta.json'), json({ pages: ['index', '...'] }));
    return {
      cwd: dir,
      build: [path.join(dir, 'node_modules/.bin/next'), 'build'],
      outputDir: path.join(dir, 'out'),
      version: () => installedVersion(dir, 'fumadocs-core'),
      clean: () => remove(path.join(dir, 'out'), path.join(dir, '.next'), path.join(dir, '.source')),
    };
  },
};

export const TOOLS: Tool[] = [MDXNEW, DOCUSAURUS, STARLIGHT, FUMADOCS, ZENSICAL];

export const findTool = (id: string): Tool => {
  const tool = TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`Unknown tool "${id}". Known: ${TOOLS.map((t) => t.id).join(', ')}`);
  return tool;
};
