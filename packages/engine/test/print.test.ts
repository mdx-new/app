/** The print-ready copy of the whole site (/print.html). */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { build } from '../src/index.ts';
import { fixture } from './fixture.ts';

const project = (files: Record<string, string | object>) => fixture(files);

describe('the print copy', () => {
  it('holds every public page in navigation order, without private words or scripts', async () => {
    const site = project({
      'docs.config.json': { name: 'Kestrel', print: true, audiences: ['staff'] },
      'docs/index.md': '# Home\n\nWelcome to the docs.\n',
      'docs/guide/one.mdx':
        '# One\n\nFirst public page.\n\n<Audience only="staff">An internal note.</Audience>\n',
      'docs/guide/two.md': '---\naudience: staff\n---\n# Two\n\nOnly staff may read this.\n',
      'docs/guide/three.md': '# Three\n\nThird public page.\n',
    });
    try {
      const result = await build({ root: site.root });
      expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const html = readFileSync(path.join(site.root, 'dist/site/print.html'), 'utf8');
      const at = (text: string) => html.indexOf(text);

      // Every page everyone may read, in the order the sidebar lists them.
      expect(at('Welcome to the docs.')).toBeGreaterThan(-1);
      expect(at('First public page.')).toBeGreaterThan(at('Welcome to the docs.'));
      expect(at('Third public page.')).toBeGreaterThan(at('First public page.'));
      // Each page opens with its title as a heading.
      expect(html).toContain('<h1>One</h1>');
      expect(html).toContain('<h1>Three</h1>');

      // A private page, and a restricted block on a public one, are left out.
      expect(html).not.toContain('Only staff may read this.');
      expect(html).not.toContain('An internal note.');

      // It is a document to read, not an application.
      expect(html).not.toMatch(/<script/);
    } finally {
      site.dispose();
    }
  });

  it('writes nothing when the switch is off', async () => {
    const site = project({
      'docs.config.json': { name: 'Kestrel' },
      'docs/index.md': '# Home\n',
    });
    try {
      const result = await build({ root: site.root });
      expect(existsSync(path.join(site.root, 'dist/site/print.html'))).toBe(false);
      expect(result.manifest.files.some((f) => f.path === '/print.html')).toBe(false);
    } finally {
      site.dispose();
    }
  });
});
