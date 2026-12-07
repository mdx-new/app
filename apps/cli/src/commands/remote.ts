/**
 * Talking to a server from the command line.
 *
 * Two commands need this: `docs deploy`, which uploads a build, and `docs pr`, which asks
 * the server to open a pull request for a change an agent proposed. Both need the same
 * three settings and the same refusals, so they are written once here.
 *
 * The token is a password, so it never travels unencrypted: an http address is accepted
 * only for a server on this computer.
 */
import { UsageError } from '../report.ts';

export interface RemoteOptions {
  server?: string;
  project?: string;
  token?: string;
  /** Replaced in tests. */
  fetch?: typeof fetch;
}

export interface Remote {
  base: string;
  project: string;
  token: string;
  fetch: typeof fetch;
}

/** Checks the address, and refuses anything that would send a token in the clear. */
export function checkServer(address: string): string {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new UsageError(`"${address}" is not a web address.`);
  }
  const local =
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.localhost');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new UsageError('Use an https:// address for the server.');
  }
  return url.origin;
}

/** The sentence a server sent with a refusal, or the start of the body. */
export function reason(body: string): string {
  try {
    return (JSON.parse(body) as { detail?: string }).detail ?? body.slice(0, 200);
  } catch {
    return body.slice(0, 200);
  }
}

/** The three settings every server command needs, or a message saying what is missing. */
export function remoteSettings(options: RemoteOptions, what: string): Remote {
  const { server, project, token } = options;
  if (!server || !project || !token) {
    throw new UsageError(
      `${what} needs a server, a project and a token:\n` +
        '  DOCS_SERVER_URL=https://docs-admin.example.com DOCS_PROJECT=<project id> DOCS_TOKEN=<token> docs pr <change id>\n' +
        'Create the token in the dashboard under your project’s settings.',
    );
  }
  return { base: checkServer(server), project, token, fetch: options.fetch ?? fetch };
}
