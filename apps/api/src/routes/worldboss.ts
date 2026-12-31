// GET /v1/worldboss. Kiểu WorldBossResponse ở @nxt/core net.ts.
// Boss thế giới của ngày game hiện tại theo giờ server trong cụm của người gọi (DO `<cụm>/wb:<ngày>`, Alpha `wb:<ngày>`): máu chung, top theo sát thương ngày, me là hạng của
// người gọi (null khi hôm nay chưa đánh). Sau 05:00 tự sang instance ngày mới (boss mới, máu chốt lúc mở lần đầu).
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { worldBossDay, worldBossStub } from '../objects/worldboss-ops';

export const worldBossRoutes = new Hono<AppEnv>();

worldBossRoutes.get('/worldboss', async c => {
  const day = worldBossDay(Date.now());
  return c.json(await worldBossStub(c.env, day, c.var.worldId).status(c.var.playerId));
});
