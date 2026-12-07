/**
 * Every setting the server reads, in one place. Settings come from environment variables
 * (see architecture/09-self-hosting.md §5). Anything wrong stops the server at start with
 * a sentence saying what to change, instead of failing later.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const url = z.url({ protocol: /^https?$/ }).transform((v) => v.replace(/\/+$/, ''));

const oidcProvider = z.object({
  /** Short id used in the callback address, for example "google" or "okta". */
  id: z.string().regex(/^[a-z0-9-]+$/),
  label: z.string().min(1),
  discoveryUrl: z.url(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  scopes: z.array(z.string()).default(['openid', 'email', 'profile']),
});
export type OidcProvider = z.infer<typeof oidcProvider>;

const envSchema = z.object({
  APP_SECRET: z.string().optional(),
  APP_SECRET_FILE: z.string().optional(),
  DOCS_URL: url.default('http://localhost:3000'),
  ADMIN_URL: url.optional(),
  DATA_DIR: z.string().default('data'),
  DATABASE_URL: z.string().optional(),
  STORAGE_URL: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  MAIL_TO_LOG: bool,
  OIDC_PROVIDERS_FILE: z.string().optional(),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),
  ROLE: z.enum(['all', 'web', 'worker']).default('all'),
  TRUSTED_PROXIES: z.coerce.number().int().min(0).max(10).default(0),
  ALLOW_LOCAL_REPOS: bool,
  STUDIO_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  GITHUB_API_URL: url.default('https://api.github.com'),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY_FILE: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),
});

export interface Config {
  appSecret: string;
  docsUrl: string;
  adminUrl: string;
  /** True when readers and admins share one address (allowed, but less safe). */
  singleOrigin: boolean;
  dataDir: string;
  databaseUrl: string | null;
  storageUrl: string | null;
  smtpUrl: string | null;
  mailFrom: string;
  mailToLog: boolean;
  oidcProviders: OidcProvider[];
  port: number;
  host: string;
  role: 'all' | 'web' | 'worker';
  trustedProxies: number;
  /** Permit connecting repositories that are folders on this computer. */
  allowLocalRepos: boolean;
  /** Where the built dashboard files are. */
  studioDir: string;
  logLevel: 'silent' | 'error' | 'warn' | 'info' | 'debug';
  github: { apiUrl: string; appId: string; privateKey: string; webhookSecret: string } | null;
}

export class ConfigError extends Error {}

function readFileSetting(name: string, file: string): string {
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    throw new ConfigError(`${name} points to "${file}", which cannot be read.`);
  }
}

function parseJson(name: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ConfigError(`${name} is not valid JSON.`);
  }
}

/** The names of every setting, so the example file and the reference page can be checked against them. */
export const SETTING_NAMES = Object.keys(envSchema.shape);

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // An empty value means "not set". Docker Compose and `.env` files write `NAME=` for
  // settings a person has left blank, and that must behave like leaving the line out.
  const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = envSchema.safeParse(given);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    throw new ConfigError(`Setting ${first.path.join('.')} is not valid: ${first.message}`);
  }
  const e = parsed.data;

  const appSecret = e.APP_SECRET_FILE ? readFileSetting('APP_SECRET_FILE', e.APP_SECRET_FILE) : e.APP_SECRET;
  if (!appSecret || appSecret.length < 32) {
    throw new ConfigError(
      'APP_SECRET must be set to at least 32 characters. Create one with: openssl rand -base64 32',
    );
  }

  let oidcProviders: OidcProvider[] = [];
  if (e.OIDC_PROVIDERS_FILE) {
    const raw = readFileSetting('OIDC_PROVIDERS_FILE', e.OIDC_PROVIDERS_FILE);
    const result = z.array(oidcProvider).safeParse(parseJson('OIDC_PROVIDERS_FILE', raw));
    if (!result.success) {
      const issue = result.error.issues[0]!;
      throw new ConfigError(`OIDC_PROVIDERS_FILE: ${issue.path.join('.')} ${issue.message}`);
    }
    oidcProviders = result.data;
  }

  const githubParts = [e.GITHUB_APP_ID, e.GITHUB_APP_PRIVATE_KEY_FILE, e.GITHUB_WEBHOOK_SECRET];
  if (githubParts.some(Boolean) && !githubParts.every(Boolean)) {
    throw new ConfigError(
      'The GitHub App needs all of GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY_FILE and GITHUB_WEBHOOK_SECRET.',
    );
  }

  const adminUrl = e.ADMIN_URL ?? e.DOCS_URL;
  return {
    appSecret,
    docsUrl: e.DOCS_URL,
    adminUrl,
    singleOrigin: new URL(adminUrl).host === new URL(e.DOCS_URL).host,
    dataDir: path.resolve(e.DATA_DIR),
    databaseUrl: e.DATABASE_URL || null,
    storageUrl: e.STORAGE_URL || null,
    smtpUrl: e.SMTP_URL || null,
    mailFrom: e.MAIL_FROM ?? `docs@${new URL(e.DOCS_URL).hostname}`,
    mailToLog: e.MAIL_TO_LOG,
    oidcProviders,
    port: e.PORT,
    host: e.HOST,
    role: e.ROLE,
    trustedProxies: e.TRUSTED_PROXIES,
    allowLocalRepos: e.ALLOW_LOCAL_REPOS,
    studioDir: path.resolve(e.STUDIO_DIR ?? path.join(import.meta.dirname, '../../../studio/dist')),
    logLevel: e.LOG_LEVEL,
    github: e.GITHUB_APP_ID
      ? {
          apiUrl: e.GITHUB_API_URL,
          appId: e.GITHUB_APP_ID,
          privateKey: readFileSetting('GITHUB_APP_PRIVATE_KEY_FILE', e.GITHUB_APP_PRIVATE_KEY_FILE!),
          webhookSecret: e.GITHUB_WEBHOOK_SECRET!,
        }
      : null,
  };
}
