// Worker cho guildwar.test.ts: GuildWarHub thật (lớp con dời được giờ), GuildWarActor thật, PlayerActor thật
// kèm mọi hook (hook guildwar giữ lượt, ghi sao), bang giả GuildTest (thành viên gieo sẵn, publicInfo, memberOf, postSystem), D1 có
// migration (danh bạ guilds, guild_players).
//   GET  /state?name=, POST /cmd?name= (trustClient), POST /system?name= { cmd }   -> PlayerActor
//   POST /guild/seed?id= { name, badge, members }                                   -> gieo bang giả
//   POST /guild/call?id=&m= { args }                                               -> RPC bang giả (chats, ...)
//   POST /hub/<hàm>?world= [đối số...]                                             -> RPC GuildWarHub của cụm (view, devPhase, info, ...)
//   POST /hub-clock?world= { offset }                                              -> dời giờ của hub cụm world (rỗng là Alpha)
//   POST /war/<hàm>?id=<warId>&world= [đối số...]                                  -> RPC GuildWarActor của cụm
//   /route/... (X-Player, X-World, ?env=)                                          -> routes/guildwar.ts, cụm theo X-World, ENV_NAME theo ?env
//   POST /db { sql, params }                                                       -> D1 all()
//   POST /vinit?name=                                                              -> người ảo (id v_) qua virtualInit (state mới)
//   POST /vtick                                                                    -> virtual/guildwar.ts tickGuildWar
import { DurableObject } from 'cloudflare:workers';
import { Hono } from 'hono';
import { freshState } from '@nxt/core';
import type { CmdRequest, Command, GuildPublicResponse, GuildRole, PlayerState } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { guildName, worldName } from '../src/names';
import { guildWarRoutes } from '../src/routes/guildwar';
import { onError, onNotFound } from '../src/routes/errors';
import { GuildWarHub } from '../src/objects/GuildWarHub';
import { GuildWarActor } from '../src/objects/GuildWarActor';
import { HUB_NAME, warName } from '../src/guildwar/schedule';
import { tickGuildWar } from '../src/virtual/guildwar';

export { PlayerActor } from '../src/objects/PlayerActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { GuildWarActor } from '../src/objects/GuildWarActor';

export class GuildWarHubTest extends GuildWarHub {
  private offset = 0;

  protected override now(): number {
    return Date.now() + this.offset;
  }

  async setOffset(ms: number): Promise<number> {
    this.offset = ms;
    return this.now();
  }

  async runAlarm(): Promise<void> {
    await this.alarm();
  }
}

/** GuildWarActor dùng giờ thật (lượt theo ngày của actor; test đổi ngày bằng bump). */
export class GuildWarActorTest extends GuildWarActor {}

type Member = { playerId: string; name: string; role: GuildRole; power: number; stage: number };

/** Bang giả: chỉ đủ phần Bang chiến cần. */
export class GuildTest extends DurableObject<Env> {
  private async info(): Promise<{ id: string; name: string; badge: string; members: Member[] } | null> {
    return (await this.ctx.storage.get<{ id: string; name: string; badge: string; members: Member[] }>('g')) ?? null;
  }

  async seed(g: { id: string; name: string; badge: string; members: Member[] }): Promise<void> {
    await this.ctx.storage.put('g', g);
  }

  async publicInfo(): Promise<GuildPublicResponse['guild'] | null> {
    const g = await this.info();
    if (!g) return null;
    return {
      id: g.id, name: g.name, badge: g.badge, level: 1, memberCount: g.members.length, maxMembers: 30, leaderName: '', intro: '',
      joinMode: 'open', minStage: 0, power: 0, notice: '', members: g.members
    };
  }

  async memberOf(playerId: string): Promise<{ name: string; role: GuildRole } | null> {
    const m = (await this.info())?.members.find(x => x.playerId === playerId);
    return m ? { name: m.name, role: m.role } : null;
  }

  async postSystem(text: string): Promise<null> {
    const list = (await this.ctx.storage.get<string[]>('chats')) ?? [];
    await this.ctx.storage.put('chats', [...list, text]);
    return null;
  }

  async chats(): Promise<string[]> {
    return (await this.ctx.storage.get<string[]>('chats')) ?? [];
  }
}

const route = new Hono<AppEnv>();
route.onError(onError);
route.notFound(onNotFound);
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
route.route('/route/v1', guildWarRoutes);

type Rpc = Record<string, (...a: unknown[]) => Promise<unknown>>;

async function call(stub: unknown, fn: string, args: unknown[]): Promise<Response> {
  try {
    return Response.json({ ok: true, value: (await (stub as Rpc)[fn]!(...args)) ?? null });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    if (p.startsWith('/route/')) {
      const e = q('env');
      return route.fetch(request, e ? { ...env, ENV_NAME: e as Env['ENV_NAME'] } : env, ctx);
    }
    const player = env.PLAYER.get(env.PLAYER.idFromName(q('name')));
    if (p === '/state') return Response.json(await player.getState());
    if (p === '/cmd') return Response.json(await player.command(await request.json<CmdRequest>(), { trustClient: true }));
    if (p === '/system') return Response.json(await player.system((await request.json<{ cmd: Command }>()).cmd));
    if (p === '/guild/seed') {
      const g = env.GUILD.get(env.GUILD.idFromName(guildName(q('id')))) as unknown as DurableObjectStub<GuildTest>;
      await g.seed(await request.json());
      return Response.json(true);
    }
    if (p === '/guild/call') {
      const { args } = await request.json<{ args: unknown[] }>();
      return call(env.GUILD.get(env.GUILD.idFromName(guildName(q('id')))), q('m'), args);
    }
    if (p === '/vinit') {
      const now = Date.now();
      const s = freshState(now);
      const state: PlayerState = { ...s, account: { ...s.account, virtual: { batch: 'gw', day: 30, createdAt: now } } };
      return Response.json(await player.virtualInit(state));
    }
    const world = q('world');
    const hub = env.GUILD_WAR_HUB.get(env.GUILD_WAR_HUB.idFromName(worldName(world, HUB_NAME))) as unknown as DurableObjectStub<GuildWarHubTest>;
    if (p === '/hub-clock') return Response.json(await hub.setOffset((await request.json<{ offset: number }>()).offset));
    if (p.startsWith('/hub/')) return call(hub, p.slice('/hub/'.length), await request.json<unknown[]>());
    if (p.startsWith('/war/')) {
      return call(env.GUILD_WAR.get(env.GUILD_WAR.idFromName(worldName(world, warName(q('id'))))), p.slice('/war/'.length), await request.json<unknown[]>());
    }
    if (p === '/db') {
      const { sql, params } = await request.json<{ sql: string; params?: unknown[] }>();
      return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
    }
    if (p === '/vtick') return Response.json(await tickGuildWar(env, Date.now()));
    return new Response('không có route', { status: 404 });
  }
};
