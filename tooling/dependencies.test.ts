/**
 * The list of outside packages the product runs on. Every one is code that someone hosting
 * MDX.new has to trust and keep updated, so adding one should be a visible decision: edit
 * this list in the same change, and say why in the pull request (see CONTRIBUTING.md).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

const ALLOWED = [
  // The server
  '@hono/node-server',
  'aws4fetch',
  'better-auth',
  'better-sqlite3',
  'hono',
  'kysely',
  'nodemailer',
  'pg',
  'pino',
  // Turning files into a website
  'acorn',
  'esbuild',
  'lucide-static',
  'mdast-util-gfm',
  'mdast-util-to-markdown',
  'mermaid',
  'satteri',
  'sharp',
  'shiki',
  'tailwindcss',
  'temml',
  'yaml',
  // The dashboard (react is also used to draw a project's own components)
  '@tanstack/react-query',
  '@tanstack/react-router',
  'react',
  'react-dom',
  // The visual editor (Tiptap is the editor; the rest read Markdown and MDX in the browser)
  '@tiptap/core',
  '@tiptap/extension-code',
  '@tiptap/extension-list',
  '@tiptap/extension-table',
  '@tiptap/pm',
  '@tiptap/react',
  '@tiptap/starter-kit',
  'decode-named-character-reference',
  'mdast-util-from-markdown',
  'mdast-util-mdx',
  'micromark-extension-gfm',
  'micromark-extension-mdxjs',
  // Agents
  '@modelcontextprotocol/server',
  're2js',
  // Everywhere
  'tsx',
  'zod',
];

function runtimeDependencies(): string[] {
  const folders = ['apps', 'packages'].flatMap((group) =>
    readdirSync(path.join(root, group)).map((name) => path.join(root, group, name)),
  );
  const names = [root, ...folders]
    .map((folder) => path.join(folder, 'package.json'))
    .filter((file) => existsSync(file))
    .flatMap((file) => Object.keys(JSON.parse(readFileSync(file, 'utf8')).dependencies ?? {}))
    .filter((name) => !name.startsWith('@mdxnew/'));
  return [...new Set(names)].sort();
}

describe('outside packages', () => {
  it('are exactly the ones that were agreed on', () => {
    // Fails both when a package is added and when one is removed but still listed.
    expect(runtimeDependencies()).toEqual([...ALLOWED].sort());
  });
});
