// Worker tối thiểu cho beta.test.ts: /v1/beta/* và /v1/state, /v1/cmd thật, PlayerActor thật, D1 và KV cục bộ.
// Phiên giả: header x-player đặt playerId (không kéo better-auth); id dev_* để playerExists nhận ở ENV_NAME dev. Header
// x-server đặt máy chủ (mặc định TEST_SERVER, máy chủ không đặc quyền để thử cờ beta chung); lần đầu thấy một nhân vật
// thì gọi PlayerActor.initRole để actor biết máy chủ của mình. Đường chỉ cho test:
//   PUT /test/flags (object cờ live)   -> { ok }   ghi KV live:flags rồi bỏ cờ beta giữ trong isolate
//   GET /test/purchase?tx=<txId>        -> dòng purchases hoặc null
//   GET /test/welcome?id=<playerId>     -> dòng beta_welcome hoặc null
import { Hono } from 'hono';
import type { AppEnv } from '../src/env';
import { betaRoutes } from '../src/routes/beta';
import { playerRoutes } from '../src/routes/player';
import { onError } from '../src/routes/errors';
import { LIVE_FLAGS_KEY } from '../src/admin/live-kv';
import { resetBetaCache } from '../src/objects/player-beta';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.put('/test/flags', async c => {
  await c.env.CONTENT.put(LIVE_FLAGS_KEY, JSON.stringify(await c.req.json()));
  resetBetaCache();
  return c.json({ ok: true });
});
app.get('/test/purchase', async c => c.json(await c.env.DB.prepare('SELECT * FROM purchases WHERE tx_id = ?1').bind(c.req.query('tx') ?? '').first()));
app.get('/test/welcome', async c => c.json(await c.env.DB.prepare('SELECT * FROM beta_welcome WHERE player_id = ?1').bind(c.req.query('id') ?? '').first()));
/** Máy chủ thử không có trong sổ máy chủ: không perks, beta theo cờ chung và cờ srv:<id>:flags. */
const TEST_SERVER = 'tsrv';
const inited = new Set<string>();
app.use('/v1/*', async (c, next) => {
  const id = c.req.header('x-player');
  if (!id) return c.json({ error: 'thiếu x-player' }, 401);
  const serverId = c.req.header('x-server') || TEST_SERVER;
  c.set('playerId', id);
  c.set('userId', c.req.header('x-user') || id);
  c.set('serverId', serverId);
  c.set('worldId', '');
  if (!inited.has(id)) {
    const r = await c.env.PLAYER.get(c.env.PLAYER.idFromName(id)).initRole({ serverId, skipTutorial: false });
    if (!r.ok) return c.json({ error: r.error }, 500);
    inited.add(id);
  }
  await next();
});
app.route('/v1', betaRoutes);
app.route('/v1', playerRoutes);

export default app;
