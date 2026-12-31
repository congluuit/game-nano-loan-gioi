// Worker cho seasons.test.ts: route admin thật (adminCors, requireAdmin, adminRoutes), GET /v1/live, đăng nhập
// khách và /v1/push/* thật, D1 và KV cục bộ. Đồng hồ giả như weekly-worker (Date.now của isolate cộng độ lệch). Nạp thêm ba bản lễ
// thử vào nội dung đóng gói của isolate (cùng object bundledContent, defaultContent) để thử tắt bản lễ và push lễ khi holidays.json
// còn rỗng. Lối riêng:
//   PUT  /test/clock?at=<ms>          -> { now }      đặt Date.now (at=0 là về giờ thật)
//   POST /test/cron?now=<ms>          -> { events }   writeLiveEvents như cron
//   POST /test/broadcast?now=<ms>     -> BroadcastReport kèm sentUrls (fetch giả trả 201)
//   PUT  /test/kv?key= / GET /test/kv?key=
import { Hono } from 'hono';
import { defaultContent } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import type { AppEnv } from '../src/env';
import { onError, onNotFound } from '../src/routes/errors';
import { adminCors, requireAdmin } from '../src/middleware/admin';
import { adminRoutes } from '../src/routes/admin';
import { liveRoutes } from '../src/routes/live';
import { pushRoutes } from '../src/routes/push';
import { authRoutes, requireSession } from '../src/auth';
import { writeLiveEvents } from '../src/cron/run';
import { runPushBroadcast } from '../src/push/broadcast';

const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;

/** Bản lễ thử: le_thu_2026 đã kết thúc lúc thử cron, le_thu_2027 và le_hai_2027 cùng mở. */
const holiday = (id: string, holidayId: string, start: string, end: string): EventDef => ({
  id, kind: 'login', holiday: holidayId, start, end, login: [[{ item: 'vang', qty: 1 }]]
});
const fakes = [
  holiday('le_thu_2026', 'le_thu', '2026-12-01T05:00:00+07:00', '2026-12-08T05:00:00+07:00'),
  holiday('le_thu_2027', 'le_thu', '2027-01-10T05:00:00+07:00', '2027-01-17T05:00:00+07:00'),
  holiday('le_hai_2027', 'le_hai', '2027-01-10T05:00:00+07:00', '2027-01-17T05:00:00+07:00')
];
const events = defaultContent().events.events;
for (const f of fakes) if (!events.some(e => e.id === f.id)) events.push(f);

const sentLog: string[] = [];
const fakeFetch = async (url: string): Promise<Response> => {
  sentLog.push(url);
  return new Response('', { status: 201 });
};

const app = new Hono<AppEnv>();
app.onError(onError);
app.notFound(onNotFound);

app.put('/test/clock', c => {
  const at = Number(c.req.query('at'));
  offset = at > 0 ? at - realNow() : 0;
  return c.json({ now: Date.now() });
});
app.post('/test/cron', async c => {
  const events = await writeLiveEvents(Number(c.req.query('now')), { content: defaultContent(), kv: c.env.CONTENT });
  return c.json({ events });
});
app.post('/test/broadcast', async c => {
  const before = sentLog.length;
  const rep = await runPushBroadcast(c.env, Number(c.req.query('now')), { fetch: fakeFetch });
  return c.json({ ...rep, sentUrls: sentLog.slice(before) });
});
app.put('/test/kv', async c => {
  await c.env.CONTENT.put(c.req.query('key') ?? '', await c.req.text());
  return c.json({ ok: true });
});
app.get('/test/kv', async c => c.json({ value: await c.env.CONTENT.get(c.req.query('key') ?? '') }));

app.route('/v1/auth', authRoutes);
app.use('/v1/push/*', requireSession);
app.route('/v1', pushRoutes);
app.use('/v1/admin/*', adminCors, requireAdmin);
app.route('/v1', adminRoutes);
app.route('/v1', liveRoutes);

export default app;
