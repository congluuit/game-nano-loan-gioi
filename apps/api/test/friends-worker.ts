// Worker cho friends.test.ts: PlayerActor thật (kèm mọi hook) có thêm cửa thử, D1 có migration, route bạn bè
// gắn sau header X-Player (thay requireSession). ENV_NAME dev, VIRTUAL_PLAYERS "1".
//   POST /seed { players: [{ id, name, cleared, helpers?, virtual?, batch? }] } -> ghi state (freshState + tên + ải + tướng trợ giúp),
//        người ảo qua virtualInit kèm dòng D1 virtual_players; rồi chạy publish của hook friends (ghi thẻ như sau một lệnh)
//   GET  /state?name=, POST /cmd?name= { cmd } (strictBattle như production), POST /system?name= { cmd }
//   POST /prepare?name= { cmd }   -> ext của friendsHook.prepare chạy trong PlayerActor đó
//   POST /publish?name= { cmd, before?, after? } -> chạy friendsHook.publish (thiếu before, after thì lấy state hiện tại)
//   GET  /syslog?name=            -> lệnh hệ thống PlayerActor đó đã nhận (system), theo thứ tự
//   POST /wipe?name=, POST /db { sql, params }, POST /virtual/<invite|tick|remove|check> { ... }
//   /route/friends/... (X-Player) -> routes/friends.ts
import { Hono } from 'hono';
import { freshState, stateHash } from '@nxt/core';
import type { CmdResponse, CmdResult, Command, PlayerState } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { friendsRoutes } from '../src/routes/friends';
import { onError, onNotFound } from '../src/routes/errors';
import { PlayerActor as BasePlayerActor } from '../src/objects/PlayerActor';
import type { PlayerCore } from '../src/objects/player-core';
import type { HookEnv } from '../src/objects/hooks/types';
import { friendsHook } from '../src/objects/hooks/friends';
import { virtualInviteTo, tickFriends, friendLeftovers } from '../src/virtual/friends';
import { checkVirtualLeftovers, removeIds } from '../src/virtual/players';

export { GuildActor } from '../src/objects/GuildActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';

const EMPTY: CmdResult = { reward: [], cost: [] };

export class PlayerActor extends BasePlayerActor {
  private h(): HookEnv {
    return { env: this.env, playerId: this.ctx.id.name ?? '', serverId: 'alpha', worldId: '', sql: this.ctx.storage.sql, now: Date.now() };
  }

  private logTable(): SqlStorage {
    const sql = this.ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS test_syslog (n INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL)');
    return sql;
  }

  override async system(cmd: Command) {
    this.logTable().exec('INSERT INTO test_syslog (json) VALUES (?)', JSON.stringify(cmd));
    return super.system(cmd);
  }

  async testSyslog(): Promise<Command[]> {
    return this.logTable().exec<{ json: string }>('SELECT json FROM test_syslog ORDER BY n').toArray().map(r => JSON.parse(r.json) as Command);
  }

  async testPut(state: PlayerState): Promise<string> {
    return (this as unknown as { core: PlayerCore }).core.replace(state, Date.now()).hash;
  }

  async testPrepare(cmd: Command): Promise<unknown> {
    return (await friendsHook.prepare!(cmd, await this.peekState(), this.h())) ?? null;
  }

  async testPublish(cmd: Command, before?: PlayerState, after?: PlayerState): Promise<void> {
    const s = await this.peekState();
    await friendsHook.publish!(cmd, before ?? s, after ?? s, EMPTY, this.h());
  }
}

type TestStub = {
  testPut(s: PlayerState): Promise<string>;
  testPrepare(cmd: Command): Promise<unknown>;
  testPublish(cmd: Command, before?: PlayerState, after?: PlayerState): Promise<void>;
  testSyslog(): Promise<Command[]>;
};

const route = new Hono<AppEnv>();
route.onError(onError);
route.notFound(onNotFound);
// Header X-World gắn cụm, máy chủ theo cụm ('alpha' hay chính tên cụm).
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  const world = c.req.header('X-World') ?? '';
  c.set('worldId', world);
  c.set('serverId', world || 'alpha');
  await next();
});
route.route('/route', friendsRoutes);

