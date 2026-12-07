/**
 * Keeps the promises made to newcomers true: links in the community files lead somewhere,
 * and every server setting is both in the example file and explained in the documentation.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTING_NAMES } from '../apps/server/src/platform/config.ts';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

const communityFiles = [
  ...readdirSync(root).filter((name) => name.endsWith('.md')),
  '.github/pull_request_template.md',
  'deploy/README.md',
];

describe('community files', () => {
  it('only link to files that exist', () => {
    const broken = communityFiles.flatMap((file) =>
      [...read(file).matchAll(/\]\(([^)\s]+)\)/g)]
        .map((match) => match[1]!)
        // Web addresses and links within the same page are not files.
        .filter((target) => !/^(https?:|mailto:|#)/.test(target))
        .filter((target) => !existsSync(path.join(root, path.dirname(file), target.split('#')[0]!)))
        .map((target) => `${file} -> ${target}`),
    );
    expect(broken).toEqual([]);
  });
});

describe('server settings', () => {
  // The S3 keys are read where storage is opened, not with the other settings.
  const settings = [...SETTING_NAMES, 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'];

  it('are all listed in .env.example', () => {
    const example = read('.env.example');
    expect(settings.filter((name) => !new RegExp(`^${name}=`, 'm').test(example))).toEqual([]);
  });

  it('are all explained in the settings page', () => {
    const page = read('apps/docs/docs/configuration.md');
    expect(settings.filter((name) => !page.includes(`\`${name}\``))).toEqual([]);
  });
});
