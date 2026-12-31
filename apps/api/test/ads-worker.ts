// Worker tối thiểu cho ads.test.ts (ads): route /v1/ads/* và /v1/state, /v1/cmd thật, PlayerActor thật, D1 cục bộ.
// Phiên giả: header x-player đặt playerId (không kéo better-auth). Đường chỉ cho test:
//   POST /test/keys (verifier-keys JSON)   -> { n }   dùng khóa SSV tự sinh thay vì gọi gstatic
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { adsRoutes } from '../src/routes/ads';
import { playerRoutes } from '../src/routes/player';
import { onError } from '../src/routes/errors';
import { seedVerifierKeys } from '../src/ads/keys';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.post('/test/keys', async c => c.json({ n: await seedVerifierKeys(await c.req.json()) }));
app.use('/v1/*', async (c, next) => {
  if (c.req.path !== '/v1/ads/ssv') {
    const id = c.req.header('x-player');
    if (!id) return c.json({ error: 'thiếu x-player' }, 401);
    c.set('playerId', id);
  }
  await next();
});
app.route('/v1', adsRoutes);
app.route('/v1', playerRoutes);

export default app;
