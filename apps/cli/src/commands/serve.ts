/** `docs serve`: runs the server on this machine. Settings come from the environment. */
import { UsageError } from '../report.ts';

export async function serve(env: Record<string, string | undefined>): Promise<void> {
  // Loaded only here, so building a static site never touches server code.
  const { startServer } = await import('@mdxnew/server');
  const server = await startServer(env).catch((error: Error) => {
    throw error.constructor.name === 'ConfigError' ? new UsageError(error.message) : error;
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void server.stop().then(() => process.exit(0)));
  }
}
