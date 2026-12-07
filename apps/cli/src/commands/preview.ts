/** `docs preview`: serves the built static site exactly as a host would. */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { bold, UsageError } from '../report.ts';
import { listen, serveSite } from '../static-server.ts';

export async function preview(options: { outDir: string; port: number; host: string }) {
  const site = path.join(options.outDir, 'site');
  const manifestFile = path.join(options.outDir, 'bundle', 'manifest.json');
  if (!existsSync(manifestFile)) throw new UsageError('Nothing to preview yet. Run `docs build` first.');
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  const root = realpathSync(site);

  const server = serveSite({
    read: (route) => {
      const target = path.join(root, route);
      const inside = !path.relative(root, target).startsWith('..');
      return inside && existsSync(target) && statSync(target).isFile() ? readFileSync(target) : undefined;
    },
    redirects: () => manifest.redirects,
    basePath: () => manifest.basePath,
  });
  const port = await listen(server, options.port, options.host);
  console.log(`${bold('Serving the built site')}  http://localhost:${port}${manifest.basePath}`);
  return { port, close: () => server.close() };
}
