// /v1/admin/funnels. Đã qua adminCors, requireAdmin ở index.ts. Hợp đồng và nguồn số ở
// @nxt/core net-funnels.ts; truy vấn ở ../funnels/queries.ts.
//   GET /v1/admin/funnels                       -> FunnelIndexResponse
//   GET /v1/admin/funnels/:id?days=N&variant=&server= -> FunnelResponse (400 variant sai khuôn, 404 id lạ, 503 Analytics Engine
//                                                  chưa cấu hình cho session, watch_full, 502 SQL API lỗi). server: chỉ nhân vật
//                                                  của máy chủ đó, rỗng là mọi máy chủ.
import { Hono } from 'hono';
import { FUNNEL_IDS } from '@nxt/core';
import type { FunnelId, FunnelIndexResponse } from '@nxt/core';
import type { AppEnv } from '../env';
import { errorJson } from './errors';
import { serverQuery } from '../admin/server-filter';
import { SqlApiError, sqlApiRunner } from './admin-metrics';
import { FunnelNotConfigured, clampFunnelDays, parseVariant, runFunnel, variantList } from '../funnels/queries';

export const adminFunnelRoutes = new Hono<AppEnv>();

const isFunnelId = (id: string): id is FunnelId => (FUNNEL_IDS as readonly string[]).includes(id);

adminFunnelRoutes.get('/admin/funnels', async c => {
  const body: FunnelIndexResponse = { ids: [...FUNNEL_IDS], variants: await variantList(c.env.DB) };
  return c.json(body);
});

adminFunnelRoutes.get('/admin/funnels/:id', async c => {
  const id = c.req.param('id');
  if (!isFunnelId(id)) return errorJson(c, 404, `Không có phễu ${id}. Có: ${FUNNEL_IDS.join(', ')}`);
  const variant = parseVariant(c.req.query('variant'));
  if (variant === 'bad') return errorJson(c, 400, 'variant phải dạng <thử nghiệm>=<biến thể>, ví dụ tutorial=b');
  const env = c.env;
  const ae = env.CF_ACCOUNT_ID && env.CF_ANALYTICS_TOKEN && env.ANALYTICS_DATASET
    ? { run: sqlApiRunner(env), dataset: env.ANALYTICS_DATASET }
    : undefined;
  try {
    return c.json(await runFunnel(id, clampFunnelDays(c.req.query('days')), variant, { db: env.DB, ae, now: Date.now(), server: serverQuery(c) }));
  } catch (e) {
    if (e instanceof FunnelNotConfigured) {
      return errorJson(
        c, 503,
        'Phễu này đọc Workers Analytics Engine: cần CF_ACCOUNT_ID, ANALYTICS_DATASET trong wrangler.toml và secret CF_ANALYTICS_TOKEN (các bước ở đầu apps/api/src/routes/admin-metrics.ts). Máy dev không đọc được dữ liệu Analytics Engine cục bộ.'
      );
    }
    if (e instanceof SqlApiError) return errorJson(c, 502, e.message);
    throw e;
  }
});
