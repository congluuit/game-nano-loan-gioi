// Worker cho guild-party.test.ts: PlayerActor, GuildActor, GuildPartyActor thật, D1 có migration.
//   như guild-worker.ts, thêm /party?id=<bang>&m=<hàm> { args } (RPC phòng tiệc, m=abort là giết instance), /delete?name= là xóa tài khoản như admin
import { Hono } from 'hono';
import { freshState } from '@nxt/core';
import type { CmdRequest } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { adminDeletePlayer } from '../src/admin/delete-player';
import { guildName, guildPartyName } from '../src/names';
import { guildRoutes } from '../src/routes/guild';
import { guildPartyRoutes, guildPartyWsRoutes } from '../src/routes/guild-party';
import { onError, onNotFound } from '../src/routes/errors';
import { GuildActor as RealGuild } from '../src/objects/GuildActor';
import { GuildPartyActor as RealParty } from '../src/objects/GuildPartyActor';

export { PlayerActor } from '../src/objects/PlayerActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

export class GuildActor extends RealGuild {
  async testRun(sql: string): Promise<void> { this.ctx.storage.sql.exec(sql); }
}

export class GuildPartyActor extends RealParty {
  async testAbort(): Promise<void> { this.ctx.abort('test khởi động lại'); }
  async testRows(sql: string, ...args: unknown[]): Promise<unknown[]> { return this.ctx.storage.sql.exec(sql, ...(args as string[])).toArray(); }
}

const route = new Hono<AppEnv>();
route.onError(onError);
route.notFound(onNotFound);
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', '');
  await next();
});
route.route('/v1', guildPartyRoutes);
route.route('/v1', guildPartyWsRoutes);
route.route('/v1', guildRoutes);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    if (p.startsWith('/v1/')) return route.fetch(request, env, ctx);
    if (p === '/state') return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).getState());
    if (p === '/cmd') {
      const req = await request.json<CmdRequest>();
      return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).command(req, { trustClient: true }));
    }
    // Người ảo có state thật qua virtualInit, thư thưởng gửi được như với người ảo của staging.
    if (p === '/virtual') {
      const now = Date.now();
      const s = freshState(now);
      return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).virtualInit({
        ...s, profile: { ...s.profile, name: q('label') }, account: { ...s.account, virtual: { batch: 'tiec', day: 7, createdAt: now } }
      }));
    }
    if (p === '/delete') return Response.json(await adminDeletePlayer(env, q('name')));
    if (p === '/call' || p === '/party') {
      const { args } = await request.json<{ args: unknown[] }>();
      const stub = (p === '/call' ? env.GUILD.get(env.GUILD.idFromName(guildName(q('id')))) : env.GUILD_PARTY.get(env.GUILD_PARTY.idFromName(guildPartyName(q('id'))))) as unknown as
        Record<string, (...a: unknown[]) => Promise<unknown>>;
      try {
        return Response.json((await stub[q('m')]!(...args)) ?? null);
      } catch (e) {
        return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
      }
    }
    if (p === '/db') {
      const { sql, params } = await request.json<{ sql: string; params?: unknown[] }>();
      return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
    }
    return new Response('không có route', { status: 404 });
  }
};
