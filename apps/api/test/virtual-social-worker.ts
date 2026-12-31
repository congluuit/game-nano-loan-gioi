// Worker cho virtual-social.test.ts: PlayerActor thật (thêm testPut để ghi state dựng sẵn), GuildActor,
// SeasonLeaderboard, WorldBoss thật, D1 có migration, KV cho cấu hình lịch. ENV_NAME dev, VIRTUAL_PLAYERS "1".
//   POST /seed { players: [{ id, name }], batch, cleared, gems, virtual } -> ghi state (freshState + ải + kim cương + cờ ảo), dòng D1
//   GET  /state?name=                    -> PlayerState (peekState)
//   POST /action (AdminVirtualActionBody) -> runVirtualAction
//   POST /join { ids, opt }              -> virtualJoinGuilds
//   POST /tick, POST /config (VirtualConfig)
//   POST /call?id=<bang>&m=<hàm> { args } -> RPC GuildActor
//   POST /db { sql, params }             -> D1 all()
//   /route/guild/... (X-Player)          -> routes/guild.ts
//   GET  /board                          -> bảng arena điểm của mùa (top 200)
//   GET /seats?name=, GET /ladder-check -> ArenaLadder.board của người, ArenaLadder.check
//   POST /chat-watch { guilds, expect, run, timeoutMs } -> mở socket quan sát mỗi bang (như client), chạy run (lệnh admin hay
//        danh sách postAs song song), chờ tới khi mỗi socket nhận đủ expect[bang] tin chữ, trả kết quả và tin đã nhận.
import { Hono } from 'hono';
import { freshState } from '@nxt/core';
import type { AdminVirtualActionBody, GuildChatMessage, GuildChatServerMsg, PlayerState, VirtualConfig } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { boardName, boardPeriod, guildName } from '../src/names';
import { guildRoutes } from '../src/routes/guild';
import { onError, onNotFound } from '../src/routes/errors';
import { PlayerActor as BasePlayerActor } from '../src/objects/PlayerActor';
import type { PlayerCore } from '../src/objects/player-core';
import { runVirtualAction, virtualJoinGuilds } from '../src/virtual/social';
import { runVirtualTick } from '../src/virtual/tick';
import { writeVirtualConfig } from '../src/virtual/config';

export { GuildActor } from '../src/objects/GuildActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';
import { ladderOf } from '../src/arena/ladder';

export class PlayerActor extends BasePlayerActor {
  /** Chỉ test: thay state của người thật (người ảo dùng virtualInit). */
  async testPut(state: PlayerState): Promise<string> {
    return (this as unknown as { core: PlayerCore }).core.replace(state, Date.now()).hash;
  }
}

type TestStub = { testPut(s: PlayerState): Promise<string> };

const route = new Hono<AppEnv>();
route.onError(onError);
route.notFound(onNotFound);
route.use('*', async (c, next) => { c.set('playerId', c.req.header('X-Player') ?? 'nobody'); await next(); });
route.route('/route', guildRoutes);

interface SeedBody {
  players: { id: string; name: string }[];
  batch: string;
  cleared: number;
  gems: number;
  virtual?: boolean;
}

async function seed(env: Env, b: SeedBody): Promise<void> {
  const now = Date.now();
  await Promise.all(b.players.map(async p => {
    const s = freshState(now);
    const state: PlayerState = {
      ...s,
      profile: { ...s.profile, name: p.name },
      campaign: { ...s.campaign, cleared: b.cleared },
      items: { ...s.items, kimcuong: b.gems },
      account: { ...s.account, ...(b.virtual !== false ? { virtual: { batch: b.batch, day: 7, createdAt: now } } : {}) }
    };
    const stub = env.PLAYER.get(env.PLAYER.idFromName(p.id));
    if (b.virtual === false) {
      await (stub as unknown as TestStub).testPut(state);
      return;
    }
    // Người ảo ghi qua PlayerActor.virtualInit của (đẩy lên bảng như người thật).
    const r = await stub.virtualInit(state);
    if (!r.ok) throw new Error(`virtualInit ${p.id}: ${r.error}`);
  }));
  if (b.virtual === false) return;
  for (let i = 0; i < b.players.length; i += 20) {
    await env.DB.batch(b.players.slice(i, i + 20).map(p =>
      env.DB.prepare('INSERT OR REPLACE INTO virtual_players (id, name, batch, day, guild_id, created_at, last_act_at) VALUES (?1, ?2, ?3, 7, \'\', ?4, 0)')
        .bind(p.id, p.name, b.batch, now)));
  }
}

