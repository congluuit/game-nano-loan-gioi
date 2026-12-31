// Worker cho chat.test.ts: PlayerActor thật có thêm testPut, WorldChat, DirectChat, D1 có migration. Route chat
// và admin chat gắn ở /v1 như index.ts; người gọi lấy từ header X-Player (thay requireSession), admin là 'test'. Số liệu đổi nhỏ
// cho test nhanh (cùng isolate với DO nên DO thấy cùng giá trị): roomCap 3, cooldownSec 2, recruitCooldownSec 3, systemPerMinute 2.
//   POST /seed { players: [{ id, name, cleared, guild? }] }    ghi state
//   POST /db { sql, params }                                    câu D1 tùy ý
//   POST /hook?name= { cmd, before, after, result }             chạy chatHook.publish trong ngữ cảnh người chơi name
//   POST /sysevent?world= { ev }                                WorldChat phòng 1 của cụm systemEvent (trả 'sent' | 'queued')
// Header X-World gắn c.var.worldId (thiếu là cụm Alpha ''), serverId theo cụm ('alpha' hay chính tên cụm); /hook nhận
// ?world= cho HookEnv.
import { Hono } from 'hono';
import { freshState } from '@nxt/core';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import { onlineWorldChat } from '@nxt/data';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { chatRoutes, chatWsRoutes } from '../src/routes/chat';
import { adminChatRoutes } from '../src/routes/admin-chat';
import { PlayerActor as BasePlayerActor } from '../src/objects/PlayerActor';
import type { PlayerCore } from '../src/objects/player-core';
import { chatHook } from '../src/objects/hooks/chat';
import { friendsHook } from '../src/objects/hooks/friends';
import { stageTeamsHook } from '../src/objects/hooks/stage-teams';
import { friendsRoutes } from '../src/routes/friends';
import { leaderboardRoutes } from '../src/routes/leaderboard';
import { stageTeamRoutes } from '../src/routes/stage-teams';
import type { SystemEvent } from '../src/chat/core';
import { worldRoomName } from '../src/chat/core';

export { GuildActor } from '../src/objects/GuildActor';
export { WorldBoss } from '../src/objects/WorldBoss';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { ArenaLadder } from '../src/objects/ArenaLadder';
export { WorldChat } from '../src/objects/WorldChat';
export { DirectChat } from '../src/objects/DirectChat';

const D = onlineWorldChat as { -readonly [K in keyof typeof onlineWorldChat]: (typeof onlineWorldChat)[K] };
D.roomCap = 3;
D.cooldownSec = 2;
D.recruitCooldownSec = 3;
D.systemPerMinute = 2;

/** ?hook= của /hook: chat (mặc định), friends (ghi thẻ), stage (đội qua ải). */
type TestHook = 'chat' | 'friends' | 'stage';

export class PlayerActor extends BasePlayerActor {
  async testPut(state: PlayerState): Promise<string> {
    return (this as unknown as { core: PlayerCore }).core.replace(state, Date.now()).hash;
  }

  async testHook(cmd: Command, before: PlayerState, after: PlayerState, result: CmdResult, worldId = '', which: TestHook = 'chat'): Promise<void> {
    const hook = { chat: chatHook, friends: friendsHook, stage: stageTeamsHook }[which];
    await hook.publish!(cmd, before, after, result, {
      env: this.env, playerId: this.ctx.id.name ?? '', serverId: worldId || 'alpha', worldId, sql: this.ctx.storage.sql, now: Date.now()
    });
  }
}

type TestStub = { testPut(s: PlayerState): Promise<string>; testHook(c: Command, b: PlayerState, a: PlayerState, r: CmdResult, w?: string, which?: TestHook): Promise<void> };
const stub = (env: Env, id: string) => env.PLAYER.get(env.PLAYER.idFromName(id)) as unknown as TestStub;

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);
app.use('/v1/*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  const world = c.req.header('X-World') ?? '';
  c.set('worldId', world);
  c.set('serverId', world || 'alpha');
  c.set('adminEmail', 'test');
  await next();
});
app.route('/v1', chatWsRoutes);
app.route('/v1', chatRoutes);
app.route('/v1', adminChatRoutes);
app.route('/v1', friendsRoutes);
app.route('/v1', leaderboardRoutes);
app.route('/v1', stageTeamRoutes);

interface SeedPlayer { id: string; name: string; cleared: number; guild?: string; items?: Record<string, number>; meme?: PlayerState['meme'] }

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p.startsWith('/v1/')) return await app.fetch(request, env, ctx);
      if (p === '/seed') {
        const { players } = await request.json<{ players: SeedPlayer[] }>();
        const now = Date.now();
        await Promise.all(players.map(async x => {
          const s = freshState(now);
          await stub(env, x.id).testPut({
            ...s, profile: { ...s.profile, name: x.name }, campaign: { ...s.campaign, cleared: x.cleared },
            ...(x.items ? { items: { ...s.items, ...x.items } } : {}), ...(x.meme ? { meme: x.meme } : {}),
            ...(x.guild ? { guild: { ...(s.guild ?? {}), id: x.guild, name: x.guild } as PlayerState['guild'] } : {})
          });
        }));
        return Response.json({ ok: true });
      }
      if (p === '/db') {
        const { sql, params } = await request.json<{ sql: string; params?: unknown[] }>();
        return Response.json((await env.DB.prepare(sql).bind(...(params ?? [])).all()).results);
      }
      if (p === '/hook') {
        const b = await request.json<{ cmd: Command; before: PlayerState; after: PlayerState; result: CmdResult }>();
        await stub(env, url.searchParams.get('name') ?? '').testHook(b.cmd, b.before, b.after, b.result, url.searchParams.get('world') ?? '', (url.searchParams.get('hook') ?? 'chat') as TestHook);
        return Response.json({ ok: true });
      }
      if (p === '/sysevent') {
        const { ev } = await request.json<{ ev: SystemEvent }>();
        const room = worldRoomName(url.searchParams.get('world') ?? '', 1);
        return Response.json(await env.WORLD_CHAT.get(env.WORLD_CHAT.idFromName(room)).systemEvent(ev));
      }
    } catch (e) {
      return Response.json({ error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) }, { status: 500 });
    }
    return new Response('không có route', { status: 404 });
  }
};
