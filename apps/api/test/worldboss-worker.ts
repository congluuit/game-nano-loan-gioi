// Worker tối thiểu cho worldboss.test.ts: xuất WorldBoss, PlayerActor (nhận thư), SeasonLeaderboard (hook gửi điểm bảng ngày).
//   GET  /wb/status?day=&player=          -> WorldBossResponse
//   GET  /wb/summary?day=                 -> WorldBossPrevDay | null
//   POST /wb/hit?day= { playerId, name, damage, at, extra? } -> WorldBossHit (tham số sai: 400 { error })
//   POST /wb/settle?day=&at=              -> WorldBossSettle (settleWorldBoss)
//   GET  /state?name=                     -> StateResponse của PlayerActor
//   POST /hook/prepare { playerId, now, cmd, state }          -> Partial<ServerExt> | null
//   POST /hook/publish { playerId, now, cmd, before, after }  -> { ok: true }
//   GET  /route/worldboss (X-Player)       -> routes/worldboss.ts với playerId gắn sẵn
// Mọi đường nhận cụm (?world= hay trường world của thân, route header X-World), thiếu là cụm Alpha ''.
//   GET  /board/top?name=                 -> top 100 của SeasonLeaderboard tên đầy đủ name
import { Hono } from 'hono';
import type { Command, PlayerState } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { worldBossHook } from '../src/objects/hooks/worldboss';
import type { HookEnv } from '../src/objects/hooks/types';
import { settleWorldBoss, worldBossStub } from '../src/objects/worldboss-ops';
import type { WorldBossHitExtra } from '../src/objects/WorldBoss';
import { worldBossRoutes } from '../src/routes/worldboss';

export { PlayerActor } from '../src/objects/PlayerActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

const route = new Hono<AppEnv>();
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
route.route('/route', worldBossRoutes);

const hookEnv = (env: Env, playerId: string, now: number, worldId = ''): HookEnv =>
  ({ env, playerId, serverId: worldId || 'alpha', worldId, now, sql: null as unknown as SqlStorage });

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    if (p.startsWith('/route/')) return route.fetch(request, env, ctx);
    if (p === '/wb/status') return Response.json(await worldBossStub(env, q('day'), q('world')).status(q('player') || undefined));
    if (p === '/wb/summary') return Response.json(await worldBossStub(env, q('day'), q('world')).summary());
    if (p === '/board/top') return Response.json(await env.BOARD.get(env.BOARD.idFromName(q('name'))).top(100));
    if (p === '/wb/hit') {
      const b = await request.json<{ playerId: string; name: string; damage: number; at: number; extra?: WorldBossHitExtra }>();
      try {
        return Response.json(await worldBossStub(env, q('day'), q('world')).hit(b.playerId, b.name, b.damage, b.at, b.extra));
      } catch (e) {
        return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
      }
    }
    if (p === '/wb/settle') return Response.json(await settleWorldBoss(env, q('day'), Number(q('at')), q('world')));
    if (p === '/state') return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).getState());
    if (p === '/hook/prepare') {
      const b = await request.json<{ playerId: string; now: number; cmd: Command; state: PlayerState; world?: string }>();
      return Response.json((await worldBossHook.prepare!(b.cmd, b.state, hookEnv(env, b.playerId, b.now, b.world))) ?? null);
    }
    if (p === '/hook/publish') {
      const b = await request.json<{ playerId: string; now: number; cmd: Command; before: PlayerState; after: PlayerState; world?: string }>();
      await worldBossHook.publish!(b.cmd, b.before, b.after, { reward: [], cost: [] }, hookEnv(env, b.playerId, b.now, b.world));
      return Response.json({ ok: true });
    }
    return new Response('không có route', { status: 404 });
  }
};
