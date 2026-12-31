// Worker cho summit.test.ts: SummitActor thật (lớp con có salt cố định, giờ dời thêm được), ArenaLadder
// thật, PlayerActor thật kèm mọi hook (hook summit kiểm và ghi dự đoán), chat Thế Giới giả (ghi tin Hệ Thống), D1 có migration.
// Giờ chung của mọi DO đặt bằng DEV_NOW_OFFSET_MS (ENV_NAME dev) lúc dựng harness.
//   GET  /state?name=, POST /cmd?name= (trustClient), POST /system?name= { cmd }   -> PlayerActor
//   POST /ladder/<hàm>?world= [đối số...]                                          -> RPC ArenaLadder của cụm (rỗng là Alpha 'main')
//   POST /summit/<hàm>?week=&world= [đối số...]                                    -> RPC SummitActor của tuần và cụm (view, devPhase, info, ...)
//   POST /chat/events                                                              -> tin Hệ Thống chat giả đã nhận
//   /route/... (X-Player, X-World, ?env=)                                          -> routes/summit.ts, cụm theo X-World, ENV_NAME theo ?env
//   POST /db { sql, params }                                                       -> D1 all()
//   POST /vtick                                                                    -> virtual/summit.ts tickSummit
import { DurableObject } from 'cloudflare:workers';
import { Hono } from 'hono';
import type { CmdRequest, Command } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { summitRoutes } from '../src/routes/summit';
import { SummitActor } from '../src/objects/SummitActor';
import { actorName } from '../src/summit/schedule';
import type { PredictCheck } from '../src/summit/core';
import type { SystemEvent } from '../src/chat/core';
import { ladderName } from '../src/arena/ladder';
import { worldName } from '../src/names';
import { tickSummit } from '../src/virtual/summit';

export { PlayerActor } from '../src/objects/PlayerActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';

export class SummitActorTest extends SummitActor {
  private extra = 0;

  protected override now(): number {
    return super.now() + this.extra;
  }

  protected override makeSalt(): string {
    return 'salt-thu';
  }

  async setExtra(ms: number): Promise<number> {
    this.extra = ms;
    return this.now();
  }

  async checkAt(week: string, playerId: string, matchId: string, at: number): Promise<PredictCheck | null> {
    this.core.use(week);
    return this.core.checkPredict(playerId, matchId, at);
  }

  async runAlarm(): Promise<void> {
    await this.alarm();
  }
}

/** Chat Thế Giới giả: chỉ ghi tin Hệ Thống. */
export class WorldChatTest extends DurableObject<Env> {
  async systemEvent(ev: SystemEvent): Promise<'sent'> {
    const list = (await this.ctx.storage.get<SystemEvent[]>('ev')) ?? [];
    await this.ctx.storage.put('ev', [...list, ev]);
    return 'sent';
  }

  async events(): Promise<SystemEvent[]> {
    return (await this.ctx.storage.get<SystemEvent[]>('ev')) ?? [];
  }
}

/** Bang giả rỗng (hook bang không gọi tới trong test này). */
export class GuildTest extends DurableObject<Env> {}

const route = new Hono<AppEnv>();
route.onError(onError);
route.notFound(onNotFound);
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
route.route('/route/v1', summitRoutes);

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
    if (p.startsWith('/ladder/')) return call(env.LADDER.get(env.LADDER.idFromName(ladderName(q('world')))), p.slice('/ladder/'.length), await request.json<unknown[]>());
    if (p.startsWith('/summit/')) {
      const stub = env.SUMMIT.get(env.SUMMIT.idFromName(worldName(q('world'), actorName(q('week')))));
      return call(stub, p.slice('/summit/'.length), await request.json<unknown[]>());
    }
    if (p === '/chat/events') return call(env.WORLD_CHAT.get(env.WORLD_CHAT.idFromName('room:1')), 'events', []);
    if (p === '/db') {
      const { sql, params } = await request.json<{ sql: string; params?: unknown[] }>();
      return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
    }
    if (p === '/vtick') return Response.json(await tickSummit(env, Date.now()));
    return new Response('không có route', { status: 404 });
  }
};
