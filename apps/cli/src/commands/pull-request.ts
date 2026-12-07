/**
 * `docs pr`: asks the server to open a pull request for a change an agent proposed.
 *
 * This is the step that turns a proposal into something a team reviews. The command does
 * not touch the repository itself: the server holds the checkout and the GitHub App, so it
 * is the only place that can write a branch. All this does is say which change, and print
 * where the pull request is.
 */
import { bold, dim, UsageError } from '../report.ts';
import { type RemoteOptions, reason, remoteSettings } from './remote.ts';

export interface PullRequestOptions extends RemoteOptions {
  changeId: string;
}

interface Opened {
  number: number;
  url: string;
  branch: string;
  commit: string;
  files: number;
}

export async function pullRequestCommand(options: PullRequestOptions): Promise<number> {
  if (!options.changeId.trim()) {
    throw new UsageError('Which change? Run `docs changes list` to see the ids.');
  }
  const remote = remoteSettings(options, 'Opening a pull request');
  const response = await remote.fetch(
    `${remote.base}/api/v1/projects/${encodeURIComponent(remote.project)}/changes/${encodeURIComponent(options.changeId)}/pull-request`,
    {
      method: 'POST',
      redirect: 'error',
      headers: { authorization: `Bearer ${remote.token}` },
    },
  );
  const text = await response.text();
  if (!response.ok) {
    throw new UsageError(`The server refused (${response.status}): ${reason(text)}`);
  }
  const opened = JSON.parse(text) as Opened;
  console.log(`${bold('Opened')} ${opened.url}`);
  console.log(dim(`  ${opened.files} file(s) on ${opened.branch}, commit ${opened.commit.slice(0, 7)}`));
  return 0;
}
