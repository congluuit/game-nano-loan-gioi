// Worker cho virtual-players.test.ts: route admin thật (adminCors, requireAdmin, adminVirtualRoutes,
// adminRoutes), PlayerActor, SeasonLeaderboard, GuildActor thật, D1 đủ migration, KV. Lối riêng cho test:
//   header X-Test-Env, X-Test-Virtual trên /v1/admin/virtual*, /raw/v1/admin/virtual*: đè ENV_NAME, VIRTUAL_PLAYERS (thử cổng chặn
//   mà không dựng worker khác); /raw không qua requireAdmin
//   POST /test/create AdminVirtualCreateBody   -> createVirtual với core virtualState; còn stub ("chưa làm") thì dựng tạm bằng
//                                                 freshState, gắn account.virtual, tầng Tháp = ngày (để có dòng bảng Tháp)
//   GET  /test/state?id=                        -> PlayerActor.getState (lỗi thì 500 { error })
//   GET  /test/board?name=                      -> top(1000) của SeasonLeaderboard
//   GET /test/ladder?prefix= -> id người trên bậc thang Đấu trường (ArenaLadder.ids)
//   POST /test/sql { sql, params? }             -> { results }
//   PUT  /test/kv?key=  (thân là giá trị)        -> { ok }
import { Hono } from 'hono';
import { defaultContent, freshState, virtualState } from '@nxt/core';
import type { AdminVirtualCreateBody, PlayerState, VirtualSpec } from '@nxt/core';
import type { AppEnv, Env } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { adminRoutes } from '../src/routes/admin';
import { adminVirtualRoutes } from '../src/routes/admin-virtual';
import { createVirtual } from '../src/virtual/players';
import { ladderOf } from '../src/arena/ladder';
import { forgetRegistry } from '../src/servers/registry';

export { PlayerActor } from '../src/objects/PlayerActor';
export { SeasonLeaderboard } from '../src/objects/SeasonLeaderboard';
export { GuildActor } from '../src/objects/GuildActor';
export { ArenaLadder } from '../src/objects/ArenaLadder';

/** Còn dùng state tạm (core virtualState chưa làm) không; test đọc qua /test/info. */
let usedFallback = false;

export function buildVirtual(spec: VirtualSpec, now: number): PlayerState {
  try {
    return virtualState(spec, now, defaultContent());
  } catch (e) {
    if (!String(e instanceof Error ? e.message : e).includes('chưa làm')) throw e;
    usedFallback = true;
    const s = freshState(now - spec.day * 86_400_000);
    return {
      ...s,
      profile: { ...s.profile, name: spec.name },
      tower: { ...s.tower, floor: spec.day },
      account: { ...s.account, virtual: { batch: spec.batch, day: spec.day, createdAt: now } }
    };
  }
}

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminVirtualRoutes);
// /raw/v1/admin/virtual*: route người ảo không qua requireAdmin (production từ chối X-Admin-Token trước cả cổng ảo; đây thử riêng
// cổng virtualBlocked như khi admin đã qua Access).
app.route('/raw/v1', adminVirtualRoutes);
app.route('/v1', adminRoutes);

app.post('/test/create', async c => {
  const body = await c.req.json<AdminVirtualCreateBody>();
  return c.json(await createVirtual(c.env, body, Date.now(), { build: buildVirtual }));
});
app.get('/test/info', c => c.json({ usedFallback }));
app.get('/test/state', async c => {
  try {
    return c.json(await c.env.PLAYER.get(c.env.PLAYER.idFromName(c.req.query('id') ?? '')).getState());
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
app.get('/test/ladder', async c => c.json(await ladderOf(c.env).ids(c.req.query('prefix') ?? '')));
app.get('/test/board', async c => c.json(await c.env.BOARD.get(c.env.BOARD.idFromName(c.req.query('name') ?? '')).top(1000)));
app.post('/test/sql', async c => {
  const { sql, params } = await c.req.json<{ sql: string; params?: unknown[] }>();
  const { results } = await c.env.DB.prepare(sql).bind(...(params ?? [])).all();
  return c.json({ results });
});
// Sổ máy chủ đọc lại D1 ngay sau khi test chèn máy chủ.
app.post('/test/forget', c => {
  forgetRegistry();
  return c.json({ ok: true });
});
app.put('/test/kv', async c => {
  await c.env.CONTENT.put(c.req.query('key') ?? '', await c.req.text());
  return c.json({ ok: true });
});

/** Đè ENV_NAME, VIRTUAL_PLAYERS theo header X-Test-Env, X-Test-Virtual (chỉ đường /v1/admin/virtual*). */
export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    const path = new URL(request.url).pathname;
    const envName = request.headers.get('X-Test-Env');
    const flag = request.headers.get('X-Test-Virtual');
    if (/^(\/raw)?\/v1\/admin\/virtual/.test(path) && (envName !== null || flag !== null)) {
      const over: Env = {
        ...env,
        ...(envName ? { ENV_NAME: envName as Env['ENV_NAME'] } : {}),
        ...(flag !== null ? { VIRTUAL_PLAYERS: flag } : {})
      };
      return app.fetch(request, over, ctx);
    }
    return app.fetch(request, env, ctx);
  }
};
