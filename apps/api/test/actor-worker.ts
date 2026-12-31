// Worker tối thiểu cho player-actor.test.ts: xuất PlayerActor, không kéo theo Hono, better-auth, D1, KV.
// Test gọi RPC của DO qua fetch ở đây (stub sống trong request của workerd, hết request là nhả, nên đẩy DO ra được):
//   GET  /state?name=<tên DO>                      -> StateResponse
//   POST /cmd?name=<tên DO>&trust=1 (CmdRequest)   -> CmdResponse
import type { CmdRequest } from '@nxt/core';
import type { Env } from '../src/env';

export { PlayerActor } from '../src/objects/PlayerActor';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const stub = env.PLAYER.get(env.PLAYER.idFromName(url.searchParams.get('name') ?? 'test'));
    if (url.pathname === '/state') return Response.json(await stub.getState());
    if (url.pathname === '/cmd') {
      const req = await request.json<CmdRequest>();
      return Response.json(await stub.command(req, { trustClient: url.searchParams.get('trust') === '1' }));
    }
    return new Response('không có route', { status: 404 });
  }
};
