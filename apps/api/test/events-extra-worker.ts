// Worker cho events-extra.test.ts: Đua Top và Boss Sự Kiện với DO thật (PlayerActor nhận thư,
// SeasonLeaderboard), D1 đủ migration. Nạp ba sự kiện thử vào nội dung đóng gói của isolate (như seasons-worker), mốc theo giờ
// lúc nạp module: tb_live (board, đang chạy), tb_done (board, đã hết hôm qua), tboss (boss máu 1000, đang chạy), tpts (
// boss máu chung theo điểm 100 biển, đang chạy).
//   GET  /test/runs                       -> { live, done, boss } run và mốc của ba lượt
//   GET  /state?name=                     -> StateResponse của PlayerActor
//   POST /hook/prepare { playerId, now, cmd, state, world? }                 -> Partial<ServerExt> | null
//   POST /hook/publish { playerId, now, cmd, before, after, result?, world? } -> { ok: true }
//   POST /test/settle?now=&world=         -> EventBoardsReport (settleEventBoards)
//   GET  /test/board?event=&run=&world=   -> info() của bảng
//   /route/* (X-Player, X-World)          -> routes/events.ts
import { Hono } from 'hono';
import { activeEvents, defaultContent } from '@nxt/core';
import type { CmdResult, Command, PlayerState } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import type { AppEnv, Env } from '../src/env';
import { eventBoardStub, settleEventBoards } from '../src/events/board';
import { eventsHook } from '../src/objects/hooks/events';
import type { HookEnv } from '../src/objects/hooks/types';
import { onError, onNotFound } from '../src/routes/errors';
import { eventsRoutes } from '../src/routes/events';

export { PlayerActor } from '../src/objects/PlayerActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';

const DAY = 86_400_000;
// Date.now ở phạm vi module của workerd là 0: dựng sự kiện thử ở lần fetch đầu.
let T0 = 0;
const iso = (ms: number) => new Date(ms).toISOString();
const gold = (n: number) => [{ item: 'vang', qty: n }];
const makeFakes = (): EventDef[] => [
  {
    id: 'tb_live', kind: 'points', start: iso(T0 - 2 * DAY), end: iso(T0 + 2 * DAY),
    points: { rules: [], milestones: [] }, board: { rewards: [{ upTo: 1, reward: gold(100) }] }
  },
  {
    id: 'tb_done', kind: 'points', start: iso(T0 - 5 * DAY), end: iso(T0 - DAY),
    points: { rules: [], milestones: [] },
    // Bậc ghi lộn thứ tự để thử sắp theo upTo.
    board: { rewards: [{ upTo: 2, reward: gold(200) }, { upTo: 1, reward: gold(500) }] }
  },
  {
    id: 'tboss', kind: 'points', start: iso(T0 - DAY), end: iso(T0 + 2 * DAY),
    points: { rules: [], milestones: [] },
    boss: { team: ['tieu_long_nu'], hp: 1000, fightsPerDay: 3, pointsPerPct: 1, milestones: [{ pct: 30, reward: gold(10) }, { pct: 100, reward: gold(50) }] }
  },
  {
    // Máu chung theo điểm (như Gỡ Quảng Cáo), 100 biển.
    id: 'tpts', kind: 'points', start: iso(T0 - DAY), end: iso(T0 + 2 * DAY),
    points: { rules: [], milestones: [] },
    boss: { team: ['tieu_long_nu'], hp: 100, shared: 'points', fightsPerDay: 3, pointsPerPct: 1, milestones: [{ pct: 50, reward: gold(10) }, { pct: 100, reward: gold(50) }] }
  }
];
function ensureFakes(): void {
  if (T0) return;
  T0 = Date.now();
  const events = defaultContent().events.events;
  for (const f of makeFakes()) if (!events.some(e => e.id === f.id)) events.push(f);
}

const route = new Hono<AppEnv>();
route.use('*', async (c, next) => {
  c.set('playerId', c.req.header('X-Player') ?? 'nobody');
  c.set('worldId', c.req.header('X-World') ?? '');
  await next();
});
route.route('/route', eventsRoutes);
route.onError(onError);
route.notFound(onNotFound);

const hookEnv = (env: Env, playerId: string, now: number, worldId = ''): HookEnv =>
  ({ env, playerId, serverId: worldId || 'alpha', worldId, now, sql: null as unknown as SqlStorage });

const runOf = (id: string, at: number) => activeEvents(at, defaultContent()).find(r => r.def.id === id)!;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    ensureFakes();
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k) ?? '';
    const p = url.pathname;
    if (p.startsWith('/route/')) return route.fetch(request, env, ctx);
    if (p === '/test/runs') {
      const pick = (r: { run: string; startAt: number; endAt: number }) => ({ run: r.run, startAt: r.startAt, endAt: r.endAt });
      return Response.json({
        live: pick(runOf('tb_live', T0)), done: pick(runOf('tb_done', T0 - 3 * DAY)), boss: pick(runOf('tboss', T0)), pts: pick(runOf('tpts', T0))
      });
    }
    if (p === '/state') return Response.json(await env.PLAYER.get(env.PLAYER.idFromName(q('name'))).getState());
    if (p === '/hook/prepare') {
      const b = await request.json<{ playerId: string; now: number; cmd: Command; state: PlayerState; world?: string }>();
      return Response.json((await eventsHook.prepare!(b.cmd, b.state, hookEnv(env, b.playerId, b.now, b.world))) ?? null);
    }
    if (p === '/hook/publish') {
      const b = await request.json<{ playerId: string; now: number; cmd: Command; before: PlayerState; after: PlayerState; result?: CmdResult; world?: string }>();
      await eventsHook.publish!(b.cmd, b.before, b.after, b.result ?? { reward: [], cost: [] }, hookEnv(env, b.playerId, b.now, b.world));
      return Response.json({ ok: true });
    }
    if (p === '/test/settle') return Response.json(await settleEventBoards(env, Number(q('now')), { worlds: [q('world')] }));
    if (p === '/test/board') return Response.json(await eventBoardStub(env, q('event'), q('run'), q('world')).info());
    return new Response('không có route', { status: 404 });
  }
};
