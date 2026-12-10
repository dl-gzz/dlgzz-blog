import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

/** Empty configuration is not an authorization mechanism, even on loopback. */
export function isBridgeAuthorized(
  headers: IncomingMessage['headers'],
  pathname: string,
  bridgeToken: string,
  learningToken: string
) {
  const accepted =
    pathname === '/api/learning-assistant/run'
      ? [bridgeToken, learningToken].filter(Boolean)
      : [bridgeToken].filter(Boolean);
  const bearer =
    typeof headers.authorization === 'string' &&
    headers.authorization.startsWith('Bearer ')
      ? headers.authorization.slice(7)
      : '';
  const header = headers['x-hermes-bridge-token'];
  const candidate = typeof header === 'string' ? header : '';
  return accepted.some((token) =>
    [bearer, candidate].some((value) => {
      if (!value || value.length > 4096) return false;
      const actual = Buffer.from(value);
      const expected = Buffer.from(token);
      return (
        actual.length === expected.length && timingSafeEqual(actual, expected)
      );
    })
  );
}

export class BridgeRequestError extends Error {
  constructor(public status: number) {
    super('Invalid bridge request');
  }
}

/** Node HTTP body reader with an actual byte limit and a total deadline. */
export function readBridgeJson(
  request: IncomingMessage,
  maxBytes = 256 * 1024,
  timeoutMs = 5000
) {
  if (Number(request.headers['content-length'] || 0) > maxBytes) {
    request.resume();
    return Promise.reject(new BridgeRequestError(413));
  }
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let settled = false;
    const finish = (error?: Error, value?: Record<string, unknown>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.off('data', data);
      request.off('end', end);
      request.off('error', failed);
      request.off('aborted', aborted);
      if (error) {
        request.once('error', () => {});
        request.resume();
        reject(error);
      } else resolve(value!);
    };
    const data = (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.byteLength;
      if (bytes > maxBytes) {
        finish(new BridgeRequestError(413));
        return;
      }
      chunks.push(buffer);
    };
    const end = () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!body || typeof body !== 'object' || Array.isArray(body))
          throw new Error();
        finish(undefined, body);
      } catch {
        finish(new BridgeRequestError(400));
      }
    };
    const failed = () => finish(new BridgeRequestError(400));
    const aborted = () => finish(new BridgeRequestError(400));
    const timer = setTimeout(
      () => finish(new BridgeRequestError(408)),
      timeoutMs
    );
    request.on('data', data);
    request.on('end', end);
    request.on('error', failed);
    request.on('aborted', aborted);
  });
}
