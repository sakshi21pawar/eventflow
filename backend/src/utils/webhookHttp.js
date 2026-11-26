import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { resolvePublicHttpUrl } from './ssrf.js';

const MAX_CAPTURED_RESPONSE_BYTES = 2048;

/** Sends JSON to a DNS-validated, pinned public destination. Redirects are not followed. */
export const postJsonToResolvedPublicUrl = async (target, body, headers, timeoutMs = 10000) => {
  const { url, addresses, hostname } = target;
  const pinnedAddress = addresses[0];
  const transport = url.protocol === 'https:' ? https : http;
  const rawBody = typeof body === 'string' ? body : JSON.stringify(body);

  const pinnedLookup = (_host, options, callback) => {
    const candidate = options?.family
      ? addresses.find(({ family }) => family === options.family)
      : pinnedAddress;
    if (!candidate) return callback(new Error('No public address available for webhook destination.'));
    if (options?.all) return callback(null, [candidate]);
    return callback(null, candidate.address, candidate.family);
  };

  return new Promise((resolve, reject) => {
    const request = transport.request(
      {
        protocol: url.protocol,
        hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: { ...headers, 'Content-Length': Buffer.byteLength(rawBody) },
        lookup: pinnedLookup,
        ...(url.protocol === 'https:' && !isIP(hostname) ? { servername: hostname } : {}),
      },
      (response) => {
        const chunks = [];
        let capturedBytes = 0;
        response.on('data', (chunk) => {
          if (capturedBytes >= MAX_CAPTURED_RESPONSE_BYTES) return;
          const remaining = MAX_CAPTURED_RESPONSE_BYTES - capturedBytes;
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          const captured = buffer.subarray(0, remaining);
          chunks.push(captured);
          capturedBytes += captured.length;
        });
        response.on('error', reject);
        response.on('end', () => {
          const statusCode = response.statusCode || 0;
          resolve({
            status: statusCode,
            ok: statusCode >= 200 && statusCode < 300,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );

    request.setTimeout(timeoutMs, () => request.destroy(new Error(`Webhook request timed out after ${timeoutMs}ms.`)));
    request.on('error', reject);
    request.end(rawBody);
  });
};

export const postJsonToPublicUrl = async (input, body, headers, timeoutMs = 10000) => {
  const target = await resolvePublicHttpUrl(input);
  return postJsonToResolvedPublicUrl(target, body, headers, timeoutMs);
};

export default postJsonToPublicUrl;
