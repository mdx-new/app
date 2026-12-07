/** `docs dev`: a local preview that rebuilds and reloads as you type. */
import { type FSWatcher, watch } from 'node:fs';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { build, file, type MemoryOutput, memoryOutput, type Redirect } from '@mdxnew/engine';
import { bold, dim, printDiagnostics, red, summary } from '../report.ts';
import { listen, serveSite } from '../static-server.ts';

const RELOAD_PATH = '/_docs/dev-reload';
const IGNORED = /(^|[/\\])(\.docs-cache|\.git|node_modules|dist)([/\\]|$)|\.swp$|~$/;

export interface DevOptions {
  root: string;
  port: number;
  host: string;
  /** Called after every rebuild, for tests. */
  onBuild?: (milliseconds: number) => void;
}

export async function dev(options: DevOptions): Promise<{ port: number; close(): void }> {
  let current: MemoryOutput = memoryOutput();
  let redirects: Redirect[] = [];
  let basePath = '/';
  const listeners = new Set<ServerResponse>();

  const rebuild = async () => {
    const started = performance.now();
    const output = memoryOutput();
    const script = `new EventSource(document.currentScript.dataset.base || '${RELOAD_PATH}').onmessage = () => location.reload();`;
    try {
      const result = await build({
        root: options.root,
        output,
        development: true,
        extraScripts: [file(`${RELOAD_PATH}.js`, script, 'text/javascript')],
      });
      current = output;
      redirects = result.manifest.redirects;
      basePath = result.manifest.basePath;
      const { errors, warnings } = printDiagnostics(result.diagnostics);
      const time = Math.round(performance.now() - started);
      console.log(
        `${dim(new Date().toLocaleTimeString())}  built ${result.stats.rendered} of ${result.stats.pages} pages in ${time} ms  ${errors || warnings ? summary(errors, warnings) : ''}`,
      );
      for (const listener of listeners) listener.write('data: reload\n\n');
      options.onBuild?.(time);
    } catch (error) {
      console.error(red(`The build failed: ${(error as Error).stack}`));
    }
  };

  await rebuild();

  const server = serveSite(
    {
      read: (route) => current.files.get(route),
      redirects: () => redirects,
      basePath: () => basePath,
    },
    (req, res) => {
      if (!req.url?.endsWith(RELOAD_PATH)) return false;
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write(': connected\n\n');
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
      return true;
    },
  );

  // One rebuild at a time; changes that arrive meanwhile cause one more.
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let again = false;
  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      await rebuild();
    } while (again);
    running = false;
  };
  const watcher: FSWatcher = watch(path.resolve(options.root), { recursive: true }, (_event, name) => {
    if (name && IGNORED.test(name)) return;
    clearTimeout(timer);
    timer = setTimeout(() => void run(), 40);
  });

  const port = await listen(server, options.port, options.host);
  console.log(
    `\n${bold('Preview ready')}  http://${options.host === '0.0.0.0' ? 'localhost' : options.host}:${port}${basePath}`,
  );
  console.log(dim('Every audience is visible here. Press Ctrl+C to stop.\n'));

  return {
    port,
    close: () => {
      watcher.close();
      for (const listener of listeners) listener.end();
      server.close();
      server.closeAllConnections();
    },
  };
}
