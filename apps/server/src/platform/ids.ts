import { createHash, randomBytes } from 'node:crypto';

let lastTime = 0;
let sequence = 0;

/**
 * UUID version 7: random, but sorts by creation time. "Newest first" lists and "is there
 * a newer build?" rely on that, so ids made in the same millisecond are numbered in order.
 */
export function newId(now = Date.now()): string {
  if (now > lastTime) {
    lastTime = now;
    // Starting low leaves room to count up within the millisecond.
    sequence = randomBytes(2).readUInt16BE() & 0x7ff;
  } else if (++sequence > 0xfff) {
    lastTime++;
    sequence = 0;
  }
  const bytes = randomBytes(16);
  bytes.writeUIntBE(lastTime, 0, 6);
  bytes[6] = 0x70 | (sequence >> 8);
  bytes[7] = sequence & 0xff;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A secret token that is shown once. Only its hash is stored. */
export function newToken(prefix: string): { token: string; hash: string; shown: string } {
  const token = `${prefix}_${randomBytes(24).toString('base64url')}`;
  return { token, hash: sha256(token), shown: token.slice(0, prefix.length + 7) };
}

export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}
