/**
 * The secret scan: what it catches, what it must leave alone, and what it shows.
 *
 * Every value here is made up. The point of the "not matched" cases is as important as the
 * positive ones: a scan that flags the word "token" in a sentence would be turned off by
 * the first person who saw it.
 */
import { describe, expect, it } from 'vitest';
import { scanSecrets } from '../src/index.ts';

const AWS_KEY = 'AKIAIOSFODNN7EXAMPLE';
const GITHUB_TOKEN = 'ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const FINE_GRAINED = 'github_pat_A1b2C3d4E5f6G7h8I9j0K1l2';
const OPENAI_KEY = 'sk-proj-A1b2C3d4E5f6G7h8I9j0K1l2';
const SLACK_TOKEN = 'xoxb-123456789012-AbCdEfGhIjKl';

const kinds = (text: string) => scanSecrets(text).map((finding) => finding.kind);

describe('secrets', () => {
  it('recognises the kinds it is meant to', () => {
    expect(kinds(`-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----`)).toEqual([
      'private key',
    ]);
    expect(kinds(`key = "${AWS_KEY}"`)).toEqual(['aws access key']);
    expect(kinds(GITHUB_TOKEN)).toEqual(['github token']);
    expect(kinds(FINE_GRAINED)).toEqual(['github token']);
    expect(kinds(`OPENAI=${OPENAI_KEY}`)).toEqual(['openai key']);
    expect(kinds(`slack: ${SLACK_TOKEN}`)).toEqual(['slack token']);
  });

  it('recognises assignments and environment lines with a plausible value', () => {
    expect(kinds('password = "hunter2hunter2"')).toEqual(['credential assignment']);
    expect(kinds('token: abc123def456ghi789')).toEqual(['credential assignment']);
    expect(kinds('api_key=Zx9Qw8Er7Ty6')).toEqual(['credential assignment']);
    expect(kinds('DATABASE_PASSWORD=pa55word12345')).toEqual(['env assignment']);
    expect(kinds('export STRIPE_SECRET_KEY=sk_live_9f8e7d6c5b4a')).toEqual(['env assignment']);
  });

  it('does not match prose, short values or placeholders', () => {
    expect(kinds('The token is used to sign each request.')).toEqual([]);
    expect(kinds('A password: you will be asked for it once.')).toEqual([]);
    expect(kinds('token: abc')).toEqual([]);
    expect(kinds('api_key=<your-key>')).toEqual([]);
    expect(kinds(`API_TOKEN=$` + '{API_TOKEN}')).toEqual([]);
    expect(kinds('password=changeme')).toEqual([]);
    expect(kinds('NODE_ENV=production')).toEqual([]);
    expect(kinds('The sk-learning course is short.')).toEqual([]);
  });

  it('reports the line number and never the secret', () => {
    const text = `# Notes\n\nUse this key:\n${AWS_KEY}\n`;
    const [finding] = scanSecrets(text);
    expect(finding).toMatchObject({ kind: 'aws access key', line: 4 });
    expect(finding?.excerpt).toContain('[redacted]');
    expect(finding?.excerpt).not.toContain(AWS_KEY);

    const assignment = scanSecrets('password = "hunter2hunter2"')[0];
    expect(assignment?.excerpt).not.toContain('hunter2hunter2');
  });

  it('finds one thing per line, even when a line holds several', () => {
    expect(scanSecrets(`${AWS_KEY} token: abc123def456ghi789`)).toHaveLength(1);
  });
});
