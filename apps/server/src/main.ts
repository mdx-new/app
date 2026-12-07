import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { ConfigError, loadConfig } from './platform/config.ts';
import { createPlatform } from './platform/index.ts';

export async function startServer(env: Record<string, string | undefined> = process.env) {
  const config = loadConfig(env);
  const platform = await createPlatform(config);
  const { app, services } = await createApp(platform);

  const setupToken = await services.identity.prepareSetup();
  if (setupToken) {
    platform.log.warn(
      `First run. Open ${config.adminUrl}/_studio/setup and enter this setup token: ${setupToken}`,
    );
  }

  if (config.singleOrigin) {
    platform.log.warn(
      'DOCS_URL and ADMIN_URL share one address. Use two hostnames so scripts on docs pages cannot act as an admin.',
    );
  }

  const server =
    config.role === 'worker'
      ? null
      : serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) =>
          platform.log.info(
            { port: info.port, docs: config.docsUrl, admin: config.adminUrl },
            'server listening',
          ),
        );
  if (config.role !== 'web') platform.jobs.start();

  const stop = async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    await platform.close();
  };
  return { platform, app, stop };
}

// Started directly (node ... main.ts), not imported by the CLI or a test.
if (import.meta.main) {
  startServer()
    .then(({ stop }) => {
      for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.once(signal, () => void stop().then(() => process.exit(0)));
      }
    })
    .catch((error) => {
      console.error(error instanceof ConfigError ? error.message : error);
      process.exit(1);
    });
}