interface SeedPlayer {
  id: string;
  name: string;
  cleared: number;
  helpers?: string[];
  virtual?: boolean;
  batch?: string;
}

const stub = (env: Env, id: string) => env.PLAYER.get(env.PLAYER.idFromName(id)) as unknown as TestStub & ReturnType<Env['PLAYER']['get']>;

async function seed(env: Env, players: SeedPlayer[]): Promise<void> {
  const now = Date.now();
  await Promise.all(players.map(async p => {
    const s = freshState(now);
    const state: PlayerState = {
      ...s,
      profile: { ...s.profile, name: p.name },
      campaign: { ...s.campaign, cleared: p.cleared },
      ...(p.helpers ? { friends: { helpers: p.helpers, day: '', sent: [], claimed: 0, inbox: [], borrowed: 0 } } : {}),
      account: { ...s.account, ...(p.virtual ? { virtual: { batch: p.batch ?? 'f', day: 7, createdAt: now } } : {}) }
    };
    const st = stub(env, p.id);
    if (p.virtual) {
      const r = await st.virtualInit(state);
      if (!r.ok) throw new Error(`virtualInit ${p.id}: ${r.error}`);
      await env.DB.prepare('INSERT OR REPLACE INTO virtual_players (id, name, batch, day, guild_id, created_at, last_act_at) VALUES (?1, ?2, ?3, 7, \'\', ?4, 0)')
        .bind(p.id, p.name, p.batch ?? 'f', now).run();
    } else {
      await st.testPut(state);
    }
    await st.testPublish({ kind: 'daily_reset' } as Command, freshState(now));
  }));
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    const json = async <T>() => request.json<T>();
    try {
      if (p.startsWith('/route/')) return route.fetch(request, env, ctx);
      if (p === '/seed') {
        await seed(env, (await json<{ players: SeedPlayer[] }>()).players);
        return Response.json({ ok: true });
      }
      if (p === '/state') return Response.json(await stub(env, q('name')).peekState());
      if (p === '/cmd') {
        const { cmd } = await json<{ cmd: Command }>();
        const st = stub(env, q('name'));
        const base = await st.peekState();
        const res = (await st.command({ cmdId: `t-${crypto.randomUUID()}`, cmd, baseHash: stateHash(base) }, { trustClient: true, strictBattle: true })) as CmdResponse;
        return Response.json(res);
      }
      if (p === '/system') return Response.json(await stub(env, q('name')).system((await json<{ cmd: Command }>()).cmd));
      if (p === '/prepare') return Response.json(await stub(env, q('name')).testPrepare((await json<{ cmd: Command }>()).cmd));
      if (p === '/publish') {
        const b = await json<{ cmd: Command; before?: PlayerState; after?: PlayerState }>();
        await stub(env, q('name')).testPublish(b.cmd, b.before, b.after);
        return Response.json({ ok: true });
      }
      if (p === '/syslog') return Response.json(await stub(env, q('name')).testSyslog());
      if (p === '/wipe') {
        await stub(env, q('name')).wipe();
        return Response.json({ ok: true });
      }
      if (p === '/db') {
        const { sql, params } = await json<{ sql: string; params?: unknown[] }>();
        return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
      }
      if (p === '/virtual/invite') {
        const b = await json<{ ids: string[]; to: string }>();
        const rows = b.ids.map(id => ({ id, name: id, batch: 'f', guildId: '' }));
        return Response.json(await virtualInviteTo(env, rows, b.to, Date.now()));
      }
      if (p === '/virtual/tick') return Response.json(await tickFriends(env, Date.now()));
      if (p === '/virtual/remove') return Response.json(await removeIds(env, (await json<{ ids: string[] }>()).ids, Date.now()));
      if (p === '/virtual/check') {
        return Response.json({ friends: await friendLeftovers(env), all: (await checkVirtualLeftovers(env, Date.now())).leftovers });
      }
    } catch (e) {
      return Response.json({ error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) }, { status: 500 });
    }
    return new Response('không có route', { status: 404 });
  }
};
