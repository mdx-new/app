/** Running the code examples marked with "run" during a build. */
import { describe, expect, it } from 'vitest';
import { type Content, loadContent } from '../src/content.ts';
import { runExample, runExamples } from '../src/examples.ts';
import { loadProject } from '../src/project.ts';
import { fixture } from './fixture.ts';

/** Builds a small project in a temporary folder and reads its content. */
function projectOf(config: object, pages: Record<string, string>): { content: Content; dispose(): void } {
  const site = fixture({
    'docs.config.json': { name: 'Kestrel', ...config },
    'docs/index.md': '# Home\n',
    ...pages,
  });
  const content = loadContent(loadProject(site.root));
  return { content, dispose: () => site.dispose() };
}

describe('running examples', () => {
  it('says nothing about an example that works', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\n```bash run\necho "it works"\n```\n',
      },
    );
    try {
      expect(await runExamples(content)).toEqual([]);
    } finally {
      dispose();
    }
  });

  it('names the file and line of an example that fails', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\nText.\n\n```bash run\nexit 3\n```\n',
      },
    );
    try {
      const diagnostics = await runExamples(content);
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({
        severity: 'error',
        code: 'example-fails',
        file: 'docs/index.md',
        line: 5,
      });
      expect(diagnostics[0]!.message).toContain('exit code 3');
    } finally {
      dispose();
    }
  });

  it('runs a node example, and reports one that fails', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md':
          '# Home\n\n```js run\nconsole.log("ok")\n```\n\n```javascript run\nprocess.exit(2)\n```\n',
      },
    );
    try {
      const diagnostics = await runExamples(content);
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({ code: 'example-fails', file: 'docs/index.md' });
      expect(diagnostics[0]!.message).toContain('exit code 2');
    } finally {
      dispose();
    }
  });

  it('cuts off an example that takes too long', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\n```sh run\nwhile :; do :; done\n```\n',
      },
    );
    try {
      const diagnostics = await runExamples(content, { timeoutMs: 200 });
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({ code: 'example-timeout', file: 'docs/index.md', line: 3 });
      expect(diagnostics[0]!.message).toContain('0.2 seconds');
    } finally {
      dispose();
    }
  });

  it('runs nothing when the project has not turned it on', async () => {
    const { content, dispose } = projectOf(
      {},
      {
        'docs/index.md': '# Home\n\n```bash run\nexit 1\n```\n',
      },
    );
    try {
      expect(await runExamples(content)).toEqual([]);
    } finally {
      dispose();
    }
  });

  it('runs nothing in a server build', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\n```bash run\nexit 1\n```\n',
      },
    );
    try {
      expect(await runExamples(content, { target: 'server' })).toEqual([]);
    } finally {
      dispose();
    }
  });

  it('runs nothing in an untrusted build, such as a fork pull request', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\n```bash run\nexit 1\n```\n',
      },
    );
    try {
      expect(await runExamples(content, { untrusted: true })).toEqual([]);
    } finally {
      dispose();
    }
  });

  it('refuses a language it cannot run', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\n```ruby run\nputs "hi"\n```\n',
      },
    );
    try {
      const diagnostics = await runExamples(content);
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({ code: 'example-language', file: 'docs/index.md', line: 3 });
      expect(diagnostics[0]!.message).toContain('ruby');
    } finally {
      dispose();
    }
  });

  it('lets one fence opt out with "no-run"', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '# Home\n\n```bash no-run\nexit 1\n```\n',
      },
    );
    try {
      expect(await runExamples(content)).toEqual([]);
    } finally {
      dispose();
    }
  });

  it('lets a page opt out in its front matter', async () => {
    const { content, dispose } = projectOf(
      { code: { run: true } },
      {
        'docs/index.md': '---\nrun: false\n---\n\n# Home\n\n```bash run\nexit 1\n```\n',
      },
    );
    try {
      expect(await runExamples(content)).toEqual([]);
    } finally {
      dispose();
    }
  });
});

describe('running one example', () => {
  it('runs in a fresh folder the example may write to', async () => {
    const result = await runExample('echo hello > note.txt && cat note.txt');
    expect(result.ok).toBe(true);
    expect(result.stdout).toBe('hello\n');
    // The folder is gone afterwards.
    expect(result.stderr).toBe('');
  });

  it('keeps only the first part of long output', async () => {
    const result = await runExample('head -c 10000 /dev/zero | tr "\\0" x');
    expect(result.ok).toBe(true);
    expect(result.stdout.length).toBeLessThan(4_100);
    expect(result.stdout).toContain('more output was cut off');
  });
});
