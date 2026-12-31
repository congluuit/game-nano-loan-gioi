// Worker cho server-ops.test.ts: ServerOpsActor thật (runner stub), bia mộ DO (opsWipe, opsProbe) của
// SeasonLeaderboard, ArenaLadder, WorldChat. Lối riêng cho test:
//   POST /test/start { kind, serverId }     -> OpStartResult
//   GET  /test/ops                          -> ServerOpsResponse
//   POST /test/board?name=  { playerId, score } -> rank     ghi điểm
//   POST /test/wipe?ns=&name=               -> { ok }       opsWipe
//   GET  /test/probe?ns=&name=              -> ObjectProbe
//   POST /test/sql { sql, params? }         -> { results }
import { Hono } from 'hono';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { opsStub } from '../src/routes/admin-server-ops';
import type { ServerOpKind } from '@nxt/core';
import type { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

export { ServerOpsActor } from '../src/objects/ServerOpsActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';
export { WorldChat } from '../src/objects/WorldChat';
export { PlayerActor } from '../src/objects/PlayerActor';

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

type Ns = 'BOARD' | 'LADDER' | 'WORLD_CHAT';
const stub = (env: Env, ns: Ns, name: string) => {
  const b = env[ns] as unknown as DurableObjectNamespace<SeasonLeaderboard>;
  return b.get(b.idFromName(name));
};

app.post('/test/start', async c => {
  const b = await c.req.json<{ kind: ServerOpKind; serverId: string }>();
  return c.json(await opsStub(c.env).start({ kind: b.kind, serverId: b.serverId, actor: 'test', opts: { waitMs: 0 } }));
});
app.get('/test/ops', async c => c.json(await opsStub(c.env).list()));
app.post('/test/board', async c => {
  const b = await c.req.json<{ playerId: string; score: number }>();
  const s = c.env.BOARD.get(c.env.BOARD.idFromName(c.req.query('name') ?? ''));
  return c.json({ rank: await s.submit({ playerId: b.playerId, name: b.playerId, score: b.score } as never) });
});
app.post('/test/wipe', async c => {
  await stub(c.env, c.req.query('ns') as Ns, c.req.query('name') ?? '').opsWipe();
  return c.json({ ok: true });
});
app.get('/test/probe', async c => c.json(await stub(c.env, c.req.query('ns') as Ns, c.req.query('name') ?? '').opsProbe()));
app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, ctx);
  }
};
