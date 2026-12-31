// Route Bang chiến /v1/guildwar*. Hợp đồng ở @nxt/core net-guildwar.ts. Sau requireSession, banCheck.
//   GET  /guildwar               -> GuildWarStatus
//   POST /guildwar/register      -> GuildWarStatus   404 không ở bang, 403 không phải bang trưởng hay phó bang, 409 ngoài giờ ghi danh,
//                                                     đã ghi danh, chưa mở tính năng, thiếu thành viên
//   GET  /guildwar/map           -> GuildWarMap      404 bang không có cặp tuần này; ô bang mình không kèm đội, ô đối thủ kèm đội
//   GET  /guildwar/log?before=   -> GuildWarLogEntry[] (mới trước, tối đa 50; [] khi chưa có cặp)
//   GET  /guildwar/ranking?season= -> GuildWarRankRow[] (bảng mùa, mặc định mùa hiện tại)
//   POST /guildwar/dev/phase { phase } -> GuildWarStatus  403 ở production; 400 giai đoạn sai; 409 không lùi được (về register trước)
// Hub và cặp của cụm người gọi (c.var.worldId).
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { GuildWarLogEntry } from '@nxt/core';
import type { AppEnv } from '../env';
import { hubOf, registerFor, warOf, warPlayer, warStatus } from '../guildwar/ops';
import { isPhase } from '../guildwar/schedule';
import { errorJson } from './errors';

export const guildWarRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;

/** Bang và cặp của người gọi; lỗi 404 khi không có. */
async function myWar(c: C): Promise<{ guildId: string; warId: string } | Response> {
  const p = await warPlayer(c.env, c.var.playerId);
  if (!p.guildId) return errorJson(c, 404, 'Bạn chưa ở bang nào');
  const v = await hubOf(c.env, c.var.worldId).view(p.guildId);
  if (!v.warId) return errorJson(c, 404, 'Bang chưa có cặp đấu tuần này');
  return { guildId: p.guildId, warId: v.warId };
}

guildWarRoutes.get('/guildwar', async c => c.json(await warStatus(c.env, await warPlayer(c.env, c.var.playerId), c.var.worldId)));

guildWarRoutes.post('/guildwar/register', async c => {
  const p = await warPlayer(c.env, c.var.playerId);
  const res = await registerFor(c.env, p, c.var.worldId);
  if (!res.ok) return errorJson(c, res.status, res.error);
  return c.json(await warStatus(c.env, p, c.var.worldId));
});

guildWarRoutes.get('/guildwar/map', async c => {
  const w = await myWar(c);
  if (w instanceof Response) return w;
  const map = await warOf(c.env, w.warId, c.var.worldId).map(w.guildId);
  return map ? c.json(map) : errorJson(c, 404, 'Bang chưa có cặp đấu tuần này');
});

guildWarRoutes.get('/guildwar/log', async c => {
  const p = await warPlayer(c.env, c.var.playerId);
  if (!p.guildId) return c.json([] as GuildWarLogEntry[]);
  const v = await hubOf(c.env, c.var.worldId).view(p.guildId);
  if (!v.warId) return c.json([] as GuildWarLogEntry[]);
  const before = Number(c.req.query('before') ?? 0);
  return c.json(await warOf(c.env, v.warId, c.var.worldId).log(Number.isFinite(before) ? before : 0));
});

guildWarRoutes.get('/guildwar/ranking', async c => {
  const q = Number(c.req.query('season') ?? 0);
  const r = await hubOf(c.env, c.var.worldId).ranking(Number.isInteger(q) && q > 0 ? q : undefined);
  return c.json(r.rows);
});

guildWarRoutes.post('/guildwar/dev/phase', async c => {
  if (c.env.ENV_NAME !== 'dev' && c.env.ENV_NAME !== 'staging') return errorJson(c, 403, 'Chỉ dùng ở dev và staging');
  let phase: unknown;
  try {
    phase = (await c.req.json<{ phase?: unknown }>()).phase;
  } catch {
    phase = undefined;
  }
  if (!isPhase(phase)) return errorJson(c, 400, 'phase phải là register, battle, result hay rest');
  const res = await hubOf(c.env, c.var.worldId).devPhase(phase);
  if (!res.ok) return errorJson(c, res.status, res.error);
  return c.json(await warStatus(c.env, await warPlayer(c.env, c.var.playerId), c.var.worldId));
});
