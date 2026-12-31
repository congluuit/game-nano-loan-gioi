// Worker cho virtual-events.test.ts (Mùa 2 con-lai): người ảo của admin đánh Boss Sự Kiện và cộng điểm sự kiện qua runVirtualAction,
// PlayerActor thật (lệnh và hook events thật), SeasonLeaderboard thật cho Đua Top, D1 đủ migration (0023 máu chung). ENV_NAME dev,
// VIRTUAL_PLAYERS "1". Nạp ba sự kiện thử vào nội dung đóng gói của isolate ở lần fetch đầu (như events-extra-worker): vboss (boss
// máu chung 50 triệu theo sát thương), vpts (máu chung theo điểm 100 biển, như Gỡ Quảng Cáo), vboard (Đua Top).
//   GET  /test/runs                         -> run của ba lượt
//   POST /seed { players: [{ id, name }], batch, cleared, virtual? } -> người ảo qua virtualInit, dòng D1 virtual_players
//   GET  /state?name=                       -> PlayerState (peekState)
//   POST /action (AdminVirtualActionBody)    -> runVirtualAction
//   POST /system { id, cmd }                 -> PlayerActor.system (thử lệnh hệ thống với người thật)
//   POST /db { sql, params }                 -> D1 all()
//   GET  /test/board?event=&run=             -> info() của bảng Đua Top cụm ''
import { activeEvents, defaultContent, freshState } from '@nxt/core';
import type { AdminVirtualActionBody, Command, PlayerState } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import type { Env } from '../src/env';
import { eventBoardStub } from '../src/events/board';
import { PlayerActor as BasePlayerActor } from '../src/objects/PlayerActor';
import type { PlayerCore } from '../src/objects/player-core';
import { runVirtualAction } from '../src/virtual/social';

export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

export class PlayerActor extends BasePlayerActor {
  /** Chỉ test: thay state của người thật. */
  async testPut(state: PlayerState): Promise<string> {
    return (this as unknown as { core: PlayerCore }).core.replace(state, Date.now()).hash;
  }
}

const DAY = 86_400_000;
let T0 = 0;
const iso = (ms: number) => new Date(ms).toISOString();
const gold = (n: number) => [{ item: 'vang', qty: n }];
const makeFakes = (): EventDef[] => [
  {
    id: 'vboss', kind: 'points', start: iso(T0 - DAY), end: iso(T0 + 2 * DAY),
    points: { rules: [], milestones: [] },
    boss: { team: ['thang_dem_nguoi'], hp: 50_000_000, fightsPerDay: 3, pointsPerPct: 1, milestones: [{ pct: 1, reward: gold(10) }] }
  },
  {
    id: 'vpts', kind: 'points', start: iso(T0 - DAY), end: iso(T0 + 2 * DAY),
    points: { rules: [], milestones: [] },
    boss: { team: ['thang_dem_nguoi'], hp: 100, shared: 'points', fightsPerDay: 3, pointsPerPct: 1, milestones: [{ pct: 50, reward: gold(10) }] }
  },
  {
    id: 'vboard', kind: 'points', start: iso(T0 - DAY), end: iso(T0 + 2 * DAY),
    points: { rules: [], milestones: [] }, board: { rewards: [{ upTo: 1, reward: gold(100) }] }
  }
];
function ensureFakes(): void {
  if (T0) return;
  T0 = Date.now();
  const events = defaultContent().events.events;
  for (const f of makeFakes()) if (!events.some(e => e.id === f.id)) events.push(f);
}

const runOf = (id: string) => activeEvents(T0, defaultContent()).find(r => r.def.id === id)!.run;

interface SeedBody { players: { id: string; name: string }[]; batch: string; cleared: number; virtual?: boolean }

async function seed(env: Env, b: SeedBody): Promise<void> {
  const now = Date.now();
  await Promise.all(b.players.map(async p => {
    const s = freshState(now);
    const state: PlayerState = {
      ...s,
      profile: { ...s.profile, name: p.name },
      campaign: { ...s.campaign, cleared: b.cleared },
      account: { ...s.account, ...(b.virtual !== false ? { virtual: { batch: b.batch, day: 7, createdAt: now } } : {}) }
    };
    const stub = env.PLAYER.get(env.PLAYER.idFromName(p.id));
    if (b.virtual === false) {
      await (stub as unknown as { testPut(s: PlayerState): Promise<string> }).testPut(state);
      return;
    }
    const r = await stub.virtualInit(state);
    if (!r.ok) throw new Error(`virtualInit ${p.id}: ${r.error}`);
  }));
  if (b.virtual === false) return;
  await env.DB.batch(b.players.map(p =>
    env.DB.prepare('INSERT OR REPLACE INTO virtual_players (id, name, batch, day, guild_id, created_at, last_act_at) VALUES (?1, ?2, ?3, 7, \'\', ?4, 0)')
      .bind(p.id, p.name, b.batch, now)));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    ensureFakes();
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    if (p === '/test/runs') return Response.json({ vboss: runOf('vboss'), vpts: runOf('vpts'), vboard: runOf('vboard') });
    if (p === '/seed') {
      await seed(env, await request.json<SeedBody>());
      return Response.json({ ok: true });
    }
    if (p === '/state') return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).peekState());
    if (p === '/action') return Response.json(await runVirtualAction(env, await request.json<AdminVirtualActionBody>(), Date.now()));
    if (p === '/system') {
      const b = await request.json<{ id: string; cmd: Command }>();
      return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(b.id)).system(b.cmd));
    }
    if (p === '/db') {
      const b = await request.json<{ sql: string; params?: unknown[] }>();
      return Response.json((await env.DB.prepare(b.sql).bind(...(b.params ?? [])).all()).results);
    }
    if (p === '/test/board') return Response.json(await eventBoardStub(env, q('event'), q('run'), '').info());
    return new Response('không có route', { status: 404 });
  }
};
