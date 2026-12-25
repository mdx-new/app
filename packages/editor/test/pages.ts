/** Opens, edits and saves every page in some folders of this repository. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { exercise } from '../src/exercise.ts';
import { formatOf, splitHead } from '../src/index.ts';

const root = path.resolve(import.meta.dirname, '../../..');

const pagesIn = (folder: string) =>
  readdirSync(path.join(root, folder), { recursive: folder !== '.', encoding: 'utf8' })
    .filter((file) => /\.mdx?$/i.test(file) && !/(?:^|\/)(?:node_modules|dist|\.docs-cache)\//.test(file))
    .map((file) => path.join(folder, file));

export function survivesEveryPageIn(folders: string[]): void {
  for (const folder of folders) {
    it(`survives every page in ${folder === '.' ? 'the project folder' : folder}`, () => {
      const files = pagesIn(folder);
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const source = readFileSync(path.join(root, file), 'utf8');
        const { head, body } = splitHead(source);
        expect(head + body).toBe(source);
        const report = exercise(body, formatOf(file), file, 3);
        const found = { file, unreadable: report.unreadable, damage: report.damage };
        expect(found).toEqual({ file, unreadable: null, damage: [] });
        // Declining to save is safe, but it must stay rare enough not to be noticed.
        expect(report.refused.length, `${file}: ${report.refused.join('; ')}`).toBeLessThanOrEqual(1);
      }
    }, 120_000);
  }
}
