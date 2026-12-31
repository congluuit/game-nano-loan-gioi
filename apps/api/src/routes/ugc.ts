// Route Ra Đề. Sau requireSession, banCheck, rateLimitRead (index.ts). Đăng đề và giải đề đi qua lệnh (hooks/ugc.ts).
//   GET  /v1/ugc/list?tab=pick|hot|new|friends&page=0  -> UgcPage
//   GET  /v1/ugc/mine                                  -> { items }
//   GET  /v1/ugc/:id                                   -> UgcItem
//   POST /v1/ugc/:id/rate   { fun, hard }              -> UgcItem  phải giải được trước, mỗi đề một lần, không chấm đề mình
//   POST /v1/ugc/:id/report { reason }                 -> { ok }   phải thử đề trước
//   POST /v1/ugc/:id/close                             -> { ok }   tác giả gỡ đề
import type { UgcItem, UgcList } from '@nxt/core';
import { ugcData } from '@nxt/data';
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../env';
import { UgcDb } from '../ugc/store';
import { errorJson } from './errors';

export const ugcRoutes = new Hono<AppEnv>();

type C = Context<AppEnv>;
const TABS: readonly UgcList[] = ['pick', 'hot', 'new', 'friends'];

const dbOf = (c: C) => new UgcDb(c.env.DB, Date.now());

async function body(c: C): Promise<Record<string, unknown>> {
  const b = await c.req.json<unknown>().catch(() => null);
  return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
}

const itemOf = (c: C): Promise<UgcItem | null> => dbOf(c).item(c.req.param('id') ?? '', c.var.playerId, c.var.worldId);

ugcRoutes.get('/ugc/list', async c => {
  const tab = c.req.query('tab') as UgcList;
  if (!TABS.includes(tab)) return errorJson(c, 400, 'Không có danh sách này');
  const page = Number(c.req.query('page') ?? 0);
  if (!Number.isInteger(page) || page < 0 || page >= ugcData.maxPage) return errorJson(c, 400, 'Trang không hợp lệ');
  return c.json(await dbOf(c).list(tab, page, c.var.playerId, c.var.worldId));
});

ugcRoutes.get('/ugc/mine', async c => c.json({ items: await dbOf(c).mine(c.var.playerId) }));

ugcRoutes.get('/ugc/:id', async c => {
  const item = await itemOf(c);
  return item && (item.own || item.state === 'open') ? c.json(item) : errorJson(c, 404, 'Đề này không còn mở nữa');
});

ugcRoutes.post('/ugc/:id/rate', async c => {
  const b = await body(c);
  const ok = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= ugcData.rateMax;
  if (!ok(b['fun']) || !ok(b['hard'])) return errorJson(c, 400, 'Điểm chấm không hợp lệ');
  const item = await itemOf(c);
  if (!item || item.state !== 'open') return errorJson(c, 404, 'Đề này không còn mở nữa');
  if (item.own) return errorJson(c, 403, 'Không tự chấm đề của mình được');
  if (!item.solved) return errorJson(c, 403, 'Giải được đề rồi mới chấm được');
  if (!(await dbOf(c).rate(item.id, c.var.playerId, c.var.serverId, b['fun'], b['hard']))) return errorJson(c, 409, 'Bạn đã chấm đề này rồi');
  return c.json(await itemOf(c));
});

ugcRoutes.post('/ugc/:id/report', async c => {
  const reason = (await body(c))['reason'];
  if (typeof reason !== 'string' || !ugcData.reports.includes(reason)) return errorJson(c, 400, 'Chọn một lý do');
  const item = await itemOf(c);
  if (!item || item.state !== 'open') return errorJson(c, 404, 'Đề này không còn mở nữa');
  if (item.own) return errorJson(c, 403, 'Đề này của bạn, muốn bỏ thì gỡ đề');
  if (!item.tried) return errorJson(c, 403, 'Đánh thử đề một lần rồi mới báo được');
  if (!(await dbOf(c).report(item.id, c.var.playerId, c.var.serverId, reason))) return errorJson(c, 409, 'Bạn đã báo đề này rồi');
  return c.json({ ok: true });
});

ugcRoutes.post('/ugc/:id/close', async c => {
  if (!(await dbOf(c).close(c.req.param('id'), c.var.playerId))) return errorJson(c, 404, 'Không gỡ được đề này');
  return c.json({ ok: true });
});
