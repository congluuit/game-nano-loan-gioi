// Xem tiến độ việc nền gộp, xóa sạch, Dò rác máy chủ (ServerOpsActor). Đã qua adminCors, requireAdmin ở index.ts.
//   GET /v1/admin/server-ops         -> ServerOpsResponse
//   GET /v1/admin/server-ops/:jobId  -> ServerOpJob (404 không có)
// opsStub, opsWaitMs dùng chung cho route giao việc (admin-server-wipe.ts của api-wipe, admin-server-merge.ts của api-merge).
import { Hono } from 'hono';
import { onlineServers } from '@nxt/data';
import type { AppEnv, Env } from '../env';
import { ApiError } from './errors';
import { OPS_NAME } from '../objects/ServerOpsActor';

export const adminServerOpsRoutes = new Hono<AppEnv>();

/** Stub DO việc nền (một instance cho cả hệ thống). */
export const opsStub = (env: Env) => env.SERVER_OPS.get(env.SERVER_OPS.idFromName(OPS_NAME));

/** Thời gian chờ hết đệm: production luôn onlineServers.ops.waitMs; dev, staging nhận waitMs của body (0 tới giá trị mặc định). */
export function opsWaitMs(env: Env, raw: unknown): number {
  const d = onlineServers.ops.waitMs;
  if (env.ENV_NAME === 'production' || typeof raw !== 'number' || !Number.isFinite(raw)) return d;
  return Math.max(0, Math.min(d, Math.floor(raw)));
}

adminServerOpsRoutes.get('/admin/server-ops', async c => c.json(await opsStub(c.env).list()));

adminServerOpsRoutes.get('/admin/server-ops/:jobId', async c => {
  const job = await opsStub(c.env).get(c.req.param('jobId'));
  if (!job) throw new ApiError(404, 'Không có việc này');
  return c.json(job);
});
