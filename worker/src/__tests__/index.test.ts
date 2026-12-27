import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { constantTimeEqual, type Env } from '../index';

const baseEnv: Env = {
  ALLOWED_ORIGIN: 'https://example.pages.dev,http://localhost:5173',
  PROXY_AUTH_TOKEN: 'test-secret-token-xyz',
  DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123456789/abcdefg',
};

describe('Cloudflare Workers Discord notification proxy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('performs constant-time token equality properly', async () => {
    expect(await constantTimeEqual('abc', 'abc')).toBe(true);
    expect(await constantTimeEqual('abc', 'abd')).toBe(false);
    expect(await constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(await constantTimeEqual('', '')).toBe(false);
  });

  it('handles OPTIONS preflight for allowed origin and blocks disallowed origin', async () => {
    const allowedReq = new Request('https://proxy.workers.dev/', {
      method: 'OPTIONS',
      headers: { Origin: 'https://example.pages.dev' },
    });
    const allowedRes = await worker.fetch(allowedReq, baseEnv);
    expect(allowedRes.status).toBe(204);
    expect(allowedRes.headers.get('Access-Control-Allow-Origin')).toBe('https://example.pages.dev');
    expect(allowedRes.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(allowedRes.headers.get('Access-Control-Allow-Headers')).toContain('X-Proxy-Auth');

    const deniedReq = new Request('https://proxy.workers.dev/', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    const deniedRes = await worker.fetch(deniedReq, baseEnv);
    expect(deniedRes.status).toBe(403);
  });

  it('returns 401 Unauthorized when auth header is missing or mismatched', async () => {
    const formData = new FormData();
    formData.append('payload_json', JSON.stringify({ content: 'hello' }));

    const noAuthReq = new Request('https://proxy.workers.dev/', {
      method: 'POST',
      headers: { Origin: 'https://example.pages.dev' },
      body: formData,
    });
    const noAuthRes = await worker.fetch(noAuthReq, baseEnv);
    expect(noAuthRes.status).toBe(401);
    expect(noAuthRes.headers.get('Access-Control-Allow-Origin')).toBe('https://example.pages.dev');

    const badAuthReq = new Request('https://proxy.workers.dev/', {
      method: 'POST',
      headers: {
        Origin: 'https://example.pages.dev',
        'X-Proxy-Auth': 'wrong-token',
      },
      body: formData,
    });
    const badAuthRes = await worker.fetch(badAuthReq, baseEnv);
    expect(badAuthRes.status).toBe(401);
  });

  it('forwards multipart/form-data to DISCORD_WEBHOOK_URL and returns upstream status', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ id: 'msg-1' }), { status: 200 }));

    const formData = new FormData();
    formData.append('payload_json', JSON.stringify({ content: 'test' }));
    formData.append('files[0]', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'sales-pace.png');

    const req = new Request('https://proxy.workers.dev/', {
      method: 'POST',
      headers: {
        Origin: 'https://example.pages.dev',
        'X-Proxy-Auth': 'test-secret-token-xyz',
      },
      body: formData,
    });

    const res = await worker.fetch(req, baseEnv);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://example.pages.dev');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe(baseEnv.DISCORD_WEBHOOK_URL);
  });

  it('also accepts Authorization: Bearer token and preserves upstream error status for retry logic', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Rate limited' }), { status: 429 }),
    );

    const formData = new FormData();
    formData.append('payload_json', JSON.stringify({ content: 'test' }));

    const req = new Request('https://proxy.workers.dev/', {
      method: 'POST',
      headers: {
        Origin: 'http://localhost:5173',
        Authorization: 'Bearer test-secret-token-xyz',
      },
      body: formData,
    });

    const res = await worker.fetch(req, baseEnv);
    expect(res.status).toBe(429);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
  });
});
