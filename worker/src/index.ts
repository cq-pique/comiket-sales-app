export interface Env {
  DISCORD_WEBHOOK_URL?: string;
  PROXY_AUTH_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
}

const ALLOWED_METHODS = 'POST, OPTIONS';
const ALLOWED_HEADERS = 'Content-Type, X-Proxy-Auth, Authorization';

/**
 * Constant-time token comparison using SHA-256 digests so neither content
 * nor length leaks through timing differences.
 */
export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);

  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export function extractAuthToken(request: Request): string {
  const customHeader = request.headers.get('X-Proxy-Auth');
  if (customHeader && customHeader.trim().length > 0) {
    return customHeader.trim();
  }

  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }

  return '';
}

export function resolveCorsOrigin(
  requestOrigin: string | null,
  allowedOriginEnv: string | undefined,
): { allowed: boolean; headerOrigin: string | null } {
  const configured = (allowedOriginEnv ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  if (configured.length === 0) {
    return { allowed: false, headerOrigin: null };
  }

  if (configured.includes('*')) {
    return { allowed: true, headerOrigin: '*' };
  }

  // Non-browser clients (e.g. curl) omit the Origin header
  if (!requestOrigin) {
    return { allowed: true, headerOrigin: configured[0] };
  }

  if (configured.includes(requestOrigin)) {
    return { allowed: true, headerOrigin: requestOrigin };
  }

  return { allowed: false, headerOrigin: null };
}

function buildCorsHeaders(headerOrigin: string | null): Headers {
  const headers = new Headers();
  if (headerOrigin) {
    headers.set('Access-Control-Allow-Origin', headerOrigin);
    headers.set('Access-Control-Allow-Methods', ALLOWED_METHODS);
    headers.set('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    headers.set('Access-Control-Max-Age', '86400');
    if (headerOrigin !== '*') {
      headers.set('Vary', 'Origin');
    }
  }
  return headers;
}

function isValidDiscordWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const validHosts = new Set([
      'discord.com',
      'discordapp.com',
      'ptb.discord.com',
      'canary.discord.com',
    ]);
    return (
      validHosts.has(parsed.hostname) &&
      parsed.pathname.startsWith('/api/webhooks/')
    );
  } catch {
    return false;
  }
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsOrigin: string | null,
): Response {
  const headers = buildCorsHeaders(corsOrigin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const requestOrigin = request.headers.get('Origin');
    const cors = resolveCorsOrigin(requestOrigin, env.ALLOWED_ORIGIN);

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      if (!cors.allowed) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(cors.headerOrigin),
      });
    }

    // Reject disallowed browser origins
    if (requestOrigin && !cors.allowed) {
      return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method Not Allowed' }, 405, cors.headerOrigin);
    }

    // Verify required server secrets are configured (never fail open)
    if (!env.PROXY_AUTH_TOKEN || !env.DISCORD_WEBHOOK_URL) {
      return jsonResponse(
        { error: 'Worker secrets (PROXY_AUTH_TOKEN / DISCORD_WEBHOOK_URL) are not configured.' },
        500,
        cors.headerOrigin,
      );
    }

    if (!isValidDiscordWebhookUrl(env.DISCORD_WEBHOOK_URL)) {
      return jsonResponse(
        { error: 'Invalid DISCORD_WEBHOOK_URL configuration.' },
        500,
        cors.headerOrigin,
      );
    }

    // Constant-time shared-secret authentication
    const providedToken = extractAuthToken(request);
    const authenticated = await constantTimeEqual(providedToken, env.PROXY_AUTH_TOKEN);
    if (!authenticated) {
      return jsonResponse({ error: 'Unauthorized' }, 401, cors.headerOrigin);
    }

    // Require multipart/form-data (payload_json + PNG attachment)
    const contentType = request.headers.get('Content-Type') ?? '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      return jsonResponse(
        { error: 'Content-Type must be multipart/form-data' },
        400,
        cors.headerOrigin,
      );
    }

    try {
      const upstreamResponse = await fetch(env.DISCORD_WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
        },
        body: request.body,
      });

      const responseHeaders = buildCorsHeaders(cors.headerOrigin);
      const upstreamContentType = upstreamResponse.headers.get('Content-Type');
      if (upstreamContentType) {
        responseHeaders.set('Content-Type', upstreamContentType);
      }

      // Preserve exact HTTP status from Discord (e.g. 200 / 204 / 429 / 4xx / 5xx)
      if (upstreamResponse.status === 204) {
        return new Response(null, {
          status: 204,
          headers: responseHeaders,
        });
      }

      const upstreamBody = await upstreamResponse.arrayBuffer();
      return new Response(upstreamBody, {
        status: upstreamResponse.status,
        headers: responseHeaders,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Upstream fetch failed';
      return jsonResponse(
        { error: 'Failed to relay request to Discord Webhook', detail },
        502,
        cors.headerOrigin,
      );
    }
  },
};
