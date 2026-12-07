/**
 * Architecture rules, checked as a test so they cannot quietly erode.
 * See architecture/01-system-overview.md §4 and architecture/03-monorepo.md §2.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.name === 'node_modules' || entry.name === 'dist') return [];
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

function imports(file: string): string[] {
  const code = readFileSync(file, 'utf8');
  const found = code.matchAll(/(?:from\s+|import\s*\(\s*|^import\s+)['"]([^'"]+)['"]/gm);
  return [...found].map((m) => m[1]!);
}

type Violation = string;
function violations(files: string[], forbidden: (spec: string, file: string) => boolean): Violation[] {
  return files.flatMap((file) =>
    imports(file)
      .filter((spec) => forbidden(spec, file))
      .map((spec) => `${path.relative(root, file)} imports ${spec}`),
  );
}

const packageDirs = readdirSync(path.join(root, 'packages'));
const modulesDir = path.join(root, 'apps/server/src/modules');

describe('dependency boundaries', () => {
  it('packages never import an app', () => {
    const files = packageDirs.flatMap((p) => sourceFiles(path.join(root, 'packages', p, 'src')));
    // Whole names only: "@mdxnew/client" is a library, not the "cli" app.
    const app = /^@mdxnew\/(cli|server|studio)(\/|$)/;
    expect(violations(files, (s) => app.test(s) || s.includes('/apps/'))).toEqual([]);
  });

  it('every @mdxnew import is declared in package.json', () => {
    const dirs = [
      ...packageDirs.map((p) => path.join(root, 'packages', p)),
      ...readdirSync(path.join(root, 'apps')).map((a) => path.join(root, 'apps', a)),
    ];
    const missing = dirs.flatMap((dir) => {
      if (!existsSync(path.join(dir, 'package.json'))) return [];
      const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
      const declared = new Set([manifest.name, ...Object.keys(manifest.dependencies ?? {})]);
      return violations(
        sourceFiles(path.join(dir, 'src')),
        (s) => s.startsWith('@mdxnew/') && !declared.has(s.split('/').slice(0, 2).join('/')),
      );
    });
    expect(missing).toEqual([]);
  });

  it('search and access-policy stay portable (no Node-only APIs)', () => {
    const files = ['search', 'access-policy'].flatMap((p) =>
      sourceFiles(path.join(root, 'packages', p, 'src')),
    );
    expect(violations(files, (s) => s.startsWith('node:'))).toEqual([]);
  });

  it('static mode never depends on server code', () => {
    const files = ['apps/cli/src', 'packages/engine/src'].flatMap((d) => sourceFiles(path.join(root, d)));
    // `docs serve` and `docs backup` load the server through a dynamic import in their own
    // command files, so no other command can pull server code in.
    const allowed = /commands\/(serve|backup)\.ts$/;
    expect(violations(files, (s, f) => s === '@mdxnew/server' && !allowed.test(f))).toEqual([]);
  });

  it('server modules import each other only through index.ts', () => {
    const bad = violations(sourceFiles(modulesDir), (spec, file) => {
      if (!spec.startsWith('.')) return false;
      const own = path.relative(modulesDir, file).split(path.sep)[0];
      const target = path.relative(modulesDir, path.resolve(path.dirname(file), spec));
      if (target.startsWith('..')) return false;
      const [targetModule, ...rest] = target.split(path.sep);
      return targetModule !== own && rest.join('/') !== 'index.ts';
    });
    expect(bad).toEqual([]);
  });

  it('agents and the assistant have no route to publishing', () => {
    const files = [
      ...sourceFiles(path.join(root, 'packages/agent-core/src')),
      ...sourceFiles(path.join(modulesDir, 'assistant')),
      ...sourceFiles(path.join(modulesDir, 'agents')),
    ];
    expect(violations(files, (s) => s.includes('publishing'))).toEqual([]);
  });

  it('platform code does not depend on feature modules', () => {
    const files = sourceFiles(path.join(root, 'apps/server/src/platform'));
    expect(violations(files, (s) => s.includes('/modules/'))).toEqual([]);
  });
});
