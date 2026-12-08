/**
 * Keeps the bill of materials honest: it must name every outside package the product runs
 * on, and it must be byte-for-byte the same on every run so that a change is visible in a diff.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSbom, sbomText } from './sbom.ts';

const root = path.resolve(import.meta.dirname, '..');

describe('SBOM', () => {
  it('is the same bytes on every run', () => {
    expect(sbomText()).toBe(sbomText());
  });

  it('lists every outside package the dependency test names', () => {
    // The list lives in dependencies.test.ts. Importing that file would register its tests
    // a second time, so the list is read out of its source instead.
    const source = readFileSync(path.join(root, 'tooling/dependencies.test.ts'), 'utf8');
    const block = /const ALLOWED = \[([\s\S]*?)\];/.exec(source)?.[1] ?? '';
    const entries = block
      .split('\n')
      .map((line) => line.replace(/\/\/.*$/, ''))
      .join('\n');
    const allowed = [...entries.matchAll(/'([^']+)'/g)].map((match) => match[1]!);
    expect(allowed.length).toBeGreaterThan(20);

    const names = new Set(buildSbom().components.map((component) => component.name));
    expect(allowed.filter((name) => !names.has(name))).toEqual([]);
  });

  it('describes the project as the root component', () => {
    const bom = buildSbom();
    expect(bom.metadata.component.name).toBe('mdxnew');
    expect(bom.specVersion).toBe('1.5');
  });
});
