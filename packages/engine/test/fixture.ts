/** Writes a small throwaway docs project to a temporary folder. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface Fixture {
  root: string;
  write(file: string, content: string | object): void;
  remove(file: string): void;
  dispose(): void;
}

export function fixture(files: Record<string, string | object>): Fixture {
  const root = mkdtempSync(path.join(tmpdir(), 'docs-fixture-'));
  const write = (file: string, content: string | object) => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  };
  for (const [file, content] of Object.entries(files)) write(file, content);
  return {
    root,
    write,
    remove: (file) => rmSync(path.join(root, file), { recursive: true, force: true }),
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
}
