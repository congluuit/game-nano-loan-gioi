// Worker cho content-live.test.ts: PlayerActor, KV CONTENT và route /v1/content thật. Test ghi KV như publish-content rồi gọi lệnh.
//   PUT  /kv?key=<khóa>                  thân là giá trị
//   GET  /state?name=<tên DO>            -> StateResponse
//   POST /cmd?name=<tên DO> (CmdRequest) -> CmdResponse
//   GET  /v1/content?have=|version=      -> routes/content.ts
import { Hono } from 'hono';
import type { CmdRequest } from '@nxt/core';
import type { AppEnv } from '../src/env';
import { contentRoutes } from '../src/routes/content';
import { onError } from '../src/routes/errors';

export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
const actor = (env: AppEnv['Bindings'], name: string) => env.PLAYER.get(env.PLAYER.idFromName(name));
app.put('/kv', async c => {
  await c.env.CONTENT.put(c.req.query('key') ?? '', await c.req.text());
  return c.json({ ok: true });
});
app.get('/state', async c => c.json(await actor(c.env, c.req.query('name') ?? 'test').getState()));
app.post('/cmd', async c => c.json(await actor(c.env, c.req.query('name') ?? 'test').command(await c.req.json<CmdRequest>(), { trustClient: false })));
app.route('/v1', contentRoutes);

export default app;
