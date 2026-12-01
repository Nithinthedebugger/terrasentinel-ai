import http from 'http';
import { afterAll, describe, expect, it } from 'vitest';
import { createServerApp, validateServerEnvironment, type ServerAppOptions } from '../../serverApp';

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString('base64');

const FAKE_BYTES_BASE64 = Buffer.from('not-a-real-png-binary-header').toString('base64');

async function withServer(
  options: ServerAppOptions,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = createServerApp(options);
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('Express Server Security & Vision Proxy Integration', () => {
  afterAll(() => {
    // Ensure clean server teardown
  });

  it('serves /api/health with security headers (and without X-Frame-Options)', async () => {
    const envCheck = validateServerEnvironment();
    expect(typeof envCheck.geminiConfigured).toBe('boolean');

    await withServer({ getApiKey: () => 'test-key' }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health`);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('permissions-policy')).toContain('camera=()');
      expect(res.headers.get('x-frame-options')).toBeNull();
      const body = (await res.json()) as { geminiConfigured: boolean; status: string };
      expect(body.status).toBe('ok');
      expect(body.geminiConfigured).toBe(true);
    });
  });

  it('enforces consent (403), missing API key (503), prototype pollution (400), magic bytes (400), and dimensions (400)', async () => {
    await withServer({ getApiKey: () => undefined }, async (baseUrl) => {
      const noConsent = await fetch(`${baseUrl}/api/analyze/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userConsent: false }),
      });
      expect(noConsent.status).toBe(403);

      const noKey = await fetch(`${baseUrl}/api/analyze/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userConsent: true }),
      });
      expect(noKey.status).toBe(503);
    });

    await withServer({ getApiKey: () => 'test-key' }, async (baseUrl) => {
      // Prototype pollution rejection
      const protoRes = await fetch(`${baseUrl}/api/analyze/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"__proto__": {"admin": true}, "userConsent": true}',
      });
      expect(protoRes.status).toBe(400);

      // Bad magic bytes
      const badSig = await fetch(`${baseUrl}/api/analyze/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userConsent: true,
          mimeType: 'image/png',
          imageBase64: FAKE_BYTES_BASE64,
          imageWidth: 1280,
          imageHeight: 720,
        }),
      });
      expect(badSig.status).toBe(400);

      // Invalid dimensions
      const badDim = await fetch(`${baseUrl}/api/analyze/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userConsent: true,
          mimeType: 'image/png',
          imageBase64: VALID_PNG_BASE64,
          imageWidth: 0,
          imageHeight: 720,
        }),
      });
      expect(badDim.status).toBe(400);
    });
  });

  it('handles valid Gemini output (200), malformed JSON (502), timeout (504), and rate limit (429)', async () => {
    // Valid 200 response
    await withServer(
      {
        getApiKey: () => 'test-key',
        aiClientFactory: () => ({
          models: {
            generateContent: async () => ({
              text: JSON.stringify({
                detections: [
                  {
                    detection_id: 'SRV-1',
                    object_class: 'vehicle',
                    bounding_box: [20, 30, 60, 40],
                    confidence: 0.87,
                    visual_evidence: 'Stranded truck',
                    damage_severity: 'Minor',
                  },
                ],
                commander_briefing: ['1 vehicle detected.'],
                telemetry_caveats: ['Mocked server test.'],
              }),
            }),
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/analyze/vision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userConsent: true,
            mimeType: 'image/png',
            imageBase64: VALID_PNG_BASE64,
            imageWidth: 1280,
            imageHeight: 720,
            sensorModality: 'UAV',
          }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { detections: Array<{ detection_id: string }> };
        expect(body.detections[0].detection_id).toBe('SRV-1');
      }
    );

    // Malformed JSON -> 502
    await withServer(
      {
        getApiKey: () => 'test-key',
        aiClientFactory: () => ({
          models: {
            generateContent: async () => ({ text: '{bad-json' }),
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/analyze/vision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userConsent: true,
            mimeType: 'image/png',
            imageBase64: VALID_PNG_BASE64,
            imageWidth: 1280,
            imageHeight: 720,
          }),
        });
        expect(res.status).toBe(502);
      }
    );

    // Timeout -> 504
    await withServer(
      {
        getApiKey: () => 'test-key',
        geminiTimeoutMs: 30,
        aiClientFactory: () => ({
          models: {
            generateContent: () =>
              new Promise((resolve) => setTimeout(() => resolve({ text: '{}' }), 200)),
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/analyze/vision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userConsent: true,
            mimeType: 'image/png',
            imageBase64: VALID_PNG_BASE64,
            imageWidth: 1280,
            imageHeight: 720,
          }),
        });
        expect(res.status).toBe(504);
      }
    );

    // Rate limit -> 429
    await withServer(
      {
        getApiKey: () => 'test-key',
        rateLimitMaxRequests: 2,
        rateLimitWindowMs: 60_000,
        aiClientFactory: () => ({
          models: {
            generateContent: async () => ({
              text: JSON.stringify({
                detections: [],
                commander_briefing: [],
                telemetry_caveats: [],
              }),
            }),
          },
        }),
      },
      async (baseUrl) => {
        const payload = JSON.stringify({
          userConsent: true,
          mimeType: 'image/png',
          imageBase64: VALID_PNG_BASE64,
          imageWidth: 1280,
          imageHeight: 720,
        });
        const r1 = await fetch(`${baseUrl}/api/analyze/vision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
        const r2 = await fetch(`${baseUrl}/api/analyze/vision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
        const r3 = await fetch(`${baseUrl}/api/analyze/vision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        });
        expect(r1.status).toBe(200);
        expect(r2.status).toBe(200);
        expect(r3.status).toBe(429);
        expect(r3.headers.get('retry-after')).toBeTruthy();
      }
    );
  });
});
