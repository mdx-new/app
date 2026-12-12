/**
 * Builds the publishable npm package into `apps/cli/publish/`.
 *
 * The CLI is written as TypeScript that imports eight workspace packages, so
 * the package is one bundled JavaScript file (esbuild) plus the assets it
 * reads at run time. The published `package.json` is written here rather than
 * kept in the workspace: the workspace package stays `@mdxnew/cli` and
 * private, and only this staging folder is ever published.
 *
 * Native modules and packages that are looked up at run time by name cannot
 * be bundled; they stay external and are listed as dependencies instead.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const repo = path.resolve(root, '../..');
const out = path.join(root, 'publish');

const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version as string;

/** Packages that must exist in `node_modules` beside the bundle. */
const RUNTIME = {
  // Native binaries, which cannot be compiled into JavaScript. The MDX
  // compiler is pinned exactly, because its output is part of the build.
  sharp: '^0.35.6',
  'better-sqlite3': '^13.2.0',
  esbuild: '^0.28.2',
  satteri: '0.11.7',
  // Read from disk by name at run time (icons, diagrams, utilities, the worker).
  'lucide-static': '^1.88.0',
  mermaid: '^12.4.1',
  tailwindcss: '^4.3.5',
  tsx: '^4.23.15',
};

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'dist'), { recursive: true });

await build({
  entryPoints: [path.join(root, 'src/main.ts')],
  outfile: path.join(out, 'dist/main.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  // The shebang makes the file runnable as `docs` / `mdxnew`. The `require`
  // binding is for the CommonJS dependencies inside the bundle: esbuild's own
  // dynamic-require shim uses it instead of throwing.
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);',
  },
  external: Object.keys(RUNTIME),
  // Shrunk for install size, but names are kept so a stack trace from a user
  // still points at something recognizable.
  minify: true,
  keepNames: true,
  legalComments: 'none',
  logLevel: 'warning',
});

// The engine bundles the browser scripts itself at build time, from paths
// relative to its own file (`./site.ts` and friends). Beside the bundle they
// have to exist, already self-contained, so the second esbuild pass has
// nothing left to resolve.
for (const name of ['site', 'search', 'theme-init']) {
  const result = await build({
    entryPoints: [path.join(repo, `packages/client/src/${name}.ts`)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
  });
  writeFileSync(path.join(out, 'dist', `${name}.ts`), result.outputFiles[0]!.text);
}

// The theme reads its CSS and fonts from `../assets/` beside the running file.
cpSync(path.join(repo, 'packages/theme/assets'), path.join(out, 'assets'), { recursive: true });
cpSync(path.join(repo, 'LICENSE'), path.join(out, 'LICENSE'));

writeFileSync(
  path.join(out, 'package.json'),
  `${JSON.stringify(
    {
      name: '@koryei/mdxnew',
      version,
      description: 'Build, search and publish documentation from plain Markdown in your Git repository.',
      license: 'Apache-2.0',
      type: 'module',
      engines: { node: '>=24' },
      bin: { docs: './dist/main.js', mdxnew: './dist/main.js' },
      files: ['dist', 'assets', 'LICENSE', 'README.md'],
      repository: { type: 'git', url: 'git+https://github.com/mdx-new/app.git' },
      dependencies: RUNTIME,
    },
    null,
    2,
  )}\n`,
);

writeFileSync(
  path.join(out, 'README.md'),
  `# MDX.new command line

Build, search and publish documentation from plain Markdown files in a Git
repository.

\`\`\`bash
npx @koryei/mdxnew init my-docs
cd my-docs
npx @koryei/mdxnew dev
\`\`\`

The command is also installed as \`mdxnew\`. Run \`docs --help\` for every
command. The source is at https://github.com/mdx-new/app, under Apache-2.0.
`,
);

console.log(`package written to ${path.relative(repo, out)} (version ${version})`);
