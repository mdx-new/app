/**
 * `docs deploy`: builds the project and uploads it to your own server. Only files the
 * server does not already have are sent, and nothing goes live until all have arrived.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { build } from '@mdxnew/engine';
import { bold, dim, printDiagnostics, summary, UsageError } from '../report.ts';
import { reason, remoteSettings } from './remote.ts';

export interface DeployOptions {
  root: string;
  outDir: string;
  server?: string;
  project?: string;
  token?: string;
  environment: string;
  untrusted: boolean;
  /** Replaced in tests. */
  fetch?: typeof fetch;
}

export async function deploy(options: DeployOptions): Promise<number> {
  // The token is a password for publishing, so it never travels unencrypted.
  const { base, project, token } = remoteSettings(options, 'Deploying');

  const result = await build({
    root: options.root,
    outDir: options.outDir,
    target: 'server',
    trusted: !options.untrusted,
  });
  const { errors, warnings } = printDiagnostics(result.diagnostics);
  if (errors) {
    console.log(`Not deployed. ${summary(errors, warnings)}`);
    return 1;
  }

  const call = async (method: string, route: string, body?: Buffer | object) => {
    const raw = Buffer.isBuffer(body);
    const response = await (options.fetch ?? fetch)(
      `${base}/api/v1/projects/${encodeURIComponent(project)}${route}`,
      {
        method,
        redirect: 'error',
        headers: {
          authorization: `Bearer ${token}`,
          ...(body ? { 'content-type': raw ? 'application/octet-stream' : 'application/json' } : {}),
        },
        body: raw ? new Uint8Array(body) : body ? JSON.stringify(body) : undefined,
      },
    );
    const text = await response.text();
    if (!response.ok)
      throw new UsageError(`The server refused the upload (${response.status}): ${reason(text)}`);
    return text ? JSON.parse(text) : undefined;
  };

  const upload = (await call('POST', '/ingest', {
    environment: options.environment,
    manifest: result.manifest,
  })) as { uploadId: string; missing: string[] };

  const queue = [...upload.missing];
  const worker = async () => {
    for (let hash = queue.shift(); hash; hash = queue.shift()) {
      const content = readFileSync(path.join(options.outDir, 'bundle', 'blobs', hash));
      await call('PUT', `/ingest/${upload.uploadId}/files/${hash}`, content);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));

  const release = (await call('POST', `/ingest/${upload.uploadId}/commit`)) as {
    url: string;
    releaseId: string;
  };
  console.log(`${bold('Published')} ${result.stats.pages} pages to ${options.environment}`);
  console.log(`  ${release.url}`);
  console.log(dim(`  ${upload.missing.length} new files uploaded, release ${release.releaseId}`));
  return 0;
}
