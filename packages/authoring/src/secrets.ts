/**
 * Looking for secrets in text an agent wants to add to the documentation.
 *
 * An agent can paste anything it has read: a key from a configuration file, a token from
 * a terminal session, a private key that happened to sit beside the page it was editing.
 * Once such text is committed it is very hard to take back, so every proposal is scanned
 * before a person sees it.
 *
 * The scan only warns. A person still decides, because an agent may have a real reason to
 * write an example key, and a wrong refusal loses work while a warning costs a glance.
 *
 * A finding never contains the secret itself. It names the kind, the line, and the line
 * with the secret replaced, so a reviewer can judge it without the value being copied into
 * a database, a log or a pull request.
 */

export interface SecretFinding {
  /** What was recognised, such as `private key` or `github token`. */
  kind: string;
  /** The line it is on, counting from 1. */
  line: number;
  /** The line with the secret replaced by `[redacted]`. Never the secret itself. */
  excerpt: string;
}

interface Rule {
  kind: string;
  pattern: RegExp;
  /** The capture group holding the secret. The whole match when absent. */
  group?: number;
  /** A further test on the value, to keep placeholders and ordinary prose out. */
  accept?: (secret: string, match: RegExpExecArray) => boolean;
}

/**
 * Values that look like a secret but are not one.
 *
 * Documentation is full of them: `<your-key>`, `${API_TOKEN}`, `changeme`, `example`.
 * Flagging those would train a reviewer to ignore the warning, which is worse than
 * missing a rare key that is written in an unusual way.
 */
const PLACEHOLDER =
  /^(?:<.*>|\$\{.*\}|\$[A-Z0-9_]+|change[-_]?me|placeholder|example|sample|dummy|redacted|todo|none|null|true|false|your[-_ ]?(?:key|token|secret|password)|x{3,}|\*{3,}|\.{3,})$/i;

/**
 * Whether a value is long and varied enough to be a real secret.
 *
 * Length alone is not enough: `documentation` is long. A real key almost always mixes in
 * something a plain word does not have, such as a digit, a capital or a symbol. A long
 * lowercase word is treated as prose.
 */
function plausible(value: string): boolean {
  const secret = value.replace(/^(['"])(.*)\1$/, '$2').trim();
  if (secret.length < 12) return false;
  if (PLACEHOLDER.test(secret)) return false;
  // One character repeated is a placeholder such as `xxxxxxxxxxxx`.
  if (/^(.)\1+$/.test(secret)) return false;
  if (!/[0-9A-Z]/.test(secret) && !/[^A-Za-z0-9]/.test(secret)) return false;
  return true;
}

/** An assignment or environment line whose name suggests it holds a credential. */
const SECRET_NAME = /(?:^|_)(?:KEY|SECRET|TOKEN|PASS|PASSWORD|PWD|CREDENTIAL|PRIVATE)(?:_|$)/;

const RULES: Rule[] = [
  // The header of a key block. The key material below it is base64 and matches nothing else.
  {
    kind: 'private key',
    pattern: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/,
  },
  { kind: 'aws access key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { kind: 'github token', pattern: /\bgh[pousr]_[A-Za-z0-9]{36}\b/ },
  { kind: 'github token', pattern: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { kind: 'anthropic key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { kind: 'openai key', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { kind: 'google api key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { kind: 'stripe key', pattern: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/ },
  { kind: 'slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  { kind: 'jwt token', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  {
    // NAME=value, where NAME is upper case and names a credential, as in a .env file.
    kind: 'env assignment',
    pattern: /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.+?)\s*$/,
    group: 2,
    accept: (secret, match) => SECRET_NAME.test(match[1] ?? '') && plausible(secret),
  },
  {
    // password = "...", token: ..., api_key=... and the like, in any case.
    kind: 'credential assignment',
    pattern:
      /\b(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?token)\s*[:=]\s*(['"]?)([^\s'"]+)\1/i,
    group: 2,
    accept: (secret) => plausible(secret),
  },
];

/** How much of the line around the redaction is kept. */
const EXCERPT_LIMIT = 120;

function excerptOf(line: string, start: number, end: number): string {
  const redacted = `${line.slice(0, start)}[redacted]${line.slice(end)}`.trim();
  return redacted.length > EXCERPT_LIMIT ? `${redacted.slice(0, EXCERPT_LIMIT - 3)}...` : redacted;
}

/**
 * Every place in `text` that looks like a secret.
 *
 * One finding per line is enough to warn a reviewer, and it keeps a line with both a
 * token and a password from being listed twice. Patterns are tried from the most specific
 * to the most general, so a recognisable key is named as such rather than as an assignment.
 */
export function scanSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    for (const rule of RULES) {
      const match = rule.pattern.exec(line);
      if (!match) continue;
      const secret = match[rule.group ?? 0];
      if (secret === undefined || secret === '') continue;
      if (rule.accept && !rule.accept(secret, match)) continue;
      const start = match.index + match[0].indexOf(secret);
      findings.push({
        kind: rule.kind,
        line: index + 1,
        excerpt: excerptOf(line, start, start + secret.length),
      });
      break;
    }
  }
  return findings;
}
