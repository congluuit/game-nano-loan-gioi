// GET /v1/live: cờ tính năng (KV `live:flags`), lịch sự kiện (`live:events`),
// version nội dung. Công khai, cache ngắn (KV cacheTtl và Cache-Control onlineAdmin.liveCacheSec giây): admin sửa thì game thấy sau
// tối đa chừng đó. Hợp đồng LiveConfig ở @nxt/core net-admin.ts. Events mang cả defs (sự kiện admin tạo) và until, client
// áp bằng applyLiveEvents; liveCacheSec (30 giây) cộng nhịp hỏi lại 10 phút của game nên sự kiện mới hiện trong khoảng 10 phút.
import { Hono } from 'hono';
import { onlineAdmin } from '@nxt/data';
import type { AppEnv } from '../env';
import { readLiveConfig } from '../admin/live-kv';

export const liveRoutes = new Hono<AppEnv>();

liveRoutes.get('/live', async c => {
  const live = await readLiveConfig(c.env, true);
  c.header('Cache-Control', `public, max-age=${onlineAdmin.liveCacheSec}`);
  return c.json(live);
});
