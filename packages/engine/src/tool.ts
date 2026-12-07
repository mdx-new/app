/**
 * A fingerprint of the tool's own code. Cached work records what it was made by, so
 * upgrading or changing the tool can never leave old pages behind in a new site.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGES = ['@mdxnew/content-model', '@mdxnew/compiler', '@mdxnew/renderer'];

export const TOOL_FINGERPRINT = fingerprint([
  import.meta.dirname,
  ...PACKAGES.map((name) => path.dirname(fileURLToPath(import.meta.resolve(name)))),
]);

function fingerprint(folders: string[]): string {
  const hash = createHash('sha256');
  for (const folder of folders) {
    const entries = readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort();
    for (const entry of entries) {
      if (/\.(ts|js|mjs)$/.test(entry)) hash.update(entry).update(readFileSync(path.join(folder, entry)));
    }
  }
  return hash.digest('hex').slice(0, 16);
}
