import 'server-only';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';

/** Conservative public-unicast policy: no LAN, loopback, metadata or tunnels. */
export function isPublicAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 &&
        (b === 168 ||
          (b === 0 && (c === 0 || c === 2)) ||
          (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(address) === 6) {
    const parts = address.toLowerCase().split(':');
    const first = Number.parseInt(parts[0], 16);
    const second = Number.parseInt(parts[1] || '0', 16);
    // Only global-unicast 2000::/3, excluding special/documentation prefixes.
    // IPv4-mapped/NAT64/6to4/Teredo addresses are intentionally not accepted.
    return (
      first >= 0x2000 &&
      first <= 0x3fff &&
      first !== 0x2002 &&
      first !== 0x3fff &&
      !(first === 0x2001 && (second < 0x200 || second === 0xdb8))
    );
  }
  return false;
}

export function requirePublicHttpsUrl(value: string | URL) {
  const url = new URL(value.toString());
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    (url.port && url.port !== '443') ||
    url.toString().length > 8192 ||
    host === 'localhost' ||
    /\.(?:localhost|local|internal)$/.test(host) ||
    (isIP(host) && !isPublicAddress(host))
  ) {
    throw new Error('Outbound URL is not a public HTTPS destination');
  }
  return url;
}

// This lookup runs INSIDE socket creation, not as a separate preflight followed
// by another DNS lookup. A rebinding response cannot replace the approved IP.
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  void lookup(hostname, { all: true, verbatim: true })
    .then((addresses) => {
      if (
        !addresses.length ||
        addresses.some((row) => !isPublicAddress(row.address))
      ) {
        callback(new Error('Outbound DNS destination is not public'), '');
        return;
      }
      const family = Number(options.family || 0);
      const matching = addresses.filter(
        (row) => !family || row.family === family
      );
      if (!matching.length) {
        callback(new Error('No approved outbound address'), '');
        return;
      }
      if (options.all) callback(null, matching);
      else callback(null, matching[0].address, matching[0].family);
    })
    .catch(() => callback(new Error('Outbound DNS lookup failed'), ''));
};

/** One GET, no automatic redirects, normal hostname/certificate validation. */
export async function fetchPublicHttps(
  value: string | URL,
  options: {
    headers?: Record<string, string>;
    signal: AbortSignal;
  }
) {
  const target = requirePublicHttpsUrl(value);
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      target,
      {
        method: 'GET',
        agent: false,
        lookup: publicLookup,
        rejectUnauthorized: true,
        maxHeaderSize: 16 * 1024,
        signal: options.signal,
        headers: options.headers,
      },
      (incoming) => {
        try {
          const headers = new Headers();
          for (const [name, value] of Object.entries(incoming.headers)) {
            if (value !== undefined)
              headers.set(
                name,
                Array.isArray(value) ? value.join(', ') : value
              );
          }
          const status = incoming.statusCode || 502;
          if ([204, 205, 304].includes(status)) {
            incoming.destroy();
            resolve(new Response(null, { status, headers }));
            return;
          }
          resolve(
            new Response(
              Readable.toWeb(incoming) as ReadableStream<Uint8Array>,
              { status, headers }
            )
          );
        } catch (error) {
          incoming.destroy();
          reject(error);
        }
      }
    );
    req.once('error', reject);
    req.end();
  });
}

export function limitPublicBody(body: ReadableStream<Uint8Array>, maxBytes: number) {
  let received = 0;
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > maxBytes) {
        controller.error(new Error('Outbound response is too large'));
        return;
      }
      controller.enqueue(chunk);
    },
  }));
}
