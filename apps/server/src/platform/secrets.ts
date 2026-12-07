/**
 * Encryption for the few things we must be able to read back, such as model keys and
 * repository tokens. The key comes from APP_SECRET, which is kept outside the database,
 * so a copy of the database alone reveals nothing.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

function deriveKey(appSecret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync('sha256', appSecret, 'mdxnew', purpose, 32));
}

export function createSecretBox(appSecret: string) {
  const encryptionKey = deriveKey(appSecret, 'secrets-v1');
  const signingKey = deriveKey(appSecret, 'signing-v1');

  return {
    encrypt(plain: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
      const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return ['v1', iv, cipher.getAuthTag(), body]
        .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
        .join('.');
    },

    decrypt(sealed: string): string {
      const [version, iv, tag, body] = sealed.split('.');
      if (version !== 'v1' || !iv || !tag || body === undefined) throw new Error('Unknown secret format');
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString(
        'utf8',
      );
    },

    /** A tamper-proof value for cookies: "payload.signature". */
    sign(payload: string): string {
      const mac = createHmac('sha256', signingKey).update(payload).digest('base64url');
      return `${Buffer.from(payload).toString('base64url')}.${mac}`;
    },

    verify(signed: string): string | null {
      const [encoded, mac] = signed.split('.');
      if (!encoded || !mac) return null;
      const payload = Buffer.from(encoded, 'base64url').toString('utf8');
      const expected = createHmac('sha256', signingKey).update(payload).digest('base64url');
      return safeEqual(mac, expected) ? payload : null;
    },
  };
}
export type SecretBox = ReturnType<typeof createSecretBox>;

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Slow, salted hash for the shared site password. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32);
  return `scrypt.${salt.toString('base64url')}.${hash.toString('base64url')}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split('.');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64url'), 32);
  return safeEqual(actual.toString('base64url'), hash);
}
