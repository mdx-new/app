/**
 * Stored files are named by the fingerprint (SHA-256) of their contents. The same file is
 * only ever stored once, and a release is just a list of fingerprints.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AwsClient } from 'aws4fetch';
import { sha256 } from './ids.ts';

export interface BlobStore {
  has(hash: string): Promise<boolean>;
  get(hash: string): Promise<Buffer | null>;
  /** Stores the content and returns its fingerprint. */
  put(content: Buffer | string): Promise<string>;
  delete(hash: string): Promise<void>;
  /** Used by the readiness check. */
  ping(): Promise<void>;
}

const HASH = /^[0-9a-f]{64}$/;
function assertHash(hash: string): void {
  // Fingerprints become file paths, so anything else is refused outright.
  if (!HASH.test(hash)) throw new Error('Not a file fingerprint');
}

export function fileStore(root: string): BlobStore {
  const location = (hash: string) => {
    assertHash(hash);
    return path.join(root, hash.slice(0, 2), hash);
  };
  const exists = (file: string) =>
    stat(file).then(
      () => true,
      () => false,
    );

  return {
    has: (hash) => exists(location(hash)),
    get: (hash) => readFile(location(hash)).catch(() => null),
    async put(content) {
      const hash = sha256(content);
      const target = location(hash);
      if (await exists(target)) return hash;
      await mkdir(path.dirname(target), { recursive: true });
      // Write beside the target, then rename: readers never see a half-written file.
      const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`;
      await writeFile(temporary, content);
      await rename(temporary, target);
      return hash;
    },
    delete: (hash) => rm(location(hash), { force: true }),
    async ping() {
      await mkdir(root, { recursive: true });
    },
  };
}

/**
 * Any S3-compatible service. Address form:
 * s3://bucket/prefix?endpoint=https://host&region=auto
 * Keys come from AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.
 */
export function s3Store(
  storageUrl: string,
  credentials: { accessKeyId: string; secretAccessKey: string },
  fetcher: (request: Request) => Promise<Response> = fetch,
): BlobStore {
  const parsed = new URL(storageUrl);
  const bucket = parsed.hostname;
  const prefix = parsed.pathname.replace(/^\/|\/$/g, '');
  const region = parsed.searchParams.get('region') ?? 'us-east-1';
  const endpoint = (parsed.searchParams.get('endpoint') ?? `https://s3.${region}.amazonaws.com`).replace(
    /\/$/,
    '',
  );
  const client = new AwsClient({ ...credentials, region, service: 's3' });

  const objectUrl = (hash: string) => {
    assertHash(hash);
    return `${endpoint}/${bucket}/${prefix ? `${prefix}/` : ''}${hash}`;
  };
  const send = async (url: string, init?: RequestInit) => fetcher(await client.sign(url, init));
  const fail = (action: string, status: number) =>
    new Error(`Storage ${action} failed with status ${status}`);

  const has = async (hash: string) => {
    const response = await send(objectUrl(hash), { method: 'HEAD' });
    if (response.status === 404) return false;
    if (!response.ok) throw fail('lookup', response.status);
    return true;
  };

  return {
    has,
    async get(hash) {
      const response = await send(objectUrl(hash));
      if (response.status === 404) return null;
      if (!response.ok) throw fail('read', response.status);
      return Buffer.from(await response.arrayBuffer());
    },
    async put(content) {
      const hash = sha256(content);
      if (await has(hash)) return hash;
      const response = await send(objectUrl(hash), {
        method: 'PUT',
        body: new Uint8Array(Buffer.from(content)),
      });
      if (!response.ok) throw fail('write', response.status);
      return hash;
    },
    async delete(hash) {
      const response = await send(objectUrl(hash), { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw fail('delete', response.status);
    },
    async ping() {
      await has('0'.repeat(64));
    },
  };
}

export function openStorage(
  config: { storageUrl: string | null; dataDir: string },
  env: Record<string, string | undefined> = process.env,
): BlobStore {
  if (!config.storageUrl) return fileStore(path.join(config.dataDir, 'blobs'));
  if (!config.storageUrl.startsWith('s3://')) throw new Error('STORAGE_URL must start with s3://');
  const accessKeyId = env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = env.AWS_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('S3 storage needs AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.');
  }
  return s3Store(config.storageUrl, { accessKeyId, secretAccessKey });
}
