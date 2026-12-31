// Route Giải Đỉnh Cao /v1/summit*. Hợp đồng ở @nxt/core net-summit.ts. Sau requireSession, banCheck.
//   GET  /summit                    -> SummitStatus
//   GET  /summit/bracket?week=      -> SummitBracket      400 tuần sai (không phải thứ Hai, sau tuần hiện tại, cũ hơn 52 tuần)
//   GET  /summit/match/:id?week=    -> SummitMatchReplay  (id trận của data: A1-1, top32-1; week mặc định tuần hiện tại) 400 id hay
//                                                          tuần sai, 404 không có trận, 409 trận chưa đánh
//   GET  /summit/predictions        -> SummitPrediction[] (tuần hiện tại)
//   POST /summit/dev/phase { phase } -> SummitStatus      403 ở production; 400 giai đoạn sai; 409 không lùi được (về idle trước);
//                                                          503 chưa đọc được bậc thang Đấu trường
// Dự đoán đi qua /v1/cmd lệnh summit_predict (objects/hooks/summit.ts).
// Giải của cụm người gọi (c.var.worldId).
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { summitNow, readableWeek, summitOf, summitStatus } from '../summit/ops';
import { isMatchId, isPhase, weekAt } from '../summit/schedule';
import { errorJson } from './errors';

export const summitRoutes = new Hono<AppEnv>();

summitRoutes.get('/summit', async c => c.json(await summitStatus(c.env, c.var.playerId, c.var.worldId)));

summitRoutes.get('/summit/bracket', async c => {
  const now = summitNow(c.env);
  const q = c.req.query('week');
  const week = q ? q : weekAt(now);
  if (!readableWeek(week, now)) return errorJson(c, 400, 'Tuần không hợp lệ');
  return c.json(await summitOf(c.env, week, c.var.worldId).bracket(week));
});

summitRoutes.get('/summit/match/:id', async c => {
  const id = c.req.param('id');
  const now = summitNow(c.env);
  const week = c.req.query('week') || weekAt(now);
  if (!isMatchId(id)) return errorJson(c, 400, 'Mã trận không hợp lệ');
  if (!readableWeek(week, now)) return errorJson(c, 400, 'Tuần không hợp lệ');
  const stub = summitOf(c.env, week, c.var.worldId);
  const r = await stub.replay(week, id);
  if (r) return c.json(r);
  const b = await stub.checkPredict(week, c.var.playerId, id);
  return b ? errorJson(c, 409, 'Trận chưa đánh') : errorJson(c, 404, 'Không có trận này');
});

summitRoutes.get('/summit/predictions', async c => {
  const week = weekAt(summitNow(c.env));
  return c.json(await summitOf(c.env, week, c.var.worldId).predictions(week, c.var.playerId));
});

summitRoutes.post('/summit/dev/phase', async c => {
  if (c.env.ENV_NAME !== 'dev' && c.env.ENV_NAME !== 'staging') return errorJson(c, 403, 'Chỉ dùng ở dev và staging');
  let phase: unknown;
  try {
    phase = (await c.req.json<{ phase?: unknown }>()).phase;
  } catch {
    phase = undefined;
  }
  if (!isPhase(phase)) return errorJson(c, 400, 'phase phải là idle, locked, groups, knockout, final hay done');
  const week = weekAt(summitNow(c.env));
  const res = await summitOf(c.env, week, c.var.worldId).devPhase(week, phase);
  if (!res.ok) return errorJson(c, res.status, res.error);
  return c.json(await summitStatus(c.env, c.var.playerId, c.var.worldId));
});
