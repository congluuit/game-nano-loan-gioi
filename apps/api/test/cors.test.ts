// CORS của game (routes/cors.ts): preflight DELETE cho gỡ token push khi đăng xuất (game net/push.ts unregisterPushToken).
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { corsMiddleware } from '../src/routes/cors';

describe('corsMiddleware', () => {
  it('preflight DELETE từ origin được phép có DELETE trong Allow-Methods', async () => {
    const app = new Hono<AppEnv>();
    app.use('*', corsMiddleware);
    app.delete('/v1/push/token', c => c.json({ ok: true }));
    const res = await app.request('/v1/push/token', {
      method: 'OPTIONS', headers: { Origin: 'capacitor://localhost', 'Access-Control-Request-Method': 'DELETE' }
    }, { ALLOWED_ORIGINS: 'https://game.example.com,capacitor://localhost' });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('capacitor://localhost');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
  });
});