interface WatchBody {
  guilds: string[];
  expect: Record<string, number>;
  run?: { action?: AdminVirtualActionBody; postAs?: { guildId: string; id: string; name?: string; text: string }[] };
  timeoutMs?: number;
}

async function chatWatch(env: Env, b: WatchBody): Promise<unknown> {
  const got: Record<string, GuildChatMessage[]> = {};
  const hello: Record<string, number> = {};
  const sockets: WebSocket[] = [];
  await Promise.all(b.guilds.map(async gid => {
    got[gid] = [];
    const stub = env.GUILD.get(env.GUILD.idFromName(guildName(gid)));
    const res = await stub.fetch('http://guild/chat', { headers: { Upgrade: 'websocket', 'X-Chat-Player': `obs-${gid}`, 'X-Chat-Name': 'obs' } });
    const ws = res.webSocket;
    if (!ws) throw new Error(`không mở được socket bang ${gid}: ${res.status}`);
    ws.accept();
    sockets.push(ws);
    await new Promise<void>(resolve => {
      ws.addEventListener('message', e => {
        const m = JSON.parse(String(e.data)) as GuildChatServerMsg;
        if (m.t === 'hello') {
          hello[gid] = m.messages.filter(x => x.kind === 'text').length;
          resolve();
        }
        if (m.t === 'msg' && m.message.kind === 'text') got[gid]!.push(m.message);
      });
    });
  }));
  let result: unknown = null;
  if (b.run?.action) result = await runVirtualAction(env, b.run.action, Date.now());
  if (b.run?.postAs) {
    result = await Promise.all(b.run.postAs.map(p => env.GUILD.get(env.GUILD.idFromName(guildName(p.guildId))).postAs(p.id, p.name ?? '', '', p.text)));
  }
  const end = Date.now() + (b.timeoutMs ?? 10_000);
  while (Date.now() < end && !b.guilds.every(g => got[g]!.length >= (b.expect[g] ?? 0))) await new Promise(r => setTimeout(r, 50));
  for (const ws of sockets) ws.close(1000, 'xong');
  return { result, got, hello };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    try {
      if (p.startsWith('/route/')) return route.fetch(request, env, ctx);
      if (p === '/seed') {
        await seed(env, await request.json<SeedBody>());
        return Response.json({ ok: true });
      }
      if (p === '/state') return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).peekState());
      if (p === '/action') return Response.json(await runVirtualAction(env, await request.json<AdminVirtualActionBody>(), Date.now()));
      if (p === '/join') {
        const b = await request.json<{ ids: string[]; opt: { newGuilds?: number; guildIds?: string[]; batch: string } }>();
        return Response.json(await virtualJoinGuilds(env, b.ids, b.opt, Date.now()));
      }
      if (p === '/tick') return Response.json(await runVirtualTick(env, Date.now()));
      if (p === '/config') return Response.json(await writeVirtualConfig(env, await request.json<VirtualConfig>()));
      if (p === '/chat-watch') return Response.json(await chatWatch(env, await request.json<WatchBody>()));
      if (p === '/seats') return Response.json(await ladderOf(env).board(q('name')));
      if (p === '/ladder-check') return Response.json(await ladderOf(env).check());
      if (p === '/board') {
        const now = Date.now();
        return Response.json(await env.BOARD.get(env.BOARD.idFromName(boardName('arena', boardPeriod('arena', now)))).top(200));
      }
      if (p === '/call') {
        const { args } = await request.json<{ args: unknown[] }>();
        const stub = env.GUILD.get(env.GUILD.idFromName(guildName(q('id')))) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
        return Response.json((await stub[q('m')]!(...args)) ?? null);
      }
      if (p === '/db') {
        const { sql, params } = await request.json<{ sql: string; params?: unknown[] }>();
        return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
      }
    } catch (e) {
      return Response.json({ error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) }, { status: 500 });
    }
    return new Response('không có route', { status: 404 });
  }
};
