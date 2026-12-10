/**
 * Outbound URL validation for operator- and admin-supplied endpoints (such as custom AI
 * model servers). Blocks SSRF targets like cloud metadata services, link-local addresses,
 * embedded credentials, and non-HTTP schemes.
 */
import { isIP } from 'node:net';
import { invalid } from './errors.ts';

const METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata.azure.com',
  'instance-data',
]);

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums as [number, number, number, number];
}

function isLinkLocalOrUnspecifiedIpv4([a, b, c, d]: [number, number, number, number]): boolean {
  if (a === 0 && b === 0 && c === 0 && d === 0) return true;
  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (AWS/GCP/Azure IMDS & link-local)
  return false;
}

function isPrivateOrLoopbackIpv4([a, b]: [number, number, number, number]): boolean {
  if (a === 127) return true; // loopback
  if (a === 10) return true; // RFC1918
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale
  return false;
}

function extractMappedIpv4(host: string): [number, number, number, number] | null {
  const lower = host.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const tail = lower.slice(7);
    const dotted = parseIpv4(tail);
    if (dotted) return dotted;
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hex) {
      const hi = Number.parseInt(hex[1]!, 16);
      const lo = Number.parseInt(hex[2]!, 16);
      return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
    }
  }
  return null;
}

/**
 * Validates an outbound HTTP(S) URL.
 *
 * Cloud metadata and link-local addresses are always refused. Private networks and
 * loopback addresses are refused unless `allowPrivate` is true (used only when an
 * operator explicitly allows local endpoints, such as a local Ollama server).
 */
export function validateOutboundUrl(raw: string, options: { allowPrivate: boolean; field?: string }): string {
  const field = options.field ?? 'baseUrl';
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw invalid('Enter a valid http:// or https:// URL.', { field });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw invalid('Only http:// and https:// URLs are allowed.', { field });
  }
  if (parsed.username || parsed.password) {
    throw invalid('Do not put a username or password inside the URL.', { field });
  }

  const host = parsed.hostname
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
    .replace(/\.$/, '');
  if (!host) throw invalid('Enter a URL with a valid host name.', { field });

  if (METADATA_HOSTS.has(host)) {
    throw invalid('Cloud metadata addresses are not allowed.', { field });
  }

  const ipKind = isIP(host);
  if (ipKind === 4) {
    const octets = parseIpv4(host)!;
    if (isLinkLocalOrUnspecifiedIpv4(octets)) {
      throw invalid('Link-local and unspecified IP addresses are not allowed.', { field });
    }
    if (!options.allowPrivate && isPrivateOrLoopbackIpv4(octets)) {
      throw invalid('Private and local network addresses are not allowed for this provider.', { field });
    }
    return parsed.toString().replace(/\/+$/, '');
  }

  if (ipKind === 6) {
    if (host === '::' || host === '0:0:0:0:0:0:0:0' || /^fe[89ab][0-9a-f]:/.test(host)) {
      throw invalid('Link-local and unspecified IPv6 addresses are not allowed.', { field });
    }
    const mapped = extractMappedIpv4(host);
    if (mapped) {
      if (isLinkLocalOrUnspecifiedIpv4(mapped)) {
        throw invalid('Link-local and unspecified IP addresses are not allowed.', { field });
      }
      if (!options.allowPrivate && isPrivateOrLoopbackIpv4(mapped)) {
        throw invalid('Private and local network addresses are not allowed for this provider.', { field });
      }
    }
    if (!options.allowPrivate && (host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host))) {
      throw invalid('Private and local IPv6 addresses are not allowed for this provider.', { field });
    }
    return parsed.toString().replace(/\/+$/, '');
  }

  if (
    !options.allowPrivate &&
    (host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal'))
  ) {
    throw invalid('Local hostnames are not allowed for this provider.', { field });
  }

  return parsed.toString().replace(/\/+$/, '');
}
